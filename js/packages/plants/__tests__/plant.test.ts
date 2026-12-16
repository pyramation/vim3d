import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { plantKinds, plants } from '../dist/index.js';

const contexts = plants();

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

type Mesh = { primitive: string; positions: number[]; indices: number[]; colors?: number[]; normals?: number[] };
type Curve = { vertices: number[][]; radii?: number[] };
type Mark = { position: number[]; tangent: number[]; up: number[]; symbol: string; value?: number; radius: number };
const evaluate = (text: string) => evaluateFrame(value(compileScene({ path: 'plant.vim3d', text }, { contexts })), 0);
const node = (path: string, text: string) => {
  const found = value(evaluate(text)).contexts.geo.find(entry => entry.path === path);
  if (!found) throw new Error('no node ' + path);
  return found.outputs;
};
const codes = (text: string) => {
  const result = evaluate(text);
  return 'diagnostics' in result ? result.diagnostics.map(diagnostic => diagnostic.code) : [];
};
const round = (n: number) => Number(n.toFixed(6)) || 0;
const lsystem = (...props: string[]) => node('/geo/l', ['node /geo/l geo:lsystem', 'set seed 1', ...props].join('\n'));
const extent = (mesh: Mesh) => {
  let top = 0, reach = 0;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    top = Math.max(top, mesh.positions[i + 1]);
    reach = Math.max(reach, Math.hypot(mesh.positions[i], mesh.positions[i + 2]));
  }
  return { top, reach };
};

test('an L-system marks where the turtle stands at the letters it is asked to mark', () => {
  const { points, polylines } = lsystem('set axiom "F(2)[+(90)F(1)K(3)]^(90)F(1)K"', 'set marks K');
  expect((points as Mark[]).map(mark => ({
    ...mark, position: mark.position.map(round), tangent: mark.tangent.map(round), up: mark.up.map(round),
  }))).toEqual([
    { position: [2, 0, -1], tangent: [0, 0, -1], up: [0, 1, 0], symbol: 'K', value: 3, radius: 1 },
    { position: [2, 1, 0], tangent: [0, 1, 0], up: [-1, 0, 0], symbol: 'K', radius: 1 },
  ]);
  // No radius was set, so the curves are as they always were.
  expect((polylines as Curve[]).every(line => line.radii === undefined)).toBe(true);
  expect(lsystem('set axiom "FKF"').points).toEqual([]);
});

test('! sets the radius a stem is drawn to, and a branch starts at its own', () => {
  const { polylines, points } = lsystem('set axiom "!(0.4)F!(0.2)F[!(0.1)FK]!(0.05)F"', 'set marks K');
  expect((polylines as Curve[]).map(line => line.radii)).toEqual([[0.4, 0.4, 0.2], [0.1, 0.1], [0.2, 0.05]]);
  expect((points as Mark[])[0].radius).toBe(0.1);
});

test('/ and \\ roll the turtle about the way it faces', () => {
  const { polylines } = lsystem('set axiom "/(90)+(90)F"');
  expect((polylines as Curve[])[0].vertices[1].map(round)).toEqual([0, 1, 0]);
  const back = lsystem('set axiom "\\(90)+(90)F"').polylines as Curve[];
  expect(back[0].vertices[1].map(round)).toEqual([0, -1, 0]);
  // Rules are a JSON array, where a backslash is written twice.
  const ruled = lsystem('set axiom A', 'set rules ["A = \\\\(90)+(90)F"]').polylines as Curve[];
  expect(ruled[0].vertices[1].map(round)).toEqual([0, -1, 0]);
});

test('bad radii and marks are refused', () => {
  const bad = (...props: string[]) => codes(['node /geo/l geo:lsystem', 'set seed 1', ...props].join('\n'));
  expect(bad('set axiom "!F"')).toEqual(['invalid-geometry']);
  expect(bad('set axiom "!(0)F"')).toEqual(['invalid-geometry']);
  expect(bad('set axiom F', 'set marks F')).toEqual(['invalid-geometry']);
});

