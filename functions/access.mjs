import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { check, history, preview, rewind, versioned } from './history.mjs';
import { id, readMovies } from './collection.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const publicId = (key) => hash('movie:' + key);
// Only cache the translation between opaque catalogue IDs and document IDs.
// Always re-check the film and guest in the transaction before changing a list.
let movieKeys;
const remember = (docs) => new Map(docs.map((doc) => [publicId(doc.id), doc.id]));
const secret = () => randomBytes(32).toString('base64url');
const week = 7 * 86400000;
export async function authenticate(db, auth, owner, bearer) {
  check(bearer, 401, 'unauthorized');
  if (/^pm_[A-Za-z0-9_-]{43}$/.test(bearer)) {
    const key = await db.collection('apiKeys').doc(hash(bearer)).get();
    check(key.exists && key.get('owner') === owner, 401, 'unauthorized');
    return { role: 'api' };
  }
  const user = await auth.verifyIdToken(bearer, true).catch(() => null);
  check(user, 401, 'unauthorized');
  check(
    user.firebase?.sign_in_provider === 'google.com' && user.email_verified === true,
    403,
    'google_required',
  );
  return {
    role: user.uid === owner ? 'owner' : 'visitor',
    uid: id.parse(user.uid),
    email: user.email,
  };
}

export async function session(db, actor, body) {
  if (actor.role === 'owner') return { role: 'owner', tmdb: process.env.TMDB_READ_TOKEN ?? '' };
  const { invite } = z
    .strictObject({
      invite: z
        .string()
        .regex(/^[A-Za-z0-9_-]{43}$/)
        .optional(),
    })
    .parse(body);
  const guest = db.collection('guests').doc(actor.uid);
  if (!invite) return { role: (await guest.get()).exists ? 'guest' : 'locked' };
  return db.runTransaction(async (tx) => {
    if ((await tx.get(guest)).exists) return { role: 'guest' };
    const link = db.collection('invitations').doc(hash(invite));
    const record = await tx.get(link);
    if (!record.exists || record.get('expires').toMillis() <= Date.now())
      return { role: 'expired' };
    tx.delete(link);
    tx.create(guest, {
      email: actor.email,
      watchlist: [],
      requests: [],
      since: FieldValue.serverTimestamp(),
    });
    return { role: 'guest' };
  });
}

// Keep this an explicit allowlist. No case objects, identifiers from imports,
// Firestore timestamps, personal annotations or guest data reach this response.
export function catalogueMovie(key, m) {
  return {
    id: publicId(key),
    title: m.title,
    titleDe: m.titleDe ?? null,
    originalTitle: m.originalTitle ?? null,
    year: m.year,
    releaseDate: m.releaseDate ?? null,
    runtime: m.runtime,
    posterPath: m.posterPath,
    overviewEn: m.overviewEn ?? null,
    overviewDe: m.overviewDe ?? null,
    directors: m.directors,
    genreIds: m.genreIds,
    formats: [...new Set(m.copies.map((c) => c.format))].sort(),
  };
}

export async function guestApi(db, actor, verb, path) {
  const guest = db.collection('guests').doc(actor.uid);
  if (verb === 'GET' && path === 'guest') {
    const profile = (await guest.get()).data();
    check(profile, 403, 'invite_required');
    const films = await readMovies(db);
    movieKeys = remember(films);
    const movies = films.map((film) => catalogueMovie(film.id, film));
    movies.sort((a, b) => a.title.localeCompare(b.title));
    return { movies, watchlist: profile.watchlist, requests: profile.requests };
  }
  const match = /^guest\/(watchlist|requests)\/([a-f0-9]{64})$/.exec(path);
  check(match && ['PUT', 'DELETE'].includes(verb), 404, 'not_found');
  const [, list, movieId] = match;
  return db.runTransaction(async (tx) => {
    const profile = (await tx.get(guest)).data();
    check(profile, 403, 'invite_required');
    const selected = new Set(profile[list]);
    if (verb === 'PUT') {
      // Even if all copies are lent out, or other people requested this
      // movie, the operation and its result are exactly the same.
      if (!movieKeys?.has(movieId))
        movieKeys = remember((await tx.get(db.collection('movies').select())).docs);
      const key = movieKeys.get(movieId);
      check(key && (await tx.get(db.collection('movies').doc(key))).exists, 404, 'not_found');
      selected.add(movieId);
    } else selected.delete(movieId);
    const update = { [list]: [...selected] };
    if (list === 'requests' && selected.size !== profile.requests.length) {
      update['requestDates.' + movieId] =
        verb === 'PUT' ? FieldValue.serverTimestamp() : FieldValue.delete();
    }
    tx.update(guest, update);
    return { [list]: [...selected] };
  });
}

