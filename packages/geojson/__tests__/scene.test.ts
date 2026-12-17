import { geodeticToScene, Heightfield } from '@vim3d/core';

import { toSceneCurves, toScenePoints, toSceneRibbons, type Feature } from '../dist/index.js';

const origin = { lat: 37.7749, lon: -122.4194, elevation: 0 };

test('polygon rings become closed curves in the world frame', () => {
  const curves = toSceneCurves({
    type: 'Feature', id: 7, properties: { name: 'Block' },
    geometry: { type: 'Polygon', coordinates: [[[-122.4194, 37.7749], [-122.4184, 37.7749], [-122.4184, 37.7759], [-122.4194, 37.7749]]] },
  }, origin);
  expect(curves).toHaveLength(1);
  const [curve] = curves;
  expect(curve).toMatchObject({ id: 7, closed: true, properties: { name: 'Block' }, geometry: { primitive: 'curve', args: [] } });
  const [start, east, north] = curve.geometry.vertices!;
  expect(start.map(v => Math.abs(v))).toEqual([0, 0, 0]);
  expect(east[0]).toBeGreaterThan(80);
  expect(north[2]).toBeLessThan(-100);
  expect(east).toEqual(geodeticToScene(origin, 37.7749, -122.4184, 0));
});

test('lines stay open, points are skipped, elevation defaults apply', () => {
  const curves = toSceneCurves({
    type: 'FeatureCollection', features: [
      { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[-122.4194, 37.7749], [-122.4194, 37.7759, 30]] } },
      { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [-122.4194, 37.7749] } },
    ],
  }, origin, { elevation: 10 });
  expect(curves).toHaveLength(1);
  expect(curves[0].closed).toBe(false);
  expect(curves[0].geometry.vertices![0][1]).toBeCloseTo(10, 6);
  expect(curves[0].geometry.vertices![1][1]).toBeGreaterThan(29);
});

test('positions without a finite longitude and latitude are skipped', () => {
  const curves = toSceneCurves({
    type: 'MultiLineString',
    coordinates: [[[-122.4194, 37.7749], [-122.4184] as unknown as [number, number], [-122.4184, 37.7759]], [[-122.4194, 37.7749]]],
  }, origin);
  expect(curves).toHaveLength(1);
  expect(curves[0].geometry.vertices).toHaveLength(2);
  expect(curves[0].geometry.vertices!.flat().every(Number.isFinite)).toBe(true);
});

test('a ring whose repeated endpoint is skipped is closed again', () => {
  const nan = [Number.NaN, Number.NaN] as unknown as [number, number];
  const [curve] = toSceneCurves({
    type: 'Polygon',
    coordinates: [[nan, [-122.4194, 37.7749], [-122.4184, 37.7749], [-122.4184, 37.7759], nan]],
  }, origin);
  const vertices = curve.geometry.vertices!;
  expect(vertices).toHaveLength(4);
  expect(vertices[3]).toEqual(vertices[0]);
});

test('drapes GeoJSON points, curves and ribbons in scene coordinates without changing feature identity', () => {
  const local = { lat: 0, lon: 0, elevation: 0 };
  const heightfield = new Heightfield({
    columns: 3, rows: 3, extent: [-15, -15, 15, 15], heights: [0, 0, 0, 0, 8, 0, 0, 0, 0],
  });
  const drape = { heightfield, offset: 0.25, spacing: 3 };
  const id = 'trail', properties = { name: 'Upland' };
  const line: Feature = { type: 'Feature', id, properties,
    geometry: { type: 'LineString', coordinates: [[-0.0001, 0, 20], [0.0001, 0, 22]] },
  };
  const [curve] = toSceneCurves(line, local, { drape });
  expect(curve).toMatchObject({ id, properties, closed: false });
  expect(curve.geometry.vertices).toContainEqual([0, 8.25, 0]);
  const [ribbon] = toSceneRibbons(line, local, { drape, width: 2 });
  expect(ribbon).toMatchObject({ id, properties });
  const { positions } = ribbon.geometry;
  expect(positions.length).toBeGreaterThan(12);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3);
    expect(y).toBeCloseTo(heightfield.sampleHeight(x, z)! + 0.25);
  }
  expect(toScenePoints({ type: 'Feature', id, properties, geometry: { type: 'Point', coordinates: [0, 0, 20] } },
    local, { drape })).toEqual([{ id, properties, position: [0, 8.25, 0] }]);
  const outside = { type: 'Point', coordinates: [1, 0] } as const;
  expect(toScenePoints({ ...outside, coordinates: [...outside.coordinates] }, local,
    { drape: { ...drape, onMissing: 'omit' } })).toEqual([]);
});
