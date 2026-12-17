# Working in this repo

Notes for future sessions. Conventions first, then the things that have already
cost time once.

## What this is

A self-hosted tracker for a physical Blu-ray and 4K UHD collection. pnpm
monorepo, Firebase Blaze and one HTTPS Function with minInstances set to zero. Cloud Scheduler and Cloud Tasks send warm-up requests. Live at
https://physical-movies.web.app and, once DNS is set up, at
movies.yansoisson.com.

```
apps/web        Vite + React + TypeScript, mobile-first
apps/mcp        MCP server for importing purchases from receipt screenshots
packages/core   domain layer: types, search, stats, recommendations, TMDB, i18n
functions/      HTTPS API, guest projection and collection journal
scripts/        backup, tests and single-owner setup
```

## The owner's preferences

- **German and English, equally.** English is the default; German applies when
  the browser's primary language is German. Every user-facing string lives in
  `packages/core/src/i18n/`. `pnpm test` fails if a key is missing from either
  catalogue.
- **Mobile is the priority.** The phone layout is the one that gets the care;
  desktop follows. Check any layout change at 390px before calling it done.
- **One clean repo.** No stray branches, no chaos. Commit in logical units with
  a message that explains _why_, not just what.
- **Say what is uncertain.** Flag assumptions rather than quietly guessing, and
  do not claim something is verified unless it was actually run.

## Conventions

- **Colour means format, and nothing else.** Amber is 4K UHD, Blu-ray blue is
  Full HD, a vertical split is a combo. The rest of the UI is near-monochrome.
  Do not introduce a brand accent colour.
- **The spine is the signature.** The format-coloured strip on the left edge of
  a poster tile, the same idea at collection scale on the Insights shelf strip.
- **Type:** Barlow Condensed for titles and labels (spine type is condensed),
  Archivo for everything else.
- **"Cinema film" means a TMDB release type of 2 or 3** (theatrical, limited
  or wide). Type 4 alone is a streaming exclusive and type 6 is TV. The Add
  screen's suggestions filter on this, which costs one `/movie/{id}/release_dates`
  request per candidate — there is no field on the trending response for it.
- **A location lives on the copy, not the movie**, because a copy is the thing
  that is physically somewhere. `locationId` absent means the default
  location, so nothing needed migrating and deleting a location cannot orphan
  a disc — see `packages/core/src/locations.ts`.
- **Theme and language are local; locations and sort order are not.** Anything
  about the device stays in the browser, anything about the collection goes in
  `settings/app` in Firestore and follows the user between devices.
- **Collection dates are ISO strings**. Server timestamps order journal entries.
- **A watch stores a runtime snapshot** so a later TMDB correction cannot
  rewrite past watch time.
- **Copies are embedded in the movie document**, not a subcollection.
- Run `pnpm check` (typecheck + lint + tests) and `pnpm format` before
  committing. CI runs both plus the security-rule tests.

## Traps that have already caught us

- **`cd` inside a Bash call persists to the next call.** An edit meant for the
  root `package.json` landed in `apps/mcp/package.json` because the shell was
  still in that directory — and the `ls` that was supposed to verify it
  resolved against the same wrong directory and passed. **Prefix commands with
  an absolute `cd`, and never verify a path with a relative check.**
- **`overflow-x: hidden` on the body is the wrong tool.** It makes the body a
  scroll container: iOS pans the viewport anyway, drags the fixed bottom bar
  with it, and `position: sticky` breaks. Use `overflow-x: clip` on both the
  root and the body.
- **Grid and flex tracks holding text need `min-width: 0`.** A `1fr` track's
  automatic minimum is its content's min-content width, and WebKit gives
  `<input>` an intrinsic width from its default `size`. This is the usual cause
  of a phone scrolling sideways, and it does not reproduce in Chrome.
- **Firebase Hosting applies every matching header rule, and a later rule wins
  for the same key.** The broad rule goes first, the specific one after.
- **`cleanUrls` means the request path is `/`, never `/index.html`.** A header
  rule written for `/index.html` never matches.
- **Text fields must never be under 16px.** iOS Safari force-zooms the page when
  a focused field's text is smaller, and the page then pans sideways until you
  pinch back out. Use `--text-field` (16px) for anything that takes typed
  input. Do not "fix" it with `maximum-scale=1` — that also removes pinch-zoom
  from anyone who needs it.
