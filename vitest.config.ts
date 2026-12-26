import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests run the app's own modules in Node, without the Cloudflare plugin.
// `cloudflare:workers` is replaced by a stand-in; the database is real SQLite.
export default defineConfig({
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
      'cloudflare:workers': fileURLToPath(
        new URL('./tests/helpers/workers.ts', import.meta.url)
      )
    }
  },
  test: { include: ['tests/**/*.test.ts'] }
});
