import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { bakePattern, patternCatalogMarkdown, type PatternImage, patternKinds, patternNodeTypes, patterns, patternsCatalog } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/patterns')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = patterns();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
type Mesh = { positions: number[]; indices: number[]; normals: number[]; colors: number[]; uvs: number[]; image: PatternImage; normalImage?: PatternImage; roughnessImage?: PatternImage };
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: 'p.vim3d', text }, { contexts })), 0)).contexts.geo;
const refused = (text: string): string => {
  const made = evaluateFrame(value(compileScene({ path: 'p.vim3d', text }, { contexts })), 0);
  return 'diagnostics' in made ? made.diagnostics[0].message : 'built';
};
const names = Object.keys(patternKinds);
/**
 * How much an image changes from one line of pixels to the next: the most between any two lines inside it, and across
 * its edge, where the last line meets the first of the next tile. A seam is an edge that changes more than any line inside.
 */
function steps(image: PatternImage): { inside: number; edge: number } {
  const n = image.width, at = (i: number, j: number, c: number) => image.pixels[((j % n) * n + i % n) * 4 + c];
  const step = (i: number) => {
    let across = 0, up = 0;
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { across += Math.abs(at(i, k, c) - at(i + 1, k, c)); up += Math.abs(at(k, i, c) - at(k, i + 1, c)); }
    return Math.max(across, up);
  };
  let inside = 0;
  for (let i = 0; i < n - 1; i++) inside = Math.max(inside, step(i));
  return { inside, edge: step(n - 1) };
}

