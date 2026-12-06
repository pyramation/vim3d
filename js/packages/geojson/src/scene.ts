import { drapeFeature, geodeticToScene, ribbonMesh, type DrapeOptions, type GeometrySnapshot, type GeoOrigin,
  type Heightfield, type RibbonSection, type Vec3 } from '@vim3d/core';
import earcut from 'earcut';

import type { GeoJSON, Geometry, Position, Properties } from './types.js';

export interface SceneCurve {
  /** A curve geometry @vim3d/threejs draws as a line. */
  readonly geometry: GeometrySnapshot;
  readonly properties: Properties;
  readonly id?: string | number;
  readonly closed: boolean;
}

interface ProjectionOptions {
  /** Elevation in metres for positions without one; defaults to the origin's. */
  elevation?: number;
}

export interface SceneCurveOptions extends ProjectionOptions {
  /** Drape projected XZ positions; replaces their Y with sampled terrain plus offset. */
  drape?: DrapeOptions & { readonly heightfield: Heightfield };
}

export interface ScenePoint {
  readonly position: Vec3;
  readonly properties: Properties;
  readonly id?: string | number;
}

export interface MeshGeometry {
  readonly primitive: 'mesh';
  readonly args: readonly number[];
  /** Flat x, y, z vertices. */
  readonly positions: number[];
  /** Vertex triples, wound counter-clockwise seen from above (+y). */
  readonly indices: number[];
}

export interface SceneMesh {
  /** A `mesh` geometry, the same shape the `geo:mesh` node outputs. */
  readonly geometry: MeshGeometry;
  readonly properties: Properties;
  readonly id?: string | number;
}

export interface SceneRibbonOptions extends SceneCurveOptions {
  /** Ribbon width in metres; defaults to 1. */
  width?: number;
  /** Feature property holding a width in metres, used when it is a positive number. */
  widthProperty?: string;
}

type Emit = (geometry: Geometry | null, properties: Properties, id?: string | number) => void;

function eachFeature(input: GeoJSON, emit: Emit): void {
  if (input.type === 'FeatureCollection') input.features.forEach(feature => emit(feature.geometry, feature.properties, feature.id));
  else if (input.type === 'Feature') emit(input.geometry, input.properties, input.id);
  else emit(input, null);
}

function eachGeometry(geometry: Geometry | null, visit: (geometry: Geometry) => void): void {
  if (!geometry) return;
  if (geometry.type === 'GeometryCollection') geometry.geometries.forEach(child => eachGeometry(child, visit));
  else visit(geometry);
}

const finite = ([lon, lat]: Position) => Number.isFinite(lon) && Number.isFinite(lat);

function projector(origin: GeoOrigin, options: ProjectionOptions) {
  const elevation = options.elevation ?? origin.elevation;
  return (positions: Position[]): Vec3[] => positions.filter(finite)
    .map(([lon, lat, height]) => geodeticToScene(origin, lat, lon, Number.isFinite(height) ? height : elevation));
}

function lines(geometry: Geometry | null, emit: (line: Position[], closed: boolean) => void): void {
  eachGeometry(geometry, child => {
    switch (child.type) {
    case 'LineString': emit(child.coordinates, false); break;
    case 'MultiLineString': child.coordinates.forEach(line => emit(line, false)); break;
    case 'Polygon': child.coordinates.forEach(ring => emit(ring, true)); break;
    case 'MultiPolygon': child.coordinates.forEach(polygon => polygon.forEach(ring => emit(ring, true))); break;
    default: break;
    }
  });
}

/**
 * Turns every line and polygon ring into a scene-space curve around `origin`,
 * using the same local frame as Vim3D `world` (x east, y up, -z north).
 * Positions without a finite longitude and latitude are skipped.
 */
export function toSceneCurves(input: GeoJSON, origin: GeoOrigin, options: SceneCurveOptions = {}): SceneCurve[] {
  const curves: SceneCurve[] = [];
  const project = projector(origin, options);
  eachFeature(input, (geometry, properties, id) => lines(geometry, (line, closed) => {
    const vertices = project(line);
    if (vertices.length < 2) return;
    const [first, last] = [vertices[0], vertices[vertices.length - 1]];
    if (closed && first.some((v, i) => v !== last[i])) vertices.push(first);
    const { drape } = options;
    const sampled = drape ? drapeFeature(drape.heightfield, { kind: 'curve', vertices }, drape)?.vertices : vertices;
    if (sampled) curves.push({ geometry: { primitive: 'curve', args: [], vertices: sampled }, properties, id, closed });
  }));
  return curves;
}

/**
 * Every `Point` and `MultiPoint` position as a scene-space point with its
 * feature's `properties` and `id`, for labels, trees and other markers.
 */
export function toScenePoints(input: GeoJSON, origin: GeoOrigin, options: SceneCurveOptions = {}): ScenePoint[] {
  const points: ScenePoint[] = [];
  const project = projector(origin, options);
  eachFeature(input, (geometry, properties, id) => eachGeometry(geometry, child => {
    const positions = child.type === 'Point' ? [child.coordinates] : child.type === 'MultiPoint' ? child.coordinates : [];
    for (const position of project(positions)) {
      const { drape } = options;
      const sampled = drape ? drapeFeature(drape.heightfield, { kind: 'point', position }, drape)?.position : position;
      if (sampled) points.push({ position: sampled, properties, id });
    }
  }));
  return points;
}

