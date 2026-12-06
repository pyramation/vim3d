import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => value(compileScene({ path: 'place.vim3d', text: lines.join('\n') }));
const box = 'node /geo/box geo:box';
const place = 'node /geo/place geo:place';
const wire = 'connect /geo/box/geometry /geo/place/geometry';
const set = (key: string, data: unknown) => 'set ' + key + ' ' + JSON.stringify(data);
const outputs = (scene: ReturnType<typeof compile>, path: string) =>
  value(evaluateFrame(scene, 0)).contexts.geo.find(entry => entry.path === path).outputs;

test('wraps the wired geometry in the transform of one point', () => {
  const scene = compile(box, place, set('point', [1, 2, 3]), wire);
  const { geometry } = outputs(scene, '/geo/place');
  expect(geometry).toEqual({
    kind: 'transform', geometry: outputs(scene, '/geo/box').geometry, translate: [1, 2, 3], scale: [1, 1, 1],
  });
  expect(Object.isFrozen(geometry)).toBe(true);
});

test.each(['full', 'horizontal', 'none'])('places a sample with scale and the %s orientation mode like geo:copy', orient => {
  const sample = { position: [1, 2, 3], tangent: [0, 1, 1], side: [-1, 0, 0], scale: 2 };
  const scene = compile(
    box, place, set('orient', orient), set('point', sample), wire,
    'node /geo/copy geo:copy', 'set seed 0', set('orient', orient), set('points', [sample]),
    'connect /geo/box/geometry /geo/copy/geometry',
  );
  const placed = outputs(scene, '/geo/place').geometry as { rotate?: number[] };
  expect(placed).toMatchObject({ translate: [1, 2, 3], scale: [2, 2, 2] });
  if (orient === 'full') expect(placed.rotate).toEqual([-45, -90, 0]);
  if (orient === 'horizontal') expect(placed.rotate).toEqual([0, -90, 0]);
  if (orient === 'none') expect(placed.rotate).toBeUndefined();
  expect(outputs(scene, '/geo/copy').geometry).toEqual({ kind: 'merge', geometries: [placed] });
});

test('a wired point overrides the prop, so a copy graph can place by its position stamp', () => {
  const props = (pairs: Record<string, unknown>) => Object.entries(pairs).map(([name, value]) => ({ name, value }));
  const graph = {
    nodes: [
      { name: 'position', type: 'core:graphInput', props: props({ portName: 'position', dataType: 'object' }) },
      { name: 'geometry', type: 'core:graphOutput', props: props({ portName: 'geometry', dataType: 'object' }) },
      { name: 'box', type: 'geo:box' },
      { name: 'place', type: 'geo:place', props: props({ point: [9, 9, 9] }) },
    ],
    edges: [
      { src: { node: 'box', port: 'geometry' }, dst: { node: 'place', port: 'geometry' } },
      { src: { node: 'position', port: 'value' }, dst: { node: 'place', port: 'point' } },
      { src: { node: 'place', port: 'geometry' }, dst: { node: 'geometry', port: 'value' } },
    ],
  };
  const scene = compile('node /geo/copy geo:copy', 'set seed 1', set('points', [[1, 0, 0], [2, 0, 0]]), set('graph', graph));
  const { geometries } = outputs(scene, '/geo/copy').geometry as {
    geometries: { translate: number[]; geometry: { translate: number[] } }[];
  };
  expect(geometries.map(item => [item.translate, item.geometry.translate])).toEqual([
    [[1, 0, 0], [1, 0, 0]], [[2, 0, 0], [2, 0, 0]],
  ]);
});

test('round-trips through storage', () => {
  const scene = compile(box, place, set('point', { position: [4, 0, 0], tangent: [0, 0, 1] }), wire);
  const restored = value(fromStorageGraph(toStorageGraph(scene)));
  expect(outputs(restored, '/geo/place')).toEqual(outputs(scene, '/geo/place'));
});

test.each([
  [[set('point', [0, 0, 0])], 'geometry must be a descriptor object'],
  [[wire], 'expected a point'],
  [[wire, set('point', [0, 0, 0]), 'set orient upright'], 'orient must be full, horizontal or none'],
  [[wire, set('point', [1, 2])], 'point must be a finite XYZ vector'],
  [[wire, set('point', { tangent: [1, 0, 0] })], 'position must be a finite XYZ vector'],
  [[wire, set('point', { position: [0, 0, 0], tangent: [1, 0, 0], side: [2, 0, 0] })], 'degenerate frame'],
  [[wire, 'set orient horizontal', set('point', { position: [0, 0, 0], tangent: [0, 1, 0] })], 'degenerate frame: no horizontal direction'],
])('reports invalid place inputs: %j', (lines, message) => {
  const scene = compile(box, place, ...lines);
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-place', message: expect.stringContaining('/geo/place: ' + message) }],
  });
});
