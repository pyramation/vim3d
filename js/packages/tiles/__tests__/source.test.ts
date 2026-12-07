import { geodeticToScene } from '@vim3d/core';

import { openQueryTiles, type QueryTileSourceConfig, type TileSourceReader, type TileView } from '../dist/index.js';
import { withId } from '../dist/source.js';

const config: QueryTileSourceConfig = {
  kind: 'socrata', url: 'https://example.com/resource/demo.geojson', bounds: [-76, 39, -74, 41],
  origin: { lon: -75, lat: 40, elevation: 0 }, minZoom: 7, maxZoom: 8, elevationBounds: [0, 0],
  idField: 'id',
};
const view: TileView = {
  frustum: [[1, 0, 0, 70_000], [-1, 0, 0, -40_000], [0, 0, 1, 40_000], [0, 0, -1, -20_000]],
  projection: { type: 'orthographic', pixelsPerMetre: 1 },
  maxScreenSpaceError: 16,
};
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test('waits for named sources on the primary cell and budgets and deduplicates each input separately', async () => {
  const feature = (id: string) => ({ type: 'Feature' as const, id, geometry: null, properties: {} });
  const primary = jest.fn(async function* () { yield [feature('shared')]; });
  let finish: () => void;
  const streets = jest.fn(async function* () {
    await new Promise<void>(resolve => { finish = resolve; });
    yield [feature('shared'), feature('shared'), feature('street'), feature('over-budget')];
  });
  const parks = jest.fn(async function* () {
    yield [feature('partial')];
    throw new Error('Secondary request failed');
  });
  const outside = jest.fn(async function* () { yield []; });
  const configFor = (name: string): QueryTileSourceConfig => ({
    ...config, url: 'https://example.com/' + name, bounds: [-76.5, 39, -74, 41.5], maxZoom: 12,
  });
  const loader = openQueryTiles(config, { query: primary }, { maxFeaturesPerTile: 3 }, [
    { name: 'streets', config: configFor('streets'), reader: { query: streets } },
    { name: 'parks', config: configFor('parks'), reader: { query: parks } },
    { name: 'outside', config: { ...configFor('outside'), bounds: [0, 0, 1, 1] }, reader: { query: outside } },
    { name: 'small', config: { ...configFor('small'), bounds: [-75.9, 40.1, -75.8, 40.2] }, reader: { query: outside } },
  ]);
  loader.updateView(view);
  await settle();
  expect(loader.visible).toEqual([]);
  expect(streets.mock.calls).toEqual(primary.mock.calls);
  expect(primary).toHaveBeenCalledWith([-76, 40, -75, 41], expect.objectContaining({ zoom: 8 }));
  finish();
  await settle();
  expect(parks.mock.calls).toEqual(primary.mock.calls);
  expect(outside).not.toHaveBeenCalled();
  expect(loader.visible[0].data).toMatchObject({
    features: [feature('shared')], sources: { streets: [feature('shared'), feature('street')], parks: [], outside: [], small: [] },
  });
  loader.dispose();
});

test('aborts a secondary reader when its primary cell leaves view', async () => {
  let signal: AbortSignal;
  let finish: () => void;
  const secondary: TileSourceReader['query'] = async function* (_, options) {
    signal = options.signal;
    await new Promise<void>(resolve => { finish = resolve; });
    yield [];
  };
  const onChange = jest.fn();
  const onError = jest.fn();
  const loader = openQueryTiles(config, { async *query() { yield []; } }, { onChange, onError }, [
    { name: 'streets', config, reader: { query: secondary } },
  ]);
  loader.updateView(view);
  await settle();
  loader.updateView(undefined);
  expect(signal.aborted).toBe(true);
  finish();
  await settle();
  expect(onChange).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
  loader.dispose();
});

test('buffers only configured secondary bboxes, clamps to their bounds, and skips full-extent queries', async () => {
  const street = { type: 'Feature' as const, id: 'acme-street', properties: {},
    geometry: { type: 'LineString' as const, coordinates: [[-74.999, 40.5], [-74.999, 40.6]] } };
  type Query = TileSourceReader['query'];
  const primary = jest.fn<ReturnType<Query>, Parameters<Query>>(async function* () { yield []; });
  const query = jest.fn<ReturnType<Query>, Parameters<Query>>(
    async function* ([west, , east]) { yield west < -74.999 && east > -74.999 ? [street] : []; },
  );
  const skip = jest.fn(async function* () { yield []; });
  const bounds = [-76, 40.2, -74.9, 41] as const;
  const loader = openQueryTiles({ ...config, marginMeters: 1_000 }, { query: primary }, {}, [
    { name: 'streets', config: { ...config, bounds, marginMeters: 250 }, reader: { query } },
    { name: 'entire', config: { ...config, bounds, marginMeters: 100_000 }, reader: { query: skip } },
    { name: 'outside', config: { ...config, bounds: [0, 0, 1, 1], marginMeters: 250 }, reader: { query: skip } },
    { name: 'unbuffered', config: { ...config, bounds, marginMeters: 0 }, reader: { query } },
  ]);
  loader.updateView(view);
  await settle();
  const [[bbox, context]] = primary.mock.calls;
  expect(bbox).toEqual([-76, 40, -75, 41]);
  expect(query).toHaveBeenCalledTimes(2);
  const [[buffered, bufferedContext], [unbuffered]] = query.mock.calls;
  expect(buffered.slice(0, 2)).toEqual([-76, 40.2]);
  expect(buffered[2]).toBeCloseTo(-74.997, 3);
  expect(buffered[3]).toBe(41);
  expect(bufferedContext).toBe(context);
  expect(unbuffered).toEqual(bbox);
  expect(skip).not.toHaveBeenCalled();
  expect(loader.visible[0].data.sources).toEqual({ streets: [street], entire: [], outside: [], unbuffered: [] });
  loader.dispose();
});

