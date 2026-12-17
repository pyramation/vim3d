import type { Vec3 } from './types.js';

const radians = Math.PI / 180;

type TerrainHeight = (x: number, z: number) => number | null;
type DataRanges = Array<[startM: number, endM: number]>;
type TerrainPoint = { x: number; z: number; distanceM: number; heightM: number };

export interface AimForClearanceOptions {
  origin: Vec3;
  target: Vec3 | { x: number; z: number };
  targetClearanceM: number;
  height: TerrainHeight;
  obstacle?: (x: number, z: number, ground: number) => number | null;
  stepM?: number;
}

export interface AimForClearanceResult {
  direction: Vec3;
  elevationDeg: number;
  bearingDeg: number;
  achievedClearanceM: number;
  minCorridorClearanceM: number;
  obstruction?: TerrainPoint;
  missingDataRanges: DataRanges;
  profile: Array<{ distanceM: number; groundM: number; beamM: number }>;
}

export interface BeamFootprint {
  objectId: string;
  rings: ReadonlyArray<ReadonlyArray<readonly [x: number, z: number]>>;
  minY: number;
  maxY: number;
}

export interface InspectBeamOptions {
  origin: Vec3;
  direction: Vec3;
  lengthM: number;
  envelope?: { radiusM?: number; spreadDeg?: number };
  height: TerrainHeight;
  objects?: readonly BeamFootprint[];
  stepM?: number;
  includeSamples?: boolean;
}

interface BeamStation {
  distanceM: number;
  point: Vec3;
}

export interface InspectBeamResult {
  intersections: Array<BeamStation & { objectId: string; kind: 'terrain' | 'object' }>;
  minClearanceM: number;
  minClearanceAt: BeamStation;
  missingDataRanges: DataRanges;
  samples?: Array<BeamStation & { clearanceM: number }>;
}

function steps(lengthM: number, stepM: number) {
  const count = Math.ceil(lengthM / stepM);
  if (!Number.isFinite(lengthM) || lengthM <= 0 || !Number.isFinite(stepM) || stepM <= 0 || count > 100_000) {
    throw new Error('Expected a positive finite distance and step with no more than 100,000 sampling intervals');
  }
  return count;
}

function trackMissing(ranges: DataRanges, missing: boolean, distance: number, previousMissing: boolean) {
  if (missing) {
    if (previousMissing) ranges[ranges.length - 1][1] = distance;
    else ranges.push([distance, distance]);
  }
}

export function beamHeight(originHeight: number, angle: number, distance: number): number {
  return originHeight + Math.tan(angle * radians) * distance;
}

export function targetBeamAngle(originHeight: number, targetHeight: number, distance: number, clearance: number): number {
  if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(clearance) || clearance < 0) {
    throw new Error('Expected a positive beam distance and nonnegative clearance');
  }
  return Math.atan2(targetHeight + clearance - originHeight, distance) / radians;
}

export function sampleBeamTerrain(origin: Vec3, bearing: number, distance: number, height: (x: number, z: number) => number) {
  const count = steps(distance, 10);
  if (!Number.isFinite(bearing)) throw new Error('Invalid beam bearing');
  const heading = bearing * radians, dx = Math.sin(heading), dz = -Math.cos(heading);
  return Array.from({ length: count + 1 }, (_, i) => {
    const d = i / count * distance, x = origin[0] + d * dx, z = origin[2] + d * dz;
    return { distance: d, x, z, terrain: height(x, z) };
  });
}

export function minimumTerrainClearance(origin: Vec3, bearing: number, distance: number,
  height: (x: number, z: number) => number, clearance: number) {
  const points = sampleBeamTerrain(origin, bearing, distance, height);
  const angle = points.slice(1).reduce((maximum, point) =>
    Math.max(maximum, targetBeamAngle(origin[1], point.terrain, point.distance, clearance)), -90);
  const gaps = points.map(point => {
    const y = beamHeight(origin[1], angle, point.distance);
    return { position: [point.x, y, point.z] as Vec3, distance: point.distance, gap: y - point.terrain };
  });
  return { angle, minGap: gaps.reduce((minimum, point) => point.gap < minimum.gap ? point : minimum),
    meetsClearanceAtLaunch: gaps[0].gap >= clearance };
}

export function aimForClearance({ origin, target, targetClearanceM, height, obstacle, stepM = 10 }:
AimForClearanceOptions): AimForClearanceResult {
  const [tx, tz] = 'x' in target ? [target.x, target.z] : [target[0], target[2]];
  const dx = tx - origin[0], dz = tz - origin[2], distance = Math.hypot(dx, dz);
  const count = steps(distance, stepM);
  const targetGround = height(tx, tz);
  const knownTarget = targetGround !== null && Number.isFinite(targetGround);
  const angle = targetBeamAngle(origin[1], knownTarget ? targetGround : NaN, distance, targetClearanceM);
  const rise = knownTarget ? targetGround + targetClearanceM - origin[1] : NaN;
  const length = Math.hypot(distance, rise);
  const direction: Vec3 = [dx / length, rise / length, dz / length];
  const bearingDeg = (Math.atan2(dx, -dz) / radians + 360) % 360;
  const missingDataRanges: DataRanges = [];
  const profile: AimForClearanceResult['profile'] = [];
  let previousMissing = false, min = Infinity;
  let obstruction: TerrainPoint | undefined;
  for (let i = 0; i <= count; i++) {
    const t = i / count, distanceM = t * distance;
    const x = i === count ? tx : origin[0] + t * dx, z = i === count ? tz : origin[2] + t * dz;
    const groundM = i === count ? targetGround : height(x, z);
    const missing = groundM === null || !Number.isFinite(groundM);
    trackMissing(missingDataRanges, missing, distanceM, previousMissing);
    previousMissing = missing;
    if (missing) continue;
    const beamM = i === count ? groundM + targetClearanceM : origin[1] + t * rise;
    profile.push({ distanceM, groundM, beamM });
    const roof = obstacle?.(x, z, groundM);
    const heightM = Math.max(groundM, roof ?? groundM);
    const gap = beamM - heightM;
    min = Math.min(min, gap);
    if (!obstruction && gap <= 0) obstruction = { x, z, distanceM, heightM };
  }
  return { direction, bearingDeg, elevationDeg: angle, achievedClearanceM: knownTarget ? targetClearanceM : NaN,
    minCorridorClearanceM: missingDataRanges.length ? NaN : min, ...(obstruction && { obstruction }), missingDataRanges, profile };
}

