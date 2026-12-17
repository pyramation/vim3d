import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { Mesh, MeshPhongMaterial, PointLight } from 'three';

import { Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('updates actual point lights and vertex colors on subsequent frames', () => {
  const scene = value(compileScene({ path: 'points.vim3d', text: [
    'add light', 'name emitters', 'light point',
    'node /geo/path geo:resample', 'set loop true', 'set count 1',
    'set curve {"primitive":"curve","vertices":[[0,0,0],[2,0,0]]}', 'expr /geo/path/phase "$F / 4"',
    'node /geo/cloud geo:attribute-set', 'set attributes [{"name":"color","value":[1,0,0]}]',
    'connect /geo/path/points /geo/cloud/points', 'connect /geo/cloud/points /obj/emitters/points',
    'add geo', 'name surface', 'node /geo/mesh geo:mesh', 'set positions [0,0,0,2,0,0,0,0,2]',
    'set indices [0,1,2]', 'node /geo/tint geo:point-tint', 'set baseColor [0,0,1]',
    'connect /geo/mesh/geometry /geo/tint/geometry', 'connect /geo/cloud/points /geo/tint/points',
    'connect /geo/tint/geometry /obj/surface/geometry',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const group = adapter.getObject('/obj/emitters');
  const lights = group.children as PointLight[];
  expect(lights).toHaveLength(1);
  const [light] = lights;
  expect(light).toBeInstanceOf(PointLight);
  expect(light.color.toArray()).toEqual([1, 0, 0]);
  expect(light.matrixWorld.elements.slice(12, 15)).toEqual([0, 0, 0]);
  const surface = () => adapter.getObject('/obj/surface').children[0] as Mesh;
  expect((surface().material as MeshPhongMaterial).vertexColors).toBe(true);
  expect(Array.from(surface().geometry.getAttribute('color').array)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 1]);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  adapter.scene.updateMatrixWorld(true);
  expect(lights[0]).toBe(light);
  expect(light.matrixWorld.elements.slice(12, 15)).toEqual([1, 0, 0]);
  expect(Array.from(surface().geometry.getAttribute('color').array)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  adapter.applyFrameSnapshot({ ...value(evaluateFrame(scene, 0)), objects: [] });
  expect(light.parent).toBeNull();
  adapter.dispose();
});
