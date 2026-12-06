import type { Vec3 } from '@vim3d/core';

export function wideBeamRetreat(distance: number, points: readonly { position: Vec3; radius: number }[]): number {
  return points.reduce((retreat, { position, radius }) =>
    Math.max(retreat, position[2] + radius + Math.max(1, distance * 0.15)), 0);
}

export function wideBeamFov(aspect: number, points: readonly { position: Vec3; radius: number }[]): number {
  let slope = 0;
  for (const { position: [x, y, z], radius } of points) {
    if (z >= 0) continue;
    slope = Math.max(slope, (Math.abs(x) + radius) / aspect / Math.max(0.01, -z - radius),
      (Math.abs(y) + radius) / Math.max(0.01, -z - radius));
  }
  return Math.min(175, Math.max(62, 2 * Math.atan(slope / 0.85) * 180 / Math.PI));
}

export function wideBeamView(origin: Vec3, target: Vec3): { position: Vec3; focus: Vec3 } {
  const dx = target[0] - origin[0], dz = target[2] - origin[2];
  const distance = Math.hypot(dx, dz);
  const focus: Vec3 = [origin[0] + dx * 0.44, Math.max(origin[1], target[1]) + distance * 0.025, origin[2] + dz * 0.44];
  return {
    focus,
    position: [focus[0] - dx * 0.20 + dz * 0.73, focus[1] + distance * 0.23, focus[2] - dz * 0.20 - dx * 0.73],
  };
}
