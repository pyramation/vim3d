import { openQueryTiles, type QueryTileSourceConfig, type TileSourceReader, type TileView } from '../dist/index.js';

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

test('queries only cells visible at detail zoom with bounded bboxes, stable IDs and attribution', async () => {
  const feature = { type: 'Feature' as const, geometry: null, properties: { id: 'acme/1' } };
  const query = jest.fn(async function* () { yield [feature]; yield [feature]; });
  const fetch = jest.fn();
  const loader = openQueryTiles(config, { query, attribution: 'Acme' }, { fetch });
  loader.updateView({ ...view, frustum: [] });
  await settle();
  expect(query).not.toHaveBeenCalled();
  loader.updateView({ ...view, projection: { type: 'orthographic', pixelsPerMetre: 0.00001 } });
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

test('aborts paging on obsolete views and rejects over-budget tiles', async () => {
  const signals: AbortSignal[] = [];
  let finish: () => void;
  const query: TileSourceReader['query'] = async function* (_, { signal }) {
    signals.push(signal);
    await new Promise<void>(resolve => { finish = resolve; });
    yield [];
    yield [];
  };
  const onError = jest.fn();
  const loader = openQueryTiles(config, { query }, { maxConcurrent: 1, maxPagesPerTile: 1, onError });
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
  expect(onError).toHaveBeenCalledWith(expect.any(RangeError), expect.anything());
  loader.dispose();
});