test('a tube follows each curve at its radii and closes the far end', () => {
  const tube = node('/geo/t', ['node /geo/l geo:lsystem', 'set seed 1', 'set axiom "^(90)!(0.5)F(2)!(0.25)F(2)"',
    'node /geo/t geo:tube', 'set sides 4', 'set radius 2', 'connect /geo/l/polylines /geo/t/paths'].join('\n')).geometry as Mesh;
  // Each ring repeats its first corner, so a texture can wrap round the stem.
  expect(tube.positions).toHaveLength(3 * 5 * 3);
  expect((tube as Mesh & { uvs: number[] }).uvs).toHaveLength(2 * 5 * 3);
  expect(tube.indices).toHaveLength(3 * (2 * 4 * 2 + 2));
  const radius = (ring: number) => Math.hypot(tube.positions[ring * 15], tube.positions[ring * 15 + 2]);
  expect([0, 1, 2].map(ring => round(radius(ring)))).toEqual([1, 1, 0.5]);
  expect(tube.positions[31]).toBeCloseTo(4);
  expect(Object.isFrozen(tube.positions)).toBe(true);
});

test('a leaf grows along +X, is two-sided, and takes a colour', () => {
  const leaf = node('/geo/leaf', 'node /geo/leaf geo:leaf\nset length 2\nset width 0.5\nset arch 0\nset fold 0\nset color "#ffffff"').geometry as Mesh;
  const xs = leaf.positions.filter((_, i) => i % 3 === 0), ys = leaf.positions.filter((_, i) => i % 3 === 1);
  expect([Math.min(...xs), Math.max(...xs)].map(round)).toEqual([0, 2]);
  expect(ys.every(y => Math.abs(y) < 1e-9)).toBe(true);
  expect(leaf.indices.length % 6).toBe(0);
  expect(leaf.colors!.slice(0, 3)).toEqual([1, 1, 1]);
  expect(codes('node /geo/leaf geo:leaf\nset shape square')).toEqual(['invalid-geometry']);
});

test('a stamp makes its node afresh at each point, with parameters taken from the point', () => {
  const scene = (extra: string) => ['node /geo/l geo:lsystem', 'set seed 1', 'set axiom "F(1)K(1)F(1)K(3)F(1)K(1)"', 'set marks K',
    'node /geo/s geo:stamp', 'set type geo:leaf', 'set props {"arch": 0, "fold": 0}', extra,
    'connect /geo/l/points /geo/s/points'].join('\n');
  const stamped = node('/geo/s', scene('set bind {"length": "value"}')).geometry as Mesh;
  const one = node('/geo/leaf', 'node /geo/leaf geo:leaf').geometry as Mesh;
  expect(stamped.primitive).toBe('mesh');
  expect(stamped.positions).toHaveLength(one.positions.length * 3);
  const xs = stamped.positions.filter((_, i) => i % 3 === 0);
  // The middle leaf starts at x = 2 and is three long.
  expect(round(Math.max(...xs))).toBe(5);
  expect(codes(scene('set type geo:stamp'))).toEqual(['invalid-stamp']);
});

test('a plant of a built-in kind stands as tall and as wide as it is told', () => {
  const plant = (...props: string[]) => node('/geo/p', ['node /geo/p geo:plant', ...props].join('\n'));
  for (const kind of ['tree', 'oak', 'conifer', 'palm', 'shrub', 'willow', 'blossom', 'citrus', 'flower', 'bamboo', 'tropical']) {
    const { stems, leaves, points } = plant('set kind ' + kind, 'set height 2.5', 'set spread 1.5', 'set seed 2');
    const { top, reach } = extent(stems as unknown as Mesh);
    expect(top).toBeGreaterThan(2.45);
    expect(top).toBeLessThan(2.6);
    expect(reach).toBeGreaterThan(0.3);
    expect(reach).toBeLessThan(1);
    expect((points as Mark[]).length).toBeGreaterThan(7);
    expect((leaves as unknown as Mesh).colors).toHaveLength((leaves as unknown as Mesh).positions.length);
  }
  const first = plant('set kind tree', 'set seed 1').stems as unknown as Mesh;
  expect(plant('set kind tree', 'set seed 1').stems).toEqual(first);
  expect(plant('set kind tree', 'set seed 2').stems).not.toEqual(first);
  expect(codes('node /geo/p geo:plant\nset kind cactus')).toEqual(['invalid-plant']);
  expect(codes('node /geo/p geo:plant\nset kind tree\nset params {"petals": 3}')).toEqual(['invalid-plant']);
});

