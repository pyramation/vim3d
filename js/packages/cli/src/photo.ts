import { type BeamFootprint, geodeticToScene, type GeoOrigin, type HeightGrid, sceneToGeodetic, type Vec3 } from '@vim3d/core';
import { type Feature, type MeshGeometry, type MultiPolygon, type Position, type Properties, toSceneFills } from '@vim3d/geojson';
import { PMTilesTileBudgetError, type SourceBBox, type SourceQuery, type SourceReadOptions, type TileSourceReader } from '@vim3d/tiles';
import polygonClipping, { type MultiPolygon as ClipMultiPolygon } from 'polygon-clipping';

import type { PhotoPose } from './photo-exif.js';
import { cameraBasis, movedPhotoBounds, type PhotoCameraPose, type PhotoSearch } from './photo-fit.js';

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
  search?: PhotoSearch;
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

export function photoView(pose: PhotoPose, options: PhotoViewOptions = {}, includeMoved = true) {
  const { heading = pose.heading, pitch = 0, range = 400, zoom = 15 } = options;
  if (heading === undefined) throw new Error('Photo needs a true-north EXIF heading or --heading');
  if (!Number.isFinite(heading) || heading < 0 || heading >= 360) throw new Error('Heading must be in [0, 360)');
  if (!Number.isFinite(pitch) || Math.abs(pitch) >= 90) throw new Error('Pitch must be between -90 and 90 degrees');
  if (!Number.isFinite(range) || range <= near || range > 2000) throw new Error('Range must be greater than 0.1 and at most 2000 metres');
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 26) throw new Error('Zoom must be an integer in [0, 26]');
  const { forward, right, up } = cameraBasis({ heading, pitch });
  const x = Math.tan(pose.horizontalFov * radians / 2), y = Math.tan(pose.verticalFov * radians / 2);
  const origin: GeoOrigin = { lat: pose.lat, lon: pose.lon, elevation: pose.altitude === undefined ? 0 : pose.altitude - eye };
  let offsets: Vec3[] = [-1, 1].flatMap(u => [-1, 1].map(v => {
    const offset = (axis: 0 | 2) => range * (forward[axis] + u * x * right[axis] + v * y * up[axis]);
    return [offset(0), 0, offset(2)] as const;
  }));
  if (options.search) {
    const { headingSpan, pitchSpan, positionRadius } = options.search;
    const maxTilt = Math.min(90, Math.abs(pitch) + pitchSpan) * radians;
    const forwardMin = Math.cos(maxTilt) - y * Math.sin(maxTilt);
    const half = forwardMin > 0 ? headingSpan * radians + Math.atan(x / forwardMin) : Math.PI;
    const yaw = heading * radians;
    const arc = [yaw - half, yaw + half];
    for (let angle = -2 * Math.PI; angle <= 4 * Math.PI; angle += Math.PI / 2) {
      if (angle >= yaw - half && angle <= yaw + half) arc.push(angle);
    }
    const radius = range * Math.hypot(1, x, y);
    offsets = [[0, 0, 0], ...arc.map(angle => [radius * Math.sin(angle), 0, -radius * Math.cos(angle)] as const)]
      .flatMap(([east, , south]) => [-positionRadius, positionRadius].flatMap(dx =>
        [-positionRadius, positionRadius].map(dz => [east + dx, 0, south + dz] as const)));
    if (includeMoved) offsets.push(...movedPhotoBounds(options.search, range, x, y));
  }
  const corners = offsets.map(offset => sceneToGeodetic(origin, offset));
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

function topHeight(properties: Properties, heightField?: string): number {
  return metres(properties?.[heightField ?? 'height']) ?? (metres(properties?.num_floors) ?? 3) * 3;
}

