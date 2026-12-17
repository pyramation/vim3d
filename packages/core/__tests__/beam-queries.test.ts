import { aimForClearance, type BeamFootprint, inspectBeam, minimumTerrainClearance } from '../dist/index.js';

test('aims above the sampled target without lifting the direction to clear a roof', () => {
  const result = aimForClearance({ origin: [0, 2, 0], target: [1000, 999, 0], targetClearanceM: 100,
    height: x => x / 20, obstacle: (x, _, ground) => x === 100 ? ground + 20 : null });
  expect(result.bearingDeg).toBe(90);
  expect(result.elevationDeg).toBeCloseTo(Math.atan2(148, 1000) * 180 / Math.PI);
  expect(Math.hypot(...result.direction)).toBeCloseTo(1);
  expect(result.achievedClearanceM).toBeCloseTo(100);
  expect(result.minCorridorClearanceM).toBeCloseTo(-8.2);
  expect(result.obstruction).toEqual({ x: 100, z: 0, distanceM: 100, heightM: 25 });
  expect(result.profile.find(p => p.distanceM === 100)).toEqual({ distanceM: 100, groundM: 5, beamM: 16.8 });
});

test('reports consecutive missing samples without treating them as clear or guessing a missing target', () => {
  const options = { origin: [0, 10, 0] as const, target: { x: 0, z: -100 }, targetClearanceM: 20 };
  const result = aimForClearance({ ...options, height: (_, z) => z <= -20 && z >= -40 ? null : 0 });
  expect(result.bearingDeg).toBe(0);
  expect(result.missingDataRanges).toEqual([[20, 40]]);
  expect(result.achievedClearanceM).toBe(20);
  expect(result.minCorridorClearanceM).toBeNaN();
  expect(result.profile).toHaveLength(8);
  const noTarget = aimForClearance({ ...options, height: (_, z) => z === -100 ? null : 0 });
  expect(noTarget.missingDataRanges).toEqual([[100, 100]]);
  expect(noTarget.elevationDeg).toBeNaN();
  expect(noTarget.achievedClearanceM).toBeNaN();
  expect(noTarget.direction).toEqual([NaN, NaN, NaN]);
});

test('reports exact target contact when the requested gap is zero', () => {
  const result = aimForClearance({ origin: [0, 10, 0], target: { x: 100, z: 0 }, targetClearanceM: 0,
    height: x => x === 100 ? 0.1 : 0 });
  expect(result.achievedClearanceM).toBe(0);
  expect(result.obstruction).toEqual({ x: 100, z: 0, distanceM: 100, heightM: 0.1 });
});

test('finds the minimum sampled terrain angle and reports if the launch cannot meet uniform clearance', () => {
  const result = minimumTerrainClearance([0, 12, 0], 90, 1000, x => x === 100 ? 32 : 0, 10);
  expect(result.angle).toBeCloseTo(Math.atan2(30, 100) * 180 / Math.PI);
  expect(result.minGap).toMatchObject({ distance: 100, gap: expect.closeTo(10) });
  expect(result.meetsClearanceAtLaunch).toBe(true);
  expect(minimumTerrainClearance([0, 2, 0], 90, 1000, () => 0, 10)).toMatchObject({
    minGap: { distance: 0, gap: 2 }, meetsClearanceAtLaunch: false,
  });
});

test('inspects a fixed ray and reports object IDs, elevations, and unsampled terrain coverage', () => {
  const roof: BeamFootprint = { objectId: 'roof', rings: [[[18, -2], [32, -2], [32, 2], [18, 2]]], minY: 2, maxY: 8 };
  const options = { origin: [0, 7, 0] as const, direction: [2, 0, 0] as const, lengthM: 100, objects: [roof],
    includeSamples: true };
  const result = inspectBeam({ ...options, height: x => x >= 80 ? 12 : 0 });
  expect(result.intersections).toEqual([
    { objectId: 'roof', kind: 'object', distanceM: 20, point: [20, 7, 0] },
    { objectId: 'terrain', kind: 'terrain', distanceM: 80, point: [80, 7, 0] },
  ]);
  expect(result.minClearanceM).toBe(-5);
  expect(result.minClearanceAt).toEqual({ distanceM: 80, point: [80, 7, 0] });
  const missing = inspectBeam({ ...options, height: x => x >= 40 && x <= 60 ? null : 0 });
  expect(missing.missingDataRanges).toEqual([[40, 60]]);
  expect(missing.minClearanceM).toBeNaN();
  expect(missing.intersections).toHaveLength(1);
});

test('applies the authored spread to footprint edges without treating a courtyard as solid', () => {
  const object: BeamFootprint = { objectId: 'courtyard', minY: 0, maxY: 10, rings: [
    [[-5, -10], [105, -10], [105, 10], [-5, 10]], [[-1, -2], [101, -2], [101, 2], [-1, 2]],
  ] };
  const options = { origin: [0, 5, 0] as const, direction: [1, 0, 0] as const, lengthM: 100, height: () => 0, objects: [object] };
  expect(inspectBeam(options).intersections).toEqual([]);
  expect(inspectBeam({ ...options, envelope: { radiusM: 0.2, spreadDeg: 1.2 } }).intersections)
    .toContainEqual({ objectId: 'courtyard', kind: 'object', distanceM: 90, point: [90, 5, 0] });
});

test.each([
  { direction: [0, -2, 0] as const, clearance: 1 },
  { direction: [0, 2, 0] as const, clearance: 9 },
  { direction: [3, -4, 0] as const, clearance: 0.8 },
])('uses the cross-section perpendicular to $direction for terrain clearance', ({ direction, clearance }) => {
  const result = inspectBeam({ origin: [0, 9, 0], direction, lengthM: 8, envelope: { radiusM: 3 }, height: () => 0 });
  expect(result.intersections).toEqual([]);
  expect(result.minClearanceM).toBeCloseTo(clearance);
});

test('probes terrain at the horizontal position of the tilted lower rim', () => {
  const result = inspectBeam({ origin: [0, 9, 0], direction: [3, -4, 0], lengthM: 5, envelope: { radiusM: 2 },
    height: x => x > 1 && x < 2 ? 4 : 0 });
  expect(result.intersections).toEqual([{ objectId: 'terrain', kind: 'terrain', distanceM: 5, point: [3, 5, 0] }]);
  expect(result.minClearanceM).toBeCloseTo(-0.2);
});

test('keeps observed near misses at partially covered stations without treating the corridor as clear', () => {
  const result = inspectBeam({ origin: [0, 10, 0], direction: [1, 0, 0], lengthM: 20, envelope: { radiusM: 2 },
    includeSamples: true, height: (x, z) => x === 20 || (x === 10 && z === 0) ? null : x === 10 && z > 1.9 ? 9 : 0 });
  expect(result.intersections).toEqual([]);
  expect(result.missingDataRanges).toEqual([[10, 20]]);
  expect(result.minClearanceM).toBeNaN();
  expect(result.minClearanceAt).toEqual({ distanceM: 10, point: [10, 10, 0] });
  expect(result.samples?.map(sample => sample.clearanceM)).toEqual([8, 1, NaN]);
});
