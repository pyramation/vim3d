import { type DrapeFeature, type RibbonSection } from './drape.js';
import { add, cross, dot, length, normalize, scale, sub } from './math.js';
import { fail, type Vec3 } from './types.js';

type Pair = readonly [number, number];
const pair = (value: unknown): value is Pair =>
  Array.isArray(value) && value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);

interface Plane {
  readonly origin: Pair;
  readonly u: Pair;
  readonly v: Pair;
}

const xz: Plane = { origin: [0, 0], u: [1, 0], v: [0, 1] };

function planarBasis(plane: unknown, path: string): Plane {
  const invalid = (message: string): never => fail('invalid-geometry', path + ': ' + message);
  const { origin, u, v } = (plane === undefined ? xz : plane ?? {}) as Partial<Plane>;
  if (!pair(origin) || !pair(u) || !pair(v)) return invalid('plane needs finite origin, u and v pairs');
  const determinant = u[0] * v[1] - u[1] * v[0];
  if (!Number.isFinite(determinant) || determinant === 0) return invalid('plane needs independent u and v axes');
  return { origin, u, v };
}

export function placeDrawing(drawing: unknown, plane: unknown, path: string): DrapeFeature {
  const { origin, u, v } = planarBasis(plane, path);
  return mapDrawing(drawing, ([a, b]) => {
    const x = origin[0] + a * u[0] + b * v[0];
    const z = origin[1] + a * u[1] + b * v[1];
    return [x, 0, z];
  }, path);
}

export function mapDrawing(drawing: unknown, project: (pair: Pair) => Vec3, path: string): DrapeFeature {
  const invalid = (message: string): never => fail('invalid-geometry', path + ': ' + message);
  const place = (vertex: unknown): Vec3 => {
    if (!pair(vertex)) return invalid('drawing vertices must be finite [u, v] pairs');
    const point = project(vertex);
    if (!point.every(Number.isFinite)) return invalid('plane mapped a vertex outside finite scene coordinates');
    return point;
  };

  if (!drawing || typeof drawing !== 'object' || Array.isArray(drawing)) return invalid('drawing must be an object');
  const feature = drawing as Record<string, unknown>;
  switch (feature.kind) {
  case 'point':
    return { ...feature, kind: 'point', position: place(feature.position) };
  case 'curve':
    if (!Array.isArray(feature.vertices) || feature.vertices.length < 2) return invalid('curve needs at least two vertices');
    return { ...feature, kind: 'curve', vertices: Array.from(feature.vertices, place) };
  case 'ribbon':
    if (!Array.isArray(feature.sections) || feature.sections.length < 2) return invalid('ribbon needs at least two sections');
    return { ...feature, kind: 'ribbon', sections: Array.from(feature.sections, (section): RibbonSection => {
      if (!Array.isArray(section) || section.length !== 2) return invalid('each ribbon section needs two vertices');
      return [place(section[0]), place(section[1])];
    }) };
  default:
    return invalid('drawing kind must be point, curve or ribbon');
  }
}

const vec3 = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && Array.from(value).every(Number.isFinite);
const lift = ([x, z]: Pair): Vec3 => [x, 0, z];

function rescaleAxis([x, y, z]: Vec3): Vec3 {
  const peak = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  if (peak === 0) return [0, 0, 0];
  // A binary scale keeps proportional axes proportional before the cross product.
  const divisor = 2 ** Math.min(1023, Math.floor(Math.log2(peak)));
  return [x / divisor, y / divisor, z / divisor];
}

export function projectionFrame(raw: unknown, path: string) {
  const plane = raw as { origin?: unknown; u?: unknown; v?: unknown } | undefined;
  const explicit = vec3(plane?.origin);
  if (explicit && (!vec3(plane.u) || !vec3(plane.v))) {
    fail('invalid-geometry', path + ': a 3D plane needs finite XYZ origin, u and v triples');
  }
  const flat = explicit ? undefined : planarBasis(raw, path);
  const origin = flat ? lift(flat.origin) : (plane!.origin as Vec3);
  const u = flat ? lift(flat.u) : (plane!.u as Vec3);
  const v = flat ? lift(flat.v) : (plane!.v as Vec3);
  const scaledU = rescaleAxis(u);
  const normal = cross(scaledU, rescaleAxis(v));
  if (length(normal) === 0) {
    fail('invalid-geometry', path + ': plane needs independent u and v axes');
  }
  const x = normalize(scaledU);
  const direction = normalize(normal);
  const z = cross(direction, x);
  const toLocal = (point: Vec3): Vec3 => {
    const relative = sub(point, origin);
    return [dot(relative, x), dot(relative, direction), dot(relative, z)];
  };
  const toWorld = ([a, depth, b]: Vec3): Vec3 => add(origin, add(scale(x, a), add(scale(direction, depth), scale(z, b))));
  return {
    explicit, direction, toLocal, toWorld,
    place: ([a, b]: Pair): Vec3 => {
      const relative = add(scale(u, a), scale(v, b));
      return [dot(relative, x), 0, dot(relative, z)];
    },
  };
}