function mesh(positions: number[], indices: number[]): MeshGeometry {
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const up = (positions[b + 2] - positions[a + 2]) * (positions[c] - positions[a])
      - (positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]);
    if (up < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return { primitive: 'mesh', args: [], positions, indices };
}

function openRing(ring: Vec3[]): Vec3[] {
  const [first, last] = [ring[0], ring[ring.length - 1]];
  return ring.length > 1 && first[0] === last[0] && first[2] === last[2] ? ring.slice(0, -1) : ring;
}

/**
 * Every polygon (each part of a `MultiPolygon` on its own) as a flat,
 * upward-facing triangle mesh with its holes cut out.
 */
export function toSceneFills(input: GeoJSON, origin: GeoOrigin, options: ProjectionOptions = {}): SceneMesh[] {
  const meshes: SceneMesh[] = [];
  const project = projector(origin, options);
  const fill = (rings: Position[][], properties: Properties, id?: string | number) => {
    const [outer, ...holes] = rings.map(ring => openRing(project(ring)));
    if (!outer || outer.length < 3) return;
    const kept = [outer, ...holes.filter(hole => hole.length >= 3)];
    const positions: number[] = [];
    const flat: number[] = [];
    const starts: number[] = [];
    for (const ring of kept) {
      if (ring !== outer) starts.push(positions.length / 3);
      for (const [x, y, z] of ring) {
        positions.push(x, y, z);
        flat.push(x, z);
      }
    }
    const indices = earcut(flat, starts.length ? starts : undefined, 2);
    if (indices.length) meshes.push({ geometry: mesh(positions, indices), properties, id });
  };
  eachFeature(input, (geometry, properties, id) => eachGeometry(geometry, child => {
    if (child.type === 'Polygon') fill(child.coordinates, properties, id);
    else if (child.type === 'MultiPolygon') child.coordinates.forEach(polygon => fill(polygon, properties, id));
  }));
  return meshes;
}

const MITER_LIMIT = 2;

function ribbon(line: Vec3[], width: number): RibbonSection[] | null {
  let points = line.filter((p, i) => i === 0 || p[0] !== line[i - 1][0] || p[2] !== line[i - 1][2]);
  const [first, last] = [points[0], points[points.length - 1]];
  const closed = points.length > 3 && first[0] === last[0] && first[2] === last[2];
  if (closed) points = points.slice(0, -1);
  if (points.length < 2) return null;
  const count = points.length;
  const half = width / 2;
  const segments = closed ? count : count - 1;
  const normals: [number, number][] = [];
  const lengths: number[] = [];
  for (let i = 0; i < segments; i++) {
    const [p, q] = [points[i], points[(i + 1) % count]];
    const [dx, dz] = [q[0] - p[0], q[2] - p[2]];
    const length = Math.hypot(dx, dz);
    normals.push([-dz / length, dx / length]);
    lengths.push(length);
  }
  const sections: RibbonSection[] = [];
  const section = ([x, y, z]: Vec3, [nx, nz]: [number, number], scale: number) =>
    sections.push([[x + nx * scale, y, z + nz * scale], [x - nx * scale, y, z - nz * scale]]);
  points.forEach((point, i) => {
    const before = closed ? (i + count - 1) % count : i - 1;
    const after = i < segments ? i : -1;
    if (before < 0 || after < 0) return section(point, normals[Math.max(before, after)], half);
    const [a, b] = [normals[before], normals[after]];
    const [mx, mz] = [a[0] + b[0], a[1] + b[1]];
    const length = Math.hypot(mx, mz);
    const cos = length / 2;
    const reach = cos > 0 ? half * Math.sqrt(Math.max(0, 1 - cos * cos)) / cos : Infinity;
    if (cos >= 1 / MITER_LIMIT && reach <= Math.min(lengths[before], lengths[after])) {
      section(point, [mx / length, mz / length], half / cos);
    } else {
      section(point, a, half);
      section(point, b, half);
    }
  });
  if (closed) sections.push(sections[0]);
  return sections;
}

/**
 * Every line (not polygon rings) as a flat, upward-facing strip of the given
 * width around its centerline, for streets and paths. Corners are mitered;
 * corners sharper than the miter limit, or whose miter would reach past the
 * next vertex, are beveled. A line that ends where it starts joins up.
 */
export function toSceneRibbons(input: GeoJSON, origin: GeoOrigin, options: SceneRibbonOptions = {}): SceneMesh[] {
  const meshes: SceneMesh[] = [];
  const project = projector(origin, options);
  eachFeature(input, (geometry, properties, id) => {
    const value = options.widthProperty ? properties?.[options.widthProperty] : undefined;
    const width = typeof value === 'number' && value > 0 && Number.isFinite(value) ? value : options.width ?? 1;
    eachGeometry(geometry, child => {
      const parts = child.type === 'LineString' ? [child.coordinates] : child.type === 'MultiLineString' ? child.coordinates : [];
      for (const part of parts) {
        const sections = ribbon(project(part), width);
        if (!sections) continue;
        const { drape } = options;
        const sampled = drape ? drapeFeature(drape.heightfield, { kind: 'ribbon', sections }, drape)?.sections : sections;
        if (sampled) meshes.push({ geometry: ribbonMesh(sampled), properties, id });
      }
    });
  });
  return meshes;
}