test('a plant can be defined in the scene, and can carry plants at its marks', () => {
  const frond = { fit: false, skeleton: { axiom: '!(0.01)F(1)L' }, stems: { sides: 3 }, leaves: { L: { length: 0.5 } } };
  const definition = {
    fit: false, params: { fronds: { default: 3, min: 1, max: 5 } }, derive: { rise: 'fronds/10' },
    skeleton: { axiom: '^(90)!(0.05)F(${rise})C(${fronds})', rules: ['C(n) ? n > 0 = [&(90)R]/(120)C(n-1)'], generations: 6 },
    leaves: { R: { type: 'geo:plant', definition: frond } },
  };
  const scene = (extra = '') => `node /geo/p geo:plant\nset definition ${JSON.stringify(definition)}\n${extra}`;
  const { points, leaves, stems } = node('/geo/p', scene());
  expect((points as Mark[]).map(mark => mark.symbol)).toEqual(['R', 'R', 'R']);
  expect(extent(stems as unknown as Mesh).top).toBeCloseTo(0.3);
  // Three fronds, each a metre of stem and a leaf, 120 degrees apart at the top of the stalk.
  const { top, reach } = extent(leaves as unknown as Mesh);
  expect(reach).toBeGreaterThan(1.4);
  expect(reach).toBeLessThan(1.6);
  expect(top).toBeLessThan(0.4);
  // A parameter is held to its limits.
  expect((node('/geo/p', scene('set params {"fronds": 9}')).points as Mark[])).toHaveLength(5);
});

test('the plants example evaluates', () => {
  const text = readFileSync(resolve(__dirname, '../../../../docs/examples/plants.vim3d'), 'utf8');
  const geo = value(evaluateFrame(value(compileScene({ path: 'plants.vim3d', text }, { contexts })), 0)).contexts.geo;
  expect(geo.filter(entry => entry.type === 'geo:plant')).toHaveLength(14);
});

test('a tropism bends each step toward its pull, and not at all when the turtle already faces it', () => {
  const end = (...props: string[]) => (lsystem('set axiom "FFFF"', ...props).polylines as Curve[])[0].vertices[4];
  expect(end().map(round)).toEqual([4, 0, 0]);
  const drooped = end('set bend 20');
  expect(drooped[1]).toBeLessThan(-0.5);
  expect(drooped[0]).toBeLessThan(4);
  expect(round(drooped[2])).toBe(0);
  expect(end('set bend 20', 'set tropism [0, 1, 0]')[1]).toBeCloseTo(-drooped[1]);
  expect(end('set bend 20', 'set tropism [1, 0, 0]').map(round)).toEqual([4, 0, 0]);
  expect(codes('node /geo/l geo:lsystem\nset seed 1\nset axiom F\nset bend 5\nset tropism [0, 0, 0]')).toEqual(['invalid-geometry']);
});

test('bark roughens a tube and cuts long stretches into shorter rings', () => {
  const tube = (extra: string) => node('/geo/t', ['node /geo/l geo:lsystem', 'set seed 1', 'set axiom "^(90)F(2)F(2)"',
    'node /geo/t geo:tube', 'set sides 12', 'set radius 0.2', extra, 'connect /geo/l/polylines /geo/t/paths'].join('\n')).geometry as Mesh;
  const smooth = tube('set bark 0'), rough = tube('set bark 0.3\nset ridges 4');
  expect(smooth.positions).toHaveLength(3 * 13 * 3);
  expect(rough.positions.length).toBeGreaterThan(smooth.positions.length);
  const radii = (mesh: Mesh) => [...Array(12).keys()].map(j => Math.hypot(mesh.positions[j * 3], mesh.positions[j * 3 + 2]));
  expect(new Set(radii(smooth).map(round)).size).toBe(1);
  expect(Math.max(...radii(rough)) - Math.min(...radii(rough))).toBeGreaterThan(0.02);
  expect(tube('set bark 0.3\nset ridges 4')).toEqual(rough);
});

