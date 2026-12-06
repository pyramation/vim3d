import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const filter = 'node /geo/filter geo:point-filter';
const points = (input: unknown) => 'set points ' + JSON.stringify(input);
const obstacle = (input: unknown) => 'set obstacle ' + JSON.stringify(input);
const compile = (...lines: string[]) => value(compileScene({ path: 'point-filter.vim3d', text: lines.join('\n') }));
const read = (frame: ReturnType<typeof evaluateFrame>) =>
  value(frame).contexts.geo.find(node => node.path === '/geo/filter').outputs.points;

test('measures clearance to curve segments and end caps in XZ, preserving samples', () => {
  const sample = { position: [3, 4, 2], tangent: [1, 0, 0], scale: 3, attributes: { floors: 4 } };
  const scene = compile(
    filter, obstacle({ primitive: 'curve', vertices: [[0, 100, 0], [5, 100, 0], [5, 200, 0]] }),
    points({ samples: [[3, -100, 0.5], [5.5, 0, 0], sample, [3, 0, 1], [6, 0, 0]] }),
    'set clearance 1',
  );
  const survivors = read(evaluateFrame(scene, 0));
  expect(survivors).toEqual([sample, [3, 0, 1], [6, 0, 0]]);
  expect(Object.isFrozen(survivors)).toBe(true);
  expect(read(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(survivors);
});

test.each([0, 1])('projects a ribbon strip and applies %p metres of clearance around it', clearance => {
  const scene = compile(
    filter, obstacle({ kind: 'ribbon', sections: [[[0, 4, 0], [0, 0, 4]], [[8, 3, 0], [8, 2, 4]]] }),
    points([[2, 25, 2], [7, -25, 3], [5, 0, 4], [4, 0, 4.5], [9, 0, 4]]),
    'set clearance ' + clearance,
  );
  expect(read(evaluateFrame(scene, 0))).toEqual(clearance ? [[9, 0, 4]] : [[4, 0, 4.5], [9, 0, 4]]);
});

test('overlap is greedy across neighboring cells and only considers retained points', () => {
  const scene = compile(
    filter, obstacle({ kind: 'curve', vertices: [[-5, 0, -2], [-5, 0, 2]] }),
    points({ points: [[-5, 0, 0], [-4.25, 0, 0], [-2.5, 0, 0], [-0.75, 30, 0], [1.25, -30, 0], [1.25, 30, 0]] }),
    'set clearance 0.5', 'set overlapRadius 1',
  );
  expect(read(evaluateFrame(scene, 0))).toEqual([[-4.25, 0, 0], [-0.75, 30, 0], [1.25, -30, 0]]);
});

test('wires an offset curve into the filter and survivors into copy', () => {
  const scene = compile(
    'node /geo/road geo:offset', 'set curve {"kind":"curve","vertices":[[0,0,0],[4,0,0]]}', 'set distance 0',
    filter, points([[2, 0, 0], [2, 0, 2]]), 'set clearance 1',
    obstacle({ kind: 'curve', vertices: [[0, 0, 2], [4, 0, 2]] }),
    'connect /geo/road/curve /geo/filter/obstacle',
    'node /geo/box geo:box', 'node /geo/copy geo:copy', 'set seed 0',
    'connect /geo/box/geometry /geo/copy/geometry', 'connect /geo/filter/points /geo/copy/points',
  );
  const frame = evaluateFrame(scene, 0);
  expect(read(frame)).toEqual([[2, 0, 2]]);
  expect(value(frame).contexts.geo.find(node => node.path === '/geo/copy').outputs.geometry)
    .toMatchObject({ kind: 'merge', geometries: [expect.any(Object)] });
});

test('empty input and a fully rejected list each produce an empty point array', () => {
  expect(read(evaluateFrame(compile(filter, points([])), 0))).toEqual([]);
  expect(read(evaluateFrame(compile(filter, points([[1, 0, 0]]), 'set clearance 1',
    obstacle({ kind: 'curve', vertices: [[0, 0, 0], [2, 0, 0]] })), 0))).toEqual([]);
});

test.each([
  [[], 'expected a points array'],
  [[points([[0, 0, 0], { position: [1, 2] }])], 'point 1 needs a finite XYZ position'],
  [[points([]), 'set clearance -1'], 'clearance must be nonnegative'],
  [[points([]), 'set overlapRadius -1'], 'overlapRadius must be nonnegative'],
  [[points([]), obstacle({ kind: 'ribbon', sections: [[[0, 0, 0], [0, 0, 1]]] })], 'ribbon needs at least two pairs'],
])('rejects invalid props %p', (props, message) => {
  expect(evaluateFrame(compile(filter, ...props), 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-geometry', message: expect.stringContaining('/geo/filter: ' + message) }],
  });
});
