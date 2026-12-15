import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { buildings } from '../dist/index.js';

const contexts = buildings();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
type Point = { position: number[]; tangent: number[]; up: number[]; normal: number[]; size: number[]; symbol: string; index: number; count: number };
type Mesh = { positions: number[]; indices: number[]; normals: number[]; colors: number[] };
const scene = (rules: string[], ...props: string[]) => ['node /geo/g geo:grammar', 'set rules ' + JSON.stringify(rules), ...props].join('\n');
const evaluate = (text: string) => evaluateFrame(value(compileScene({ path: 'g.vim3d', text }, { contexts })), 0);
const grow = (rules: string[], ...props: string[]) => {
  const outputs = value(evaluate(scene(rules, ...props))).contexts.geo[0].outputs;
  return { points: outputs.points as unknown as Point[], mesh: outputs.geometry as unknown as Mesh };
};
const message = (rules: string[], ...props: string[]) => {
  const result = evaluate(scene(rules, ...props));
  return 'diagnostics' in result ? result.diagnostics[0].message : '';
};
const round = (n: number) => Number(n.toFixed(6)) || 0;
const box = ['set width 10', 'set height 6', 'set depth 4'];

test('a split gives fixed parts their size and shares what is left among the flexible ones', () => {
  const { points } = grow(['Box = split(x) { 1: A | ~1: B | ~3: C | 2: D }'], ...box);
  expect(points.map(point => point.symbol)).toEqual(['A', 'B', 'C', 'D']);
  // 10 wide, 3 fixed, 7 left to share 1 to 3.
  expect(points.map(point => round(point.size[0]))).toEqual([1, 1.75, 5.25, 2]);
  expect(points.map(point => round(point.position[0]))).toEqual([-5, -4, -2.25, 3]);
  expect(points.map(point => [point.index, point.count])).toEqual([[0, 4], [1, 4], [2, 4], [3, 4]]);
  // The other two sizes are untouched, and the pieces are boxes: six faces of two triangles each.
  expect(points[1].size.slice(1)).toEqual([6, 4]);
  expect(grow(['Box = split(x) { 1: A | ~1: B }'], ...box).mesh.indices).toHaveLength(2 * 6 * 2 * 3);
  // Along y and z too.
  expect(grow(['Box = split(y) { ~1: A | ~2: B }'], ...box).points.map(point => round(point.size[1]))).toEqual([2, 4]);
  expect(grow(['Box = split(z) { 1: A | ~1: B }'], ...box).points.map(point => round(point.position[2]))).toEqual([-2, -1]);
  // Fixed parts that do not fit all shrink alike.
  expect(grow(['Box = split(x) { 15: A | 5: B }'], ...box).points.map(point => round(point.size[0]))).toEqual([7.5, 2.5]);
});

test('a repeated part is copied as often as comes nearest its size, and always fills the length', () => {
  const widths = (width: number) => grow(['Box = split(x) { 0.5: Edge | ~2: Bay * | 0.5: Edge }'], `set width ${width}`, 'set height 3', 'set depth 1')
    .points.filter(point => point.symbol === 'Bay').map(point => round(point.size[0]));
  // 9 to fill: round(9 / 2) = 5 copies of 1.8. (4.5 rounds up.)
  expect(widths(10)).toEqual([1.8, 1.8, 1.8, 1.8, 1.8]);
  expect(widths(7)).toEqual([2, 2, 2]);
  // Never none, however narrow.
  expect(widths(1.6)).toEqual([0.6]);
  // Repeated parts that stand together repeat together.
  const rhythm = grow(['Box = split(x) { ~1: A * | ~3: B * }'], 'set width 12', 'set height 3', 'set depth 1').points;
  expect(rhythm.map(point => point.symbol).join('')).toBe('ABABAB');
  expect(rhythm.map(point => round(point.size[0]))).toEqual([1, 3, 1, 3, 1, 3]);
  // A piece knows its place in the row, so a rule can treat the ends or every other one differently.
  const ends = grow(['Box = split(x) { ~2: Bay * }', 'Bay ? index == 0 || index == count - 1 = End', 'Bay ? index % 2 == 1 = Odd', 'Bay = Even'],
    ...box).points.map(point => point.symbol);
  expect(ends).toEqual(['End', 'Odd', 'Even', 'Odd', 'End']);
});

test('comp gives a solid\'s faces, each a flat shape facing out with y up', () => {
  const { points, mesh } = grow(['Box = comp { front: F | back: B | left: L | right: R | top: T | bottom: U }'], ...box);
  const face = (symbol: string) => points.find(point => point.symbol === symbol)!;
  expect(points).toHaveLength(6);
  expect(face('F')).toMatchObject({ position: [-5, 0, 2], normal: [0, 0, 1], size: [10, 6, 0], up: [0, 1, 0] });
  expect(face('B')).toMatchObject({ position: [5, 0, -2], normal: [0, 0, -1], size: [10, 6, 0], tangent: [-1, 0, 0] });
  expect(face('R')).toMatchObject({ position: [5, 0, 2], normal: [1, 0, 0], size: [4, 6, 0] });
  expect(face('L')).toMatchObject({ position: [-5, 0, -2], normal: [-1, 0, 0], size: [4, 6, 0] });
  expect(face('T')).toMatchObject({ position: [-5, 6, 2], normal: [0, 1, 0], size: [10, 4, 0] });
  // On every face, x across y is the way it faces.
  for (const { tangent: [a, b, c], up: [d, e, f], normal } of points) {
    expect([b * f - c * e, c * d - a * f, a * e - b * d].map(round)).toEqual(normal.map(round));
  }
  // Flat pieces are one quad each, with that normal.
  expect(mesh.indices).toHaveLength(6 * 6);
  expect(mesh.normals.slice(0, 3)).toEqual([0, 0, 1]);
  // `side` is every upright face without an entry of its own; a face with no entry is left out.
  expect(grow(['Box = comp { front: F | side: S }'], ...box).points.map(point => point.symbol)).toEqual(['F', 'S', 'S', 'S']);
});

