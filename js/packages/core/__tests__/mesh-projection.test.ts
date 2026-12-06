import { compileScene, evaluateFrame, type Result, ribbonMesh, type RibbonSection } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const projection = (target: string, surface: string[], drawing: object, ...settings: string[]) =>
  value(compileScene({ path: 'projection', text: [
    ...surface, 'node /geo/map geo:projection-map', 'set drawing ' + JSON.stringify(drawing), ...settings,
    'connect /geo/' + target + '/geometry /geo/map/target',
  ].join('\n') }));

const feature = (scene: ReturnType<typeof projection>, frame = 0) =>
  value(evaluateFrame(scene, frame)).contexts.geo.find(node => node.path === '/geo/map')!.outputs.feature;

test('finds the nearest forward hit, regardless of winding, on a merged and transformed target', () => {
  const surface = [
    'node /geo/box geo:box', 'set height 4',
    'node /geo/top geo:transform', 'connect /geo/box/geometry /geo/top/geometry',
    'expr /geo/top/ty "$F + 4"',
    'node /geo/target geo:merge', 'connect /geo/top/geometry /geo/target/a', 'connect /geo/box/geometry /geo/target/b',
  ];
  const drawing = { kind: 'point', position: [0, 0] };
  const scene = projection('target', surface, drawing, 'set offset 0.25');
  expect(feature(scene)).toEqual({ kind: 'point', position: [0, 6.25, 0] });
  expect(feature(scene, 2)).toEqual({ kind: 'point', position: [0, 8.25, 0] });
  const belowTop = projection('target', surface, drawing, 'set plane {"origin":[0,2.5,0],"u":[1,0,0],"v":[0,0,1]}');
  expect(feature(belowTop)).toEqual({ kind: 'point', position: [0, 2, 0] });
});

test('casts along a rotated plane normal against double-sided indexed triangles', () => {
  const scene = projection('wall', [
    'node /geo/wall geo:mesh', 'set positions [4,0,0,4,2,0,4,2,2,4,0,2]', 'set indices [0,1,2,0,2,3]',
  ], { kind: 'point', id: 'wall', position: [1, 1] },
  'set plane {"origin":[0,0,0],"u":[0,1,0],"v":[0,0,1]}', 'set offset 0.25');
  expect(feature(scene)).toEqual({ kind: 'point', id: 'wall', position: [3.75, 1, 1] });
  const frame = value(evaluateFrame(scene, 0));
  const next = value(evaluateFrame(scene, 1));
  expect(next.contexts.geo.find(node => node.path === '/geo/wall')!.outputs.geometry)
    .toBe(frame.contexts.geo.find(node => node.path === '/geo/wall')!.outputs.geometry);
});

test.each([{ v: [0, 5, 15] }, { v: [0, -5, -15] }, { v: [0, 0, 0] }])('rejects a degenerate 3D plane axis $v', ({ v }) => {
  const scene = projection('box', ['node /geo/box geo:box', 'set width 50'],
    { kind: 'point', position: [0, 0] },
    'set plane ' + JSON.stringify({ origin: [-30, 0, 0], u: [0, 1, 3], v }));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code: 'invalid-geometry',
    message: expect.stringContaining('plane needs independent u and v axes') }] });
});

test.each([
  ['sphere', ['set radius 2'], [0, 2, 0]],
  ['gable', ['set height 3'], [0, 3, 0]],
  ['extrude', ['set footprint [[-1,-1],[1,-1],[1,1],[-1,1]]', 'set base 3', 'set height 2'], [0, 5, 0]],
])('projects onto a %s primitive', (kind, settings, position) => {
  const scene = projection('solid', ['node /geo/solid geo:' + kind, ...settings], { kind: 'point', position: [0, 0] });
  expect(feature(scene)).toEqual({ kind: 'point', position });
});

test('inserts a mesh crease into a path and rejects gaps even with no spacing set', () => {
  const drawing = { kind: 'curve', vertices: [[0, 0], [2, 0]] };
  const roof = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [0,0,-1,0,0,1,1,1,-1,1,1,1,2,0,-1,2,0,1]',
    'set indices [0,1,2,1,2,3,2,3,4,3,4,5]'], drawing);
  expect(feature(roof)).toMatchObject({ vertices: expect.arrayContaining([[0, 0, 0], [1, 1, 0], [2, 0, 0]]) });
  const gap = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [0,0,-1,0,0,1,0.5,0,0,2,0,-1,2,0,1,1.5,0,0]'], drawing);
  expect(evaluateFrame(gap, 0)).toMatchObject({ diagnostics: [{ code: 'missing-height' }] });
});

