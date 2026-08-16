#!/usr/bin/env node
/**
 * Exercises firestore.rules against the local Firestore emulator.
 *
 *   firebase emulators:start --only auth,firestore   # in another terminal
 *   pnpm test:rules
 *
 * The emulator accepts unsigned JWTs, so tokens can be minted for arbitrary
 * users and providers and checked against the real rules engine — including
 * the cases that matter most: that an unclaimed instance is closed to
 * everybody, and that a claimed one is closed to everybody but its owners.
 *
 * firestore.rules is edited during the run and always restored afterwards.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_PATH = join(ROOT, 'firestore.rules');

const PROJECT = process.env.FIREBASE_PROJECT ?? 'physical-movies';
const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const OWNER = 'ownerUid000000000000000001';
const STRANGER = 'strangerUid00000000000002';

const b64url = (value) =>
  Buffer.from(JSON.stringify(value))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** An unsigned token, which is what the emulator expects. */
function token(uid, provider = 'google.com') {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    auth_time: now,
    user_id: uid,
    sub: uid,
    iat: now,
    exp: now + 3600,
    email: `${uid}@example.com`,
    email_verified: true,
    firebase: { identities: { [provider]: [uid] }, sign_in_provider: provider },
  })}.`;
}

async function attempt(method, path, auth, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return response.status;
}

// Unique per run: a POST with an existing documentId answers 409, which would
// look like a rules failure when it is only leftover data.
const RUN = Date.now().toString(36);

const DOC = { fields: { title: { stringValue: 'Alien' }, watchCount: { integerValue: '0' } } };

/** Where the discs are is as private as the collection itself. */
const SETTINGS_DOC = {
  fields: { defaultLocationId: { stringValue: 'home' } },
};

const results = [];
const expect = (name, actual, wanted) =>
  results.push({ check: name, got: actual, want: wanted, pass: actual === wanted });

const claim = (...args) =>
  execFileSync('node', [join(ROOT, 'scripts', 'claim.mjs'), ...args, '--no-deploy'], {
    cwd: ROOT,
    stdio: 'pipe',
  });

async function emulatorIsUp() {
  try {
    await fetch(`http://${HOST}/`);
    return true;
  } catch {
    return false;
  }
}

if (!(await emulatorIsUp())) {
  console.error(`No Firestore emulator on ${HOST}.`);
  console.error('Start one first:  firebase emulators:start --only auth,firestore');
  process.exit(1);
}

const original = readFileSync(RULES_PATH, 'utf8');

try {
  // --- Nobody on the allowlist -----------------------------------------------
  claim('--remove', OWNER).toString();
} catch {
  // Not on the list to begin with, which is the state we want.
}

try {
  await new Promise((resolve) => setTimeout(resolve, 2000));

  expect('anonymous read is refused', await attempt('GET', '/movies', null), 403);
  expect('signed in, before any claim', await attempt('GET', '/movies', token(OWNER)), 403);
  expect('settings, before any claim', await attempt('GET', '/settings/app', token(OWNER)), 403);
  expect(
    'signed-in write, before any claim',
    await attempt('POST', `/movies?documentId=m-${RUN}`, token(OWNER), DOC),
    403,
  );

  claim(OWNER);
  // The emulator watches firestore.rules and reloads it.
  await new Promise((resolve) => setTimeout(resolve, 2500));

  expect('owner reads movies', await attempt('GET', '/movies', token(OWNER)), 200);
  expect('owner reads watches', await attempt('GET', '/watches', token(OWNER)), 200);
  expect('owner reads wishlist', await attempt('GET', '/wishlist', token(OWNER)), 200);
  expect(
    'owner writes settings',
    await attempt('PATCH', '/settings/app', token(OWNER), SETTINGS_DOC),
    200,
  );
  expect('owner reads settings', await attempt('GET', '/settings/app', token(OWNER)), 200);
  expect(
    'a stranger cannot read where the discs are',
    await attempt('GET', '/settings/app', token(STRANGER)),
    403,
  );
  expect(
    'a stranger cannot rewrite the settings',
    await attempt('PATCH', '/settings/app', token(STRANGER), SETTINGS_DOC),
    403,
  );
  expect(
    'owner writes a movie',
    await attempt('POST', `/movies?documentId=m-${RUN}`, token(OWNER), DOC),
    200,
  );
  expect('a stranger is still refused', await attempt('GET', '/movies', token(STRANGER)), 403);
  expect(
    'a stranger cannot write',
    await attempt('POST', `/movies?documentId=x-${RUN}`, token(STRANGER), DOC),
    403,
  );
  expect(
    'the owner uid on a non-Google provider',
    await attempt('GET', '/movies', token(OWNER, 'password')),
    403,
  );
  expect(
    'collections outside the schema stay closed',
    await attempt('POST', `/secrets?documentId=s-${RUN}`, token(OWNER), DOC),
    403,
  );
} finally {
  writeFileSync(RULES_PATH, original);
}

console.table(results);
const failed = results.filter((entry) => !entry.pass);
console.log(failed.length === 0 ? 'All rules checks passed.' : `${failed.length} check(s) failed.`);
process.exit(failed.length === 0 ? 0 : 1);
