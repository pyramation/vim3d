import { type GeoOrigin, sceneToGeodetic, type Vec3 } from '@vim3d/core';
import { type Feature, type MeshGeometry, type MultiPolygon, type Position, type Properties, toSceneFills } from '@vim3d/geojson';
import { type SourceBBox, type SourceQuery, type SourceReadOptions, type TileSourceReader } from '@vim3d/tiles';

import type { PhotoPose } from './photo-exif.js';

export const photoCamera = '/obj/photoEye';
const eye = 1.6;
const near = 0.1;
const radians = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

interface PhotoViewOptions {
  heading?: number;
  pitch?: number;
  range?: number;
  zoom?: number;
  tileBudget?: number;
}

export function photoTileZoom([west, south, east, north]: SourceBBox, preferred: number, budget: number): number {
  const x = (lon: number) => (lon + 180) / 360;
  const y = (lat: number) => (1 - Math.asinh(Math.tan(Math.max(-85.0511287798066, Math.min(85.0511287798066, lat))
    * radians)) / Math.PI) / 2;
  for (let zoom = preferred; zoom > 0; zoom--) {
    const size = 2 ** zoom;
    const width = Math.ceil(x(east) * size) - Math.floor(x(west) * size);
    const height = Math.ceil(y(south) * size) - Math.floor(y(north) * size);
    if (width * height <= budget) return zoom;
  }
  return 0;
}

export function photoView(pose: PhotoPose, options: PhotoViewOptions = {}) {
  const { heading = pose.heading, pitch = 0, range = 400, zoom = 15 } = options;
  if (heading === undefined) throw new Error('Photo needs a true-north EXIF heading or --heading');
  if (!Number.isFinite(heading) || heading < 0 || heading >= 360) throw new Error('Heading must be in [0, 360)');
  if (!Number.isFinite(pitch) || Math.abs(pitch) >= 90) throw new Error('Pitch must be between -90 and 90 degrees');
  if (!Number.isFinite(range) || range <= near || range > 2000) throw new Error('Range must be greater than 0.1 and at most 2000 metres');
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 26) throw new Error('Zoom must be an integer in [0, 26]');
  const yaw = heading * radians;
  const tilt = pitch * radians;
  const east = Math.sin(yaw), north = Math.cos(yaw);
  const forward: Vec3 = [east * Math.cos(tilt), Math.sin(tilt), -north * Math.cos(tilt)];
  const right: Vec3 = [north, 0, east];
  const up: Vec3 = [-east * Math.sin(tilt), Math.cos(tilt), north * Math.sin(tilt)];
  const x = Math.tan(pose.horizontalFov * radians / 2), y = Math.tan(pose.verticalFov * radians / 2);
  const origin: GeoOrigin = { lat: pose.lat, lon: pose.lon, elevation: pose.altitude === undefined ? 0 : pose.altitude - eye };
  const corners = [-1, 1].flatMap(u => [-1, 1].map(v => {
    const offset = (axis: 0 | 2) => range * (forward[axis] + u * x * right[axis] + v * y * up[axis]);
    return sceneToGeodetic(origin, [offset(0), 0, offset(2)]);
  }));
  const lons = [pose.lon, ...corners.map(p => pose.lon + ((p.lon - pose.lon + 540) % 360 - 180))];
  const lats = [pose.lat, ...corners.map(p => p.lat)];
  const west = Math.min(...lons), eastBound = Math.max(...lons);
  const south = Math.min(...lats), northBound = Math.max(...lats);
  const bboxes: SourceBBox[] = west < -180 ? [[west + 360, south, 180, northBound], [-180, south, eastBound, northBound]]
    : eastBound > 180 ? [[west, south, 180, northBound], [-180, south, eastBound - 360, northBound]]
      : [[west, south, eastBound, northBound]];
  const queries: SourceQuery[] = bboxes.filter(([w, , e]) => w < e).map(bbox => ({
    bbox, zoom: options.tileBudget === undefined ? zoom : photoTileZoom(bbox, zoom, options.tileBudget),
  }));
  const plane = (slope: number, side: Vec3, sign: number): Vec3 =>
    [slope * forward[0] + sign * side[0], slope * forward[1] + sign * side[1], slope * forward[2] + sign * side[2]];
  const sides = [plane(x, right, 1), plane(x, right, -1), plane(y, up, 1), plane(y, up, -1)];
  const distances = (vertex: Vec3) => {
    const delta: Vec3 = [vertex[0], vertex[1] - eye, vertex[2]];
    const depth = dot(delta, forward);
    return [depth - near, range - depth, ...sides.map(normal => dot(delta, normal))];
  };
  return { origin, forward, range, queries, distances };
}

