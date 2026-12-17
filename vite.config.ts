/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// `base: './'` makes the build work from any GitHub Pages sub-path (username.github.io/jj-randomizer/).
export default defineConfig({
  base: './',
  plugins: [preact()],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
