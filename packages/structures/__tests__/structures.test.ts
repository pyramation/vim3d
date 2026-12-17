import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { type Made } from '@vim3d/kit';
import { patterns, withSkies } from '@vim3d/patterns';
import { vehicles } from '@vim3d/vehicles';

import { bridgeBuilt, bridgeChoices, bridgeKinds, structureCatalog, structureCatalogMarkdown, structureNodeTypes, structureParts, structures, viaductBuilt, viaductChoices, viaductKinds } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/structures')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = structures(vehicles(patterns()));
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: '/s/s.vim3d', text }, { contexts, readFile: withSkies() })), 0));
const refused = (text: string) => {
  const compiled = compileScene({ path: '/s/s.vim3d', text }, { contexts });
  if ('diagnostics' in compiled) return compiled.diagnostics[0];
  const made = evaluateFrame(compiled.value, 0);
  return 'diagnostics' in made ? made.diagnostics[0] : undefined;
};
const span = (mesh: Made, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))]; };
const sound = (mesh: Made): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.positions.length).toBe(mesh.normals.length);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 1)).toBe(true);
  expect(mesh.indices.every(index => index < mesh.positions.length / 3)).toBe(true);
  for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.abs(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]) - 1)).toBeLessThan(1e-4);
};
const painted = (mesh: Made, [r, g, b]: number[]) => mesh.colors.filter((c, i) => i % 3 === 0 && c === r && mesh.colors[i + 1] === g && mesh.colors[i + 2] === b).length;
const triangles = (mesh: Made) => mesh.indices.length / 3;

test('a bridge: every kind is a sound mesh as long, as high and as wide as its numbers say', () => {
  expect(structureNodeTypes().map(node => node.type)).toEqual(['geo:bridge', 'geo:viaduct']);
  for (const [kind, { numbers }] of Object.entries(bridgeKinds)) {
    const built = bridgeBuilt({ kind }, '/geo/b');
    sound(built.full);
    sound(built.plain);
    // From end to end along x, centred; the tops of the towers above the deck; a tower leg outside each edge of the deck.
    expect([kind, built.length]).toEqual([kind, numbers.span + numbers.side * 2]);
    expect(span(built.full, 0)).toEqual([-built.length / 2, built.length / 2]);
    expect(Math.abs(span(built.full, 1)[1] - numbers.height - numbers.tower)).toBeLessThanOrEqual(numbers.cable);
    expect(span(built.full, 2)[1]).toBeGreaterThan(numbers.width / 2);
    expect(span(built.full, 2)[1]).toBeCloseTo(-span(built.full, 2)[0], 6);
    // From far off it is much less to draw, and as large.
    expect(triangles(built.plain)).toBeLessThan(triangles(built.full) * 0.6);
    expect(span(built.plain, 0)).toEqual(span(built.full, 0));
    // A place for a light at the top of each of its four legs.
    expect(built.lamps.points.map(point => point.position[1])).toEqual(Array(4).fill(numbers.height + numbers.tower + 0.6));
  }
});

test('a bridge by its numbers: a longer span has more hangers, the cables hang to `clear`, and what is wrong is said by name', () => {
  const bridge = (props: Record<string, unknown> = {}) => bridgeBuilt({ ...props }, '/geo/b');
  expect(triangles(bridge({ span: 840 }).full)).toBeGreaterThan(triangles(bridge().full) * 1.15);
  expect(triangles(bridge({ hangers: 30 }).full)).toBeLessThan(triangles(bridge().full));
  // Steel in a colour of its own; a road only where there are lanes.
  expect(painted(bridge({ color: '#ff0000' }).full, [1, 0, 0])).toBeGreaterThan(500);
  expect(painted(bridge({ road: '#00ff00' }).full, [0, 1, 0])).toBeGreaterThan(0);
  expect(painted(bridge({ lanes: 0, road: '#00ff00' }).full, [0, 1, 0])).toBe(0);
  // A truss is more to draw than a girder; with no railing and open ends there is less.
  expect(triangles(bridge({ deck: 'truss' }).full)).toBeGreaterThan(triangles(bridge().full));
  expect(triangles(bridge({ railing: 'none', ends: 'open' }).full)).toBeLessThan(triangles(bridge().full));
  expect(Object.keys(bridgeChoices)).toEqual(['deck', 'ends', 'railing']);
  // No side spans: the bridge is its main span.
  expect(bridge({ side: 0 }).length).toBe(420);
  expect(() => bridge({ kind: 'drawbridge' })).toThrow('/geo/b: kind must be one of suspension, grand, footbridge');
  expect(() => bridge({ clear: 80 })).toThrow('/geo/b: clear must be less than tower');
  expect(() => bridge({ width: 12 })).toThrow('/geo/b: width must be at least 18.4: its lanes and its walkways');
  expect(() => bridge({ span: 5 })).toThrow('/geo/b: span must be');
  expect(() => bridge({ deck: 'stone' })).toThrow('/geo/b: deck must be one of girder, truss');
});