function metres(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  if (typeof value === 'string' && !value.trim()) return;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function extrude(roof: MeshGeometry, properties: Properties, heightField?: string): MeshGeometry | undefined {
  const base = metres(properties?.min_height) ?? 0;
  const top = metres(properties?.[heightField ?? 'height']) ?? (metres(properties?.num_floors) ?? 3) * 3;
  if (top <= base) return;
  const count = roof.positions.length / 3;
  const level = (height: number) => roof.positions.map((value, i) => i % 3 === 1 ? height : value);
  const positions = [...level(top), ...level(base)];
  const indices = [...roof.indices];
  const edges = new Map<string, [number, number]>();
  for (let i = 0; i < roof.indices.length; i += 3) {
    const [a, b, c] = roof.indices.slice(i, i + 3);
    indices.push(a + count, c + count, b + count);
    for (const [start, end] of [[a, b], [b, c], [c, a]]) {
      if (!edges.delete(end + ':' + start)) edges.set(start + ':' + end, [start, end]);
    }
  }
  for (const [a, b] of edges.values()) indices.push(b, a, a + count, b, a + count, b + count);
  return { primitive: 'mesh', args: [], positions, indices };
}

function visible(mesh: MeshGeometry, distances: ReturnType<typeof photoView>['distances']): boolean {
  const vertices: number[][] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    vertices.push(distances([mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]));
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    let polygon = mesh.indices.slice(i, i + 3).map(index => vertices[index]);
    for (let plane = 0; plane < 6 && polygon.length; plane++) {
      polygon = polygon.flatMap((end, j) => {
        const start = polygon[(j + polygon.length - 1) % polygon.length];
        const a = start[plane], b = end[plane];
        if ((a < 0) === (b < 0)) return b < 0 ? [] : [end];
        const t = a / (a - b);
        const intersection = start.map((v, k) => v + t * (end[k] - v));
        return b < 0 ? [intersection] : [intersection, end];
      });
    }
    if (polygon.length) return true;
  }
  return false;
}

function overlaps(ring: Position[], [west, south, east, north]: SourceBBox): boolean {
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  for (const [x, y] of ring) {
    xMin = Math.min(xMin, x); xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
  }
  return xMin <= east && xMax >= west && yMin <= north && yMax >= south;
}

export async function buildPhotoScene(
  pose: PhotoPose, source: TileSourceReader, context: SourceReadOptions, options: PhotoViewOptions & { heightField?: string } = {},
) {
  const view = photoView(pose, options);
  const { lat, lon, elevation } = view.origin;
  const [x, y, z] = view.forward;
  const n = (value: number) => Number(value.toFixed(9)).toString();
  const ground = Math.ceil(view.range * Math.hypot(1, Math.tan(pose.horizontalFov * radians / 2),
    Math.tan(pose.verticalFov * radians / 2)));
  const lines = [
    `world origin ${n(lat)} ${n(lon)} ${n(elevation)}`,
    'view bgcolor 0.45 0.58 0.75',
    'add camera', 'name photoEye', `position 0 ${eye} 0`,
    `camera lookat ${n(x)} ${n(eye + y)} ${n(z)}`, `fovy ${n(pose.verticalFov)}`,
    `znear ${near}`, `zfar ${n(view.range)}`, 'view camera photoEye',
    'add light', 'light directional', 'rotate -40 1 0 0', 'rotate 24 0 1 0', 'diffuse 1 0.92 0.8 1',
    'add geo', 'name ground', 'diffuse 0.37 0.41 0.46 1',
    'node /geo/ground geo:extrude',
    `set footprint [[-${ground},${ground}],[${ground},${ground}],[${ground},-${ground}],[-${ground},-${ground}]]`,
    'set height 0.1', 'set base -0.1', 'connect /geo/ground/geometry /obj/ground/geometry',
  ];
  const seen = new Set<string>();
  const candidates: Feature<MultiPolygon>[] = [];
  for (const { bbox, zoom } of view.queries) {
    for await (const features of source.query(bbox, { ...context, zoom })) {
      for (const { id, geometry, properties } of features) {
        if (properties?.is_underground === true) continue;
        const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
          : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
        const coordinates = polygons.filter(([outer]) => outer && view.queries.some(query => overlaps(outer, query.bbox)));
        if (!coordinates.length) continue;
        if (id !== undefined) {
          const key = JSON.stringify([id, coordinates]);
          if (seen.has(key)) continue;
          seen.add(key);
        }
        candidates.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates }, properties });
      }
    }
  }
  const parents = new Set(candidates.map(feature => feature.properties?.building_id));
  let buildings = 0;
  for (const feature of candidates) {
    const { properties } = feature;
    if (properties?.has_parts === true && typeof properties.id === 'string' && parents.has(properties.id)) continue;
    for (const { geometry: roof } of toSceneFills(feature, view.origin)) {
      const mesh = extrude(roof, properties, options.heightField);
      if (!mesh || !visible(mesh, view.distances)) continue;
      const name = 'building' + ++buildings;
      lines.push('add geo', 'name ' + name, 'diffuse 0.76 0.67 0.54 1',
        `node /geo/${name} geo:mesh`, 'set positions ' + JSON.stringify(mesh.positions.map(v => Number(v.toFixed(3)))),
        'set indices ' + JSON.stringify(mesh.indices), `connect /geo/${name}/geometry /obj/${name}/geometry`);
    }
  }
  return { text: lines.join('\n') + '\n', buildings };
}
