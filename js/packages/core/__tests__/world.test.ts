import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  compileScene, createContextRegistry, daylight, evaluateFrame, fromStorageGraph, geodeticToScene, type Result, sceneToGeodetic, solarPosition,
  toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const compile = (...lines: string[]) => compileScene({ path: 'world.vim3d', text: lines.join('\n') });
const code = (result: Result<unknown>) => 'diagnostics' in result ? result.diagnostics[0].code : undefined;
const civic = { lat: 37.779488, lon: -122.417547, elevation: 16 };
const sf = ['world origin 37.779488 -122.417547 16', 'world timezone America/Los_Angeles'];

test('environment and integrator settings survive JSON storage and evaluation', () => {
  const scene = value(compile('world environment intensity 0', 'world environment hdr studio.hdr', 'world environment rotation 45',
    'pathtrace bounces max 8', 'pathtrace bounces diffuse 6', 'pathtrace bounces diffuse 3',
    'pathtrace bounces glossy 2', 'pathtrace bounces transmission 7', 'pathtrace bounces volume 1',
    'pathtrace bounces transparent 4', 'pathtrace clamp direct 0', 'pathtrace clamp indirect 2.5'));
  const restored = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(scene)))));
  const frame = value(evaluateFrame(restored, 0));
  expect(frame.world.environment).toEqual({ kind: 'hdr', asset: 'studio.hdr', intensity: 0, rotation: 45 });
  expect(frame.pathTracing).toEqual({ maxBounces: 8, diffuseBounces: 3, glossyBounces: 2, transmissionBounces: 7,
    volumeBounces: 1, transparentBounces: 4, clampDirect: 0, clampIndirect: 2.5 });
  expect(value(compile('world environment hdr studio.exr', 'world environment off')).world.environment).toBeUndefined();
  expect(value(compile('world sky lighting on')).pathTracing).toBeUndefined();
});

test('Nishita uses the authored sun absent a geographic sun', () => {
  const settings = ['world environment nishita', 'world environment rotation 90', 'world environment elevation 15',
    'world environment dust 4', 'world environment altitude 200'];
  const frame = value(evaluateFrame(value(compile(...settings)), 0));
  expect(frame.world.environment).toMatchObject({ kind: 'nishita', intensity: 1, dust: 4, altitude: 200, air: 1, ozone: 1 });
  expect(frame.world.sun).toMatchObject({ azimuth: 90, elevation: 15 });
  expect(frame.world.sun.direction[0]).toBeGreaterThan(0.95);
  const date = '2026-06-21T12:00:00-07:00';
  const timed = value(evaluateFrame(value(compile(...settings, ...sf, 'world datetime ' + date)), 0));
  expect(timed.world.sun).toEqual(solarPosition(Date.parse(date), civic.lat, civic.lon));
});

test('Nishita ground colour survives storage and applies only to Nishita', () => {
  const ground = 'world environment ground 0.3 0.2 0.1';
  const scene = value(compile(ground, 'world environment nishita'));
  const restored = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(scene)))));
  expect(value(evaluateFrame(restored, 0)).world.environment).toMatchObject({ ground: [0.3, 0.2, 0.1] });
  expect(value(compile('world environment nishita')).world.environment).not.toHaveProperty('ground');
  expect(value(compile(ground, 'world environment hdr studio.hdr')).world.environment).not.toHaveProperty('ground');
});

test.each(['world environment hdr studio.png', 'world environment hdr ftp://host/studio.hdr',
  'world environment intensity -1', 'world environment elevation 91', 'world environment air 11',
  'world environment ground -0.1 0 0', 'world environment ground 0 0 1.1',
  'pathtrace bounces max 2.5', 'pathtrace bounces volume 1025', 'pathtrace clamp indirect -1', 'pathtrace clamp typo 1',
])('rejects invalid GI setup: %s', line => expect(code(compile(line))).toBe('invalid-operands'));