- **Auth persistence order matters on Safari.** `getAuth()` prefers IndexedDB,
  and Safari closes IndexedDB while a page is hidden — which is what the app is
  while the sign-in popup has focus. The login succeeds and then fails to
  persist with "Database is closing/hidden", so a working sign-in looks broken.
  `firebase.ts` uses `initializeAuth` with localStorage first for this reason.
- **Never deploy a build made against the emulators.** Setting
  `VITE_FIREBASE_EMULATORS=true` in `.env.local` bakes `127.0.0.1` into the
  bundle; it works on the machine that built it and silently breaks sign-in for
  everyone else. `pnpm deploy` now runs `pnpm check:bundle` first and refuses.
- **`window.print()` returning does not mean printing happened.** It hands
  the job over and comes back at once, well before the dialogue appears —
  measured at ten seconds in Safari. Drive any "printing…" state from the
  `afterprint` event _and_ a `matchMedia('print')` change, because Safari
  has long been unreliable about the former, plus a long timeout so the UI
  cannot get stuck if neither arrives.
- **A CSS grid does not paginate.** A grid item that spans a page boundary is
  sliced in half no matter what `break-inside: avoid` says. Lay printed
  content out one row at a time — a row is a block box, and browsers honour
  `break-inside` on those. `display: contents` on the row lets the same
  markup stay a responsive grid on screen.
- **An `<img>` that has not loaded prints as a blank box**, and a cached one
  fires `load` before React can attach a handler — so counting `onLoad`
  calls waits forever for an event that already happened. The print screen
  asks the images (`img.complete`) instead, with a timeout so one dead cover
  cannot block the page.
- **The old headless Chrome clamps windows to 500px wide** and then crops the
  screenshot, which looks exactly like a layout bug. Use CDP
  `Emulation.setDeviceMetricsOverride` for real device widths.

## Firebase

Project `physical-movies` uses Blaze. Install Functions dependencies with
`npm ci --prefix functions`. Owner UID configuration lives in `firestore.rules`
and `functions/owner.json`. Use Settings to invite guests. Keep all collection
writes inside `versioned()` including local MCP changes. See [setup](docs/SETUP.md)
and [API](docs/API.md). Keep backups, keys and environment files private.

```bash
pnpm dev            pnpm build           pnpm deploy
pnpm claim --list   pnpm deploy:rules    pnpm deploy:hosting
pnpm emulators      pnpm test:rules      pnpm mcp:smoke
```

A custom domain has to be added to **Authentication → Settings → Authorized
domains** as well as to Hosting, or sign-in fails with
`auth/unauthorized-domain`.

## Importing receipts

Screenshots go in `bills/` (git-ignored except `.gitkeep`). The MCP server in
`apps/mcp` reads them into the collection. It authenticates with
`apps/mcp/service-account.json`, which **bypasses `firestore.rules` entirely** —
treat it like a password and never print its contents.

The routine that works:

1. Read every screenshot before importing anything — one order often spans two
   images.
2. Resolve titles to TMDB ids. For more than a handful, a throwaway script
   against the TMDB API is far cheaper than one `search_movies` call each.
3. `add_purchases` with `dryRun: true`, check the titles that come back, then
   run it for real.
4. Verify with `list_collection` before deleting anything.

Reading formats off a German receipt:

| On the receipt                                                    | Format  |
| ----------------------------------------------------------------- | ------- |
| `(4K Ultra HD) (+ Blu-ray)`, `(4K-UHD+Blu-ray)`, `2-Disc Version` | `combo` |
| `(4K Ultra HD)` or `(4K-UHD)` with no Blu-ray mentioned           | `4k`    |
| `BD` alone, no 4K anywhere                                        | `hd`    |

A trailing `[Blu-ray]` is Amazon's category tag, not a second disc — ignore it.
`(+ Bonus-Disc)` is an extras disc and does not change the format.

**Box sets expand into individual films**, one `combo` copy each, with the set
named in `notes`. What was in the August 2026 sets:

- DC 5-Film-Collection — Man of Steel, Batman v Superman, Suicide Squad,
  Wonder Woman, Justice League
- Avatar 3-Movie-Collection — Avatar, The Way of Water, Fire and Ash
- James Bond Daniel Craig 5-Movie — Casino Royale, Quantum of Solace, Skyfall,
  Spectre, No Time to Die
- The Dark Knight Trilogy — Batman Begins, The Dark Knight, The Dark Knight
  Rises

The first three were inferred from the standard German editions rather than
read off the receipt. Worth confirming against the shelf.
