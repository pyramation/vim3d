import { type Heightfield, interpolateXZ, orderedParameters } from './heightfield.js';
import { fail, finite, type ContextValue, type Vec3 } from './types.js';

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
const sameDepth = ([, y]: Vec3, [, before]: Vec3) =>
  Math.abs(y - before) <= 16 * Number.EPSILON * Math.max(1, Math.abs(y), Math.abs(before));

const record = (value: ContextValue | undefined): value is Readonly<Record<string, ContextValue>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function drapePoints(field: Heightfield, source: ContextValue, radius: number, offset: number, path: string) {
  if (!Number.isFinite(radius) || radius < 0) {
    fail('invalid-geometry', path + ': footprintRadius must be nonnegative and finite');
  }
  const samples = record(source) ? source.points ?? source.samples : source;
  if (!Array.isArray(samples)) fail('invalid-geometry', path + ': points must be an array or a points or samples wrapper');
  const vertices: Vec3[] = [];
  const points = Array.from(samples as readonly ContextValue[], (sample, i) => {
    const xyz = record(sample) ? sample.position : sample;
    const at = `${path}/points[${i}]`;
    if (!point(xyz)) fail('invalid-geometry', at + ': expected a finite XYZ position');
    const [x, , z] = xyz;
    const height = field.minimumHeight(x, z, radius);
    if (height === null) fail('missing-height', `${at}: no terrain triangle at [${x}, ${z}]`);
    const position: Vec3 = [x, finite(height + offset, at + '/y'), z];
    vertices.push(position);
    return record(sample) ? { ...sample, position } : position;
  });
  return { points, feature: { kind: 'points', points }, geometry: { primitive: 'points', vertices } };
}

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
    function sameSection(a: T, b: T): boolean {
      return a.every((vertex, i) => sameDepth(vertex, b[i]));
    }
    function step(next: T): void {
      const previous = result[result.length - 1];
      if (!sameSection(next, previous)) result.push(next);
    }
    function join(exact: T, outgoing: T): void {
      if (!sameSection(exact, outgoing)) step(exact);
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

function sameStation(a: RibbonSection, b: RibbonSection): boolean {
  return a[0][0] === b[0][0] && a[0][2] === b[0][2] && a[1][0] === b[1][0] && a[1][2] === b[1][2];
}

function crossingParameter(a: RibbonSection, b: RibbonSection): number | undefined {
  if (!sameStation(a, b)) return undefined;
  const left = b[0][1] - a[0][1], right = b[1][1] - a[1][1];
  if ((left < 0 && right > 0) || (left > 0 && right < 0)) return left / (left - right);
}

/** Triangulate a paired strip, with upward winding for nondegenerate faces. */
export function ribbonMesh(samples: readonly RibbonSection[]) {
  // An exact hit pair can mix the two limits of a crossing. Both hits already
  // belong to the seam; stitching through the mixed pair would cover it twice.
  const sections = samples.filter((section, i) => {
    const before = samples[i - 1], after = samples[i + 1];
    return !before || !after || !sameStation(before, section) || crossingParameter(before, after) === undefined ||
      !section.every((point, edge) => sameDepth(point, before[edge]) || sameDepth(point, after[edge]));
  });
  const positions = sections.flatMap(([a, b]) => [...a, ...b]);
  const indices: number[] = [];
  let reverseStep: boolean | undefined;
  function up(a: number, b: number, c: number): number {
    const x = positions[3 * a], z = positions[3 * a + 2];
    return (positions[3 * b + 2] - z) * (positions[3 * c] - x) -
      (positions[3 * b] - x) * (positions[3 * c + 2] - z);
  }
  function triangle(a: number, b: number, c: number, reverse?: boolean) {
    if (a === b || b === c || c === a) return;
    if (reverse === undefined) {
      const area = up(a, b, c);
      reverse = area < 0;
      if (area) reverseStep = reverse;
    }
    if (reverse) indices.push(a, c, b);
    else indices.push(a, b, c);
  }

  function stepWinding(start: number): boolean {
    if (reverseStep !== undefined) return reverseStep;
    // A leading step takes its winding from the first adjoining strip.
    for (let i = start + 1; i < sections.length - 1; i++) {
      if (sameStation(sections[i], sections[i + 1])) continue;
      const k = 2 * i;
      const area = up(k, k + 1, k + 2) || up(k + 1, k + 3, k + 2);
      if (area) return reverseStep = area < 0;
    }
    return reverseStep = false;
  }

  type Cut = { t: number; index: number };
  const cuts = new Map<number, Cut[]>();
  const crossings = new Map<number, Cut>();
  for (let i = 0; i < sections.length - 1; i++) {
    const t = crossingParameter(sections[i], sections[i + 1]);
    if (t === undefined) continue;
    const boundary = cuts.get(i) ?? [];
    let cut = boundary.find(cut => cut.t === t);
    if (!cut) {
      const [left, right] = sections[i];
      const [x, z] = interpolateXZ(left, right, t);
      cut = { t, index: positions.length / 3 };
      positions.push(x, left[1] * (1 - t) + right[1] * t, z);
      boundary.push(cut);
      cuts.set(i, boundary);
    }
    cuts.set(i + 1, [cut]);
    crossings.set(i, cut);
  }
  const boundary = (i: number) => [
    { t: 0, index: 2 * i }, ...(cuts.get(i) ?? []).sort((a, b) => a.t - b.t), { t: 1, index: 2 * i + 1 },
  ];
  function strip(a: Cut[], b: Cut[], reverse: boolean | undefined, crossingLobe = false): void {
    let i = 0, j = 0;
    while (i + 1 < a.length || j + 1 < b.length) {
      if (i + 1 < a.length && (j + 1 === b.length || !crossingLobe || a[i + 1].t <= b[j + 1].t)) {
        triangle(a[i].index, a[i + 1].index, b[j].index, reverse);
        i++;
      } else {
        triangle(a[i].index, b[j + 1].index, b[j].index, reverse);
        j++;
      }
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const crossing = crossings.get(i);
    const reverse = sameStation(sections[i], sections[i + 1]) ? stepWinding(i) : undefined;
    if (crossing) {
      const a = boundary(i), b = boundary(i + 1);
      const j = a.indexOf(crossing), k = b.indexOf(crossing);
      strip(a.slice(0, j + 1), b.slice(0, k + 1), reverse, true);
      strip(a.slice(j), b.slice(k), reverse, true);
    } else if (cuts.has(i) || cuts.has(i + 1)) {
      strip(boundary(i), boundary(i + 1), reverse);
    } else {
      const k = 2 * i;
      triangle(k, k + 1, k + 2, reverse);
      triangle(k + 1, k + 3, k + 2, reverse);
    }
  }
  const args: number[] = [];
  return { primitive: 'mesh' as const, args, positions, indices };
}
