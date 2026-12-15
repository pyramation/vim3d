import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileScene, evaluateFrame, type FrameSnapshot, fromStorageGraph, type Result, toStorageGraph } from '@vim3d/core';
import {
  AmbientLight, BoxGeometry, DirectionalLight, Group, HemisphereLight, Line, Mesh, MeshPhongMaterial, PerspectiveCamera, PointLight,
  SpotLight, Texture, Vector3,
} from 'three';
import { Vim3DThreeScene } from '../dist/index.js';

const fixtures = join(__dirname, '../../../../conformance/v2');

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function verifySnapshot(adapter: Vim3DThreeScene, snapshot: FrameSnapshot): void {
  adapter.scene.updateMatrixWorld(true);
  for (const sample of snapshot.objects) {
    const object = adapter.getObject(sample.path);
    expect(object.parent).toBe(adapter.scene);
    expect(object.matrixAutoUpdate).toBe(false);
    if (!sample.camera) {
      expect(object.matrix.elements).toEqual(sample.worldMatrix);
      expect(object.matrixWorld.elements).toEqual(sample.worldMatrix);
    }
    if (sample.camera) {
      const camera = adapter.getCamera(sample.path);
      expect(camera).toBe(object);
      expect(camera).toBeInstanceOf(PerspectiveCamera);
      expect(camera.position.toArray()).toEqual(sample.camera.position);
      expect(camera.up.toArray()).toEqual(sample.camera.up);
      camera.getWorldDirection(new Vector3()).toArray().forEach((v, i) =>
        expect(v).toBeCloseTo(sample.camera.direction[i]));
      expect([camera.fov, camera.near, camera.far]).toEqual([sample.camera.fovy, sample.camera.znear, sample.camera.zfar]);
    } else if (sample.geometry?.vertices) {
      expect(object).toBeInstanceOf(Line);
      const position = (object as Line).geometry.attributes.position;
      expect(position.count).toBe(sample.geometry.vertices.length);
      position.array.forEach((v, i) => expect(v).toBeCloseTo(sample.geometry.vertices.flat()[i]));
    } else if (sample.geometry) {
      expect(object).toBeInstanceOf(Mesh);
      const material = (object as Mesh<never, MeshPhongMaterial>).material;
      expect([...material.color.toArray(), material.opacity]).toEqual(sample.material.diffuse);
    } else {
      expect(object).toBeInstanceOf(Group);
    }
  }
}

test('draws nested imported instances with independent animation and scene-relative textures', () => {
  const files = new Map([
    ['project/parts/wing.vim3d', 'import ../shared/room.vim3d as room'],
    ['project/shared/room.vim3d', [
      'add cube', 'name roof', 'texture "images/roof tile.png"', 'texture normal images/roof-normal.png',
      'texture roughness https://example.test/roof.png', 'at 2 s roof', 'at 2 m 3 0 0',
      'at 2 texture images/night.png', 'add cube', 'name wall', 'texture builtin:brick',
    ].join('\n')],
  ]);
  const scene = value(compileScene({
    path: 'project/main.vim3d',
    text: 'import parts/wing.vim3d as left\nm 10 0 0\nscale 2 2 2\nimport parts/wing.vim3d as right\nm -5 0 0',
  }, { readFile: path => files.get(path) ?? null }));
  const loadTexture = jest.fn<Texture, [string]>(() => new Texture());
  const adapter = new Vim3DThreeScene({ loadTexture });
  try {
    const roof = (side: string) => adapter.getObject('/obj/' + side + '/room/roof') as Mesh;
    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
    expect(adapter.getObject('/obj/left')).toBeInstanceOf(Group);
    expect([roof('left').matrix.elements[12], roof('right').matrix.elements[12]]).toEqual([10, -5]);
    expect(loadTexture.mock.calls.map(([asset]) => asset)).toEqual(expect.arrayContaining([
      'shared/images/roof tile.png', 'shared/images/roof-normal.png', 'https://example.test/roof.png',
    ]));
    expect(loadTexture).not.toHaveBeenCalledWith('builtin:brick');
    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 2)));
    expect([roof('left').matrix.elements[12], roof('right').matrix.elements[12]]).toEqual([16, -2]);
    expect(loadTexture).toHaveBeenCalledWith('shared/images/night.png');
  } finally {
    adapter.dispose();
  }
});

