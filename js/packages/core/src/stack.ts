import { fail } from './types.js';

type Point = [number, number];

const cross = ([ax, az]: Point, [bx, bz]: Point) => ax * bz - az * bx;
const dot = ([ax, az]: Point, [bx, bz]: Point) => ax * bx + az * bz;
const sub = ([ax, az]: Point, [bx, bz]: Point): Point => [ax - bx, az - bz];
const turn = (a: Point, b: Point, c: Point) => cross(sub(b, a), sub(c, a));
const area2 = (ring: Point[]) => ring.reduce((sum, a, i) => sum + turn(ring[0], a, ring[(i + 1) % ring.length]), 0);
const minArea2 = 1e-9;

function isSimple(points: Point[]): boolean {
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return { a, b, i, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) };
  }).sort((a, b) => a.minX - b.minX);
  const straddle = (a: Point, b: Point, c: Point, d: Point) => {
    const cSide = turn(a, b, c), dSide = turn(a, b, d);
    return Math.min(cSide, dSide) <= 0 && Math.max(cSide, dSide) >= 0;
  };
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].minX <= a.maxX; j++) {
      const b = edges[j];
      const gap = Math.abs(a.i - b.i);
      if (gap === 1 || gap === points.length - 1 || a.minZ > b.maxZ || b.minZ > a.maxZ) continue;
      if (straddle(a.a, a.b, b.a, b.b) && straddle(b.a, b.b, a.a, a.b)) return false;
    }
  }
  return true;
}

export function stackGeometry(footprint: unknown, storeys: unknown, base: number, roof: unknown, path: string) {
  const invalid = (message: string): never => fail('invalid-geometry', path + ': ' + message);
  if (!Array.isArray(footprint) || footprint.length < 3 || !footprint.every(point => Array.isArray(point)
      && point.length === 2 && point.every(value => typeof value === 'number' && Number.isFinite(value)))) {
    return invalid('footprint must be at least three [x, z] points');
  }
  if (!Array.isArray(storeys) || !storeys.length) return invalid('storeys must be a nonempty array');
  if (roof !== undefined && (typeof roof !== 'string' || !roof)) return invalid('roof must be a texture asset');

  const ring = [...footprint] as Point[];
  const last = ring[ring.length - 1];
  if (last[0] === ring[0][0] && last[1] === ring[0][1]) ring.pop();
  const area = area2(ring);
  if (!Number.isFinite(area) || !(Math.abs(area) > minArea2)) return invalid('footprint must enclose an area');
  if (area < 0) ring.reverse();
  const points = ring.filter((p, i) => {
    const a = sub(p, ring[(i + ring.length - 1) % ring.length]), b = sub(ring[(i + 1) % ring.length], p);
    if (cross(a, b) !== 0) return true;
    if (dot(a, b) <= 0) return invalid('footprint edges must not double back or have zero length');
    return false;
  });
  if (!isSimple(points)) return invalid('footprint must not self-intersect');
  const edges = points.map((p, i) => sub(points[(i + 1) % points.length], p));
  const normals = edges.map(([x, z]): Point => {
    const length = Math.hypot(x, z);
    return [-z / length, x / length];
  });
  const mitres = normals.map((b, i): Point => {
    const a = normals[(i + normals.length - 1) % normals.length];
    const scale = 1 + dot(a, b);
    return [(a[0] + b[0]) / scale, (a[1] + b[1]) / scale];
  });
  const concave = edges.some((a, i) => cross(a, edges[(i + 1) % edges.length]) < 0);

  let bottom = base, distance = 0, current = points;
  const floors = storeys.map((storey, i) => {
    const label = 'storeys[' + i + ']';
    if (!storey || typeof storey !== 'object' || Array.isArray(storey)) return invalid(label + ' must be an object');
    const { height, inset = 0, material } = storey as Record<string, unknown>;
    if (typeof height !== 'number' || !Number.isFinite(bottom + height) || bottom + height <= bottom) {
      return invalid(label + '.height must be finite and positive');
    }
    if (typeof inset !== 'number' || !Number.isFinite(inset) || inset < 0) {
      return invalid(label + '.inset must be finite and non-negative');
    }
    if (material !== undefined && (typeof material !== 'string' || !material)) {
      return invalid(label + '.material must be a texture asset');
    }
    if (inset > 0) {
      distance += inset;
      const next = points.map(([x, z], j): Point => [x + distance * mitres[j][0], z + distance * mitres[j][1]]);
      if (!next.every((p, j) => p.every(Number.isFinite) && dot(sub(next[(j + 1) % next.length], p), edges[j]) > 0)
          || (concave && !isSimple(next))) {
        return invalid(label + '.inset collapses or crosses the footprint');
      }
      const renderRing = next.map(([x, z]): Point => [Math.fround(x), Math.fround(z)]);
      const renderArea = area2(renderRing);
      if (!Number.isFinite(renderArea) || !(renderArea > minArea2) ||
          !renderRing.every((p, j) => dot(sub(renderRing[(j + 1) % renderRing.length], p), edges[j]) > 0)) {
        return invalid(label + '.inset collapses the footprint at Float32 precision');
      }
      current = next;
    }
    const floor = { footprint: current, height, base: bottom, ...(typeof material === 'string' && { material }) };
    bottom += height;
    return floor;
  });
  return { primitive: 'stack', storeys: floors, ...(typeof roof === 'string' && { roof }) };
}
