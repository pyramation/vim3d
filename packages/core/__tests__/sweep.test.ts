import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const evaluate = (...lines: string[]) => evaluateFrame(value(compileScene({
  path: 'sweep.vim3d',
  text: ['node /geo/sweep geo:sweep', ...lines].join('\n'),
})), 0);
const square = 'set profile [[-1,-1],[1,-1],[1,1],[-1,1]]';

function mesh(...lines: string[]) {
  return value(evaluate(...lines)).contexts.geo.find(node => node.path === '/geo/sweep').outputs.geometry as {
    primitive: string; positions: number[]; indices: number[]; uvs: number[]; normals: number[];
  };
}

test('a straight sweep uses an upright frame and produces uncapped outward-facing indexed sides', () => {
  const geometry = mesh('set path [[0,0,0],[0,0,4],[0,0,4]]',
    'set profile [[-1,-1],[-1,1],[1,1],[1,-1],[-1,-1]]');
  expect(geometry.primitive).toBe('mesh');
  expect(geometry.positions).toEqual([
    -1, -1, 0, -1, 1, 0, 1, 1, 0, 1, -1, 0, -1, -1, 0,
    -1, -1, 4, -1, 1, 4, 1, 1, 4, 1, -1, 4, -1, -1, 4,
  ]);
  expect(geometry.indices).toHaveLength(24);
  expect(geometry.indices.slice(0, 3)).toEqual([0, 5, 1]);
  expect(geometry.normals[0]).toBeLessThan(0);
  expect(geometry.uvs.slice(8, 12)).toEqual([2, 0, 0, 1]);
  expect(geometry.normals.slice(0, 3)).toEqual(geometry.normals.slice(12, 15));
  expect(Object.isFrozen(geometry)).toBe(true);
  expect(Object.isFrozen(geometry.positions)).toBe(true);
});

test('an open profile follows a vertical-to-horizontal curve without wrapping the profile', () => {
  const geometry = mesh('set path [[0,0,0],[0,3,0],[0,3,3]]',
    'set profile [[-0.2,0],[0.2,0]]', 'set profileClosed false');
  expect(geometry.positions).toEqual([
    0.2, 0, 0, -0.2, 0, 0,
    0.2, 3, 0, -0.2, 3, 0,
    0.2, 3, 3, -0.2, 3, 3,
  ]);
  expect(geometry.indices).toHaveLength(12);
  expect(geometry.normals.every(Number.isFinite)).toBe(true);
});

test('a nonplanar loop closes both UV seams without splitting positions or normals', () => {
  const path = 'set path [[0,0,0],[4,0,0],[4,1,4],[1,3,5],[-2,0,1]';
  const geometry = mesh(path + ',[0,0,0]]', square);
  expect(geometry).toEqual(mesh(path + ']', square, 'set closed true'));
  expect(geometry.positions).toHaveLength(6 * 5 * 3);
  expect(geometry.indices).toHaveLength(5 * 4 * 6);
  expect(geometry.positions.slice(0, 15)).toEqual(geometry.positions.slice(-15));
  expect(geometry.normals.slice(0, 15)).toEqual(geometry.normals.slice(-15));
  expect(geometry.uvs[51]).toBeGreaterThan(geometry.uvs[41]);
});

test.each(['feature', 'geometry'])('consumes the %s curve output from geo:drape', port => {
  const geometry = mesh(square, 'set path []',
    'node /geo/ground geo:heightfield',
    'set grid {"columns":2,"rows":2,"origin":[0,0],"spacing":[4,4],"heights":[1,1,1,1]}',
    'node /geo/route geo:drape',
    'set feature {"kind":"curve","vertices":[[1,0,0],[1,0,4]]}',
    'connect /geo/ground/heightfield /geo/route/heightfield',
    `connect /geo/route/${port} /geo/sweep/path`);
  expect(geometry).toEqual(mesh(square, 'set path [[1,1,0],[1,1,1],[1,1,4]]'));
});

test('ignores rounding-sized backtracks introduced when draping a turn across a grid edge', () => {
  const geometry = mesh(square,
    'node /geo/ground geo:heightfield',
    'set grid {"columns":3,"rows":2,"origin":[0,2],"spacing":[1,1],"heights":[0,0,0,0,0,0]}',
    'node /geo/route geo:drape',
    'set feature {"kind":"curve","vertices":[[0.5,0,2],[1.0000000000000002,0,2],[0.5,0,2.5]]}',
    'connect /geo/ground/heightfield /geo/route/heightfield',
    'connect /geo/route/feature /geo/sweep/path');
  expect(geometry).toEqual(mesh(square, 'set path [[0.5,0,2],[1,0,2],[0.5,0,2.5]]'));
});

test.each([
  ['set path [[0,0,0],[0,0,0]]', square],
  ['set path [[0,0],[0,1]]', square],
  ['set path [[0,0,0],[0,1,0],[0,0,0]]', square],
  ['set path [[0,0,0],[0,1,0],[0,0,0]]', square, 'set closed false'],
  ['set path [[0,0,0],[0,1,0]]', 'set profile [[0,0],[0,1],[0,2]]'],
])('reports invalid geometry for malformed or degenerate inputs: %s, %s', (...lines) => {
  expect(evaluate(...lines)).toMatchObject({ diagnostics: [expect.objectContaining({ code: 'invalid-geometry' })] });
});
