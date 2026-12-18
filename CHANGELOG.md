# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- Invite-only Google guest access, a read-only catalogue and private watchlists.
  Guests can ask to borrow films without revealing availability or other requests.
- Format and genre filters, public sort options and printing for guests.
  Guests can save the full catalogue or the current selection as PDF.
- Owner program keys for the [collection API](docs/API.md), including a read-only
  feed of active borrowing requests.
- Transactional version history for the app, program keys and MCP. Restore by
  revision or time with a preview and stale-version protection.
- An HTTPS Function in Europe with zero minimum instances and randomized warm-up
  requests every 10–14 minutes, verified local backups and emulator tests.

### Deployment

- Blaze and the [journal initialization](docs/SETUP.md) are required. The client
  SDK now has read-only access for one verified owner. Restart old MCP processes
  and reload existing tabs after deployment.

### Earlier additions

- **MCP server** (`apps/mcp`) for adding discs from outside the app — the case
  it exists for is photographing a till receipt and having every film on it
  land in the collection. Looks each line up on TMDB, adds a copy to a film
  already owned rather than a duplicate entry, skips a receipt line it has
  imported before, and supports `dryRun`.
- **Locations.** Name the places your discs actually live — the living room,
  a parent's place, the box in the cellar — in Settings, and set which one a
  disc belongs to on the copy itself. The collection filters by it, so "what
  can we actually watch tonight" is one tap. One location is the default, and
  a disc that does not name one counts as being there: everything already on
  the shelf was placed the moment the first location was added, and deleting a
  location never leaves a disc nowhere.
- **Print, or save as PDF.** From the collection, with covers, honouring the
  filters and sort you are looking at. Made for the half hour before people
  come over: put it on the table and everyone reads it at once instead of
  passing a phone around. It waits for every cover to load before offering the
  print dialogue — counting them off as they arrive — and forces the light
  palette so a shelf printed from dark mode does not come out as pages of
  black ink. Sixty-six films come to four A4 pages, twenty to a page, and no
  film is ever cut in half by a page break.
- **The sort now follows you.** Collection and wishlist both keep their sort
  order in the collection itself rather than in the browser tab, so setting it
  once is enough — on the phone and on the laptop. The filters stay per tab,
  because which films you are looking at right now is a passing thought.
- **Suggestions on the Add screen.** With nothing typed it now shows what is
  trending on TMDB this week, so the screen opens with something to look at
  rather than an empty search box. Series cannot appear, and anything that
  never played in a cinema is left out — a film that only ever went to a
  streaming service is one you will never find on a shelf. Films already on the
  shelf or already on the wishlist are left out too.
- **Wishlist rework.** Entries can be tagged as out now or not out yet, and
  filtered on it. The full filter set from the collection — search, format,
  genre, sort and direction — minus the ones that only mean something for
  something you own. Removing asks first and moves the entry to a trash that
  keeps it for 30 days, with restore and delete-for-good. Two or three columns
  on a wide screen, since a wishlist outgrows a shelf.
- **Exact release dates** from TMDB, and the release sort now uses them, so
  films from the same year fall in the order they came out rather than
  arbitrarily. It replaces the old sort by year, which was the same ordering
  with less information; a film TMDB only gives a year for leads its year.
  Existing entries were backfilled.
- Lists remember where you had scrolled to when you come back from a film, and
  a film, the Insights page and the rest open at the top rather than inheriting
  the position you were at.

### Fixed

- Films were sliced in half at every page break when printing. The cards were
  grid items, and a grid item spanning a page boundary gets cut however loudly
  `break-inside: avoid` asks otherwise; they are laid out a row at a time
  now, and a row is an ordinary block box, which browsers do keep whole.
- The print button could be pressed again while the browser was still building
  the pages, quietly queueing a second dialogue behind the first. It now
  disables itself with a spinner beside it until the browser says it has
  finished — not until `window.print()` returns, which it does immediately,
  ten seconds or more before Safari puts the sheet on screen. Both signals are
  listened for, since Safari has long been unreliable about `afterprint` and
  the print media query is the workaround that works there.
- Covers are decoded before the print button opens rather than during
  printing, which moves part of that wait into the one that has a spinner and
  a count on it.
- The format filters overlapped: "Full HD" returned combo packs too. The three
  are now exclusive — 4K means only 4K, Full HD means only Full HD, and
  4K + Full HD means both.
- Coming back from a film still landed at the top of the shelf. The position
  was saved as the screen came down, by which point the browser had already
  clamped the scroll to the shorter page underneath — so every tap on a poster
  wrote away the position it was meant to keep.
- Tapping a text field on iOS zoomed the page in and left it scrolling
  sideways, because the fields were 15px and Safari force-zooms anything under
  16px.
- The collection's sort and filters reset whenever you opened a movie and came
  back, because they lived in component state that unmounted with the screen.
  They are now remembered for the browser tab.
- The content column sat against the sidebar instead of centring, because the
  desktop rule overrode `margin: 0 auto`.
- `index.html` was served with `max-age=3600`, so a deploy could take an hour
  to reach anyone. `cleanUrls` means the request path is `/`, which never
  matched the rule written for `/index.html`.
- The page could pan sideways on iOS, taking the fixed bottom bar with it.
  `overflow-x: hidden` on the body turns it into a scroll container; replaced
  with `overflow-x: clip` on the root and the body.

## [1.0.0] — 2026-08-14

First release.

### Added

- **Collection.** Poster-wall grid with a format-coloured spine on every tile,
  play counts, and a marker for discs that have never been played. Search
  across titles, German titles, directors, editions and borrowers. Filter by
  format, played state, availability and genre; sort by title, date added,
  release year, last played, times played or runtime. Titles are filed
  ignoring leading articles, the way a shelf is.
- **Multiple copies per movie**, each recording what is physically in the case:
  a 4K UHD disc, a Full HD Blu-ray, or a combo pack holding both. Editions,
  purchase dates and notes per copy.
- **Watch logging.** One tap records "watched, just now"; an expandable sheet
  adds a backdate, a rating out of five and a note. Full watch history per
  movie, editable and deletable.
- **Insights.** Watch time all-time and this year, plays per month, most
  played, rating distribution, genre breakdown, and the share of the shelf that
  has been played. The collection's format composition is shown as a
  proportional shelf strip.
- **Recommendations.** Never-played discs first, longest-unopened leading, then
  favourites not seen in a long time, weighted by your own ratings. Discs
  currently lent out are excluded. "Surprise me" picks one at random, weighted.
- **Wishlist**, with a one-step "I bought it" that moves an entry onto the
  shelf.
- **Loan tracking** per copy, with a filter and a marker on the poster wall.
- **Export and import** of the whole collection as one JSON file, merging by
  id rather than duplicating.
- **English and German**, defaulting to the system language and overridable in
  Settings.
- **Light and dark themes**, following the system and overridable.
- **Google sign-in** with an owner allowlist enforced inside `firestore.rules`,
  managed by `pnpm claim`. A fresh deployment is closed to everybody until it
  is claimed.
- **TMDB integration** for artwork, runtimes, synopses, genres, directors and
  German titles, with manual entry as a fallback and when no token is set.

### Notes

- Runs entirely on the Firebase free (Spark) plan. No Cloud Functions, no
  billing account.
- Statistics use a runtime snapshot taken when each watch is logged, so a later
  TMDB correction never rewrites past watch time.

[1.0.0]: https://github.com/yansoisson/physical-movies/releases/tag/v1.0.0
