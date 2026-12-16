import type { Feature } from '@vim3d/geojson';
import { Builder } from 'flatbuffers';

import {
  createReader, flatGeobuf, ogcApiFeatures, pmTiles, PMTilesTileBudgetError, socrataGeoJSON, type SourceQuery, type SourceReadOptions, TileLoader,
  type TileSourceReader,
} from '../dist/index.js';

const url = 'https://example.com/collection/items';
const view = { bbox: [1, 1, 2, 2], zoom: 12 } satisfies SourceQuery;
const origin = { lon: 0, lat: 0, elevation: 0 };
const signal = new AbortController().signal;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const feature = (id: string, coordinates = [1.5, 1.5]) => ({
  type: 'Feature' as const, id: `source:${id}`, geometry: { type: 'Point' as const, coordinates }, properties: { key: id },
});
const page = (ids: string[], next?: string) => Response.json({
  type: 'FeatureCollection',
  features: ids.map(id => feature(id)),
  ...(next && { links: [{ rel: 'next', href: next }] }),
});

async function collect(reader: TileSourceReader, { bbox, zoom }: SourceQuery, options: SourceReadOptions) {
  const features: Feature[] = [];
  for await (const batch of reader.query(bbox, { ...options, zoom })) features.push(...batch);
  return { features };
}

function ranges(bytes: Uint8Array) {
  const requests: [number, number][] = [];
  const fetch: typeof globalThis.fetch = async (_, init) => {
    const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get('range'));
    expect(range).not.toBeNull();
    const start = Number(range[1]);
    const end = Number(range[2]);
    expect(end).toBeLessThan(bytes.length);
    expect(end - start + 1).toBeLessThan(bytes.length);
    requests.push([start, end]);
    return new Response(bytes.slice(start, end + 1) as Uint8Array<ArrayBuffer>, {
      status: 206, headers: { 'content-range': `bytes ${start}-${end}/${bytes.length}` },
    });
  };
  return { fetch, requests };
}

async function fgbFixture(crs?: { org?: string; code?: number; codeString?: string; wkt?: string }) {
  const { magicbytes } = await import('flatgeobuf/lib/mjs/constants.js');
  const { GeometryType } = await import('flatgeobuf/lib/mjs/flat-geobuf/geometry-type.js');
  const { Header } = await import('flatgeobuf/lib/mjs/flat-geobuf/header.js');
  const { buildFeature } = await import('flatgeobuf/lib/mjs/generic/feature.js');
  const { parseGeometry } = await import('flatgeobuf/lib/mjs/geojson/geometry.js');
  const meta = {
    geometryType: GeometryType.Point, columns: null, envelope: null, featuresCount: 2,
    indexNodeSize: 2, crs: null, title: null, description: null, metadata: null,
  };
  const near = buildFeature(parseGeometry(feature('near').geometry), {}, meta);
  const far = buildFeature(parseGeometry(feature('far', [50, 50]).geometry), {}, meta);
  const builder = new Builder();
  let crsOffset = 0;
  if (crs) {
    const { Crs } = await import('flatgeobuf/lib/mjs/flat-geobuf/crs.js');
    const org = crs.org ? builder.createString(crs.org) : 0;
    const codeString = crs.codeString ? builder.createString(crs.codeString) : 0;
    const wkt = crs.wkt ? builder.createString(crs.wkt) : 0;
    Crs.startCrs(builder);
    Crs.addOrg(builder, org);
    Crs.addCode(builder, crs.code ?? 0);
    Crs.addCodeString(builder, codeString);
    Crs.addWkt(builder, wkt);
    crsOffset = Crs.endCrs(builder);
  }
  Header.startHeader(builder);
  Header.addGeometryType(builder, meta.geometryType);
  Header.addFeaturesCount(builder, BigInt(meta.featuresCount));
  Header.addIndexNodeSize(builder, meta.indexNodeSize);
  if (crs) Header.addCrs(builder, crsOffset);
  Header.finishSizePrefixedHeaderBuffer(builder, Header.endHeader(builder));
  const header = builder.asUint8Array();
  const tree = new DataView(new ArrayBuffer(3 * 40));
  [[1.5, 1.5, 50, 50, 1], [1.5, 1.5, 1.5, 1.5, 0], [50, 50, 50, 50, near.length]]
    .forEach(([x0, y0, x1, y1, offset], i) => {
      [x0, y0, x1, y1].forEach((coordinate, j) => tree.setFloat64(i * 40 + j * 8, coordinate, true));
      tree.setBigUint64(i * 40 + 32, BigInt(offset), true);
    });
  const featureOffset = magicbytes.length + header.length + tree.byteLength;
  const bytes = Uint8Array.from(Buffer.concat([magicbytes, header, new Uint8Array(tree.buffer), near, far]));
  return { bytes, featureOffset, farOffset: featureOffset + near.length };
}

