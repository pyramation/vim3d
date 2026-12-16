import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@vim3d/core';
import { patterns } from '@vim3d/patterns';
import { streets } from '@vim3d/streets';

import { toRenderScene } from '../src/export';

function render(source: string, frame = 0) {
  const compiled = compileScene({ path: 'scene.vim3d', text: source });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const snapshot = evaluateFrame(compiled.value, frame);
  if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
  return toRenderScene(compiled.value, snapshot.value);
}

const camera = 'vim3d 2\nadd camera\nname eye\nposition 0 2 8\ncamera lookat 0 0 0\nview camera eye\n';

describe('toRenderScene', () => {
  it('defaults to a host camera after round-tripping a graph with imported cameras', () => {
    const compiled = compileScene({ path: 'main.vim3d', text: 'position 1 2 3\nimport room.vim3d as Building' }, {
      readFile: () => 'position 9 8 7',
    });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const restored = fromStorageGraph(toStorageGraph(compiled.value));
    if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
    const snapshot = evaluateFrame(restored.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    expect(toRenderScene(restored.value, snapshot.value).camera?.position).toEqual([1, 2, 3]);
  });

  it('exports animated nested instances and uses the camera at the qualified path', () => {
    const files = new Map([
      ['/project/parts/wing.vim3d', 'import ../shared/room.vim3d as room'],
      ['/project/shared/room.vim3d', [
        'add camera', 'name eye', 'position 0 2 8', 'add cube', 'name roof', 'texture roof.png',
        'at 2 s roof', 'at 2 m 3 0 0',
      ].join('\n')],
    ]);
    const compiled = compileScene({ path: '/project/main.vim3d', text: [
      'import parts/wing.vim3d as left', 'm 10 0 0',
      'import parts/wing.vim3d as right', 'm -5 0 0', 'view camera /obj/right/room/eye',
    ].join('\n') }, { readFile: path => files.get(path) ?? null });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const at = (frame: number) => {
      const snapshot = evaluateFrame(compiled.value, frame);
      if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
      return toRenderScene(compiled.value, snapshot.value, { baseDir: '/project' });
    };
    const before = at(0), after = at(2);
    expect(after.camera?.position).toEqual([-5, 2, 8]);
    const meshes = (frame: typeof before) => ['left', 'right'].map(side =>
      frame.meshes.find(mesh => mesh.name === '/obj/' + side + '/room/roof')!);
    expect(meshes(after).map(mesh => mesh.positions[0] - meshes(before).find(old => old.name === mesh.name)!.positions[0]))
      .toEqual([3, 3]);
    expect(meshes(after).map(mesh => mesh.texture?.asset)).toEqual(['/project/shared/roof.png', '/project/shared/roof.png']);
  });

  it('resolves HDRI assets and exports path tracing independently of sky visibility', () => {
    const compiled = compileScene({ path: 'scene.vim3d', text: camera + [
      'world environment hdr skies/studio.hdr', 'world environment intensity 0', 'world sky off',
      'pathtrace bounces diffuse 3', 'pathtrace clamp indirect 2',
    ].join('\n') });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    const scene = toRenderScene(compiled.value, snapshot.value, { baseDir: __dirname });
    expect(scene.environment).toEqual({ kind: 'hdr', asset: join(__dirname, 'skies/studio.hdr'), intensity: 0, rotation: 0, visible: false });
    expect(scene.pathTracing).toEqual({ diffuseBounces: 3, clampIndirect: 2 });
    expect(scene.fill.c0).toEqual([0, 0, 0]);
    const nishita = render(camera + 'world environment nishita\nworld environment rotation 125\nworld environment elevation 45');
    expect(nishita.environment).toMatchObject({ kind: 'nishita', sunAzimuth: 125, sunElevation: 45, sunIntensity: 1 });
    expect(nishita.lights.some(light => light.name === '@world/sun')).toBe(false);
  });
  it('moves the Point Cloud Christmas lights and mesh colors together', () => {
    const path = join(__dirname, '../../../../docs/examples/point-cloud-christmas.vim3d');
    const compiled = compileScene({ path, text: readFileSync(path, 'utf8') },
      { readFile: file => readFileSync(resolve(dirname(path), file)) });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const at = (frame: number) => {
      const snapshot = evaluateFrame(compiled.value, frame);
      if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
      return toRenderScene(compiled.value, snapshot.value);
    };
    const before = at(0), after = at(75);
    const particles = (scene: typeof before) => scene.lights.filter(light => light.kind === 'point');
    const colorSet = (scene: typeof before) => new Set(particles(scene).map(light => light.color.join(',')));
    const tree = (scene: typeof before) => scene.meshes.find(mesh => mesh.name === '/obj/fir');
    expect(particles(before)).toHaveLength(32);
    expect(particles(after)).toHaveLength(32);
    expect(colorSet(before).size).toBe(3);
    expect(particles(before)[0].position).not.toEqual(particles(after)[0].position);
    expect(tree(before)?.positions).toEqual(tree(after)?.positions);
    expect(tree(before)?.colors).toBeDefined();
    expect(tree(before)?.colors).not.toEqual(tree(after)?.colors);
  });

  it('sends the images a mesh carries, each once, and names them in its textures', () => {
    const text = camera + [
      'node /geo/a geo:pattern', 'set kind brick', 'set resolution 8', 'add geo', 'name wall', 'roughness 0.8', 'connect /geo/a/geometry /obj/wall/geometry',
      'node /geo/b geo:pattern', 'set kind brick', 'set resolution 8', 'set width 5', 'add geo', 'name floor', 'roughness 0.3', 'connect /geo/b/geometry /obj/floor/geometry',
      'node /geo/c geo:pattern', 'set definition {"color": "#336699", "alpha": "step(0.5, @u)"}', 'set resolution 4', 'add geo', 'name leaf', 'roughness 0.3',
      'connect /geo/c/geometry /obj/leaf/geometry',
      'add cube', 'name plain', 'texture builtin:brick',
    ].join('\n');
    const compiled = compileScene({ path: 'scene.vim3d', text }, { contexts: patterns() });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    const scene = toRenderScene(compiled.value, snapshot.value);
    const mesh = (name: string) => scene.meshes.find(one => one.name === '/obj/' + name)!;
    // Two meshes of one pattern share its three images; the third pattern has colours only.
    expect(scene.images).toHaveLength(4);
    const [wall, floor, leaf] = [mesh('wall'), mesh('floor'), mesh('leaf')];
    expect([wall.texture, wall.normalMap, wall.roughnessMap]).toEqual([floor.texture, floor.normalMap, floor.roughnessMap]);
    expect(new Set([wall.texture!.asset, wall.normalMap!.asset, wall.roughnessMap!.asset, leaf.texture!.asset])).toEqual(new Set(['image:0', 'image:1', 'image:2', 'image:3']));
    // An image is its bytes, row by row from the bottom.
    const sent = scene.images![Number(leaf.texture!.asset.slice(6))];
    expect([sent.width, sent.height]).toEqual([4, 4]);
    expect([...Buffer.from(sent.data, 'base64')].slice(0, 8)).toEqual([0x33, 0x66, 0x99, 0, 0x33, 0x66, 0x99, 0]);
    // See-through where it has holes, and only then.
    expect([leaf.texture!.cutout, wall.texture!.cutout]).toEqual([true, undefined]);
    // A roughness image is the roughness; without one the object's own number stands.
    expect([floor.roughness, leaf.roughness, leaf.roughnessMap]).toEqual([1, 0.3, undefined]);
    expect(wall.uvs).toHaveLength(8);
    // Water says how sharply it mirrors, whatever the object says.
    const wet = compileScene({ path: 'scene.vim3d', text: camera + 'node /geo/w geo:water\nset kind lake\nset resolution 8\nset cuts 4\nadd geo\nname lake\nroughness 0.9\nconnect /geo/w/geometry /obj/lake/geometry' }, { contexts: patterns() });
    if ('diagnostics' in wet) throw new Error(JSON.stringify(wet.diagnostics));
    const wetFrame = evaluateFrame(wet.value, 0);
    if ('diagnostics' in wetFrame) throw new Error(JSON.stringify(wetFrame.diagnostics));
    const lake = toRenderScene(wet.value, wetFrame.value).meshes.find(one => one.name === '/obj/lake')!;
    expect(lake.roughness).toBeCloseTo(0.06, 2);
    expect([lake.texture?.asset, lake.normalMap?.asset, lake.roughnessMap]).toEqual(['image:0', 'image:1', undefined]);
    // A texture by name is still sent by name.
    expect(mesh('plain').texture).toEqual({ asset: 'builtin:brick', repeat: [1, 1] });
    // A scene with no such mesh sends no images.
    expect(render(camera + 'add cube').images).toBeUndefined();
  });

  it('sends cloud as a mesh for the sky, brought inside the reach of the camera along each line of sight', () => {
    const text = 'vim3d 2\nadd camera\nname eye\nposition 0 2 8\ncamera lookat 0 20 -50\nzfar 500\nview camera eye\n'
      + 'node /geo/sky geo:clouds\nset kind cumulus\nset resolution 8\nset opacity 0.8\nadd geo\nname clouds\nconnect /geo/sky/geometry /obj/clouds/geometry\nadd cube\nname box';
    const compiled = compileScene({ path: 'scene.vim3d', text }, { contexts: patterns() });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    const scene = toRenderScene(compiled.value, snapshot.value);
    const cloud = scene.meshes.find(one => one.name === '/obj/clouds')!;
    expect(cloud.sky).toEqual({ light: [1, 1, 1], opacity: 0.8 });
    expect(cloud.texture).toEqual({ asset: 'image:0', repeat: [1, 1], cutout: true });
    expect(scene.images).toHaveLength(1);
    // Two triangles to each of its squares, no corner shared.
    expect(cloud.uvs).toHaveLength(24 * 24 * 6 * 2);
    // Every corner is nine tenths of the camera's reach from the camera, in the direction it was.
    for (let i = 0; i < cloud.positions.length; i += 3) {
      const from = [cloud.positions[i], cloud.positions[i + 1] - 2, cloud.positions[i + 2] - 8];
      expect(Math.hypot(...from)).toBeCloseTo(450, 6);
      expect(from[1]).toBeGreaterThan(0);
    }
    // The corner that was straight overhead of the origin, at 1500, is still in line with it from the camera.
    const length = Math.hypot(0, 1498, -8), want = [0, 1498 / length * 450, -8 / length * 450];
    let nearest = Infinity;
    for (let i = 0; i < cloud.positions.length; i += 3) nearest = Math.min(nearest, Math.hypot(cloud.positions[i] - want[0], cloud.positions[i + 1] - 2 - want[1], cloud.positions[i + 2] - 8 - want[2]));
    expect(nearest).toBeLessThan(1e-3);
    // A sheet of cloud says what it is at the horizon, and that is sent with it; scattered cloud says nothing.
    const grey = compileScene({ path: 'scene.vim3d', text: text.replace('set kind cumulus', 'set kind overcast') }, { contexts: patterns() });
    if ('diagnostics' in grey) throw new Error(JSON.stringify(grey.diagnostics));
    const greyFrame = evaluateFrame(grey.value, 0);
    if ('diagnostics' in greyFrame) throw new Error(JSON.stringify(greyFrame.diagnostics));
    const sheet = toRenderScene(grey.value, greyFrame.value).meshes.find(one => one.name === '/obj/clouds')!;
    expect(sheet.sky!.horizon).toHaveLength(4);
    expect(sheet.sky!.horizon![3]).toBeGreaterThan(0.6);
    expect(cloud.sky!.horizon).toBeUndefined();
    // What is not sky is where it was.
    expect(scene.meshes.find(one => one.name === '/obj/box')!.sky).toBeUndefined();
  });

  it('exports point lights without the template emitter and retains vertex RGB on meshes', () => {
    const scene = render(camera + [
      'add light', 'name lamps', 'light point', 'position 1 2 3',
      'node /geo/cloud geo:attribute-set', 'set points [[2,0,0],[3,0,0]]',
      'set attributes [{"name":"color","value":[0.5,0.25,1]},{"name":"intensity","value":2}]',
      'connect /geo/cloud/points /obj/lamps/points',
      'add geo', 'name panel', 'node /geo/mesh geo:mesh', 'set positions [0,0,0,2,0,0,0,0,2]',
      'set colors [0,0.5,1,0.25,1,0.5,1,0.5,0.25]', 'connect /geo/mesh/geometry /obj/panel/geometry',
    ].join('\n'));
    expect(scene.lights).toMatchObject([
      { name: '/obj/lamps/@points/0', kind: 'point', position: [3, 2, 3], color: [0.5, 0.25, 1], intensity: 2 },
      { name: '/obj/lamps/@points/1', kind: 'point', position: [4, 2, 3], color: [0.5, 0.25, 1], intensity: 2 },
    ]);
    expect(scene.meshes[0].colors).toEqual([0, 0.5, 1, 0.25, 1, 0.5, 1, 0.5, 0.25]);
  });

  it('exports the studio example with world-space meshes, lights, fill and AO', () => {
    const scene = render(readFileSync(join(__dirname, '../../../../docs/examples/lighting-studio.vim3d'), 'utf8'));
    expect(scene.version).toBe(1);
    expect(scene.meshes.map(mesh => mesh.name)).toEqual(expect.arrayContaining(['/obj/floor', '/obj/block', '/obj/ball', '/obj/ember']));
    const block = scene.meshes.find(mesh => mesh.name === '/obj/block')!;
    const ys = block.positions.filter((_, index) => index % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(1);
    expect(block.indices.length % 3).toBe(0);
    expect(scene.meshes.find(mesh => mesh.name === '/obj/ember')!.emission).toEqual([4, 2.2, 0.8]);
    expect(scene.lights.map(light => light.kind)).toEqual(['area', 'spot']);
    const rim = scene.lights[1]!;
    expect(rim).toMatchObject({ intensity: 25, coneAngle: 30, penumbra: 0.4, shadow: { enabled: true, softness: 0.15 } });
    expect(scene.fill.c0[0]).toBeCloseTo(0.25 * 0.9);
    expect(scene.fill.c1[2]).toBeCloseTo((0.9 - 0.15) * 0.9);
    expect(scene.ambientOcclusion).toEqual({ enabled: true, radius: 1, strength: 1 });
    expect(scene.camera).toMatchObject({ position: [5, 3.2, 6], fovy: 40 });
  });

  it('exports authored curves with world-space points and their material', () => {
    const scene = render(`${camera}begin
0 0 0
2 0 0
2 0 0
2 0 3
end
name centerline
position 10 1 -4
diffuse 0.8 0.6 0.1 0.75
emission 0.2 0.1 0 1
add curve
name empty
`);
    expect(scene.meshes).toEqual([]);
    expect(scene.curves).toEqual([expect.objectContaining({
      name: '/obj/centerline',
      radius: 0.05,
      color: [0.8, 0.6, 0.1],
      opacity: 0.75,
      emission: [0.2, 0.1, 0],
      splines: [{ points: [[10, 1, -4], [12, 1, -4], [12, 1, -1]], cyclic: false }],
    })]);
  });

  it('closes an authored polyline only when the first vertex is repeated', () => {
    const scene = render(`${camera}begin
0 0 0
1 0 0
1 0 1
0 0 0
end
`);
    expect(scene.curves?.[0]?.splines).toEqual([{ points: [[0, 0, 0], [1, 0, 0], [1, 0, 1]], cyclic: true }]);
  });

  it.each(['circle 0.01 8', 'ellipse 200 100 8'])('closes %s at the origin without a duplicate endpoint', primitive => {
    const scene = render(`${camera}add ${primitive}\n`);
    const spline = scene.curves?.[0]?.splines[0];
    expect(spline?.cyclic).toBe(true);
    expect(spline?.points).toHaveLength(8);
  });

  it('folds ambient lights into uniform fill and drops disabled lights', () => {
    const scene = render(`${camera}add light\nlight ambient\ndiffuse 0.5 0.5 0.5 1\nlight intensity 2\nadd light\nlight point\nlight off\n`);
    expect(scene.lights).toEqual([]);
    expect(scene.fill).toEqual({ c0: [1, 1, 1], c1: [0, 0, 0] });
    expect(scene.ambientOcclusion).toBeUndefined();
  });

  it('carries the world sun and sky with their intensity multipliers', () => {
    const world = 'world origin 37.78 -122.42 16\nworld datetime 2026-06-21T12:00:00-07:00\n';
    const bright = render(`${camera}${world}`);
    const dim = render(`${camera}${world}world sun intensity 0.5\nworld sky intensity 0\n`);
    const sun = bright.lights.find(light => light.kind === 'directional')!;
    const half = dim.lights.find(light => light.kind === 'directional')!;
    expect(sun.intensity).toBeGreaterThan(0);
    expect(half.intensity).toBeCloseTo(sun.intensity / 2);
    expect(Math.max(...bright.fill.c0, ...bright.fill.c1)).toBeGreaterThan(0);
    expect(dim.fill).toEqual({ c0: [0, 0, 0], c1: [0, 0, 0] });
    expect(dim.background.zenith).toEqual(bright.background.zenith);
  });

  it('exports physical sky lighting instead of sky fill, independently of the display transform', () => {
    const world = `${camera}world sky on\nworld sun off\nworld sky intensity 0.6\n`;
    const physical = `${world}world sky lighting on\n`;
    const legacy = render(world);
    const agx = render(`${physical}view transform agx\n`);
    expect(legacy.skyLightingIntensity).toBeUndefined();
    expect(legacy.displayTransform).toBeUndefined();
    expect(agx).toMatchObject({
      skyLightingIntensity: 0.6, displayTransform: 'agx', background: legacy.background,
      fill: { c0: [0, 0, 0], c1: [0, 0, 0] }, lights: [],
    });
    expect(render(physical).displayTransform).toBeUndefined();
    expect(render(`${physical}world sky off\n`).skyLightingIntensity).toBeUndefined();
    expect(render(`${physical}world sky intensity 0\n`).background).toEqual(legacy.background);
    expect(render(`${physical}world sky intensity 0\n`).skyLightingIntensity).toBeUndefined();
  });

  it('exports authored AO independently of the physical sky contribution', () => {
    const world = `${camera}world sky on\nworld sun off\nworld sky lighting on\nworld sky intensity 0\nao radius 2.1\nao strength 0.6\n`;
    const on = render(`${world}ao on\n`);
    const off = render(`${world}ao off\n`);
    expect(on).toEqual({ ...off, ambientOcclusion: { enabled: true, radius: 2.1, strength: 0.6 } });
    expect(off.ambientOcclusion).toBeUndefined();
    expect(on.skyLighting).toBe(true);
    expect(on.skyLightingIntensity).toBeUndefined();
    expect(on.fill).toEqual({ c0: [0, 0, 0], c1: [0, 0, 0] });
    expect(render(`${world}ao on\nworld sky lighting off\n`).skyLighting).toBeUndefined();
    expect(render(`${world}ao on\nworld sky off\n`).skyLighting).toBeUndefined();
  });

  it('exports beams and world haze', () => {
    const haze = 'world haze density 0.02\nworld haze height 30\n';
    const beams = `add beam\nname laser\nposition 1 2 3\nbeam aim 0 1 0\nbeam length 200\nbeam spread 0.05\nbeam light on\ndiffuse 0 1 0 1\nadd beam\nname dark\nbeam off\n`;
    const scene = render(`${camera}${haze}${beams}`);
    expect(scene.haze).toEqual({ density: 0.02, color: [1, 1, 1], anisotropy: 0.7, height: 30 });
    expect(scene.beams).toHaveLength(1);
    expect(scene.beams[0]).toMatchObject({ origin: [1, 2, 3], length: 200, spread: 0.05, color: [0, 1, 0], light: true });
    expect(scene.beams[0]!.direction[1]).toBeCloseTo(1);
    expect(render(camera).haze).toBeUndefined();
  });
});

test('a mesh drawn at many places is sent once, with where each stands', () => {
  const text = camera + ['node /geo/s geo:street', 'set length 24', 'set trees 0', 'set people 0', 'set road {"width": 6, "parking": 0}',
    'set furniture [{"type": "geo:lamp", "props": {"kind": "globe"}, "every": 10, "start": 2, "sides": "right", "back": 1}]',
    'add geo', 'name street', 'position 100 0 0', 'connect /geo/s/geometry /obj/street/geometry',
    'add geo', 'name lit', 'position 100 0 0', 'emission 4 3 2 1', 'connect /geo/s/lanterns /obj/lit/geometry'].join('\n');
  const compiled = compileScene({ path: 'scene.vim3d', text }, { contexts: streets() });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const snapshot = evaluateFrame(compiled.value, 0);
  if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
  const scene = toRenderScene(compiled.value, snapshot.value);
  // The ground, the post and the lantern: three meshes, though there are three lamps.
  expect(scene.meshes).toHaveLength(3);
  const [post] = scene.meshes.filter(mesh => mesh.name.startsWith('/obj/street') && mesh.instances), [lantern] = scene.meshes.filter(mesh => mesh.name.startsWith('/obj/lit'));
  expect(scene.meshes.filter(mesh => !mesh.instances)).toHaveLength(1);
  expect([post.instances!.length, lantern.instances!.length]).toEqual([48, 48]);
  expect(lantern.instances).toEqual(post.instances);
  // A place takes the mesh as it was sent (in the world, at the object, which is at x = 100) to where one stands:
  // on the curb, 1 behind its face, at x = -10, 0 and 10 along the street.
  const stands = [0, 16, 32].map(at => {
    const m = post.instances!.slice(at, at + 16), foot = [100, 0, 0];
    return [0, 1, 2].map(row => +(m[row] * foot[0] + m[4 + row] * foot[1] + m[8 + row] * foot[2] + m[12 + row]).toFixed(6));
  });
  expect(stands).toEqual([[90, 0.15, 4], [100, 0.15, 4], [110, 0.15, 4]]);
  expect(Math.min(...post.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(0, 6);
  expect(lantern.emission?.slice(0, 3)).toEqual([4, 3, 2]);
});

test('instances with levels of their own: each group of places sends the level for its distance, and one mesh is sent once', () => {
  const sent = (far: number) => {
    const compiled = compileScene({ path: 'scene.vim3d', text: camera + 'add cube\nname box' });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    const triangle = (size: number) => ({ primitive: 'mesh', positions: [0, 0, 0, size, 0, 0, 0, size, 0], indices: [0, 1, 2], colors: [1, 0, 0, 1, 0, 0, 1, 0, 0] });
    const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    const proceduralGeometry = {
      kind: 'instances', cell: 10, matrices: [...at(1), ...at(5), ...at(12), ...at(far)],
      levels: [{ distance: 0, geometry: triangle(1) }, { distance: 50, geometry: triangle(0.5) }, { distance: 200, geometry: null }],
    };
    const objects = snapshot.value.objects.map(object => (object.path === '/obj/box' ? { ...object, proceduralGeometry } : object));
    return toRenderScene(compiled.value, { ...snapshot.value, objects } as typeof snapshot.value).meshes.filter(mesh => mesh.name.startsWith('/obj/box'));
  };
  // Three groups of places, all near: the whole mesh once, with all four places.
  const near = sent(25);
  expect(near.map(mesh => mesh.instances!.length / 16)).toEqual([4]);
  const across = near[0].positions.filter((_, i) => i % 3 === 0);
  expect(Math.max(...across) - Math.min(...across)).toBeCloseTo(1, 6);
  // Each place takes the mesh as it was sent (at the first group's first place) to where one stands.
  const xs = [0, 16, 32, 48].map(from => +(near[0].instances![from + 12] + near[0].positions[0]).toFixed(6));
  expect(xs).toEqual([1, 5, 12, 25]);
  // One group further than 50: its place is sent with the smaller mesh. Further than 200: not at all.
  expect(sent(100).map(mesh => [mesh.instances!.length / 16, +Math.max(...mesh.positions.filter((_, i) => i % 3 === 1)).toFixed(6)])).toEqual([[3, 1], [1, 0.5]]);
  expect(sent(400).map(mesh => mesh.instances!.length / 16)).toEqual([3]);
});

test('of a thing with levels of detail, the level for the camera\'s distance is sent, and only that one', () => {
  const sent = (eye: string) => {
    const text = ['vim3d 2', 'add camera', 'name eye', `position ${eye}`, 'camera lookat 0 0 0', 'view camera eye',
      'node /geo/s geo:street', 'set length 24', 'set trees 0', 'set cars 0', 'set people 0', 'set far 50',
      'set furniture [{"type": "geo:bench", "every": 10, "start": 2, "sides": "right", "back": 1}, {"type": "geo:lamp", "every": 10, "start": 4, "sides": "right"}]',
      'add geo', 'name street', 'connect /geo/s/geometry /obj/street/geometry'].join('\n');
    const compiled = compileScene({ path: 'scene.vim3d', text }, { contexts: streets() });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    return toRenderScene(compiled.value, snapshot.value).meshes;
  };
  // Near: the ground, three benches and two lamps. Far: the ground and the lamps. Never both levels at once.
  expect(sent('0 2 8').map(mesh => mesh.instances?.length ?? 0)).toEqual([0, 48, 32]);
  expect(sent('0 2 80').map(mesh => mesh.instances?.length ?? 0)).toEqual([0, 32]);
});
