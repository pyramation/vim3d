import { geoJSONDecoder, parseTilesetManifest, TileLoader, type TileBounds, type TileView } from '../dist/index.js';

const url = 'https://example.com/acme/maps/tileset.json';
const origin = { lat: 40, lon: -75, elevation: 0 };
const bounds: TileBounds = [-10, -2, -10, 10, 2, 10];
const leaf = (id: string, bounds: TileBounds) => ({ id, bounds, geometricError: 0, url: `tiles/${id}.json` });
const root = {
  ...leaf('root', bounds), geometricError: 10, children: [
    leaf('a', [-10, -2, -10, 0, 2, 0]),
    leaf('b', [0, -2, -10, 10, 2, 0]),
    leaf('c', [-10, -2, 0, 0, 2, 10]),
    leaf('d', [0, -2, 0, 10, 2, 10]),
  ],
};
const manifest = { version: 1, origin, root };
const decode = (response: Response) => response.text();
const sync = () => new Promise<void>(resolve => setImmediate(resolve));
const aimedAt = (x: number, z: number): TileView => ({
  frustum: [[1, 0, 0, 1 - x], [-1, 0, 0, x + 1], [0, 0, 1, 1 - z], [0, 0, -1, z + 1]],
  projection: { type: 'orthographic', pixelsPerMetre: 10 },
  maxScreenSpaceError: 1,
});
const all: TileView = { ...aimedAt(0, 0), frustum: [] };
const { url: _unused, ...index } = root;

