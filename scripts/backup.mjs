import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../apps/mcp/package.json', import.meta.url));
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { default: projectId } = JSON.parse(readFileSync('.firebaserc', 'utf8')).projects;
assert(!process.env.FIRESTORE_EMULATOR_HOST);
const db = getFirestore(
  initializeApp({ credential: cert('apps/mcp/service-account.json'), projectId }),
);
const names = ['movies', 'settings', 'watches', 'wishlist'];
const data = await db.runTransaction(
  async (tx) => {
    const result = {};
    for (const name of names) {
      const snap = await tx.get(db.collection(name));
      result[name] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
      console.log(name, snap.size);
    }
    return result;
  },
  { readOnly: true },
);
assert(Object.keys(data.movies).length);
const file = 'backups/' + projectId + '-' + new Date().toISOString().replaceAll(':', '-') + '.json';
mkdirSync('backups', { recursive: true, mode: 0o700 });
writeFileSync(file, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
const check = readFileSync(file);
assert.deepEqual(JSON.parse(check), data);
console.log(file, check.length, createHash('sha256').update(check).digest('hex'));
await db.terminate();
