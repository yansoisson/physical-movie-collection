# Self-hosting

Start to finish, on the Firebase free plan. Around fifteen minutes.

## 1. Prerequisites

```bash
node --version       # 22.12 or newer
pnpm --version       # 10 or newer
firebase --version   # 14 or newer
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
pnpm install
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

None of these are secrets. They identify your project; they do not grant access
to it. `firestore.rules` is what grants access.

## 5. Add a TMDB key (optional but recommended)

Without one you can still add every movie by hand, but you lose posters,
runtimes, synopses and German titles — and runtimes are what watch-time
statistics are built from.

1. Create a free account at [themoviedb.org](https://www.themoviedb.org).
2. **Settings → API → Create → Developer**, fill in the form.
3. Copy the **API Read Access Token** — the long string starting `eyJ`, not the
   short v3 key — into `VITE_TMDB_READ_TOKEN` in `.env.local`.

The token ships inside the built app. That is expected: it is read-only against
a public catalogue, and TMDB issues it for exactly this kind of use.

## 6. Lock the database down

Do this before you put anything in it.

```bash
pnpm deploy:rules
```

Your instance now has an empty allowlist, which means it is closed to everyone,
including you.

## 7. Claim it

```bash
pnpm dev
```

Open http://localhost:5173 and sign in with Google. You will land on a locked
screen showing your user ID. Copy it, and in another terminal:

```bash
pnpm claim <your-user-id>
```

That adds you to the allowlist in `firestore.rules` and deploys them. Reload the
page — you are in.

## 8. Deploy

```bash
pnpm deploy
```

Your app is live at `https://<project-id>.web.app`. Add it to your phone's home
screen and it behaves like an app.

### A custom domain

**Hosting → Add custom domain**, then follow the DNS records it gives you.

Then — and this is the step that catches people — add the same domain under
**Authentication → Settings → Authorized domains**. Firebase Hosting and
Firebase Auth keep separate lists, and until the domain is on the second one,
signing in from it fails with `auth/unauthorized-domain`.

## Managing access later

```bash
pnpm claim --list                # who has access
pnpm claim <user-id>             # add someone (a second device, a partner)
pnpm claim --remove <user-id>    # revoke
```

Everyone on the list shares one shelf — this is a household app, not a
multi-tenant one. Each person who wants their _own_ collection deploys their
own copy.

## Local development against the emulators

Nothing you do here touches your real data.

```bash
pnpm emulators          # terminal 1
```

Set `VITE_FIREBASE_EMULATORS=true` in `.env.local`, then:

```bash
pnpm dev                # terminal 2
```

The emulator has its own allowlist state, so claim it there too. Run
`pnpm test:rules` to check the rules behave.

Remember to unset `VITE_FIREBASE_EMULATORS` before building for production.

## Troubleshooting

**The locked screen never goes away after claiming.**
Check `pnpm claim --list` shows your id, confirm the deploy succeeded, and hard
reload. The rules take a few seconds to propagate.

**`auth/unauthorized-domain` on sign-in.**
Add the domain under **Authentication → Settings → Authorized domains**.
`localhost` and `<project>.web.app` are there by default.

**Sign-in pop-up closes immediately.**
Some mobile browsers block pop-ups. Allow them for the site and retry.

**Search finds nothing.**
Either `VITE_TMDB_READ_TOKEN` is missing, or the v3 key was pasted instead of
the read access token. The Add screen says which.

**`Missing or insufficient permissions` in the console.**
Expected before the instance is claimed — the app shows the locked screen for
exactly this.
