import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, sceneToGeodetic } from '@vim3d/core';
import type { Feature, Polygon, Position } from '@vim3d/geojson';
import { PMTilesTileBudgetError, type SourceQuery } from '@vim3d/tiles';

import { buildPhotoScene, photoBeamQuery, photoTileZoom, photoView } from '../dist/photo.js';
import { readPhotoPose } from '../dist/photo-exif.js';
import { fitPhotoSkyline, movedPhotoCamera, photoSkyline, skylineRenderer } from '../dist/photo-fit.js';

function exifFixture(ref = 'T', orientation = 1): Buffer {
  const tiff = Buffer.alloc(278);
  tiff.write('II');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  const ifd = (offset: number, entries: number[][]) => {
    tiff.writeUInt16LE(entries.length, offset);
    for (const [i, [tag, type, count, value]] of entries.entries()) {
      const at = offset + 2 + 12 * i;
      tiff.writeUInt16LE(tag, at);
      tiff.writeUInt16LE(type, at + 2);
      tiff.writeUInt32LE(count, at + 4);
      tiff.writeUInt32LE(value, at + 8);
    }
  };
  ifd(8, [[0x112, 3, 1, orientation], [0x8769, 4, 1, 50], [0x8825, 4, 1, 92]]);
  ifd(50, [[0xa002, 4, 1, 4000], [0xa003, 4, 1, 3000], [0xa405, 3, 1, 24]]);
  ifd(92, [
    [1, 2, 2, 83], [2, 5, 3, 222], [3, 2, 2, 87], [4, 5, 3, 246],
    [5, 1, 1, 1], [6, 5, 1, 206], [16, 2, 2, ref.charCodeAt(0)], [17, 5, 1, 214], [31, 5, 1, 270],
  ]);
  [12, 2, 35, 2, 37, 1, 30, 1, 0, 1, 122, 1, 18, 1, 0, 1, 37, 2]
    .forEach((value, i) => tiff.writeUInt32LE(value, 206 + i * 4));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]);
  jpeg.writeUInt16BE(tiff.length + 8, 4);
  return Buffer.concat([jpeg, Buffer.from('Exif\0\0'), tiff, Buffer.from([0xff, 0xd9])]);
}

test('reads standard JPEG EXIF GPS and derives both FOVs from diagonal equivalence and image aspect', async () => {
  const pose = await readPhotoPose(exifFixture());
  expect(pose).toMatchObject({ lat: -37.5, lon: -122.3, altitude: -6, heading: 17.5, width: 4000, height: 3000 });
  expect(pose.horizontalFov).toBeCloseTo(71.59, 1);
  expect(pose.positionError).toBe(18.5);
  expect(pose.verticalFov).toBeCloseTo(56.82, 1);
  const portrait = await readPhotoPose(exifFixture('T', 6));
  expect(portrait).toMatchObject({ width: 3000, height: 4000, verticalFov: pose.horizontalFov });
  const magnetic = await readPhotoPose(exifFixture('M'));
  expect(magnetic.heading).toBeUndefined();
  expect(() => photoView(magnetic)).toThrow('true-north');
  expect(photoView(magnetic, { heading: 90 }).forward[0]).toBeCloseTo(1);
});

test('continues reconstruction when footprints straddle or lie outside the terrain grid', async () => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0, range: 200 };
  const { origin } = photoView(pose, options);
  const building = (x: number): Feature<Polygon> => ({
    type: 'Feature', properties: { height: 12 }, geometry: { type: 'Polygon', coordinates: [
      [[x - 3, -90], [x + 3, -90], [x + 3, -84], [x - 3, -84], [x - 3, -90]].map(([east, south]) => {
        const { lon, lat } = sceneToGeodetic(origin, [east, 0, south]);
        return [lon, lat];
      }),
    ] },
  });
  const result = await buildPhotoScene(pose, {
    async *query() { yield [building(0), building(20)]; },
  }, { signal: new AbortController().signal }, {
    ...options, terrain: {
      grid: { columns: 2, rows: 2, origin: [-20, -100], spacing: [20, 100], heights: [4, 4, 4, 4] },
      height: x => x <= 0 ? 4 : null,
    },
  });
  expect(result.buildings).toBe(1);
  expect(result.text).toMatch(/set positions \[[^,]+,16,/);
});