function footprintDistance(x: number, z: number, rings: BeamFootprint['rings']) {
  let inside = false, distance = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j], [bx, bz] = ring[i];
      const dx = bx - ax, dz = bz - az;
      if ((az > z) !== (bz > z) && x < ax + (z - az) * dx / dz) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      distance = Math.min(distance, Math.hypot(ax + t * dx - x, az + t * dz - z));
    }
  }
  return inside ? -distance : distance;
}

export function inspectBeam({ origin, direction, lengthM, envelope, height, objects = [], stepM = 10, includeSamples = false }:
InspectBeamOptions): InspectBeamResult {
  const count = steps(lengthM, stepM), norm = Math.hypot(...direction);
  const { radiusM = 0, spreadDeg = 0 } = envelope ?? {};
  if (!Number.isFinite(norm) || norm === 0 || !Number.isFinite(radiusM) || radiusM < 0 ||
    !Number.isFinite(spreadDeg) || spreadDeg < 0 || spreadDeg >= 90) throw new Error('Invalid beam direction or envelope');
  const [dx, dy, dz] = direction.map(n => n / norm);
  const horizontalLength = Math.hypot(dx, dz);
  const [headingX, headingZ] = horizontalLength > 0 ? [dx / horizontalLength, dz / horizontalLength] : [1, 0];
  const slope = Math.tan(spreadDeg * radians);
  const footprints = objects.map(object => {
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of object.rings) for (const [x, z] of ring) {
      bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], z);
      bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], z);
    }
    return { object, bounds };
  });
  const result: InspectBeamResult = { intersections: [], minClearanceM: NaN,
    minClearanceAt: { distanceM: NaN, point: [NaN, NaN, NaN] }, missingDataRanges: [],
    ...(includeSamples && { samples: [] }) };
  let minimum = Infinity, previousMissing = false, terrainHit = false;
  let objectHits = new Set<string>();
  for (let i = 0; i <= count; i++) {
    const distanceM = i / count * lengthM, radius = radiusM + distanceM * slope;
    const [x, y, z] = [origin[0] + dx * distanceM, origin[1] + dy * distanceM, origin[2] + dz * distanceM];
    const point: Vec3 = [x, y, z];
    let missing = false, terrainGap = Infinity;
    const probe = (px: number, py: number, pz: number) => {
      const ground = height(px, pz);
      if (ground === null || !Number.isFinite(ground)) missing = true;
      else terrainGap = Math.min(terrainGap, py - ground);
    };
    probe(x, y, z);
    if (radius > 0) for (let j = 0; j < 8; j++) {
      const angle = j * Math.PI / 4;
      const side = radius * Math.cos(angle), down = radius * Math.sin(angle);
      probe(x - headingZ * side + headingX * dy * down, y - horizontalLength * down,
        z + headingX * side + headingZ * dy * down);
    }
    trackMissing(result.missingDataRanges, missing, distanceM, previousMissing);
    previousMissing = missing;
    if (terrainGap <= 0 && !terrainHit) result.intersections.push({ objectId: 'terrain', kind: 'terrain', distanceM, point });
    if (terrainGap <= 0 || !missing) terrainHit = terrainGap <= 0;
    let clearanceM = terrainGap;
    const nextHits = new Set<string>();
    for (const { object, bounds: [left, near, right, far] } of footprints) {
      const boxDistance = Math.hypot(Math.max(left - x, x - right, 0), Math.max(near - z, z - far, 0));
      if (boxDistance > 0 && boxDistance - radius > Math.max(clearanceM, 0)) continue;
      const horizontal = footprintDistance(x, z, object.rings);
      const vertical = Math.max(object.minY - y, y - object.maxY);
      const signed = horizontal > 0 || vertical > 0 ? Math.hypot(Math.max(0, horizontal), Math.max(0, vertical))
        : Math.max(horizontal, vertical);
      const gap = signed - radius;
      clearanceM = Math.min(clearanceM, gap);
      if (gap <= 0 && !nextHits.has(object.objectId)) {
        nextHits.add(object.objectId);
        if (!objectHits.has(object.objectId)) result.intersections.push({ objectId: object.objectId, kind: 'object', distanceM, point });
      }
    }
    objectHits = nextHits;
    if (Number.isFinite(clearanceM) && clearanceM < minimum) {
      minimum = clearanceM;
      result.minClearanceAt = { distanceM, point };
    }
    result.samples?.push({ distanceM, point, clearanceM: Number.isFinite(clearanceM) ? clearanceM : NaN });
  }
  if (result.missingDataRanges.length === 0 && Number.isFinite(minimum)) result.minClearanceM = minimum;
  return result;
}
