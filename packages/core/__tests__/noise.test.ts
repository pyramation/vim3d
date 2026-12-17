import {
  compileScene, displaceMeshWithNoise, evaluateFrame, type NoiseMesh, type NoiseOptions, perlin2D, type Result,
  sampleNoise2D, simplex2D,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test.each([
  ['perlin', perlin2D],
  ['simplex', simplex2D],
] as const)('%s is deterministic, seed-sensitive and continuous', (algorithm, noise) => {
  const points = [[-4.37, 1.19], [2.61, -0.63], [0.31, 0.72]];
  const samples = points.map(([x, z]) => noise(x, z, 571));
  expect(points.map(([x, z]) => noise(x, z, 571))).toEqual(samples);
  expect(points.map(([x, z]) => noise(x, z, 572))).not.toEqual(samples);
  expect(points.map(([x, z]) => sampleNoise2D(x, z, { algorithm, seed: 571 }))).toEqual(samples);
  for (const [x, z] of [[0, 0.3], [-1, 0.3], [0.3, 0.3], [0.3, -0.3]]) {
    const left = noise(x - 1e-6, z, 571);
    const right = noise(x + 1e-6, z, 571);
    expect(Math.abs(left - right)).toBeLessThan(2e-5);
  }
});

test.each(['perlin', 'simplex'] as const)('%s fBm uses scene-metre scaling and normalized octave weights', algorithm => {
  const x = -5.13, z = 3.37;
  const options = { algorithm, seed: -271, frequency: 0.27, amplitude: 4.2, octaves: 3, lacunarity: 1.7, persistence: 0.4 };
  const { seed, frequency, amplitude, lacunarity, persistence } = options;
  const noise = algorithm === 'perlin' ? perlin2D : simplex2D;
  const base = noise(x * frequency, z * frequency, seed);
  const detail = noise(x * frequency * lacunarity, z * frequency * lacunarity, seed);
  const fine = noise(x * frequency * lacunarity ** 2, z * frequency * lacunarity ** 2, seed);
  const expected = amplitude * (base + persistence * detail + persistence ** 2 * fine) / (1 + persistence + persistence ** 2);
  expect(sampleNoise2D(x, z, options)).toBeCloseTo(expected, 13);
  expect(sampleNoise2D(x, z, { ...options, octaves: 1 })).toBe(amplitude * base);
  expect(sampleNoise2D(x, z, { ...options, persistence: 0 })).toBe(amplitude * base);
  expect(sampleNoise2D(x, z, { ...options, lacunarity: 1 })).toBeCloseTo(amplitude * base, 13);
  expect(sampleNoise2D(x, z, { ...options, amplitude: 0 })).toBe(0);
  for (let i = -15; i <= 15; i++) {
    for (let j = -15; j <= 15; j++) {
      const result = sampleNoise2D(i * 0.37, j * 0.41, { ...options, octaves: 6, persistence: 0.9 });
      expect(Math.abs(result)).toBeLessThanOrEqual(amplitude);
    }
  }
});

const positions = Object.freeze([0.31, 0, 0.72, -0.27, 0, 1.17, 2.61, 0, -0.63]);
const mesh: NoiseMesh = Object.freeze({
  primitive: 'mesh', positions, indices: Object.freeze([0, 1, 2]), uvs: Object.freeze([0, 0, 0, 1, 1, 0]),
  normals: Object.freeze([0, 1, 0, 0, 1, 0, 0, 1, 0]), smooth: true,
});
const options: NoiseOptions = { seed: 571, algorithm: 'simplex', frequency: 0.27, amplitude: 4.2, octaves: 3 };

test('displacement samples original XZ, preserves mesh attributes and drops stale normals without mutation', () => {
  const displaced = displaceMeshWithNoise(mesh, options);
  expect(displaced).not.toBe(mesh);
  expect(displaced.positions).not.toBe(positions);
  expect(displaced).toMatchObject({ primitive: 'mesh', indices: mesh.indices, uvs: mesh.uvs, smooth: true });
  expect(displaced).not.toHaveProperty('normals');
  expect(mesh).toHaveProperty('normals');
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3);
    const offset = sampleNoise2D(x, z, options);
    expect(displaced.positions.slice(i, i + 3)).toEqual([x, offset, z]);
    expect(displaceMeshWithNoise(mesh, { ...options, axis: 'x' }).positions.slice(i, i + 3)).toEqual([x + offset, y, z]);
    expect(displaceMeshWithNoise(mesh, { ...options, axis: 'z' }).positions.slice(i, i + 3)).toEqual([x, y, z + offset]);
  }
  expect(displaceMeshWithNoise(mesh, { ...options, amplitude: 0 }).positions).toEqual(positions);
});

