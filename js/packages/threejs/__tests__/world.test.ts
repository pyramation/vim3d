import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { AgXToneMapping, BoxGeometry, BufferGeometry, DataTexture, DataUtils, EquirectangularReflectionMapping, Group,
  LinearToneMapping, LineSegments, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, NoToneMapping, PerspectiveCamera, RepeatWrapping, Texture } from 'three';

import { BUILTIN_TEXTURES, createExtrudeGeometry, createMeshGeometry, Vim3DPlayer, Vim3DPresentation, Vim3DThreeScene } from '../dist/index.js';
import { isExrEnvironment } from '../dist/world.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const compiled = (...lines: string[]) => value(compileScene({ path: 'memory', text: lines.join('\n') }));
const sf = (time: string) => ['world origin 37.779488 -122.417547 16', 'world timezone America/Los_Angeles', 'world datetime ' + time];

test.each([
  ['https://example.test/studio.hdr?x=.exr', false],
  ['studio.hdr#file.exr?test', false],
  ['studio.EXR?format=.hdr#tile', true],
])('selects the EXR decoder from the asset pathname: %s', (asset, exr) => {
  expect(isExrEnvironment(asset)).toBe(exr);
});

test('HDRI loads once, applies to lighting and visible background independently, and is disposed', async () => {
  const image = new DataTexture(new Uint8Array(4 * 2 * 4), 4, 2);
  const dispose = jest.spyOn(image, 'dispose');
  const loadEnvironment = jest.fn(async () => image);
  const changed = jest.fn();
  const adapter = new Vim3DThreeScene({ loadEnvironment, onEnvironmentChange: changed });
  const setup = ['world environment hdr studio.exr', 'world environment intensity 2', 'world environment rotation 90',
    'pathtrace bounces max 2', 'add cube'];
  const scene = compiled(...setup);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  expect(adapter.scene.environment).toBeInstanceOf(DataTexture);
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  await adapter.world.whenEnvironmentReady();
  expect(loadEnvironment).toHaveBeenCalledTimes(1);
  expect(loadEnvironment).toHaveBeenCalledWith('studio.exr');
  expect(changed).toHaveBeenCalledTimes(1);
  expect(adapter.scene.environment).toBe(image);
  expect(image.image).toMatchObject({ width: 64, height: 32 });
  expect(adapter.scene.background).toBe(image);
  expect(adapter.scene.environmentIntensity).toBe(2);
  expect(adapter.scene.environmentRotation.y).toBeCloseTo(-Math.PI / 2);
  adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...setup, 'world sky off'), 0)));
  expect(adapter.scene.background).toBeNull();
  expect(adapter.scene.environment).toBe(image);
  adapter.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test('HDRI failure keeps its sky fallback and Nishita uses cached gradient lighting', async () => {
  const loadEnvironment = jest.fn(async () => { throw new Error('offline'); });
  const adapter = new Vim3DThreeScene({ loadEnvironment });
  const missing = compiled('world environment hdr missing.hdr');
  adapter.applyFrameSnapshot(value(evaluateFrame(missing, 0)));
  const fallback = adapter.scene.environment;
  await adapter.world.whenEnvironmentReady();
  adapter.applyFrameSnapshot(value(evaluateFrame(missing, 1)));
  expect(adapter.scene.environment).toBe(fallback);
  expect(loadEnvironment).toHaveBeenCalledTimes(1);
  const nishita = compiled('world environment nishita', 'world environment elevation 45', 'world sun off');
  adapter.applyFrameSnapshot(value(evaluateFrame(nishita, 0)));
  expect(adapter.scene.environment).toBe(fallback);
  expect(adapter.world.sun.visible).toBe(false);
  expect(adapter.world.sky.visible).toBe(true);
  adapter.dispose();
});

