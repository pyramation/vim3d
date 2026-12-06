import { type DrapeFeature } from './drape.js';
import { fail, finite, type Vec3 } from './types.js';

type Curve = Extract<DrapeFeature, { kind: 'curve' }>;
type Normal = readonly [number, number];

const sameXZ = (a: Vec3, b: Vec3) => a[0] === b[0] && a[2] === b[2];
const isVertex = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && Array.from(value).every(Number.isFinite);

export const offsetDefaults = { distance: 0, miterLimit: 4 };

export function offsetCurve(curve: unknown, distance: number, miterLimit: number, path: string): Curve {
  if (!curve || typeof curve !== 'object' || !('kind' in curve) || curve.kind !== 'curve' ||
      !('vertices' in curve) || !Array.isArray(curve.vertices) || !Array.from(curve.vertices).every(isVertex)) {
    fail('invalid-geometry', path + ': expected a curve with finite XYZ vertices');
  }
  if (!Number.isFinite(miterLimit) || miterLimit < 1) {
    fail('invalid-geometry', path + ': miterLimit must be finite and at least 1');
  }
  finite(distance, path + '/distance');
  const input = curve.vertices as Vec3[];
  const closed = input.length > 1 && sameXZ(input[0], input[input.length - 1]);
  const points: Vec3[] = [];
  for (const point of input) {
    if (!points.length || !sameXZ(points[points.length - 1], point)) points.push(point);
  }
  if (closed && points.length > 1) points.pop();
  if (points.length < (closed ? 3 : 2)) {
    fail('invalid-geometry', path + ': not enough noncoincident XZ vertices for the curve');
  }

  const normals: Normal[] = [];
  const count = points.length;
  for (let i = 0; distance !== 0 && i < (closed ? count : count - 1); i++) {
    const next = points[(i + 1) % count];
    const dx = next[0] - points[i][0], dz = next[2] - points[i][2];
    const length = finite(Math.hypot(dx, dz), path + '/segment length');
    normals.push([dz / length, -dx / length]);
  }

  const vertices: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = points[i];
    const append = ([nx, nz]: Normal) => vertices.push([
      finite(x + nx * distance, path + '/x'), y, finite(z + nz * distance, path + '/z'),
    ]);
    if (distance === 0) {
      vertices.push([x, y, z]);
    } else if (!closed && (i === 0 || i === count - 1)) {
      append(normals[i === 0 ? 0 : i - 1]);
    } else {
      const before = normals[(i + count - 1) % count], after = normals[i];
      const nx = before[0] + after[0], nz = before[1] + after[1];
      const length = Math.hypot(nx, nz);
      const ratio = 2 / length;
      if (ratio <= miterLimit) {
        append([nx / length * ratio, nz / length * ratio]);
      } else {
        append(before);
        append(after);
      }
    }
  }
  if (closed) vertices.push(vertices[0]);
  return { ...curve, kind: 'curve', vertices };
}
