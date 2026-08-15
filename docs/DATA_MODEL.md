# Data model

Three top-level Firestore collections. One shelf per Firebase project, shared
by everyone on the allowlist.

```
movies/{movieId}      a title you own, with its cases embedded
watches/{watchId}     one viewing
wishlist/{itemId}     something you do not own yet
```

## Conventions

**Dates are ISO 8601 strings, not Firestore Timestamps.** An export is then
byte-for-byte what is stored, the same shapes work in a non-Firebase client,
and ISO strings sort lexicographically, which is all the ordering this app
needs. The cost is no server-side timestamps — acceptable for a single-owner
app.

**Optional fields are `null`, never absent or `undefined`.** Firestore rejects
`undefined`, so writes go through `pruneUndefined()` first.

**Nothing is paginated.** A personal shelf is a few hundred documents, so the
app subscribes to all three collections and does its filtering, sorting and
statistics in memory. That keeps search instant and means no composite indexes
to deploy — `firestore.indexes.json` is deliberately empty.

## `movies/{movieId}`

```ts
{
  id: string;                  // matches the document id
  tmdbId: number | null;       // null for hand-entered titles
  title: string;               // English; the display title in English
  titleDe: string | null;      // German title, when it differs
  originalTitle: string | null;
  year: number | null;
  runtime: number | null;      // minutes; drives every watch-time statistic
  posterPath: string | null;   // TMDB path like "/wZv2Xj.jpg", not a URL
  backdropPath: string | null;
  overviewEn: string | null;
  overviewDe: string | null;
  genreIds: number[];          // TMDB ids, localised at render time
  directors: string[];
  copies: Copy[];              // embedded, see below
  personalNote: string | null;
  addedAt: string;             // ISO datetime
  updatedAt: string;
  watchCount: number;          // denormalised from watches
  lastWatchedAt: string | null;// denormalised from watches
}
```

`watchCount` and `lastWatchedAt` are duplicated from the watch log so the grid
can sort and filter without loading it. They are written in the same atomic
batch as the watch itself, so the two can never disagree.

Genres are stored as TMDB ids rather than names so the document is
language-neutral; `genreName(id, locale)` resolves the label at render time.

### `Copy` — one case on the shelf

Embedded in the movie rather than a subcollection: a title has a handful of
copies at most, they are always read with the movie, and they are never queried
on their own.

```ts
{
  id: string;
  format: '4k' | 'hd' | 'combo';
  edition: string | null;      // "Steelbook", "Mediabook", "Director's Cut"
  notes: string | null;
  purchasedAt: string | null;  // ISO date, yyyy-mm-dd
  loan: {                      // present only while it is lent out
    to: string;
    since: string;             // ISO date
    note: string | null;
  } | null;
}
```

`combo` means one case holding two discs — a UHD _and_ a Blu-ray. It counts as
two discs, and it satisfies a "4K" filter and a "Full HD" filter both, because
it physically contains each. That rule lives in `movieHasFormat()` and is the
one piece of format logic worth knowing.

## `watches/{watchId}`

```ts
{
  id: string;
  movieId: string;
  watchedAt: string; // ISO datetime
  rating: number | null; // 1–5
  note: string | null;
  runtimeMinutes: number | null; // snapshot, see below
  createdAt: string;
}
```

`runtimeMinutes` is copied from the movie when the watch is logged rather than
read back at query time. If TMDB later corrects a runtime, past watch time
stays as it was — history does not get rewritten under you.

A one-tap log stores `watchedAt` = now with no rating or note. Backdating drops
the time at 20:00 rather than midnight, so a late-evening viewing does not land
in the previous month.

## `wishlist/{itemId}`

```ts
{
  id: string;
  tmdbId: number | null;
  title: string;
  titleDe: string | null;
  year: number | null;
  posterPath: string | null;
  runtime: number | null;
  desiredFormat: '4k' | 'hd' | 'combo' | null;
  genreIds: number[];
  buyable: boolean;                    // false while a film is still in cinemas
  deletedAt: string | null;            // set while in the trash
  note: string | null;
  addedAt: string;
}

A removed entry is not deleted: `deletedAt` is stamped and it stays readable
for 30 days so a mis-tap can be undone. Purging happens opportunistically when
the app loads, because the free plan has no server to run a scheduled job on.

Entries written before these fields existed are filled in on read by
`normalizeWishlistItem`: no genres, buyable (that is why they were listed), and
not deleted.
```

"I bought it" moves the entry into `movies` with one copy of the chosen format
and deletes the wishlist document, in a single batch.

## Export format

```json
{
  "schema": "physical-movies.export/1",
  "exportedAt": "2026-08-14T12:00:00.000Z",
  "appVersion": "1.0.0",
  "movies": [],
  "watches": [],
  "wishlist": []
}
```

Import merges by document id, so importing the same file twice updates rather
than duplicates. Entries that cannot be read are skipped and counted rather
than failing the whole file; watches pointing at a movie that is neither in the
file nor already on the shelf are dropped, because an orphan watch would
quietly skew every statistic. Affected movies get their `watchCount` and
`lastWatchedAt` recomputed afterwards.

The trailing `/1` is the schema version. A file from a newer version is
refused rather than half-read.

## Security

Every collection is gated on the same check:

```
request.auth != null
  && request.auth.token.firebase.sign_in_provider == 'google.com'
  && request.auth.uid in owners()
```

`owners()` returns a list literal that `pnpm claim` maintains between markers
in `firestore.rules`. An empty list — the state of a fresh deployment — closes
the instance to everybody. Collections outside the three above are denied
outright.

See `scripts/test-rules.mjs` for the tests that hold this up.