async function pmFixture() {
  const [{ default: Pbf }, { zxyToTileId }] = await Promise.all([import('pbf'), import('pmtiles')]);
  const makeTile = (id: number) => {
    const point = new Pbf();
    point.writeVarintField(1, id);
    point.writeVarintField(3, 1);
    point.writePackedVarint(4, [9, 4096, 4096]);
    const layer = new Pbf();
    layer.writeStringField(1, 'places');
    layer.writeBytesField(2, point.finish());
    layer.writeVarintField(5, 4096);
    layer.writeVarintField(15, 2);
    const tile = new Pbf();
    tile.writeBytesField(3, layer.finish());
    return tile.finish();
  };
  const entries = [[0, 0, 0, 7], [1, 0, 0, 8], [1, 1, 0, 8]].map(([z, x, y, id]) => ({
    tileId: zxyToTileId(z, x, y), payload: makeTile(id),
  })).sort((a, b) => a.tileId - b.tileId);
  const dir = new Pbf();
  dir.writeVarint(entries.length);
  entries.forEach(({ tileId }, i) => dir.writeVarint(tileId - (entries[i - 1]?.tileId ?? 0)));
  entries.forEach(() => dir.writeVarint(1));
  entries.forEach(({ payload }) => dir.writeVarint(payload.length));
  entries.forEach((_, i) => dir.writeVarint(i === 0 ? 1 : 0));
  const directory = dir.finish();
  const header = new Uint8Array(127);
  header.set(Buffer.from('PMTiles\x03'));
  const meta = new DataView(header.buffer);
  const start = header.length + directory.length;
  meta.setBigUint64(8, 127n, true);
  meta.setBigUint64(16, BigInt(directory.length), true);
  meta.setBigUint64(56, BigInt(start), true);
  header.set([1, 1, 1, 0, 1], 97); // Uncompressed directories/tiles, MVT, z0–z1.
  const tileRanges = new Map<number, [number, number]>();
  let offset = start;
  for (const { tileId, payload } of entries) {
    tileRanges.set(tileId, [offset, offset + payload.length - 1]);
    offset += payload.length;
  }
  const bytes = Uint8Array.from(Buffer.concat([header, directory, ...entries.map(({ payload }) => payload)]));
  return { bytes, start, tileRanges, zxyToTileId };
}