test('lobes, veins and an edge colour add detail to a leaf', () => {
  const leaf = (extra = '') => node('/geo/leaf', 'node /geo/leaf geo:leaf\nset arch 0\nset fold 0\n' + extra).geometry as Mesh;
  const plain = leaf(), split = leaf('set lobes 3\nset lobeDepth 0.8');
  expect(plain.positions).toHaveLength(3 * 3 * 6);
  expect(split.positions.length).toBeGreaterThan(plain.positions.length);
  const widths = (mesh: Mesh) => mesh.positions.filter((_, i) => i % 3 === 2).map(Math.abs);
  // A notch: somewhere along the middle of the blade it narrows and widens again.
  const edge = widths(split).filter((_, i) => i % 3 === 0).slice(2, -2);
  expect(edge.some((w, i) => i > 0 && i < edge.length - 1 && w < edge[i - 1] && w < edge[i + 1])).toBe(true);
  expect(leaf('set veins 4\nset ribColor "#ffffff"').positions).toHaveLength(3 * 5 * 9);
  expect(codes('node /geo/leaf geo:leaf\nset lobes 99')).toEqual(['invalid-geometry']);
});

test('a flower opens round +X and a fruit hangs below its stem', () => {
  const flower = node('/geo/f', 'node /geo/f geo:flower\nset petals 6\nset length 1\nset open 90\nset curl 0\nset center 0').geometry as Mesh;
  const ys = flower.positions.filter((_, i) => i % 3 === 1), zs = flower.positions.filter((_, i) => i % 3 === 2);
  expect(Math.max(...ys)).toBeCloseTo(1, 1);
  expect(Math.min(...ys)).toBeCloseTo(-1, 1);
  expect(Math.max(...zs)).toBeGreaterThan(0.8);
  const more = node('/geo/f', 'node /geo/f geo:flower\nset petals 6\nset layers 2').geometry as Mesh;
  expect(more.positions.length).toBeGreaterThan(flower.positions.length);
  const fruit = node('/geo/q', 'node /geo/q geo:fruit\nset size 0.2\nset length 1.5\nset stalk 0.05').geometry as Mesh;
  const down = fruit.positions.filter((_, i) => i % 3 === 1);
  expect(Math.max(...down)).toBeCloseTo(-0.05);
  expect(Math.min(...down)).toBeCloseTo(-0.35);
  expect(codes('node /geo/f geo:flower\nset petals 0')).toEqual(['invalid-geometry']);
});

test('grass is all leaves, and a weeping tree hangs below its boughs', () => {
  const grass = node('/geo/p', 'node /geo/p geo:plant\nset kind grass\nset height 0.5');
  expect((grass.stems as unknown as Mesh).positions).toHaveLength(0);
  expect(extent(grass.leaves as unknown as Mesh).top).toBeGreaterThan(0.3);
  const willow = node('/geo/p', 'node /geo/p geo:plant\nset kind willow').points as Mark[];
  // Most leaves on the withes point downward.
  expect(willow.filter(mark => mark.tangent[1] < 0).length).toBeGreaterThan(willow.length / 2);
});

type Image = { width: number; height: number; pixels: number[] };

