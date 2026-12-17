import { gzipSync, gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';

export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function check(value, code = 400, message = 'invalid_request') {
  if (!value) throw new Problem(code, message);
}

const DAY = 86400000;
const CHUNK = 700000;
const HEAD = 'journal/head';
const versions = (db) => db.collection('revisions');
const dataPath = /^(?:(?:movies|watches|wishlist)\/[A-Za-z0-9_-]{1,128}|settings\/app)$/;
const cutoff = (head) => Math.max(Math.ceil(head.start.toMillis()), Date.now() - 366 * DAY);

// All writers, including the local MCP server, must go through this transaction.
// The only mutable journal document is the sequence counter. Archive entries
// contain server-read preimages, never a caller's account of what changed.
export async function versioned(db, serverTimestamp, source, plan) {
  return db.runTransaction(async (tx) => {
    const ref = db.doc(HEAD);
    const head = (await tx.get(ref)).data();
    check(head, 503, 'history_not_initialized');
    const changes = new Map();
    const result = await plan(tx, changes, head);
    if (!changes.size) return result;
    for (const path of changes.keys()) check(dataPath.test(path));
    const previous = await tx.getAll(...Array.from(changes.keys(), (p) => db.doc(p)));
    const undo = [];
    for (const snap of previous) {
      const path = snap.ref.path;
      const before = snap.data() ?? null;
      const after = changes.get(path);
      if (isDeepStrictEqual(before, after)) continue;
      undo.push([path, before]);
      if (after === null) tx.delete(snap.ref);
      else tx.set(snap.ref, after);
    }
    if (!undo.length) return result;
    const seq = head.seq + 1;
    const packed = gzipSync(JSON.stringify(undo));
    const parts = Math.ceil(packed.length / CHUNK);
    const expires = new Date(Date.now() + 368 * DAY);
    const entry = versions(db).doc(String(seq));
    // Extra chunks live in a separate TTL collection. No partial version can
    // be committed, even when restoring an entire catalogue after a deletion.
    tx.create(entry, {
      seq,
      source,
      at: serverTimestamp(),
      expires,
      count: undo.length,
      parts,
      bytes: packed.subarray(0, CHUNK),
    });
    for (let i = 1; i < parts; i++) {
      tx.create(db.doc('revisionParts/' + seq + '-' + i), {
        expires,
        bytes: packed.subarray(i * CHUNK, (i + 1) * CHUNK),
      });
    }
    tx.update(ref, { seq });
    return result;
  });
}

export async function history(db, before) {
  return db.runTransaction(
    async (tx) => {
      const head = (await tx.get(db.doc(HEAD))).data();
      check(head, 503, 'history_not_initialized');
      const min = cutoff(head);
      let query = versions(db).orderBy('seq', 'desc');
      if (before !== undefined) query = query.startAfter(before);
      const rows = await tx.get(query.limit(51).select('seq', 'at', 'source', 'count'));
      const recent = rows.docs
        .map((d) => d.data())
        .filter((v) => v.at.toMillis() >= min)
        .map((v) => ({ ...v, at: new Date(v.at.toMillis()).toISOString() }));
      return {
        min: new Date(min).toISOString(),
        head: head.seq,
        hasMore: recent.length > 50,
        recent: recent.slice(0, 50),
        initial: Math.ceil(head.start.toMillis()) >= min,
      };
    },
    { readOnly: true },
  );
}

// Reverse every transaction committed strictly after the selected instant.
// Choosing a revision directly also disambiguates edits in the same millisecond.
export async function rewind(db, tx, changes, head, selection) {
  check(selection.head === head.seq, 409, 'collection_changed');
  const min = cutoff(head);
  let target = selection.seq;
  if (target !== undefined) {
    check(Number.isSafeInteger(target) && target >= 0 && target <= head.seq);
    const at =
      target === 0 ? head.start : (await tx.get(versions(db).doc(String(target)))).data()?.at;
    check(at && Math.ceil(at.toMillis()) >= min, 400, 'out_of_range');
  } else {
    const time = Date.parse(selection.at);
    check(time >= min && time <= Date.now(), 400, 'out_of_range');
    const next = await tx.get(
      versions(db).where('at', '>', new Date(time)).orderBy('at').limit(1).select('seq'),
    );
    target = next.empty ? head.seq : next.docs[0].get('seq') - 1;
  }
  const rows = await tx.get(versions(db).where('seq', '>', target).orderBy('seq', 'desc'));
  let expected = head.seq;
  for (const row of rows.docs) {
    const v = row.data();
    check(v.seq === expected--, 409, 'history_incomplete');
    const chunks = [v.bytes];
    for (let i = 1; i < v.parts; i++) {
      const part = await tx.get(db.doc('revisionParts/' + v.seq + '-' + i));
      check(part.exists, 409, 'history_incomplete');
      chunks.push(part.get('bytes'));
    }
    const undo = JSON.parse(gunzipSync(Buffer.concat(chunks)).toString());
    check(undo.length === v.count, 409, 'history_incomplete');
    for (const [path, before] of undo) changes.set(path, before);
  }
  check(expected === target, 409, 'history_incomplete');
  const counts = { movies: 0, watches: 0, wishlist: 0, settings: 0 };
  const examples = [];
  if (changes.size) {
    const live = await tx.getAll(...Array.from(changes.keys(), (p) => db.doc(p)));
    for (const doc of live) {
      const path = doc.ref.path;
      const restored = changes.get(path);
      if (isDeepStrictEqual(restored, doc.data() ?? null)) {
        changes.delete(path);
        continue;
      }
      counts[doc.ref.parent.id]++;
      const title = restored?.title ?? doc.data()?.title;
      if (title && examples.length < 5) examples.push(title);
    }
  }
  return { target, counts, examples, changed: changes.size };
}

export async function preview(db, selection) {
  return db.runTransaction(
    async (tx) => {
      const head = (await tx.get(db.doc(HEAD))).data();
      return rewind(db, tx, new Map(), head, selection);
    },
    { readOnly: true },
  );
}
