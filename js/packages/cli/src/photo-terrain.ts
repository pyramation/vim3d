import { geodeticToScene, type GeoOrigin, Heightfield, type HeightGrid, sceneToGeodetic, type Vec3 } from '@vim3d/core';
import { PNG } from 'pngjs';

const rad = Math.PI / 180;
const zoom = 12;
const tiles = 2 ** zoom;
const size = 256;
const maxTileBytes = 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type GroundPoint = readonly [lat: number, lon: number];
export interface BeamPlan {
  origin: Vec3;
  target: Vec3;
  bearing: number;
  targetGap: number;
  angle: number;
  profile: { distance: number; terrain: number; obstacle: number }[];
}

export function terrariumHeight(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

function pixel(lat: number, lon: number) {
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
    if (kind === 'IEND') break;
    offset += chunkLength + 12;
  }
  return PNG.sync.read(bytes).data;
}

export async function loadPhotoTerrain(template: string, origin: GeoOrigin, route: readonly GroundPoint[],
  signal: AbortSignal, fetchTile: typeof fetch = fetch) {
  if (!template.startsWith('https://') || !['{x}', '{y}', '{z}'].every(token => template.includes(token))) {
    throw new Error('Terrain URL must be an HTTPS Terrarium template with {z}, {x}, and {y}');
  }
  const points = [[0, 0, 0] as const, ...route.map(([lat, lon]) => geodeticToScene(origin, lat, lon))];
  if (points.some(([x, , z]) => Math.hypot(x, z) > 12_000)) throw new Error('Terrain route must be within 12 km of the photo');
  const spacing = 40;
  const padding = route.length ? 3200 : 2250;
  const bound = (axis: 0 | 2, direction: -1 | 1) =>
    (Math.ceil((Math.max(...points.map(p => direction * p[axis])) + padding) / spacing) * spacing) * direction;
  const minX = bound(0, -1), minZ = bound(2, -1), maxX = bound(0, 1), maxZ = bound(2, 1);
  const columns = Math.round((maxX - minX) / spacing) + 1, rows = Math.round((maxZ - minZ) / spacing) + 1;
  const samples = Array.from({ length: columns * rows }, (_, i) => {
    const loc = sceneToGeodetic(origin, [minX + i % columns * spacing, 0, minZ + Math.floor(i / columns) * spacing]);
    return pixel(loc.lat, loc.lon);
  });
  const reference = pixel(origin.lat, origin.lon);
  const indices = new Map<string, [number, number]>();
  const tileIndex = (x: number, y: number): [number, number] => [
    ((Math.floor(x / size) % tiles) + tiles) % tiles, Math.max(0, Math.min(tiles - 1, Math.floor(y / size))),
  ];
  for (const [x, y] of [...samples, reference]) {
    for (const i of [Math.floor(x), Math.floor(x) + 1]) for (const j of [Math.floor(y), Math.floor(y) + 1]) {
      const index = tileIndex(i, j);
      indices.set(index.join('/'), index);
    }
  }
  if (indices.size > 24) throw new Error('Terrain view exceeds the 24-tile budget');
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
  const grid: HeightGrid = { columns, rows, origin: [minX, minZ], spacing: [spacing, spacing],
    heights: samples.map(p => Math.round((height(p) - datum) * 100) / 100) };
  const field = new Heightfield(grid);
  return { grid, field, datum, tileCount: indices.size };
}

export function photoBeamRays(plan: BeamPlan) {
  const colors = [[1, 0.05, 0.08], [1, 0.35, 0.04], [1, 0.9, 0.03], [0.1, 1, 0.2], [0.02, 0.65, 1], [0.35, 0.13, 1]];
  const distance = plan.profile[plan.profile.length - 1].distance;
  const spread = Math.min(0.35, (90 - Math.abs(plan.angle)) / 3);
  return colors.map((color, i) => {
    const yaw = (plan.bearing + (i - 2.5) * 0.085) * rad;
    const pitch = (plan.angle + (i - 2.5) * spread) * rad;
    const direction: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    return { color, direction, lengthM: distance / Math.cos(pitch), envelope: { radiusM: 0.0375, spreadDeg: 0.008 } };
  });
}

export function beamCommands(plan: BeamPlan): string[] {
  return photoBeamRays(plan).flatMap(({ color, direction, lengthM, envelope }, i) =>
    ['add beam', 'name simulatedBeam' + i, `position ${plan.origin.join(' ')}`, `beam aim ${direction.join(' ')}`,
      `beam length ${lengthM}`, `beam width ${envelope.radiusM * 2}`, `beam spread ${envelope.spreadDeg}`,
      'beam intensity 0.19', 'beam haze 0.18', `diffuse ${color.join(' ')} 1`]);
}
