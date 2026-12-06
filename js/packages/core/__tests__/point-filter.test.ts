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

test('drops points on a vertical ribbon projected to a line at zero clearance', () => {
  const offLine = [4, 0, 2.125], pastEnd = [10, 0, 5];
  const scene = compile(
    filter, obstacle({ kind: 'ribbon', sections: [[[0, 0, 0], [0, 4, 0]], [[8, 0, 4], [8, 4, 4]]] }),
    points([[0, 25, 0], [4, -25, 2], [8, 0, 4], offLine, pastEnd]),
  );
  expect(read(evaluateFrame(scene, 0))).toEqual([offLine, pastEnd]);
});

test.each(['curve', 'ribbon'])('indexed %s clearance matches brute force', kind => {
  const clearance = 0.5;
  const origins = Array.from({ length: 80 }, (_, i) => i - 40);
  const height = (x: number) => x % 3;
  const samples = origins.flatMap(x => origins.slice(29, 52).map(z => [x + 0.25, 20, z + 0.125]));
  const vertices = origins.map(x => [x, x % 5, height(x)]);
  const sections = vertices.map(([x, y, z]) => [[x, y, z], [x, -y, z + 2]]);
  const scene = compile(filter, points(samples), 'set clearance ' + clearance,
    obstacle(kind === 'curve' ? { kind, vertices } : { kind, sections }));

  function near([x, , z]: number[], [ax, , az]: number[], [bx, , bz]: number[]): boolean {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx ** 2 + dz ** 2)));
    return (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < clearance ** 2;
  }
  const expected = samples.filter(point => !vertices.slice(1).some((b, i) => {
    const a = vertices[i];
    if (near(point, a, b)) return true;
    if (kind === 'curve') return false;
    const [, c] = sections[i], [, d] = sections[i + 1];
    const [x, , z] = point;
    const bottom = a[2] + (x - a[0]) * (b[2] - a[2]);
    return (x >= a[0] && x <= b[0] && z >= bottom && z <= bottom + 2) ||
      near(point, c, d) || near(point, a, c) || near(point, b, d);
  }));
  expect(expected.length).toBeLessThan(samples.length);
  expect(read(evaluateFrame(scene, 0))).toEqual(expected);
});

test('overlap is greedy across neighboring cells and only considers retained points', () => {
  const scene = compile(
    filter, obstacle({ kind: 'curve', vertices: [[-5, 0, -2], [-5, 0, 2]] }),
    points({ points: [[-5, 0, 0], [-4.25, 0, 0], [-2.5, 0, 0], [-0.75, 30, 0], [1.25, -30, 0], [1.25, 30, 0]] }),
    'set clearance 0.5', 'set overlapRadius 1',
  );
  expect(read(evaluateFrame(scene, 0))).toEqual([[-4.25, 0, 0], [-0.75, 30, 0], [1.25, -30, 0]]);
});

test('keeps diagonally touching disks even when hypot rounds down', () => {
  const first = [0, 0, 0], touching = [20, 0, 99];
  const scene = compile(filter, points([first, touching, [20, 0, 98]]), 'set overlapRadius 50.5');
  expect(read(evaluateFrame(scene, 0))).toEqual([first, touching]);
});

test.each([
  [1e-200, 0, 1e-200, 2e-200],
  [1e308, -1e308, 0, 1e308],
])('compares disks when squaring the diameter for radius %p would underflow or overflow', (radius, a, b, c) => {
  const first = [a, 0, 0], touching = [c, 0, 0];
  const scene = compile(filter, points([first, [b, 0, 0], touching]), 'set overlapRadius ' + radius);
  expect(read(evaluateFrame(scene, 0))).toEqual([first, touching]);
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
