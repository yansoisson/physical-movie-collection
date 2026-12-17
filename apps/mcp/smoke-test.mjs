/**
 * End-to-end check of the MCP server.
 *
 * The server is pinned to the Firestore emulator here, so this can never reach
 * real data no matter where it is run from.
 *
 *   pnpm emulators      # in one terminal
 *   pnpm mcp:smoke      # in another
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// Resolved against this file, not the working directory, so `pnpm mcp:smoke`
// from the repo root and `node smoke-test.mjs` from here both work.
const HERE = dirname(fileURLToPath(import.meta.url));

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.PHYSICAL_MOVIES_PROJECT_ID = 'demo-movies';
const db = getFirestore(initializeApp({ projectId: 'demo-movies' }));
const head = db.doc('journal/head');
if (!(await head.get()).exists) await head.create({ seq: 0, start: FieldValue.serverTimestamp() });
await db.terminate();
const transport = new StdioClientTransport({
  command: join(HERE, 'node_modules', '.bin', 'tsx'),
  args: [join(HERE, 'src', 'index.ts')],
  env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
  stderr: 'inherit',
});

const client = new Client({ name: 'smoke', version: '1.0.0' });
await client.connect(transport);

const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  const body = res.content?.[0]?.text ?? '';
  return { isError: Boolean(res.isError), body };
};

console.log('\n=== tools ===');
const { tools } = await client.listTools();
for (const tool of tools) console.log(`  ${tool.name} — ${tool.title}`);

console.log('\n=== empty collection ===');
console.log((await call('list_collection', {})).body);

console.log('\n=== search TMDB for a receipt line ===');
const search = await call('search_movies', { query: 'Superman', year: 2025 });
console.log(search.body.slice(0, 400));
const first = JSON.parse(search.body)[0];

console.log('\n=== dry run ===');
console.log(
  (
    await call('add_purchases', {
      dryRun: true,
      items: [
        { tmdbId: first.tmdbId, format: 'combo', purchasedAt: '2026-08-14', edition: 'Steelbook' },
      ],
    })
  ).body,
);

console.log('\n=== collection still empty after dry run ===');
console.log(JSON.parse((await call('list_collection', {})).body).movieCount);

console.log('\n=== real import ===');
console.log(
  (
    await call('add_purchases', {
      items: [
        { tmdbId: first.tmdbId, format: 'combo', purchasedAt: '2026-08-14', edition: 'Steelbook' },
        { title: 'A Disc TMDB Has Never Heard Of', year: 1999, runtime: 90, format: 'hd' },
      ],
    })
  ).body,
);

console.log('\n=== same receipt imported twice ===');
console.log(
  (
    await call('add_purchases', {
      items: [{ tmdbId: first.tmdbId, format: 'combo', purchasedAt: '2026-08-14' }],
    })
  ).body,
);

console.log('\n=== a second, genuinely different purchase of the same film ===');
console.log(
  (
    await call('add_purchases', {
      items: [{ tmdbId: first.tmdbId, format: '4k', purchasedAt: '2026-09-01' }],
    })
  ).body,
);

console.log('\n=== final collection ===');
console.log((await call('list_collection', {})).body);

console.log('\n=== bad input ===');
console.log((await call('add_purchases', { items: [{ format: 'hd' }] })).body);

await client.close();
process.exit(0);
