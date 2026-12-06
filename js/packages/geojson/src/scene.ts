import { geodeticToScene, type GeometrySnapshot, type GeoOrigin, type Vec3 } from '@vim3d/core';

import type { GeoJSON, Geometry, Position, Properties } from './types.js';

export interface SceneCurve {
  /** A curve geometry @vim3d/threejs `createGeometry` draws as a line. */
  readonly geometry: GeometrySnapshot;
  readonly properties: Properties;
  readonly id?: string | number;
  readonly closed: boolean;
}

export interface SceneCurveOptions {
  /** Elevation in metres for positions without one; defaults to the origin's. */
  elevation?: number;
}

function lines(geometry: Geometry | null, emit: (line: Position[], closed: boolean) => void): void {
  if (!geometry) return;
  switch (geometry.type) {
  case 'LineString': emit(geometry.coordinates, false); break;
  case 'MultiLineString': geometry.coordinates.forEach(line => emit(line, false)); break;
  case 'Polygon': geometry.coordinates.forEach(ring => emit(ring, true)); break;
  case 'MultiPolygon': geometry.coordinates.forEach(polygon => polygon.forEach(ring => emit(ring, true))); break;
  case 'GeometryCollection': geometry.geometries.forEach(child => lines(child, emit)); break;
  default: break;
  }
}

/**
 * Turns every line and polygon ring into a scene-space curve around `origin`,
 * using the same local frame as Vim3D `world` (x east, y up, -z north).
 * Positions without a finite longitude and latitude are skipped.
 */
export function toSceneCurves(input: GeoJSON, origin: GeoOrigin, options: SceneCurveOptions = {}): SceneCurve[] {
  const curves: SceneCurve[] = [];
  const elevation = options.elevation ?? origin.elevation;
  const add = (geometry: Geometry | null, properties: Properties, id?: string | number) => lines(geometry, (line, closed) => {
    const vertices: Vec3[] = line.filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat))
      .map(([lon, lat, height]) => geodeticToScene(origin, lat, lon, Number.isFinite(height) ? height : elevation));
    if (vertices.length < 2) return;
    const [first, last] = [vertices[0], vertices[vertices.length - 1]];
    if (closed && first.some((v, i) => v !== last[i])) vertices.push(first);
    curves.push({ geometry: { primitive: 'curve', args: [], vertices }, properties, id, closed });
  });
  if (input.type === 'FeatureCollection') input.features.forEach(feature => add(feature.geometry, feature.properties, feature.id));
  else if (input.type === 'Feature') add(input.geometry, input.properties, input.id);
  else add(input, null);
  return curves;
}