test('matches an image silhouette to a rendered mesh and respects angular overrides', () => {
  const width = 120, height = 90;
  const render = skylineRenderer([{
    positions: [-22, 0, -50, 27, 0, -50, 27, 17, -50, 10, 17, -50, 10, 9, -50, -22, 9, -50],
    indices: [0, 1, 4, 1, 2, 4, 2, 3, 4, 0, 4, 5],
  }], { aspect: width / height, fovy: 55, eye: 1.6, near: 0.1, far: 400 }, width, height);
  const target = { heading: 12, pitch: 10, east: 0, north: 0 };
  const predicted = render(target);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rgba.set(y < predicted[x] ? [155, 187, 210, 255] : [69, 61, 52, 255], (y * width + x) * 4);
    }
  }
  const observed = photoSkyline(rgba, width, height);
  expect(observed[width / 2]).toBe(Math.ceil(predicted[width / 2]));
  const search = { ...target, heading: 0, pitch: 0, headingSpan: 30, pitchSpan: 20, positionRadius: 0 };
  const fit = fitPhotoSkyline(observed, height, render, search);
  expect(Math.abs(fit.heading - target.heading)).toBeLessThan(1);
  expect(Math.abs(fit.pitch - target.pitch)).toBeLessThan(1);
  const locked = fitPhotoSkyline(observed, height, render, { ...search, headingSpan: 0, pitchSpan: 0 });
  expect(locked).toMatchObject({ heading: 0, pitch: 0, east: 0, north: 0 });
  expect(fit.score).toBeGreaterThan(locked.score);
});

test('queries only the camera bbox at the requested zoom and drops off-frustum buildings', async () => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0, range: 200, zoom: 14 };
  const view = photoView(pose, options);
  const point = (x: number, z: number): Position => {
    const { lat, lon } = sceneToGeodetic(view.origin, [x, 0, z]);
    return [lon, lat];
  };
  const box = (x: number, z: number, d = 3) =>
    [point(x - d, z - d), point(x + d, z - d), point(x + d, z + d), point(x - d, z + d), point(x - d, z - d)];
  const building = (coordinates: Position[][], height: number): Feature<Polygon> =>
    ({ type: 'Feature', geometry: { type: 'Polygon', coordinates }, properties: { height } });
  const queries: SourceQuery[] = [];
  const signal = new AbortController().signal;
  const result = await buildPhotoScene(pose, {
    async *query(bbox, context) {
      queries.push({ bbox, zoom: context.zoom });
      expect(context.signal).toBe(signal);
      yield [building([box(0, -50), box(0, -50, 1)], 12), building([box(100, -30)], 20)];
      yield [building([box(0, 25)], 30), building([box(0, -250)], 40)];
    },
  }, { signal }, options);
  const [west, south, east, north] = queries[0].bbox;
  expect(queries).toHaveLength(1);
  expect(queries[0].zoom).toBe(14);
  expect(west).toBeLessThan(pose.lon);
  expect(south).toBeCloseTo(pose.lat, 8);
  expect(east).toBeGreaterThan(pose.lon);
  expect(north).toBeGreaterThan(pose.lat);
  expect(result.buildings).toBe(1);
  const scene = compileScene({ path: 'photo.vim3d', text: result.text });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const frame = evaluateFrame(scene.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(scene.value.view?.camera).toBe('/obj/photoEye');
  expect(frame.value.cameras.find(camera => camera.path === '/obj/photoEye')?.camera).toMatchObject({
    position: [0, 1.6, 0], fovy: expect.closeTo(pose.verticalFov), zfar: 200,
  });
  const positions = JSON.parse(result.text.match(/set positions (\[[^\n]+\])/u)![1]) as number[];
  expect(positions).toHaveLength(48);
  expect(Math.max(...positions.filter((_, i) => i % 3 === 1))).toBe(12);
});