function controlledFetch() {
  const requests: { id: string; signal: AbortSignal; finish: (status?: number) => void }[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => new Promise(resolve => {
    const id = new URL(String(input)).pathname.split('/').pop()!.replace('.json', '');
    requests.push({ id, signal: init!.signal!, finish: (status = 200) => resolve(new Response(id, { status })) });
  });
  return { requests, fetch };
}

test('validates a v1 quadtree and resolves relative HTTP URLs', () => {
  const parsed = parseTilesetManifest(manifest, url);
  expect(parsed.origin).toEqual(origin);
  expect(parsed.root.children?.[0].url).toBe('https://example.com/acme/maps/tiles/a.json');
  expect(() => parseTilesetManifest({ ...manifest, version: 2 }, url)).toThrow('version');
  expect(() => parseTilesetManifest({ ...manifest, origin: { ...origin, lat: 91 } }, url)).toThrow('origin.lat');
  for (const [replacement, error] of [
    [{ ...root, children: [root.children[0], root.children[0]] }, 'duplicate tile ID'],
    [{ ...root, children: [...root.children, root.children[0]] }, 'up to four children'],
    [{ ...root, children: [leaf('out', [-11, -2, 0, -10, 2, 10])] }, 'child bounds'],
    [{ ...root, children: [{ ...root.children[0], geometricError: 11 }] }, 'parent error'],
    [{ ...root, url: 'data:text/plain,tile' }, 'HTTP(S)'],
    [{ ...root.children[0], url: undefined }, 'leaf must have a payload URL'],
    [{ ...root, bounds: [11, 0, 0, 10, 1, 1] }, 'minimum exceeds maximum'],
    [{ ...root, bounds: [0, 0, 0, 1, 1, Infinity] }, 'finite number'],
  ] as const) {
    expect(() => parseTilesetManifest({ ...manifest, root: replacement }, url)).toThrow(error);
  }
});

test('opens a manifest with the injected transport and only fetches the visible branch', async () => {
  const locations: string[] = [];
  const controller = new AbortController();
  const fetch: typeof globalThis.fetch = async (input, init) => {
    locations.push(String(input));
    if (locations.length === 1) {
      expect(init.signal).toBe(controller.signal);
      const response = new Response(JSON.stringify({ ...manifest, root: index }));
      Object.defineProperty(response, 'url', { value: 'https://example.com/revision/manifest.json' });
      return response;
    }
    return new Response('payload');
  };
  const loader = await TileLoader.open(url, { fetch, decode, signal: controller.signal });
  expect(locations).toEqual([url]);
  loader.updateView(aimedAt(5, -5));
  await sync();
  expect(locations).toEqual([url, 'https://example.com/revision/tiles/b.json']);
  expect(loader.visible.map(item => [item.tile.id, item.data])).toEqual([['b', 'payload']]);
  loader.updateView(aimedAt(20, 20));
  expect(loader.visible).toEqual([]);
  expect(locations).toHaveLength(2);
});

test('perspective screen-space error selects detail close to the tile, keeping coarse coverage until ready', async () => {
  const { fetch, requests } = controlledFetch();
  const changes: string[][] = [];
  const loader = new TileLoader(manifest, url, {
    fetch, decode, onChange: visible => changes.push(visible.map(item => item.tile.id)),
  });
  const view = (y: number): TileView => ({
    ...aimedAt(0, -5), projection: { type: 'perspective', position: [0, y, -5], pixelsPerMetreAtUnitDistance: 100 },
  });
  loader.updateView(view(2000));
  await sync();
  expect(requests.map(r => r.id)).toEqual(['root']);
  requests[0].finish();
  await sync();
  loader.updateView(view(2));
  await sync();
  expect(requests.map(r => r.id)).toEqual(['root', 'a', 'b']);
  requests[1].finish();
  await sync();
  expect(changes).toEqual([['root']]);
  requests[2].finish();
  await sync();
  expect(changes).toEqual([['root'], ['a', 'b']]);
  loader.updateView(view(2000));
  expect(changes).toEqual([['root'], ['a', 'b'], ['root']]);
});

test('does not fetch or show a coarse tile when all its detail is outside the view', async () => {
  const { fetch, requests } = controlledFetch();
  const sparse = { ...root, children: [root.children[0]] };
  const loader = new TileLoader({ ...manifest, root: sparse }, url, { fetch, decode });
  loader.updateView(aimedAt(5, 5));
  await sync();
  expect(requests).toEqual([]);
  expect(loader.visible).toEqual([]);

  loader.updateView(aimedAt(-5, -5));
  await sync();
  expect(requests.map(r => r.id)).toEqual(['root', 'a']);
  requests[0].finish();
  await sync();
  expect(loader.visible.map(t => t.tile.id)).toEqual(['root']);
  loader.updateView(aimedAt(5, 5));
  expect(loader.visible).toEqual([]);
  expect(requests[1].signal.aborted).toBe(true);
  requests[1].finish();
  await sync();
});

test('bounds concurrency, aborts obsolete work, and ignores stale responses even after re-entry', async () => {
  const { fetch, requests } = controlledFetch();
  const decoder = jest.fn(decode);
  const loader = new TileLoader({ ...manifest, root: index }, url, { fetch, decode: decoder, maxConcurrent: 2 });
  loader.updateView(all);
  await sync();
  expect(requests.map(r => r.id)).toEqual(['a', 'b']);
  loader.updateView(aimedAt(5, 5));
  expect(requests.map(r => r.signal.aborted)).toEqual([true, true]);
  loader.updateView(aimedAt(-5, -5));
  requests[0].finish();
  await sync();
  expect(requests.map(r => r.id)).toEqual(['a', 'b', 'a']);
  expect(decoder).not.toHaveBeenCalled();
  requests[2].finish();
  await sync();
  expect(loader.visible.map(t => t.tile.id)).toEqual(['a']);
  loader.updateView(all);
  await sync();
  expect(requests.map(r => r.id)).toEqual(['a', 'b', 'a', 'c']);
  loader.dispose();
  expect(requests[3].signal.aborted).toBe(true);
  requests[1].finish();
  requests[3].finish();
  await sync();
  expect(loader.visible).toEqual([]);
  expect(requests).toHaveLength(4);
  expect(decoder).toHaveBeenCalledTimes(1);
});

test('aborts a decoding tile and keeps the request slot occupied until decoding settles', async () => {
  const { fetch, requests } = controlledFetch();
  let finishDecode: (value: string) => void;
  const decoder = jest.fn((_response, _context) => new Promise<string>(resolve => { finishDecode = resolve; }));
  const loader = new TileLoader({ ...manifest, root: index }, url, { fetch, decode: decoder, maxConcurrent: 1 });
  loader.updateView(aimedAt(-5, -5));
  await sync();
  requests[0].finish();
  await sync();
  loader.updateView(aimedAt(5, -5));
  expect(decoder.mock.calls[0][1].signal.aborted).toBe(true);
  expect(requests).toHaveLength(1);
  finishDecode('obsolete');
  await sync();
  expect(loader.visible).toEqual([]);
  expect(requests.map(r => r.id)).toEqual(['a', 'b']);
  loader.dispose();
  requests[1].finish();
  await sync();
});

test('uses LRU for inactive cache entries and pins visible and pending replacement tiles', async () => {
  const { fetch, requests } = controlledFetch();
  const loader = new TileLoader(manifest, url, { fetch, decode, cacheSize: 3 });
  const show = async (x: number, z: number) => {
    loader.updateView(aimedAt(x, z));
    await sync();
  };
  await show(-5, -5);
  requests[0].finish();
  requests[1].finish();
  await sync();
  await show(5, -5);
  requests[2].finish();
  await sync();
  await show(-5, -5);
  expect(requests.map(r => r.id)).toEqual(['root', 'a', 'b']);
  await show(-5, 5);
  requests[3].finish();
  await sync();
  // root was needed while c loaded, so b is oldest.
  await show(-5, -5);
  expect(requests.map(r => r.id)).toEqual(['root', 'a', 'b', 'c']);
  await show(5, -5);
  expect(requests.map(r => r.id)).toEqual(['root', 'a', 'b', 'c', 'b']);
  loader.dispose();
  requests[4].finish();
  await sync();

  const fallback = controlledFetch();
  const tiny = new TileLoader(manifest, url, { fetch: fallback.fetch, decode, cacheSize: 0 });
  tiny.updateView({ ...aimedAt(0, -5) });
  await sync();
  fallback.requests[0].finish();
  fallback.requests[1].finish();
  await sync();
  expect(tiny.visible.map(t => t.tile.id)).toEqual(['root']);
  fallback.requests[2].finish();
  await sync();
  expect(tiny.visible.map(t => t.tile.id)).toEqual(['a', 'b']);
  expect(fallback.requests.map(r => r.id)).toEqual(['root', 'a', 'b']);
});

test('reports failures once per selection and retries when the tile is needed again', async () => {
  const { fetch, requests } = controlledFetch();
  const onError = jest.fn();
  const loader = new TileLoader(manifest, url, { fetch, decode, onError });
  const a = aimedAt(-5, -5);
  loader.updateView(a);
  await sync();
  requests[0].finish();
  requests[1].finish(404);
  await sync();
  loader.updateView(a);
  await sync();
  expect(loader.visible.map(t => t.tile.id)).toEqual(['root']);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onError.mock.calls[0][0].message).toContain('404');
  expect(requests).toHaveLength(2);
  loader.updateView(undefined);
  loader.updateView(a);
  await sync();
  expect(requests.map(r => r.id)).toEqual(['root', 'a', 'a']);
  requests[2].finish();
  await sync();
  expect(loader.visible.map(t => t.tile.id)).toEqual(['a']);
});

test('the GeoJSON decoder uses GeoJSON resampling and rejects non-collections', async () => {
  const feature = {
    type: 'Feature', id: 'source-id', properties: { name: 'Street' },
    geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0.0001], [2, 0]] },
  };
  const loader = new TileLoader({ ...manifest, root: root.children[0] }, url, {
    decode: geoJSONDecoder({ tolerance: 0.01 }),
    fetch: async () => Response.json({ type: 'FeatureCollection', features: [feature] }),
  });
  loader.updateView(all);
  await sync();
  expect(loader.visible[0].data?.features[0]).toEqual({
    ...feature, geometry: { type: 'LineString', coordinates: [[0, 0], [2, 0]] },
  });
  const onError = jest.fn();
  const invalid = new TileLoader({ ...manifest, root: root.children[0] }, url, {
    decode: geoJSONDecoder(), fetch: async () => Response.json(feature), onError,
  });
  invalid.updateView(all);
  await sync();
  expect(onError.mock.calls[0][0].message).toContain('Not a GeoJSON FeatureCollection');
  expect(invalid.visible).toEqual([]);
});