test.each([-1, Infinity, NaN])('rejects an invalid source margin of %s metres', marginMeters => {
  const reader = { async *query() { yield []; } };
  expect(() => openQueryTiles(config, reader, {}, [
    { name: 'streets', config: { ...config, marginMeters }, reader },
  ])).toThrow('Invalid tile source marginMeters');
});

test('keeps off-origin elevated features inside the query culling bounds', async () => {
  const origin = { lon: 0, lat: 0, elevation: 0 };
  const [x, y, z] = geodeticToScene(origin, 0.005, 30.01, 1000);
  const query = jest.fn(async function* () { yield []; });
  const loader = openQueryTiles({
    ...config, origin, bounds: [30, 0, 30.01, 0.01], elevationBounds: [0, 1000],
  }, { query });
  loader.updateView({
    ...view, frustum: [[1, 0, 0, 1 - x], [-1, 0, 0, 1 + x], [0, 1, 0, 1 - y],
      [0, -1, 0, 1 + y], [0, 0, 1, 1 - z], [0, 0, -1, 1 + z]],
  });
  await settle();
  expect(query).toHaveBeenCalledWith([30.005000000000003, 0, 30.01, 0.005], expect.objectContaining({ zoom: 8 }));
  loader.dispose();
});

test('queries bounded coarse cells for a fully framed district', async () => {
  const query = jest.fn(async function* () { yield []; });
  const district = {
    ...config, bounds: [-75.01, 39.99, -74.99, 40.01] as const, minZoom: 15, maxZoom: 17,
  };
  const loader = openQueryTiles(district, { query }, { maxVisibleTiles: 4 });
  loader.updateView({
    ...view, frustum: [[1, 0, 0, 1_000], [-1, 0, 0, 1_000], [0, 0, 1, 1_200], [0, 0, -1, 1_200]],
  });
  await settle();
  expect(query).toHaveBeenCalledTimes(4);
  expect(loader.visible.map(({ data }) => [data.bbox, data.zoom])).toEqual([
    [[-75.01, 39.99, -75, 40], 15], [[-75, 39.99, -74.99, 40], 15],
    [[-75.01, 40, -75, 40.01], 15], [[-75, 40, -74.99, 40.01], 15],
  ]);
  loader.dispose();
});

test('queries a visible coarse cell when the root is below the screen-space error threshold', async () => {
  const features = [1, 2].map(id => ({ type: 'Feature' as const, id, geometry: null, properties: {} }));
  const query = jest.fn(async function* () { yield features; });
  const loader = openQueryTiles(config, { query }, { maxFeaturesPerTile: 1 });
  const coarseView: TileView = { ...view, projection: { type: 'orthographic', pixelsPerMetre: 0.00001 } };
  loader.updateView(coarseView);
  await settle();
  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith([-76, 40, -75, 41], expect.objectContaining({ zoom: 8 }));
  expect(loader.visible[0].data.features).toEqual(features.slice(0, 1));
  loader.updateView({ ...coarseView, frustum: [[1, 0, 0, -1_000_000]] });
  await settle();
  expect(query).toHaveBeenCalledTimes(1);
  expect(loader.visible).toEqual([]);
  loader.dispose();
});

test('queries near cells even when other visible cells are below the perspective detail threshold', async () => {
  const query = jest.fn(async function* () { yield []; });
  const loader = openQueryTiles({ ...config, minZoom: 8 }, { query });
  loader.updateView({
    ...view,
    frustum: [[1, 0, 0, 90_000], [-1, 0, 0, 90_000], [0, 0, 1, 120_000], [0, 0, -1, 120_000]],
    projection: { type: 'perspective', position: [-80_000, 10_000, -100_000], pixelsPerMetreAtUnitDistance: 16 },
  });
  await settle();
  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith([-76, 40, -75, 41], expect.objectContaining({ zoom: 8 }));
  loader.dispose();
});

