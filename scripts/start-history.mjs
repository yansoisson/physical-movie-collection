import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../apps/mcp/package.json', import.meta.url));
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { default: projectId } = JSON.parse(readFileSync('.firebaserc', 'utf8')).projects;
assert(!process.env.FIRESTORE_EMULATOR_HOST);
const db = getFirestore(
  initializeApp({ credential: cert('apps/mcp/service-account.json'), projectId }),
);
const ref = db.doc('journal/head');
if (!(await ref.get()).exists) {
  assert((await db.collection('revisions').limit(1).get()).empty);
  await ref.create({ seq: 0, start: FieldValue.serverTimestamp() });
}
const head = (await ref.get()).data();
console.log(projectId, head.seq, head.start.toDate().toISOString());
await db.terminate();