test('every kind bakes to images that are the same every time and repeat with no seam', () => {
  expect(names).toEqual(['brick', 'stone', 'concrete', 'plaster', 'wood', 'marble', 'tiles', 'shingles', 'asphalt', 'sand', 'grass', 'rust', 'fabric', 'checker']);
  for (const name of names) {
    const baked = bakePattern(patternKinds[name], { resolution: 64 }, name);
    expect(baked.image.pixels).toHaveLength(64 * 64 * 4);
    expect(baked.image.pixels.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)).toBe(true);
    expect(bakePattern(patternKinds[name], { resolution: 64 }, name).image.pixels).toEqual(baked.image.pixels);
    // It is a picture of something: not one colour all over.
    expect(new Set(baked.image.pixels.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(1);
    // Across its edge it changes no more than it does from one line of pixels to the next somewhere inside.
    for (const image of [baked.image, baked.normal, baked.roughness]) {
      if (!image) continue;
      const { inside, edge } = steps(image);
      expect([name, edge <= inside * 1.5 + 64]).toEqual([name, true]);
    }
    // Another seed is another of the same, for every kind that leaves anything to chance.
    if (name !== 'checker' && name !== 'fabric') expect(bakePattern(patternKinds[name], { resolution: 32, seed: 3 }).image.pixels).not.toEqual(bakePattern(patternKinds[name], { resolution: 32 }).image.pixels);
  }
});

test('a noise with no period shows as a seam, which is what the check above would catch', () => {
  const tiled = bakePattern({ color: { ramp: 'fbm(@u * 4, @v * 4, 4, 0.5, 0, 4)', stops: [[-1, '#000000'], [1, '#ffffff']] } }, { resolution: 64 });
  const torn = bakePattern({ color: { ramp: 'fbm(@u * 4.5, @v * 4.5, 4)', stops: [[-1, '#000000'], [1, '#ffffff']] } }, { resolution: 64 });
  expect(steps(tiled.image).edge).toBeLessThan(steps(tiled.image).inside * 1.5);
  expect(steps(torn.image).edge).toBeGreaterThan(steps(torn.image).inside * 2);
});

test('a kind is changed by its numbers and its colours, by name', () => {
  const brick = patternKinds.brick, plain = bakePattern(brick, { resolution: 32 });
  expect(bakePattern(brick, { resolution: 32, params: { across: 3 } }).image.pixels).not.toEqual(plain.image.pixels);
  expect(bakePattern(brick, { resolution: 32, colors: { mortar: '#000000' } }).image.pixels).not.toEqual(plain.image.pixels);
  // A number outside what the kind allows is brought to the nearest it does.
  expect(bakePattern(brick, { resolution: 32, params: { across: 900 } }).image.pixels).toEqual(bakePattern(brick, { resolution: 32, params: { across: 40 } }).image.pixels);
  expect(() => bakePattern(brick, { params: { bricks: 3 } }, 'wall')).toThrow("wall: this pattern has no number 'bricks'");
  expect(() => bakePattern(brick, { colors: { grout: '#ffffff' } }, 'wall')).toThrow("wall: this pattern has no colour 'grout': it has dark, brick, light, mortar");
  expect(() => bakePattern(brick, { colors: { mortar: 'white' } }, 'wall')).toThrow('colors.mortar must be a colour such as "#a0522d"');
  expect(() => bakePattern(brick, { resolution: 5000 })).toThrow('resolution must be a whole number from 4 to 1024');
  expect(() => bakePattern(brick, { size: 0 })).toThrow('size must be a number above 0');
  // With one colour for everything, the image is that colour.
  const one = bakePattern(patternKinds.checker, { resolution: 8, colors: { one: '#336699', two: '#336699' } }).image.pixels;
  for (let i = 0; i < one.length; i += 4) expect(one.slice(i, i + 4)).toEqual([0x33, 0x66, 0x99, 255]);
});

test('a pattern written out: colours as a ramp, a mix, or red, green and blue; values named in order', () => {
  const pixel = (image: PatternImage, i: number, j: number) => image.pixels.slice((j * image.width + i) * 4, (j * image.width + i) * 4 + 4);
  // A ramp across the tile: black at the left, white at the right, mid grey in the middle.
  const ramp = bakePattern({ color: { ramp: '@u', stops: [[1, '#ffffff'], [0, '#000000']] } }, { resolution: 8 }).image;
  expect(pixel(ramp, 0, 0)[0]).toBe(16);
  expect(pixel(ramp, 7, 3)[0]).toBe(239);
  expect(pixel(ramp, 3, 0).slice(0, 3)).toEqual([112, 112, 112]);
  // Past its ends a ramp holds its end colours.
  expect(pixel(bakePattern({ color: { ramp: '@u * 10 - 5', stops: [[0, '#102030'], [1, '#405060']] } }, { resolution: 8 }).image, 0, 0)).toEqual([0x10, 0x20, 0x30, 255]);
  // Red, green and blue, and how solid.
  const rgb = bakePattern({ color: { r: '@u', g: '@v', b: '0.5' }, alpha: 'step(0.5, @u)' }, { resolution: 4 }).image;
  expect(pixel(rgb, 3, 0)).toEqual([223, 32, 128, 255]);
  expect(pixel(rgb, 0, 3)).toEqual([32, 223, 128, 0]);
  // Named values read those before them, the pattern's numbers, its size and its seed; a mix of two colours by one.
  const made = bakePattern({
    size: 4, params: { edge: 0.5 }, colors: { a: '#ff0000', b: '#0000ff' },
    let: { half: '@edge * @size', side: 'step(@half, @x)' }, color: { mix: ['@a', '@b'], by: '@side' },
  }, { resolution: 4 }).image;
  expect([pixel(made, 0, 0), pixel(made, 3, 0)]).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
  expect(bakePattern({ color: { r: '@seed / 10', g: '@t', b: '0' } }, { resolution: 4, seed: 5, time: 1 }).image.pixels.slice(0, 3)).toEqual([128, 255, 0]);

  // What is wrong is said by name.
  expect(() => bakePattern({ color: 'red' }, {}, 'mine')).toThrow('mine: color must be a colour such as "#a0522d", or a ramp, a mix, or r, g and b');
  expect(() => bakePattern({ color: '@wall' }, {}, 'mine')).toThrow("mine: color: no colour is named 'wall'");
  expect(() => bakePattern({ color: { ramp: '@u + @grain', stops: [[0, '#000000'], [1, '#ffffff']] } }, {}, 'mine')).toThrow('mine: color.ramp: Unknown name @grain');
  expect(() => bakePattern({ let: { a: '@b', b: '1' }, color: '#000000' }, {}, 'mine')).toThrow('mine: let.a: Unknown name @b');
  expect(() => bakePattern({ color: { ramp: '@u', stops: [[0, '#000000']] } }, {}, 'mine')).toThrow('color.stops must be two or more [value, colour]');
  expect(() => bakePattern({ color: { r: '1 / (@u - @u)', g: '0', b: '0' } }, {}, 'mine')).toThrow('mine: no number at u');
  expect(() => bakePattern({ color: '#000000', colour: '#ffffff' } as never, {}, 'mine')).toThrow("mine: a pattern has no 'colour'");
  expect(() => bakePattern({ params: { u: 1 }, color: '#000000' }, {}, 'mine')).toThrow("'u' is named twice");
  expect(() => bakePattern({ color: { ramp: 'ch("/obj/a/tx")', stops: [[0, '#000000'], [1, '#ffffff']] } }, {}, 'mine')).toThrow('Channels cannot be read');
});

test('height becomes relief: flat where the surface is level, leaning away from a rise', () => {
  const pixel = (image: PatternImage, i: number, j: number) => image.pixels.slice((j * image.width + i) * 4, (j * image.width + i) * 4 + 3);
  expect(bakePattern({ color: '#808080' }, { resolution: 8 }).normal).toBeUndefined();
  const level = bakePattern({ color: '#808080', height: '0.3' }, { resolution: 8 }).normal!;
  expect(pixel(level, 4, 4)).toEqual([128, 128, 255]);
  // A ridge up the middle of the tile: its left side leans left, its right side right, and neither leans up or down.
  const ridge = bakePattern({ color: '#808080', height: '0.2 * sin(@u * $PI)' }, { resolution: 32 }).normal!;
  expect(pixel(ridge, 6, 10)[0]).toBeLessThan(110);
  expect(pixel(ridge, 25, 10)[0]).toBeGreaterThan(146);
  expect(pixel(ridge, 6, 10)[1]).toBe(128);
  // Stronger relief leans further; none at all is level.
  const strong = bakePattern({ color: '#808080', height: '0.2 * sin(@u * $PI)', relief: 4 }, { resolution: 32 }).normal!;
  expect(pixel(strong, 6, 10)[0]).toBeLessThan(pixel(ridge, 6, 10)[0]);
  expect(pixel(bakePattern({ color: '#808080', height: '0.2 * sin(@u * $PI)', relief: 0 }, { resolution: 32 }).normal!, 6, 10)).toEqual([128, 128, 255]);
  // Roughness is a grey image of the expression.
  expect(bakePattern({ color: '#808080', roughness: '0.25' }, { resolution: 4 }).roughness!.pixels.slice(0, 4)).toEqual([64, 64, 64, 255]);
});

test('geo:pattern gives the images, and a piece of surface to see them on', () => {
  const [flat] = build('node /geo/p geo:pattern\nset kind stone\nset width 6\nset depth 4\nset resolution 32');
  const mesh = flat.outputs.geometry as unknown as Mesh;
  expect(mesh.positions).toEqual([-3, 0, 2, 3, 0, 2, 3, 0, -2, -3, 0, -2]);
  expect(mesh.normals.slice(0, 3)).toEqual([0, 1, 0]);
  // The image repeats at its own size: a stone tile is 2 across, so three by two of them.
  expect(mesh.uvs).toEqual([0, 0, 3, 0, 3, 2, 0, 2]);
  expect(mesh.image).toBe(flat.outputs.image);
  expect(mesh.normalImage).toBe(flat.outputs.normal);
  expect(mesh.roughnessImage).toBe(flat.outputs.roughness);
  expect((flat.outputs.image as unknown as PatternImage).width).toBe(32);
  const [upright] = build('node /geo/p geo:pattern\nset kind stone\nset lie upright\nset size 1\nset resolution 16');
  expect((upright.outputs.geometry as unknown as Mesh).positions).toEqual([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0]);
  expect((upright.outputs.geometry as unknown as Mesh).uvs).toEqual([0, 0, 2, 0, 2, 2, 0, 2]);
  // A pattern with no relief or roughness still gives those outputs: level, and the surface's own.
  const [checker] = build('node /geo/p geo:pattern\nset definition {"color": "#808080"}\nset resolution 8');
  expect((checker.outputs.normal as unknown as PatternImage).pixels).toEqual([128, 128, 255, 255]);
  expect((checker.outputs.geometry as unknown as Mesh).normalImage).toBeUndefined();
  // The same settings give the same images, not new ones.
  const twice = build('node /geo/a geo:pattern\nset kind sand\nset resolution 16\nnode /geo/b geo:pattern\nset kind sand\nset resolution 16');
  expect(twice[0].outputs.image).toBe(twice[1].outputs.image);
  // Two surfaces of one pattern share its images, whatever their sizes.
  const sized = build('node /geo/a geo:pattern\nset kind sand\nset resolution 16\nnode /geo/b geo:pattern\nset kind sand\nset resolution 16\nset width 9\nset lie upright');
  expect(sized[0].outputs.image).toBe(sized[1].outputs.image);
  expect(sized[0].outputs.geometry).not.toBe(sized[1].outputs.geometry);

  expect(refused('node /geo/p geo:pattern')).toContain('set kind to a built-in pattern, or definition to an object');
  expect(refused('node /geo/p geo:pattern\nset kind bricks')).toContain('kind must be one of brick, stone, concrete');
  expect(refused('node /geo/p geo:pattern\nset kind brick\nset lie sideways')).toContain('lie must be flat or upright');
  expect(refused('node /geo/p geo:pattern\nset kind brick\nset params {"bond": 2}')).toContain("/geo/p: this pattern has no number 'bond'");
});

test('a box or a mesh connected to it comes out wearing the pattern at its true size', () => {
  const worn = build('node /geo/wall geo:box\nset width 6\nset height 3\nset depth 0.4\nnode /geo/brick geo:pattern\nset kind brick\nset resolution 16\nconnect /geo/wall/geometry /geo/brick/geometry').find(entry => entry.type === 'geo:pattern')!;
  const mesh = worn.outputs.geometry as unknown as Mesh;
  // Six faces of two triangles, no corner shared.
  expect(mesh.indices).toEqual(Array.from({ length: 36 }, (_, i) => i));
  expect(mesh.positions).toHaveLength(108);
  expect(mesh.colors.every(c => c === 1)).toBe(true);
  expect(mesh.image.width).toBe(16);
  expect(mesh.normalImage).toBeDefined();
  // The front is laid in scene units: a brick tile is 1.2 across, so the wall is five tiles long and two and a half high.
  const front = [0, 1, 2, 3, 4, 5].map(i => [mesh.uvs[i * 2], mesh.uvs[i * 2 + 1]]);
  expect(Math.max(...front.map(uv => uv[0])) - Math.min(...front.map(uv => uv[0]))).toBeCloseTo(5, 9);
  expect(Math.max(...front.map(uv => uv[1])) - Math.min(...front.map(uv => uv[1]))).toBeCloseTo(2.5, 9);
  // Up the wall is up the image on every side, and from outside the image reads the right way round.
  for (let t = 0; t < 36; t += 3) {
    const corner = (k: number) => ({ p: mesh.positions.slice((t + k) * 3, (t + k) * 3 + 3), uv: mesh.uvs.slice((t + k) * 2, (t + k) * 2 + 2), n: mesh.normals.slice((t + k) * 3, (t + k) * 3 + 3) });
    const [a, b, c] = [corner(0), corner(1), corner(2)];
    if (Math.abs(a.n[1]) < 0.5) for (const [one, two] of [[a, b], [b, c], [a, c]]) expect(two.uv[1] - one.uv[1]).toBeCloseTo((two.p[1] - one.p[1]) / 1.2, 9);
    // Counter-clockwise on the surface is counter-clockwise on the image.
    const turn = (b.uv[0] - a.uv[0]) * (c.uv[1] - a.uv[1]) - (b.uv[1] - a.uv[1]) * (c.uv[0] - a.uv[0]);
    expect(turn).toBeGreaterThan(0);
  }
  // A mesh with colours of its own keeps them, to tint the image; several merged are each dressed.
  const tinted = build(`node /geo/m geo:mesh\nset positions [0,0,0, 2,0,0, 2,2,0, 0,2,0]\nset indices [0,1,2, 0,2,3]\nset colors [1,0,0, 1,0,0, 0,1,0, 0,1,0]
node /geo/b geo:box\nnode /geo/both geo:merge\nconnect /geo/m/geometry /geo/both/a\nconnect /geo/b/geometry /geo/both/b
node /geo/p geo:pattern\nset kind plaster\nset resolution 8\nconnect /geo/both/geometry /geo/p/geometry`);
  const merged = tinted.find(entry => entry.type === 'geo:pattern')!.outputs.geometry as unknown as { kind: string; geometries: Mesh[] };
  expect(merged.kind).toBe('merge');
  expect(merged.geometries.map(each => each.indices.length)).toEqual([6, 36]);
  expect(merged.geometries[0].colors.slice(0, 9)).toEqual([1, 0, 0, 1, 0, 0, 0, 1, 0]);
  expect(merged.geometries.every(each => each.image === merged.geometries[0].image)).toBe(true);
  // What has no faces of its own to lay an image on is refused by name.
  expect(refused('node /geo/ball geo:sphere\nnode /geo/p geo:pattern\nset kind brick\nconnect /geo/ball/geometry /geo/p/geometry'))
    .toContain('/geo/p: a pattern goes on a mesh or a box, and the geometry given is a sphere');
});

test('a host adds patterns of its own by name', () => {
  const [node] = patternNodeTypes({ kinds: { slate: { color: '#405060' } } });
  const made = node.evaluate({ path: '/geo/s', props: { kind: 'slate', resolution: 4 }, inputs: {} } as never) as { image: PatternImage };
  expect(made.image.pixels.slice(0, 4)).toEqual([0x40, 0x50, 0x60, 255]);
  expect(() => patterns(contexts)).toThrow('Duplicate node type: geo:pattern');
});

test('every scene written out in the catalogue page and the README is one that builds', () => {
  const page = readFileSync(resolve(__dirname, '../../../docs/patterns/README.md'), 'utf8'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
  // On the page a scene is an indented block; in the README it is a fenced one with no language.
  const indented = [...page.matchAll(/(?:^ {4}\S.*\n)+/gm)].map(match => match[0].replace(/^ {4}/gm, ''));
  const fenced = [...readme.matchAll(/^```\n([\s\S]*?)^```/gm)].map(match => match[1]);
  const scenes = [...indented, ...fenced].filter(text => text.startsWith('node '));
  // A wall of brick, a pattern written out, a sky of cloud and a bay of water, in both; and on the page the nine
  // layers of cloud in the skies, each as its sky's file writes it.
  expect(scenes).toHaveLength(17);
  for (const text of scenes) expect([text, build(text).length > 0]).toEqual([text, true]);
  // The settings shown on their own are a brick's.
  const settings = [...readme.matchAll(/^```\n(set [\s\S]*?)^```/gm)].map(match => match[1]);
  expect(settings).toHaveLength(1);
  expect(build('node /geo/p geo:pattern\n' + settings[0]).length).toBe(1);
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../docs/patterns'), catalog = patternsCatalog(), pictures = [...catalog.pictures, catalog.changed];
  const skies = [...catalog.clouds.map(cloud => cloud.picture), ...catalog.cloudsByDay, ...catalog.waters.map(water => water.picture), ...catalog.skies.map(sky => sky.picture), ...catalog.skiesByDay];

  test('the page is what the package writes', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    expect(readFileSync(resolve(docs, 'README.md'), 'utf8')).toBe(patternCatalogMarkdown(catalog));
  });

  test('every kind is described: what it is, each number and each colour by name', () => {
    expect(catalog.kinds.map(kind => kind.name)).toEqual(names);
    for (const kind of catalog.kinds) {
      expect(kind.about.length).toBeGreaterThan(50);
      expect(kind.params.filter(param => !param.note).map(param => kind.name + '.' + param.name)).toEqual([]);
      expect(Object.keys(patternKinds[kind.name].notes ?? {}).filter(note => !(note in (patternKinds[kind.name].params ?? {})))).toEqual([]);
      expect(kind.colors.length).toBeGreaterThan(1);
      for (const param of kind.params) { expect(param.value).toBeGreaterThanOrEqual(param.min!); expect(param.value).toBeLessThanOrEqual(param.max!); }
    }
    // Every kind is in a picture once.
    expect(catalog.pictures.flatMap(picture => picture.shown.map(one => one.label))).toEqual(names);
  });

  test('every picture is a scene that builds, with one thing for each label, and is there', () => {
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
    expect(shown).toEqual([...pictures, ...skies].map(picture => `${pictureBase}/${picture.name}.jpg`));
    expect(missingPictures(shown)).toEqual([]);
    for (const picture of pictures) {
      const made = build(picture.scene).filter(entry => entry.type === 'geo:pattern');
      expect(made).toHaveLength(picture.shown.length);
      expect(picture.size[0]).toBe(1200);
    }
  });
});
