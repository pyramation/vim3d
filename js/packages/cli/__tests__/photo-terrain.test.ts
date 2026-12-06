import { PNG } from 'pngjs';

import { minimumTerrainClearance } from '../dist/beam-profile.js';
import { beamPhotoFar } from '../dist/photo-fit.js';
import { retouchPhoto } from '../dist/photo-retouch.js';
import { loadPhotoTerrain, planBeam, terrariumHeight } from '../dist/photo-terrain.js';
import { wideBeamFov, wideBeamView } from '../dist/photo-wide.js';

test('frames either corridor bearing from the side, lower and nearer to the source than the target', () => {
  for (const [dx, dz] of [[1000, 0], [0, -1000]]) {
    const { position: [x, y, z], focus } = wideBeamView([0, 5, 0], [dx, 80, dz]);
    expect(Math.hypot(x, z)).toBeLessThan(Math.hypot(x - dx, z - dz));
    expect(Math.abs(x * dz - z * dx) / 1000).toBeGreaterThan(y);
    expect(focus[1]).toBeGreaterThan(80);
  }
});

test.each([0.56, 1.33, 2])('fits the target and beam ribbon inside aspect %s', aspect => {
  const bounds = [{ position: [-1800, 400, -3800] as const, radius: 20 },
    { position: [1300, 700, -3200] as const, radius: 35 }];
  const tangent = Math.tan(wideBeamFov(aspect, bounds) * Math.PI / 360);
  for (const { position: [x, y, z], radius } of bounds) {
    expect((Math.abs(x) + radius) / ((-z - radius) * tangent * aspect)).toBeLessThan(0.86);
    expect((Math.abs(y) + radius) / ((-z - radius) * tangent)).toBeLessThan(0.86);
  }
});

test('extends the beam capture beyond the photo range without shortening it', () => {
  const endpoints = [{ depth: -50, radius: 1 }, { depth: 6400, radius: 12 }];
  expect(beamPhotoFar(400, endpoints)).toBeGreaterThan(6412);
  expect(beamPhotoFar(7000, endpoints)).toBe(7000);
  expect(beamPhotoFar(400, [])).toBe(400);
});

test('decodes Terrarium elevations and reads only unique tiles in the local grid', async () => {
  expect(terrariumHeight(128, 12, 128)).toBe(12.5);
  expect(terrariumHeight(127, 255, 128)).toBe(-0.5);
  const image = new PNG({ width: 256, height: 256 });
  for (let offset = 0; offset < image.data.length; offset += 4) image.data.set([128, 12, 128, 255], offset);
  const bytes = PNG.sync.write(image);
  const fetchTile = jest.fn(async () => new Response(new Uint8Array(bytes)));
  const terrain = await loadPhotoTerrain('https://example.com/terrarium/{z}/{x}/{y}.png',
    { lat: 37.7947, lon: -122.3946, elevation: 0 }, [], new AbortController().signal, fetchTile);
  expect(terrain.datum).toBe(12.5);
  expect(terrain.field.sampleHeight(0, 0)).toBe(0);
  expect(fetchTile).toHaveBeenCalledTimes(terrain.tileCount);
  expect(terrain.tileCount).toBeLessThan(8);
  expect(fetchTile).toHaveBeenCalledWith(expect.stringMatching(/\/12\/\d+\/\d+\.png$/), expect.anything());
});

test.each([
  ['oversized response body', () => new Response(new Uint8Array(1024 * 1024 + 1)), 'Terrarium tile exceeds 1 MiB'],
  ['invalid dimensions', () => new Response(new Uint8Array(PNG.sync.write(new PNG({ width: 257, height: 256 })))),
    'Expected non-interlaced 256x256 Terrarium PNG tiles'],
  ['duplicate image header', () => {
    const tile = PNG.sync.write(new PNG({ width: 256, height: 256 }));
    return new Response(new Uint8Array(Buffer.concat([tile.subarray(0, 33), tile.subarray(8)])));
  }, 'Invalid Terrarium PNG chunk'],
])('rejects %s before decoding a tile', async (_name, response, error) => {
  const decode = jest.spyOn(PNG.sync, 'read');
  try {
    await expect(loadPhotoTerrain('https://example.com/{z}/{x}/{y}.png', { lat: 0, lon: 0, elevation: 0 },
      [], new AbortController().signal, async () => response())).rejects.toThrow(error);
    expect(decode).not.toHaveBeenCalled();
  } finally {
    decode.mockRestore();
  }
});

test('retouches saturated pixels inside the selected polygon and leaves the rest untouched', () => {
  const sky = [60, 85, 120, 255], streak = [255, 0, 255, 255];
  const source = new Uint8ClampedArray([...sky, ...sky, ...streak, ...streak, ...sky, ...sky]);
  const cleaned = retouchPhoto(source, 2, 3, [0, 0.33, 0.5, 0.33, 0.5, 0.67, 0, 0.67]);
  expect([...cleaned]).toEqual([...sky, ...sky, ...sky, ...streak, ...sky, ...sky]);
});

test('aims for the requested gap at the target without letting roofs change the angle', () => {
  const plan = planBeam([0, 2, 0], [1000, 50, 0], x => x / 20, 100, (x, _, ground) =>
    x === 100 ? ground + 20 : ground);
  expect(plan.bearing).toBe(90);
  expect(plan.angle).toBeCloseTo(Math.atan2(148, 1000) * 180 / Math.PI);
  expect(plan.targetGap).toBeCloseTo(100);
  expect(plan.profile.find(p => p.distance === 100)).toEqual({ distance: 100, terrain: 5, obstacle: 25 });
});

test('finds the sampled minimum elevation and reports if the launch cannot meet uniform clearance', () => {
  const ridge = (x: number) => x === 100 ? 32 : 0;
  const result = minimumTerrainClearance([0, 12, 0], 90, 1000, ridge, 10);
  expect(result.angle).toBeCloseTo(Math.atan2(30, 100) * 180 / Math.PI);
  expect(result.minGap).toMatchObject({ distance: 100, gap: expect.closeTo(10) });
  expect(result.meetsClearanceAtLaunch).toBe(true);
  expect(minimumTerrainClearance([0, 2, 0], 90, 1000, () => 0, 10)).toMatchObject({
    minGap: { distance: 0, gap: 2 }, meetsClearanceAtLaunch: false,
  });
});
