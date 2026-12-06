import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { AdditiveBlending, Box3, Mesh, ShaderMaterial, Vector3 } from 'three';

import { Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const snapshot = (...lines: string[]) =>
  value(evaluateFrame(value(compileScene({ path: 'memory', text: lines.join('\n') })), 0));

test('a beam draws as an additive cone from its origin along its aim', () => {
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(snapshot('add cube', 'add beam', 'name laser', 'position 0 5 0', 'beam aim 1 0 0',
    'diffuse 1 0 0 1', 'beam length 50', 'beam width 0.2', 'beam spread 1', 'beam intensity 3', 'beam haze 0.25'));
  const beam = adapter.getObject('/obj/laser') as Mesh<never, ShaderMaterial>;
  expect(beam).toBeInstanceOf(Mesh);
  expect(beam.material.blending).toBe(AdditiveBlending);
  expect(beam.material.depthWrite).toBe(false);
  expect(beam.castShadow).toBe(false);
  expect(beam.visible).toBe(true);
  expect(beam.position.toArray()).toEqual([0, 5, 0]);
  const aim = new Vector3(0, 0, -1).applyQuaternion(beam.quaternion);
  aim.toArray().forEach((v, i) => expect(v).toBeCloseTo([1, 0, 0][i]));
  const u = beam.material.uniforms;
  expect(u.startRadius.value).toBeCloseTo(0.1);
  expect(u.endRadius.value).toBeCloseTo(0.1 + 50 * Math.tan(Math.PI / 180));
  expect(u.beamLength.value).toBe(50);
  expect(u.color.value.toArray()).toEqual([1, 0, 0]);
  expect([u.intensity.value, u.haze.value]).toEqual([3, 0.25]);
  const box = new Box3().expandByObject(beam);
  expect(box.max.x).toBeCloseTo(50);
  expect(box.min.y).toBeLessThan(5);
  expect(box.max.y).toBeGreaterThan(5);
  const withBeam = adapter.bounds().max.x;
  const plain = new Vim3DThreeScene();
  plain.applyFrameSnapshot(snapshot('add cube'));
  expect(withBeam).toBe(plain.bounds().max.x);
  plain.dispose();

  adapter.applyFrameSnapshot(snapshot('add cube', 'add beam', 'name laser', 'beam off'));
  expect(adapter.getObject('/obj/laser')).toBe(beam);
  expect(beam.visible).toBe(false);
  adapter.applyFrameSnapshot(snapshot('add cube'));
  expect(adapter.getObject('/obj/laser')).toBeUndefined();
  adapter.dispose();
});
