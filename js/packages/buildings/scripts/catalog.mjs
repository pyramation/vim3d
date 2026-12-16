#!/usr/bin/env node
// Writes the catalogue of buildings, docs/buildings/README.md, from the built package, with its paint charts.
// With --render it also renders every picture, through the built command line and a browser:
//
//   node js/packages/buildings/scripts/catalog.mjs [--render [name-prefix]] [--browser <executable>]
//
// Pictures are saved as JPEGs with `sips` (macOS) or ImageMagick's `magick`.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { buildingCatalog, catalogMarkdown } = createRequire(import.meta.url)('../dist/index.js');
const docs = resolve(here, '../../../../docs/buildings'), images = join(docs, 'images');
const args = process.argv.slice(2), flag = name => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const catalog = buildingCatalog();
mkdirSync(images, { recursive: true });
writeFileSync(join(docs, 'README.md'), catalogMarkdown(catalog));
for (const paints of catalog.paints) writeFileSync(join(images, `paints-${paints.name}.svg`), paints.chart);
const pictures = [...catalog.kinds, ...catalog.paints, ...catalog.parts].flatMap(entry => entry.pictures).concat(catalog.options, catalog.row.pictures);
console.log(`docs/buildings/README.md: ${catalog.kinds.length} kinds, ${catalog.parts.length} parts, ${pictures.length} pictures`);

if (args.includes('--render')) {
  const only = flag('--render'), wanted = pictures.filter(picture => !only || only.startsWith('--') || picture.name.startsWith(only));
  const browser = flag('--browser') ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  const cli = resolve(here, '../../cli/dist/cli.js'), work = mkdtempSync(join(tmpdir(), 'vim3d-catalog-'));
  const magick = spawnSync('sips', ['--version']).status === 0 ? undefined : 'magick';
  try {
    for (const picture of wanted) {
      const scene = join(work, picture.name + '.vim3d'), out = join(work, picture.name);
      writeFileSync(scene, picture.scene);
      execFileSync(process.execPath, [cli, 'render', scene, '--frames', '0-0', '--out', out, '--ao', '--shadow-map-size', '4096',
        '--size', picture.size.join('x'), '--browser', browser], { stdio: ['ignore', 'ignore', 'inherit'] });
      const png = join(out, readdirSync(out).find(file => file.endsWith('.png'))), jpeg = join(images, picture.name + '.jpg');
      if (magick) execFileSync(magick, [png, '-quality', '76', jpeg]);
      else execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '76', png, '--out', jpeg], { stdio: 'ignore' });
      console.log('  ' + picture.name + '.jpg');
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
