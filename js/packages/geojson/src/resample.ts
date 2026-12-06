import { simplifyLine, simplifyRing } from './simplify.js';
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

function simplifyPolygon(rings: Position[][], tolerance: number): Position[][] | null {
  const outer = simplifyRing(rings[0] ?? [], tolerance);
  if (!outer) return null;
  const holes = rings.slice(1).map(ring => simplifyRing(ring, tolerance)).filter((ring): ring is Position[] => !!ring);
  return [outer, ...holes];
}

function simplifyGeometry(geometry: Geometry | null, tolerance: number): Geometry | null {
  if (!geometry) return null;
  switch (geometry.type) {
  case 'Point':
  case 'MultiPoint':
    return geometry;
  case 'LineString':
    return { type: 'LineString', coordinates: simplifyLine(geometry.coordinates, tolerance) };
  case 'MultiLineString':
    return { type: 'MultiLineString', coordinates: geometry.coordinates.map(line => simplifyLine(line, tolerance)) };
  case 'Polygon': {
    const coordinates = simplifyPolygon(geometry.coordinates, tolerance);
    return coordinates && { type: 'Polygon', coordinates };
  }
  case 'MultiPolygon': {
    const coordinates = geometry.coordinates.map(polygon => simplifyPolygon(polygon, tolerance))
      .filter((polygon): polygon is Position[][] => !!polygon);
    return coordinates.length ? { type: 'MultiPolygon', coordinates } : null;
  }
  case 'GeometryCollection': {
    const geometries = geometry.geometries.map(child => simplifyGeometry(child, tolerance))
      .filter((child): child is Geometry => !!child);
    return geometries.length ? { type: 'GeometryCollection', geometries } : null;
  }
  }
}

function simplifyFeature(feature: Feature, tolerance: number): Feature | null {
  if (!feature.geometry) return feature;
  const geometry = simplifyGeometry(feature.geometry, tolerance);
  return geometry && { ...feature, geometry };
}

function simplifyAll<T extends GeoJSON>(input: T, tolerance: number): T | null {
  if (input.type === 'FeatureCollection') {
    const features = input.features.map(feature => simplifyFeature(feature, tolerance))
      .filter((feature): feature is Feature => !!feature);
    return { ...input, features } as T;
  }
  if (input.type === 'Feature') return simplifyFeature(input, tolerance) as T | null;
  return simplifyGeometry(input as Geometry, tolerance) as T | null;
}

/**
 * Simplifies every line and ring with Douglas-Peucker. Points are kept as is.
 * Polygons and holes that collapse below four positions are dropped, and so
 * are features whose geometry disappears; a lone geometry that collapses
 * returns null.
 */
export function resampleGeoJSON<T extends GeoJSON>(input: T, options: ResampleOptions = {}): T | null {
  const minimum = Math.max(0, options.tolerance ?? 0);
  const { maxPositions } = options;
  const first = simplifyAll(input, minimum);
  if (maxPositions === undefined || !first || countPositions(first) <= maxPositions) return first;
  const box = bbox(input);
  if (!box) return first;
  let lo = minimum;
  let hi = Math.max(Math.hypot(box[2] - box[0], box[3] - box[1]), minimum);
  let best = simplifyAll(input, hi);
  for (let i = 0; i < 40 && hi - lo > hi * 1e-6; i++) {
    const mid = (lo + hi) / 2;
    const candidate = simplifyAll(input, mid);
    if (!candidate) hi = mid;
    else if (countPositions(candidate) <= maxPositions) {
      hi = mid;
      best = candidate;
    } else lo = mid;
  }
  return best;
}
