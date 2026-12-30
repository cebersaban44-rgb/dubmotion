// Bundles engine/ and copies extension/ next to it. Started by tools/build.mjs, which adds the rest.
import path from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

export default defineConfig({
  root: path.join(root, 'engine'),
  base: './',
  publicDir: path.join(root, 'extension'),
  build: {
    outDir: path.join(root, 'dist', 'extension'),
    emptyOutDir: true, // only this folder; the zip and the notes of a release are beside it
    target: 'es2022',
    minify: false, // the store's reviewers, and anybody else, can read what runs
    rollupOptions: { input: path.join(root, 'engine', 'offscreen.html') },
  },
  worker: { format: 'es' },
});
