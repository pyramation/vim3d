import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileScene, evaluateFrame, sampleNoise2D, type ContextValue, type Result } from '@vim3d/core';
import { BoxGeometry, BufferGeometry, Group, Line, type LineBasicMaterial, Mesh, MeshPhongMaterial, Points,
  type PointsMaterial, Raycaster, SphereGeometry, Vector3 } from 'three';
import { Vim3DPlayer, Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compiled = (text: string) => value(compileScene({ path: 'memory', text }));
const path = '/obj/geo1';
const procedural = [
  'add geo', 'position 4 0 0', 'diffuse 1 0.25 0.5 0.75',
  'node /geo/box geo:box', 'set width 2', 'set height 3', 'set depth 4',
  'node /geo/sphere geo:sphere', 'set radius 1.5', 'set segments 24',
  'node /geo/move geo:transform', 'node /geo/together geo:merge',
  'connect /geo/sphere/geometry /geo/move/geometry',
  'add channel', 'expr /ch/ch1 "$F + 2"',
  'connect /ch/ch1 /geo/move/tx', 'expr /geo/move/sy "0.5"',
  'connect /geo/box/geometry /geo/together/a', 'connect /geo/move/geometry /geo/together/b',
  'connect /geo/together/geometry /obj/geo1/geometry',
].join('\n');

test('plays a compiled merge of a box and an animated, scaled sphere', () => {
  const renderer = { render: jest.fn() };
  const player = new Vim3DPlayer(compiled(procedural), { renderer });
  const snapshot = value(player.seek(0));
  const root = player.adapter.getObject(path) as Group;
  expect(root).toBeInstanceOf(Group);
  expect(root.matrix.elements).toEqual(snapshot.objects.find(object => object.path === path).worldMatrix);
  const [box, moved] = root.children[0].children as [Mesh<BoxGeometry, MeshPhongMaterial>, Group];
  const sphere = moved.children[0] as Mesh<SphereGeometry, MeshPhongMaterial>;
  expect(box.geometry).toBeInstanceOf(BoxGeometry);
  expect(box.geometry.parameters).toMatchObject({ width: 2, height: 3, depth: 4 });
  expect(sphere.geometry).toBeInstanceOf(SphereGeometry);
  expect(sphere.geometry.parameters).toMatchObject({ radius: 1.5, widthSegments: 24 });
  expect(moved.scale.toArray()).toEqual([1, 0.5, 1]);
  expect(sphere.material).toBe(box.material);
  expect([...box.material.color.toArray(), box.material.opacity]).toEqual(
    snapshot.objects.find(object => object.path === path).material.diffuse);
  expect(box.material.transparent).toBe(true);
  expect(sphere.getWorldPosition(new Vector3()).toArray()).toEqual([6, 0, 0]);

  const geometry = sphere.geometry;
  const dispose = jest.spyOn(geometry, 'dispose');
  value(player.seek(3));
  expect(player.adapter.getObject(path)).toBe(root);
  expect(moved.children[0]).toBe(sphere);
  expect(sphere.geometry).toBe(geometry);
  expect(sphere.getWorldPosition(new Vector3()).toArray()).toEqual([9, 0, 0]);
  expect(renderer.render).toHaveBeenCalledTimes(2);
  expect(dispose).not.toHaveBeenCalled();
  player.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test('renders framed copies and clears rotation when an unframed copy reuses the group', () => {
  const sample = { position: [2, 3, 4], tangent: [0, 1, 1], up: [0, 1, 0], scale: [2, 1, 3] };
  const frame = (point: object, orient = 'full') => value(evaluateFrame(compiled([
    'add geo', 'position 1 0 0',
    'node /geo/block geo:box', 'node /geo/copies geo:copy',
    'set orient ' + orient, 'set points ' + JSON.stringify([point, [7, 8, 9]]),
    'connect /geo/block/geometry /geo/copies/geometry', 'connect /geo/copies/geometry /obj/geo1/geometry',
  ].join('\n')), 0));
  const adapter = new Vim3DThreeScene();
  const firstFrame = frame(sample);
  expect(firstFrame.objects.find(object => object.path === path).proceduralGeometry).toMatchObject({
    kind: 'merge', geometries: [expect.objectContaining({ kind: 'transform' }), expect.objectContaining({ kind: 'transform' })],
  });
  adapter.applyFrameSnapshot(firstFrame);
  const root = adapter.getObject(path) as Group;
  const [first, second] = root.children[0].children as [Group, Group];
  expect(first.children[0]).toBeInstanceOf(Mesh);
  expect(first.getWorldPosition(new Vector3()).toArray()).toEqual([3, 3, 4]);
  expect(first.scale.toArray()).toEqual([2, 1, 3]);
  expect(second.position.toArray()).toEqual([7, 8, 9]);
  const axis = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(first.quaternion);
  expect(axis(1, 0, 0).distanceTo(new Vector3(0, 1, 1).normalize())).toBeLessThan(1e-12);
  expect(axis(0, 0, 1).distanceTo(new Vector3(-1, 0, 0))).toBeLessThan(1e-12);

  adapter.applyFrameSnapshot(frame(sample, 'horizontal'));
  expect(axis(0, 1, 0).distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-12);
  expect(axis(1, 0, 0).distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-12);
  adapter.applyFrameSnapshot(frame([4, 5, 6]));
  expect(root.children[0].children[0]).toBe(first);
  expect(first.position.toArray()).toEqual([4, 5, 6]);
  expect([first.rotation.x, first.rotation.y, first.rotation.z]).toEqual([0, 0, 0]);
  expect(first.scale.toArray()).toEqual([1, 1, 1]);
  adapter.dispose();
});

test('prefers procedural geometry and releases replaced meshes and shared material exactly once', () => {
  const adapter = new Vim3DThreeScene();
  const regular = value(evaluateFrame(compiled('add cube'), 0));
  const apply = (proceduralGeometry: ContextValue) => adapter.applyFrameSnapshot({
    ...regular, objects: regular.objects.map(object => object.path === path ? { ...object, proceduralGeometry } : object),
  });
  adapter.applyFrameSnapshot(regular);
  const initial = adapter.getObject(path) as Mesh;
  const initialDispose = jest.spyOn(initial.geometry, 'dispose');
  apply({ primitive: 'box', args: [1, 2, 3] });
  const root = adapter.getObject(path);
  expect(root).toBeInstanceOf(Group);
  expect(initialDispose).toHaveBeenCalledTimes(1);
  const mesh = root.children[0] as Mesh<BoxGeometry, MeshPhongMaterial>;
  const firstDispose = jest.spyOn(mesh.geometry, 'dispose');
  const materialDispose = jest.spyOn(mesh.material, 'dispose');
  apply({ kind: 'merge', geometries: [
    { primitive: 'box', args: [4, 5, 6] }, { primitive: 'sphere', args: [2, 2, 16] },
  ] });
  expect(firstDispose).toHaveBeenCalledTimes(1);
  expect(materialDispose).not.toHaveBeenCalled();
  const childDisposals = root.children[0].children.map(child => jest.spyOn((child as Mesh).geometry, 'dispose'));
  adapter.applyFrameSnapshot(regular);
  expect(adapter.getObject(path)).toBeInstanceOf(Mesh);
  expect(root.parent).toBeNull();
  expect(materialDispose).toHaveBeenCalledTimes(1);
  for (const dispose of childDisposals) expect(dispose).toHaveBeenCalledTimes(1);

  apply({ primitive: 'box', args: [1, 2, 3] });
  const removed = adapter.getObject(path).children[0] as Mesh<BoxGeometry, MeshPhongMaterial>;
  const removedGeometry = jest.spyOn(removed.geometry, 'dispose');
  const removedMaterial = jest.spyOn(removed.material, 'dispose');
  adapter.applyFrameSnapshot({ ...regular, objects: [] });
  adapter.dispose();
  expect(removedGeometry).toHaveBeenCalledTimes(1);
  expect(removedMaterial).toHaveBeenCalledTimes(1);
});

test('ignores malformed and empty branches without discarding valid siblings', () => {
  const adapter = new Vim3DThreeScene();
  const snapshot = value(evaluateFrame(compiled('add geo'), 0));
  const proceduralGeometry = { kind: 'merge', geometries: [
    null, { primitive: 'no-such-shape' }, { primitive: 'sphere', args: [1, 1, Infinity] },
    { kind: 'transform', translate: [0, 0, 0], scale: [1, 1, 1], geometry: null },
    { primitive: 'box', args: [1, 1, 1] },
  ] };
  adapter.applyFrameSnapshot({ ...snapshot, objects: snapshot.objects.map(object =>
    object.path === path ? { ...object, proceduralGeometry } : object) });
  const [empty, box] = adapter.getObject(path).children[0].children;
  expect(empty).toBeInstanceOf(Group);
  expect(empty.children).toHaveLength(0);
  expect(box).toBeInstanceOf(Mesh);
  expect(adapter.getObject(path).children[0].children).toHaveLength(2);
  adapter.dispose();
});

test('cuts two oriented window openings into an extruded wall and reuses the static result', () => {
  const text = readFileSync(resolve(__dirname, '../../../../docs/examples/window-cutouts.vim3d'), 'utf8');
  const scene = compiled(text);
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const facade = adapter.getObject('/obj/facade');
  expect(facade.children).toHaveLength(1);
  const mesh = facade.children[0] as Mesh;
  const hits = (x: number, y: number) => new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1))
    .intersectObject(facade, true);
  expect(hits(-2, 2.3)).toHaveLength(0);
  expect(hits(2, 2.3)).toHaveLength(0);
  expect(hits(0, 2.3)).not.toHaveLength(0);
  expect(hits(-2, 1)).not.toHaveLength(0);
  const jamb = new Raycaster(new Vector3(-2, 2.3, 0), new Vector3(1, 0, 0)).intersectObject(facade, true)[0];
  expect(Math.abs(jamb.normal.z)).toBeCloseTo(Math.sin(12 * Math.PI / 180));

  const dispose = jest.spyOn(mesh.geometry, 'dispose');
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  expect(facade.children[0]).toBe(mesh);
  expect(dispose).not.toHaveBeenCalled();

  const animated = compiled(text.replace('expr /geo/right/tx "2"', 'expr /geo/right/tx "2 - 3.3 * $F"'));
  adapter.applyFrameSnapshot(value(evaluateFrame(animated, 1)));
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(hits(2, 2.3)).not.toHaveLength(0);
  expect(hits(-1.3, 2.3)).toHaveLength(0);
  adapter.dispose();
});

test.each([false, true])('preserves the wall above overlapping floor-aligned doorways (reversed: %s)', reverse => {
  const scene = compiled([
    'node /geo/wall geo:extrude', 'set footprint [[-3.5,-0.3],[3.5,-0.3],[3.5,0.3],[-3.5,0.3]]', 'set height 4',
    ...[[-0.15, 1, 2], [0.15, 1.25, 1.6]].flatMap(([x, width, depth], i) => [
      `node /geo/box${i} geo:box`, `set width ${width}`, 'set height 1.4', `set depth ${depth}`,
      `node /geo/door${i} geo:transform`, `connect /geo/box${i}/geometry /geo/door${i}/geometry`,
      `expr /geo/door${i}/tx "${x}"`, `expr /geo/door${i}/ty "0.7"`,
    ]),
    'node /geo/doors geo:merge',
    `connect /geo/door${reverse ? 1 : 0}/geometry /geo/doors/a`,
    `connect /geo/door${reverse ? 0 : 1}/geometry /geo/doors/b`,
    'node /geo/cut geo:difference', 'connect /geo/wall/geometry /geo/cut/base', 'connect /geo/doors/geometry /geo/cut/cutters',
    'add geo', 'name wall', 'connect /geo/cut/geometry /obj/wall/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const wall = adapter.getObject('/obj/wall');
  const hits = (y: number) => new Raycaster(new Vector3(0.35, y, 5), new Vector3(0, 0, -1)).intersectObject(wall, true);
  expect(hits(0.8)).toHaveLength(0);
  expect(hits(1.63)[0]?.point.z).toBeCloseTo(0.3);
  adapter.dispose();
});

test('renders indexed terrain with normals, a draped line and a draped marker', () => {
  const scene = compiled([
    'node /geo/hill geo:heightfield',
    'set grid {"columns":3,"rows":3,"origin":[0,0],"spacing":[1,1],"heights":[0,0,0,0,8,0,0,0,0]}',
    'node /geo/trail geo:drape',
    'set feature {"kind":"curve","vertices":[[0,0,1],[2,0,1]]}',
    'connect /geo/hill/heightfield /geo/trail/heightfield',
    'node /geo/marker geo:drape',
    'set feature {"kind":"point","position":[1,0,1]}',
    'connect /geo/hill/heightfield /geo/marker/heightfield',
    'add geo', 'name hill', 'connect /geo/hill/geometry /obj/hill/geometry',
    'add geo', 'name trail', 'diffuse 1 0.5 0.25 1', 'connect /geo/trail/geometry /obj/trail/geometry',
    'add geo', 'name marker', 'connect /geo/marker/geometry /obj/marker/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const [hill] = adapter.getObject('/obj/hill').children as Mesh[];
  expect(hill.geometry.index.count).toBe(24);
  expect(hill.geometry.getAttribute('position').count).toBe(9);
  expect(hill.geometry.getAttribute('normal').getY(4)).toBe(1);
  const [trail] = adapter.getObject('/obj/trail').children as Line[];
  expect(trail).toBeInstanceOf(Line);
  expect(Array.from(trail.geometry.getAttribute('position').array)).toEqual([0, 0, 1, 1, 8, 1, 2, 0, 1]);
  const [marker] = adapter.getObject('/obj/marker').children as Points[];
  expect(marker).toBeInstanceOf(Points);
  expect(Array.from(marker.geometry.getAttribute('position').array)).toEqual([1, 8, 1]);
  const dispose = jest.spyOn(trail.geometry, 'dispose');
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  expect(dispose).not.toHaveBeenCalled();
  adapter.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test('renders the sampled positions from geo:resample as points', () => {
  const scene = compiled([
    'node /geo/sample geo:resample',
    'set curve {"kind":"curve","vertices":[[0,0,0],[2,0,0],[2,0,6]]}',
    'set count 4',
    'add geo', 'name markers', 'connect /geo/sample/geometry /obj/markers/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const [markers] = adapter.getObject('/obj/markers').children as Points[];
  expect(markers).toBeInstanceOf(Points);
  expect(Array.from(markers.geometry.getAttribute('position').array)).toEqual([0, 0, 0, 2, 0, 0, 2, 0, 2, 2, 0, 4, 2, 0, 6]);
  adapter.dispose();
});

test('adds authored emission to unlit curves and procedural points without changing opacity', () => {
  const scene = compiled([
    'add circle 1', 'diffuse 0.25 0.5 0.75 0.5', 'emission 0.5 0.25 0.5 1',
    'node /geo/sample geo:resample',
    'set curve {"kind":"curve","vertices":[[0,0,0],[2,0,0]]}', 'set count 2',
    'add geo', 'name markers', 'diffuse 0.25 0.5 0.75 0.5', 'emission 0.5 0.25 0.5 1',
    'connect /geo/sample/geometry /obj/markers/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const curve = adapter.getObject('/obj/geo1') as Line<BufferGeometry, LineBasicMaterial>;
  const [points] = adapter.getObject('/obj/markers').children as Points<BufferGeometry, PointsMaterial>[];
  const materialValues = [curve, points].map(({ material }) => {
    const { color, opacity } = material;
    return [...color.toArray(), opacity];
  });
  expect(materialValues).toEqual([[0.75, 0.75, 1.25, 0.5], [0.75, 0.75, 1.25, 0.5]]);
  adapter.dispose();
});

test('terrain bounds ignore NoData sentinel heights and other unreferenced vertices', () => {
  const scene = compiled([
    'node /geo/hill geo:heightfield',
    'set grid {"columns":3,"rows":2,"origin":[0,0],"spacing":[1,1],"heights":[0,0,9000,-9999,0,-9999],'
      + '"noData":[false,false,false,true,false,true]}',
    'add geo', 'name hill', 'connect /geo/hill/geometry /obj/hill/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const box = adapter.bounds();
  expect(box.min.toArray()).toEqual([0, 0, 0]);
  expect(box.max.toArray()).toEqual([1, 0, 1]);
  adapter.dispose();
});

test('renders a geo:sweep as one indexed mesh with normals and UVs', () => {
  const scene = compiled([
    'add geo', 'name rail',
    'node /geo/rail geo:sweep',
    'set path [[0,0,0],[0,0,4],[1,1,5]]',
    'set profile [[-0.2,-0.1],[0.2,-0.1],[0.2,0.1],[-0.2,0.1]]',
    'connect /geo/rail/geometry /obj/rail/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const object = adapter.getObject('/obj/rail');
  expect(object.children).toHaveLength(1);
  const [rail] = object.children as Mesh[];
  expect(rail).toBeInstanceOf(Mesh);
  expect(rail.geometry.index.count).toBe(48);
  expect(rail.geometry.getAttribute('position').count).toBe(15);
  expect(rail.geometry.getAttribute('normal').count).toBe(15);
  expect(rail.geometry.getAttribute('uv').count).toBe(15);
  adapter.dispose();
});

test('rebasing a projected survey preserves sub-metre terrain and drape coordinates in Three.js', () => {
  const [easting0, northing0] = [500000, 5000000];
  const toXZ = (easting: number, northing: number) => [easting - easting0, northing0 - northing];
  const origin = toXZ(500000, 5000000);
  const [x, z] = toXZ(500000.25, 4999999.75);
  const scene = compiled([
    'node /geo/hill geo:heightfield',
    'set grid ' + JSON.stringify({ columns: 2, rows: 2, origin, spacing: [0.25, 0.25], heights: [0, 0, 2, 2] }),
    'add geo', 'name hill', 'connect /geo/hill/geometry /obj/hill/geometry',
    'node /geo/trail geo:drape',
    'set feature ' + JSON.stringify({ kind: 'curve', vertices: [[x, 0, 0], [x, 0, z]] }),
    'connect /geo/hill/heightfield /geo/trail/heightfield',
    'add geo', 'name trail', 'connect /geo/trail/geometry /obj/trail/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const [hill] = adapter.getObject('/obj/hill').children as Mesh[];
  const positions = hill.geometry.getAttribute('position');
  expect(positions.getZ(2) - positions.getZ(0)).toBe(0.25);
  const [trail] = adapter.getObject('/obj/trail').children as Line[];
  expect(Array.from(trail.geometry.getAttribute('position').array)).toEqual([0.25, 0, 0, 0.25, 2, 0.25]);
  adapter.dispose();
});

test('renders a noise-displaced mesh with normals recomputed from the displaced triangle', () => {
  const vertices = [0.31, 0, 0.72, -0.27, 0, 1.17, 2.61, 0, -0.63];
  const options = { seed: 571, frequency: 0.27, amplitude: 4.2 };
  const scene = compiled([
    'add geo', 'node /geo/mesh geo:mesh', `set positions ${JSON.stringify(vertices)}`,
    'set indices [0,1,2]', 'set uvs [0,0,0,1,1,0]', 'set smooth true', 'set normals [0,1,0,0,1,0,0,1,0]',
    'node /geo/noise geo:noise', ...Object.entries(options).map(([name, setting]) => `set ${name} ${setting}`),
    'connect /geo/mesh/geometry /geo/noise/geometry', 'connect /geo/noise/geometry /obj/geo1/geometry',
  ].join('\n'));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const { geometry } = adapter.getObject(path).children[0] as Mesh;
  expect(geometry).toBeInstanceOf(BufferGeometry);
  expect(Array.from(geometry.getIndex().array)).toEqual([0, 1, 2]);
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
  for (let i = 0; i < 3; i++) {
    const [x, , z] = vertices.slice(i * 3, i * 3 + 3);
    expect(positions.getX(i)).toBe(Math.fround(x));
    expect(positions.getY(i)).toBe(Math.fround(sampleNoise2D(x, z, options)));
    expect(positions.getZ(i)).toBe(Math.fround(z));
  }
  const [a, b, c] = [0, 1, 2].map(index => new Vector3().fromBufferAttribute(positions, index));
  const normal = b.sub(a).cross(c.sub(a)).normalize();
  expect(Math.hypot(normal.x, normal.z)).toBeGreaterThan(0.01);
  for (let i = 0; i < 3; i++) {
    const actual = new Vector3().fromBufferAttribute(normals, i);
    expect(actual.distanceTo(normal)).toBeLessThan(1e-6);
  }
  adapter.dispose();
});

test('a mesh that carries images is drawn with them: its colours, its relief and its roughness', () => {
  const { DataTexture, DoubleSide, NoColorSpace, RepeatWrapping, SRGBColorSpace } = jest.requireActual('three') as typeof import('three');
  const adapter = new Vim3DThreeScene();
  const regular = value(evaluateFrame(compiled('add cube\nroughness 0.4'), 0));
  const apply = (proceduralGeometry: unknown) => adapter.applyFrameSnapshot({
    ...regular, objects: regular.objects.map(object => object.path === path ? { ...object, proceduralGeometry: proceduralGeometry as ContextValue } : object),
  });
  const image = (r: number, g: number, b: number) => ({ width: 2, height: 2, pixels: Array.from({ length: 4 }, () => [r, g, b, 255]).flat(), repeat: true });
  const mesh = {
    primitive: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], colors: [1, 1, 1, 1, 1, 1, 1, 1, 1], uvs: [0, 0, 3, 0, 0, 3],
    image: image(200, 100, 50), normalImage: image(128, 128, 255), roughnessImage: image(64, 64, 64),
  };
  type Drawn = { map: InstanceType<typeof DataTexture>; normalMap: InstanceType<typeof DataTexture> | null; roughnessMap: InstanceType<typeof DataTexture> | null; roughness: number; side: number };
  const material = () => (adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).material as unknown as Drawn;
  apply(mesh);
  const drawn = material();
  expect(drawn.map).toBeInstanceOf(DataTexture);
  expect([drawn.map.colorSpace, drawn.map.wrapS, drawn.side]).toEqual([SRGBColorSpace, RepeatWrapping, DoubleSide]);
  // Relief and roughness are numbers, not colours, and repeat as the colours do.
  expect([drawn.normalMap!.colorSpace, drawn.normalMap!.wrapT, drawn.roughnessMap!.colorSpace]).toEqual([NoColorSpace, RepeatWrapping, NoColorSpace]);
  expect(Array.from(drawn.roughnessMap!.image.data as Uint8Array).slice(0, 4)).toEqual([64, 64, 64, 255]);
  // The image is the roughness: the object's own number does not scale it.
  expect(drawn.roughness).toBe(1);
  // The same images again are the same textures; a mesh with colours alone has none of them.
  apply({ ...mesh, positions: [0, 0, 0, 2, 0, 0, 0, 2, 0] });
  expect([material().map, material().normalMap, material().roughnessMap]).toEqual([drawn.map, drawn.normalMap, drawn.roughnessMap]);
  apply({ ...mesh, normalImage: undefined, roughnessImage: undefined, image: image(1, 2, 3) });
  expect([material().normalMap, material().roughnessMap, material().roughness]).toEqual([null, null, 0.4]);
  // One roughness for the whole mesh stands in place of the object's own, where there is no image of it.
  apply({ ...mesh, roughnessImage: undefined, image: image(4, 5, 6), roughness: 0.07 });
  expect([material().roughnessMap, material().roughness]).toEqual([null, 0.07]);
  // An image of the wrong size is left out, and the rest is drawn.
  apply({ ...mesh, image: image(9, 9, 9), normalImage: { width: 3, height: 3, pixels: [0, 0, 0, 0] } });
  expect(material().normalMap).toBeNull();
  expect(material().roughnessMap).not.toBeNull();
  adapter.dispose();
});

test('a mesh marked for the sky is drawn there: by its image, behind everything, casting no shadow', () => {
  const { Color, DataTexture, PerspectiveCamera, Scene, ShaderMaterial } = jest.requireActual('three') as typeof import('three');
  const adapter = new Vim3DThreeScene();
  const regular = value(evaluateFrame(compiled('add cube'), 0));
  const apply = (proceduralGeometry: unknown) => adapter.applyFrameSnapshot({
    ...regular, objects: regular.objects.map(object => object.path === path ? { ...object, proceduralGeometry: proceduralGeometry as ContextValue } : object),
  });
  const image = { width: 2, height: 2, pixels: Array.from({ length: 4 }, () => [250, 250, 250, 128]).flat(), repeat: true };
  const sheet = { primitive: 'mesh', positions: [-9, 5, -9, 9, 5, -9, 9, 5, 9], indices: [0, 1, 2], colors: [1, 1, 1, 1, 1, 1, 1, 1, 1], uvs: [0, 0, 1, 0, 1, 1], image, sky: true, opacity: 0.5 };
  apply(sheet);
  const cloud = adapter.getObject(path).children[0] as InstanceType<typeof Mesh>, material = cloud.material as InstanceType<typeof ShaderMaterial>;
  expect(material).toBeInstanceOf(ShaderMaterial);
  expect([cloud.castShadow, cloud.receiveShadow, cloud.frustumCulled, material.transparent, material.depthWrite]).toEqual([false, false, false, true, false]);
  expect(cloud.renderOrder).toBeLessThan(-1e6);
  // Its image is sent as it is, and repeats.
  const map = material.uniforms.map.value as InstanceType<typeof DataTexture>;
  expect(Array.from(map.image.data as Uint8Array).slice(0, 4)).toEqual([250, 250, 250, 128]);
  // When it is drawn it takes the sky's light and the scene's way of writing colours; with neither it is white.
  const scene = new Scene(), camera = new PerspectiveCamera();
  const draw = cloud.onBeforeRender as unknown as (renderer: unknown, scene: unknown, camera: unknown) => void;
  draw(null, scene, camera);
  expect([(material.uniforms.light.value as InstanceType<typeof Color>).getHex(), material.uniforms.opacity.value, material.uniforms.transformSky.value]).toEqual([0xffffff, 0.5, false]);
  scene.userData.vim3dSky = { light: new Color(1, 0.5, 0.25), transform: true };
  draw(null, scene, camera);
  expect([(material.uniforms.light.value as InstanceType<typeof Color>).toArray(), material.uniforms.transformSky.value]).toEqual([[1, 0.5, 0.25], true]);
  // The scene itself keeps that light: white by day here, since the scene has no world.
  expect((adapter.scene.userData.vim3dSky as { light: InstanceType<typeof Color> }).light.getHex()).toBe(0xffffff);
  // Toward the horizon it thins to nothing, unless it says what it is there.
  expect((material.uniforms.horizon.value as { toArray(): number[] }).toArray()).toEqual([0, 0, 0, 0]);
  apply({ ...sheet, horizon: [0.6, 0.62, 0.65, 0.9] });
  const held = adapter.getObject(path).children[0] as InstanceType<typeof Mesh>;
  expect(held).not.toBe(cloud);
  (held.onBeforeRender as unknown as typeof draw)(null, scene, camera);
  expect((material.uniforms.horizon.value as { toArray(): number[] }).toArray()).toEqual([0.6, 0.62, 0.65, 0.9]);
  expect(held.userData.skyHorizon).toEqual([0.6, 0.62, 0.65, 0.9]);
  // One that is not four numbers from 0 to 1 is none.
  apply({ ...sheet, horizon: [0.6, 0.62, 2] });
  expect((adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).userData.skyHorizon).toEqual([0, 0, 0, 0]);
  apply(sheet);
  const again = adapter.getObject(path).children[0] as InstanceType<typeof Mesh>;
  (again.onBeforeRender as unknown as typeof draw)(null, scene, camera);
  expect((material.uniforms.horizon.value as { toArray(): number[] }).toArray()).toEqual([0, 0, 0, 0]);
  // The same sheet again is the same object, with its own material still; slid along, it is made again with the same image.
  const cloud2 = again;
  apply(sheet);
  expect(adapter.getObject(path).children[0]).toBe(cloud2);
  expect((adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).material).toBe(material);
  apply({ ...sheet, uvs: [0.5, 0, 1.5, 0, 1.5, 1] });
  expect(adapter.getObject(path).children[0]).not.toBe(cloud2);
  expect((adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).material).toBe(material);
  // Not marked, it is an ordinary mesh with an image.
  apply({ ...sheet, sky: false });
  expect((adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).material).not.toBeInstanceOf(ShaderMaterial);
  expect((adapter.getObject(path).children[0] as InstanceType<typeof Mesh>).castShadow).toBe(true);
  adapter.dispose();
});

test('draws one mesh at many places, and changes level of detail with distance', () => {
  const { InstancedMesh, LOD, Matrix4, PerspectiveCamera } = jest.requireActual('three') as typeof import('three');
  const adapter = new Vim3DThreeScene();
  const regular = value(evaluateFrame(compiled('add cube'), 0));
  const apply = (proceduralGeometry: ContextValue) => adapter.applyFrameSnapshot({
    ...regular, objects: regular.objects.map(object => object.path === path ? { ...object, proceduralGeometry } : object),
  });
  const triangle = { primitive: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], colors: [1, 0, 0, 1, 0, 0, 1, 0, 0] };
  const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  const instances = { kind: 'instances', geometry: triangle, matrices: [...at(0), ...at(5), ...at(10)] } as unknown as ContextValue;
  apply(instances);
  const placed = adapter.getObject(path).children[0] as InstanceType<typeof InstancedMesh>;
  expect(placed).toBeInstanceOf(InstancedMesh);
  expect(placed.count).toBe(3);
  const matrix = new Matrix4();
  placed.getMatrixAt(2, matrix);
  expect(matrix.elements[12]).toBe(10);
  expect(placed.geometry.getAttribute('position').count).toBe(3);
  // The same value again keeps the same object.
  apply(instances);
  expect(adapter.getObject(path).children[0]).toBe(placed);
  // A list of places that is not whole sixteens is ignored.
  apply({ kind: 'merge', geometries: [{ kind: 'instances', geometry: triangle, matrices: [1, 2, 3] }, { primitive: 'box', args: [1, 1, 1] }] } as unknown as ContextValue);
  expect(adapter.getObject(path).children[0].children).toHaveLength(1);

  // Instances with levels of their own: the places are grouped by squares of ground `cell` wide, each group
  // changes level by its own distance, and every group draws the one geometry of a level.
  const small = { primitive: 'mesh', positions: [0, 0, 0, 0.5, 0, 0, 0, 0.5, 0], indices: [0, 1, 2], colors: [0, 1, 0, 0, 1, 0, 0, 1, 0] };
  const leveled = {
    kind: 'instances', cell: 10, matrices: [...at(1), ...at(5), ...at(42)],
    levels: [{ distance: 0, geometry: triangle }, { distance: 50, geometry: small }, { distance: 200, geometry: null }],
  } as unknown as ContextValue;
  apply(leveled);
  const grouped = adapter.getObject(path).children[0];
  expect(grouped.children).toHaveLength(2);
  const [here, there] = grouped.children as InstanceType<typeof LOD>[];
  expect([here, there].every(group => group instanceof LOD)).toBe(true);
  // A group stands at the middle of its places, and its places are written from there.
  expect([here.position.x, there.position.x]).toEqual([3, 42]);
  const whole = here.levels[0].object as InstanceType<typeof InstancedMesh>;
  expect([whole.count, (there.levels[0].object as InstanceType<typeof InstancedMesh>).count]).toEqual([2, 1]);
  whole.getMatrixAt(1, matrix);
  expect(matrix.elements[12]).toBe(2);
  expect((there.levels[0].object as InstanceType<typeof InstancedMesh>).geometry).toBe(whole.geometry);
  expect((there.levels[1].object as InstanceType<typeof InstancedMesh>).geometry).toBe((here.levels[1].object as InstanceType<typeof InstancedMesh>).geometry);
  expect(here.levels.map(level => level.distance)).toEqual([0, 50, 200]);
  expect(here.levels[2].object.children).toHaveLength(0);
  // Seen from x = 0, the near group is whole and the group 60 off is at its second level.
  const eye = new PerspectiveCamera();
  eye.position.set(-18, 0, 0);
  eye.updateMatrixWorld();
  grouped.updateMatrixWorld(true);
  for (const group of [here, there]) group.update(eye);
  expect([here, there].map(group => group.levels.findIndex(level => level.object.visible))).toEqual([0, 1]);
  apply(leveled);
  expect(adapter.getObject(path).children[0]).toBe(grouped);

  apply({ kind: 'lod', levels: [
    { distance: 0, geometry: { primitive: 'box', args: [1, 1, 1] } }, { distance: 50, geometry: { primitive: 'sphere', args: [1, 1, 8] } }, { distance: 200, geometry: null },
  ] } as unknown as ContextValue);
  const lod = adapter.getObject(path).children[0] as InstanceType<typeof LOD>;
  expect(lod).toBeInstanceOf(LOD);
  expect(lod.levels.map(level => level.distance)).toEqual([0, 50, 200]);
  expect(lod.levels[0].object).toBeInstanceOf(Mesh);
  // Past the last distance there is nothing to draw.
  expect(lod.levels[2].object.children).toHaveLength(0);
  const camera = new PerspectiveCamera();
  const shown = (distance: number) => {
    camera.position.set(0, 0, distance);
    camera.updateMatrixWorld();
    lod.updateMatrixWorld();
    lod.update(camera);
    return lod.levels.findIndex(level => level.object.visible);
  };
  expect([10, 100, 500].map(shown)).toEqual([0, 1, 2]);
  adapter.dispose();
});
