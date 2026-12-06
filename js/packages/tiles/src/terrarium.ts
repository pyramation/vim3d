import { geodeticToScene, type GeoOrigin, Heightfield, type HeightGrid, sceneToGeodetic } from '@vim3d/core';
import { Buffer } from 'buffer';
import png from 'pngjs/browser.js';

import { positiveInteger, type SourceBBox, type SourceReadOptions } from './source.js';

/** Metric scene bounds: [minX, minZ, maxX, maxZ]. */
export type ElevationBounds = readonly [number, number, number, number];

export type TerrariumConfig = {
  readonly origin: GeoOrigin;
  readonly zoom: number;
  readonly url: string;
  readonly maxTiles?: number;
  readonly spacing?: number;
} & ({ readonly bbox: SourceBBox; readonly sceneBounds?: never }
   | { readonly bbox?: never; readonly sceneBounds: ElevationBounds });

export interface TerrariumElevation {
  readonly bounds: ElevationBounds;
  readonly height: (x: number, z: number) => number | null;
  readonly grid: HeightGrid;
  readonly datum: number;
  readonly tileCount: number;
}

const rad = Math.PI / 180;
const size = 256;
const maxTileBytes = 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function terrariumHeight(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

function pixel(lat: number, lon: number, tiles: number) {
  return [(lon + 180) / 360 * tiles * size - 0.5,
    (1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2 * tiles * size - 0.5];
}

async function readTerrariumPng(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Terrarium tile has no response body');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    if (Number(response.headers.get('content-length')) > maxTileBytes) throw new Error('Terrarium tile exceeds 1 MiB');
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxTileBytes) throw new Error('Terrarium tile exceeds 1 MiB');
      chunks.push(chunk.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks, length);
  if (length < 33 || !bytes.subarray(0, 8).equals(pngSignature) || bytes.readUInt32BE(8) !== 13 ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== size ||
    bytes.readUInt32BE(20) !== size || bytes[28] !== 0) {
    throw new Error('Expected non-interlaced 256x256 Terrarium PNG tiles');
  }
  for (let offset = 33; offset <= length - 12;) {
    const chunkLength = bytes.readUInt32BE(offset);
    const kind = bytes.toString('ascii', offset + 4, offset + 8);
    if (kind === 'IHDR' || chunkLength > length - offset - 12) throw new Error('Invalid Terrarium PNG chunk');
    if (kind === 'IEND') {
      if (chunkLength !== 0 || offset + 12 !== length) throw new Error('Invalid Terrarium PNG chunk');
      return png.PNG.sync.read(bytes).data;
    }
    offset += chunkLength + 12;
  }
  throw new Error('Invalid Terrarium PNG chunk');
}

function rectangle(bounds: unknown): bounds is ElevationBounds {
  return Array.isArray(bounds) && bounds.length === 4 && Array.from(bounds).every(Number.isFinite) &&
    bounds[0] < bounds[2] && bounds[1] < bounds[3];
}

function projectBounds(origin: GeoOrigin, [west, south, east, north]: SourceBBox): ElevationBounds {
  const longitudes = [west, east];
  // East and north are proportional to sin and cos of the longitude offset, respectively.
  for (let lon = origin.lon + Math.ceil((west - origin.lon) / 90) * 90; lon < east; lon += 90) {
    if (lon > west) longitudes.push(lon);
  }
  const points = longitudes.flatMap(lon => {
    const latitudes = [south, north];
    if (south < 0 && north > 0) latitudes.push(0);
    const stationary = Math.atan2(-Math.cos(origin.lat * rad),
      Math.sin(origin.lat * rad) * Math.cos((lon - origin.lon) * rad)) / rad;
    const lat = stationary + Math.ceil((south - stationary) / 180) * 180;
    if (lat > south && lat < north) latitudes.push(lat);
    return latitudes.map(latitude => geodeticToScene(origin, latitude, lon));
  });
  return [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[2])),
    Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[2]))];
}