test('defaults to a host camera rather than a lexically earlier imported camera after loading', () => {
  const scene = value(compileScene({ path: 'main.vim3d', text: 'import room.vim3d as Building' }, {
    readFile: () => 'add camera\nname eye',
  }));
  const restored = value(fromStorageGraph(toStorageGraph(scene)));
  const adapter = new Vim3DThreeScene();
  try {
    adapter.applyFrameSnapshot(value(evaluateFrame(restored, 0)));
    expect(adapter.getCamera()).toBe(adapter.getCamera('/obj/Cam0'));
    expect(adapter.getCamera('/obj/Building/eye')).toBeInstanceOf(PerspectiveCamera);
  } finally {
    adapter.dispose();
  }
});

test.each(['channels', 'audio', 'events', 'constraints'])('draws every frame in the %s fixture', name => {
  const path = name + '.vim3d';
  const expected = JSON.parse(readFileSync(join(fixtures, 'expected', name + '.json'), 'utf8'));
  const scene = value(compileScene({ path, text: readFileSync(join(fixtures, 'cases', path), 'utf8') }, {
    ...expected.options,
    readFile: file => readFileSync(join(fixtures, 'cases', file), 'utf8'),
  }));
  const adapter = new Vim3DThreeScene();
  const identities = new Map();
  for (const { frame } of expected.frames) {
    const snapshot = value(evaluateFrame(scene, frame));
    const before = JSON.stringify(snapshot);
    adapter.applyFrameSnapshot(snapshot);
    verifySnapshot(adapter, snapshot);
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(Object.isFrozen(snapshot.objects[0].worldMatrix)).toBe(true);
    for (const { path } of snapshot.objects) {
      const object = adapter.getObject(path);
      if (identities.has(path)) expect(object).toBe(identities.get(path));
      else identities.set(path, object);
    }
  }
  adapter.dispose();
  expect(adapter.scene.children).toHaveLength(0);
});

test.each([['sheared', '3 1 2'], ['uniformly scaled', '2 2 2']])('centers the target without distorting distance through a %s camera rig', (rig, scale) => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add null', 'scale ' + scale,
    'add camera', 'position 0 2 5', 'parent cam1 null1',
    'add null', 'position 7 3 0', 'lookat cam1 null2',
  ].join('\n') }));
  const snapshot = value(evaluateFrame(scene, 0));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(snapshot);

  const camera = adapter.getCamera('/obj/cam1');
  const target = new Vector3().setFromMatrixPosition(adapter.getObject('/obj/null2').matrixWorld);
  const { worldMatrix } = snapshot.cameras.find(({ path }) => path === '/obj/cam1');
  const x = new Vector3(...worldMatrix.slice(0, 3));
  const z = new Vector3(...worldMatrix.slice(8, 11));
  if (rig === 'sheared') expect(Math.abs(x.dot(z))).toBeGreaterThan(1);
  else {
    expect(x.dot(z)).toBeCloseTo(0);
    expect(z.length()).toBeCloseTo(2);
  }

  const expectRigidView = () => {
    const projected = target.clone().project(camera);
    expect(projected.x).toBeCloseTo(0, 12);
    expect(projected.y).toBeCloseTo(0, 12);
    expect(projected.z).toBeGreaterThan(-1);
    expect(projected.z).toBeLessThan(1);
    const targetInView = target.clone().applyMatrix4(camera.matrixWorldInverse);
    expect(targetInView.z).toBeCloseTo(-target.distanceTo(camera.position), 12);
    const offset = new Vector3(3, 4, 5);
    const offAxisInView = offset.clone().add(camera.position).applyMatrix4(camera.matrixWorldInverse);
    expect(offAxisInView.length()).toBeCloseTo(offset.length(), 12);
    expect(camera.matrixWorld.determinant()).toBeCloseTo(1, 12);
  };
  expectRigidView();
  adapter.scene.updateMatrixWorld(true);
  expectRigidView();
  camera.updateWorldMatrix(true, false);
  expectRigidView();
});

