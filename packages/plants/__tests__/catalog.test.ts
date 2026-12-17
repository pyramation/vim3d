import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/plants')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

import {
  barkPatterns, bedKinds, crownShapes, hedgeKinds, lawnKinds, leafShapes, plantCatalogMarkdown, plantKinds, plantNodeTypes, plants, plantsCatalog, venations,
} from '../dist/index.js';

const contexts = plants();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const docs = resolve(__dirname, '../../../docs/plants');
const catalog = plantsCatalog();
const pictures = [...catalog.kinds, ...catalog.parts, ...catalog.plantings].flatMap(entry => entry.pictures);

test('the catalogue page is what the package writes', () => {
  // Out of step? `node scripts/catalog.mjs` writes it again.
  expect(readFileSync(resolve(docs, 'README.md'), 'utf8')).toBe(plantCatalogMarkdown(catalog));
});

test('every kind is described: what it is, each number and its range, and how heavy it is', () => {
  expect(catalog.kinds.map(kind => kind.name)).toEqual(Object.keys(plantKinds));
  for (const kind of catalog.kinds) {
    expect(kind.about.length).toBeGreaterThan(40);
    const params = plantKinds[kind.name].params as Record<string, { default: number; min: number; max: number }>;
    expect(kind.params.map(param => [param.name, param.value, param.min, param.max])).toEqual(Object.entries(params).map(([name, range]) => [name, range.default, range.min, range.max]));
    expect(kind.params.filter(param => !param.note).map(param => kind.name + '.' + param.name)).toEqual([]);
    // Leaves and bark drawn as images are never heavier than built.
    expect(kind.weight.mesh).toBeGreaterThan(0);
    expect(kind.weight.image).toBeLessThanOrEqual(kind.weight.mesh);
    // Three seeds, then the numbers moved one at a time, each within its range.
    expect(kind.pictures.flatMap(picture => picture.shown.map(one => one.label))).toEqual(['seed 1', 'seed 2', 'seed 3', 'shorter', 'wider', 'younger']);
    for (const { props } of kind.pictures.flatMap(picture => picture.shown)) {
      for (const [name, range] of Object.entries(params)) {
        if (name in props) { expect(props[name]).toBeGreaterThanOrEqual(range.min); expect(props[name]).toBeLessThanOrEqual(range.max); }
      }
    }
  }
});

test('every part is in the catalogue with the numbers, choices and colours its node takes', () => {
  const nodes = plantNodeTypes().filter(node => ['geo:leaf', 'geo:flower', 'geo:fruit'].includes(node.type));
  expect(catalog.parts.map(part => part.type)).toEqual(nodes.map(node => node.type));
  const lists: Record<string, readonly string[]> = { shape: leafShapes, venation: venations, detail: ['mesh', 'image'] };
  for (const part of catalog.parts) {
    const props = nodes.find(node => node.type === part.type)!.props ?? [];
    // Its numbers, as they come. The seed is the one number that is not a measure.
    expect(Object.fromEntries(part.numbers.map(number => [number.name, number.value])))
      .toEqual(Object.fromEntries(props.filter(prop => prop.type === 'number' && prop.name !== 'seed').map(prop => [prop.name, prop.default])));
    // Every word the node takes is a colour or a choice, and the other way round.
    expect([...part.colors, ...part.choices.map(choice => choice.name)].sort()).toEqual(props.filter(prop => prop.type === 'string').map(prop => prop.name).sort());
    for (const choice of part.choices) expect(choice.values).toEqual(lists[choice.name]);
    expect(part.about.length).toBeGreaterThan(30);
  }
  // Every leaf shape is pictured.
  const leaf = catalog.parts.find(part => part.type === 'geo:leaf')!;
  expect(leaf.pictures.flatMap(picture => picture.shown.map(one => one.props.shape))).toEqual(expect.arrayContaining([...leafShapes]));
  expect(catalog.lists.map(list => list.values)).toEqual([barkPatterns, crownShapes]);
});

