/* TEMPORARY end-to-end check of the MCP server against the emulator. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({
  command: './node_modules/.bin/tsx',
  args: ['src/index.ts'],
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