test('a viaduct: on piers or arches, with a road, tracks or a path, as long and as high as its numbers say', () => {
  for (const [kind, { numbers }] of Object.entries(viaductKinds)) {
    const built = viaductBuilt({ kind }, '/geo/v');
    sound(built.full);
    sound(built.plain);
    expect(span(built.full, 0)).toEqual([-numbers.length / 2, numbers.length / 2]);
    expect(span(built.full, 1)[1]).toBeGreaterThanOrEqual(numbers.height);
    expect(span(built.full, 1)[1]).toBeLessThan(numbers.height + 1.3);
    expect(triangles(built.plain)).toBeLessThan(triangles(built.full));
  }
  const viaduct = (props: Record<string, unknown> = {}) => viaductBuilt({ ...props }, '/geo/v');
  // Twice as long, about twice the piers; rails only with tracks.
  expect(triangles(viaduct({ length: 240 }).plain)).toBeGreaterThan(triangles(viaduct().plain) * 1.5);
  expect(painted(viaduct({ kind: 'rail', rail: '#ff0000' }).full, [1, 0, 0])).toBeGreaterThan(0);
  expect(painted(viaduct({ kind: 'road', parapet: 'none', rail: '#ff0000' }).full, [1, 0, 0])).toBe(0);
  expect(triangles(viaduct({ form: 'arches' }).full)).toBeGreaterThan(triangles(viaduct().full));
  expect(Object.keys(viaductChoices)).toEqual(['form', 'parapet']);
  expect(() => viaduct({ tracks: 2 })).toThrow('/geo/v: a viaduct carries lanes or tracks, not both');
  expect(() => viaduct({ depth: 12 })).toThrow('/geo/v: depth must be less than height');
  expect(() => viaduct({ pier: 30 })).toThrow('/geo/v: pier must be less than piers');
  expect(() => viaduct({ lanes: 3 })).toThrow('/geo/v: width must be at least 21: its lanes');
});

test('in a scene: a kind by name, a definition, far as levels of detail, and what is wrong as an invalid-structure error', () => {
  const made = build('vim3d 2\nnode /geo/b geo:bridge\nset kind footbridge\nset span 40\nnode /geo/v geo:viaduct\nset far 300\nnode /geo/d geo:bridge\nset definition {"from": "suspension", "numbers": {"span": 240, "tower": 40}, "choices": {"deck": "truss"}}\n');
  const [bridge, defined, viaduct] = [...made.contexts.geo!].sort((a, b) => (a.path < b.path ? -1 : 1)).map(node => node.outputs as unknown as { geometry: Made & { kind?: string; levels?: { distance: number; geometry: Made }[] }; lamps?: { points: unknown[] } });
  expect(span(bridge.geometry, 0)).toEqual([-36, 36]);
  expect(bridge.lamps!.points).toHaveLength(4);
  expect(viaduct.geometry.kind).toBe('lod');
  expect(viaduct.geometry.levels!.map(level => level.distance)).toEqual([0, 300]);
  expect(span(defined.geometry, 0)).toEqual([-250, 250]);
  expect(refused('vim3d 2\nnode /geo/b geo:bridge\nset tower 1\n')).toMatchObject({ code: 'invalid-structure', message: expect.stringContaining('/geo/b: tower must be') });
  // A host's own kinds are kinds like the rest.
  const mine = structures([], { kinds: { 'geo:bridge': { creek: { from: 'footbridge', numbers: { span: 30 } } } } });
  const creek = value(evaluateFrame(value(compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\nnode /geo/b geo:bridge\nset kind creek\n' }, { contexts: mine })), 0));
  expect(span(creek.contexts.geo![0].outputs.geometry as unknown as Made, 0)).toEqual([-31, 31]);
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../docs/structures'), catalog = structureCatalog();
  const pictures = catalog.parts.flatMap(one => one.pictures);

  test('the page is what the package writes, and every picture it shows is there', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    expect(page).toBe(structureCatalogMarkdown(catalog));
    const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
    expect(shown.sort()).toEqual(pictures.map(picture => `${pictureBase}/${picture.name}.jpg`).sort());
    expect(missingPictures(shown)).toEqual([]);
  });

  test('each structure is described: what it is, each number, each kind, and a picture of every kind', () => {
    expect(catalog.parts.map(one => one.type)).toEqual(structureParts.map(part => part.type));
    for (const one of catalog.parts) {
      expect([one.type, one.numbers.filter(number => !number.note).map(number => number.name)]).toEqual([one.type, []]);
      for (const kind of one.kinds) expect([kind.name, kind.about.length > 40, Object.keys(kind.numbers)]).toEqual([kind.name, true, one.numbers.map(number => number.name)]);
      expect(one.pictures.slice(0, one.kinds.length).flatMap(picture => picture.labels)).toEqual(one.kinds.map(kind => kind.name));
    }
  });

  test('every picture is a scene that builds, and so is every scene written out on the page and in the README', () => {
    expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
    for (const picture of pictures) {
      expect(build(picture.scene).objects.length).toBeGreaterThan(picture.labels.length);
      expect(picture.size[0]).toBe(1200);
    }
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
    const scenes = [page, readme].flatMap(text => [...text.matchAll(/(?:^ {4}\S.*\n)+/gm)]).map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.startsWith('node '));
    expect(scenes.length).toBeGreaterThanOrEqual(4);
    for (const text of scenes) expect([text, build(text).contexts.geo!.length > 0]).toEqual([text, true]);
    // The page says how much less there is to draw from far off; it is so.
    const grand = bridgeBuilt({ kind: 'grand' }, '/geo/b');
    expect([Math.round(triangles(grand.full) / 1000), Math.round(triangles(grand.plain) / 500) * 500]).toEqual([+/about ([\d,]+) triangles whole/.exec(page)![1].replace(',', '') / 1000, +/and ([\d,]+) from far off/.exec(page)![1].replace(',', '')]);
  });
});