test('every picture is a scene that builds, with one thing for each label', () => {
  expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
  for (const picture of pictures) {
    const frame = value(evaluateFrame(value(compileScene({ path: picture.name + '.vim3d', text: picture.scene }, { contexts })), 0));
    const shown = frame.contexts.geo.filter(entry => entry.type !== 'geo:box');
    expect(shown).toHaveLength(picture.shown.length);
    for (const entry of shown) expect(entry.outputs.geometry).toBeTruthy();
    expect(picture.size[0]).toBe(1200);
    expect(picture.size[1]).toBeGreaterThanOrEqual(300);
    expect(picture.size[1]).toBeLessThanOrEqual(960);
  }
});

test('every picture the page shows is there', () => {
  const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
  const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
  expect(shown.length).toBe(pictures.length + 1);
  expect(missingPictures(shown)).toEqual([]);
});

test('a host that adds a kind gets it in its catalogue', () => {
  const reed = { ...plantKinds.grass, about: 'A reed: grass, but taller, for the edge of water where it stands in a clump.' };
  const mine = plantsCatalog({ kinds: { reed } });
  expect(mine.kinds.map(kind => kind.name)).toEqual([...Object.keys(plantKinds), 'reed']);
  expect(mine.kinds.at(-1)!.about).toBe(reed.about);
  expect(mine.kinds.at(-1)!.pictures[0].scene).toContain('set kind "reed"');
});

test('lawns, hedges and beds are in the catalogue: every kind, every number explained, and a garden of them', () => {
  expect(catalog.plantings.map(planting => [planting.type, planting.kinds.map(kind => kind.name)])).toEqual([
    ['geo:lawn', Object.keys(lawnKinds)], ['geo:hedge', Object.keys(hedgeKinds)], ['geo:bed', Object.keys(bedKinds)]]);
  const nodes = plantNodeTypes();
  for (const planting of catalog.plantings) {
    const node = nodes.find(one => one.type === planting.type)!, props = node.props ?? [];
    // Its numbers are the node's, each with what it means; its colours and other settings are the node's too.
    expect(Object.fromEntries(planting.numbers.map(number => [number.name, number.value]))).toEqual(Object.fromEntries(props.filter(prop => prop.type === 'number').map(prop => [prop.name, prop.default])));
    expect(planting.numbers.filter(number => !number.note).map(number => number.name)).toEqual([]);
    expect([...planting.colors, ...planting.others.map(other => other.name), 'kind'].sort()).toEqual(props.filter(prop => prop.type !== 'number').map(prop => prop.name).sort());
    for (const kind of planting.kinds) {
      expect(kind.about.length).toBeGreaterThan(40);
      // What repeats is stored once: far fewer triangles than are drawn. (A small bed may hold one of each plant.)
      expect([kind.name, kind.weight.stored * (planting.type === 'geo:bed' ? 1 : 10) <= kind.weight.drawn]).toEqual([kind.name, true]);
    }
  }
  const frame = value(evaluateFrame(value(compileScene({ path: 'garden.vim3d', text: catalog.garden.scene }, { contexts })), 0));
  expect(frame.contexts.geo.map(entry => entry.type).sort()).toEqual(['geo:bed', 'geo:bed', 'geo:box', 'geo:hedge', 'geo:lawn', 'geo:plant']);
  // The scenes written out on the page build.
  const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
  const scenes = [...page.matchAll(/(?:^ {4}\S.*\n|^\n(?= {4}))+/gm)].map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.includes('geo:lawn'));
  expect(scenes).toHaveLength(1);
  expect(value(evaluateFrame(value(compileScene({ path: 'page.vim3d', text: scenes[0] }, { contexts })), 0)).contexts.geo.map(entry => entry.type).sort()).toEqual(['geo:bed', 'geo:hedge', 'geo:lawn']);
});
