import { copyFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';
import { texPlugin } from './src/build/tex-plugin.ts';

// The app is built into one offline file. The build copies it to index.html in the
// repository root, which is the file GitHub Pages serves and people download.
export default defineConfig({
  root: 'src',
  base: './',
  plugins: [
    texPlugin(),
    preact(),
    viteSingleFile(),
    {
      name: 'publish-to-root',
      apply: 'build',
      closeBundle() {
        copyFileSync('dist/index.html', 'index.html');
      },
    },
  ],
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 1e8 },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
});
