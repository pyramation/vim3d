import { type Heightfield, interpolateXZ, orderedParameters } from './heightfield.js';
import { fail, finite, type Vec3 } from './types.js';

export type RibbonSection = readonly [Vec3, Vec3];
export type DrapeFeature = { readonly kind: 'point'; readonly position: Vec3 }
  | { readonly kind: 'curve'; readonly vertices: readonly Vec3[] }
  | { readonly kind: 'ribbon'; readonly sections: readonly RibbonSection[] };

export interface DrapeOptions {
  readonly spacing?: number;
  readonly offset?: number;
  readonly onMissing?: 'error' | 'omit';
}

type DrapeSurface = Pick<Heightfield, 'spacing' | 'sampleHeight' | 'segmentBreaks'> & {
  sampleBeside?(x: number, z: number, besideX: number, besideZ: number): number | null;
};

type Draped<F extends DrapeFeature> = F extends DrapeFeature
  ? Omit<F, 'position' | 'vertices' | 'sections'> & Extract<DrapeFeature, { kind: F['kind'] }> : never;

const point = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && Array.from(value).every(Number.isFinite);

/** Returns a feature with its metadata intact and terrain-relative Y. */
export function drapeFeature<F extends DrapeFeature>(
  field: DrapeSurface, feature: F, options?: DrapeOptions, path?: string,
): Draped<F> | null;
export function drapeFeature(
  field: DrapeSurface, feature: DrapeFeature, options: DrapeOptions = {}, path = 'drape',
): DrapeFeature | null {
  const { spacing = Math.min(...field.spacing), offset = 0, onMissing = 'error' } = options;
  const invalid = (message: string): never => fail('invalid-geometry', path + ': ' + message);
  if (!Number.isFinite(spacing) || spacing <= 0) invalid('spacing must be positive and finite');
  if (!Number.isFinite(offset)) invalid('offset must be finite');
  if (onMissing !== 'omit' && onMissing !== 'error') invalid('onMissing must be error or omit');
  if (!feature || typeof feature !== 'object') invalid('feature must be an object');

  function sample(x: number, z: number, beside?: ReturnType<typeof interpolateXZ>): Vec3 | null {
    const height = beside && field.sampleBeside ? field.sampleBeside(x, z, ...beside) : field.sampleHeight(x, z);
    if (height !== null) return [x, finite(height + offset, path + '/y'), z];
    if (onMissing === 'omit') return null;
    fail('missing-height', `${path}: no terrain triangle at [${x}, ${z}]`);
  }

  function drapePath<T extends readonly Vec3[]>(sections: readonly T[]): T[] | null {
    const result: T[] = [];
    function section(a: T, b: T, t: number, beside?: number): T | null {
      const points = a.map((vertex, i) =>
        sample(...interpolateXZ(vertex, b[i], t), beside === undefined ? undefined : interpolateXZ(vertex, b[i], beside)));
      return points.every(value => value !== null) ? points as unknown as T : null;
    }
    const changesDepth = ([, y]: Vec3, [, before]: Vec3) =>
      Math.abs(y - before) > 16 * Number.EPSILON * Math.max(1, Math.abs(y), Math.abs(before));
    function step(next: T): void {
      const previous = result[result.length - 1];
      if (next.some((vertex, i) => changesDepth(vertex, previous[i]))) result.push(next);
    }
    function join(exact: T, outgoing: T): void {
      const incoming = result[result.length - 1];
      if (exact.some((vertex, i) => changesDepth(vertex, incoming[i]) && changesDepth(vertex, outgoing[i]))) {
        result.push(exact);
      }
      step(outgoing);
    }
    const first = section(sections[0], sections[0], 0);
    if (!first) return null;
    result.push(first);
    for (let i = 1; i < sections.length; i++) {
      const [a, b] = [sections[i - 1], sections[i]];
      const endpoint = !field.sampleBeside || i === sections.length - 1 ? section(b, b, 0) : undefined;
      if (endpoint === null) return null;
      const lengths = a.map(([x, , z], j) => Math.hypot(b[j][0] - x, b[j][2] - z));
      const maxLength = Math.max(...lengths);
      const breaks = orderedParameters(a.flatMap((vertex, j) => field.segmentBreaks(vertex, b[j])));
      for (let j = 1; j < breaks.length; j++) {
        const [start, end] = [breaks[j - 1], breaks[j]];
        const middle = (start + end) / 2;
        // A missing triangle can have valid endpoints along its perimeter.
        if (!section(a, b, middle)) return null;
        if (field.sampleBeside) {
          const outgoing = section(a, b, start, middle);
          const exact = section(a, b, start);
          if (!outgoing || !exact) return null;
          join(exact, outgoing);
        }
        const count = Math.max(1, Math.ceil(maxLength * (end - start) / spacing));
        if (!Number.isSafeInteger(count) || result.length + count >= 0xffffffff) invalid('too many drape samples');
        for (let k = 1; k <= count; k++) {
          const next = k === count
            ? section(a, b, end, field.sampleBeside ? middle : undefined)
            : section(a, b, start + (end - start) * k / count);
          if (!next) return null;
          result.push(next);
        }
      }
      if (field.sampleBeside && endpoint) step(endpoint);
    }
    return result;
  }

  switch (feature.kind) {
  case 'point': {
    if (!point(feature.position)) invalid('point must have a finite XYZ position');
    const position = sample(feature.position[0], feature.position[2]);
    return position && { ...feature, position };
  }
  case 'curve': {
    if (!Array.isArray(feature.vertices) || feature.vertices.length < 2 ||
          !Array.from(feature.vertices).every(point)) invalid('curve needs at least two finite XYZ vertices');
    const sections = drapePath(feature.vertices.map(vertex => [vertex]));
    return sections && { ...feature, vertices: sections.map(([vertex]) => vertex) };
  }
  case 'ribbon': {
    if (!Array.isArray(feature.sections) || feature.sections.length < 2 ||
          !Array.from(feature.sections).every(pair => Array.isArray(pair) && pair.length === 2 &&
          Array.from(pair).every(point))) invalid('ribbon needs at least two pairs of finite XYZ vertices');
    const sections = drapePath(feature.sections);
    return sections && { ...feature, sections };
  }
  default: return invalid('feature kind must be point, curve or ribbon');
  }
}