function extrude(roof: MeshGeometry, properties: Properties, elevation: number, heightField?: string): MeshGeometry | undefined {
  const base = elevation + (metres(properties?.min_height) ?? 0);
  const top = elevation + topHeight(properties, heightField);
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

function mergeFootprints(fragments: readonly MultiPolygon['coordinates'][]): MultiPolygon['coordinates'] {
  const footprints = fragments.map((polygons): ClipMultiPolygon =>
    polygons.map(rings => rings.map(ring => ring.map(([lon, lat]) => [lon, lat]))));
  return polygonClipping.union(footprints[0], ...footprints.slice(1));
}

function insideRing(x: number, z: number, ring: readonly Vec3[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, , az] = ring[i], [bx, , bz] = ring[j];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}

export async function photoBeamObstacles(origin: GeoOrigin, from: Vec3, to: Vec3, reader: TileSourceReader,
  context: SourceReadOptions, terrainHeight: (x: number, z: number) => number | null, budget: number | undefined, heightField?: string) {
  const padding = 0.004 * Math.hypot(to[0] - from[0], to[2] - from[2]) + 20;
  const points = [from, to].flatMap(([x, , z]) => [-padding, padding].flatMap(dx => [-padding, padding].map(dz =>
    sceneToGeodetic(origin, [x + dx, 0, z + dz]))));
  const west = Math.min(...points.map(p => p.lon)), east = Math.max(...points.map(p => p.lon));
  if (east - west > 180) throw new Error('Beam corridor must not cross the antimeridian');
  const bbox: SourceBBox = [west, Math.min(...points.map(p => p.lat)), east, Math.max(...points.map(p => p.lat))];
  const zoom = budget === undefined ? 15 : photoTileZoom(bbox, 15, budget);
  const candidates: { rings: Vec3[][]; bounds: SourceBBox; object: BeamFootprint; properties: Properties }[] = [];
  for await (const features of reader.query(bbox, { ...context, zoom })) {
    for (const { id, geometry, properties } of features) {
      if (properties?.is_underground === true) continue;
      const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
      for (const polygon of polygons) {
        if (!polygon[0] || !overlaps(polygon[0], bbox)) continue;
        const rings = polygon.map(ring => ring.map(([lon, lat]) => geodeticToScene(origin, lat, lon)));
        let elevation = Infinity;
        const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const ring of rings) for (const [x, , z] of ring) {
          const height = terrainHeight(x, z);
          if (height !== null) elevation = Math.min(elevation, height);
          bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], z);
          bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], z);
        }
        const base = elevation + (metres(properties?.min_height) ?? 0);
        const top = elevation + topHeight(properties, heightField);
        if (top > base) {
          candidates.push({ rings, bounds, properties,
            object: { objectId: String(id ?? properties?.id ?? 'footprint-' + candidates.length),
              minY: base, maxY: top, rings: rings.map(ring => ring.map(([x, , z]) => [x, z])) } });
        }
      }
    }
  }
  const parts = new Set(candidates.map(({ properties }) => properties?.building_id));
  const roofs = candidates.filter(({ properties }) =>
    !(properties?.has_parts === true && typeof properties.id === 'string' && parts.has(properties.id)));
  return {
    roofAt: (x: number, z: number, ground: number) => {
      let highest = ground;
      for (const { rings: [outer, ...holes], object: { maxY: top }, bounds: [minX, minZ, maxX, maxZ] } of roofs) {
        if (top > highest && x >= minX && x <= maxX && z >= minZ && z <= maxZ && insideRing(x, z, outer) &&
          !holes.some(hole => insideRing(x, z, hole))) highest = top;
      }
      return highest;
    },
    objects: roofs.map(({ object }) => object),
  };
}

