import { readPointAttribute, readPoints } from './attributes.js';
import { isRecord, matches } from './contexts.js';
import { point } from './math.js';
import { type ContextValue, fail, type LightSnapshot, type Matrix4, type Vec3 } from './types.js';

function isColor(value: unknown): value is Vec3 {
  return matches(value, 'vector3') && (value as Vec3).every(component => component >= 0 && component <= 1);
}

export function instancePointLights(points: unknown, light: LightSnapshot, world: Matrix4, path: string): LightSnapshot[] {
  const invalid = (error: string) => fail('invalid-light-points', path + ': ' + error);
  if (light.kind !== 'point') return invalid('only point lights can be instanced');
  return readPoints(points, invalid).map((sample, index) => {
    const pointColor = readPointAttribute(sample, 'color'), pointIntensity = readPointAttribute(sample, 'intensity');
    const color = pointColor === undefined ? light.color : pointColor;
    const intensity = pointIntensity === undefined ? light.intensity : pointIntensity;
    const position = point(world, sample.position);
    if (!isColor(color)) return invalid('point ' + index + ': color must be linear RGB in [0, 1]');
    if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < 0) {
      return invalid('point ' + index + ': intensity must be finite and nonnegative');
    }
    if (!position.every(Number.isFinite)) return invalid('point ' + index + ': transformed position must be finite');
    return { ...light, position, color, intensity };
  });
}

export function tintMesh(mesh: unknown, points: unknown, radius: number, baseColor: unknown, path: string): ContextValue {
  const invalid = (error: string) => fail('invalid-point-tint', path + ': ' + error);
  if (!isRecord(mesh) || mesh.primitive !== 'mesh' || !Array.isArray(mesh.positions)
      || mesh.positions.length < 9 || mesh.positions.length % 3 || !mesh.positions.every(Number.isFinite)) {
    return invalid('geometry must be a mesh with finite XYZ positions');
  }
  if (!Number.isFinite(radius) || radius <= 0) return invalid('radius must be positive and finite');
  if (!isColor(baseColor)) return invalid('baseColor must be linear RGB in [0, 1]');
  const samples = readPoints(points, invalid).map((sample, index) => {
    const color = readPointAttribute(sample, 'color');
    if (!isColor(color)) return invalid('point ' + index + ': color must be linear RGB in [0, 1]');
    return { position: sample.position, color };
  });
  const colors: number[] = [];
  const positions = mesh.positions as number[];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    let r = 0, g = 0, b = 0, total = 0;
    for (const { position: [px, py, pz], color } of samples) {
      const weight = Math.max(0, 1 - Math.hypot(px - x, py - y, pz - z) / radius);
      r += weight * color[0];
      g += weight * color[1];
      b += weight * color[2];
      total += weight;
    }
    const base = Math.max(0, 1 - total), denominator = Math.max(1, total);
    colors.push(r / denominator + base * baseColor[0], g / denominator + base * baseColor[1],
      b / denominator + base * baseColor[2]);
  }
  return { ...mesh, colors } as ContextValue;
}