test('maps optional light poses, color, and visibility without using authored parameters', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add light', 'position 1 2 3', 'diffuse 0.2 0.3 0.4 1',
    'add light', 'light spot', 'position 7 0 0', 'lookat light2 null1',
    'add light', 'light dir',
    'add null', 'position 7 0 -2', 'at 1 s light1', 'at 1 light off',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  const snapshot = value(evaluateFrame(scene, 0));
  adapter.applyFrameSnapshot(snapshot);
  const point = adapter.getObject('/obj/light1') as PointLight;
  const spot = adapter.getObject('/obj/light2') as SpotLight;
  const directional = adapter.getObject('/obj/light3') as DirectionalLight;
  expect(point).toBeInstanceOf(PointLight);
  expect(point.color.toArray()).toEqual([0.2, 0.3, 0.4]);
  expect(point.position.toArray()).toEqual([1, 2, 3]);
  expect(spot).toBeInstanceOf(SpotLight);
  expect(spot.target.getWorldPosition(new Vector3()).toArray()).toEqual([7, 0, -1]);
  expect(spot.matrixWorld.elements).toEqual(snapshot.lights[1].worldMatrix);
  expect(directional).toBeInstanceOf(DirectionalLight);
  expect(point.visible).toBe(true);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  expect(adapter.getObject('/obj/light1')).toBe(point);
  expect(point.visible).toBe(false);
  adapter.dispose();
  expect(adapter.scene.children).toHaveLength(0);
});

test('maps primitive geometry and updates material opacity without rebuilding a mesh', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add cube', 'diffuse 0.1 0.2 0.3 0.4', 'ambient 0.2 0.1 0 1', 'specular 0.3 0.4 0.5 1', 'shininess 16',
    'matrix 1 0 0 0  0.5 1 0 0  0 0 1 0  10 0 0 1',
    'at 1 s geo1', 'at 1 diffuse 0.5 0.6 0.7 1',
    'add grid 2 3 4 5 6', 'add sphere 2 3 12', 'add ellipse', 'add ellipseFace',
    'add circle', 'add circleFace', 'add ring 3 2 12',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  const snapshot = value(evaluateFrame(scene, 0));
  adapter.applyFrameSnapshot(snapshot);
  const cube = adapter.getObject('/obj/geo1') as Mesh<never, MeshPhongMaterial>;
  expect(cube.matrixWorld.elements).toEqual(snapshot.objects.find(({ path }) => path === '/obj/geo1').worldMatrix);
  expect(cube.material.emissive.toArray()).toEqual([0.2, 0.1, 0]);
  expect(cube.material.specular.toArray()).toEqual([0.3, 0.4, 0.5]);
  expect(cube.material.shininess).toBe(16);
  expect(cube.material.opacity).toBe(0.4);
  expect(cube.material.transparent).toBe(true);
  for (const index of [2, 3, 5, 7, 8]) {
    const mesh = adapter.getObject('/obj/geo' + index) as Mesh;
    expect(mesh).toBeInstanceOf(Mesh);
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(0);
  }
  for (const index of [4, 6]) expect(adapter.getObject('/obj/geo' + index)).toBeInstanceOf(Line);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  expect(adapter.getObject('/obj/geo1')).toBe(cube);
  expect(cube.material.opacity).toBe(1);
  expect(cube.material.transparent).toBe(false);
});

