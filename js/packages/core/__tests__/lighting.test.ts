import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const compile = (...lines: string[]) => compileScene({ path: 'memory', text: lines.join('\n') });
const frame = (n: number, ...lines: string[]) => value(evaluateFrame(value(compile(...lines)), n));
const lightOf = (n: number, ...lines: string[]) => frame(n, ...lines).lights[0].light;
const code = (...lines: string[]) => {
  const result = compile(...lines);
  return 'diagnostics' in result ? result.diagnostics[0].code : 'ok';
};

test('a default light keeps today\'s look: white, intensity 1, no shadow', () => {
  expect(lightOf(0, 'add light', 'position 0 5 0')).toEqual({
    kind: 'point', enabled: true, position: [0, 5, 0], direction: expect.any(Array),
    color: [1, 1, 1], intensity: 1, range: 0, shadow: { enabled: false, softness: 0 },
  });
});

test('spot cone, penumbra, range, shadow and softness', () => {
  const light = lightOf(0, 'add light', 'light spot 0 -1 0', 'diffuse 1 0.5 0.25 1', 'light intensity 40',
    'light cone 25', 'light penumbra 0.3', 'light range 12', 'light shadow on', 'light softness 0.2');
  expect(light).toMatchObject({ kind: 'spot', color: [1, 0.5, 0.25], intensity: 40, coneAngle: 25, penumbra: 0.3,
    range: 12, shadow: { enabled: true, softness: 0.2 } });
  expect(light.direction.map(v => Math.round(v * 1e9) / 1e9 || 0)).toEqual([0, -1, 0]);
});

test('directional, area, ambient and hemisphere carry only their own fields', () => {
  const sun = lightOf(0, 'add light', 'light dir', 'light shadow on', 'light softness 0.53');
  expect(sun).toMatchObject({ kind: 'directional', shadow: { enabled: true, softness: 0.53 } });
  expect(sun.range).toBeUndefined();
  const area = lightOf(0, 'add light', 'light area 2 0.5', 'light intensity 8');
  expect(area).toMatchObject({ kind: 'area', size: [2, 0.5], intensity: 8, shadow: { enabled: false, softness: 0 } });
  const ambient = lightOf(0, 'add light', 'light ambient', 'light intensity 0.2');
  expect(ambient).toMatchObject({ kind: 'ambient', intensity: 0.2 });
  expect(ambient.shadow).toBeUndefined();
  const hemi = lightOf(0, 'add light', 'light hemisphere', 'diffuse 0.6 0.7 1 1', 'light ground 0.3 0.25 0.2');
  expect(hemi).toMatchObject({ kind: 'hemisphere', color: [0.6, 0.7, 1], groundColor: [0.3, 0.25, 0.2] });
});

test('light scalars animate from expressions and timed events', () => {
  const lines = ['add light', 'expr /obj/light1/intensity "$F * 2"', 'at 3 light shadow on', 'at 3 light softness 0.5'];
  expect(lightOf(2, ...lines)).toMatchObject({ intensity: 4, shadow: { enabled: false, softness: 0 } });
  expect(lightOf(3, ...lines)).toMatchObject({ intensity: 6, shadow: { enabled: true, softness: 0.5 } });
});

test('area lights can lookat a target', () => {
  const light = lightOf(0, 'add null', 'name target', 'add light', 'light area 1 1', 'position 0 4 0', 'lookat light1 target');
  expect(light.direction.map(v => Math.round(v * 1e9) / 1e9 || 0)).toEqual([0, -1, 0]);
});

test('emission is part of the material only when authored', () => {
  expect(frame(0, 'add cube').objects.find(o => o.kind === 'geo').material.emission).toBeUndefined();
  expect(frame(0, 'add cube', 'emission 4 2 1 1').objects.find(o => o.kind === 'geo').material.emission).toEqual([4, 2, 1, 1]);
  expect(code('add light', 'emission 1 1 1 1')).toBe('invalid-subject');
});