// One row per active request. Only the owner and owner-issued program keys
// use this view. The query never even reads private watchlists.
async function requestView(db) {
  return db.runTransaction(
    async (tx) => {
      const people = await tx.get(
        db.collection('guests').select('email', 'requests', 'requestDates'),
      );
      const guests = people.docs.map((d) => ({ id: d.id, email: d.get('email') }));
      const requests = [];
      if (people.docs.some((d) => d.get('requests').length)) {
        const films = await readMovies(db, tx);
        const movies = new Map(films.map((d) => [publicId(d.id), d]));
        for (const guest of people.docs) {
          const dates = guest.get('requestDates') ?? {};
          for (const key of guest.get('requests')) {
            const movie = movies.get(key);
            if (!movie) continue;
            requests.push({
              guestId: guest.id,
              email: guest.get('email'),
              movieId: movie.id,
              title: movie.title,
              titleDe: movie.titleDe ?? null,
              year: movie.year ?? null,
              requestedAt: dates[key]?.toDate().toISOString() ?? null,
            });
          }
        }
        requests.sort((a, b) => (a.requestedAt ?? '').localeCompare(b.requestedAt ?? ''));
      }
      return { guests, requests };
    },
    { readOnly: true },
  );
}

export async function allRequests(db) {
  return (await requestView(db)).requests;
}

async function dashboard(db) {
  const [links, keys, people] = await Promise.all([
    db.collection('invitations').get(),
    db.collection('apiKeys').get(),
    requestView(db),
  ]);
  const invitations = links.docs
    .map((d) => ({ id: d.id, expires: d.get('expires').toDate().toISOString() }))
    .filter((x) => Date.parse(x.expires) > Date.now());
  const apiKeys = keys.docs.map((d) => ({
    id: d.id,
    label: d.get('label'),
    created: d.get('created').toDate().toISOString(),
  }));
  return { invitations, apiKeys, ...people };
}

const selection = z.union([
  z.strictObject({ head: z.int().nonnegative(), seq: z.int().nonnegative() }),
  z.strictObject({ head: z.int().nonnegative(), at: z.iso.datetime() }),
]);
export async function adminApi(db, actor, verb, path, body) {
  if (verb === 'GET' && path === 'admin') return dashboard(db);
  const page = /^admin\/history(?:\/([0-9]{1,12}))?$/.exec(path);
  if (verb === 'GET' && page) return history(db, page[1] ? Number(page[1]) : undefined);
  if (verb === 'POST' && path === 'admin/preview') return preview(db, selection.parse(body));
  if (verb === 'POST' && path === 'admin/restore') {
    const choice = selection.parse(body);
    return versioned(db, FieldValue.serverTimestamp, 'restore', (tx, changes, head) =>
      rewind(db, tx, changes, head, choice),
    );
  }
  if (verb === 'POST' && path === 'admin/invitations') {
    const token = secret();
    const expires = new Date(Date.now() + week);
    const ref = db.collection('invitations').doc(hash(token));
    await ref.create({ expires });
    return { token, id: ref.id, expires: expires.toISOString() };
  }
  if (verb === 'POST' && path === 'admin/apiKeys') {
    const { label } = z.strictObject({ label: z.string().trim().min(1).max(64) }).parse(body);
    const token = 'pm_' + secret();
    const ref = db.collection('apiKeys').doc(hash(token));
    await ref.create({ owner: actor.uid, label, created: FieldValue.serverTimestamp() });
    return { token, id: ref.id };
  }
  const match = /^admin\/(guests|apiKeys|invitations)\/([a-zA-Z0-9_-]{1,128})$/.exec(path);
  check(match && verb === 'DELETE', 404, 'not_found');
  await db.collection(match[1]).doc(id.parse(match[2])).delete();
  return { deleted: true };
}
