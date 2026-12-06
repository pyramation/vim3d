import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { AdditiveBlending, Box3, FogExp2, Mesh, ShaderMaterial, SpotLight, Vector3, WebGLRenderTarget } from 'three';

import { Vim3DPresentation, Vim3DThreeScene } from '../dist/index.js';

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

test('world haze supplies beam scattering and resets to the legacy fade in clear air', () => {
  const adapter = new Vim3DThreeScene();
  const beam = ['add beam', 'beam haze 0.25'];
  adapter.applyFrameSnapshot(snapshot('world haze density 0.012', 'world haze color 0.25 0.5 1',
    'world haze anisotropy 0.4', 'world haze height 10', ...beam));
  const { material } = adapter.getObject('/obj/beam1') as Mesh<never, ShaderMaterial>;
  const u = material.uniforms;
  expect([u.hazeDensity.value, u.hazeAnisotropy.value, u.hazeHeight.value]).toEqual([0.012, 0.4, 10]);
  expect(u.hazeColor.value.toArray()).toEqual([0.25, 0.5, 1]);
  expect(adapter.scene.fog).toBeInstanceOf(FogExp2);
  expect((adapter.scene.fog as FogExp2).density).toBe(0.012);
  adapter.applyFrameSnapshot(snapshot('world haze density 0', ...beam));
  expect([u.hazeDensity.value, u.haze.value]).toEqual([0, 0.25]);
  expect(adapter.scene.fog).toBeNull();
  adapter.dispose();
});

test('a beam light follows the beam and obeys shadow policy and lifetime', () => {
  const adapter = new Vim3DThreeScene();
  const beam = ['add beam', 'position 0 5 0', 'beam aim 1 0 0', 'beam length 30', 'beam spread 2',
    'diffuse 0.5 1 0 1', 'beam intensity 12'];
  adapter.configureBeamShadows(true, 1024);
  adapter.applyFrameSnapshot(snapshot(...beam, 'beam light on'));
  const mesh = adapter.getObject('/obj/beam1')!;
  const spot = mesh.children.find((child): child is SpotLight => child instanceof SpotLight)!;
  expect(spot).toMatchObject({ intensity: 12, distance: 30, visible: true, castShadow: true });
  expect(spot.color.toArray()).toEqual([0.5, 1, 0]);
  expect(spot.angle).toBeCloseTo(2 * Math.PI / 180);
  expect(spot.getWorldPosition(new Vector3()).toArray()).toEqual([0, 5, 0]);
  expect(spot.target.getWorldPosition(new Vector3()).distanceTo(new Vector3(1, 5, 0))).toBeCloseTo(0);
  expect(spot.shadow.mapSize.x).toBe(1024);
  const map = spot.shadow.map = new WebGLRenderTarget(1024, 1024);
  const dispose = jest.spyOn(map, 'dispose');
  adapter.configureBeamShadows(false);
  adapter.applyFrameSnapshot(snapshot(...beam, 'beam light on'));
  expect(spot).toMatchObject({ visible: true, castShadow: false });
  adapter.applyFrameSnapshot(snapshot(...beam, 'beam light off'));
  expect(spot.visible).toBe(false);
  adapter.applyFrameSnapshot(snapshot('add cube'));
  expect(dispose).toHaveBeenCalledTimes(1);
  adapter.dispose();
});

test('a beam keeps the shadow map Three.js clamped to the GPU limit', () => {
  const adapter = new Vim3DThreeScene();
  const frame = snapshot('add beam', 'beam light on');
  adapter.configureBeamShadows(true, 8192);
  adapter.applyFrameSnapshot(frame);
  const spot = adapter.getObject('/obj/beam1')!.children.find((child): child is SpotLight => child instanceof SpotLight)!;
  spot.shadow.mapSize.setScalar(4096);
  const map = spot.shadow.map = new WebGLRenderTarget(4096, 4096);
  const dispose = jest.spyOn(map, 'dispose');
  adapter.applyFrameSnapshot(frame);
  expect(spot.shadow.mapSize.toArray()).toEqual([4096, 4096]);
  expect(spot.shadow.map).toBe(map);
  expect(dispose).not.toHaveBeenCalled();
  adapter.configureBeamShadows(true, 1024);
  adapter.applyFrameSnapshot(frame);
  expect(spot.shadow.mapSize.toArray()).toEqual([1024, 1024]);
  expect(dispose).toHaveBeenCalledTimes(1);
  adapter.dispose();
});

test('a replacement presentation updates an already-applied beam light without another frame', () => {
  const adapter = new Vim3DThreeScene();
  const renderer = { render: jest.fn() };
  const first = new Vim3DPresentation(adapter, renderer, { shadowMapSize: 1024 });
  adapter.applyFrameSnapshot(snapshot('add beam', 'beam light on'));
  const spot = adapter.getObject('/obj/beam1')!.children.find((child): child is SpotLight => child instanceof SpotLight)!;
  const map = spot.shadow.map = new WebGLRenderTarget(1024, 1024);
  const dispose = jest.spyOn(map, 'dispose');
  first.dispose();
  const second = new Vim3DPresentation(adapter, renderer, { shadows: false, shadowMapSize: 512 });
  expect(spot.castShadow).toBe(false);
  expect(spot.shadow.mapSize.toArray()).toEqual([512, 512]);
  expect(spot.shadow.map).toBeNull();
  expect(dispose).toHaveBeenCalledTimes(1);
  second.dispose();
  const third = new Vim3DPresentation(adapter, renderer, { shadowMapSize: 512 });
  expect(spot.castShadow).toBe(true);
  third.dispose();
  adapter.dispose();
});

test('a presentation applies the same host shadow settings to authored spots and beam lights in haze', () => {
  const adapter = new Vim3DThreeScene();
  const presentation = new Vim3DPresentation(adapter, { render: jest.fn() }, { shadowMapSize: 1024 });
  adapter.applyFrameSnapshot(snapshot('world haze density 0.02', 'add cube',
    'add light', 'light spot', 'light shadow on', 'add beam', 'beam light on'));
  const spot = adapter.getObject('/obj/light1') as SpotLight;
  const beamSpot = adapter.getObject('/obj/beam1')!.children.find((child): child is SpotLight => child instanceof SpotLight)!;
  expect(adapter.scene.fog).toBeInstanceOf(FogExp2);
  for (const light of [spot, beamSpot]) {
    expect(light.castShadow).toBe(true);
    expect(light.shadow.mapSize.toArray()).toEqual([1024, 1024]);
  }
  presentation.dispose();
  adapter.dispose();
});
