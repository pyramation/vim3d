import { fail, finite, type Matrix4, type SourceLocation, type Vec3 } from './types.js';

export const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;
export const worldUp = [0, 1, 0] as const;
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3): number => Math.hypot(...a);
export const normalize = (a: Vec3): Vec3 => {
  const n = length(a);
  return n === 0 ? [0, 0, 0] : [a[0] / n, a[1] / n, a[2] / n];
};
export const column = (a: Matrix4, i: number): Vec3 => [a[i * 4], a[i * 4 + 1], a[i * 4 + 2]];
type Axes = readonly [Vec3, Vec3, Vec3];
const radians = Math.PI / 180;

export function euler([x, y, z]: Vec3): Axes {
  const [sx, sy, sz] = [x, y, z].map(a => Math.sin(a * radians));
  const [cx, cy, cz] = [x, y, z].map(a => Math.cos(a * radians));
  return [[cz * cy, sz * cy, -sy],
    [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
    [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx]];
}

export function decompose(m: Matrix4, source?: SourceLocation): { rotation: Vec3; scale: Vec3 } | undefined {
  const cols = [column(m, 0), column(m, 1), column(m, 2)] as const;
  const [sx, sy, sz] = cols.map(length);
  if (![sx, sy, sz].every(n => n > 0 && Number.isFinite(n))) return;
  const [x, y, z] = cols.map(normalize);
  if ([dot(x, y), dot(x, z), dot(y, z)].some(n => Math.abs(n) > 1e-8)) return;
  const sign = Math.sign(dot(cross(x, y), z));
  const ry = Math.asin(Math.max(-1, Math.min(1, -x[2])));
  const singular = Math.abs(Math.cos(ry)) <= 1e-8;
  const rx = singular ? 0 : Math.atan2(y[2], z[2] * sign);
  const rz = singular ? Math.atan2(-y[0], y[1]) : Math.atan2(x[1], x[0]);
  return { rotation: [finite(rx / radians, 'Rotation', source), ry / radians, rz / radians],
    scale: [sx, sy, sz * sign] };
}

export function matrix(position: Vec3, axes: Axes, sizes: Vec3): Matrix4 {
  return [...axes.flatMap((axis, i) => [...scale(axis, sizes[i]), 0]), ...position, 1];
}

export function direction(m: Matrix4, p: Vec3): Vec3 {
  return add(add(scale(column(m, 0), p[0]), scale(column(m, 1), p[1])), scale(column(m, 2), p[2]));
}

export function point(m: Matrix4, p: Vec3): Vec3 {
  return add(direction(m, p), column(m, 3));
}

export function multiply(a: Matrix4, b: Matrix4): Matrix4 {
  return matrix(point(a, column(b, 3)),
    [direction(a, column(b, 0)), direction(a, column(b, 1)), direction(a, column(b, 2))], [1, 1, 1]);
}

export function inverseDirection(m: Matrix4, p: Vec3, source?: SourceLocation): Vec3 {
  const [a, b, c] = [column(m, 0), column(m, 1), column(m, 2)];
  const u = cross(b, c), v = cross(c, a), w = cross(a, b);
  const det = dot(a, u);
  if (!det || !Number.isFinite(det)) fail('singular-parent', 'Constraint requires an invertible parent matrix', source);
  return [dot(u, p) / det, dot(v, p) / det, dot(w, p) / det];
}

export function aim(
  parent: Matrix4, origin: Vec3, target: Vec3, up: Vec3, forward: 1 | -1, sizes: Vec3,
  source?: SourceLocation,
): Axes | undefined {
  return aimDirection(parent, sub(target, origin), up, forward, sizes, source);
}

export function aimDirection(
  parent: Matrix4, delta: Vec3, up: Vec3, forward: 1 | -1, sizes: Vec3, source?: SourceLocation,
): Axes | undefined {
  if (length(delta) === 0) return;
  if (!sizes[1] || !sizes[2]) fail('zero-lookat-scale', 'Look-at requires nonzero Y and Z scale', source);
  const d = normalize(delta);
  let hint = normalize(up);
  if (length(hint) === 0 || Math.abs(dot(hint, d)) >= 1 - 1e-8) {
    const candidates: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    hint = candidates.reduce((a, b) => Math.abs(dot(b, d)) < Math.abs(dot(a, d)) ? b : a);
  }
  const z = scale(d, forward);
  const y = cross(z, normalize(cross(hint, z)));
  const localZ = scale(normalize(inverseDirection(parent, z, source)), Math.sign(sizes[2]));
  const projected = inverseDirection(parent, y, source);
  const localY = scale(normalize(sub(projected, scale(localZ, dot(localZ, projected)))), Math.sign(sizes[1]));
  const localX = cross(localY, localZ);
  return [localX, cross(localZ, localX), localZ];
}

export function sampleOpenPath(
  vertices: readonly Vec3[], transform: Matrix4, progress: number, source: SourceLocation,
): { position: Vec3; tangent: Vec3 } {
  const segments: { start: Vec3; delta: Vec3; length: number; end: number }[] = [];
  let total = 0;
  for (let i = 1; i < vertices.length; i++) {
    const delta = direction(transform, sub(vertices[i], vertices[i - 1]));
    const size = length(delta);
    if (size === 0) continue;
    total = finite(total + size, 'Camera path length', source);
    segments.push({ start: vertices[i - 1], delta, length: size, end: total });
  }
  if (!segments.length) fail('invalid-path-curve', 'Camera follow requires a nonzero world-space path length', source);
  const distance = Math.max(0, Math.min(1, progress)) * total;
  const epsilon = Number.EPSILON * total;
  const segment = distance === 0 ? segments[0]
    : segments.find(({ end }) => distance < end - epsilon) ?? segments[segments.length - 1];
  const fraction = Math.max(0, 1 - (segment.end - distance) / segment.length);
  return { position: add(point(transform, segment.start), scale(segment.delta, fraction)), tangent: segment.delta };
}

export function wrap(i: number, count: number): number {
  return (i % count + count) % count;
}