// Reference values: NREL SPA via pvlib 0.16 (apparent elevation above the horizon).
test.each([
  ['2026-06-21T12:00:00-07:00', 128.0462, 69.0373],
  ['2026-12-21T16:50:00-08:00', 239.868, 0.3997],
  ['2026-09-01T23:00:00-07:00', 319.518, -35.2542],
])('solar position at %s matches SPA', (time, azimuth, elevation) => {
  const sun = solarPosition(Date.parse(time), civic.lat, civic.lon);
  expect(Math.abs(sun.azimuth - azimuth)).toBeLessThan(0.02);
  expect(Math.abs(sun.elevation - elevation)).toBeLessThan(0.02);
  expect(Math.hypot(...sun.direction)).toBeCloseTo(1, 12);
});

test('sun direction is in the ENU scene frame: +X east, +Y up, -Z north', () => {
  const morning = solarPosition(Date.parse('2026-03-20T09:00:00-07:00'), civic.lat, civic.lon).direction;
  expect(morning[0]).toBeGreaterThan(0.5);
  const noon = solarPosition(Date.parse('2026-12-21T12:10:00-08:00'), civic.lat, civic.lon).direction;
  expect(noon[2]).toBeGreaterThan(0.5);
  expect(noon[1]).toBeGreaterThan(0.4);
});

test('geodetic positions round-trip through scene metres and point east/north correctly', () => {
  expect(geodeticToScene(civic, civic.lat, civic.lon)).toEqual([0, 0, 0]);
  const east = geodeticToScene(civic, civic.lat, civic.lon + 0.001, 16);
  expect(east[0]).toBeCloseTo(88.13, 1);
  expect(Math.abs(east[2])).toBeLessThan(0.01);
  const north = geodeticToScene(civic, civic.lat + 0.001, civic.lon, 16);
  expect(north[2]).toBeCloseTo(-111.0, 0);
  const point = geodeticToScene(civic, 37.7955, -122.3937, 20);
  const back = sceneToGeodetic(civic, point);
  expect(back.lat).toBeCloseTo(37.7955, 10);
  expect(back.lon).toBeCloseTo(-122.3937, 10);
  expect(back.elevation).toBeCloseTo(20, 6);
});

test('daylight is 0 at night, 1 in daylight and smooth through civil twilight', () => {
  expect(daylight(-10)).toBe(0);
  expect(daylight(0)).toBe(0.5);
  expect(daylight(10)).toBe(1);
});

test('world settings compile, advance with timescale and survive storage', () => {
  const scene = value(compile(...sf, 'world datetime 2026-12-05T17:00:00-08:00', 'world timescale 60', 'world sky off',
    'add cube', 'latlon 37.7955 -122.3937 20', 'texture builtin:brick', 'texture repeat 2 3',
    'add cube', 'name later', 'at 1 latlon 37.779488 -122.416547'));
  expect(scene.world).toEqual({ origin: civic, datetime: '2026-12-05T17:00:00-08:00', timezone: 'America/Los_Angeles',
    timescale: 60, sky: false, sun: true });
  const frame0 = value(evaluateFrame(scene, 0));
  const frame30 = value(evaluateFrame(scene, 30));
  expect(frame0.world).toMatchObject({ time: '2026-12-06T01:00:00.000Z', sky: false, sunLight: true, timezone: 'America/Los_Angeles' });
  expect(frame30.world.epochMs - frame0.world.epochMs).toBe(60000);
  expect(frame0.world.sun.elevation).toBeLessThan(0);
  expect(frame0.world.daylight).toBeGreaterThan(0);
  expect(frame0.world.daylight).toBeLessThan(0.5);
  const cube = frame0.objects.find(object => object.path === '/obj/geo1');
  const expected = geodeticToScene(civic, 37.7955, -122.3937, 20);
  cube.worldMatrix.slice(12, 15).forEach((component, i) => expect(component).toBeCloseTo(expected[i], 9));
  expect(cube.material.texture).toEqual({ asset: 'builtin:brick', repeat: [2, 3] });
  const later = value(evaluateFrame(scene, 1)).objects.find(object => object.path === '/obj/later');
  expect(later.worldMatrix[12]).toBeCloseTo(88.13, 1);

  const loaded = value(fromStorageGraph(toStorageGraph(scene)));
  expect(loaded.world).toEqual(scene.world);
  expect(value(evaluateFrame(loaded, 30))).toEqual(frame30);
});

