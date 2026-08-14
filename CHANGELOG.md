# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