test('ao settings reach every frame and survive storage', () => {
  const scene = value(compile('add cube', 'ao on', 'ao radius 0.75', 'ao strength 0.8'));
  expect(scene.ambientOcclusion).toEqual({ enabled: true, radius: 0.75, strength: 0.8 });
  expect(value(evaluateFrame(scene, 0)).ambientOcclusion).toEqual({ enabled: true, radius: 0.75, strength: 0.8 });
  const loaded = value(fromStorageGraph(toStorageGraph(scene)));
  expect(loaded.ambientOcclusion).toEqual(scene.ambientOcclusion);
  expect(frame(0, 'add cube').ambientOcclusion).toBeUndefined();
});

test('world sky and sun intensity', () => {
  expect(frame(0, 'world sky on').world).toMatchObject({ skyLightIntensity: 1, sunIntensity: 1 });
  expect(frame(0, 'world sky intensity 0', 'world sun intensity 2.5').world).toMatchObject({ skyLightIntensity: 0, sunIntensity: 2.5 });
});

test('rejects bad light, ao and world settings', () => {
  expect(code('add light', 'light cone 0')).toBe('invalid-operands');
  expect(code('add light', 'light cone 91')).toBe('invalid-operands');
  expect(code('add light', 'light penumbra 2')).toBe('invalid-operands');
  expect(code('add light', 'light intensity -1')).toBe('invalid-operands');
  expect(code('add light', 'light area 0 1')).toBe('invalid-operands');
  expect(code('add light', 'light shadow maybe')).toBe('invalid-operands');
  expect(code('add light', 'light glow')).toBe('invalid-operands');
  expect(code('add cube', 'light intensity 2')).toBe('invalid-subject');
  expect(code('ao radius 0')).toBe('invalid-operands');
  expect(code('ao strength 2')).toBe('invalid-operands');
  expect(code('ao bright')).toBe('invalid-operands');
  expect(code('add cube', 'at 2 ao on')).toBe('forbidden-event-command');
  expect(code('world sky intensity -1')).toBe('invalid-operands');
  expect(code('add light', 'light point', 'lookat light1 Cam0')).not.toBe('ok');
});

test('animated spot cones and area sizes never reach zero', () => {
  const spot = lightOf(1, 'add light', 'light spot', 'expr /obj/light1/cone "60 - $F * 60"');
  expect(spot.coneAngle).toBeGreaterThan(0);
  const area = lightOf(1, 'add light', 'light area 1 1', 'expr /obj/light1/width "1 - $F"');
  expect(area.size[0]).toBeGreaterThan(0);
});

test('stored scenes without the lighting ports load with defaults', () => {
  const scene = value(compile('add light', 'light spot'));
  const graph = JSON.parse(JSON.stringify(toStorageGraph(scene)));
  const lightPorts = new Set(['intensity', 'range', 'cone', 'penumbra', 'softness', 'width', 'height', 'groundr', 'groundg', 'groundb']);
  for (const definition of graph.definitions) {
    if (definition.outputs.some((port: { name: string }) => port.name === 'cone')) {
      definition.outputs = definition.outputs.filter((port: { name: string }) => !lightPorts.has(port.name));
    }
  }
  const objects = graph.nodes.find((node: { name: string }) => node.name === 'obj');
  const light = objects.nodes.find((node: { name: string }) => node.name === 'light1');
  light.props = light.props.filter((prop: { name: string }) => !lightPorts.has(prop.name));
  delete light.props.find((prop: { name: string }) => prop.name === '/data').value.authored.shadow;
  const snapshot = value(evaluateFrame(value(fromStorageGraph(graph)), 0)).lights[0].light;
  expect(snapshot).toMatchObject({ kind: 'spot', intensity: 1, coneAngle: 60, penumbra: 0, shadow: { enabled: false, softness: 0 } });
});