test('a lot is extruded into a mass standing on it, and a face out of or into its wall', () => {
  const lot = grow(['Lot = extrude(7) Mass'], 'set width 8', 'set depth 5').points[0];
  expect(lot).toMatchObject({ position: [-4, 0, -2.5], size: [8, 7, 5], up: [0, 1, 0], normal: [0, 0, 1] });
  expect(grow(['Lot = Lot2'], 'set width 8', 'set depth 5').points[0]).toMatchObject({ size: [8, 5, 0], normal: [0, 1, 0] });
  const out = grow(['Box = comp { front: extrude(0.5) Sill }'], ...box).points[0];
  expect(out).toMatchObject({ position: [-5, 0, 2], size: [10, 6, 0.5] });
  const into = grow(['Box = comp { front: extrude(-0.5) Recess }'], ...box).points[0];
  expect(into).toMatchObject({ position: [-5, 0, 1.5], size: [10, 6, 0.5] });
  expect(message(['Box = extrude(1) A'], ...box)).toContain('extrude needs a flat shape');
});

test('rules read the scope, the node\'s parameters and chance', () => {
  // w, h and d are the shape's own sizes; `floors` comes from params.
  const { points } = grow(['Box = split(y) { ~h / floors: Floor * }', 'Floor ? w > 8 = Wide', 'Floor = Narrow'], ...box, 'set params {"floors": 4}');
  expect(points.map(point => [point.symbol, round(point.size[1])])).toEqual([['Wide', 1.5], ['Wide', 1.5], ['Wide', 1.5], ['Wide', 1.5]]);
  // The node's own width, height and depth can be named too.
  expect(grow(['Box = split(x) { width / 4: A | ~1: B }'], ...box).points[0].size[0]).toBe(2.5);
  // Weights choose between rules, the same way for the same seed.
  const chance = ['Box = split(x) { ~1: Bay * }', 'Bay = Plain : 0.5', 'Bay = Fancy : 0.5'];
  const symbols = (seed: number) => grow(chance, ...box, `set seed ${seed}`).points.map(point => point.symbol).join();
  expect(symbols(3)).toBe(symbols(3));
  expect(new Set([1, 2, 3, 4, 5, 6].map(symbols)).size).toBeGreaterThan(1);
  // Move and size change the scope; brackets put it back; Nil is nothing.
  const moved = grow(['Box = [ move(1, 2, 0) size(2, 2, 1) A ] B Nil'], ...box).points;
  expect(moved[0]).toMatchObject({ symbol: 'A', position: [-4, 2, -2], size: [2, 2, 1] });
  expect(moved[1]).toMatchObject({ symbol: 'B', position: [-5, 0, -2], size: [10, 6, 4] });
  expect(moved).toHaveLength(2);
});

test('pieces are coloured by name', () => {
  const { mesh } = grow(['Box = comp { front: Wall }'], ...box, 'set colors {"Wall": "#ffffff"}');
  expect(mesh.colors.slice(0, 3)).toEqual([1, 1, 1]);
  const plain = grow(['Box = comp { front: Wall | back: Trim }'], ...box).mesh.colors;
  expect(plain.slice(0, 3)).not.toEqual(plain.slice(12, 15));
  expect(message(['Box = A'], ...box, 'set colors {"A": "red"}')).toContain('colors.A must be a colour');
});

test.each([
  [['Box split(x)'], "invalid rule 'Box split(x)'"],
  [['Box = split(q) { 1: A }'], 'split takes x, y or z'],
  [['Box = split(x) { A | B }'], 'a part needs a size and a colon'],
  [['Box = comp { roof: A }'], 'a face is one of'],
  [['Box = split(x) { 1: A '], 'expected }'],
  [['Box = split(x) { wide: A }'], "'wide' is not a parameter"],
  [['Box = Box'], 'rules nest more than 64 deep at Box'],
  [['Box = ] A'], 'unmatched ]'],
  [['Box = A : 2'], 'rule weight must be between 0 and 1'],
])('rejects %j', (rules, text) => {
  expect(message(rules, ...box)).toContain(text);
});

test('the node is installed beside a host\'s own, and the example evaluates', () => {
  expect(compileScene({ path: 'g.vim3d', text: scene(['A = B']) })).toHaveProperty('diagnostics');
  expect(() => buildings(contexts)).toThrow('Duplicate node type: geo:grammar');
  const text = readFileSync(resolve(__dirname, '../../../../docs/examples/buildings.vim3d'), 'utf8');
  const geo = value(evaluateFrame(value(compileScene({ path: 'buildings.vim3d', text }, { contexts })), 0)).contexts.geo;
  const made = geo.filter(entry => entry.type === 'geo:grammar');
  expect(made).toHaveLength(3);
  // More floors and a wider lot give more windows from the same rules.
  const windows = made.map(entry => (entry.outputs.points as unknown as Point[]).filter(point => point.symbol === 'Window').length);
  expect(windows[0]).toBeLessThan(windows[1]);
  expect(windows[1]).toBeLessThan(windows[2]);
});