test('Nishita ground sets the visible sky uniform and is cached in the lighting texture', () => {
  const adapter = new Vim3DThreeScene();
  const apply = (ground: string, ...settings: string[]) => adapter.applyFrameSnapshot(value(evaluateFrame(
    compiled('world environment nishita', 'world environment ground ' + ground, ...settings), 0)));
  apply('0.5 0.25 0.125');
  const environment = adapter.scene.environment as DataTexture;
  const pixel = (texture: DataTexture, offset: number) =>
    Array.from((texture.image.data as Uint16Array).slice(offset, offset + 3), DataUtils.fromHalfFloat);
  expect(adapter.world.sky.material.uniforms.hasGround.value).toBe(true);
  expect(adapter.world.sky.material.uniforms.groundColor.value.toArray()).toEqual([0.5, 0.25, 0.125]);
  expect(pixel(environment, 0)).toEqual([0.5, 0.25, 0.125]);
  const top = (environment.image.height - 1) * environment.image.width * 4;
  apply('0.5 0.25 0.125', 'world sky off');
  expect(adapter.scene.environment).toBe(environment);
  expect(adapter.world.sky.visible).toBe(false);
  apply('0.125 0.25 0.5');
  expect(adapter.scene.environment).not.toBe(environment);
  const changed = adapter.scene.environment as DataTexture;
  expect(pixel(changed, 0)).toEqual([0.125, 0.25, 0.5]);
  expect(pixel(changed, top)).toEqual(pixel(environment, top));
  apply('0.125 0.25 0.5', 'world environment intensity 0');
  expect(adapter.scene.environment).toBeNull();
  expect(adapter.world.sky.visible).toBe(true);
  expect(adapter.world.sky.material.uniforms.groundColor.value.toArray()).toEqual([0.125, 0.25, 0.5]);
  adapter.dispose();
});

test('converts authored ground fragments to output color space in Standard and AgX', () => {
  const adapter = new Vim3DThreeScene();
  const material = adapter.world.sky.material;
  const settings = ['world environment nishita', 'world environment ground 0.5 0.25 0.125'];
  expect(material.fragmentShader).toMatch(/bool useGround = hasGround && h < 0\.0;/);
  expect(material.fragmentShader).toMatch(/if \(transformSky\) \{\s*#include <tonemapping_fragment>\s*\}/);
  expect(material.fragmentShader).toMatch(/if \(transformSky \|\| useGround\) \{\s*#include <colorspace_fragment>\s*\}/);
  for (const transform of [undefined, 'standard', 'agx']) {
    adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...settings, ...(transform ? ['view transform ' + transform] : [])), 0)));
    expect(material.uniforms.transformSky.value).toBe(transform === 'agx');
    expect(material.uniforms.groundColor.value.toArray()).toEqual([0.5, 0.25, 0.125]);
  }
  adapter.dispose();
});

test('sky, sun and ambient follow day and night', () => {
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...sf('2026-06-21T13:00:00-07:00')), 0)));
  expect(adapter.world.group.parent).toBe(adapter.scene);
  expect(adapter.world.group.visible).toBe(true);
  expect(adapter.world.sky.visible).toBe(true);
  const noon = adapter.world.sun.intensity;
  expect(noon).toBeGreaterThan(1.5);
  expect(adapter.world.sun.position.y).toBeGreaterThan(0);
  expect(adapter.world.sky.material.uniforms.daylight.value).toBe(1);

  adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...sf('2026-06-21T13:00:00-07:00'),
    'world sky intensity 0', 'world sun intensity 0.25'), 0)));
  expect(adapter.world.sky.visible).toBe(true);
  expect(adapter.world.ambient.intensity).toBe(0);
  expect(adapter.world.sun.intensity).toBeCloseTo(noon / 4);

  adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...sf('2026-06-21T01:00:00-07:00'), 'world sky off'), 0)));
  expect(adapter.world.sky.visible).toBe(false);
  expect(adapter.world.sky.material.uniforms.daylight.value).toBe(0);
  expect(adapter.world.sun.intensity).toBeLessThan(noon / 3);
  expect(adapter.world.ambient.intensity).toBeLessThan(0.7);

  adapter.applyFrameSnapshot(value(evaluateFrame(compiled('world origin 37.779488 -122.417547 16'), 0)));
  expect(adapter.world.group.visible).toBe(true);
  expect(adapter.world.sky.visible).toBe(true);
  expect(adapter.world.sun.visible).toBe(false);
  expect(adapter.world.sky.material.uniforms.daylight.value).toBe(1);

  adapter.applyFrameSnapshot(value(evaluateFrame(compiled('add cube'), 0)));
  expect(adapter.world.group.visible).toBe(false);
  adapter.dispose();
});

