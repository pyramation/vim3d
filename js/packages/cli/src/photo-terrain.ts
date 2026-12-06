import { geodeticToScene, type GeoOrigin, type Vec3 } from '@vim3d/core';
import { readTerrarium } from '@vim3d/tiles';

const rad = Math.PI / 180;

export type GroundPoint = readonly [lat: number, lon: number];
export interface BeamPlan {
  origin: Vec3;
  target: Vec3;
  bearing: number;
  targetGap: number;
  angle: number;
  profile: { distance: number; terrain: number; obstacle: number }[];
}

export async function loadPhotoTerrain(template: string, origin: GeoOrigin, route: readonly GroundPoint[],
  signal: AbortSignal, fetchTile: typeof fetch = fetch) {
  if (!template.startsWith('https://') || !['{x}', '{y}', '{z}'].every(token => template.includes(token))) {
    throw new Error('Terrain URL must be an HTTPS Terrarium template with {z}, {x}, and {y}');
  }
  const points = [[0, 0, 0] as const, ...route.map(([lat, lon]) => geodeticToScene(origin, lat, lon))];
  if (points.some(([x, , z]) => Math.hypot(x, z) > 12_000)) throw new Error('Terrain route must be within 12 km of the photo');
  const spacing = 40;
  const padding = route.length ? 3200 : 2250;
  const bound = (axis: 0 | 2, direction: -1 | 1) =>
    (Math.ceil((Math.max(...points.map(p => direction * p[axis])) + padding) / spacing) * spacing) * direction;
  const minX = bound(0, -1), minZ = bound(2, -1), maxX = bound(0, 1), maxZ = bound(2, 1);
  return readTerrarium({ url: template, origin, zoom: 12, sceneBounds: [minX, minZ, maxX, maxZ], spacing },
    { signal, fetch: fetchTile });
}

export function photoBeamRays(plan: BeamPlan) {
  const colors = [[1, 0.05, 0.08], [1, 0.35, 0.04], [1, 0.9, 0.03], [0.1, 1, 0.2], [0.02, 0.65, 1], [0.35, 0.13, 1]];
  const distance = plan.profile[plan.profile.length - 1].distance;
  const spread = Math.min(0.35, (90 - Math.abs(plan.angle)) / 3);
  return colors.map((color, i) => {
    const yaw = (plan.bearing + (i - 2.5) * 0.085) * rad;
    const pitch = (plan.angle + (i - 2.5) * spread) * rad;
    const direction: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    return { color, direction, lengthM: distance / Math.cos(pitch), envelope: { radiusM: 0.0375, spreadDeg: 0.008 } };
  });
}

export function beamCommands(plan: BeamPlan): string[] {
  return photoBeamRays(plan).flatMap(({ color, direction, lengthM, envelope }, i) =>
    ['add beam', 'name simulatedBeam' + i, `position ${plan.origin.join(' ')}`, `beam aim ${direction.join(' ')}`,
      `beam length ${lengthM}`, `beam width ${envelope.radiusM * 2}`, `beam spread ${envelope.spreadDeg}`,
      'beam intensity 0.19', 'beam haze 0.18', `diffuse ${color.join(' ')} 1`]);
}
