import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph, type Result, type Vec3 } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('projects the example trim around both angled bay facets and preserves it through storage', () => {
  const path = resolve(__dirname, '../../../../docs/examples/facade-projection.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(scene, 0));
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
  const trim = frame.contexts.geo.find(node => node.path === '/geo/trim')!;
  const feature = trim.outputs.feature as { kind: string; id: string; vertices: Vec3[] };
  expect(feature).toMatchObject({ kind: 'curve', id: 'trim' });
  expect(feature.vertices[0]).toEqual([2.6, 1.2, expect.closeTo(1.04)]);
  expect(feature.vertices.at(-1)).toEqual(feature.vertices[0]);
  expect(feature.vertices).toEqual(expect.arrayContaining([
    [expect.closeTo(1.25), 1.2, expect.closeTo(1.04)],
    [expect.closeTo(0.65), 1.2, expect.closeTo(1.84)],
    [expect.closeTo(-0.65), 1.2, expect.closeTo(1.84)],
    [expect.closeTo(-1.25), 1.2, expect.closeTo(1.04)],
  ]));
  expect(frame.objects.find(object => object.path === '/obj/trim')?.proceduralGeometry)
    .toEqual({ primitive: 'curve', vertices: feature.vertices });
  expect(Object.isFrozen(feature.vertices[0])).toBe(true);
});

const plane = { origin: [0, 0, 4], u: [-1, 0, 0], v: [0, 1, 0] };
const curve = { kind: 'curve', vertices: [[0, 0], [0.25, 0]] };

test.each([
  ['a 2D plane', { origin: [0, 0], u: [1, 0], v: [0, 1] }, curve, true, 'invalid-geometry'],
  ['a point drawing', plane, { kind: 'point', position: [0, 0] }, true, 'invalid-geometry'],
  ['a missing target', plane, curve, false, 'invalid-geometry'],
  ['a target behind the plane', { ...plane, u: [1, 0, 0] }, curve, true, 'missing-height'],
])('reports a diagnostic for %s', (_, frame, drawing, connect, code) => {
  const scene = value(compileScene({ path: 'facade', text: [
    'node /geo/wall geo:box', 'node /geo/trim geo:project',
    'set plane ' + JSON.stringify(frame), 'set drawing ' + JSON.stringify(drawing),
    ...(connect ? ['connect /geo/wall/geometry /geo/trim/target'] : []),
  ].join('\n') }));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code }] });
});
