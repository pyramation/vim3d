import { fail, finite } from './types.js';

export type NoiseAlgorithm = 'perlin' | 'simplex';
export type NoiseDisplacementAxis = 'x' | 'y' | 'z';

export interface NoiseOptions {
  readonly algorithm?: NoiseAlgorithm;
  readonly seed?: number;
  readonly frequency?: number;
  readonly amplitude?: number;
  readonly octaves?: number;
  readonly lacunarity?: number;
  readonly persistence?: number;
}

export interface NoiseDisplacementOptions extends NoiseOptions {
  readonly axis?: NoiseDisplacementAxis;
}

export interface NoiseMesh {
  readonly primitive: 'mesh';
  readonly positions: readonly number[];
  readonly indices?: readonly number[];
  readonly uvs?: readonly number[];
  readonly normals?: readonly number[];
  readonly smooth?: boolean;
}

export type DisplacedNoiseMesh = Omit<NoiseMesh, 'normals'>;

export const noiseDefaults = {
  algorithm: 'perlin', seed: 0, frequency: 1, amplitude: 1, octaves: 1, lacunarity: 2, persistence: 0.5, axis: 'y',
} as const satisfies Required<NoiseDisplacementOptions>;

const diagonal = Math.SQRT1_2;
const gradients = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [diagonal, diagonal], [-diagonal, diagonal], [diagonal, -diagonal], [-diagonal, -diagonal],
];
const skew = (Math.sqrt(3) - 1) / 2;
const unskew = (3 - Math.sqrt(3)) / 6;
const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function gradient(i: number, j: number, x: number, z: number, seed: number): number {
  let n = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77) ^ seed;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  const [gx, gz] = gradients[(n ^ (n >>> 16)) & 7];
  return gx * x + gz * z;
}

function checkCell(i: number, j: number): void {
  if (![i, j, i + 1, j + 1].every(Number.isSafeInteger)) {
    fail('invalid-noise', 'Noise coordinates exceed the safe lattice range');
  }
}

function perlin(x: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(z);
  checkCell(i, j);
  const dx = x - i, dz = z - j;
  const u = fade(dx), v = fade(dz);
  return clampUnit(lerp(
    lerp(gradient(i, j, dx, dz, seed), gradient(i + 1, j, dx - 1, dz, seed), u),
    lerp(gradient(i, j + 1, dx, dz - 1, seed), gradient(i + 1, j + 1, dx - 1, dz - 1, seed), u),
    v,
  ));
}

function simplexCorner(i: number, j: number, dx: number, dz: number, seed: number): number {
  const weight = 0.5 - dx * dx - dz * dz;
  if (weight <= 0) return 0;
  const squared = weight * weight;
  return squared * squared * gradient(i, j, dx, dz, seed);
}

function simplex(x: number, z: number, seed: number): number {
  const offset = (x + z) * skew;
  const i = Math.floor(x + offset), j = Math.floor(z + offset);
  checkCell(i, j);
  const origin = (i + j) * unskew;
  const dx = x - (i - origin), dz = z - (j - origin);
  const di = dx > dz ? 1 : 0, dj = 1 - di;
  return clampUnit(70 * (
    simplexCorner(i, j, dx, dz, seed)
    + simplexCorner(i + di, j + dj, dx - di + unskew, dz - dj + unskew, seed)
    + simplexCorner(i + 1, j + 1, dx - 1 + 2 * unskew, dz - 1 + 2 * unskew, seed)
  ));
}

function seedBits(seed: number): number {
  if (!Number.isSafeInteger(seed)) fail('invalid-noise', 'Noise seed must be a safe integer');
  return seed | 0;
}

export function perlin2D(x: number, z: number, seed: number = noiseDefaults.seed): number {
  return perlin(x, z, seedBits(seed));
}

export function simplex2D(x: number, z: number, seed: number = noiseDefaults.seed): number {
  return simplex(x, z, seedBits(seed));
}

function sampler(options: NoiseOptions): (x: number, z: number) => number {
  const {
    algorithm = noiseDefaults.algorithm, seed = noiseDefaults.seed, frequency = noiseDefaults.frequency,
    amplitude = noiseDefaults.amplitude, octaves = noiseDefaults.octaves, lacunarity = noiseDefaults.lacunarity,
    persistence = noiseDefaults.persistence,
  } = options;
  if (algorithm !== 'perlin' && algorithm !== 'simplex') fail('invalid-noise', 'Noise algorithm must be perlin or simplex');
  const bits = seedBits(seed);
  if (!Number.isFinite(frequency) || frequency <= 0) fail('invalid-noise', 'Noise frequency must be positive and finite');
  if (!Number.isFinite(amplitude) || amplitude < 0) fail('invalid-noise', 'Noise amplitude must be nonnegative and finite');
  if (!Number.isInteger(octaves) || octaves < 1 || octaves > 32) fail('invalid-noise', 'Noise octaves must be an integer from 1 to 32');
  if (!Number.isFinite(lacunarity) || lacunarity <= 0) fail('invalid-noise', 'Noise lacunarity must be positive and finite');
  if (!Number.isFinite(persistence) || persistence < 0 || persistence > 1) {
    fail('invalid-noise', 'Noise persistence must be between 0 and 1');
  }
  const noise = algorithm === 'perlin' ? perlin : simplex;
  return (x, z) => {
    finite(x, 'Noise x');
    finite(z, 'Noise z');
    if (amplitude === 0) return 0;
    let u = x * frequency, v = z * frequency;
    let total = 0, weights = 0, weight = 1;
    for (let octave = 0; octave < octaves && weight > 0; octave++) {
      total += weight * noise(u, v, bits);
      weights += weight;
      u *= lacunarity;
      v *= lacunarity;
      weight *= persistence;
    }
    return amplitude * clampUnit(total / weights);
  };
}

export function sampleNoise2D(x: number, z: number, options: NoiseOptions = {}): number {
  return sampler(options)(x, z);
}

export function displaceMeshWithNoise(mesh: NoiseMesh, options: NoiseDisplacementOptions = {}): DisplacedNoiseMesh {
  if (mesh?.primitive !== 'mesh' || !Array.isArray(mesh.positions) || mesh.positions.length % 3 !== 0) {
    fail('invalid-geometry', 'Noise requires a mesh with flat x, y, z positions');
  }
  const { axis = noiseDefaults.axis } = options;
  if (axis !== 'x' && axis !== 'y' && axis !== 'z') fail('invalid-noise', 'Noise axis must be x, y or z');
  const offset = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const sample = sampler(options);
  const { primitive, positions, indices, uvs, smooth } = mesh;
  const displaced = [...positions];
  for (let i = 0; i < displaced.length; i += 3) {
    const x = finite(displaced[i], 'Mesh x');
    const y = finite(displaced[i + 1], 'Mesh y');
    const z = finite(displaced[i + 2], 'Mesh z');
    const displacement = sample(x, z);
    if (displacement !== 0) {
      const original = offset === 0 ? x : offset === 1 ? y : z;
      displaced[i + offset] = finite(original + displacement, 'Displaced mesh position');
    }
  }
  return {
    primitive, positions: displaced, ...(indices !== undefined && { indices }), ...(uvs !== undefined && { uvs }),
    ...(smooth !== undefined && { smooth }),
  };
}
