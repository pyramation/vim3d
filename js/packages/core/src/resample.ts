import { cross, normalize } from './math.js';
import { fail, type Vec3 } from './types.js';

const MAX_SAMPLES = 100_000;

const isVertex = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && Array.from(value).every(Number.isFinite);

export function resampleCurve(curve: unknown, length: number | undefined, count: number | undefined, path: string,
  loop: boolean, phase: number) {
  if (!curve || typeof curve !== 'object') fail('invalid-geometry', path + ': expected a curve');
  const { kind, primitive, vertices } = curve as Record<string, unknown>;
  if ((kind !== 'curve' && primitive !== 'curve') || !Array.isArray(vertices) || vertices.length < 2) {
    fail('invalid-geometry', path + ': curve needs at least two finite XYZ vertices');
  }
  if ((length === undefined) === (count === undefined)) {
    fail('invalid-geometry', path + ': set exactly one of length or count');
  }
  if (length !== undefined && (!Number.isFinite(length) || length <= 0)) {
    fail('invalid-geometry', path + ': length must be positive and finite');
  }
  if (count !== undefined && (!Number.isSafeInteger(count) || count <= 0)) {
    fail('invalid-geometry', path + ': count must be a positive safe integer');
  }
  if (!Number.isFinite(phase) || (!loop && phase !== 0)) {
    fail('invalid-geometry', path + ': phase must be finite and requires loop');
  }

  const segments: { from: Vec3; to: Vec3; delta: Vec3; length: number; end: number }[] = [];
  let total = 0;
  const first: unknown = vertices[0];
  if (!isVertex(first)) fail('invalid-geometry', path + ': curve needs finite XYZ vertices');
  let from: Vec3 = first;
  for (let i = 1; i < vertices.length + Number(loop); i++) {
    const to: unknown = vertices[i % vertices.length];
    if (!isVertex(to)) fail('invalid-geometry', path + ': curve needs finite XYZ vertices');
    const delta: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const span = Math.hypot(...delta);
    if (span === 0) continue;
    total += span;
    if (!Number.isFinite(total)) fail('invalid-geometry', path + ': curve length must be finite');
    segments.push({ from, to, delta, length: span, end: total });
    from = to;
  }
  if (segments.length === 0) fail('invalid-geometry', path + ': curve must have nonzero length');

  let intervals = count ?? 1;
  if (length !== undefined) {
    const ratio = total / length;
    intervals = Math.max(1, Math.ceil(ratio * (1 - Number.EPSILON)));
  }
  if (!Number.isSafeInteger(intervals) || intervals >= MAX_SAMPLES) {
    fail('invalid-geometry', path + ': too many resample points (maximum ' + MAX_SAMPLES + ')');
  }

  const points: { position: Vec3; tangent: Vec3; side: Vec3; up: Vec3; distance: number; index: number }[] = [];
  const epsilon = Number.EPSILON * total;
  const offset = phase - Math.floor(phase);
  let segment = 0, previousDistance = 0;
  const sampleCount = intervals + Number(!loop);
  for (let i = 0; i < sampleCount; i++) {
    const fraction = i / intervals + offset;
    const distance = (loop ? fraction % 1 : fraction) * total;
    if (distance < previousDistance) segment = 0;
    previousDistance = distance;
    while (distance !== 0 && segment + 1 < segments.length && distance >= segments[segment].end - epsilon) segment++;
    const { from, to, delta: [dx, dy, dz], length: span } = segments[segment];
    const start = segment === 0 ? 0 : segments[segment - 1].end;
    const t = Math.max(0, (distance - start) / span);
    const position: Vec3 = distance === 0 ? from : !loop && i === intervals ? to : [from[0] + t * dx, from[1] + t * dy, from[2] + t * dz];
    const tangent: Vec3 = [dx / span, dy / span, dz / span];
    const horizontal = Math.hypot(dx, dz);
    const side: Vec3 = horizontal === 0 ? [1, 0, 0] : [dz === 0 ? 0 : -dz / horizontal, 0, dx / horizontal];
    points.push({ position, tangent, side, up: normalize(cross(side, tangent)), distance, index: i });
  }
  return {
    geometry: {
      primitive: 'points',
      vertices: points.map(point => point.position),
      tangents: points.map(point => point.tangent),
      sides: points.map(point => point.side),
    },
    points,
  };
}
