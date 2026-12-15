import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

type Mesh = { primitive: string; positions: number[]; indices: number[]; colors?: number[]; normals?: number[] };
type Curve = { vertices: number[][]; radii?: number[] };
type Mark = { position: number[]; tangent: number[]; up: number[]; symbol: string; value?: number; radius: number };
const evaluate = (text: string) => evaluateFrame(value(compileScene({ path: 'plant.vim3d', text })), 0);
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
  expect(tube.positions).toHaveLength(3 * 4 * 3);
  expect(tube.indices).toHaveLength(3 * (2 * 4 * 2 + 2));
  const radius = (ring: number) => Math.hypot(tube.positions[ring * 12], tube.positions[ring * 12 + 2]);
  expect([0, 1, 2].map(ring => round(radius(ring)))).toEqual([1, 1, 0.5]);
  expect(tube.positions[25]).toBeCloseTo(4);
  expect(Object.isFrozen(tube.positions)).toBe(true);
});

test('a leaf grows along +X, is two-sided, and takes a colour', () => {
  const leaf = node('/geo/leaf', 'node /geo/leaf geo:leaf\nset length 2\nset width 0.5\nset arch 0\nset fold 0\nset color "#ffffff"').geometry as Mesh;
  const xs = leaf.positions.filter((_, i) => i % 3 === 0), ys = leaf.positions.filter((_, i) => i % 3 === 1);
  expect([Math.min(...xs), Math.max(...xs)].map(round)).toEqual([0, 2]);
  expect(ys.every(y => Math.abs(y) < 1e-9)).toBe(true);
  expect(leaf.indices.length % 6).toBe(0);
  expect(leaf.colors!.slice(0, 3)).toEqual([1, 1, 1]);
  expect(codes('node /geo/leaf geo:leaf\nset shape round')).toEqual(['invalid-geometry']);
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
  for (const kind of ['tree', 'conifer', 'palm', 'shrub']) {
    const { stems, leaves, points } = plant('set kind ' + kind, 'set height 5', 'set spread 3', 'set seed 2');
    const { top, reach } = extent(stems as unknown as Mesh);
    expect(top).toBeGreaterThan(4.9);
    expect(top).toBeLessThan(5.2);
    expect(reach).toBeGreaterThan(1.3);
    expect(reach).toBeLessThan(1.9);
    expect((points as Mark[]).length).toBeGreaterThan(50);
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
  const geo = value(evaluateFrame(value(compileScene({ path: 'plants.vim3d', text })), 0)).contexts.geo;
  expect(geo.filter(entry => entry.type === 'geo:plant')).toHaveLength(6);
});
