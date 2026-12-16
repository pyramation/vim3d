import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame } from '@vim3d/core';

import { assetPackages, assets, withSkies } from '../dist/index.js';

test('one call installs every package, each of its nodes once', () => {
  const geo = assets().find(context => context.name === 'geo')!, types = geo.nodeTypes.map(node => node.type);
  expect(new Set(types).size).toBe(types.length);
  for (const type of ['geo:pattern', 'geo:water', 'geo:car', 'geo:tram', 'geo:person', 'geo:street', 'geo:grid', 'geo:lamp', 'geo:plant', 'geo:hedge', 'geo:building', 'geo:row']) expect(types).toContain(type);
  // Each package adds to what is there: the count is the sum of them one at a time.
  let count = 0;
  for (const one of assetPackages) count += one.install([]).find(context => context.name === 'geo')!.nodeTypes.length;
  expect(types.length).toBe(count);
  // Added to a host's own contexts, which are kept.
  const host = [{ name: 'host', stage: 'geo' as const, nodeTypes: [] }];
  expect(assets(host).map(context => context.name)).toContain('host');
});

test('a scene uses a node of every package with nothing to import, and a sky by name', () => {
  const text = `vim3d 2
include skies/fair.vim3d
node /geo/street geo:street
node /geo/cab geo:car
node /geo/tree geo:plant
set kind oak
node /geo/house geo:building
node /geo/wall geo:pattern
set kind brick
add geo
name street
connect /geo/street/geometry /obj/street/geometry
add geo
name cab
connect /geo/cab/geometry /obj/cab/geometry
add geo
name tree
connect /geo/tree/geometry /obj/tree/geometry
add geo
name house
connect /geo/house/geometry /obj/house/geometry
`;
  const compiled = compileScene({ path: '/s/s.vim3d', text }, { contexts: assets(), readFile: withSkies() });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const frame = evaluateFrame(compiled.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.objects.filter(one => one.kind === 'geo').length).toBeGreaterThanOrEqual(4);
});

test('every package has a name, a line about it and a page that is there, and the README lists them all', () => {
  const root = resolve(__dirname, '../../../..'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
  expect(assetPackages.map(one => one.name)).toEqual(['@vim3d/patterns', '@vim3d/vehicles', '@vim3d/people', '@vim3d/streets', '@vim3d/plants', '@vim3d/buildings']);
  for (const one of assetPackages) {
    expect(one.about.length).toBeGreaterThan(20);
    expect(readFileSync(resolve(root, one.page), 'utf8').length).toBeGreaterThan(500);
    expect(readme).toContain(`| \`${one.name}\` | ${one.about} |`);
  }
});
