import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { check, Problem, versioned } from './history.mjs';

export const id = z.string().regex(/^(?!__.*__$)[A-Za-z0-9_-]{1,128}$/);
const title = z.string().trim().min(1).max(500);
const note = z.string().max(20000).nullish();
const day = z.iso.date();
const time = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString());
const minutes = z.int().min(0).max(100000).nullable();
const format = z.enum(['hd', '4k', 'combo']);
const image = z
  .string()
  .regex(/^\/[a-zA-Z0-9_.-]{1,200}$/)
  .nullable();
const base = {
  title,
  titleDe: title.nullish(),
  tmdbId: z.int().positive().nullable(),
  year: z.int().min(1).max(9999).nullable(),
  runtime: minutes,
  posterPath: image,
  releaseDate: day.nullable(),
  genreIds: z.array(z.int().positive()).max(100),
  addedAt: time,
};
const copy = z.strictObject({
  id: id.default(() => randomUUID()),
  format,
  edition: note,
  notes: note,
  purchasedAt: day.nullish(),
  locationId: id.nullish(),
  loan: z.strictObject({ to: title, since: day, note }).nullish(),
});
const movie = z.strictObject({
  ...base,
  originalTitle: title.nullish(),
  backdropPath: image,
  overviewEn: note,
  overviewDe: note,
  directors: z.array(title).max(200),
  personalNote: note,
  copies: z
    .array(copy)
    .max(500)
    .refine((a) => new Set(a.map((c) => c.id)).size === a.length),
});
const watch = z.strictObject({
  movieId: id,
  watchedAt: time,
  rating: z.int().min(1).max(5).nullish(),
  note,
  runtimeMinutes: minutes,
  createdAt: time,
});
const wish = z.strictObject({
  ...base,
  desiredFormat: format.nullish(),
  buyable: z.boolean(),
  deletedAt: time.nullish(),
  note,
});
const sort = (keys) => z.strictObject({ key: z.enum(keys), direction: z.enum(['asc', 'desc']) });
const commonSort = ['title', 'added', 'releaseDate', 'runtime'];
const settings = z
  .strictObject({
    locations: z.array(z.strictObject({ id, name: title.max(60) })).max(500),
    defaultLocationId: id.nullable(),
    collectionSort: sort([...commonSort, 'lastWatched', 'watchCount']),
    wishlistSort: sort(commonSort),
  })
  .refine(
    (s) =>
      new Set(s.locations.map((l) => l.id)).size === s.locations.length &&
      (!s.defaultLocationId || s.locations.some((l) => l.id === s.defaultLocationId)),
  );

const defaults = (stamp) => ({
  tmdbId: null,
  year: null,
  runtime: null,
  posterPath: null,
  releaseDate: null,
  genreIds: [],
  addedAt: stamp,
});
function newMovie(data, stamp, key) {
  return {
    ...movie.parse({ ...defaults(stamp), backdropPath: null, directors: [], copies: [], ...data }),
    id: key,
    watchCount: 0,
    lastWatchedAt: null,
    updatedAt: stamp,
  };
}
function summary(list) {
  return {
    watchCount: list.length,
    lastWatchedAt: list.reduce(
      (last, w) => (!last || last < w.watchedAt ? w.watchedAt : last),
      null,
    ),
  };
}
async function required(tx, ref) {
  const d = await tx.get(ref);
  check(d.exists, 404, 'not_found');
  return d.data();
}
const imported = z.strictObject({
  movies: z.array(
    movie.extend({
      id,
      updatedAt: time,
      watchCount: z.number(),
      lastWatchedAt: z.string().nullable(),
    }),
  ),
  watches: z.array(watch.extend({ id })),
  wishlist: z.array(
    wish.extend({ id, genreIds: base.genreIds.default([]), buyable: z.boolean().default(true) }),
  ),
  settings: settings.nullish(),
  skipped: z.int().optional(),
});

async function merge(db, tx, changes, data) {
  const input = imported.parse(data);
  const read = async (n) =>
    new Map((await tx.get(db.collection(n))).docs.map((d) => [d.id, d.data()]));
  const movies = await read('movies');
  const watches = await read('watches');
  const affected = new Set();
  for (const m of input.movies) {
    movies.set(m.id, m);
    affected.add(m.id);
  }
  let accepted = 0;
  for (const w of input.watches) {
    if (!movies.has(w.movieId)) continue;
    const previous = watches.get(w.id);
    if (previous) affected.add(previous.movieId);
    watches.set(w.id, w);
    changes.set('watches/' + w.id, w);
    affected.add(w.movieId);
    accepted++;
  }
  const byMovie = Map.groupBy(watches.values(), (w) => w.movieId);
  for (const key of affected) {
    if (movies.has(key))
      changes.set('movies/' + key, { ...movies.get(key), ...summary(byMovie.get(key) ?? []) });
  }
  for (const w of input.wishlist) changes.set('wishlist/' + w.id, w);
  if (input.settings && !(await tx.get(db.doc('settings/app'))).data()?.locations?.length)
    changes.set('settings/app', input.settings);
  return { movies: input.movies.length, watches: accepted, wishlist: input.wishlist.length };
}