test('sky lighting is opt-in and survives storage independently of the display transform', () => {
  const scene = value(compile('world sky lighting off', 'world sky lighting on', 'world sky intensity 0.5', 'world sun off',
    'view transform standard', 'view transform agx'));
  expect(scene.view?.transform).toBe('agx');
  expect(value(evaluateFrame(scene, 0))).toMatchObject({
    displayTransform: 'agx', world: { sky: true, skyLighting: true, skyLightIntensity: 0.5, sunLight: false },
  });
  const restored = value(fromStorageGraph(toStorageGraph(scene)));
  expect(value(evaluateFrame(restored, 0))).toMatchObject({ displayTransform: 'agx', world: { skyLighting: true } });
  const legacy = value(evaluateFrame(value(compile('world sky on')), 0));
  expect(legacy.world?.skyLighting).toBe(false);
  expect(legacy.displayTransform).toBeUndefined();
});

test('display transform does not create a world', () => {
  const frame = value(evaluateFrame(value(compile('view transform standard')), 0));
  expect(frame.displayTransform).toBe('standard');
  expect(frame.world).toBeUndefined();
});

test('scenes without world commands have no world', () => {
  const scene = value(compile('add cube'));
  expect(scene.world).toBeUndefined();
  expect(value(evaluateFrame(scene, 0)).world).toBeUndefined();
});

test.each([
  [['add cube', 'latlon 37 -122'], 'world-origin-required'],
  [['world datetime 2026-12-05T17:00:00-08:00'], 'world-origin-required'],
  [['world origin 91 0'], 'invalid-origin'],
  [[...sf, 'world datetime 2026-12-05T17:00:00'], 'invalid-datetime'],
  [[...sf, 'world datetime 2026-02-29T12:00:00Z'], 'invalid-datetime'],
  [[...sf, 'world datetime 2026-12-05T24:30:00Z'], 'invalid-datetime'],
  [['world timezone Mars/Olympus'], 'invalid-timezone'],
  [['world sky maybe'], 'invalid-operands'],
  [['world sky lighting maybe'], 'invalid-operands'],
  [['view transform filmic'], 'invalid-operands'],
  [[...sf, 'add cube', 'latlon 37.78 -122.41', 'world origin 37 -122'], 'world-origin-moved'],
  [['add camera', 'texture builtin:brick'], 'invalid-subject'],
  [['add cube', 'texture repeat 0 1'], 'invalid-operands'],
  [['at 0 world sky off'], 'forbidden-event-command'],
  [['at 0 view transform agx'], 'forbidden-event-command'],
])('rejects %j with %s', (lines, expected) => {
  expect(code(compile(...lines))).toBe(expected);
});

test('geo:extrude and geo:mesh emit validated descriptors', () => {
  const scene = value(compile('add geo', 'name building',
    'node /geo/b geo:extrude', 'set footprint [[0,0],[10,0],[10,-8],[0,-8]]', 'set height 24',
    'connect /geo/b/geometry /obj/building/geometry',
    'node /geo/m geo:mesh', 'set positions [0,0,0,1,0,0,0,1,0]', 'set indices [0,1,2]'));
  const frame = value(evaluateFrame(scene, 0));
  expect(frame.objects.find(object => object.path === '/obj/building').proceduralGeometry).toEqual({
    primitive: 'extrude', footprint: [[0, 0], [10, 0], [10, -8], [0, -8]], height: 24, base: 0 });
  const mesh = frame.contexts.geo.find(node => node.path === '/geo/m');
  expect(mesh.outputs.geometry).toEqual({ primitive: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] });
  const bad = value(compile('node /geo/m geo:mesh', 'set positions [0,0,0,1,0,0,0,1,0]', 'set indices [0,1,3]'));
  expect(code(evaluateFrame(bad, 0))).toBe('invalid-geometry');
  const loose = value(compile('node /geo/m geo:mesh', 'set positions [0,0,0,1,0,0,0,1,0,1,1,0]'));
  expect(code(evaluateFrame(loose, 0))).toBe('invalid-geometry');
  const flat = value(compile('node /geo/b geo:extrude', 'set footprint [[0,0],[1,0],[2,0]]'));
  expect(code(evaluateFrame(flat, 0))).toBe('invalid-geometry');
});

