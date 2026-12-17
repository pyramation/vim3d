import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { buildingCatalog, buildingKinds, buildingNodeTypes, buildings, catalogMarkdown } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/buildings')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = buildings();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const docs = resolve(__dirname, '../../../docs/buildings');
const catalog = buildingCatalog();
const pictures = [...catalog.kinds, ...catalog.paints, ...catalog.parts].flatMap(entry => entry.pictures).concat(catalog.options, catalog.row.pictures);

test('the catalogue page and the paint charts are what the package writes', () => {
  // Out of step? `node scripts/catalog.mjs` writes them again.
  expect(readFileSync(resolve(docs, 'README.md'), 'utf8')).toBe(catalogMarkdown(catalog));
  if (gallery) for (const paints of catalog.paints) expect(readFileSync(resolve(gallery, `paints-${paints.name}.svg`), 'utf8')).toBe(paints.chart);
});

test('every kind is described: what it is, each number, each paint by name', () => {
  expect(catalog.kinds.map(kind => kind.name)).toEqual(Object.keys(buildingKinds));
  for (const kind of catalog.kinds) {
    expect(kind.about.length).toBeGreaterThan(60);
    expect(kind.params.filter(param => !param.note).map(param => kind.name + '.' + param.name)).toEqual([]);
    // No note is left for a number the kind no longer has.
    expect(Object.keys(buildingKinds[kind.name].notes ?? {}).filter(name => !(name in buildingKinds[kind.name].params))).toEqual([]);
    // Paints have names, not places in a list, and each gives every colour the kind uses.
    expect(kind.paints.length).toBeGreaterThan(2);
    expect(kind.paints.filter(paint => /^\d+$/.test(paint))).toEqual([]);
    const family = catalog.paints.find(paints => paints.kinds.includes(kind.name));
    expect(family?.paints.map(paint => paint.name)).toEqual(kind.paints);
    for (const paint of family?.paints ?? []) expect(Object.keys(paint.colors).sort()).toEqual([...kind.colors].sort());
    // Lighter is lighter.
    const { full, image, panels, mass, drawn, stored } = kind.weight;
    expect(image).toBeLessThanOrEqual(full);
    expect(panels).toBeLessThan(full);
    expect(mass).toBeLessThanOrEqual(panels);
    expect(drawn).toBe(full);
    expect(stored).toBeLessThanOrEqual(full);
  }
  // An option is a number that is on from 0.5, and the kinds have them.
  const options = catalog.kinds.flatMap(kind => kind.params.filter(param => param.option).map(param => param.name));
  expect(options).toEqual(expect.arrayContaining(['quoins', 'pairs', 'gablet', 'turret', 'truss', 'garlands', 'shop', 'garage', 'balusters']));
});

test('every part node is in the catalogue with the numbers, choices and colours the node takes', () => {
  const nodes = buildingNodeTypes().filter(node => node.type !== 'geo:building' && node.type !== 'geo:grammar' && node.type !== 'geo:row' && node.type !== 'geo:lit' && node.type !== 'geo:blocks');
  expect(catalog.parts.map(part => part.type).sort()).toEqual(nodes.map(node => node.type).sort());
  for (const part of catalog.parts) {
    const node = nodes.find(one => one.type === part.type)!, props = node.props ?? [];
    const named = (type: string) => props.filter(prop => prop.type === type).map(prop => prop.name);
    // Its numbers, as they come.
    expect(Object.fromEntries(part.numbers.map(number => [number.name, number.value])))
      .toEqual(Object.fromEntries(props.filter(prop => prop.type === 'number' && prop.default !== undefined).map(prop => [prop.name, prop.default])));
    // Every word the node takes is a colour or a choice, and the other way round.
    expect([...part.colors, ...part.choices.map(choice => choice.name)].sort()).toEqual(named('string').sort());
    expect(part.glass).toBe((node.outputs ?? []).some(output => output.name === 'glass'));
    expect(part.about.length).toBeGreaterThan(30);
    expect(part.pictures.length).toBeGreaterThan(0);
  }
});

test('every picture is a scene that builds, with one thing for each label', () => {
  expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
  for (const picture of pictures) {
    const frame = value(evaluateFrame(value(compileScene({ path: picture.name + '.vim3d', text: picture.scene }, { contexts })), 0));
    const shown = frame.contexts.geo.filter(entry => entry.type !== 'geo:box');
    expect(shown).toHaveLength(picture.labels.length);
    // A building or a part is a mesh; a row is a list of them, each drawn at its lots.
    for (const entry of shown) expect(((entry.outputs.geometry as unknown as { indices?: number[]; geometries?: unknown[] }).indices ?? (entry.outputs.geometry as unknown as { geometries: unknown[] }).geometries).length).toBeGreaterThan(0);
    expect(picture.size[0]).toBe(1200);
    expect(picture.size[1]).toBeGreaterThanOrEqual(300);
    expect(picture.size[1]).toBeLessThanOrEqual(960);
  }
});

test('a row is in the catalogue with every setting its node takes', () => {
  const node = buildingNodeTypes().find(one => one.type === 'geo:row')!;
  const named = catalog.row.settings.flatMap(setting => setting.name.split('`, `'));
  expect(named.sort()).toEqual(node.props!.map(prop => prop.name).sort());
  expect(catalog.row.settings.filter(setting => setting.note.length < 20).map(setting => setting.name)).toEqual([]);
  expect(catalog.row.pictures.length).toBeGreaterThanOrEqual(4);
});

test('every picture the page shows is there', () => {
  const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
  const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
  // Two more than the catalogue's own: the pictures of blocks and of lit windows.
  expect(shown.length).toBe(pictures.length + catalog.paints.length + 2);
  expect(shown.filter(link => link.endsWith('/blocks.jpg'))).toHaveLength(1);
  expect(shown.filter(link => link.endsWith('/lit.jpg'))).toHaveLength(1);
  expect(missingPictures(shown)).toEqual([]);
});

test('every paint of every kind can be named, and a paint changes only the colours', () => {
  const build = (kind: string, more = '') => {
    const frame = value(evaluateFrame(value(compileScene({ path: 'p.vim3d', text: `node /geo/b geo:building\nset kind ${kind}\nset seed 3\n${more}` }, { contexts })), 0));
    return frame.contexts.geo[0].outputs.geometry as unknown as { positions: number[]; colors: number[] };
  };
  for (const kind of catalog.kinds) {
    const plain = build(kind.name), looks = new Set<string>();
    for (const paint of kind.paints) {
      const painted = build(kind.name, `set paint "${paint}"`);
      expect(painted.positions).toEqual(plain.positions);
      looks.add(painted.colors.slice(0, 3000).join());
    }
    // The paints differ from each other, and the seed's own choice is one of them.
    expect(looks.size).toBe(kind.paints.length);
    expect(looks.has(plain.colors.slice(0, 3000).join())).toBe(true);
  }
  const wrong = evaluateFrame(value(compileScene({ path: 'p.vim3d', text: 'node /geo/b geo:building\nset kind georgian\nset paint "teal"' }, { contexts })), 0);
  expect('diagnostics' in wrong && wrong.diagnostics[0].message).toContain('paint must be one of bottle, navy, oxblood, buff');
});