async function editWatch(db, tx, changes, verb, ref, existing, data, stamp) {
  const patch = verb === 'DELETE' ? {} : watch.partial().parse(data);
  const targets = new Set([existing?.movieId, patch.movieId].filter(Boolean));
  check(targets.size);
  let result = null;
  for (const movieId of targets) {
    const movieRef = db.collection('movies').doc(id.parse(movieId));
    const film = await required(tx, movieRef);
    const siblings = (await tx.get(db.collection('watches').where('movieId', '==', movieId))).docs
      .filter((d) => d.id !== ref.id)
      .map((d) => d.data());
    if (verb !== 'DELETE' && movieId === (patch.movieId ?? existing?.movieId)) {
      result = {
        watchedAt: stamp,
        createdAt: stamp,
        rating: null,
        note: null,
        runtimeMinutes: film.runtime,
        ...existing,
        ...patch,
        id: ref.id,
      };
      siblings.push(result);
    }
    changes.set(movieRef.path, { ...film, ...summary(siblings), updatedAt: stamp });
  }
  changes.set(ref.path, result);
  return result ?? { deleted: ref.id };
}

// The journal counter and live data advance atomically. Read both in one
// consistent snapshot on a miss. Never cache access decisions or guest lists.
const shelves = new WeakMap();
export async function readMovies(db, tx) {
  if (!tx) return db.runTransaction((t) => readMovies(db, t), { readOnly: true });
  const head = await tx.get(db.doc('journal/head'));
  check(head.exists, 503, 'history_not_initialized');
  const cached = shelves.get(db);
  const seq = head.get('seq');
  if (cached?.seq === seq) return cached.movies;
  const snapshot = await tx.get(db.collection('movies'));
  const movies = snapshot.docs.map((d) => d.data());
  shelves.set(db, { seq, movies });
  return movies;
}

export async function collectionApi(db, source, verb, path, data) {
  const match =
    /^(movies|watches|wishlist|settings|import|purge)(?:\/([A-Za-z0-9_-]+))?(?:\/(buy))?$/.exec(
      path,
    );
  check(match, 404, 'not_found');
  const [, kind, key, buy] = match;
  if (key) id.parse(key);
  if (kind === 'settings') check(!key && ['GET', 'PUT', 'DELETE'].includes(verb));
  else if (kind === 'import' || kind === 'purge') check(!key && verb === 'POST');
  else if (buy) check(kind === 'wishlist' && key && verb === 'POST');
  else check(key ? ['GET', 'DELETE', 'PATCH'].includes(verb) : ['GET', 'POST'].includes(verb));
  const root = db.collection(kind);
  const ref = kind === 'settings' ? root.doc('app') : key ? root.doc(key) : root.doc();
  if (verb === 'GET') {
    if (!key && kind === 'movies') return readMovies(db);
    if (!key && kind !== 'settings') return (await root.get()).docs.map((d) => d.data());
    const doc = await ref.get();
    check(doc.exists || kind === 'settings', 404, 'not_found');
    return doc.data() ?? null;
  }
  if (verb !== 'DELETE') check(data && typeof data === 'object' && !Array.isArray(data));
  return versioned(db, FieldValue.serverTimestamp, source, async (tx, changes) => {
    const stamp = new Date().toISOString();
    if (kind === 'import') return merge(db, tx, changes, data);
    if (kind === 'purge') {
      const { ids } = z.strictObject({ ids: z.array(id).min(1).max(400) }).parse(data);
      for (const row of await tx.getAll(...ids.map((i) => db.collection('wishlist').doc(i)))) {
        if (Date.parse(row.data()?.deletedAt) <= Date.now() - 30 * 86400000)
          changes.set(row.ref.path, null);
      }
      return { deleted: changes.size };
    }
    const save = (value) => {
      changes.set(ref.path, value);
      return value ?? { deleted: ref.id };
    };
    if (kind === 'settings') return save(verb === 'PUT' ? settings.parse(data) : null);
    const existing = key ? await required(tx, ref) : null;
    if (kind === 'watches') return editWatch(db, tx, changes, verb, ref, existing, data, stamp);
    if (verb === 'DELETE') {
      if (kind === 'movies') {
        const siblings = await tx.get(db.collection('watches').where('movieId', '==', key));
        for (const row of siblings.docs) changes.set(row.ref.path, null);
      }
      return save(null);
    }
    if (kind === 'movies') {
      if (!key) return save(newMovie(data, stamp, ref.id));
      return save({ ...existing, ...movie.partial().parse(data), updatedAt: stamp });
    }
    if (buy) {
      const { format: disc } = z.strictObject({ format }).parse(data);
      const { tmdbId, title, titleDe, year, releaseDate, posterPath, runtime, genreIds, note } =
        existing;
      const film = newMovie(
        {
          tmdbId,
          title,
          titleDe: titleDe ?? null,
          year,
          releaseDate: releaseDate ?? null,
          posterPath,
          runtime,
          genreIds: genreIds ?? [],
          personalNote: note ?? null,
          copies: [{ format: disc }],
        },
        stamp,
        db.collection('movies').doc().id,
      );
      changes.set('movies/' + film.id, film);
      save(null);
      return film;
    }
    if (kind === 'wishlist') {
      return save(
        key
          ? { ...existing, ...wish.partial().parse(data) }
          : {
              ...wish.parse({ ...defaults(stamp), buyable: true, deletedAt: null, ...data }),
              id: ref.id,
            },
      );
    }
    throw new Problem(404, 'not_found');
  });
}
