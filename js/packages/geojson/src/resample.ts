import { simplifyLine, simplifyRing } from './simplify.js';
import { buildTopology, simplifyTopology, type Topology } from './topology.js';
import type { Feature, GeoJSON, Geometry, Position } from './types.js';

export interface ResampleOptions {
  /** Douglas-Peucker tolerance in coordinate units (degrees for WGS84). */
  tolerance?: number;
  /**
   * Target number of positions kept. The smallest tolerance that fits is found
   * by bisection; `tolerance`, when given, is the minimum used. Points are
   * never dropped, so when they alone exceed the target the result is the
   * smallest reachable, which can still be over it.
   */
  maxPositions?: number;
  /**
   * Cut lines and rings into arcs where they meet and simplify each arc once,
   * so borders that polygons share stay identical after resampling.
   */
  topology?: boolean;
}

interface Simplifier {
  line(points: Position[]): Position[];
  ring(ring: Position[]): Position[] | null;
}

function area(ring: Position[]): number {
  const [x0, y0] = ring[0];
  let sum = 0;
  for (let i = 2; i < ring.length - 1; i++) {
    sum += (ring[i - 1][0] - x0) * (ring[i][1] - y0) - (ring[i][0] - x0) * (ring[i - 1][1] - y0);
  }
  return sum;
}

function simplifier(tolerance: number, topology?: Topology): Simplifier {
  if (!topology) return { line: points => simplifyLine(points, tolerance), ring: ring => simplifyRing(ring, tolerance) };
  const rebuild = simplifyTopology(topology, tolerance);
  return {
    line: points => rebuild(points) ?? points.slice(),
    ring: ring => {
      const out = rebuild(ring);
      return out && out.length >= 4 && area(out) !== 0 ? out : null;
    },
  };
}

type Collect = (position: Position) => void;

function walkGeometry(geometry: Geometry | null, visit: Collect): void {
  if (!geometry) return;
  switch (geometry.type) {
  case 'Point': visit(geometry.coordinates); break;
  case 'MultiPoint':
  case 'LineString': geometry.coordinates.forEach(visit); break;
  case 'MultiLineString':
  case 'Polygon': geometry.coordinates.forEach(line => line.forEach(visit)); break;
  case 'MultiPolygon': geometry.coordinates.forEach(polygon => polygon.forEach(ring => ring.forEach(visit))); break;
  case 'GeometryCollection': geometry.geometries.forEach(child => walkGeometry(child, visit)); break;
  }
}

/** Calls `visit` for every position in a geometry, feature or collection. */
export function eachPosition(input: GeoJSON, visit: Collect): void {
  if (input.type === 'FeatureCollection') input.features.forEach(feature => walkGeometry(feature.geometry, visit));
  else if (input.type === 'Feature') walkGeometry(input.geometry, visit);
  else walkGeometry(input, visit);
}

export function countPositions(input: GeoJSON): number {
  let count = 0;
  eachPosition(input, () => count++);
  return count;
}

/** [minLon, minLat, maxLon, maxLat], or null when there are no positions. */
export function bbox(input: GeoJSON): [number, number, number, number] | null {
  let box: [number, number, number, number] | null = null;
  eachPosition(input, ([x, y]) => {
    if (!box) box = [x, y, x, y];
    else {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  });
  return box;
}

function simplifyPolygon(rings: Position[][], s: Simplifier): Position[][] | null {
  const outer = s.ring(rings[0] ?? []);
  if (!outer) return null;
  const holes = rings.slice(1).map(ring => s.ring(ring)).filter((ring): ring is Position[] => !!ring);
  return [outer, ...holes];
}

function simplifyGeometry(geometry: Geometry | null, s: Simplifier): Geometry | null {
  if (!geometry) return null;
  switch (geometry.type) {
  case 'Point':
  case 'MultiPoint':
    return geometry;
  case 'LineString':
    return { type: 'LineString', coordinates: s.line(geometry.coordinates) };
  case 'MultiLineString':
    return { type: 'MultiLineString', coordinates: geometry.coordinates.map(line => s.line(line)) };
  case 'Polygon': {
    const coordinates = simplifyPolygon(geometry.coordinates, s);
    return coordinates && { type: 'Polygon', coordinates };
  }
  case 'MultiPolygon': {
    const coordinates = geometry.coordinates.map(polygon => simplifyPolygon(polygon, s))
      .filter((polygon): polygon is Position[][] => !!polygon);
    return coordinates.length ? { type: 'MultiPolygon', coordinates } : null;
  }
  case 'GeometryCollection': {
    const geometries = geometry.geometries.map(child => simplifyGeometry(child, s))
      .filter((child): child is Geometry => !!child);
    return geometries.length ? { type: 'GeometryCollection', geometries } : null;
  }
  }
}

function simplifyFeature(feature: Feature, s: Simplifier): Feature | null {
  if (!feature.geometry) return feature;
  const geometry = simplifyGeometry(feature.geometry, s);
  return geometry && { ...feature, geometry };
}

function simplifyAll<T extends GeoJSON>(input: T, s: Simplifier): T | null {
  if (input.type === 'FeatureCollection') {
    const features = input.features.map(feature => simplifyFeature(feature, s))
      .filter((feature): feature is Feature => !!feature);
    return { ...input, features } as T;
  }
  if (input.type === 'Feature') return simplifyFeature(input, s) as T | null;
  return simplifyGeometry(input as Geometry, s) as T | null;
}

/**
 * Simplifies every line and ring with Douglas-Peucker. Points are kept as is.
 * Polygons and holes that collapse below four positions are dropped, and so
 * are features whose geometry disappears; a lone geometry that collapses
 * returns null. With `topology`, shared borders are simplified once and stay
 * identical in every polygon that uses them.
 */
export function resampleGeoJSON<T extends GeoJSON>(input: T, options: ResampleOptions = {}): T | null {
  const minimum = Math.max(0, options.tolerance ?? 0);
  const { maxPositions } = options;
  const topology = options.topology ? buildTopology(input) : undefined;
  const at = (tolerance: number) => simplifyAll(input, simplifier(tolerance, topology));
  const first = at(minimum);
  if (maxPositions === undefined || !first || countPositions(first) <= maxPositions) return first;
  const box = bbox(input);
  if (!box) return first;
  let lo = minimum;
  let hi = Math.max(Math.hypot(box[2] - box[0], box[3] - box[1]), minimum);
  let best = at(hi);
  for (let i = 0; i < 40 && hi - lo > hi * 1e-6; i++) {
    const mid = (lo + hi) / 2;
    const candidate = at(mid);
    if (!candidate) hi = mid;
    else if (countPositions(candidate) <= maxPositions) {
      hi = mid;
      best = candidate;
    } else lo = mid;
  }
  return best;
}