test('uses sky radiance instead of hemisphere fill and releases the environment when disabled', () => {
  const adapter = new Vim3DThreeScene();
  const apply = (...world: string[]) => adapter.applyFrameSnapshot(value(evaluateFrame(compiled(
    'world sky on', 'world sun off', 'add cube', 'name glossy', 'specular 1 1 1 1', 'shininess 100', ...world,
  ), 0)));
  apply();
  expect(adapter.scene.environment).toBeNull();
  expect(adapter.world.ambient.intensity).toBeGreaterThan(0);
  expect((adapter.getObject('/obj/glossy') as Mesh).material).toBeInstanceOf(MeshPhongMaterial);
  apply('world sky lighting on', 'world sky intensity 0.5');
  const environment = adapter.scene.environment;
  expect(environment?.mapping).toBe(EquirectangularReflectionMapping);
  expect(adapter.scene.environmentIntensity).toBe(0.5);
  expect(adapter.world.ambient.intensity).toBe(0);
  expect(adapter.world.sun.visible).toBe(false);
  const material = (adapter.getObject('/obj/glossy') as Mesh).material;
  expect(material).toMatchObject({
    isMeshPhysicalMaterial: true, roughness: Math.sqrt(2 / 102),
  });
  apply('world sky lighting on');
  expect(adapter.scene.environment).toBe(environment);
  const dispose = jest.fn();
  environment!.addEventListener('dispose', dispose);
  apply('world sky lighting on', 'world sky intensity 0');
  expect(adapter.scene.environment).toBeNull();
  expect(adapter.world.sky.visible).toBe(true);
  expect(adapter.world.ambient.intensity).toBe(0);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect((adapter.getObject('/obj/glossy') as Mesh).material).toBe(material);
  apply('world sky lighting on', 'world sky intensity 0.0001');
  expect(adapter.scene.environmentIntensity).toBe(0.0001);
  expect((adapter.getObject('/obj/glossy') as Mesh).material).toBe(material);
  apply('world sky lighting on', 'world sky off');
  expect(adapter.scene.environment).toBeNull();
  expect(adapter.world.sky.visible).toBe(false);
  expect((adapter.getObject('/obj/glossy') as Mesh).material).toBe(material);
  apply('world sky lighting on');
  expect((adapter.getObject('/obj/glossy') as Mesh).material).toBeInstanceOf(MeshPhysicalMaterial);
  adapter.dispose();
  expect(adapter.scene.environment).toBeNull();
});

test('applies the scene display transform only during presentation', () => {
  const adapter = new Vim3DThreeScene();
  const observed: number[] = [];
  const renderer = { toneMapping: LinearToneMapping, render: () => observed.push(renderer.toneMapping) };
  const presentation = new Vim3DPresentation(adapter, renderer);
  for (const lines of [['view transform agx'], ['view transform standard'], []]) {
    adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...lines), 0)));
    presentation.render(new PerspectiveCamera());
    expect(renderer.toneMapping).toBe(LinearToneMapping);
    expect(adapter.scene.environment).toBeNull();
  }
  expect(observed).toEqual([AgXToneMapping, NoToneMapping, LinearToneMapping]);
  presentation.dispose();
  adapter.dispose();
});

test('external bounds expand shadow fitting without changing the light direction across refits', () => {
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(compiled(...sf('2026-06-21T13:00:00-07:00'), 'add cube'), 0)));
  const { sun } = adapter.world;
  const direction = sun.position.clone().sub(sun.target.position).normalize();
  const initialRight = sun.shadow.camera.right;
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshPhongMaterial());
  mesh.position.x = 30;
  adapter.scene.add(mesh);
  const remove = adapter.addBoundsObject(mesh);
  adapter.refitShadows();
  adapter.refitShadows();
  expect(adapter.bounds().max.x).toBe(31);
  expect(sun.shadow.camera.right).toBeGreaterThan(initialRight);
  expect(sun.position.clone().sub(sun.target.position).normalize().distanceTo(direction)).toBeCloseTo(0);
  remove();
  adapter.refitShadows();
  expect(sun.shadow.camera.right).toBeCloseTo(initialRight);
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
  adapter.dispose();
});

