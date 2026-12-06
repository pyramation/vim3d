const { build } = require('esbuild');
const { join } = require('node:path');

const viewer = join(__dirname, '../viewer');
const out = join(__dirname, '../dist/viewer');

Promise.all([['threejs', 'threejs.ts'], ['blocks', 'blocks.tsx']].map(([name, entry]) => build({
  entryPoints: [join(viewer, entry)],
  outfile: join(out, `${name}.js`),
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
}))).catch(() => process.exit(1));
