import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function offset(vertices: unknown, distance = 1, miterLimit = 4) {
  const scene = value(compileScene({ path: 'offset.vim3d', text: [
    'node /geo/edge geo:offset',
    'set curve ' + JSON.stringify({ kind: 'curve', id: 'edge', vertices }),
    'set distance ' + distance,
    'set miterLimit ' + miterLimit,
  ].join('\n') }));
  return evaluateFrame(scene, 0);
}

function points(vertices: number[][], distance?: number, miterLimit?: number) {
  const { curve, geometry } = value(offset(vertices, distance, miterLimit)).contexts.geo[0].outputs;
  expect(geometry).toEqual({ primitive: 'curve', vertices: (curve as { vertices: unknown }).vertices });
  return (curve as { vertices: unknown }).vertices;
}

test('offsets both sides of a straight line without changing elevation or winding', () => {
  const line = [[0, 2, 0], [3, 4, 0], [6, 5, 0]];
  expect(points(line, 2)).toEqual([[0, 2, -2], [3, 4, -2], [6, 5, -2]]);
  expect(points(line, -2)).toEqual([[0, 2, 2], [3, 4, 2], [6, 5, 2]]);
});

test('miters a right angle and bevels it when the limit is exceeded', () => {
  const corner = [[0, 0, 0], [4, 3, 0], [4, 0, 4]];
  expect(points(corner)).toEqual([[0, 0, -1], [5, 3, expect.closeTo(-1)], [5, 0, 4]]);
  expect(points(corner, 1, 1.2)).toEqual([[0, 0, -1], [4, 3, -1], [5, 3, 0], [5, 0, 4]]);
});

test('offsets the seam of a closed square for an inset and an outset', () => {
  const square = [[0, 0, 0], [4, 0, 0], [4, 0, 4], [0, 0, 4], [0, 10, 0]];
  const inner = expect.closeTo(1), outer = expect.closeTo(-1);
  expect(points(square, -1)).toEqual([[inner, 0, inner], [3, 0, inner], [3, 0, 3], [inner, 0, 3], [inner, 0, inner]]);
  expect(points(square)).toEqual([[outer, 0, outer], [5, 0, outer], [5, 0, 5], [outer, 0, 5], [outer, 0, outer]]);
});

test('drops consecutive XZ duplicates and bevels a reversal without losing path order', () => {
  const path = [[0, 2, 0], [0, 8, 0], [4, 4, 0], [4, 9, 0], [2, 5, 0]];
  expect(points(path)).toEqual([[0, 2, -1], [4, 4, -1], [4, 4, 1], [2, 5, 1]]);
  expect(points(path, 0)).toEqual([[0, 2, 0], [4, 4, 0], [2, 5, 0]]);
  expect(offset([[0, 1, 0], [0, 2, 0]])).toMatchObject({ diagnostics: [{ code: 'invalid-geometry' }] });
  expect(offset([[0, 0, 0], [1, 0, 0], [0, 0, 0]])).toMatchObject({ diagnostics: [{ code: 'invalid-geometry' }] });
  expect(offset([[0, 0, 0], [4, 0, 0]], 1, 0.5)).toMatchObject({ diagnostics: [{ code: 'invalid-geometry' }] });
});

test('passes the offset feature with metadata to drape and freezes both outputs', () => {
  const scene = value(compileScene({ path: 'offset.vim3d', text: [
    'node /geo/ground geo:heightfield',
    'set grid {"columns":2,"rows":2,"origin":[0,0],"spacing":[4,4],"heights":[7,7,7,7]}',
    'node /geo/edge geo:offset',
    'set curve {"kind":"curve","id":"edge","vertices":[[0,0,2],[4,0,2]]}',
    'set distance -1',
    'add channel',
    'name width',
    'expr /ch/width "1"',
    'connect /ch/width/value /geo/edge/distance',
    'node /geo/draped geo:drape',
    'connect /geo/ground/heightfield /geo/draped/heightfield',
    'connect /geo/edge/curve /geo/draped/feature',
  ].join('\n') }));
  const frame = value(evaluateFrame(scene, 0));
  const edge = frame.contexts.geo.find(node => node.path === '/geo/edge')!.outputs;
  expect(edge.curve).toEqual({ kind: 'curve', id: 'edge', vertices: [[0, 0, 1], [4, 0, 1]] });
  expect(Object.isFrozen(edge.geometry)).toBe(true);
  expect(Object.isFrozen((edge.curve as { vertices: number[][] }).vertices[0])).toBe(true);
  expect(frame.contexts.geo.find(node => node.path === '/geo/draped')!.outputs.feature)
    .toEqual({ kind: 'curve', id: 'edge', vertices: [[0, 7, 1], [1, 7, 1], [4, 7, 1]] });
});

test('the example wires both offsets through storage to visible curve descriptors', () => {
  const path = resolve(__dirname, '../../../../docs/examples/curve-offset.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0));
  for (const [name, first, count] of [['center', 1, 4], ['left', 0, 4], ['right', 2, 6]] as const) {
    const geometry = frame.objects.find(object => object.path === '/obj/' + name)?.proceduralGeometry;
    expect(geometry).toMatchObject({ primitive: 'curve' });
    const { vertices } = geometry as { vertices: number[][] };
    expect(vertices).toHaveLength(count);
    expect(vertices[0]).toEqual([0, 0, first]);
  }
});
