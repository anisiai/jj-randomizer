/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

// `base: './'` makes the build work from any GitHub Pages sub-path (username.github.io/jj-randomizer/).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [preact()],
  // The Playwright build (`--mode e2e`) uses test songs with real-looking Spotify IDs,
  // because the shipped samples are placeholders that the app refuses to send to Spotify.
  resolve:
    mode === 'e2e'
      ? { alias: [{ find: /^\.\/data\/songs\.json$/, replacement: fileURLToPath(new URL('./e2e/songs.fixture.json', import.meta.url)) }] }
      : {},
  // Spotify only accepts 127.0.0.1 (not "localhost") as a local redirect address.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    include: ['src/**/*.test.ts'],
  },
}));