test.each([
  [12, 'part', 12, 0],
  [0, 'parent', 90, 90],
])('renders and inspects usable parts or their parent (part height %s)', async (partHeight, id, center, edge) => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0, range: 200, zoom: 14 };
  const { origin } = photoView(pose, options);
  const box = (side: number) => [[-side, -side], [side, -side], [side, side], [-side, side], [-side, -side]].map(([x, z]) => {
    const { lon, lat } = sceneToGeodetic(origin, [x, 0, z]);
    return [lon, lat] as Position;
  });
  const features: Feature<Polygon>[] = [
    { type: 'Feature', id: 'parent', geometry: { type: 'Polygon', coordinates: [box(10)] },
      properties: { id: 'parent', has_parts: true, height: 90 } },
    { type: 'Feature', id: 'part', geometry: { type: 'Polygon', coordinates: [box(4)] },
      properties: { building_id: 'parent', height: partHeight } },
  ];
  const beamQuery = photoBeamQuery(origin, [0, 5, 0], [100, 0, 0], undefined);
  const result = await buildPhotoScene(pose, {
    async *query(_, { zoom } = {}) { yield zoom === beamQuery.zoom ? features : features.slice(0, 1); },
  }, {}, { ...options, beamQuery });
  expect(result.buildings).toBe(1);
  expect(result.obstacles.map(o => o.objectId)).toEqual([id]);
  expect(result.roofAt(0, 0, 0)).toBe(center);
  expect(result.roofAt(8, 0, 0)).toBe(edge);
});

test('uses only the finest queried footprint for a repeated id', async () => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0, range: 200, zoom: 14 };
  const { origin } = photoView(pose, options);
  const beamQuery = photoBeamQuery(origin, [0, 5, 0], [100, 0, 0], undefined);
  const result = await buildPhotoScene(pose, {
    async *query(_, { zoom } = {}) {
      const side = zoom === beamQuery.zoom ? 4 : 10;
      const ring: Position[] = [[-side, -side], [side, -side], [side, side], [-side, side], [-side, -side]]
        .map(([x, z]) => { const { lon, lat } = sceneToGeodetic(origin, [x, 0, z]); return [lon, lat]; });
      yield [{ type: 'Feature', id: 'same', properties: { height: 10 }, geometry: { type: 'Polygon', coordinates: [ring] } }];
    },
  }, {}, { ...options, beamQuery });
  expect(result.buildings).toBe(1);
  expect(result.roofAt(0, 0, 0)).toBe(10);
  expect(result.roofAt(8, 0, 0)).toBe(0);
});

test('photo requires a bounded binary source and output directory', () => {
  const cli = resolve(__dirname, '../dist/cli.js');
  const result = spawnSync(process.execPath, [cli, 'photo', 'input.jpg', '--source', 'https://example.com/buildings.json', '--out', 'unused'],
    { encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Expected a .fgb or .pmtiles source URL');
});

test('retains distinct tile fragments with the same building ID', async () => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0 };
  const { origin } = photoView(pose, options);
  const fragment = (start: number): Feature<Polygon> => ({
    id: 'shared', type: 'Feature', properties: { height: 8 },
    geometry: { type: 'Polygon', coordinates: [[[start, -50], [start + 4, -50], [start + 4, -60], [start, -50]]
      .map(([x, z]) => {
        const { lon, lat } = sceneToGeodetic(origin, [x, 0, z]);
        return [lon, lat];
      })] },
  });
  const first = fragment(0);
  const scene = await buildPhotoScene(pose, {
    async *query() { yield [first]; yield [first, fragment(4)]; },
  }, { signal: new AbortController().signal }, options);
  expect(scene.buildings).toBe(2);
});