test('external bounds refit authored directional shadows without changing their direction', () => {
  const scene = value(compileScene({ path: 'memory', text: 'add cube\nadd light\nlight dir\nlight shadow on' }));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const light = adapter.getObject('/obj/light1') as DirectionalLight;
  const direction = () => light.target.position.clone().sub(new Vector3().setFromMatrixPosition(light.matrixWorld)).normalize();
  const initialDirection = direction();
  const initialRight = light.shadow.camera.right;
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshPhongMaterial());
  mesh.position.x = 30;
  adapter.scene.add(mesh);
  const remove = adapter.addBoundsObject(mesh);
  adapter.refitShadows();
  adapter.refitShadows();
  expect(light.shadow.camera.right).toBeGreaterThan(initialRight);
  expect(direction().distanceTo(initialDirection)).toBeCloseTo(0);
  remove();
  adapter.refitShadows();
  expect(light.shadow.camera.right).toBeCloseTo(initialRight);
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
  adapter.dispose();
});

test('maps shared light kinds, emitter controls, shadows and material emission', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add cube', 'emission 2 1 0.5 1',
    'add light', 'light point', 'light range 12', 'light shadow on', 'light softness 0.15',
    'add light', 'light spot 0 -1 0', 'light intensity 20', 'light cone 30', 'light penumbra 0.4',
    'add light', 'light dir', 'light shadow on', 'light softness 0.53',
    'add light', 'light ambient', 'light intensity 0.2',
    'add light', 'light hemisphere', 'position 4 0 0', 'light ground 0.2 0.3 0.4',
    'add light', 'light area 2 4', 'light intensity 8', 'light shadow on',
  ].join('\n') }));
  const snapshot = value(evaluateFrame(scene, 0));
  const adapter = new Vim3DThreeScene();
  adapter.configureAuthoredShadows(true, 512);
  adapter.applyFrameSnapshot(snapshot);
  const light = (index: number) => adapter.getObject('/obj/light' + index);
  expect(light(1)).toMatchObject({ distance: 12, castShadow: true, shadow: { mapSize: { x: 512 } } });
  expect((light(1) as PointLight).shadow.radius).toBeGreaterThan(0);
  expect(light(2)).toMatchObject({ angle: Math.PI / 6, penumbra: 0.4, intensity: 20, castShadow: false });
  expect((light(3) as DirectionalLight).shadow.radius).toBeGreaterThan(0);
  expect(light(4)).toBeInstanceOf(AmbientLight);
  expect(light(4)).toMatchObject({ intensity: 0.2 });
  expect(light(5)).toBeInstanceOf(HemisphereLight);
  expect((light(5) as HemisphereLight).groundColor.toArray()).toEqual([0.2, 0.3, 0.4]);
  expect(new Vector3().setFromMatrixPosition(light(5).matrixWorld).toArray()).toEqual([0, 1, 0]);
  const emitters = () => light(6).children.filter((child): child is SpotLight => child instanceof SpotLight);
  expect(emitters().map(({ intensity, castShadow }) => ({ intensity, castShadow })))
    .toEqual([{ intensity: 64, castShadow: true }]);
  expect(emitters()[0].position.toArray()).toEqual([0, 0, 0]);
  expect(emitters()[0].target.position.toArray()).toEqual([0, 0, -1]);
  expect(emitters()[0].shadow.radius).toBeGreaterThan(0);
  expect((adapter.getObject('/obj/geo1') as Mesh<never, MeshPhongMaterial>).material.emissive.toArray()).toEqual([2, 1, 0.5]);
  adapter.configureAuthoredShadows(false);
  adapter.applyFrameSnapshot(snapshot);
  expect(light(1).castShadow).toBe(false);
  expect(light(3).castShadow).toBe(false);
  expect(emitters().map(({ intensity }) => intensity)).toEqual([16, 16, 16, 16]);
  expect(emitters()[0].position.toArray()).toEqual([-0.5, 1, 0]);
  expect(emitters()[0].target.position.toArray()).toEqual([-0.5, 1, -1]);
  expect(emitters().every(({ castShadow }) => !castShadow)).toBe(true);
  adapter.dispose();
  expect(adapter.scene.children).toHaveLength(0);
});

