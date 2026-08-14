import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
) as { version: string };

export default defineConfig({
  plugins: [react()],
  // The repo root holds .env.local so one file configures the whole monorepo.
  envDir: fileURLToPath(new URL('../../', import.meta.url)),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // The Firebase SDK is ~600 kB on its own and is split out deliberately
    // below, so the default 500 kB warning only ever fires for that chunk.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Firebase is large and changes rarely; keeping it in its own chunk
        // means an app-only deploy does not invalidate it in the cache.
        manualChunks(id: string) {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