/** Triangulate a paired strip, with upward winding for nondegenerate faces. */
export function ribbonMesh(sections: readonly RibbonSection[]) {
  const positions = sections.flatMap(([a, b]) => [...a, ...b]);
  const indices: number[] = [];
  function triangle(a: number, b: number, c: number) {
    const x = positions[3 * a], z = positions[3 * a + 2];
    const up = (positions[3 * b + 2] - z) * (positions[3 * c] - x) -
      (positions[3 * b] - x) * (positions[3 * c + 2] - z);
    if (up < 0) indices.push(a, c, b);
    else indices.push(a, b, c);
  }
  const sameXZ = (a: Vec3, b: Vec3) => a[0] === b[0] && a[2] === b[2];
  for (let i = 0; i < sections.length - 1; i++) {
    const k = 2 * i;
    const [left, right] = sections[i], [nextLeft, nextRight] = sections[i + 1];
    if (sameXZ(left, nextLeft) && sameXZ(right, nextRight)) {
      const leftJump = nextLeft[1] - left[1], rightJump = nextRight[1] - right[1];
      if ((leftJump < 0 && rightJump > 0) || (leftJump > 0 && rightJump < 0)) {
        const t = leftJump / (leftJump - rightJump);
        const [x, z] = interpolateXZ(left, right, t);
        const crossing = positions.length / 3;
        positions.push(x, left[1] * (1 - t) + right[1] * t, z);
        triangle(k, crossing, k + 2);
        triangle(crossing, k + 1, k + 3);
        continue;
      }
    }
    triangle(k, k + 1, k + 2);
    triangle(k + 1, k + 3, k + 2);
  }
  const args: number[] = [];
  return { primitive: 'mesh' as const, args, positions, indices };
}
