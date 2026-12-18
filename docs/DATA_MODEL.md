# Data model

One private shelf with four versioned Firestore paths.

```
movies/{movieId}      a title you own, with its cases embedded
watches/{watchId}     one viewing
wishlist/{itemId}     something you do not own yet
settings/app          locations, defaultLocationId, collectionSort, wishlistSort
```

## Conventions

Collection dates use ISO strings. The journal and access records use
server timestamps. Firestore rejects undefined values. Older entries can
omit optional fields. The owner subscribes to all four paths. Filtering,
sorting and statistics run in the browser.

## `movies/{movieId}`

```ts
{
  id: string;                  // matches the document id
  tmdbId: number | null;       // null for hand-entered titles
  title: string;               // English; the display title in English
  titleDe: string | null;      // German title, when it differs
  originalTitle: string | null;
  year: number | null;
  releaseDate: string | null;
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
  locationId?: string | null;
  purchasedAt: string | null;  // ISO date, yyyy-mm-dd
  loan: {                      // present only while it is lent out
    to: string;
    since: string;             // ISO date
    note: string | null;
  } | null;
}
```

`combo` means one case holding two discs, a UHD and a Blu-ray.
`movieHasFormat()` recognises both resolutions. In the catalogue,
`formatBucket()` groups a combo case and two separate 4K and HD cases
under the same exclusive “4K + Full HD” filter for guests and the owner.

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
  releaseDate: string | null;
  posterPath: string | null;
  runtime: number | null;
  desiredFormat: '4k' | 'hd' | 'combo' | null;
  genreIds: number[];
  buyable: boolean;                    // false while a film is still in cinemas
  deletedAt: string | null;            // set while in the trash
  note: string | null;
  addedAt: string;
}
```

A removed entry is not deleted: `deletedAt` is stamped and it stays readable
for 30 days so a mis-tap can be undone. Purging happens opportunistically when
the owner opens the app. The server verifies each expiry and journals the purge.

Entries written before these fields existed are filled in on read by
`normalizeWishlistItem`: no genres, buyable (that is why they were listed), and
not deleted.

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

## Access and history

Only the verified Google owner can read private documents directly. All client
writes are denied, including the owner's. The HTTPS function verifies Firebase ID
tokens or hashed program keys. Guest routes use the authenticated UID and a
fixed allowlist of public film properties. A guest has exactly one private
`guests/{uid}` document. Watchlists and requests contain opaque film IDs.
Request timestamps are visible only to the owner. Access records, key hashes
and invitations have no Firestore client permissions. Program keys have
collection access and read-only access to the request list.

The catalogue exposes the movie's `releaseDate` for chronological ordering.
Guest filters use their own per-user session key. Guest print cards are built
only from the public film data and include the title, poster, year, format and
runtime. The guest renderer has no dependency on owner settings, private
filters, disc counts, locations, viewing history or loan state.

Each change reads `journal/head` in a transaction. The function or local MCP
server records the previous value of each changed document, including a null
marker for a newly created document. The same transaction creates an immutable
`revisions/{sequence}` record with a server timestamp, updates the live documents
and advances the counter. Large compressed payloads are split into
`revisionParts`. The client cannot provide history values or the journal clock.

For a chosen instant the server reverses every later revision in descending
sequence order, failing on a gap. The preview and restore check the head number
to reject a stale preview. A restore writes only changed paths and journals its
own preimages. Versions are selectable for 366 days starting at activation.
Firestore TTL targets 368 days to leave a cleanup margin. No earlier versions
can be inferred from the original documents.

The history is protected from app and API users. Project administrators and
holders of Admin SDK credentials can bypass rules. Avoid direct database edits,
including older MCP processes. The design assumes a personal shelf small enough
for a restore to fit one [Firestore transaction](https://firebase.google.com/docs/firestore/manage-data/transactions).
Oversize transactions fail atomically. Keep independent backups. Device
preferences, guest profiles and security grants are outside the rewind scope.
