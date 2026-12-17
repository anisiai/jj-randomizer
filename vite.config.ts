/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// `base: './'` makes the build work from any GitHub Pages sub-path (username.github.io/jj-randomizer/).
export default defineConfig({
  base: './',
  plugins: [preact()],
  // Spotify only accepts 127.0.0.1 (not "localhost") as a local redirect address.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
