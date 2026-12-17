# Self-hosting

The project uses Firebase Blaze with a second-generation HTTPS function.
The configured minimum of one instance incurs idle charges. See the
[Firebase runtime guide](https://firebase.google.com/docs/functions/manage-functions#keep_a_minimum_number_of_instances_warm).

## 1. Prerequisites

```bash
node --version       # 22.12 or newer
pnpm --version       # 10 or newer
firebase --version   # tested with 15.32.0
```

If you use `nvm`, `nvm use` picks up the version in `.nvmrc`.

```bash
npm install -g pnpm firebase-tools
```

## 2. Create a Firebase project

1. Go to the [Firebase console](https://console.firebase.google.com) and
   **Add project**. Google Analytics is not used — turn it off.
2. **Build → Authentication → Get started → Google → Enable.** Pick a support
   email and save. Google is the only sign-in method this app uses.
3. **Build → Firestore Database → Create database.** Choose a location near
   you, and start in **production mode** — the rules in this repo replace the
   defaults on your first deploy anyway.

> The location you pick for Firestore is permanent, so choose the region you
> actually live in.

## 3. Register a web app

In the console: **Project settings → Your apps → Web (`</>`)**, give it a
nickname, and skip Firebase Hosting setup on that screen — the CLI handles it.

Or from the terminal:

```bash
firebase login
firebase apps:create web "Physical Movies"
```

## 4. Configure this checkout

```bash
pnpm install --frozen-lockfile
npm ci --prefix functions
firebase use --add        # pick your project, name the alias "default"

cp .env.example .env.local
firebase apps:sdkconfig WEB
```

Copy the values from that output into `.env.local`:

| Config field        | `.env.local` variable               |
| ------------------- | ----------------------------------- |
| `apiKey`            | `VITE_FIREBASE_API_KEY`             |
| `authDomain`        | `VITE_FIREBASE_AUTH_DOMAIN`         |
| `projectId`         | `VITE_FIREBASE_PROJECT_ID`          |
| `storageBucket`     | `VITE_FIREBASE_STORAGE_BUCKET`      |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
| `appId`             | `VITE_FIREBASE_APP_ID`              |

The web configuration identifies your project. The Function and Firestore rules check access.

## 5. Add a TMDB key (optional but recommended)

Without one you can still add every movie by hand, but you lose posters,
runtimes, synopses and German titles — and runtimes are what watch-time
statistics are built from.

1. Create a free account at [themoviedb.org](https://www.themoviedb.org).
2. **Settings → API → Create → Developer**, fill in the form.
3. Set `TMDB_READ_TOKEN` in `functions/.env.<project-id>` for the owner and
   in `.env.local` for MCP. Keep both out of Git. The owner receives the
   read-only token after signing in. The guest bundle needs no TMDB credentials.

## 6. Configure a new instance

This repository is configured for an existing private shelf. On a new project,
set the region in `firebase.json` and `functions/index.mjs`, and replace the
runtime service account email. The account needs Firestore access
(`roles/datastore.user`) and permission to verify Firebase Auth users
(`roles/firebaseauth.viewer`). Use the project's own account.

Sign in once with Google, then copy your UID from Firebase Authentication.
For a new instance you can first deploy Hosting alone to complete that sign-in.
Set the single UID in both rules and Functions with
`pnpm claim <uid> --replace`. This edits local files. Check `pnpm claim --list`
before deploying. Use the invitation UI for guests.

For the administrative scripts put the project's private Admin SDK credential
at `apps/mcp/service-account.json` as described in the [MCP guide](../apps/mcp/README.md).
Keep this file private. It bypasses the rules.

## 7. Activate versioning

For an existing shelf first run `pnpm backup`. The output is a private JSON
snapshot in the ignored `backups/` directory, verified against one consistent
read of movies, watches, wishlist and settings. Secure this file as personal data.

```bash
pnpm deploy:functions
pnpm deploy:rules
node scripts/start-history.mjs
pnpm deploy:hosting
```

The initialization script only creates the missing starting point. Existing
collection data stays in place. Old web clients can no longer write directly
once the rules are live. Reload open tabs and restart old MCP processes.
For later releases use `pnpm deploy`. For a custom domain, add it to both
Hosting and Authentication → Settings → Authorized domains.

## Local emulators

Use Java 21 and the Node version from `.nvmrc`. Run `pnpm emulators` in one
terminal and `pnpm test:rules && pnpm test:api` in another. The tests use
`demo-movies` with local Auth, Firestore and Functions. The API tests initialize
a local journal and synthetic users. Never point automated tests at real data.

For a local browser session run
`VITE_FIREBASE_PROJECT_ID=demo-movies VITE_FIREBASE_EMULATORS=true pnpm dev`
using a configured checkout. Keep development servers on trusted networks.