test('builtin textures map onto materials with repeat, and hosts load other assets', () => {
  const loaded = new Texture();
  const loadTexture = jest.fn(() => loaded);
  const player = new Vim3DPlayer(compiled('add cube', 'texture builtin:windows', 'texture repeat 2 5',
    'add cube', 'texture assets/facade.png', 'add cube', 'texture builtin:none'), { renderer: { render: jest.fn() }, loadTexture });
  value(player.seek(0));
  const map = (path: string) => (player.adapter.getObject(path) as Mesh<never, MeshPhongMaterial>).material.map;
  expect(map('/obj/geo1').source.data).toBeDefined();
  expect(map('/obj/geo1').wrapS).toBe(RepeatWrapping);
  expect(map('/obj/geo1').repeat.toArray()).toEqual([2, 5]);
  expect(loadTexture).toHaveBeenCalledWith('assets/facade.png');
  expect(map('/obj/geo2').source).toBe(loaded.source);
  expect(map('/obj/geo3')).toBeNull();
  const normalMap = (path: string) => (player.adapter.getObject(path) as Mesh<never, MeshPhongMaterial>).material.normalMap;
  expect(normalMap('/obj/geo1').repeat.toArray()).toEqual([2, 5]);
  expect(normalMap('/obj/geo1').colorSpace).not.toBe(map('/obj/geo1').colorSpace);
  expect(normalMap('/obj/geo2')).toBeNull();
  player.dispose();
});

test('every builtin texture is a 64x64 RGBA tile', () => {
  const adapter = new Vim3DThreeScene();
  for (const name of BUILTIN_TEXTURES) {
    const texture = adapter.textures.get('builtin:' + name, [1, 1]);
    expect(texture.image.width).toBe(64);
    expect((texture.source.data as DataTexture['image']).data).toHaveLength(64 * 64 * 4);    const normal = (adapter.textures.getNormalMap('builtin:' + name, [1, 1]).source.data as DataTexture['image']).data;
    expect(normal).toHaveLength(64 * 64 * 4);
    for (let i = 0; i < normal.length; i += 4) expect(normal[i + 2]).toBeGreaterThanOrEqual(128);
  }
  adapter.dispose();
});

test('extruded footprints get walls, an upward roof and metre-scaled UVs', () => {
  const geometry = createExtrudeGeometry([[0, 0], [8, 0], [8, -4], [0, -4]], 12, 2);
  const position = geometry.getAttribute('position');
  expect(position.count).toBe(4 * 6 + 2 * 2 * 3);
  const ys = Array.from({ length: position.count }, (_, i) => position.getY(i));
  expect(Math.min(...ys)).toBe(2);
  expect(Math.max(...ys)).toBe(14);
  const normal = geometry.getAttribute('normal');
  for (let i = 24; i < 30; i++) expect(normal.getY(i)).toBeCloseTo(1, 6);
  for (const clockwise of [false, true]) {
    const points = [[0, 0], [8, 0], [8, -4], [0, -4]];
    const walls = createExtrudeGeometry(clockwise ? points.reverse() : points, 12, 2);
    const p = walls.getAttribute('position'), n = walls.getAttribute('normal');
    for (let i = 0; i < 24; i++) expect((p.getX(i) - 4) * n.getX(i) + (p.getZ(i) + 2) * n.getZ(i)).toBeGreaterThan(0);
    for (let i = 24; i < 30; i++) expect(n.getY(i)).toBeCloseTo(1, 6);
    for (let i = 30; i < p.count; i++) expect(n.getY(i)).toBeCloseTo(-1, 6);
  }
  expect(geometry.groups).toEqual([
    { start: 0, count: 24, materialIndex: 0 }, { start: 24, count: 6, materialIndex: 1 },
    { start: 30, count: 6, materialIndex: 0 },
  ]);
  const uv = geometry.getAttribute('uv');
  const wallU = Array.from({ length: 24 }, (_, i) => uv.getX(i)), wallV = Array.from({ length: 24 }, (_, i) => uv.getY(i));
  expect([Math.min(...wallU), Math.max(...wallU)]).toEqual([0, 2]);
  expect([Math.min(...wallV), Math.max(...wallV)]).toEqual([0.5, 3.5]);
  const mesh = createMeshGeometry([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2], [0, 0, 1, 0, 0, 1], undefined, true);
  expect(Array.from(mesh.getIndex().array)).toEqual([0, 1, 2]);
  expect(mesh.getAttribute('uv').count).toBe(3);
});

