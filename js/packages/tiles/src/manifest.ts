export type Vec3 = readonly [number, number, number];
export type TileBounds = readonly [number, number, number, number, number, number];

export interface TileOrigin {
  readonly lat: number;
  readonly lon: number;
  readonly elevation: number;
}

export interface TileNode {
  readonly id: string;
  readonly bounds: TileBounds;
  readonly geometricError: number;
  readonly url?: string;
  readonly children?: readonly TileNode[];
}

export interface TilesetManifest {
  readonly version: 1;
  readonly origin: TileOrigin;
  readonly root: TileNode;
}

function fail(path: string, reason: string): never {
  throw new TypeError(`Invalid tileset manifest at ${path}: ${reason}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object');
  return value as Record<string, unknown>;
}

function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'expected a finite number');
  return value;
}

function httpURL(value: string, path: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    fail(path, 'expected a valid URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') fail(path, 'expected an HTTP(S) URL');
  return url;
}

/** Validates a v1 manifest and resolves payload URLs against its absolute URL. */
export function parseTilesetManifest(input: unknown, manifestUrl: string | URL): TilesetManifest {
  const base = httpURL(String(manifestUrl), 'manifest URL');
  const manifest = record(input, '$');
  if (manifest.version !== 1) fail('version', 'expected 1');
  const origin = record(manifest.origin, 'origin');
  const lat = number(origin.lat, 'origin.lat');
  const lon = number(origin.lon, 'origin.lon');
  const elevation = number(origin.elevation, 'origin.elevation');
  if (Math.abs(lat) > 90) fail('origin.lat', 'expected latitude in [-90, 90]');
  if (Math.abs(lon) > 180) fail('origin.lon', 'expected longitude in [-180, 180]');
  const ids = new Set<string>();

  function readTile(value: unknown, path: string, parent?: TileNode): TileNode {
    const node = record(value, path);
    const { id } = node;
    if (typeof id !== 'string' || !id.trim()) fail(`${path}.id`, 'expected a nonempty string');
    if (ids.has(id)) fail(`${path}.id`, `duplicate tile ID ${id}`);
    ids.add(id);

    const raw = node.bounds;
    if (!Array.isArray(raw) || raw.length !== 6) fail(`${path}.bounds`, 'expected six coordinates');
    const coords = Array.from(raw, (coord, i) => number(coord, `${path}.bounds[${i}]`));
    const bounds: TileBounds = [coords[0], coords[1], coords[2], coords[3], coords[4], coords[5]];
    for (let axis = 0; axis < 3; axis++) {
      if (bounds[axis] > bounds[axis + 3]) fail(`${path}.bounds`, 'minimum exceeds maximum');
      if (parent && (bounds[axis] < parent.bounds[axis] || bounds[axis + 3] > parent.bounds[axis + 3])) {
        fail(`${path}.bounds`, 'child bounds must fit inside parent bounds');
      }
    }
    const geometricError = number(node.geometricError, `${path}.geometricError`);
    if (geometricError < 0 || (parent && geometricError > parent.geometricError)) {
      fail(`${path}.geometricError`, 'must be nonnegative and no greater than the parent error');
    }

    let url: string | undefined;
    if (node.url !== undefined) {
      if (typeof node.url !== 'string' || !node.url.trim()) fail(`${path}.url`, 'expected a nonempty string');
      url = httpURL(node.url, `${path}.url`, base).href;
    }
    const tile = { id, bounds, geometricError, ...(url && { url }) };
    const { children } = node;
    if (children === undefined || (Array.isArray(children) && children.length === 0)) {
      if (!url) fail(path, 'a leaf must have a payload URL');
      return tile;
    }
    if (!Array.isArray(children) || children.length > 4) fail(`${path}.children`, 'expected up to four children');
    return { ...tile, children: Array.from(children, (child, i) => readTile(child, `${path}.children[${i}]`, tile)) };
  }

  return { version: 1, origin: { lat, lon, elevation }, root: readTile(manifest.root, 'root') };
}
