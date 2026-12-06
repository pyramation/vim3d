import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => value(compileScene({ path: 'resample.vim3d', text: lines.join('\n') }));
const resample = 'node /geo/sample geo:resample';
const curve = (vertices: unknown) => 'set curve ' + JSON.stringify({ kind: 'curve', vertices });

test('samples by 3D arc length across unequal segments, including a bend and repeated vertices', () => {
  const scene = compile(resample, curve([[0, 0, 0], [2, 0, 0], [2, 0, 0], [2, 6, 0], [2, 6, 0]]), 'set count 4');
  const geometry = value(evaluateFrame(scene, 0)).contexts.geo[0].outputs.geometry;
  expect(geometry).toEqual({
    primitive: 'points',
    vertices: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [2, 4, 0], [2, 6, 0]],
    tangents: [[1, 0, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
    sides: [[0, 0, 1], [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]],
  });
  expect(value(evaluateFrame(scene, 1)).contexts.geo[0].outputs.geometry).toEqual(geometry);
});

test('uses the outgoing frame when the computed sample distance rounds below a bend', () => {
  const scene = compile(resample, curve([[0, 0, 0], [15, 0, 0], [15, 0, 7]]), 'set count 22');
  const { vertices, tangents, sides } = value(evaluateFrame(scene, 0)).contexts.geo[0].outputs.geometry as {
    vertices: number[][]; tangents: number[][]; sides: number[][];
  };
  expect(vertices[15]).toEqual([15, 0, 0]);
  expect(tangents[15]).toEqual([0, 0, 1]);
  expect(sides[15]).toEqual([-1, 0, 0]);
});

test('length divides the whole curve evenly and a wired draped descriptor overrides the prop', () => {
  const scene = compile(
    'node /geo/grid geo:heightfield',
    'set grid {"columns":2,"rows":2,"origin":[0,0],"spacing":[3,4],"heights":[0,0,0,0]}',
    'node /geo/drape geo:drape',
    'set feature {"kind":"curve","vertices":[[0,0,0],[3,0,4]]}',
    'connect /geo/grid/heightfield /geo/drape/heightfield',
    resample, curve([[0, 0, 0], [2, 0, 0]]), 'set length 2',
    'connect /geo/drape/geometry /geo/sample/curve',
    'add geo', 'name markers', 'connect /geo/sample/geometry /obj/markers/geometry',
  );
  const frame = value(evaluateFrame(scene, 0));
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
  const { proceduralGeometry } = frame.objects.find(object => object.path === '/obj/markers');
  expect(proceduralGeometry).toEqual({
    primitive: 'points',
    vertices: [[0, 0, 0], [1, 0, 4 / 3], [expect.closeTo(2, 14), 0, 8 / 3], [3, 0, 4]],
    tangents: Array(4).fill([0.6, 0, 0.8]),
    sides: Array(4).fill([-0.8, 0, 0.6]),
  });
  expect(Object.isFrozen(proceduralGeometry)).toBe(true);
  expect(Object.isFrozen((proceduralGeometry as { tangents: number[][] }).tangents[0])).toBe(true);
});

test.each([
  [0.3, 4],
  [0.1 + 0.2, 4],
  [0.300000000001, 5],
])('resamples length %p at 0.1 metres into %i points', (total, samples) => {
  const scene = compile(resample, curve([[0, 0, 0], [total, 0, 0]]), 'set length 0.1');
  const { vertices } = value(evaluateFrame(scene, 0)).contexts.geo[0].outputs.geometry as { vertices: number[][] };
  expect(vertices).toHaveLength(samples);
  expect(vertices.at(-1)).toEqual([total, 0, 0]);
});

test.each([
  ['missing curve', ['set count 2'], 'expected a curve'],
  ['non-XYZ vertices', [curve([[0, 0], [2, 0]]), 'set count 2'], 'curve needs finite XYZ vertices'],
  ['zero-length curve', [curve([[0, 0, 0], [0, 0, 0]]), 'set length 1'], 'curve must have nonzero length'],
  ['missing mode', [curve([[0, 0, 0], [2, 0, 0]])], 'set exactly one of length or count'],
  ['both modes', [curve([[0, 0, 0], [2, 0, 0]]), 'set length 1', 'set count 2'], 'set exactly one of length or count'],
  ['negative length', [curve([[0, 0, 0], [2, 0, 0]]), 'set length -1'], 'length must be positive'],
  ['fractional count', [curve([[0, 0, 0], [2, 0, 0]]), 'set count 1.5'], 'count must be a positive safe integer'],
  ['too many samples', [curve([[0, 0, 0], [2, 0, 0]]), 'set length 1e-20'], 'too many resample points'],
  ['length above the sample limit', [curve([[0, 0, 0], [1000, 0, 0]]), 'set length 0.01'], 'too many resample points (maximum 100000)'],
  ['count above the sample limit', [curve([[0, 0, 0], [2, 0, 0]]), 'set count 100000'], 'too many resample points (maximum 100000)'],
] as const)('rejects %s', (_, props, message) => {
  expect(evaluateFrame(compile(resample, ...props), 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-geometry', message: expect.stringContaining('/geo/sample: ' + message) }],
  });
});