test('geo:stack accepts a wired footprint and base, and resolves concave insets in either winding', () => {
  const ring = [[0, 0], [8, 0], [8, 4], [4, 4], [4, 8], [0, 8]];
  const node = createContextRegistry().get('geo').nodeTypes.find(node => node.type === 'geo:stack');
  const props = {
    footprint: [[0, 0], [2, 0], [0, 2]], base: -1, roof: 'builtin:concrete',
    storeys: [{ height: 3 }, { height: 4, inset: 1, material: 'builtin:brick' }, { height: 2, inset: 0.5 }],
  };
  for (const footprint of [ring, [...ring].reverse()]) {
    const outputs = node.evaluate({ path: '/geo/tower', frame: 0, time: 0, fps: 30, inputs: { footprint, base: 2 }, props });
    expect(outputs?.geometry).toEqual({
      primitive: 'stack', roof: 'builtin:concrete', storeys: [
        { footprint: ring, base: 2, height: 3 },
        { footprint: [[1, 1], [7, 1], [7, 3], [3, 3], [3, 7], [1, 7]], base: 5, height: 4, material: 'builtin:brick' },
        { footprint: [[1.5, 1.5], [6.5, 1.5], [6.5, 2.5], [2.5, 2.5], [2.5, 6.5], [1.5, 6.5]], base: 9, height: 2 },
      ],
    });
  }
});

test.each([
  ['[[0,0],[4,0],[4,4],[0,4]]', '[]'],
  ['[[0,0],[4,0],[4,4],[0,4]]', '[{"height":0}]'],
  ['[[0,0],[4,0],[4,4],[0,4]]', '[{"height":3,"inset":-1}]'],
  ['[[0,0],[4,0],[4,4],[0,4]]', '[{"height":3,"inset":2}]'],
  ['[[0,0],[4,0],[4,4],[0,4]]', '[{"height":3,"inset":3}]'],
  ['[[0,0],[8,0],[8,4],[0,4]]', '[{"height":3,"inset":1.9999999999}]'],
  ['[[0,0],[4,0],[4,4],[0,4]]', '[{"height":3,"material":7}]'],
  ['[[0,0],[5,0],[0,4],[4,4]]', '[{"height":3}]'],
])('geo:stack rejects footprint %s with storeys %s', (footprint, storeys) => {
  const scene = value(compile('node /geo/tower geo:stack', 'set footprint ' + footprint, 'set storeys ' + storeys));
  expect(code(evaluateFrame(scene, 0))).toBe('invalid-geometry');
});

test('the stack example compiles, evaluates and round-trips through storage', () => {
  const path = join(__dirname, '../../../../docs/examples/stack.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(scene, 0));
  expect(frame.objects.find(object => object.path === '/obj/tower')?.proceduralGeometry).toMatchObject({ primitive: 'stack' });
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
});

test('geo:stack accepts a footprint connected from geo:lsystem', () => {
  const scene = value(compile('node /geo/plan geo:lsystem', 'set axiom "{.f(8).+(90)f(4).+(90)f(8).}"', 'set seed 11',
    'node /geo/tower geo:stack', 'set storeys [{"height":4},{"height":3,"inset":1}]',
    'connect /geo/plan/footprint /geo/tower/footprint'));
  const frame = value(evaluateFrame(scene, 0));
  expect(frame.contexts.geo.find(node => node.path === '/geo/tower').outputs.geometry).toMatchObject({
    primitive: 'stack', storeys: [{ height: 4, base: 0 }, { height: 3, base: 4 }],
  });
  expect(code(compile('node /geo/tower geo:stack', 'set storeys [{"height":4}]'))).toBe('missing-extension-prop');
});

test('geo:extrude needs a footprint prop or connection at compile time', () => {
  expect(compile('node /geo/building geo:extrude')).toMatchObject({
    diagnostics: [{
      code: 'missing-extension-prop', message: 'Missing required prop or input: /geo/building/footprint',
      source: { file: 'world.vim3d', line: 1 },
    }],
  });
});

test('the world example in docs compiles and evaluates', () => {
  const text = readFileSync(join(__dirname, '../../../../docs/examples/world-city.vim3d'), 'utf8');
  const scene = value(compileScene({ path: 'world-city.vim3d', text }));
  const frame = value(evaluateFrame(scene, 0));
  expect(frame.world.sun.elevation).toBeGreaterThan(0);
  expect(frame.objects.map(object => object.path)).toEqual(expect.arrayContaining(['/obj/tower', '/obj/marker']));
});