test('a concave extrusion has two oppositely oriented faces at each geometric edge', () => {
  const geometry = createExtrudeGeometry([[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3], [0, 0]], 2, -1);
  const position = geometry.getAttribute('position');
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].join(',');
  const directed = new Map<string, number>();
  for (let i = 0; i < position.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const edge = key(i + j) + '/' + key(i + (j + 1) % 3);
      directed.set(edge, (directed.get(edge) ?? 0) + 1);
    }
  }
  expect(directed.size).toBeGreaterThan(0);
  for (const [edge, count] of directed) {
    expect(count).toBe(1);
    expect(directed.get(edge.split('/').reverse().join('/'))).toBe(1);
  }
  geometry.dispose();
});

test('meshes default to flat normals and planar metre UVs', () => {
  const quad = [0, 0, 0, 4, 0, 0, 4, 4, 0, 0, 4, 1];
  const flat = createMeshGeometry(quad, [0, 1, 2, 0, 2, 3]);
  expect(flat.getIndex()).toBeNull();
  expect(flat.getAttribute('position').count).toBe(6);
  const n = flat.getAttribute('normal');
  expect(n.getX(0)).toBeCloseTo(0, 6);
  expect(n.getY(0)).toBeCloseTo(0, 6);
  expect(n.getZ(0)).toBeCloseTo(1, 6);
  expect(n.getZ(3)).toBeLessThan(1);
  const uv = flat.getAttribute('uv');
  expect([uv.getX(1), uv.getY(1), uv.getX(2), uv.getY(2)]).toEqual([1, 0, 1, 1]);
  const smooth = createMeshGeometry(quad, [0, 1, 2, 0, 2, 3], undefined, undefined, true);
  const sn = smooth.getAttribute('normal');
  expect([sn.getX(0), sn.getY(0), sn.getZ(0)]).toEqual([sn.getX(3), sn.getY(3), sn.getZ(3)]);
  expect(sn.getZ(0)).toBeLessThan(1);
  const cube = createMeshGeometry([0, 0, 0, 4, 0, 0, 4, 4, 0, 4, 4, -4], [0, 1, 2, 1, 3, 2], undefined, undefined, true);
  const cu = cube.getAttribute('uv');
  expect([cu.getX(2), cu.getY(2), cu.getY(5)]).toEqual([1, 1, 1]);
  expect(cu.getX(5)).toBeCloseTo(0, 6);
  expect(createMeshGeometry(quad, [0, 1, 2, 0, 2, 3], [0, 0, 1, 0, 1, 1, 0, 1], undefined, true).getIndex()?.count).toBe(6);
  const given = createMeshGeometry([0, 0, 0, 1, 0, 0, 0, 1, 0], undefined, undefined, [0, 1, 0, 0, 1, 0, 0, 1, 0]);
  expect(given.getAttribute('normal').getY(0)).toBe(1);
});

test('procedural extrude and mesh descriptors render and are reused while unchanged', () => {
  const player = new Vim3DPlayer(compiled('add geo', 'name city', 'texture builtin:brick',
    'node /geo/b geo:extrude', 'set footprint [[0,0],[10,0],[10,-8],[0,-8]]', 'set height 24', 'set roof builtin:concrete',
    'node /geo/m geo:mesh', 'set positions [0,0,0,1,0,0,0,1,0]',
    'node /geo/all geo:merge', 'connect /geo/b/geometry /geo/all/a', 'connect /geo/m/geometry /geo/all/b',
    'connect /geo/all/geometry /obj/city/geometry'), { renderer: { render: jest.fn() } });
  value(player.seek(0));
  const root = player.adapter.getObject('/obj/city') as Group;
  const [building, triangle] = root.children[0].children as Mesh<never, MeshPhongMaterial>[];
  const [walls, roof] = building.material as unknown as MeshPhongMaterial[];
  expect(building.geometry.getAttribute('position').count).toBe(36);
  expect(triangle.geometry.getAttribute('position').count).toBe(3);
  expect(walls.map.source).toBe(player.adapter.textures.get('builtin:brick', [1, 1]).source);
  expect(roof.map.source).toBe(player.adapter.textures.get('builtin:concrete', [1, 1]).source);
  const plain = new Vim3DPlayer(compiled('add geo', 'name slab', 'texture builtin:asphalt', 'node /geo/s geo:extrude',
    'set footprint [[0,0],[10,0],[10,-8]]', 'connect /geo/s/geometry /obj/slab/geometry'), { renderer: { render: jest.fn() } });
  value(plain.seek(0));
  const slab = (plain.adapter.getObject('/obj/slab') as Group).children[0] as Mesh<never, MeshPhongMaterial[]>;
  expect(slab.material[1].map.source).toBe(slab.material[0].map.source);
  plain.dispose();
  expect(building.castShadow && building.receiveShadow).toBe(true);
  value(player.seek(1));
  expect((root.children[0].children[0] as Mesh)).toBe(building);
  player.dispose();
});

