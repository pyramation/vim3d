import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

type Sample = { position: number[]; scale?: number | number[]; tangent?: number[]; side?: number[]; floors?: number };
const compile = (...lines: string[]) => value(compileScene({ path: 'jitter.vim3d', text: lines.join('\n') }));
const outputs = (...lines: string[]) => value(evaluateFrame(compile('node /geo/j geo:jitter', ...lines), 0))
  .contexts.geo.find(node => node.path === '/geo/j').outputs as { points: unknown; geometry: { vertices: number[][] } };
const points = (items: unknown) => 'set points ' + JSON.stringify(items);
const diagnostics = (...lines: string[]) => evaluateFrame(compile('node /geo/j geo:jitter', ...lines), 0);

const row = Array.from({ length: 50 }, (_, i) => [i * 10, 0, 0]);

test('requires a safe integer seed', () => {
  expect(compileScene({ path: 'j.vim3d', text: 'node /geo/j geo:jitter\n' + points([[0, 0, 0]]) })).toMatchObject({
    diagnostics: [expect.objectContaining({ message: expect.stringContaining('seed') })],
  });
  expect(diagnostics('set seed 0.5', points([[0, 0, 0]]))).toMatchObject({
    diagnostics: [expect.objectContaining({ code: 'invalid-jitter', message: expect.stringContaining('seed must be a safe integer') })],
  });
});

test('zero amounts leave points unchanged and keep the input shape', () => {
  expect(outputs('set seed 1', points(row)).points).toEqual(row);
  const wrapped = { samples: [{ position: [1, 2, 3], floors: 4 }], name: 'lots' };
  expect(outputs('set seed 1', points(wrapped)).points).toEqual(wrapped);
});

test('world-axis offsets stay within each bound, are seeded, and are deterministic', () => {
  const lines = ['set seed 42', points(row), 'set x 2', 'set z 0.5'];
  const { points: moved, geometry } = outputs(...lines) as { points: number[][]; geometry: { vertices: number[][] } };
  expect(geometry).toEqual({ primitive: 'points', vertices: moved });
  moved.forEach(([x, y, z], i) => {
    expect(Math.abs(x - i * 10)).toBeLessThan(2);
    expect(y).toBe(0);
    expect(Math.abs(z)).toBeLessThan(0.5);
  });
  expect(new Set(moved.map(([x], i) => Math.sign(x - i * 10))).size).toBe(2);
  expect(outputs(...lines).points).toEqual(moved);
  expect(outputs('set seed 43', points(row), 'set x 2', 'set z 0.5').points).not.toEqual(moved);
  expect(outputs(...lines.slice(0, 2), 'set x 2').points).toEqual(moved.map(([x], i) => [x, 0, row[i][2]]));
});

test('a point jitter depends only on the seed and its index', () => {
  const all = outputs('set seed 9', points(row), 'set x 1').points as number[][];
  const head = outputs('set seed 9', points(row.slice(0, 3)), 'set x 1').points as number[][];
  expect(head).toEqual(all.slice(0, 3));
});

test('along and side move samples on their own frame and keep other fields', () => {
  const samples = row.map(position => ({ position, tangent: [0, 0, 2], side: [-3, 0, 0], floors: 3 }));
  const moved = outputs('set seed 5', points(samples), 'set along 1.5', 'set side 0.25').points as Sample[];
  moved.forEach((sample, i) => {
    expect(sample).toMatchObject({ tangent: [0, 0, 2], side: [-3, 0, 0], floors: 3 });
    expect(Math.abs(sample.position[0] - i * 10)).toBeLessThan(0.25);
    expect(sample.position[1]).toBe(0);
    expect(Math.abs(sample.position[2])).toBeLessThan(1.5);
  });
});

test('scale jitter multiplies the sample scale and turns tuples into samples', () => {
  const samples = [[0, 0, 0], { position: [1, 0, 0] }, { position: [2, 0, 0], scale: 2 }, { position: [3, 0, 0], scale: [1, 2, 3] }];
  const moved = outputs('set seed 3', points(samples), 'set scale 0.2').points as Sample[];
  expect(moved[0]).toEqual({ position: [0, 0, 0], scale: expect.any(Number) });
  const factors = [moved[0].scale, moved[1].scale, (moved[2].scale as number) / 2] as number[];
  factors.forEach(factor => expect(Math.abs(factor - 1)).toBeLessThan(0.2));
  const [sx, sy, sz] = moved[3].scale as number[];
  expect(sy / sx).toBeCloseTo(2, 12);
  expect(sz / sx).toBeCloseTo(3, 12);
});

test('jitters points geometry from geo:resample and its frames', () => {
  const scene = compile(
    'node /geo/sample geo:resample', 'set curve {"kind":"curve","vertices":[[0,0,0],[0,0,40]]}', 'set count 20',
    'node /geo/j geo:jitter', 'set seed 11', 'set side 1', 'set scale 0.1',
    'connect /geo/sample/geometry /geo/j/points',
  );
  const frame = value(evaluateFrame(scene, 0));
  const { points: jittered } = frame.contexts.geo.find(node => node.path === '/geo/j').outputs as {
    points: { primitive: string; vertices: number[][]; tangents: number[][]; sides: number[][]; scales: number[] };
  };
  expect(jittered.primitive).toBe('points');
  expect(jittered.tangents).toHaveLength(21);
  expect(jittered.scales).toHaveLength(21);
  jittered.vertices.forEach(([x, y, z], i) => {
    expect(Math.abs(x)).toBeLessThan(1);
    expect(y).toBe(0);
    expect(z).toBeCloseTo(i * 2, 12);
  });
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
});

test.each([
  ['negative amount', ['set x -1'], 'x must be a finite non-negative number'],
  ['scale of one', ['set scale 1'], 'scale must be less than 1'],
  ['missing tangent', ['set along 1'], 'point 0: missing tangent'],
  ['zero side', [points([{ position: [0, 0, 0], side: [0, 0, 0] }]), 'set side 1'], 'point 0: side must be a nonzero'],
  ['bad points', ['set points {"vertices":[]}'], 'points must be an array'],
  ['bad tuple', [points([[0, 0]])], 'point 0: position must be a finite XYZ vector'],
])('rejects %s', (_, lines, message) => {
  const props = lines[0].startsWith('set points') ? lines : [points([[0, 0, 0]]), ...lines];
  expect(diagnostics('set seed 1', ...props)).toMatchObject({
    diagnostics: [expect.objectContaining({ code: 'invalid-jitter', message: expect.stringContaining(message) })],
  });
});

test('the docs example feeds jittered samples into geo:copy', () => {
  const text = readFileSync(resolve(__dirname, '../../../../docs/examples/jitter.vim3d'), 'utf8');
  const frame = value(evaluateFrame(value(compileScene({ path: 'jitter.vim3d', text })), 0));
  const posts = frame.objects.find(object => object.path === '/obj/posts').proceduralGeometry as {
    geometries: { translate: number[]; scale: number[] }[];
  };
  expect(posts.geometries).toHaveLength(5);
  posts.geometries.forEach(({ translate: [x, , z], scale }, i) => {
    expect(Math.abs(x - (i * 4 - 8))).toBeLessThan(1);
    expect(Math.abs(z)).toBeLessThan(0.5);
    expect(Math.abs(scale[0] - 1)).toBeLessThan(0.25);
  });
});
