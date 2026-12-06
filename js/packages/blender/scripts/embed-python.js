// Regenerates src/cycles-source.ts from python/vim3d_cycles.py so CommonJS and ESM builds carry the script.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, '../python/vim3d_cycles.py'), 'utf8');
writeFileSync(join(__dirname, '../src/cycles-source.ts'),
  `// Generated from python/vim3d_cycles.py by scripts/embed-python.js; do not edit.\nexport const cyclesSource = ${JSON.stringify(source)};\n`);