test('a leaf can be drawn from a generated image on a plain strip', () => {
  const leaf = (extra = '') => node('/geo/leaf', 'node /geo/leaf geo:leaf\nset detail image\nset segments 4\n' + extra).geometry as Mesh & { image: Image; uvs: number[] };
  const plain = leaf();
  expect(plain.positions).toHaveLength(3 * 3 * 5);
  expect(plain.indices).toHaveLength(3 * 2 * 2 * 4);
  expect(plain.uvs).toHaveLength(2 * 3 * 5);
  const { width, height, pixels } = plain.image;
  expect([width, height, pixels.length]).toEqual([128, 256, 128 * 256 * 4]);
  const alpha = (image: Image, x: number, y: number) => image.pixels[(y * image.width + x) * 4 + 3];
  // The middle of the blade is leaf and its corners are not.
  expect(alpha(plain.image, 64, 128)).toBe(255);
  expect(alpha(plain.image, 2, 250)).toBe(0);
  // The midrib is a different colour from the blade beside it.
  const green = (x: number) => plain.image.pixels[(128 * width + x) * 4 + 1];
  expect(Math.abs(green(64) - green(40))).toBeGreaterThan(10);
  // The same numbers give the same image, so leaves share it; a different seed grows different fine veins.
  expect(leaf().image).toBe(plain.image);
  expect(leaf('set seed 2').image).not.toBe(plain.image);
  const covered = (image: Image) => image.pixels.filter((value, i) => i % 4 === 3 && value).length;
  expect(covered(leaf('set lobes 4\nset lobeDepth 0.8').image)).toBeLessThan(covered(plain.image));
  expect(covered(leaf('set shape heart\nset width 0.8\nset holes 0.8').image))
    .toBeLessThan(covered(leaf('set shape heart\nset width 0.8').image));
  for (const venation of ['palmate', 'parallel', 'open', 'none']) expect(covered(leaf('set venation ' + venation).image)).toBeGreaterThan(2000);
  expect(codes('node /geo/leaf geo:leaf\nset detail image\nset venation spiral')).toEqual(['invalid-geometry']);
  expect(codes('node /geo/leaf geo:leaf\nset detail photo')).toEqual(['invalid-geometry']);
});

test('a plant drawn with leaf images uses far fewer triangles, and its leaves share one image', () => {
  const plant = (detail: string) => node('/geo/p', `node /geo/p geo:plant\nset kind tree\nset detail ${detail}`).leaves as unknown as Mesh & { image?: Image };
  const mesh = plant('mesh'), image = plant('image');
  expect(mesh.image).toBeUndefined();
  expect(image.image!.pixels).toHaveLength(128 * 256 * 4);
  expect(image.indices.length * 4).toBeLessThan(mesh.indices.length);
  // A blossom tree has leaves drawn with an image and flowers that are not: two meshes.
  const mixed = node('/geo/p', 'node /geo/p geo:plant\nset kind blossom\nset detail image').leaves as unknown as { kind: string; geometries: Mesh[] };
  expect(mixed.kind).toBe('merge');
  expect(mixed.geometries).toHaveLength(2);
});

test('the leaves example evaluates', () => {
  const text = readFileSync(resolve(__dirname, '../../../../docs/examples/leaves.vim3d'), 'utf8');
  const geo = value(evaluateFrame(value(compileScene({ path: 'leaves.vim3d', text }, { contexts })), 0)).contexts.geo;
  expect(geo.filter(entry => entry.type === 'geo:leaf')).toHaveLength(7);
});

type Lines = { vertices: number[][]; radii: number[] }[];

test('stem widths follow Leonardo\'s rule, and thicken toward the ground when both ends are given', () => {
  const lines = (stems: object) => node('/geo/p', `node /geo/p geo:plant\nset definition ${JSON.stringify({
    fit: false, skeleton: { axiom: '^(90)F[+F[+F][-F]][-F]', rules: [], generations: 0, angle: 30, step: 1 }, stems,
  })}`).polylines as unknown as Lines;
  // Three end shoots of width w: the fork below two of them is w * 2^(1/2), the trunk w * 3^(1/2).
  const [trunk, bough, twig, , other] = lines({ exponent: 2, base: 0.3 });
  const w = 0.3 / Math.sqrt(3);
  expect(trunk.radii.map(round)).toEqual([0.3, 0.3]);
  expect(bough.radii[1]).toBeCloseTo(w * Math.SQRT2);
  expect(twig.radii[1]).toBeCloseTo(w);
  expect(other.radii[1]).toBeCloseTo(w);
  expect(bough.radii[1] ** 2 + other.radii[1] ** 2).toBeCloseTo(trunk.radii[1] ** 2);
  // Only the end width given: every end shoot is that wide.
  expect(lines({ exponent: 2, tip: 0.01 })[0].radii[0]).toBeCloseTo(0.01 * Math.sqrt(3));
  // Both: ends at `tip`, the ground at `base`, each stem narrowing along its length, the rule still holding at forks.
  const both = lines({ exponent: 2, base: 0.3, tip: 0.01 });
  expect(both[0].radii[0]).toBeCloseTo(0.3);
  expect(both[2].radii[1]).toBeCloseTo(0.01);
  expect(both[0].radii[1]).toBeLessThan(both[0].radii[0]);
  expect(both[1].radii[0] ** 2 + both[4].radii[0] ** 2).toBeCloseTo(both[0].radii[1] ** 2);
  expect(codes(`node /geo/p geo:plant\nset definition ${JSON.stringify({ skeleton: { axiom: 'F', rules: [], generations: 0 }, stems: { exponent: 9, base: 1 } })}`))
    .toEqual(['invalid-plant']);
  expect(codes(`node /geo/p geo:plant\nset definition ${JSON.stringify({ skeleton: { axiom: 'F', rules: [], generations: 0 }, stems: { exponent: 2 } })}`))
    .toEqual(['invalid-plant']);
});

