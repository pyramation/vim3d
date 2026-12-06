import { isRecord, matches } from './contexts.js';
import { type ContextValue, fail, type Vec3 } from './types.js';

type Edge = readonly [Vec3, Vec3];
type Triangle = readonly [Vec3, Vec3, Vec3];

const isPoint = (value: unknown): value is Vec3 => matches(value, 'vector3');
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const side = (a: Vec3, b: Vec3, p: Vec3) =>
  (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]);

function edgeDistance([x, , z]: Vec3, [[ax, , az], [bx, , bz]]: Edge): number {
  const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
  if (length === 0) return Math.hypot(x - ax, z - az);
  const ux = dx / length, uz = dz / length;
  const along = Math.min(length, Math.max(0, (x - ax) * ux + (z - az) * uz));
  return Math.hypot((x - ax) - along * ux, (z - az) - along * uz);
}

function inside(point: Vec3, [a, b, c]: Triangle): boolean {
  const area = side(a, b, c);
  if (area === 0) return false;
  const sign = Math.sign(area);
  return sign * side(a, b, point) >= 0 && sign * side(b, c, point) >= 0 && sign * side(c, a, point) >= 0;
}

function obstacleTest(obstacle: unknown, clearance: number, path: string): (point: Vec3) => boolean {
  const edges: Edge[] = [], triangles: Triangle[] = [];
  if (obstacle !== undefined) {
    if (!isRecord(obstacle)) fail('invalid-geometry', path + ': expected a curve or ribbon obstacle');
    if (obstacle.kind === 'curve' || obstacle.primitive === 'curve') {
      const { vertices } = obstacle;
      if (!Array.isArray(vertices) || vertices.length < 2 || !vertices.every(isPoint)) {
        fail('invalid-geometry', path + ': curve needs at least two finite XYZ vertices');
      }
      for (let i = 1; i < vertices.length; i++) edges.push([vertices[i - 1], vertices[i]]);
    } else if (obstacle.kind === 'ribbon') {
      const { sections } = obstacle;
      const isSection = (section: unknown): section is Edge =>
        Array.isArray(section) && section.length === 2 && section.every(isPoint);
      if (!Array.isArray(sections) || sections.length < 2 || !sections.every(isSection)) {
        fail('invalid-geometry', path + ': ribbon needs at least two pairs of finite XYZ vertices');
      }
      for (let i = 1; i < sections.length; i++) {
        const [a, b] = sections[i - 1], [c, d] = sections[i];
        triangles.push([a, b, c], [b, d, c]);
        edges.push([a, b], [a, c], [b, c], [b, d], [c, d]);
      }
    } else fail('invalid-geometry', path + ': expected a curve or ribbon obstacle');
  }
  return point => triangles.some(triangle => inside(point, triangle)) ||
    (clearance > 0 && edges.some(edge => edgeDistance(point, edge) < clearance));
}

function overlapTest(radius: number): (point: Vec3) => boolean {
  if (radius === 0) return () => false;
  const diameter = 2 * radius, cells = new Map<string, Vec3[]>();
  const all: Vec3[] = [], unindexed: Vec3[] = [];
  return point => {
    const x = Math.floor(point[0] / diameter), z = Math.floor(point[2] / diameter);
    const indexed = Number.isFinite(diameter) && Number.isSafeInteger(x) && Number.isSafeInteger(z);
    const overlaps = (other: Vec3) => distance(point, other) < diameter;
    if ((indexed ? unindexed : all).some(overlaps)) return true;
    if (indexed) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (cells.get(`${x + dx}:${z + dz}`)?.some(overlaps)) return true;
        }
      }
      const key = `${x}:${z}`, cell = cells.get(key);
      if (cell) cell.push(point);
      else cells.set(key, [point]);
    } else unindexed.push(point);
    all.push(point);
    return false;
  };
}

export function filterPoints(source: ContextValue | undefined, obstacle: unknown, clearance: number,
  overlapRadius: number, path: string): ContextValue[] {
  if (!Number.isFinite(clearance) || clearance < 0) fail('invalid-geometry', path + ': clearance must be nonnegative and finite');
  if (!Number.isFinite(overlapRadius) || overlapRadius < 0) fail('invalid-geometry', path + ': overlapRadius must be nonnegative and finite');
  const points = isRecord(source) ? source.points ?? source.samples : source;
  if (!Array.isArray(points)) fail('invalid-geometry', path + ': expected a points array');
  const blocked = obstacleTest(obstacle, clearance, path), overlaps = overlapTest(overlapRadius);
  return points.filter((sample, i) => {
    const position = isRecord(sample) ? sample.position : sample;
    if (!isPoint(position)) fail('invalid-geometry', path + ': point ' + i + ' needs a finite XYZ position');
    return !blocked(position) && !overlaps(position);
  });
}
