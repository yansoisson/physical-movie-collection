#!/usr/bin/env node
/**
 * Manage who is allowed into this instance.
 *
 *   pnpm claim <uid>              add an account, then deploy the rules
 *   pnpm claim --list             print the current allowlist
 *   pnpm claim --remove <uid>     revoke an account, then deploy the rules
 *   pnpm claim <uid> --no-deploy  edit firestore.rules but do not deploy
 *
 * The allowlist is a literal array inside firestore.rules, so this needs
 * nothing but the Firebase CLI you already use to deploy. No service account,
 * no Cloud Functions, no billing account.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_PATH = join(ROOT, 'firestore.rules');
const BEGIN = '// BEGIN ALLOWLIST';
const END = '// END ALLOWLIST';

// Firebase UIDs are up to 128 characters; Google sign-in produces 28.
const UID_PATTERN = /^[A-Za-z0-9_-]{6,128}$/;

// Colour only when a terminal is watching.
const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (open, close) => (text) => (COLOR ? `\u001b[${open}m${text}\u001b[${close}m` : text);
const bold = paint(1, 22);
const dim = paint(2, 22);
const green = paint(32, 39);
const red = paint(31, 39);

function fail(message, hint) {
  console.error(`${red('✗')} ${message}`);
  if (hint) console.error(`  ${dim(hint)}`);
  process.exit(1);
}

function usage() {
  console.log(`${bold('pnpm claim')} — manage access to this Physical Movies instance

  ${bold('pnpm claim <uid>')}             allow an account and deploy the rules
  ${bold('pnpm claim --list')}            show who currently has access
  ${bold('pnpm claim --remove <uid>')}    revoke an account and deploy the rules

  ${dim('--no-deploy')}                   edit firestore.rules without deploying

Find your user ID by signing in to the app: the locked screen shows it.`);
}

function readRules() {
  let source;
  try {
    source = readFileSync(RULES_PATH, 'utf8');
  } catch {
    fail(`Could not read ${RULES_PATH}`, 'Run this from the repository root.');
  }

  const beginIndex = source.indexOf(BEGIN);
  const endIndex = source.indexOf(END);
  if (beginIndex === -1 || endIndex === -1 || endIndex < beginIndex) {
    fail(
      'firestore.rules no longer has its allowlist markers.',
      `Restore the "${BEGIN}" and "${END}" lines and try again.`,
    );
  }

  const beginLineEnd = source.indexOf('\n', beginIndex);
  const block = source.slice(beginLineEnd + 1, endIndex);
  const uids = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]);

  return { source, uids, beginLineEnd, endIndex };
}

function writeRules({ source, beginLineEnd, endIndex }, uids) {
  const indent = '      ';
  const body =
    uids.length === 0
      ? `${indent}return [];\n`
      : `${indent}return [\n${uids.map((uid) => `${indent}  '${uid}'`).join(',\n')}\n${indent}];\n`;

  // `endIndex` points at the marker text itself, so re-emit the indentation
  // that the slice drops.
  writeFileSync(
    RULES_PATH,
    `${source.slice(0, beginLineEnd + 1)}${body}${indent}${source.slice(endIndex)}`,
  );
}

function deployRules() {
  console.log(`\n${dim('$ firebase deploy --only firestore:rules')}`);
  const result = spawnSync('firebase', ['deploy', '--only', 'firestore:rules'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error?.code === 'ENOENT') {
    fail(
      'The Firebase CLI is not installed.',
      'npm install -g firebase-tools, then run this command again.',
    );
  }
  if (result.status !== 0) {
    fail(
      'The rules were saved to firestore.rules but the deploy failed.',
      'Check that a project is selected (firebase use --add) and you are logged in (firebase login), then run: pnpm deploy:rules',
    );
  }
}

function printAllowlist(uids) {
  if (uids.length === 0) {
    console.log(`${bold('Nobody has access yet.')}`);
    console.log(
      dim(
        'Sign in to the app, copy the user ID from the locked screen, then run: pnpm claim <uid>',
      ),
    );
    return;
  }
  console.log(bold(`${uids.length} account${uids.length === 1 ? '' : 's'} with access:`));
  for (const uid of uids) console.log(`  ${uid}`);
}

// --- Main --------------------------------------------------------------------

const args = process.argv.slice(2);
const deploy = !args.includes('--no-deploy');
const positional = args.filter((arg) => !arg.startsWith('--'));

if (args.includes('--help') || args.includes('-h')) {
  usage();
  process.exit(0);
}

const rules = readRules();

if (args.includes('--list')) {
  printAllowlist(rules.uids);
  process.exit(0);
}

const uid = positional[0];
if (!uid) {
  usage();
  process.exit(args.length === 0 ? 1 : 0);
}

if (!UID_PATTERN.test(uid)) {
  fail(
    `"${uid}" does not look like a Firebase user ID.`,
    'Expected 6–128 characters of letters, digits, hyphens or underscores.',
  );
}

if (args.includes('--remove')) {
  if (!rules.uids.includes(uid)) {
    fail(`${uid} is not on the allowlist.`, 'Run pnpm claim --list to see who is.');
  }
  const remaining = rules.uids.filter((existing) => existing !== uid);
  writeRules(rules, remaining);
  console.log(`${green('✓')} Removed ${bold(uid)} from the allowlist.`);
  if (remaining.length === 0) {
    console.log(dim('  Nobody has access now. The app will lock for everyone once deployed.'));
  }
  if (deploy) deployRules();
  process.exit(0);
}

if (rules.uids.includes(uid)) {
  console.log(`${green('✓')} ${bold(uid)} already has access. Nothing to change.`);
  process.exit(0);
}

const updated = [...rules.uids, uid];
writeRules(rules, updated);

const isFirst = rules.uids.length === 0;
console.log(`${green('✓')} Added ${bold(uid)} to the allowlist in firestore.rules.`);
if (isFirst) {
  console.log(dim('  This instance is now claimed. Sign-in stays open, but nobody else gets in.'));
}

if (deploy) {
  deployRules();
  console.log(`\n${green('✓')} Rules deployed. Reload the app and you are in.`);
} else {
  console.log(dim('\n  Not deployed. Run pnpm deploy:rules when you are ready.'));
}