test('queries only cells visible at detail zoom with bounded bboxes, stable IDs and attribution', async () => {
  const feature = { type: 'Feature' as const, geometry: null, properties: { id: 'acme/1' } };
  const query = jest.fn(async function* () { yield [feature]; yield [feature]; });
  const fetch = jest.fn();
  const loader = openQueryTiles(config, { query, attribution: 'Acme' }, { fetch });
  loader.updateView({ ...view, frustum: [] });
  await settle();
  expect(query).not.toHaveBeenCalled();
  loader.updateView(view);
  await settle();
  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith([-76, 40, -75, 41], expect.objectContaining({ zoom: 8, fetch }));
  expect(loader.visible).toHaveLength(1);
  for (const entry of loader.visible) expect(entry.data).toMatchObject({
    attribution: 'Acme', features: [{ ...feature, id: 'acme/1' }],
  });
  loader.dispose();
});

test('aborts paging on obsolete views', async () => {
  const signals: AbortSignal[] = [];
  let finish: () => void;
  const query: TileSourceReader['query'] = async function* (_, { signal }) {
    signals.push(signal);
    await new Promise<void>(resolve => { finish = resolve; });
    yield [];
    yield [];
  };
  const onError = jest.fn();
  const loader = openQueryTiles(config, { query }, { maxConcurrent: 1, onError });
  loader.updateView(view);
  await settle();
  expect(signals).toHaveLength(1);
  loader.updateView(undefined);
  expect(signals[0].aborted).toBe(true);
  finish();
  await settle();
  expect(onError).not.toHaveBeenCalled();
  loader.updateView(view);
  await settle();
  finish();
  await settle();
  expect(onError).not.toHaveBeenCalled();
  expect(loader.visible).toHaveLength(1);
  loader.dispose();
});

test('truncates by feature count rather than the number of batches', async () => {
  const closed = jest.fn();
  const query: TileSourceReader['query'] = async function* () {
    const feature = (id: number) => ({ type: 'Feature' as const, id, geometry: null, properties: {} });
    try {
      for (let id = 0; id < 35; id++) yield [feature(id)];
      yield [feature(35), feature(36), feature(37)];
      throw new Error('should have stopped reading');
    } finally {
      closed();
    }
  };
  const onError = jest.fn();
  const loader = openQueryTiles(config, { query }, { maxFeaturesPerTile: 37, onError });
  loader.updateView(view);
  await settle();
  expect(onError).not.toHaveBeenCalled();
  expect(closed).toHaveBeenCalledTimes(1);
  expect(loader.visible[0].data.features.map(feature => feature.id)).toEqual(Array.from({ length: 37 }, (_, id) => id));
  loader.dispose();
});

test('deduplicates native and property IDs in separate namespaces', async () => {
  const feature = { type: 'Feature' as const, geometry: null, properties: {} };
  const native = { ...feature, id: 7 };
  const property = { ...feature, properties: { id: 7 } };
  const query = jest.fn(async function* () {
    yield [native, withId(property, 'id'), native, property];
  });
  const loader = openQueryTiles(config, { query });
  loader.updateView(view);
  await settle();
  expect(loader.visible[0].data.features).toEqual([native, { ...property, id: 7 }]);
  loader.dispose();
});

test('keeps street-scale bounds tight and falls back to coarser cells under the tile budget', async () => {
  const config = {
    kind: 'socrata' as const, url: 'https://example.com/resource/demo.geojson',
    origin: { lon: -75, lat: 40, elevation: 0 },
    bounds: [-75.01, 39.99, -74.99, 40.01] as const, minZoom: 14, maxZoom: 20,
  };
  const query = jest.fn(async function* () { yield []; });
  const loader = openQueryTiles(config, { query }, { maxVisibleTiles: 4 });
  const street: TileView = {
    frustum: [[1, 0, 0, 310], [-1, 0, 0, -300], [0, 0, 1, 410], [0, 0, -1, -400]],
    projection: { type: 'orthographic', pixelsPerMetre: 10 }, maxScreenSpaceError: 0.1,
  };
  loader.updateView(street);
  await settle();
  expect(loader.visible).not.toHaveLength(0);
  expect(loader.visible.every(entry => entry.data.zoom === 20)).toBe(true);
  query.mockClear();
  loader.updateView({
    ...street,
    frustum: [[1, 0, 0, 600], [-1, 0, 0, -100], [0, 0, 1, 800], [0, 0, -1, -100]],
  });
  await settle();
  expect(query).toHaveBeenCalled();
  expect(query.mock.calls.length).toBeLessThanOrEqual(4);
  expect(loader.visible.every(entry => entry.data.zoom < 20)).toBe(true);
  loader.dispose();
});

test('queries a close-up at a four-cell junction', async () => {
  const query = jest.fn(async function* () { yield []; });
  const loader = openQueryTiles(config, { query });
  loader.updateView({
    ...view,
    frustum: [[1, 0, 0, 1], [-1, 0, 0, 1], [0, 0, 1, 1], [0, 0, -1, 1]],
  });
  await settle();
  expect(query).toHaveBeenCalledTimes(4);
  expect(loader.visible).toHaveLength(4);
  loader.dispose();
});