test('a plant sags under its own weight: thin stems hang, thick ones hold, upright ones stand', () => {
  const grow = (axiom: string, sag: number, stems: object = { radius: 1 }) => {
    const outputs = node('/geo/p', `node /geo/p geo:plant\nset definition ${JSON.stringify({
      fit: false, skeleton: { axiom, rules: [], generations: 0, angle: 30, step: 1, sag }, stems, leaves: { L: { length: 0.2 } },
    })}`);
    return { lines: outputs.polylines as unknown as Lines, marks: outputs.points as unknown as { position: number[]; tangent: number[] }[] };
  };
  const end = (lines: Lines) => lines[lines.length - 1].vertices.at(-1)!;
  const pieces = (lines: Lines) => lines.flatMap(line => line.vertices.slice(1).map((p, k) => [line.vertices[k], p]));
  // A level stem of four pieces, one width throughout.
  const level = '!(0.05)FFFFL';
  expect(end(grow(level, 0).lines)[1]).toBeCloseTo(0);
  const hung = grow(level, 20);
  expect(end(hung.lines)[1]).toBeLessThan(-0.1);
  // It bends most at the held end, where it carries the most.
  const drop = pieces(hung.lines).map(([from, to]) => from[1] - to[1]);
  expect(drop).toHaveLength(4);
  expect(drop[0]).toBeGreaterThan(0);
  expect(drop[1] - drop[0]).toBeGreaterThan(drop[3] - drop[2]);
  // The leaf at its end moves and turns with it.
  expect(hung.marks[0].position).toEqual(end(hung.lines));
  expect(hung.marks[0].tangent[1]).toBeLessThan(-0.05);
  // Pieces keep their length.
  for (const [from, to] of pieces(hung.lines)) expect(Math.hypot(...to.map((c, i) => c - from[i]))).toBeCloseTo(1);
  // A thin shoot off a thick stem hangs far more than the stem does.
  const forked = grow('!(0.2)FF[!(0.02)+FFL]FF', 6).lines;
  const straight = grow('!(0.2)FF[!(0.02)+FFL]FF', 0).lines;
  const fall = (line: number) => end([straight[line]])[1] - end([forked[line]])[1];
  expect(forked).toHaveLength(3);
  expect(fall(1)).toBeGreaterThan(fall(0) * 5);
  // Straight up: nothing to bend it.
  expect(end(grow('^(90)!(0.05)FFFF', 50).lines).map(round)).toEqual([0, 4, 0]);
  expect(codes(`node /geo/p geo:plant\nset definition ${JSON.stringify({ skeleton: { axiom: 'F', rules: [], generations: 0, sag: -1 } })}`)).toEqual(['invalid-plant']);
});

