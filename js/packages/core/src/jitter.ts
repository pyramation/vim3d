import { isRecord, matches } from './contexts.js';
import { mix32 } from './expression.js';
import { type ContextValue, type ContextValues, fail, type Vec3 } from './types.js';

export const jitterDefaults = Object.freeze({ x: 0, y: 0, z: 0, along: 0, side: 0, scale: 0 });
type Amounts = Record<keyof typeof jitterDefaults, number>;
type Invalid = (message: string) => never;

const stride = 0x9e3779b1;
const channels = { x: 1, y: 2, z: 3, along: 4, side: 5, scale: 6 } as const;

const vector = (value: unknown, label: string, invalid: Invalid): Vec3 =>
  matches(value, 'vector3') ? value as Vec3 : invalid(label + ' must be a finite XYZ vector');

function direction(value: unknown, label: string, invalid: Invalid): Vec3 {
  if (value === undefined) return invalid('missing ' + label);
  const [x, y, z] = vector(value, label, invalid);
  const n = Math.hypot(x, y, z);
  if (!(n > 0) || !Number.isFinite(n)) return invalid(label + ' must be a nonzero finite XYZ vector');
  return [x / n, y / n, z / n];
}

function scaled(scale: unknown, factor: number, invalid: Invalid): ContextValue {
  if (scale === undefined) return factor;
  if (matches(scale, 'number')) return (scale as number) * factor;
  return vector(scale, 'scale', invalid).map(value => value * factor);
}

export function jitterPoints(points: unknown, seed: unknown, amounts: Amounts, path: string): ContextValues {
  const invalid: Invalid = message => fail('invalid-jitter', path + ': ' + message);
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  for (const [name, amount] of Object.entries(amounts)) {
    if (!Number.isFinite(amount) || amount < 0) invalid(name + ' must be a finite non-negative number');
  }
  if (amounts.scale >= 1) invalid('scale must be less than 1');
  const key = ((seed >>> 0) ^ Math.imul(Math.floor(seed / 0x100000000) >>> 0, stride)) >>> 0;

  const jitter = (index: number, position: unknown, tangent: unknown, side: unknown, scale: unknown) => {
    const at: Invalid = message => invalid(`point ${index}: ${message}`);
    const hash = mix32(key + Math.imul(index, stride));
    const random = (channel: number) => 2 * mix32(hash + Math.imul(channel, 0x85ebca6b)) / 4294967296 - 1;
    const [px, py, pz] = vector(position, 'position', at);
    const out: [number, number, number] = [px + random(channels.x) * amounts.x, py + random(channels.y) * amounts.y,
      pz + random(channels.z) * amounts.z];
    const shift = (amount: number, channel: number, label: string, value: unknown) => {
      if (amount === 0) return;
      const d = direction(value, label, at), offset = random(channel) * amount;
      for (let axis = 0; axis < 3; axis++) out[axis] += d[axis] * offset;
    };
    shift(amounts.along, channels.along, 'tangent', tangent);
    shift(amounts.side, channels.side, 'side', side);
    if (!out.every(Number.isFinite)) return at('jittered position must be finite');
    const result = { position: out } as { position: Vec3; scale?: ContextValue };
    if (amounts.scale !== 0) result.scale = scaled(scale, 1 + random(channels.scale) * amounts.scale, at);
    return result;
  };

  if (isRecord(points) && points.primitive === 'points') {
    const { vertices, tangents, sides, scales } = points;
    if (!Array.isArray(vertices)) return invalid('points geometry must have a vertices array');
    for (const [name, list] of Object.entries({ tangents, sides, scales })) {
      if (list !== undefined && (!Array.isArray(list) || list.length !== vertices.length)) {
        invalid(name + ' must be an array aligned with vertices');
      }
    }
    const results = vertices.map((vertex, index) => jitter(index, vertex,
      (tangents as unknown[] | undefined)?.[index], (sides as unknown[] | undefined)?.[index],
      (scales as unknown[] | undefined)?.[index]));
    const moved = results.map(({ position }) => position);
    const output = { ...points, vertices: moved, ...(amounts.scale !== 0 && { scales: results.map(({ scale }) => scale) }) };
    return { points: output, geometry: { primitive: 'points', vertices: moved } };
  }

  const field = isRecord(points) ? ['points', 'samples'].find(name => Array.isArray(points[name])) : undefined;
  const samples = field === undefined ? points : (points as Record<string, unknown>)[field];
  if (!Array.isArray(samples)) {
    return invalid('points must be an array, a wrapper with a points or samples array, or a points geometry');
  }
  const moved: Vec3[] = [];
  const jittered = samples.map((sample, index) => {
    if (Array.isArray(sample)) {
      const { position, scale } = jitter(index, sample, undefined, undefined, undefined);
      moved.push(position);
      return scale === undefined ? position : { position, scale };
    }
    if (!isRecord(sample)) return invalid(`point ${index}: expected an XYZ tuple or sample object`);
    const result = jitter(index, sample.position, sample.tangent, sample.side, sample.scale);
    moved.push(result.position);
    return { ...sample, ...result };
  });
  const output = field === undefined ? jittered : { ...(points as Record<string, unknown>), [field]: jittered };
  return { points: output as ContextValue, geometry: { primitive: 'points', vertices: moved } };
}