test('inserts the nearest-face switch inside overlapping projected triangles', () => {
  const scene = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [0,0,0,4,4,0,0,0,4,0,4,0,4,0,0,0,4,4]'],
  { kind: 'curve', vertices: [[0, 0], [4, 0]] });
  expect(feature(scene)).toMatchObject({ vertices: [[0, 4, 0], [2, 2, 0], [4, 4, 0]] });
});

test('inserts vertical steps where projection enters and leaves a raised platform', () => {
  const scene = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [0,0,-1,2,0,-1,2,0,1,0,0,1,0.75,2,-1,1.25,2,-1,1.25,2,1,0.75,2,1]',
    'set indices [0,1,2,0,2,3,4,5,6,4,6,7]'],
  { kind: 'curve', vertices: [[0, 0], [2, 0]] });
  const output = feature(scene) as { vertices: number[][] };
  const steps = output.vertices.slice(1).map((vertex, i) => [output.vertices[i], vertex])
    .filter(([a, b]) => a[0] === b[0] && a[2] === b[2]);
  expect(steps).toEqual([[[0.75, 0, 0], [0.75, 2, 0]], [[1.25, 2, 0], [1.25, 0, 0]]]);
});

test('hits a triangle vertex at the bounds of an oblique projection', () => {
  const scene = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [-24,-36,60,-18,-35,63,-18,-30,66]'],
  { kind: 'point', position: [1, 0] },
  'set plane {"origin":[0,0,0],"u":[6,1,3],"v":[6,6,6]}');
  expect(feature(scene)).toMatchObject({ position: [expect.closeTo(-18), expect.closeTo(-35), expect.closeTo(63)] });
});

test('changes depth at the facet endpoints when a path follows an oblique projected edge', () => {
  const scene = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [-12,-18,30,6,-5,45,0,-16,36,-144,-106,-30,36,-76,60,36,74,150]'],
  { kind: 'curve', vertices: [[0.875, 2.25], [2.875, -1.75]] },
  'set plane {"origin":[0,0,0],"u":[6,1,3],"v":[6,6,6]}');
  const { vertices } = feature(scene) as { vertices: number[][] };
  const depth = ([x, y, z]: number[]) => Math.round((-12 * x - 18 * y + 30 * z) / 1368);
  const jumps = vertices.slice(1).flatMap((vertex, i) =>
    depth(vertices[i]) !== depth(vertex) ? [[vertices[i], vertex]] : []);
  expect(jumps).toEqual([
    [[-6, -23, 75].map(value => expect.closeTo(value)), [6, -5, 45].map(value => expect.closeTo(value))],
    [[0, -16, 36].map(value => expect.closeTo(value)), [-12, -34, 66].map(value => expect.closeTo(value))],
  ]);
});

test('ignores a triangle parallel to an oblique projection ray despite roundoff', () => {
  const scene = projection('mesh', ['node /geo/mesh geo:mesh',
    'set positions [78,-194,36,85,-191,37,117,-291,54]'],
  { kind: 'point', position: [1, 0] },
  'set plane {"origin":[0,0,0],"u":[7,3,1],"v":[1,3,14]}');
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code: 'missing-height' }] });
});

test('keeps an isolated nearer hit whether or not its tip is a drawing vertex', () => {
  const surface = ['node /geo/mesh geo:mesh',
    'set positions [0,0,-1,2,0,-1,2,0,1,0,0,1,1,2,0,1.5,2,1,0.5,2,1]',
    'set indices [0,1,2,0,2,3,4,5,6]'];
  const expected = { kind: 'curve', vertices: [[0, 0, 0], [1, 0, 0], [1, 2, 0], [1, 0, 0], [2, 0, 0]] };
  for (const vertices of [[[0, 0], [2, 0]], [[0, 0], [1, 0], [2, 0]]]) {
    expect(feature(projection('mesh', surface, { kind: 'curve', vertices }))).toEqual(expected);
  }
});

const opposingSteps = ['node /geo/mesh geo:mesh',
  'set positions [0,0,-1,2,0,-1,2,0,2,0,0,2,0,2,-0.25,1,2,-0.25,1,2,0.25,0,2,0.25,1,2,0.75,2,2,0.75,2,2,1.25,1,2,1.25]',
  'set indices [0,1,2,0,2,3,4,5,6,4,6,7,8,9,10,8,10,11]'];

