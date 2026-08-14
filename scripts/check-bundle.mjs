#!/usr/bin/env node
/**
 * Refuse to ship a build that talks to the emulators.
 *
 * `.env.local` is one variable away from producing a bundle that points Auth
 * and Firestore at 127.0.0.1. That build works perfectly on the machine that
 * made it and breaks sign-in for everyone else, with nothing in the console to
 * explain it. Cheap to check, so it is checked on every deploy.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'apps', 'web', 'dist');

/** Strings that must never reach production. */
const FORBIDDEN = [
  { pattern: '127.0.0.1:9099', why: 'Auth emulator' },
  { pattern: '127.0.0.1:8080', why: 'Firestore emulator' },
  { pattern: 'localhost:9099', why: 'Auth emulator' },
  { pattern: 'connectAuthEmulator(', why: 'emulator wiring was not tree-shaken' },
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    // Source maps legitimately contain the emulator branch as dead code.
    else if (/\.(js|html|css)$/.test(entry)) out.push(full);
  }
  return out;
}

let files;
try {
  files = walk(DIST);
} catch {
  console.error(`✗ No build at ${DIST}. Run pnpm build first.`);
  process.exit(1);
}

const problems = [];
for (const file of files) {
  const contents = readFileSync(file, 'utf8');
  for (const { pattern, why } of FORBIDDEN) {
    if (contents.includes(pattern)) {
      problems.push(`${file.replace(`${ROOT}/`, '')}: contains "${pattern}" (${why})`);
    }
  }
}

if (problems.length > 0) {
  console.error('✗ This build points at the emulators and must not be deployed:\n');
  for (const problem of problems) console.error(`   ${problem}`);
  console.error('\n  Unset VITE_FIREBASE_EMULATORS in .env.local and rebuild.');
  process.exit(1);
}

console.log(`✓ Bundle is clean (${files.length} files checked, no emulator wiring).`);
