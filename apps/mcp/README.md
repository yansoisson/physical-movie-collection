# MCP server

Puts discs on the shelf from outside the app. The reason it exists: photograph
a receipt, have it read, and get every film on it into the collection without
typing anything into a phone.

It is an [MCP](https://modelcontextprotocol.io) server over stdio, so any MCP
client can drive it. The repo ships a `.mcp.json`, so Claude Code offers it
automatically when you open this project.

## Tools

| Tool                 | What it does                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `list_collection`    | Everything already owned, with formats and case counts — so an existing film gains a copy rather than a duplicate entry |
| `search_movies`      | TMDB search, to turn an abbreviated receipt line into a `tmdbId`                                                        |
| `add_purchases`      | Writes the discs. Supports `dryRun`                                                                                     |
| `add_wishlist_items` | For titles seen but not bought                                                                                          |

## Setup

### 1. Credentials

The server writes to Firestore from outside a browser, so it uses the Firebase
Admin SDK and a service-account key.

> **This key bypasses `firestore.rules` completely.** It has administrative access. Treat it like a password: it is git-ignored, and it should
> never be committed, pasted into a chat, or copied onto a shared machine.

Firebase console → **Project settings → Service accounts → Generate new private
key**, then save it as:

```
apps/mcp/service-account.json
```

Or point `PHYSICAL_MOVIES_SERVICE_ACCOUNT` at it, or use
`gcloud auth application-default login` and let the server pick that up.

### 2. Everything else

Read from the repo's `.env.local`, the same file the web app uses:

- `VITE_FIREBASE_PROJECT_ID` — which project to write to
- `TMDB_READ_TOKEN` (legacy `VITE_TMDB_READ_TOKEN` also works) — optional; without it, films can only be added by hand

Run the [journal setup](../../docs/SETUP.md) before importing. Restart older processes after upgrading. All three write operations use the same journal as the HTTP API.

## Using it

The intended exchange is roughly:

> **You:** _(photo of a receipt)_ add these
>
> The client reads the lines, calls `search_movies` for each, then
> `add_purchases` with `dryRun: true` and shows you what it matched. You correct
> anything wrong — receipts abbreviate titles and rarely state the format
> unambiguously — and it runs the import for real.

Two things make this safe to repeat:

- **`dryRun` changes nothing.** Always the first call.
- **Purchase dates make an import idempotent.** A copy in the same format
  bought on the same date is treated as a receipt line that has already been
  imported and is skipped, so running the same receipt twice does not duplicate
  it. Without a `purchasedAt` there is nothing to match on, and a second run
  adds a second copy — which is also the correct answer when you genuinely own
  two.

## Checking it works

```bash
pnpm emulators      # in one terminal
pnpm mcp:smoke      # in another
```

The smoke test always points the server at the Firestore emulator, so it can
never reach real data. It walks the whole flow: search, dry run, import,
re-import the same receipt, add a second genuine copy, and reject bad input.
