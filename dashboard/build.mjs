// Bundles the React + MUI dashboards (dashboard/src) into dashboard/public/dist/app.js and app.css.
//
//   npm run build          production build (minified), the output is committed so the site runs without a build step
//   npm run build:watch    rebuild on every change
//   node dashboard/build.mjs --dev   quick unminified build with source maps (used by `npm run dev`)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const watch = process.argv.includes('--watch');
const dev = watch || process.argv.includes('--dev');
const outdir = path.join(root, 'dashboard', 'public', 'dist');

const options = {
  absWorkingDir: root,
  entryPoints: { app: 'dashboard/src/index.jsx' },
  outdir,
  bundle: true,
  format: 'iife',
  target: ['chrome110', 'safari16', 'firefox110'],
  jsx: 'automatic',
  minify: !dev,
  sourcemap: dev ? 'linked' : false,
  legalComments: 'none',
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'assets/[name]-[hash]',
  define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') },
  logLevel: 'info',
};

fs.rmSync(outdir, { recursive: true, force: true });       // no stale bundles or fonts from earlier builds

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log('watching dashboard/src ...');
} else {
  await esbuild.build(options);
}
