const { buildSync } = require('esbuild');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

const license = readFileSync(join(dirname(require.resolve('three')), '../LICENSE'), 'utf8');

buildSync({
  entryPoints: [join(__dirname, '../dist/esm/gtao.js')],
  outfile: join(__dirname, '../dist/gtao.js'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  // Keep the renderer's Three.js peer while compiling its ESM-only addon to CommonJS.
  external: ['three'],
  alias: { 'three/addons/postprocessing/GTAOPass.js': require.resolve('three/addons/postprocessing/GTAOPass.js') },
  banner: { js: '/*\n' + license + '*/' },
});