test('OGC sends bbox and LOD fields on the first request and follows an opaque next link verbatim', async () => {
  const continuation = '?cursor=filter%20state%2bpage2&limit=2';
  const requests: URL[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    expect(init.signal).toBe(signal);
    requests.push(new URL(String(input)));
    return requests.length === 1 ? page(['a', 'b'], continuation) : page(['c', 'd'], '?cursor=never');
  };
  const read = ogcApiFeatures(`${url}?filter=active`, {
    pageSize: 2, maxFeatures: zoom => zoom < 5 ? 3 : 100, idField: 'key',
    properties: zoom => zoom < 5 ? ['name'] : ['name', 'height'],
  });
  const data = await collect(read, { ...view, zoom: 3 }, { fetch, signal });
  expect(data.features.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  expect(requests).toHaveLength(2);
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({
    filter: 'active', bbox: '1,1,2,2', properties: 'name,key', limit: '2',
  });
  expect(requests[1].href).toBe(`${url}${continuation}`);
});

test('OGC propagates a failed continuation instead of returning an incomplete collection', async () => {
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>()
    .mockResolvedValueOnce(page(['a'], '?cursor=next'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(collect(ogcApiFeatures(url), view, { fetch, signal })).rejects.toThrow('Feature page request failed: 503');
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('OGC uses the default CRS84 for both the bbox and returned features', async () => {
  const endpoint = new URL(url);
  endpoint.searchParams.set('bbox-crs', 'http://www.opengis.net/def/crs/EPSG/0/3857');
  endpoint.searchParams.set('crs', 'http://www.opengis.net/def/crs/EPSG/0/4326');
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>().mockResolvedValue(page(['a']));
  await collect(ogcApiFeatures(endpoint), view, { fetch, signal });
  const params = new URL(String(fetch.mock.calls[0][0])).searchParams;
  expect(Object.fromEntries(params)).toEqual({ bbox: '1,1,2,2', limit: '1000' });
});

test('DataSF preset preserves filters and requests spatial SoQL pages with stable ordering', async () => {
  const requests: URL[] = [];
  const endpoint = new URL('https://data.sf.gov/resource/abcd-1234.geojson');
  endpoint.searchParams.set('$where', 'active = true OR featured = true');
  const fetch: typeof globalThis.fetch = async input => {
    requests.push(new URL(String(input)));
    return requests.length === 1 ? page(['a', 'b']) : page(['c']);
  };
  const read = createReader({
    kind: 'socrata', url: endpoint.href, geomField: 'shape', idField: 'key', attribution: 'Example data',
    pageSize: 2, properties: ['name'], bounds: view.bbox, origin, minZoom: 12, maxZoom: 17,
  });
  expect(read.attribution).toBe('Example data');
  expect((await collect(read, view, { fetch, signal })).features.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  expect(requests.map(url => Object.fromEntries(url.searchParams))).toEqual(['0', '2'].map(offset => ({
    $where: "(active = true OR featured = true) AND intersects(shape, 'POLYGON ((1 1,2 1,2 2,1 2,1 1))')",
    $select: 'shape,name,key', $order: ':id', $limit: '2', $offset: offset,
  })));
});

test('FlatGeobuf reads only the indexed bbox hits, not the far feature or a full file', async () => {
  const { bytes, featureOffset, farOffset } = await fgbFixture();
  const { fetch, requests } = ranges(bytes);
  const read = flatGeobuf(url);
  const result = await collect(read, view, { fetch, signal });
  expect(result.features.map(({ geometry, id }) => ({ geometry, id }))).toEqual([
    { geometry: feature('near').geometry, id: 0 },
  ]);
  expect(requests).toEqual([
    [0, 11], [12, featureOffset - 121], [featureOffset - 120, featureOffset - 81],
    [featureOffset - 80, featureOffset - 1], [featureOffset, featureOffset + 3], [featureOffset + 4, farOffset - 1],
  ]);
});

test('FlatGeobuf accepts the GDAL patch byte and rejects a different major version', async () => {
  const { bytes } = await fgbFixture();
  const read = flatGeobuf(url);
  bytes[7] = 1;
  await expect(collect(read, view, { fetch: ranges(bytes).fetch, signal })).resolves.toMatchObject({
    features: [expect.objectContaining({ id: 0 })],
  });
  bytes[3] = 4;
  await expect(collect(read, view, { fetch: ranges(bytes).fetch, signal })).rejects.toThrow('Not a FlatGeobuf file');
});

test.each([
  ['EPSG:4326', { org: 'EPSG', code: 4326 }],
  ['OGC:CRS84', { org: 'OGC', codeString: 'CRS84' }],
  ['CRS84 WKT', { wkt: 'GEOGCS["WGS 84 (CRS84)",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["OGC","CRS84"]]' }],
  ['an empty CRS record', {}],
] as const)('FlatGeobuf accepts %s', async (_, crs) => {
  const { bytes } = await fgbFixture(crs);
  await expect(collect(flatGeobuf(url), view, { fetch: ranges(bytes).fetch, signal })).resolves.toMatchObject({
    features: [expect.objectContaining({ id: 0 })],
  });
});

test('FlatGeobuf rejects a projected CRS before reading the index', async () => {
  const { bytes } = await fgbFixture({ org: 'EPSG', code: 3857 });
  const { fetch, requests } = ranges(bytes);
  await expect(collect(flatGeobuf(url), view, { fetch, signal })).rejects.toThrow('WGS84');
  expect(requests).toHaveLength(2);
});

test('PMTiles clamps to archive zoom and requests only the intersecting MVT range', async () => {
  const { bytes, start, tileRanges, zxyToTileId } = await pmFixture();
  const { fetch, requests } = ranges(bytes);
  const read = pmTiles(url);
  const result = await collect(read, view, { fetch, signal });
  expect(result.features).toEqual([expect.objectContaining({
    id: '["places",8]', geometry: { type: 'Point', coordinates: [90, expect.any(Number)] },
  })]);
  expect(requests).toEqual([[0, 126], [127, start - 1], tileRanges.get(zxyToTileId(1, 1, 0))]);
  const coarse = await collect(read, { ...view, zoom: -1 }, { fetch, signal });
  expect(coarse.features[0].id).toBe('["places",7]');
  expect(requests.slice(3)).toEqual([[0, 126], [127, start - 1], tileRanges.get(zxyToTileId(0, 0, 0))]);
  const inferred = await collect(read, { bbox: view.bbox }, { fetch, signal });
  expect(inferred.features[0].id).toBe('["places",8]');
  expect(requests.slice(6)).toEqual([[0, 126], [127, start - 1], tileRanges.get(zxyToTileId(1, 1, 0))]);
});

test('PMTiles can stream different geometries with the same ID from adjacent tiles', async () => {
  const { bytes } = await pmFixture();
  const { fetch } = ranges(bytes);
  const query: SourceQuery = { bbox: [-5, 10, 5, 20], zoom: 1 };
  const defaults = await collect(pmTiles(url), query, { fetch, signal });
  const fragments = await collect(pmTiles(url, { keepTileFragments: true }), query, { fetch, signal });
  expect(defaults.features).toHaveLength(1);
  expect(fragments.features.map(({ id }) => id)).toEqual(['["places",8]', '["places",8]']);
  expect(fragments.features[0].geometry).not.toEqual(fragments.features[1].geometry);
});

test('PMTiles reports the tile budget error before downloading tiles when archive minzoom clamps the request', async () => {
  const { bytes, start } = await pmFixture();
  bytes[100] = 1;
  const { fetch, requests } = ranges(bytes);
  const reader = pmTiles(url, { maxTiles: 1 });
  await expect(collect(reader, { bbox: [-5, 10, 5, 20], zoom: 0 }, { fetch, signal }))
    .rejects.toBeInstanceOf(PMTilesTileBudgetError);
  expect(requests).toEqual([[0, 126], [127, start - 1]]);
});

test('all readers refuse missing bboxes before fetching', async () => {
  const fetch = jest.fn(() => Promise.reject(new Error('Unexpected fetch')));
  for (const create of [flatGeobuf, pmTiles, ogcApiFeatures, socrataGeoJSON]) {
    await expect(collect(create(url), { zoom: 12 } as SourceQuery, { fetch, signal })).rejects.toThrow('bbox');
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('both binary readers cancel a server response that ignored Range without reading the body', async () => {
  for (const read of [flatGeobuf(url), pmTiles(url)]) {
    const cancel = jest.fn();
    const response = new Response(new ReadableStream({ cancel }));
    const body = jest.spyOn(response, 'arrayBuffer');
    const fetch = jest.fn(async (_, init) => {
      expect(new Headers(init.headers).get('range')).toMatch(/^bytes=0-\d+$/);
      expect(init.signal).toBe(signal);
      return response;
    });
    await expect(collect(read, view, { fetch, signal })).rejects.toThrow('partial HTTP byte range');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(body).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
  }
});

test('source view updates abort obsolete paging and do not dispatch later pages', async () => {
  const requests: { bbox: string; signal: AbortSignal }[] = [];
  let finish: (response: Response) => void;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const params = new URL(String(input)).searchParams;
    requests.push({ bbox: params.get('bbox'), signal: init.signal });
    if (params.has('cursor')) return new Promise(resolve => { finish = resolve; });
    return params.get('bbox') === '1,1,2,2' ? page(['obsolete'], '?cursor=page2&bbox=1,1,2,2') : page(['visible']);
  };
  const loader = TileLoader.fromSource(ogcApiFeatures(url, { idField: 'key' }), origin, { fetch });
  loader.updateSourceView([view]);
  await tick();
  expect(requests).toHaveLength(2);
  expect(requests[0].signal).toBe(requests[1].signal);
  loader.updateSourceView([{ ...view, bbox: [2, 1, 3, 2] }]);
  expect(requests[1].signal.aborted).toBe(true);
  finish(page(['stale'], '?cursor=page3'));
  await tick();
  expect(requests.map(request => request.bbox)).toEqual(['1,1,2,2', '1,1,2,2', '2,1,3,2']);
  expect(loader.visible.flatMap(entry => entry.data.features.map(({ id }) => id))).toEqual(['visible']);
});

test('source loader dedupes stable IDs across visible tiles while preserving cached originals', async () => {
  const fetch = jest.fn(async (input: URL) => page(input.searchParams.get('bbox') === '1,1,2,2'
    ? ['shared', 'a'] : ['shared', 'b']));
  const loader = TileLoader.fromSource(ogcApiFeatures(url, { idField: 'key' }), origin, { fetch });
  const neighbor = { ...view, bbox: [2, 1, 3, 2] } satisfies SourceQuery;
  loader.updateSourceView([view, neighbor]);
  await tick();
  const ids = () => loader.visible.map(entry => entry.data.features.map(({ id }) => id));
  expect(ids()).toEqual([['shared', 'a'], ['b']]);
  loader.updateSourceView([neighbor]);
  expect(ids()).toEqual([['shared', 'b']]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('source loader keeps configured and fallback IDs distinct without changing visible IDs', async () => {
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>().mockResolvedValueOnce(Response.json({
    type: 'FeatureCollection',
    features: [
      feature('5'),
      { ...feature('numeric-fallback'), id: 5, properties: { key: '' } },
      { ...feature('string-fallback'), id: '5', properties: { key: '' } },
      { ...feature('duplicate-fallback'), id: '5', properties: {} },
    ],
  }));
  const loader = TileLoader.fromSource(ogcApiFeatures(url, { idField: 'key' }), origin, { fetch });
  loader.updateSourceView([view]);
  await tick();
  expect(loader.visible[0].data.features.map(({ id }) => id)).toEqual(['5', 5, '5']);
});

test('readers yield a page before requesting the next and honor abort between batches', async () => {
  const controller = new AbortController();
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>().mockResolvedValueOnce(page(['a'], '?cursor=next'));
  const reader = ogcApiFeatures(url, { attribution: 'Example data' });
  const batches = reader.query(view.bbox, { fetch, signal: controller.signal })[Symbol.asyncIterator]();
  expect(fetch).not.toHaveBeenCalled();
  await expect(batches.next()).resolves.toEqual({ value: [feature('a')], done: false });
  expect(reader.attribution).toBe('Example data');
  controller.abort();
  await expect(batches.next()).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('readers fall back to feature IDs when the configured field is missing or blank', async () => {
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>().mockResolvedValueOnce(Response.json({
    type: 'FeatureCollection',
    features: [
      { ...feature('missing'), properties: {} },
      { ...feature('empty'), id: 0, properties: { key: '' } },
      { ...feature('whitespace'), properties: { key: '  ' } },
    ],
  }));
  const data = await collect(ogcApiFeatures(url, { idField: 'key' }), view, { fetch, signal });
  expect(data.features.map(({ id }) => id)).toEqual(['source:missing', 0, 'source:whitespace']);
});

test('readers do not emit features when neither idField nor a source ID identifies them', async () => {
  const anonymous = { ...feature('unidentified'), id: undefined };
  const fetch = jest.fn<Promise<Response>, Parameters<typeof globalThis.fetch>>().mockResolvedValueOnce(Response.json({
    type: 'FeatureCollection', features: [anonymous],
  }));
  await expect(collect(ogcApiFeatures(url), view, { fetch, signal })).rejects.toThrow('Feature has no stable ID');
});
