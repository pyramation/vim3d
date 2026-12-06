import { fail, type GeometrySnapshot, type SourceLocation } from './types.js';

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
