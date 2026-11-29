import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    // The browser imports the shared engine from "/engine/*" (served by Express); map it for tests.
    alias: [{ find: /^\/engine\//, replacement: fileURLToPath(new URL('./src/engine/', import.meta.url)) }],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      // Views + Leaflet wiring are verified with headless-browser E2E runs (see README → Testing).
      include: ['src/**/*.js', 'public/js/{dom,render,trip,ui}.js', 'public/js/components/*.js'],
      exclude: ['src/server.js', 'src/engine/types.js'],
      reporter: ['text', 'html'],
    },
  },
});