test('unions overlapping buffered fragments before extruding the roof and walls', async () => {
  const pose = await readPhotoPose(exifFixture());
  const options = { heading: 0 };
  const { origin } = photoView(pose, options);
  const fragment = (left: number, right: number): Feature<Polygon> => ({
    type: 'Feature', id: 'shared', properties: { height: 8 },
    geometry: { type: 'Polygon', coordinates: [[[left, -50], [right, -50], [right, -60], [left, -60], [left, -50]]
      .map(([x, z]) => {
        const { lat, lon } = sceneToGeodetic(origin, [x, 0, z]);
        return [lon, lat];
      })] },
  });
  const scene = await buildPhotoScene(pose, {
    async *query() { yield [fragment(-5, 5)]; yield [fragment(0, 10)]; },
  }, { signal: new AbortController().signal }, options);
  expect(scene.buildings).toBe(1);
  const positions = JSON.parse(scene.text.match(/set positions (\[[^\n]+\])/u)![1]) as number[];
  const indices = JSON.parse(scene.text.match(/set indices (\[[^\n]+\])/u)![1]) as number[];
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => index * 3);
    if ([a, b, c].some(index => positions[index + 1] !== 8)) continue;
    area += Math.abs((positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]) -
      (positions[c] - positions[a]) * (positions[b + 2] - positions[a + 2])) / 2;
  }
  expect(area).toBeCloseTo(150);
});

test('reduces the PMTiles zoom when a long view would exceed the tile budget', async () => {
  const pose = await readPhotoPose(exifFixture());
  const [{ bbox, zoom }] = photoView(pose, { range: 2000, zoom: 18, tileBudget: 16 }).queries;
  expect(zoom).toBeLessThan(18);
  expect(photoTileZoom(bbox, 18, 16)).toBe(zoom);
  expect(photoTileZoom([-122.401, 37.781, -122.4009, 37.7811], 18, 16)).toBe(18);
});

test('streams a building in the moved view that a narrow, locked photo view misses', async () => {
  const pose = { ...await readPhotoPose(exifFixture()), horizontalFov: 4, verticalFov: 3 };
  const search = { heading: 0, pitch: 0, east: 0, north: 0, headingSpan: 0, pitchSpan: 0, positionRadius: 0 };
  const options = { heading: search.heading, range: 120 };
  const photo = photoView(pose, options);
  const { position, forward } = movedPhotoCamera(search, 1.6);
  const x = position[0] + 25 * forward[0], z = position[2] + 25 * forward[2];
  const ring: Position[] = [[x - 1, z - 1], [x + 1, z - 1], [x + 1, z + 1], [x - 1, z + 1], [x - 1, z - 1]]
    .map(([east, south]) => {
      const { lon, lat } = sceneToGeodetic(photo.origin, [east, 0, south]);
      return [lon, lat];
    });
  const contains = ([west, south, east, north]: SourceQuery['bbox']) =>
    ring.every(([lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north);
  expect(photo.queries.some(({ bbox }) => contains(bbox))).toBe(false);
  const result = await buildPhotoScene(pose, {
    async *query(bbox) {
      if (!contains(bbox)) return;
      const feature: Feature<Polygon> = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { height: 16 } };
      yield [feature];
    },
  }, { signal: new AbortController().signal }, { ...options, search, zoom: 18, tileBudget: 16 });
  expect(result.buildings).toBe(1);
});

test('retries just the photo envelope when the combined view exceeds PMTiles budget', async () => {
  const pose = { ...await readPhotoPose(exifFixture()), horizontalFov: 4, verticalFov: 3 };
  const search = { heading: 0, pitch: 0, east: 0, north: 0, headingSpan: 0, pitchSpan: 0, positionRadius: 0 };
  const options = { heading: 0, search, range: 120, zoom: 18, tileBudget: 16 };
  const combined = photoView(pose, options);
  const photoOnly = photoView(pose, options, false);
  const point = (x: number, z: number): Position => {
    const { lon, lat } = sceneToGeodetic(combined.origin, [x, 0, z]);
    return [lon, lat];
  };
  const seen: SourceQuery[] = [];
  const result = await buildPhotoScene(pose, {
    async *query(bbox, { zoom }) {
      seen.push({ bbox, zoom });
      if (seen.length === 1) throw new PMTilesTileBudgetError();
      const feature: Feature<Polygon> = { type: 'Feature', properties: { height: 12 },
        geometry: { type: 'Polygon', coordinates: [[point(-1, -50), point(1, -50), point(0, -55), point(-1, -50)]] } };
      yield [feature];
    },
  }, { signal: new AbortController().signal }, options);
  expect(combined.queries).not.toEqual(photoOnly.queries);
  expect(seen).toEqual([...combined.queries, ...photoOnly.queries]);
  expect(result).toMatchObject({ buildings: 1, movedCoverageLimited: true });
});
