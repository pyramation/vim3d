import { fail, type GeometrySnapshot, type SourceLocation, type Vec3 } from './types.js';

export function architecturalPositions(primitive: 'gable' | 'hip' | 'baywindow', args: readonly number[]): number[] {
  const [width, depth, height, detail] = args;
  const positions: number[] = [];
  const face = (...points: Vec3[]) => {
    for (let i = 1; i + 1 < points.length; i++) positions.push(...points[0], ...points[i], ...points[i + 1]);
  };
  if (primitive === 'baywindow') {
    const x = width / 2;
    const front = x - depth / Math.tan(detail * Math.PI / 180);
    const base: Vec3[] = [[-x, 0, 0], [x, 0, 0], [front, 0, depth], [-front, 0, depth]];
    const top = base.map(([x, , z]): Vec3 => [x, height, z]);
    face(...base);
    face(...[...top].reverse());
    for (let i = 0; i < base.length; i++) {
      const next = (i + 1) % base.length;
      face(base[next], base[i], top[i], top[next]);
    }
  } else {
    const turn = primitive === 'hip' && width > depth;
    const x = (turn ? depth : width) / 2 + detail;
    const z = (turn ? width : depth) / 2 + detail;
    const ridge = primitive === 'gable' ? z : Math.abs(depth - width) / 2;
    const [a, b, c, d]: Vec3[] = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]];
    const back: Vec3 = [0, height, -ridge], front: Vec3 = [0, height, ridge];
    face(a, b, c, d);
    face(b, a, back);
    face(d, c, front);
    if (ridge === 0) {
      face(c, b, back);
      face(a, d, front);
    } else {
      face(c, b, back, front);
      face(a, d, front, back);
    }
    if (turn) {
      for (let i = 0; i < positions.length; i += 3) {
        [positions[i], positions[i + 2]] = [positions[i + 2], -positions[i]];
      }
    }
  }
  return positions;
}

const roof = { width: 4, depth: 6, height: 2, overhang: 0 };
export const architecturalDefaults = {
  gable: roof,
  hip: roof,
  baywindow: { width: 2, depth: 0.5, height: 1.5, angle: 45 },
};

export function isArchitecturalPrimitive(primitive: string): primitive is keyof typeof architecturalDefaults {
  return Object.hasOwn(architecturalDefaults, primitive);
}

export function architecturalGeometry(primitive: keyof typeof architecturalDefaults, args: readonly number[],
  label: string, source?: SourceLocation): GeometrySnapshot {
  const [width, depth, height, detail] = args;
  const invalid = (message: string) => fail('invalid-geometry', label + ': ' + message, source);
  if (!args.every(Number.isFinite) || width <= 0 || depth <= 0 || height <= 0) {
    invalid('width, depth and height must be finite and positive');
  }
  if (primitive === 'baywindow') {
    if (detail <= 0 || detail >= 90) invalid('angle must be between 0 and 90 degrees (exclusive)');
    if (width <= 2 * (depth / Math.tan(detail * Math.PI / 180))) invalid('front face must have positive width');
  } else if (detail < 0 || !Number.isFinite(width + 2 * detail) || !Number.isFinite(depth + 2 * detail)) {
    invalid('overhang must be nonnegative and eave dimensions must be finite');
  }
  return { primitive, args };
}
