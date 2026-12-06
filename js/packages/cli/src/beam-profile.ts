import type { Vec3 } from '@vim3d/core';

const radians = Math.PI / 180;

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
  const steps = Math.ceil(distance / 10);
  if (!Number.isFinite(bearing) || !Number.isFinite(steps) || steps < 1 || steps > 100_000) {
    throw new Error('Invalid beam sampling range or bearing');
  }
  const heading = bearing * radians, dx = Math.sin(heading), dz = -Math.cos(heading);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const d = i / steps * distance, x = origin[0] + d * dx, z = origin[2] + d * dz;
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
