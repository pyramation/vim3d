import type { Vec3 } from '@vim3d/core';

export function wideBeamView(origin: Vec3, target: Vec3): { position: Vec3; focus: Vec3 } {
  const dx = target[0] - origin[0], dz = target[2] - origin[2];
  const distance = Math.hypot(dx, dz);
  const focus: Vec3 = [origin[0] + dx * 0.44, Math.max(origin[1], target[1]) + distance * 0.025, origin[2] + dz * 0.44];
  return {
    focus,
    position: [focus[0] - dx * 0.20 + dz * 0.73, focus[1] + distance * 0.23, focus[2] - dz * 0.20 - dx * 0.73],
  };
}