const settings = Object.entries(options).map(([name, setting]) => `set ${name} ${setting}`);
const graph = (lines: string[]) => value(evaluateFrame(value(compileScene({ path: 'noise.vim3d', text: lines.join('\n') })), 3));

test('a standalone geo:noise samples driven coordinates and can drive another geometry node', () => {
  const snapshot = graph([
    'node /geo/noise geo:noise', ...settings, 'set x 1', 'set z 0.72',
    'expr /geo/noise/x "-$F / 10"', 'node /geo/move geo:transform', 'connect /geo/noise/value /geo/move/ty',
  ]);
  const sampled = sampleNoise2D(-0.3, 0.72, options);
  expect(snapshot.contexts.geo.find(node => node.path === '/geo/noise').outputs).toEqual({
    value: sampled, geometry: { kind: 'merge', geometries: [] },
  });
  expect(snapshot.contexts.geo.find(node => node.path === '/geo/move').inputs.ty).toBe(sampled);
});

test('ranges clamp undriven geo:noise settings without overriding drivers', () => {
  const [noise] = graph([
    'node /geo/noise geo:noise', 'set x 0.31', 'set z 0.72', 'set amplitude 5', 'set frequency 5',
    'range /geo/noise/amplitude 0 2', 'range /geo/noise/persistence 0 0.25',
    'range /geo/noise/frequency 0.1 1 error', 'expr /geo/noise/frequency "0.5"',
  ]).contexts.geo;
  expect(noise.props).toMatchObject({ amplitude: 5, persistence: 0.5, frequency: 5 });
  expect(noise.inputs).toEqual({ amplitude: 2, persistence: 0.25, frequency: 0.5 });
  expect(noise.outputs.value).toBe(sampleNoise2D(0.31, 0.72, { amplitude: 2, frequency: 0.5 }));
});

test('geo:noise displaces a connected mesh and instances the result on a geometry object', () => {
  const snapshot = graph([
    'add geo', 'node /geo/mesh geo:mesh',
    `set positions ${JSON.stringify(positions)}`, `set indices ${JSON.stringify(mesh.indices)}`,
    `set normals ${JSON.stringify(mesh.normals)}`, `set uvs ${JSON.stringify(mesh.uvs)}`, 'set smooth true',
    'node /geo/noise geo:noise', ...settings, 'set x 0.31', 'set z 0.72',
    'connect /geo/mesh/geometry /geo/noise/geometry', 'connect /geo/noise/geometry /obj/geo1/geometry',
  ]);
  const source = snapshot.contexts.geo.find(node => node.path === '/geo/mesh').outputs.geometry;
  const displaced = snapshot.contexts.geo.find(node => node.path === '/geo/noise').outputs;
  expect(source).toEqual(mesh);
  expect(displaced.geometry).toEqual(displaceMeshWithNoise(mesh, options));
  expect(displaced.value).toBe(sampleNoise2D(0.31, 0.72, options));
  expect(snapshot.objects.find(object => object.path === '/obj/geo1').proceduralGeometry).toBe(displaced.geometry);
  expect(Object.isFrozen(displaced.geometry)).toBe(true);
});

test('geo:noise reports invalid settings and non-mesh geometry at evaluation', () => {
  for (const [commands, code] of [
    ['set algorithm value', 'invalid-noise'],
    ['set axis w', 'invalid-noise'],
    ['set frequency 0', 'invalid-noise'],
    ['set amplitude -1', 'invalid-noise'],
    ['set octaves 0', 'invalid-noise'],
    ['set seed 0.5', 'invalid-noise'],
    ['node /geo/box geo:box\nconnect /geo/box/geometry /geo/noise/geometry', 'invalid-geometry'],
  ]) {
    const text = `node /geo/noise geo:noise\n${commands}`;
    const frame = evaluateFrame(value(compileScene({ path: 'noise.vim3d', text })), 0);
    expect({ commands, frame }).toMatchObject({ commands, frame: { diagnostics: [{ code }] } });
  }
});
