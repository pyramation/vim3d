import { type FeatureCollection, loadGeoJSON } from '../dist/index.js';

const body: FeatureCollection = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: { name: 'Street' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0.0001], [2, 0]] } }],
};

const fakeFetch = (status: number, json: unknown) => jest.fn(async () => new Response(JSON.stringify(json), { status })) as unknown as typeof fetch;

test('fetches and resamples', async () => {
  const fetch = fakeFetch(200, body);
  const out = await loadGeoJSON<FeatureCollection>('https://example.com/streets.geojson', { fetch, tolerance: 0.01 });
  expect(out!.features[0].geometry).toEqual({ type: 'LineString', coordinates: [[0, 0], [2, 0]] });
  expect(fetch).toHaveBeenCalledWith('https://example.com/streets.geojson', expect.objectContaining({
    headers: expect.objectContaining({ accept: 'application/geo+json, application/json' }),
  }));
});

test('rejects failed responses', async () => {
  await expect(loadGeoJSON('https://example.com/x', { fetch: fakeFetch(404, {}) })).rejects.toThrow('404');
});

test('rejects JSON that is not GeoJSON', async () => {
  await expect(loadGeoJSON('https://example.com/x', { fetch: fakeFetch(200, { hello: 1 }) })).rejects.toThrow('Not GeoJSON');
});
