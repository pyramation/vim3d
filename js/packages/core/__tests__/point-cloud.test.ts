import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => value(compileScene({ path: 'points.vim3d', text: lines.join('\n') }));

test('instances a point light in object space with point overrides and round-trips the wire', () => {
  const scene = compile('add null', 'name rig', 'position 1 2 3',
    'add light', 'name lamp', 'position 4 0 0', 'scale 2 2 2', 'parent lamp rig',
    'light point', 'light intensity 6', 'light range 8', 'light shadow on', 'light softness 0.2',
    'node /geo/cloud geo:attribute-set',
    'set points [[0,0,0],{"position":[1,2,3],"color":[1,0,0],"attributes":{"color":[0,1,0],"intensity":0}}]',
    'set attributes []', 'connect /geo/cloud/points /obj/lamp/points');
  const snapshot = value(evaluateFrame(scene, 0));
  const lights = snapshot.lights[0].lightInstances;
  expect(lights).toEqual([
    expect.objectContaining({ position: [5, 2, 3], enabled: true, intensity: 6, range: 8,
      shadow: { enabled: true, softness: 0.2 } }),
    expect.objectContaining({ position: [7, 6, 9], color: [1, 0, 0], intensity: 0 }),
  ]);
  expect(Object.isFrozen(lights[1])).toBe(true);
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(snapshot);
});

test('inherits the template color governed by an explicit range', () => {
  const scene = compile('add light', 'name lamp', 'light point',
    'expr /obj/lamp/diffr "2"', 'range /obj/lamp/diffr 0 3',
    'node /geo/cloud geo:attribute-set', 'set points [[0,0,0],{"position":[1,0,0],"color":[0.5,1,0]}]',
    'set attributes []', 'connect /geo/cloud/points /obj/lamp/points');
  const [lamp] = value(evaluateFrame(scene, 0)).lights;
  expect(lamp.light.color[0]).toBe(2);
  expect(lamp.lightInstances.map(instance => instance.color)).toEqual([lamp.light.color, [0.5, 1, 0]]);
});

test.each([
  ['spot', '[]', 'only point lights'],
  ['point', '[{"position":[0,0,0],"attributes":{"intensity":-1}}]', 'intensity must be finite and nonnegative'],
  ['point', '[{"position":[0,0,0],"color":[2,0,0]}]', 'color must be linear RGB'],
])('rejects invalid point instances for a %s template', (kind, points, message) => {
  const scene = compile('add light', 'name lamp', 'light ' + kind,
    'node /geo/cloud geo:attribute-set', 'set points ' + points, 'set attributes []',
    'connect /geo/cloud/points /obj/lamp/points');
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [expect.objectContaining({ code: 'invalid-light-points', message: expect.stringContaining(message) })],
  });
});

test('blends source colors by 3D distance and retains mesh topology', () => {
  const scene = compile('node /geo/mesh geo:mesh', 'set positions [0,0,0,0,1,0,0,0,3]',
    'set indices [0,1,2]', 'node /geo/tint geo:point-tint', 'set radius 2', 'set baseColor [0,0,1]',
    'set points [{"position":[0,0,0],"color":[1,0,0]},{"position":[0,-1,0],"attributes":{"color":[0,1,0]}}]',
    'connect /geo/mesh/geometry /geo/tint/geometry');
  const tint = value(evaluateFrame(scene, 0)).contexts.geo.find(node => node.path === '/geo/tint');
  expect(tint.outputs.geometry).toEqual({
    primitive: 'mesh', indices: [0, 1, 2], positions: [0, 0, 0, 0, 1, 0, 0, 0, 3],
    colors: [2 / 3, 1 / 3, 0, 0.5, 0, 0.5, 0, 0, 1],
  });
});
