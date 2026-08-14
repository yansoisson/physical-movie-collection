# Physical Movies

A self-hosted tracker for a physical Blu-ray and 4K UHD collection. It knows
what is on your shelf, what is in each case, and every time you played it.

Every copy is hosted by the person who owns the shelf: you run it on your own
Firebase project, on the free plan, and nobody else can read your collection.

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

## How access works

This is the part worth reading before you deploy.

Firebase Auth cannot be closed to new sign-ins without Cloud Functions, which
need a billing account. So this app does not try to. Instead:

1. **Anyone may sign in with Google.** Signing in on its own grants nothing.
2. **Reading or writing anything requires being on an allowlist**, which lives
   inside `firestore.rules` and is enforced by Firestore itself. An account
   that is not on it sees a locked screen and no data — ever.
3. **A fresh deployment has an empty allowlist**, so it is closed to everybody,
   including you, from the first minute.
4. **You claim it** by signing in, copying the user ID the locked screen shows
   you, and running one command:

   ```bash
   pnpm claim <your-user-id>
   ```

   That writes the id into `firestore.rules` and deploys them. Reload, and you
   are in. Everyone else stays locked out.

The allowlist lives in the rules rather than in a document because a document
can be read by the client and needs a lookup on every request, whereas a rule
cannot be touched from a browser at all and costs nothing to evaluate. Changing
who has access means editing rules and deploying, which needs CLI access to
your Firebase project.

```bash
pnpm claim --list              # who currently has access
pnpm claim --remove <user-id>  # revoke an account
```

### If you forked this

The committed `firestore.rules` carries the original owner's user ID. That
grants nothing in your project: Firebase user IDs are scoped to one Firebase
project, so an inherited id matches nobody in yours. Clear it anyway if you
would rather start from an empty list:

```bash
pnpm claim --list
pnpm claim --remove <the-inherited-id>
```

You can verify all of this yourself — see [Testing](#testing).

## Requirements

| Tool           | Version | Notes                                        |
| -------------- | ------- | -------------------------------------------- |
| Node.js        | ≥ 22.12 | `.nvmrc` pins 22.17.0                        |
| pnpm           | ≥ 10    | pinned via `packageManager`                  |
| firebase-tools | ≥ 14    | `npm install -g firebase-tools`              |
| Java           | ≥ 17    | only for the emulators and `pnpm test:rules` |

A Firebase project on the **free Spark plan** is enough. There are no Cloud
Functions, no billing account and no server to run.

## Setting it up, from scratch

Written for someone who has never used Firebase. About twenty minutes, and it
costs nothing — everything here fits inside Google's free tier.

**What you are actually doing:** Firebase is Google's hosting-and-database
service. You will create your own Firebase project, which gives you a database
only you can read and a web address to reach it from. This repo is the app that
runs on top. Nobody else's copy touches yours.

### 1. Install three tools

```bash
node --version    # need 22.12 or newer — nodejs.org
npm install -g pnpm firebase-tools
```

### 2. Make a Firebase project

Go to the [Firebase console](https://console.firebase.google.com) and sign in
with a Google account.

1. **Create a project.** Any name. Turn Google Analytics **off** — it is not
   used and only adds prompts.
2. **Build → Authentication → Get started → Google → Enable.** Choose a support
   email, save. This is how you will sign in. Google is the only method the app
   offers.
3. **Build → Firestore Database → Create database.** Pick the location closest
   to you — it is permanent — and choose **production mode**. That starts the
   database locked, which is what you want; step 5 replaces those rules with
   this app's.
4. **Project settings (the gear) → Your apps → Web (`</>`)**. Give it any
   nickname and register it. Skip the "add the SDK" instructions that follow —
   the next step handles it.

### 3. Connect your checkout

```bash
git clone https://github.com/yansoisson/physical-movie-collection.git physical-movies
cd physical-movies
pnpm install

firebase login          # opens a browser
firebase use --add      # pick the project you just made, call the alias "default"
```

Now copy Firebase's settings into a local file the app reads:

```bash
cp .env.example .env.local
firebase apps:sdkconfig WEB
```

That prints a block of values. Put each one into the matching `VITE_FIREBASE_*`
line in `.env.local`. These are not secrets — they name your project, they do
not open it.

### 4. Add a TMDB key

Optional, but without it you get no posters, no runtimes and no synopses, and
watch-time statistics need runtimes.

Make a free account at [themoviedb.org](https://www.themoviedb.org), then
**Settings → API → Create → Developer**. Copy the **API Read Access Token** —
the long string beginning `eyJ`, not the short key — into `VITE_TMDB_READ_TOKEN`
in `.env.local`.

### 5. Lock the database, then claim it

```bash
pnpm deploy:rules
```

Your database is now closed to everyone, including you. That is deliberate.

```bash
pnpm dev
```

Open http://localhost:5173 and sign in with Google. You will land on a locked
screen showing your user ID — that is expected. Copy it, and in a second
terminal:

```bash
pnpm claim <the-user-id-from-the-screen>
```

Reload the page. You are in, and nobody else can get in.

### 6. Put it online

```bash
pnpm deploy
```

Your app is live at `https://<your-project-id>.web.app`. Open it on your phone
and add it to the home screen.

Adding your own domain, running against local emulators, and what to do when
something misbehaves: **[docs/SETUP.md](docs/SETUP.md)**.

## Deploying

```bash
pnpm deploy           # build, then push hosting + rules + indexes
pnpm deploy:hosting   # just the app
pnpm deploy:rules     # just the security rules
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

| Command           | What it does                             |
| ----------------- | ---------------------------------------- |
| `pnpm dev`        | Vite dev server                          |
| `pnpm build`      | production build into `apps/web/dist`    |
| `pnpm preview`    | serve the production build locally       |
| `pnpm check`      | typecheck, lint and unit tests           |
| `pnpm test`       | unit tests (core domain logic)           |
| `pnpm test:rules` | security-rule tests against the emulator |
| `pnpm emulators`  | Firebase Auth + Firestore emulators      |
| `pnpm claim`      | manage the owner allowlist               |
| `pnpm format`     | Prettier                                 |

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
  claim.mjs            manage the owner allowlist
  test-rules.mjs       exercise firestore.rules against the emulator
docs/
firestore.rules        access control, including the allowlist
```

`packages/core` is consumed straight from TypeScript source — there is no build
step for it, and no `dist` to keep in sync.

## Testing

```bash
pnpm test          # domain logic: stats, recommendations, search, import/export, i18n
pnpm test:rules    # security rules, needs the emulator running
```

The rules tests mint tokens for different users and providers and check them
against the real rules engine: that an unclaimed instance is closed to
everybody, that a claimed one is closed to everybody but its owners, that a
non-Google provider is refused, and that collections outside the schema stay
shut. `firestore.rules` is restored afterwards.

```bash
pnpm emulators     # in one terminal
pnpm test:rules    # in another
```

## Notes

- **No analytics, no third-party scripts.** The app talks to Firebase and to
  TMDB, and nothing else.
- **Not an offline app.** Firestore caches your collection locally so a warm
  start renders instantly, but there is no service worker, so the app itself
  needs a connection to load. Adding one later is a small change.
- **Your data is yours.** Settings → Export downloads every movie, copy, watch
  and wishlist entry as one JSON file; import merges it back. Documents are
  plain JSON with ISO dates, so an export is exactly what is stored.
- **A future native app** is why the domain logic lives in `packages/core`
  rather than in the React tree. Nothing else has been built for it yet.

## License

MIT — see [LICENSE](LICENSE).
