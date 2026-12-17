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

test('a host adds kinds of its own to any asset that has kinds, and a scene asks for them by name or writes a definition', () => {
  const contexts = assets([], { kinds: { 'geo:car': { patrol: { from: 'sedan', choices: { top: 'sign' }, colors: { color: '#101820' } } }, 'geo:person': { guard: { from: 'professional', choices: { hat: 'cap' } } }, 'geo:bench': { long: { from: 'park', numbers: { length: 4 } } } } });
  const outputs = (text: string) => {
    const compiled = compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\n' + text }, { contexts });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const frame = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
    return frame.value.contexts.geo.map(node => node.outputs.geometry as unknown as { positions: number[] });
  };
  const [patrol, written, guard, capped, long, park, street] = outputs(`node /geo/a geo:car\nset kind patrol
node /geo/b geo:car\nset definition {"from": "sedan", "choices": {"top": "sign"}, "colors": {"color": "#101820"}}
node /geo/c geo:person\nset kind guard\nnode /geo/d geo:person\nset kind professional\nset hat cap
node /geo/e geo:bench\nset kind long\nnode /geo/f geo:bench\nset kind park
node /geo/g geo:street\nset length 30\nset people 0\nset cars 0\nset definition {"road": {"width": 7}, "walk": {"width": 3}, "furniture": [{"type": "geo:bench", "props": {"kind": "long"}, "every": 10, "start": 5}]}\n`);
  // A host's kind is the same thing as its definition written in the scene, and as the settings set one by one.
  expect(patrol).toEqual(written);
  expect(guard).toEqual(capped);
  const wide = (mesh: { positions: number[] }) => { const xs = mesh.positions.filter((_, i) => i % 3 === 0); return Math.max(...xs) - Math.min(...xs); };
  expect(wide(long)).toBeCloseTo(4, 1);
  expect(wide(park)).toBeLessThan(3);
  // A street stands a host's kind of a part along itself.
  expect((street as unknown as { geometries: unknown[] }).geometries.length).toBeGreaterThan(1);
  expect(() => assets([], { kinds: { 'geo:plant': { fig: {} } } })).toThrow('No asset geo:plant that takes kinds: there are geo:car, geo:motorcycle, geo:tram, geo:person');
});

test('the guide to digital assets: every scene on it builds, and it lists every package and every node that takes a definition', () => {
  const guide = readFileSync(resolve(__dirname, '../../../docs/assets.md'), 'utf8');
  const contexts = assets([], { kinds: { 'geo:car': { patrol: { from: 'sedan', choices: { top: 'sign' }, colors: { color: '#101820' } } }, 'geo:person': { guard: { from: 'professional', choices: { hat: 'cap' } } }, 'geo:bench': { long: { from: 'park', numbers: { length: 4 } } } } });
  const scenes = [...guide.matchAll(/(?:^ {4}\S.*\n)+/gm)].map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.startsWith('node '));
  expect(scenes.length).toBeGreaterThanOrEqual(4);
  for (const text of scenes) {
    const compiled = compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\n' + text }, { contexts });
    if ('diagnostics' in compiled) throw new Error(text + JSON.stringify(compiled.diagnostics));
    const frame = evaluateFrame(compiled.value, 0);
    expect([text, 'diagnostics' in frame ? frame.diagnostics : []]).toEqual([text, []]);
  }
  // The host's kinds it shows are the ones built here.
  expect(guide).toContain("'geo:car': { patrol: { from: 'sedan', choices: { top: 'sign' }, colors: { color: '#101820' } } },");
  for (const one of assetPackages) {
    expect(guide).toContain('`' + one.name + '`');
    for (const type of one.kinded) expect([type, guide.includes('`' + type + '`')]).toEqual([type, true]);
  }
});

test('every node of every package is on its package\'s page and in the specification, and the scenes that show a definition build', () => {
  const root = resolve(__dirname, '../../..'), spec = readFileSync(resolve(root, 'docs/SPEC.md'), 'utf8');
  for (const one of assetPackages) {
    const page = readFileSync(resolve(root, one.page), 'utf8');
    for (const node of one.install([]).find(context => context.name === 'geo')!.nodeTypes) {
      expect([one.name, node.type, page.includes(node.type)]).toEqual([one.name, node.type, true]);
      expect([node.type, spec.includes('`' + node.type + '`')]).toEqual([node.type, true]);
    }
  }
  const builds = (file: string, heading: string, count: number): void => {
    const page = readFileSync(resolve(root, file), 'utf8'), section = page.slice(page.indexOf(heading));
    expect(page).toContain(heading);
    const scenes = [...section.matchAll(/(?:^ {4}\S.*\n)+/gm)].map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.startsWith('node ')).slice(0, count);
    expect(scenes).toHaveLength(count);
    for (const text of scenes) {
      const compiled = compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\n' + text }, { contexts: assets() });
      if ('diagnostics' in compiled) throw new Error(text + JSON.stringify(compiled.diagnostics));
      const frame = evaluateFrame(compiled.value, 0);
      expect([text, 'diagnostics' in frame ? frame.diagnostics : []]).toEqual([text, []]);
    }
  };
  builds('docs/plants/README.md', '## A plant of your own', 2);
  builds('docs/buildings/README.md', '## A building from rules', 1);
  builds('docs/vehicles/README.md', '## A kind of your own', 1);
  builds('docs/people/README.md', '## A kind of your own', 1);
  builds('docs/streets/README.md', '## A kind of your own', 1);
});

test('every package has a name, a line about it and a page that is there, and the README lists them all', () => {
  const root = resolve(__dirname, '../../..'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
  expect(assetPackages.map(one => one.name)).toEqual(['@vim3d/patterns', '@vim3d/vehicles', '@vim3d/people', '@vim3d/streets', '@vim3d/structures', '@vim3d/parks', '@vim3d/plants', '@vim3d/buildings']);
  for (const one of assetPackages) {
    expect(one.about.length).toBeGreaterThan(20);
    expect(readFileSync(resolve(root, one.page), 'utf8').length).toBeGreaterThan(500);
    expect(readme).toContain(`| \`${one.name}\` | ${one.about} |`);
  }
});
