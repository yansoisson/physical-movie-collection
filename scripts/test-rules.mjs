import assert from 'node:assert/strict';
import owner from '../functions/owner.json' with { type: 'json' };

const project = process.env.GCLOUD_PROJECT ?? 'demo-movies';
const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
assert.match(host, /^(127\.0\.0\.1|localhost):[0-9]+$/);
const base = 'http://' + host + '/v1/projects/' + project + '/databases/(default)/documents/';
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
function token(uid, provider = 'google.com', verified = true) {
  const now = Math.floor(Date.now() / 1000);
  return (
    encode({ alg: 'none', typ: 'JWT' }) +
    '.' +
    encode({
      iss: 'https://securetoken.google.com/' + project,
      aud: project,
      sub: uid,
      user_id: uid,
      iat: now,
      auth_time: now,
      exp: now + 3600,
      email_verified: verified,
      firebase: { sign_in_provider: provider, identities: { [provider]: [uid] } },
    }) +
    '.'
  );
}

let count = 0;
async function test(auth, method, path, allowed = false) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: 'Bearer ' + auth } : {}),
    },
    body:
      method === 'PATCH' ? JSON.stringify({ fields: { title: { stringValue: 'No' } } }) : undefined,
  });
  const expected = allowed ? [200, 404] : [403];
  assert(
    expected.includes(res.status),
    method + ' ' + path + ' returned ' + res.status + ' expected ' + expected,
  );
  count++;
}

const privileged = token(owner.uid);
for (const who of [
  null,
  token('guest'),
  token(owner.uid, 'password'),
  token(owner.uid, 'google.com', false),
  privileged,
]) {
  for (const name of ['movies', 'watches', 'wishlist', 'settings']) {
    const path = name + '/' + (name === 'settings' ? 'app' : 'demo');
    await test(who, 'GET', path, who === privileged);
    if (name !== 'settings') await test(who, 'GET', name, who === privileged);
    for (const verb of ['PATCH', 'DELETE']) await test(who, verb, path);
  }
  for (const name of [
    'apiKeys',
    'journal',
    'revisions',
    'revisionParts',
    'invitations',
    'guests',
  ]) {
    await test(who, 'GET', name);
    for (const verb of ['GET', 'PATCH', 'DELETE']) await test(who, verb, name + '/guest');
  }
}
console.log(count + ' Firestore checks passed');
