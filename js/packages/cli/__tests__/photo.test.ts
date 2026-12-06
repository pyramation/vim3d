import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, sceneToGeodetic } from '@vim3d/core';
import type { Feature, Polygon, Position } from '@vim3d/geojson';
import type { SourceQuery } from '@vim3d/tiles';

import { buildPhotoScene, photoTileZoom, photoView } from '../dist/photo.js';
import { readPhotoPose } from '../dist/photo-exif.js';

function exifFixture(ref = 'T', orientation = 1): Buffer {
  const tiff = Buffer.alloc(258);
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
    [1, 2, 2, 83], [2, 5, 3, 210], [3, 2, 2, 87], [4, 5, 3, 234],
    [5, 1, 1, 1], [6, 5, 1, 194], [16, 2, 2, ref.charCodeAt(0)], [17, 5, 1, 202],
  ]);
  [12, 2, 35, 2, 37, 1, 30, 1, 0, 1, 122, 1, 18, 1, 0, 1]
    .forEach((value, i) => tiff.writeUInt32LE(value, 194 + i * 4));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]);
  jpeg.writeUInt16BE(tiff.length + 8, 4);
  return Buffer.concat([jpeg, Buffer.from('Exif\0\0'), tiff, Buffer.from([0xff, 0xd9])]);
}

test('reads standard JPEG EXIF GPS and derives both FOVs from diagonal equivalence and image aspect', async () => {
  const pose = await readPhotoPose(exifFixture());
  expect(pose).toMatchObject({ lat: -37.5, lon: -122.3, altitude: -6, heading: 17.5, width: 4000, height: 3000 });
  expect(pose.horizontalFov).toBeCloseTo(71.59, 1);
  expect(pose.verticalFov).toBeCloseTo(56.82, 1);
  const portrait = await readPhotoPose(exifFixture('T', 6));
  expect(portrait).toMatchObject({ width: 3000, height: 4000, verticalFov: pose.horizontalFov });
  const magnetic = await readPhotoPose(exifFixture('M'));
  expect(magnetic.heading).toBeUndefined();
  expect(() => photoView(magnetic)).toThrow('true-north');
  expect(photoView(magnetic, { heading: 90 }).forward[0]).toBeCloseTo(1);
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

test('reduces the PMTiles zoom when a long view would exceed the tile budget', async () => {
  const pose = await readPhotoPose(exifFixture());
  const [{ bbox, zoom }] = photoView(pose, { range: 2000, zoom: 18, tileBudget: 16 }).queries;
  expect(zoom).toBeLessThan(18);
  expect(photoTileZoom(bbox, 18, 16)).toBe(zoom);
  expect(photoTileZoom([-122.401, 37.781, -122.4009, 37.7811], 18, 16)).toBe(18);
});
