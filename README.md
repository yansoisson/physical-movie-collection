# Physical Movies

A self-hosted tracker for a physical Blu-ray and 4K UHD collection. It knows
what is on your shelf, what is in each case, and every time you played it.

The owner runs a private Firebase project on Blaze. Invited guests can browse
the complete film catalogue, keep a watchlist and ask to borrow films.

- **Shelf, not library.** A movie can be owned more than once, and each case
  records what is physically inside it: a 4K UHD disc, a Full HD Blu-ray, or a
  combo pack with both.
- **Watch log.** One tap records "watched, just now". Expand it to backdate,
  rate out of five and leave a note.
- **Statistics.** Watch time all-time and this year, plays per month, most
  played, rating spread, genres, and how much of the shelf you have actually
  got round to.
- **Recommendations.** Discs you bought and never played, longest-unopened
  first, then favourites you have not seen in a long time. Anything currently
  lent out is left off the list, because you cannot watch it.
- **Wishlist** for the discs you are still hunting, and **loan tracking** for
  the ones at a friend's place.
- **English and German**, following your system language and overridable.
- **Light and dark**, following your system theme and overridable.
- Built mobile-first — the phone layout is the one that got the attention.

Movie data and artwork come from [TMDB](https://www.themoviedb.org). This
product uses the TMDB API but is not endorsed or certified by TMDB.

## Owner and guests

Enable Google sign-in and configure one verified owner UID. See the
[setup instructions](docs/SETUP.md) before deploying a fresh instance.
The **Settings** screen is the control panel for invitations, guest access,
borrowing requests, API keys and version history.

- Each invitation works once and expires after seven days. Anyone holding
  an unused link can claim it with a verified Google account. Share privately.
- Guests receive titles, release date, year, synopsis, poster, runtime, directors, genres
  and distinct disc formats. Personal notes, viewing data, copy details,
  purchases, loans, locations, the owner's wishlist and statistics stay private.
- Guests can combine genre and format filters with free-text searches across
  titles, years, genres and directors. They can sort by title, release date
  or runtime in either direction. The print button opens the full catalogue
  by default and offers the current selection when it is narrower. Both can
  be saved as PDF through the browser's print dialog.
- A watchlist is visible only to its guest. A request is visible to that guest
  and the owner. Requests are independent of availability and other guests.
  Revoking access deletes the guest profile and both lists.
- Each owner-issued API key can read all borrowing requests including email
  addresses and fully edit the collection. [API guide and examples](docs/API.md).
- Every collection change from this app, the API and the bundled MCP server
  participates in the same journal. The owner can preview and restore the
  collection by version or time for up to a year after activation. Restoring
  creates a new revision. Access grants, credentials, guest lists and
  device-specific preferences stay separate. See [data model](docs/DATA_MODEL.md).

## Development

```bash
pnpm install --frozen-lockfile
npm ci --prefix functions
pnpm dev
```

By default Vite uses the project's deployed API. For isolated tests see
[local emulators](docs/SETUP.md#local-emulators).

## Deploying

```bash
pnpm deploy           # build and deploy hosting, functions, rules and indexes
pnpm deploy:hosting   # just the app
pnpm deploy:rules     # rules and indexes
```

Hosting serves `apps/web/dist` as a single-page app. Everything Vite
fingerprints is cached for a year and immutable; the HTML is not cached at all,
so a deploy is live the moment it finishes.

### Custom domains

After adding one under **Hosting → Add custom domain**, add it to
**Authentication → Settings → Authorized domains** as well. Sign-in fails with
`auth/unauthorized-domain` until you do — the hosting domain and the domain
Google will accept a sign-in from are two separate lists.

## Commands

| Command           | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `pnpm dev`        | Vite dev server                                       |
| `pnpm build`      | production build into `apps/web/dist`                 |
| `pnpm preview`    | serve the production build locally                    |
| `pnpm check`      | typecheck, lint and unit tests                        |
| `pnpm test`       | unit tests (core domain logic)                        |
| `pnpm test:rules` | security-rule tests against the emulator              |
| `pnpm emulators`  | Auth, Firestore and Functions emulators               |
| `pnpm test:api`   | demo-only HTTP integration tests                      |
| `pnpm backup`     | local, private snapshot of the four owner collections |
| `pnpm format`     | Prettier                                              |

## Importing from a receipt

`apps/mcp` is an [MCP](https://modelcontextprotocol.io) server that adds discs
from outside the app: photograph a till receipt, have an assistant read it, and
the films land in the collection without anything being typed into a phone. It
looks each line up on TMDB, adds a copy to a film you already own rather than a
duplicate entry, and skips a line it has imported before.

It needs a Firebase service-account key, which **bypasses `firestore.rules`
entirely** — see [apps/mcp/README.md](apps/mcp/README.md) before setting it up.
The repo ships a `.mcp.json`, so Claude Code offers the server when you open
this project.

## Project layout

A monorepo, so the domain logic is not welded to the web UI.

```
apps/
  web/                 Vite + React + TypeScript app
  mcp/                 MCP server for importing purchases from a receipt
packages/
  core/                framework-agnostic domain layer
    types              movies, copies, watches, wishlist, loans
    search             normalising search, filters, shelf-order sorting
    stats              watch time, formats, per-month, ratings, genres
    recommendations    what to play tonight
    tmdb               TMDB client
    i18n               English and German catalogues, formatters
scripts/
  claim.mjs            configure a single owner for a new instance
  test-api.mjs         owner and guest HTTP tests
  test-rules.mjs       exercise firestore.rules against the emulator
docs/
functions/             HTTP API, access control and transactional journal
firestore.rules        restrict live reads to the owner, deny client writes
```

`packages/core` is consumed straight from TypeScript source — there is no build
step for it, and no `dist` to keep in sync.

## Testing

```bash
pnpm test          # domain logic: stats, recommendations, search, import/export, i18n
pnpm test:rules    # security rules, needs the emulator running
```

The tests use isolated identities in the Firebase emulators. They cover
direct access, invitation redemption, request visibility, program keys,
collection changes, restoring by timestamp and undoing a restore.

```bash
pnpm emulators     # in one terminal
pnpm test:rules && pnpm test:api    # in another
```

## Notes

- The app needs a connection. Private live views use an in-memory cache.
- Settings → Export creates a portable file of movies, watches, active wishlist
  items and settings. Import merges by ID. The private backup also includes trash.
- The European HTTPS function scales to zero. A [cloud timer](docs/SETUP.md#keeping-the-function-warm)
  makes five short calls per hour to reduce cold starts, with no reserved instance.

## License

MIT — see [LICENSE](LICENSE).