test('retains both nearest hits at an authored section with opposing edge jumps', () => {
  const drawing = { kind: 'ribbon', sections: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[2, 0], [2, 1]]] };
  expect(feature(projection('mesh', opposingSteps, drawing))).toMatchObject({ sections: expect.arrayContaining([
    [[1, 2, 0], [1, 0, 1]], [[1, 2, 0], [1, 2, 1]], [[1, 0, 0], [1, 2, 1]],
  ]) });
});

test('splits a ribbon step at the intersection of its opposing edge jumps', () => {
  const scene = projection('mesh', opposingSteps,
  { kind: 'ribbon', sections: [[[0, 0], [0, 1]], [[2, 0], [2, 1]]] });
  const { positions, indices } = value(evaluateFrame(scene, 0)).contexts.geo
    .find(node => node.path === '/geo/map')!.outputs.geometry as { positions: number[]; indices: number[] };
  const seamFaces = [];
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3).map(index => positions.slice(index * 3, index * 3 + 3));
    if (triangle.every(vertex => vertex[0] === 1)) seamFaces.push(triangle);
  }
  expect(seamFaces).toEqual([
    expect.arrayContaining([[1, 2, 0], [1, 0, 0], [1, 1, 0.5]]),
    expect.arrayContaining([[1, 0, 1], [1, 2, 1], [1, 1, 0.5]]),
  ]);
});

test('shares the crossing and all four seam edges with the strips after noise displacement', () => {
  const drawing = { kind: 'ribbon', sections: [[[0, 0], [0, 1]], [[2, 0], [2, 1]]] };
  const scene = projection('mesh', opposingSteps, drawing,
    'node /geo/noise geo:noise', 'set amplitude 2', 'set frequency 0.7',
    'connect /geo/map/geometry /geo/noise/geometry');
  const { positions, indices } = value(evaluateFrame(scene, 0)).contexts.geo
    .find(node => node.path === '/geo/noise')!.outputs.geometry as { positions: number[]; indices: number[] };
  const vertices = Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(i * 3, i * 3 + 3));
  const crossing = vertices.findIndex(([x, , z]) => x === 1 && z === 0.5);
  expect(crossing).toBeGreaterThanOrEqual(0);
  const [left] = vertices.filter(([x, , z]) => x === 1 && z === 0).sort((a, b) => b[1] - a[1]);
  const [right] = vertices.filter(([x, , z]) => x === 1 && z === 1).sort((a, b) => a[1] - b[1]);
  expect(vertices[crossing][1]).not.toBeCloseTo((left[1] + right[1]) / 2, 4);
  const seamEdges = new Map<number, number[]>();
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i, i + 3);
    if (!face.includes(crossing)) continue;
    const side = face.reduce((sum, index) => sum + Math.sign(vertices[index][0] - 1), 0);
    for (const index of face) {
      if (index === crossing || vertices[index][0] !== 1) continue;
      if (!seamEdges.has(index)) seamEdges.set(index, []);
      seamEdges.get(index)!.push(side);
    }
  }
  expect([...seamEdges.values()].map(sides => sides.sort()).sort()).toEqual([[-1, 0], [-1, 0], [0, 1], [0, 1]]);
});

test.each([-1, 0, 1].flatMap(left => [-1, 0, 1].map(right => [left, right])))
('winds both faces of every shared edge oppositely for ribbon jumps (%i, %i)', (left, right) => {
  for (const direction of [1, -1]) {
    const section = (x: number, a: number, b: number): RibbonSection => [[direction * x, a, 0], [direction * x, b, 1]];
    const before = section(1, 0, 0), after = section(1, left, right);
    const sections = left || right ? [section(0, 0, 0), before, after, section(2, left, right)]
      : [section(0, 0, 0), before, section(2, 0, 0)];
    for (const path of [sections, sections.slice(1), sections.slice(0, -1)]) {
      const { indices } = ribbonMesh(path);
      const edges = new Map<string, number[]>();
      for (let i = 0; i < indices.length; i += 3) {
        for (let j = 0; j < 3; j++) {
          const a = indices[i + j], b = indices[i + (j + 1) % 3];
          const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
          const directions = edges.get(key) ?? [];
          directions.push(Math.sign(b - a));
          edges.set(key, directions);
        }
      }
      const shared = [...edges.values()].filter(directions => directions.length > 1);
      expect(shared.length).toBeGreaterThan(0);
      for (const directions of shared) expect(directions.sort()).toEqual([-1, 1]);
    }
  }
});
