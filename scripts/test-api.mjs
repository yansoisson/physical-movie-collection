import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import owner from '../functions/owner.json' with { type: 'json' };
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const projectId = 'demo-movies';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
const app = initializeApp({ projectId });
const db = getFirestore(app);
const host = 'http://127.0.0.1:5001/' + projectId + '/europe-west1/shelf/api/';
const auth = getAuth(app);
const enc = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');

async function login(uid, provider = 'google.com') {
  const email = uid + '@example.com';
  if (!(await auth.getUser(uid).catch(() => null)))
    await auth.createUser({ uid, email, emailVerified: true });
  const now = Math.ceil(Date.now() / 1000);
  return (
    enc({ alg: 'none', typ: 'JWT' }) +
    '.' +
    enc({
      iss: 'https://securetoken.google.com/' + projectId,
      aud: projectId,
      sub: uid,
      user_id: uid,
      iat: now,
      auth_time: now,
      exp: now + 3600,
      email,
      email_verified: true,
      firebase: { sign_in_provider: provider, identities: { [provider]: [uid] } },
    }) +
    '.'
  );
}

let checks = 0;
function client(token) {
  return async (path, method = 'GET', body, status = 200) => {
    const res = await fetch(host + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.equal(
      res.status,
      status,
      method + ' ' + path + ' ' + res.status + ' ' + text.slice(0, 200),
    );
    checks++;
    return JSON.parse(text);
  };
}
try {
  for (const path of ['hourly', 'warm']) {
    const timer = await fetch(new URL('../internal/' + path, host), { method: 'POST' });
    assert.equal(timer.status, 401);
    checks++;
  }
  const head = db.doc('journal/head');
  if (!(await head.get()).exists)
    await head.create({ seq: 0, start: FieldValue.serverTimestamp() });
  const nonce = Date.now().toString();
  const ownerApi = client(await login(owner.uid));
  const a = client(await login('alice' + nonce));
  const b = client(await login('bob' + nonce));
  await client('invalid')('session', 'POST', {}, 401);
  await client(await login(owner.uid, 'password'))('session', 'POST', {}, 403);
  assert.equal((await ownerApi('session', 'POST', {})).role, 'owner');
  assert.equal((await a('session', 'POST', {})).role, 'locked');
  await a('guest', 'GET', undefined, 403);
  const invite = async () => (await ownerApi('admin/invitations', 'POST', {})).token;
  const revoked = await ownerApi('admin/invitations', 'POST', {});
  await ownerApi('admin/invitations/' + revoked.id, 'DELETE');
  assert.equal((await a('session', 'POST', { invite: revoked.token })).role, 'expired');
  const link = await invite();
  assert.equal((await a('session', 'POST', { invite: link })).role, 'guest');
  assert.equal((await b('session', 'POST', { invite: link })).role, 'expired');
  assert.equal((await b('session', 'POST', { invite: await invite() })).role, 'guest');
  for (const route of [
    'v1/movies',
    'v1/requests',
    'v1/watches',
    'admin',
    'admin/history',
    'v1/settings',
    'v1/wishlist',
  ])
    await a(route, 'GET', undefined, 403);
  await a('v1/movies', 'POST', { title: 'x' }, 403);
  await a('v1/movies/id', 'DELETE', undefined, 403);
  const key = await ownerApi('admin/apiKeys', 'POST', { label: 'Test' });
  const api = client(key.token);
  await api('admin', 'GET', undefined, 403);
  await api('admin/restore', 'POST', {}, 403);
  await api('v1/revisions', 'GET', undefined, 404);
  await api('v1/movies', 'POST', { title: 'x', watchCount: 200 }, 400);
  const start = (await ownerApi('admin/history')).head;
  const film = await api('v1/movies', 'POST', {
    title: 'Test ' + nonce,
    releaseDate: '2002-03-04',
    personalNote: 'PRIVATE',
    runtime: 100,
    copies: [
      {
        format: 'hd',
        edition: 'PRIVATE',
        purchasedAt: '2000-01-01',
        locationId: 'PRIVATE',
        loan: { to: 'PRIVATE', since: '2000-01-02' },
      },
    ],
  });
  const path = 'v1/movies/' + film.id;
  await api(path, 'PATCH', { id: 'forged' }, 400);
  await api(path, 'PATCH', { personalNote: 'PRIVATE 2' });
  assert.equal((await api(path)).personalNote, 'PRIVATE 2');
  await api(
    'v1/import',
    'POST',
    { movies: [], watches: [], wishlist: [{ id: '../revisions/1' }] },
    400,
  );
  const old = await api('v1/watches', 'POST', {
    movieId: film.id,
    watchedAt: '1991-04-04T20:00:00Z',
  });
  await api('v1/watches/' + old.id, 'DELETE');
  assert.equal((await api(path)).watchCount, 0);
  const currentMovie = async () => (await api('v1/movies')).find((m) => m.id === film.id);
  assert.equal((await currentMovie()).watchCount, 0);
  const w = await api('v1/watches', 'POST', { movieId: film.id, note: 'PRIVATE', rating: 5 });
  assert.equal((await currentMovie()).watchCount, 1);
  assert.equal((await api(path)).watchCount, 1);
  await api('v1/watches/' + w.id, 'PATCH', { rating: 6 }, 400);
  await api('v1/watches/' + w.id, 'PATCH', { watchedAt: '2001-01-02T03:04:05Z', rating: 4 });
  assert.equal((await api(path)).lastWatchedAt, '2001-01-02T03:04:05.000Z');
  const catalogue = await a('guest');
  await a('guest/requests/' + 'f'.repeat(64), 'PUT', {}, 404);
  await a('guest/requests/' + film.id, 'PUT', {}, 404);
  const guestFilm = catalogue.movies.find((m) => m.title === film.title);
  assert.deepEqual(
    Object.keys(guestFilm).sort(),
    [
      'id',
      'title',
      'titleDe',
      'originalTitle',
      'year',
      'releaseDate',
      'runtime',
      'posterPath',
      'overviewEn',
      'overviewDe',
      'directors',
      'genreIds',
      'formats',
    ].sort(),
  );
  assert.equal(guestFilm.releaseDate, '2002-03-04');
  assert(!JSON.stringify(guestFilm).includes('PRIVATE'));
  const req = 'guest/requests/' + guestFilm.id;
  await a('guest/watchlist/' + guestFilm.id, 'PUT', {});
  await a(req, 'PUT', {});
  const other = await b('guest');
  assert.deepEqual(other.requests, []);
  assert.deepEqual(other.watchlist, []);
  assert.deepEqual(other.movies, catalogue.movies);
  await b(req, 'PUT', {});
  assert.deepEqual((await a('guest')).requests, [guestFilm.id]);
  assert.deepEqual((await b('guest')).requests, [guestFilm.id]);
  // An owner-only change must leave both the contents and the order of the
  // public catalogue untouched, even when the last lent copy returns.
  await api(path, 'PATCH', {
    addedAt: '2019-01-02T03:04:05Z',
    copies: [{ format: 'hd', locationId: 'PRIVATE' }],
  });
  await api('v1/watches/' + w.id, 'PATCH', { note: 'PRIVATE 3' });
  assert.deepEqual((await a('guest')).movies, catalogue.movies);
  const admin = await ownerApi('admin');
  const rows = await api('v1/requests');
  assert.deepEqual(rows, admin.requests);
  const related = rows.filter((r) => r.movieId === film.id);
  assert.equal(related.length, 2);
  assert.deepEqual(related.map((r) => r.email).sort(), [
    'alice' + nonce + '@example.com',
    'bob' + nonce + '@example.com',
  ]);
  assert(
    related.every((r) => r.title === film.title && Number.isFinite(Date.parse(r.requestedAt))),
  );
  await api('v1/requests', 'POST', {}, 404);
  await a('v1/requests', 'GET', undefined, 403);
  assert(!JSON.stringify(admin).includes('watchlist'));
  await b(req, 'DELETE');
  assert.equal((await api('v1/requests')).filter((r) => r.movieId === film.id).length, 1);
  assert.deepEqual((await a('guest')).requests, [guestFilm.id]);
  await ownerApi('admin/guests/alice' + nonce, 'DELETE');
  assert.equal((await api('v1/requests')).filter((r) => r.movieId === film.id).length, 0);
  await a('guest', 'GET', undefined, 403);
  const wish = await api('v1/wishlist', 'POST', { title: 'Test Wish' });
  await api('v1/wishlist/' + wish.id + '/buy', 'POST', { format: '4k' });
  await api('v1/settings', 'PUT', {
    locations: [],
    defaultLocationId: null,
    collectionSort: { key: 'added', direction: 'desc' },
    wishlistSort: { key: 'title', direction: 'asc' },
  });
  const previous = (await ownerApi('admin/history')).head;
  const at = new Date().toISOString();
  await api(path, 'DELETE');
  assert.equal(await currentMovie(), undefined);
  assert(!(await b('guest')).movies.some((m) => m.id === guestFilm.id));
  await b(req, 'PUT', {}, 404);
  await api('v1/watches/' + w.id, 'GET', undefined, 404);
  const after = (await ownerApi('admin/history')).head;
  assert.equal((await ownerApi('admin/history/' + after)).recent[0].seq, previous);
  await ownerApi('admin/preview', 'POST', { head: after, at: '2001-01-01T00:00:00Z' }, 400);
  const plan = await ownerApi('admin/preview', 'POST', { head: after, at });
  assert.equal(plan.target, previous);
  assert.equal(plan.counts.watches, 1);
  await ownerApi('admin/restore', 'POST', { head: after, seq: previous });
  assert.equal((await currentMovie()).watchCount, 1);
  assert.equal((await api(path)).watchCount, 1);
  assert.equal((await api('v1/watches/' + w.id)).rating, 4);
  await ownerApi('admin/restore', 'POST', { head: after, seq: start }, 409);
  await ownerApi('admin/restore', 'POST', { head: after + 1, seq: after });
  await api(path, 'GET', undefined, 404);
  await ownerApi('admin/restore', 'POST', { head: after + 2, seq: start });
  await ownerApi('admin/apiKeys/' + key.id, 'DELETE');
  await api('v1/movies', 'GET', undefined, 401);
  console.log(checks + ' HTTP checks passed. Guest isolation, API writes and time travel OK.');
} finally {
  await db.terminate();
}
