import { compileScene, evaluateFrame, fromStorageGraph, geodeticToScene, Heightfield, toStorageGraph } from '@vim3d/core';
import { PNG } from 'pngjs';

import { TileBuilders } from '../dist/builders.js';
import { ElevationSources, readTerrarium, type TerrariumConfig } from '../dist/index.js';

const origin = { lat: 0, lon: 0, elevation: 0 };
const url = 'https://example.com/{z}/{x}/{y}.png';
const signal = new AbortController().signal;
const config = { url, origin, zoom: 0, bbox: [-0.01, -0.01, 0.01, 0.01], spacing: 600 } satisfies TerrariumConfig;

function tile() {
  const image = new PNG({ width: 256, height: 256 });
  for (let i = 0; i < 256 * 256; i++) {
    const x = i % 256;
    image.data.set([64 + (x >> 1), (x % 2) * 128, 128, 255], i * 4);
  }
  return PNG.sync.write(image);
}

test('samples fractional Terrarium elevations on the local metric mesh and returns null outside it', async () => {
  const fetch = jest.fn(async () => new Response(new Uint8Array(tile())));
  const dem = await readTerrarium(config, { fetch, signal });
  const [x, , z] = geodeticToScene(origin, 0.01, 0.01);
  const [equatorX] = geodeticToScene(origin, 0, 0.01);
  expect(dem.bounds).toEqual([-equatorX, z, equatorX, -z]);
  expect(dem.datum).toBe(-63.5);
  expect(dem.height(0, 0)).toBeCloseTo(0);
  expect(dem.height(x / 2, 0)).toBeCloseTo(0.455, 2);
  expect(dem.height(x, 0)).toBeCloseTo(0.91);
  expect(dem.height(x + 1, 0)).toBeNull();
  expect(dem.height(NaN, 0)).toBeNull();
  expect(dem.tileCount).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('https://example.com/0/0/0.png', { signal, redirect: 'error' });
});

test('covers the southern edge on the origin meridian in a northern scene', async () => {
  const origin = { lat: 40, lon: -75, elevation: 0 };
  const dem = await readTerrarium({ ...config, origin, bbox: [-76, 39, -74, 41], spacing: 20_000 },
    { signal, fetch: async () => new Response(new Uint8Array(tile())) });
  const [x, , z] = geodeticToScene(origin, 39, -75);
  expect(dem.bounds[3]).toBe(z);
  expect(dem.height(x, z)).not.toBeNull();
});

test('rejects a tile budget overflow before fetching', async () => {
  const fetch = jest.fn();
  await expect(readTerrarium({ ...config, zoom: 12, maxTiles: 3 }, { fetch, signal })).rejects.toThrow('3-tile budget');
  expect(fetch).not.toHaveBeenCalled();
});

test('preserves the inclusive metric endpoints in both the sampler and grid', async () => {
  const dem = await readTerrarium({ url, origin, zoom: 0, sceneBounds: [-100, -100, 0.1, 0.1], spacing: 1 },
    { signal, fetch: async () => new Response(new Uint8Array(tile())) });
  expect(dem.height(0.1, 0.1)).not.toBeNull();
  expect(new Heightfield(dem.grid).sampleHeight(0.1, 0.1)).toBe(dem.height(0.1, 0.1));
  expect(dem.height(0.100001, 0.1)).toBeNull();
});

test.each([
  ['oversized response', () => new Response(new Uint8Array(1024 * 1024 + 1)), 'exceeds 1 MiB'],
  ['oversized advertised length', () => new Response('body', { headers: { 'content-length': '1048577' } }), 'exceeds 1 MiB'],
  ['invalid signature', () => new Response(new Uint8Array(33)), 'Expected non-interlaced 256x256'],
  ['incorrect dimensions', () => {
    const png = tile();
    png.writeUInt32BE(257, 16);
    return new Response(new Uint8Array(png));
  }, 'Expected non-interlaced 256x256'],
  ['interlace', () => {
    const png = tile();
    png[28] = 1;
    return new Response(new Uint8Array(png));
  }, 'Expected non-interlaced 256x256'],
  ['duplicate IHDR', () => {
    const png = tile();
    return new Response(new Uint8Array(Buffer.concat([png.subarray(0, 33), png.subarray(8)])));
  }, 'Invalid Terrarium PNG chunk'],
  ['truncated chunk', () => new Response(new Uint8Array(tile().subarray(0, -1))), 'Invalid Terrarium PNG chunk'],
])('rejects %s before decoding', async (_name, response, error) => {
  const decode = jest.spyOn(jest.requireActual<typeof import('pngjs')>('pngjs/browser.js').PNG.sync, 'read');
  try {
    await expect(readTerrarium(config, { signal, fetch: async () => response() })).rejects.toThrow(error);
    expect(decode).not.toHaveBeenCalled();
  } finally {
    decode.mockRestore();
  }
});

function sceneSource(kind = 'terrarium') {
  return { path: 'terrain.vim3d', text: [
    'node /geo/dem source:tiles', 'set config ' + JSON.stringify({ ...config, kind }),
    'node /geo/elevation geo:terrarium',
    'node /geo/another geo:terrarium',
    'node /geo/ground geo:heightfield', 'node /geo/sample geo:height-sample',
    'add geo', 'name terrain',
    'connect /geo/dem/source /geo/elevation/source', 'connect /geo/dem/source /geo/another/source',
    'connect /geo/elevation/grid /geo/ground/grid',
    'connect /geo/ground/heightfield /geo/sample/heightfield',
    'connect /geo/ground/geometry /obj/terrain/geometry',
  ].join('\n') };
}

test('binds one declarative source to multiple nodes and evaluates terrain after a storage round-trip', async () => {
  const elevation = new ElevationSources(), builders = new TileBuilders();
  const contexts = elevation.contexts(builders.contexts());
  const compiled = compileScene(sceneSource(), { contexts });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(compiled.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  expect(builders.bindings(restored.value)).toEqual([]);
  const fetch = jest.fn(async () => new Response(new Uint8Array(tile())));
  await elevation.load(restored.value, { signal, fetch });
  expect(fetch).toHaveBeenCalledTimes(1);
  const frame = evaluateFrame(restored.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts?.geo).toContainEqual(expect.objectContaining({
    path: '/geo/sample', outputs: { height: expect.closeTo(0) },
  }));
  expect(frame.value.objects).toContainEqual(expect.objectContaining({
    path: '/obj/terrain', proceduralGeometry: expect.objectContaining({ primitive: 'mesh' }),
  }));
});

test('rejects a non-Terrarium binding without fetching', async () => {
  const elevation = new ElevationSources();
  const scene = compileScene(sceneSource('pmtiles'), { contexts: elevation.contexts() });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const fetch = jest.fn();
  await expect(elevation.load(scene.value, { signal, fetch })).rejects.toThrow('kind "terrarium"');
  expect(fetch).not.toHaveBeenCalled();
});