export async function buildPhotoScene(
  pose: PhotoPose, source: TileSourceReader, context: SourceReadOptions, options: PhotoViewOptions & {
    heightField?: string;
    terrain?: { grid: HeightGrid; height: (x: number, z: number) => number | null };
    sceneExtras?: readonly string[];
  } = {},
) {
  const view = photoView(pose, options);
  const { lat, lon, elevation } = view.origin;
  const n = (value: number) => Number(value.toFixed(9)).toString();
  const ground = Math.ceil(view.range * Math.hypot(1, Math.tan(pose.horizontalFov * radians / 2),
    Math.tan(pose.verticalFov * radians / 2)));
  const lines = [
    'add light', 'light directional', 'rotate -40 1 0 0', 'rotate 24 0 1 0', 'diffuse 1 0.92 0.8 1',
    'add geo', 'name ground', 'diffuse 0.37 0.41 0.46 1',
    ...(options.terrain
      ? ['node /geo/ground geo:heightfield', 'set grid ' + JSON.stringify(options.terrain.grid)]
      : ['node /geo/ground geo:extrude',
        `set footprint [[-${ground},${ground}],[${ground},${ground}],[${ground},-${ground}],[-${ground},-${ground}]]`,
        'set height 0.1', 'set base -0.1']),
    'connect /geo/ground/geometry /obj/ground/geometry', ...options.sceneExtras ?? [],
  ];
  const readCandidates = async (queries: SourceQuery[]) => {
    const seen = new Set<string>();
    const candidates: Feature<MultiPolygon>[] = [];
    const fragments = new Map<string | number, MultiPolygon['coordinates'][]>();
    for (const { bbox, zoom } of queries) {
      for await (const features of source.query(bbox, { ...context, zoom })) {
        for (const { id, geometry, properties } of features) {
          if (properties?.is_underground === true) continue;
          const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
            : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
          const coordinates = polygons.filter(([outer]) => outer && queries.some(query => overlaps(outer, query.bbox)));
          if (!coordinates.length) continue;
          if (id !== undefined) {
            const key = JSON.stringify([id, coordinates]);
            if (seen.has(key)) continue;
            seen.add(key);
            const group = fragments.get(id);
            if (group) {
              group.push(coordinates);
              continue;
            }
            fragments.set(id, [coordinates]);
          }
          candidates.push({ type: 'Feature', id, geometry: { type: 'MultiPolygon', coordinates }, properties });
        }
      }
    }
    for (const { id, geometry } of candidates) {
      const group = id === undefined ? undefined : fragments.get(id);
      if (group && group.length > 1) geometry.coordinates = mergeFootprints(group);
    }
    return candidates;
  };
  let movedCoverageLimited = false;
  const candidates = await readCandidates(view.queries).catch(error => {
    if (!options.search || options.tileBudget === undefined || !(error instanceof PMTilesTileBudgetError)) throw error;
    movedCoverageLimited = true;
    return readCandidates(photoView(pose, options, false).queries);
  });
  const parents = new Set(candidates.map(feature => feature.properties?.building_id));
  let buildings = 0;
  for (const feature of candidates) {
    const { properties } = feature;
    if (properties?.has_parts === true && typeof properties.id === 'string' && parents.has(properties.id)) continue;
    for (const { geometry: roof } of toSceneFills(feature, view.origin)) {
      let elevation = 0;
      if (options.terrain) {
        elevation = Infinity;
        for (let i = 0; i < roof.positions.length; i += 3) {
          const height = options.terrain.height(roof.positions[i], roof.positions[i + 2]);
          if (height !== null) elevation = Math.min(elevation, height);
        }
        if (elevation === Infinity) continue;
      }
      const mesh = extrude(roof, properties, elevation, options.heightField);
      if (!mesh || (!options.search && !visible(mesh, view.distances))) continue;
      const name = 'building' + ++buildings;
      lines.push('add geo', 'name ' + name, 'diffuse 0.76 0.67 0.54 1',
        `node /geo/${name} geo:mesh`, 'set positions ' + JSON.stringify(mesh.positions.map(v => Number(v.toFixed(3)))),
        'set indices ' + JSON.stringify(mesh.indices), `connect /geo/${name}/geometry /obj/${name}/geometry`);
    }
  }
  const sceneText = (camera: PhotoCameraPose) => {
    const [x, y, z] = cameraBasis(camera).forward;
    return [
      `world origin ${n(lat)} ${n(lon)} ${n(elevation)}`, 'view bgcolor 0.45 0.58 0.75',
      'add camera', 'name photoEye', `position ${n(camera.east)} ${eye} ${n(-camera.north)}`,
      `camera lookat ${n(camera.east + x)} ${n(eye + y)} ${n(-camera.north + z)}`, `fovy ${n(pose.verticalFov)}`,
      `znear ${near}`, `zfar ${n(view.range)}`, 'view camera photoEye', ...lines,
    ].join('\n') + '\n';
  };
  return { text: sceneText({ heading: options.heading ?? pose.heading!, pitch: options.pitch ?? 0, east: 0, north: 0 }),
    sceneText, buildings, origin: view.origin, movedCoverageLimited };
}