test('geo:stack renders wall materials, slab lines, setback ledges and only one cap', () => {
  const player = new Vim3DPlayer(compiled('add geo', 'name tower', 'texture builtin:brick',
    'node /geo/tower geo:stack', 'set footprint [[0,0],[8,0],[8,4],[0,4]]', 'set base 2',
    'set storeys [{"height":3},{"height":4,"inset":1,"material":"builtin:stone"},{"height":2}]',
    'set roof builtin:concrete', 'connect /geo/tower/geometry /obj/tower/geometry'), { renderer: { render: jest.fn() } });
  value(player.seek(0));
  const root = player.adapter.getObject('/obj/tower') as Group;
  const stack = root.children[0];
  const mesh = stack.children[0] as Mesh<BufferGeometry, MeshPhongMaterial[]>;
  const slabs = stack.children[1] as LineSegments;
  expect(slabs).toBeInstanceOf(LineSegments);
  const linePositions = slabs.geometry.getAttribute('position');
  expect(linePositions.count).toBe(16);
  expect(Array.from({ length: 16 }, (_, i) => linePositions.getY(i))).toEqual([...Array(8).fill(5), ...Array(8).fill(9)]);
  expect(mesh.geometry.groups.map(({ count, materialIndex }) => [count, materialIndex])).toEqual([
    [48, 0], [24, 1], [24, 0], [6, 2],
  ]);
  const positions = mesh.geometry.getAttribute('position'), normals = mesh.geometry.getAttribute('normal');
  expect([positions.getY(0), positions.getY(24), positions.getY(96)]).toEqual([2, 5, 11]);
  expect([normals.getZ(0), normals.getY(24), normals.getY(96)]).toEqual([-1, 1, 1]);
  const uvs = mesh.geometry.getAttribute('uv');
  expect([uvs.getY(0), uvs.getY(48)]).toEqual([0.5, 1.25]);
  for (const [i, asset] of ['brick', 'stone', 'concrete'].entries()) {
    expect(mesh.material[i].map.source).toBe(player.adapter.textures.get('builtin:' + asset, [1, 1]).source);
  }
  value(player.seek(1));
  expect(root.children[0]).toBe(stack);
  player.dispose();
});

test('the sun casts shadows framed on the scene bounds', () => {
  const shadowMap = { enabled: false, type: 0 };
  const player = new Vim3DPlayer(compiled('world origin 37.779488 -122.417547 16', 'world datetime 2026-06-21T12:00:00-07:00',
    'add cube', 'scale 2 2 2', 'position 100 0 -50'), { renderer: { render: jest.fn(), shadowMap } as never });
  value(player.seek(0));
  expect(shadowMap.enabled).toBe(true);
  const { sun } = player.adapter.world;
  expect(sun.castShadow).toBe(true);
  expect(sun.target.position.toArray()).toEqual([110, 10, -40]);
  expect(sun.shadow.camera.right).toBeCloseTo(Math.sqrt(3) * 10, 4);
  expect(sun.position.clone().sub(sun.target.position).normalize().y).toBeGreaterThan(0.9);
  const off = { enabled: false, type: 0 };
  const enabled = { enabled: true, type: 0 };
  const quiet = new Vim3DPlayer(compiled('add cube'), { renderer: { render: jest.fn(), shadowMap: enabled } as never, shadows: false });
  expect(quiet.adapter.world.sun.castShadow).toBe(false);
  quiet.dispose();
  player.dispose();
});