test('bark can be drawn from a repeating image on a plain tube', () => {
  const tube = (extra: string) => node('/geo/t', ['node /geo/l geo:lsystem', 'set seed 1', 'set axiom "^(90)!(0.5)F(6)!(0.25)F(6)"',
    'node /geo/t geo:tube', 'set sides 8', 'set bark 0.6', extra, 'connect /geo/l/polylines /geo/t/paths'].join('\n'))
    .geometry as Mesh & { uvs: number[]; colors?: number[]; image?: Image & { repeat?: boolean } };
  const shaped = tube(''), drawn = tube('set detail image\nset color "#806040"');
  expect(shaped.image).toBeUndefined();
  const image = drawn.image!;
  expect([image.width, image.height, image.pixels.length, image.repeat]).toEqual([128, 256, 128 * 256 * 4, true]);
  // The tube is not cut up to carry the bark, so it has far fewer triangles.
  expect(drawn.indices.length * 2).toBeLessThan(shaped.indices.length);
  expect(drawn.positions).toHaveLength(3 * 9 * 3);
  // Opaque everywhere, with cracks darker than ridges.
  const shades = image.pixels.filter((_, i) => i % 4 === 0);
  expect(image.pixels.filter((value, i) => i % 4 === 3 && value !== 255)).toHaveLength(0);
  expect(Math.max(...shades) - Math.min(...shades)).toBeGreaterThan(60);
  // Along the stem counts in turns round it, the image being twice as tall as wide: a stretch of length l and mean
  // radius r adds l / (2 pi r * 2). The first is 0.5 throughout; the second narrows to 0.25 and winds faster.
  const along = (ring: number) => drawn.uvs[ring * 9 * 2 + 1];
  expect(along(0)).toBe(0);
  expect(along(1)).toBeCloseTo(6 / (2 * Math.PI * 0.5 * 2));
  expect(along(2) - along(1)).toBeCloseTo(6 / (2 * Math.PI * 0.375 * 2));
  // It repeats: the two edges are no more different than neighbours are.
  const row = (y: number) => Array.from({ length: 128 }, (_, x) => image.pixels[(y * 128 + x) * 4]);
  const jump = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
  expect(jump(row(0), row(255))).toBeLessThan(jump(row(0), row(40)));
  // Each pattern is its own image, and the same numbers give the same one.
  const images = ['furrowed', 'plates', 'bands', 'smooth'].map(pattern => tube(`set detail image\nset pattern ${pattern}`).image);
  expect(new Set(images).size).toBe(4);
  expect(tube('set detail image\nset pattern plates').image).toBe(images[1]);
  expect(codes(['node /geo/t geo:tube', 'set paths []', 'set detail image', 'set bark 0.5', 'set pattern stripes'].join('\n'))).toEqual(['invalid-geometry']);
  // A plant told to use images does so for its bark as well as its leaves.
  const stems = node('/geo/p', 'node /geo/p geo:plant\nset kind tree\nset detail image').stems as unknown as { image?: Image };
  expect(stems.image!.pixels).toHaveLength(128 * 256 * 4);
});