/** Read a bounded Terrarium XYZ view and sample its triangulated height grid. */
export async function readTerrarium(config: TerrariumConfig, {
  signal, fetch: fetchTile = globalThis.fetch,
}: SourceReadOptions): Promise<TerrariumElevation> {
  const { url: template, bbox, sceneBounds, origin, zoom, spacing = 40, maxTiles = 24 } = config;
  const maxLatitude = 85.0511287798066;
  if (typeof template !== 'string' || !template.startsWith('https://') || !['{x}', '{y}', '{z}'].every(token => template.includes(token))) {
    throw new Error('Terrain URL must be an HTTPS Terrarium template with {z}, {x}, and {y}');
  }
  if (!Number.isSafeInteger(zoom) || zoom < 0 || zoom > 24) throw new RangeError('Expected a Terrarium zoom from 0 to 24');
  if (!origin || ![origin.lat, origin.lon, origin.elevation].every(Number.isFinite) ||
      Math.abs(origin.lat) > maxLatitude || Math.abs(origin.lon) > 180) throw new RangeError('Invalid Terrarium scene origin');
  if (!Number.isFinite(spacing) || spacing <= 0) throw new RangeError('Invalid Terrarium grid spacing');
  positiveInteger(maxTiles, 'maxTiles');
  if (maxTiles > 24) throw new RangeError('Terrarium maxTiles cannot exceed 24');
  let bounds: ElevationBounds;
  if (sceneBounds !== undefined) {
    if (bbox !== undefined || !rectangle(sceneBounds)) throw new RangeError('Expected nonempty metric Terrarium bounds');
    bounds = [...sceneBounds];
  } else {
    if (!rectangle(bbox) || bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -maxLatitude || bbox[3] > maxLatitude) {
      throw new RangeError('Expected nonempty WGS84 Terrarium bounds within Web Mercator');
    }
    bounds = projectBounds(origin, bbox);
  }
  if (!rectangle(bounds)) throw new RangeError('Terrarium bounds cannot form a local scene grid');
  const [minX, minZ, maxX, maxZ] = bounds;
  signal.throwIfAborted();
  const tiles = 2 ** zoom;
  const columns = Math.max(2, Math.ceil((maxX - minX) / spacing) + 1);
  const rows = Math.max(2, Math.ceil((maxZ - minZ) / spacing) + 1);
  if (columns * rows > 1_000_000) throw new RangeError('Terrarium grid exceeds 1,000,000 samples');
  const dx = (maxX - minX) / (columns - 1), dz = (maxZ - minZ) / (rows - 1);
  const samples = Array.from({ length: columns * rows }, (_, i) => {
    const loc = sceneToGeodetic(origin, [minX + i % columns * dx, 0, minZ + Math.floor(i / columns) * dz]);
    return pixel(loc.lat, loc.lon, tiles);
  });
  const reference = pixel(origin.lat, origin.lon, tiles);
  const indices = new Map<string, [number, number]>();
  const tileIndex = (x: number, y: number): [number, number] => [
    ((Math.floor(x / size) % tiles) + tiles) % tiles, Math.max(0, Math.min(tiles - 1, Math.floor(y / size))),
  ];
  const include = ([x, y]: number[]) => {
    for (const i of [Math.floor(x), Math.floor(x) + 1]) for (const j of [Math.floor(y), Math.floor(y) + 1]) {
      const index = tileIndex(i, j);
      indices.set(index.join('/'), index);
    }
    if (indices.size > maxTiles) throw new Error(`Terrain view exceeds the ${maxTiles}-tile budget`);
  };
  for (const coords of samples) include(coords);
  include(reference);
  const sources = new Map(await Promise.all([...indices.entries()].map(async ([key, [x, y]]) => {
    const url = template.replaceAll('{z}', String(zoom)).replaceAll('{x}', String(x)).replaceAll('{y}', String(y));
    const response = await fetchTile(url, { signal, redirect: 'error' });
    if (!response.ok) throw new Error('Terrarium tile request failed: ' + response.status + ' ' + key);
    return [key, await readTerrariumPng(response)] as const;
  })));
  const value = (x: number, y: number) => {
    const rgba = sources.get(tileIndex(x, y).join('/'))!;
    const i = (((y % size + size) % size) * size + (x % size + size) % size) * 4;
    return terrariumHeight(rgba[i], rgba[i + 1], rgba[i + 2]);
  };
  const height = ([px, py]: number[]) => {
    const x = Math.floor(px), y = Math.floor(py), u = px - x, v = py - y;
    return (value(x, y) * (1 - u) + value(x + 1, y) * u) * (1 - v) +
      (value(x, y + 1) * (1 - u) + value(x + 1, y + 1) * u) * v;
  };
  const datum = height(reference);
  const grid: HeightGrid = { columns, rows, ...(sceneBounds ? { origin: [minX, minZ], spacing: [dx, dz] } : { extent: bounds }),
    heights: samples.map(p => Math.round((height(p) - datum) * 100) / 100) };
  const field = new Heightfield(grid);
  return { bounds, grid, height: (x, z) => x < minX || x > maxX || z < minZ || z > maxZ
    ? null : field.sampleHeight(x, z), datum, tileCount: indices.size };
}