test.each([
  { softness: 0.12, distance: 4, gap: 0.08, cone: 30, range: 12, mapSize: 512, anchor: [] },
  { softness: 0, distance: 4, gap: 0.08, cone: 30, range: 12, mapSize: 2048, anchor: [] },
  { softness: 0, distance: 4, gap: 0.02, cone: 30, range: 12, mapSize: 2048, anchor: [] },
  { softness: 0, distance: 40, gap: 0.08, cone: 10, range: 48, mapSize: 1024,
    anchor: ['add cube', 'position 0 0 39.25', 'scale 0.002 0.002 0.002'] },
])('spot shadow bias preserves a $gap m gap at $distance m with softness $softness at $mapSize px', (
  { softness, distance, gap, cone, range, mapSize, anchor },
) => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add cube', 'position -1 -1 ' + (-distance - gap - 0.02), 'scale 0.2 0.2 0.002',
    'add cube', 'position -0.35 -0.35 ' + (-distance - 0.005), 'scale 0.07 0.07 0.0005',
    ...anchor,
    'add light', 'light spot', 'light cone ' + cone, 'light range ' + range,
    'light softness ' + softness, 'light shadow on',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  adapter.configureAuthoredShadows(true, mapSize);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const { shadow } = adapter.getObject('/obj/light1') as SpotLight;
  expect(shadow.camera.far).toBe(range);
  const depthAt = (distance: number) =>
    new Vector3(0, 0, -distance).applyMatrix4(shadow.camera.projectionMatrix).z * 0.5 + 0.5;
  expect(depthAt(distance + gap - shadow.normalBias) + shadow.bias).toBeGreaterThan(depthAt(distance));
  adapter.dispose();
});

test.each([
  { mapSize: 256, cone: 60, range: 5, supportsBlur: false },
  { mapSize: 512, cone: 30, range: 12, supportsBlur: true },
  { mapSize: 2048, cone: 30, range: 12, supportsBlur: true },
  { mapSize: 2048, cone: 60, range: 5, supportsBlur: true },
])('spot softness 0.12 does not self-shadow a grazing floor at $mapSize px with a $cone° cone', (
  { mapSize, cone, range, supportsBlur },
) => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add cube', 'position -3 -0.1 -3', 'scale 0.6 0.01 0.6',
    'add light', 'light spot -4 -1 0', 'position 4 1 0', 'light cone ' + cone, 'light range ' + range,
    'light softness 0.12', 'light shadow on',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  adapter.configureAuthoredShadows(true, mapSize);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const light = adapter.getObject('/obj/light1') as SpotLight;
  const { shadow } = light;
  if (supportsBlur) expect(shadow.radius).toBeGreaterThan(1);
  else expect(shadow.radius).toBe(0);
  shadow.updateMatrices(light);
  const { camera } = shadow;
  const receiver = new Vector3(0, shadow.normalBias, 0).project(camera);
  const eye = camera.position;
  for (const sign of [-1, 1]) {
    const tap = receiver.clone();
    tap.y += sign * 2 * (shadow.radius + 0.5) / shadow.mapSize.y;
    const ray = tap.unproject(camera).sub(eye);
    const floor = eye.clone().addScaledVector(ray, -eye.y / ray.y).project(camera);
    expect(receiver.z * 0.5 + 0.5 + shadow.bias).toBeLessThan(floor.z * 0.5 + 0.5);
  }
  adapter.dispose();
});