test('a crown is grown into its shape by competing for space', () => {
  const grow = (crown: object, extra = '') => node('/geo/p', `node /geo/p geo:plant\nset definition ${JSON.stringify({
    fit: false, params: { height: 6, spread: 4, thickness: 0.2 }, skeleton: { crown: { points: 150, ...crown } },
    stems: { exponent: 2.3, tip: 0.01 }, leaves: { L: { length: 0.2 } },
  })}\n${extra}`);
  const round = grow({ shape: 'round', trunk: 0.25 });
  const lines = round.polylines as unknown as Lines;
  expect(lines.length).toBeGreaterThan(40);
  // One tree: every line but the trunk starts where an earlier line ends.
  const ends = new Set<string>();
  lines.forEach((line, index) => {
    if (index) expect(ends.has(line.vertices[0].join())).toBe(true);
    ends.add(line.vertices.at(-1)!.join());
  });
  expect(lines[0].vertices[0]).toEqual([0, 0, 0]);
  // It stays inside its shape (give or take a step) and fills most of it.
  const all = lines.flatMap(line => line.vertices);
  const step = 6 * 0.035;
  expect(Math.max(...all.map(p => p[1]))).toBeLessThan(6 + step);
  expect(Math.max(...all.map(p => p[1]))).toBeGreaterThan(5);
  expect(Math.max(...all.map(p => Math.hypot(p[0], p[2])))).toBeLessThan(2 + step);
  expect(Math.max(...all.map(p => Math.hypot(p[0], p[2])))).toBeGreaterThan(1.5);
  // Nothing branches below the crown.
  expect(Math.min(...lines.slice(1).map(line => line.vertices[0][1]))).toBeGreaterThan(0.5);
  // Steps are all one length.
  for (const line of lines.slice(0, 20)) for (let k = 1; k < line.vertices.length; k++) {
    expect(Math.hypot(...line.vertices[k].map((c, i) => c - line.vertices[k - 1][i]))).toBeCloseTo(step);
  }
  // The trunk is the thickest stem and the twigs end at `tip`, with leaves in pairs on them.
  expect(lines[0].radii[0]).toBeCloseTo(0.2);
  expect(Math.min(...lines.flatMap(line => line.radii))).toBeCloseTo(0.01);
  const marks = round.points as unknown as { position: number[] }[];
  expect(marks.length).toBeGreaterThan(100);
  expect(marks[0].position).toEqual(marks[1].position);
  // A cone is narrow at the top where a dome is wide at the bottom.
  const widthAt = (shape: string, low: number, high: number) => Math.max(...(grow({ shape, trunk: 0.2 }).polylines as unknown as Lines)
    .flatMap(line => line.vertices).filter(p => p[1] >= low && p[1] < high).map(p => Math.hypot(p[0], p[2])));
  expect(widthAt('cone', 5, 6.5)).toBeLessThan(widthAt('cone', 1.5, 2.5) * 0.6);
  // The seed scatters the points: the same seed gives the same tree.
  expect(grow({ shape: 'round', trunk: 0.25 }).polylines).toEqual(round.polylines);
  expect(grow({ shape: 'round', trunk: 0.25 }, 'set seed 9').polylines).not.toEqual(round.polylines);
  const bad = (crown: object, stems: object = { exponent: 2.3, tip: 0.01 }) => codes(`node /geo/p geo:plant\nset definition ${JSON.stringify({
    params: { height: 6, spread: 4, thickness: 0.2 }, skeleton: { crown }, stems })}`);
  expect(bad({ shape: 'cube' })).toEqual(['invalid-plant']);
  expect(bad({ points: 0 })).toEqual(['invalid-plant']);
  expect(bad({ reach: 0.01 })).toEqual(['invalid-plant']);
  expect(bad({}, {})).toEqual(['invalid-plant']);
});

test('the nodes are installed beside a host\'s own, and a host can add kinds', () => {
  // Without the package a scene has no plant node.
  expect(compileScene({ path: 'p.vim3d', text: 'node /geo/p geo:plant\nset kind tree' })).toHaveProperty('diagnostics');
  // A host's other geometry nodes stay, and can be stamped.
  const dot = { type: 'host:dot', inputs: [], outputs: [{ name: 'geometry', type: 'object' as const }], props: [],
    evaluate: () => ({ geometry: { primitive: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] } }) };
  const withHost = plants([{ name: 'geo', stage: 'geo', nodeTypes: [dot] }]);
  expect(withHost).toHaveLength(1);
  expect(withHost[0].nodeTypes.map(node => node.type)).toEqual(['host:dot', 'geo:tube', 'geo:leaf', 'geo:flower', 'geo:fruit', 'geo:stamp', 'geo:plant', 'geo:lawn', 'geo:hedge', 'geo:bed']);
  const stamped = value(evaluateFrame(value(compileScene({ path: 'p.vim3d', text:
    'node /geo/s geo:stamp\nset type host:dot\nset points [{"position": [0, 0, 0]}, {"position": [5, 0, 0]}]' }, { contexts: withHost })), 0));
  expect((stamped.contexts.geo[0].outputs.geometry as unknown as Mesh).positions).toHaveLength(18);
  expect(() => plants(withHost)).toThrow('Duplicate node type: geo:tube');
  // A kind of the host's own, by name.
  const mine = plants([], { kinds: { reed: { ...plantKinds.grass } } });
  const grown = value(evaluateFrame(value(compileScene({ path: 'p.vim3d', text: 'node /geo/p geo:plant\nset kind reed' }, { contexts: mine })), 0));
  expect((grown.contexts.geo[0].outputs.leaves as unknown as Mesh).indices.length).toBeGreaterThan(0);
  expect(codes('node /geo/p geo:plant\nset kind reed')).toEqual(['invalid-plant']);
});