test.each([0.02, 0.12])('spot softness %f keeps the same world-space blur at 512px and 2048px', softness => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add cube', 'position -1 -1 -5', 'scale 0.2 0.2 0.2',
    'add light', 'light spot', 'light cone 30', 'light range 12',
    'light softness ' + softness, 'light shadow on',
  ].join('\n') }));
  const adapter = new Vim3DThreeScene();
  const frame = value(evaluateFrame(scene, 0));
  const radii = [512, 2048].map(mapSize => {
    adapter.configureAuthoredShadows(true, mapSize);
    adapter.applyFrameSnapshot(frame);
    const light = adapter.getObject('/obj/light1') as SpotLight;
    const worldTexel = 2 * 4 * Math.tan(light.angle * light.shadow.focus) / mapSize;
    return light.shadow.radius * worldTexel;
  });
  expect(radii[0]).toBeGreaterThan(0);
  expect(radii[0]).toBeCloseTo(radii[1], 10);
  if (softness === 0.02) expect(radii[0]).toBeCloseTo(softness, 10);
  else expect(radii[0]).toBeLessThan(softness);
  adapter.dispose();
});

test('uses the single circleFace argument as the radius with default detail', () => {
  const scene = value(compileScene({ path: 'memory', text: 'add circleFace 5' }));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));

  const circle = adapter.getObject('/obj/geo1') as Mesh;
  expect(circle).toBeInstanceOf(Mesh);
  circle.geometry.computeBoundingBox();
  expect(circle.geometry.boundingBox.min.toArray()).toEqual([-5, -5, 0]);
  expect(circle.geometry.boundingBox.max.toArray()).toEqual([5, 5, 0]);
  expect(circle.geometry.index.count).toBe(32 * 3);
});

test('removes absent objects and disposes their resources exactly once', () => {
  const adapter = new Vim3DThreeScene();
  const scene = value(compileScene({ path: 'memory', text: 'add cube\nadd light\nlight spot' }));
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const cube = adapter.getObject('/obj/geo1') as Mesh;
  const light = adapter.getObject('/obj/light1') as SpotLight;
  const meshDispose = jest.spyOn(cube.geometry, 'dispose');
  const materialDispose = jest.spyOn(cube.material as MeshPhongMaterial, 'dispose');
  const lightDispose = jest.spyOn(light, 'dispose');
  const empty = value(compileScene({ path: 'empty', text: '' }));
  adapter.applyFrameSnapshot(value(evaluateFrame(empty, 0)));
  expect(adapter.getObject('/obj/geo1')).toBeUndefined();
  expect(light.target.parent).toBeNull();
  adapter.dispose();
  expect(meshDispose).toHaveBeenCalledTimes(1);
  expect(materialDispose).toHaveBeenCalledTimes(1);
  expect(lightDispose).toHaveBeenCalledTimes(1);
});

test('hides what the scene hides and lets a host show or hide by tag', () => {
  const scene = value(compileScene({
    path: 'memory',
    text: ['add cube', 'name wall', 'tag section', 'hide', 'add cube', 'name roof', 'tag roof', 'add cube', 'name plain'].join('\n'),
  }));
  const snapshot = value(evaluateFrame(scene, 0));
  const shown = (adapter: Vim3DThreeScene) => {
    adapter.applyFrameSnapshot(snapshot);
    return ['wall', 'roof', 'plain'].map(name => adapter.getObject('/obj/' + name).visible);
  };
  const adapter = new Vim3DThreeScene();
  expect(shown(adapter)).toEqual([false, true, true]);
  adapter.setTagVisibility({ show: ['section'], hide: ['roof'] });
  expect(shown(adapter)).toEqual([true, false, true]);
  adapter.setTagVisibility({});
  expect(shown(adapter)).toEqual([false, true, true]);
  expect(shown(new Vim3DThreeScene({ tagVisibility: { show: ['section'] } }))).toEqual([true, true, true]);
  adapter.dispose();
});
