import { drapeFeature, ribbonMesh } from './drape.js';
import { interpolateXZ, orderedParameters } from './heightfield.js';
import { cross, dot, length, normalize, sub } from './math.js';
import { mapDrawing, projectionFrame } from './projection-map.js';
import { forEachSurfaceTriangle } from './projection-surface.js';
import { fail, type ContextValues, type Vec3 } from './types.js';

type Frame = ReturnType<typeof projectionFrame>;
type Triangle = { a: Vec3; b: Vec3; c: Vec3; det: number };
type DepthSpan = { lo: number; hi: number; start: number; end: number };
const epsilon = 16 * Number.EPSILON;

const along = (span: DepthSpan, t: number) => (1 - t) * span.start + t * span.end;

function nearestSpans(spans: readonly DepthSpan[]): readonly DepthSpan[] {
  if (spans.length < 2) return spans;
  const mid = Math.floor(spans.length / 2);
  const left = nearestSpans(spans.slice(0, mid)), right = nearestSpans(spans.slice(mid));
  const cuts = orderedParameters([...left, ...right].flatMap(({ lo, hi }) => [lo, hi]));
  const result: DepthSpan[] = [];
  let l = 0, r = 0;
  const append = (span: DepthSpan, lo: number, hi: number) => {
    const last = result.at(-1);
    if (last && last.hi === lo && last.start === span.start && last.end === span.end) last.hi = hi;
    else result.push({ ...span, lo, hi });
  };
  for (let i = 1; i < cuts.length; i++) {
    const [lo, hi] = [cuts[i - 1], cuts[i]];
    while (l < left.length && left[l].hi <= lo) l++;
    while (r < right.length && right[r].hi <= lo) r++;
    const a = left[l]?.lo <= lo ? left[l] : undefined;
    const b = right[r]?.lo <= lo ? right[r] : undefined;
    if (!a || !b) {
      if (a || b) append((a ?? b)!, lo, hi);
      continue;
    }
    const d0 = along(a, lo) - along(b, lo), d1 = along(a, hi) - along(b, hi);
    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
      const cut = lo + (hi - lo) * (d0 / (d0 - d1));
      if (lo < cut && cut < hi) {
        append(d0 < 0 ? a : b, lo, cut);
        append(d0 < 0 ? b : a, cut, hi);
        continue;
      }
    }
    append((d0 || d1) <= 0 ? a : b, lo, hi);
  }
  return result;
}

function weights({ a, b, c, det }: Triangle, x: number, z: number): Vec3 {
  const u = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / det;
  const v = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / det;
  return [1 - u - v, u, v];
}

function depth(triangle: Triangle, [a, b, c]: Vec3): number {
  return a * triangle.a[1] + b * triangle.b[1] + c * triangle.c[1];
}

function projectionIndex(target: unknown, frame: Frame, path: string) {
  const triangles: Triangle[] = [];
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  forEachSurfaceTriangle(target, path, (p, q, r) => {
    const normal = cross(normalize(sub(q, p)), normalize(sub(r, p)));
    if (Math.abs(dot(normal, frame.direction)) <= epsilon * length(normal)) return;
    const a = frame.toLocal(p), b = frame.toLocal(q), c = frame.toLocal(r);
    const det = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    if (![...a, ...b, ...c, det].every(Number.isFinite)) {
      fail('invalid-geometry', path + ': target triangles must have finite projection coordinates');
    }
    if (det === 0) return;
    minX = Math.min(minX, a[0], b[0], c[0]); maxX = Math.max(maxX, a[0], b[0], c[0]);
    minZ = Math.min(minZ, a[2], b[2], c[2]); maxZ = Math.max(maxZ, a[2], b[2], c[2]);
    triangles.push({ a, b, c, det });
  });
  const width = maxX - minX, height = maxZ - minZ;
  if (triangles.length && (!Number.isFinite(width) || !Number.isFinite(height))) {
    fail('invalid-geometry', path + ': target projection bounds must be finite');
  }
  const resolution = Math.min(128, Math.max(1, Math.ceil(Math.sqrt(triangles.length))));
  const size = width / resolution > 0 && height / resolution > 0 ? resolution : 1;
  const dx = width / size, dz = height / size;
  const marginX = epsilon * Math.max(Math.abs(minX), Math.abs(maxX), width);
  const marginZ = epsilon * Math.max(Math.abs(minZ), Math.abs(maxZ), height);
  const cell = (value: number) => Math.max(0, Math.min(size - 1, Math.floor(value)));
  const ix = (x: number) => cell((x - minX) / dx);
  const iz = (z: number) => cell((z - minZ) / dz);
  const bins = Array.from({ length: size * size }, (): Triangle[] => []);
  const large: Triangle[] = [];
  for (const triangle of triangles) {
    const { a, b, c } = triangle;
    const left = ix(Math.min(a[0], b[0], c[0]) - marginX), right = ix(Math.max(a[0], b[0], c[0]) + marginX);
    const top = iz(Math.min(a[2], b[2], c[2]) - marginZ), bottom = iz(Math.max(a[2], b[2], c[2]) + marginZ);
    if ((right - left + 1) * (bottom - top + 1) > 64) {
      large.push(triangle);
    } else {
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) bins[row * size + col].push(triangle);
      }
    }
  }
  function candidates(x: number, z: number): readonly Triangle[] {
    if (!triangles.length || x < minX - marginX || x > maxX + marginX || z < minZ - marginZ || z > maxZ + marginZ) return [];
    const bin = bins[iz(z) * size + ix(x)];
    return large.length ? [...bin, ...large] : bin;
  }

  function firstHit(x: number, z: number): { triangle: Triangle; distance: number } | undefined {
    let nearest: Triangle | undefined;
    let first = Infinity;
    for (const triangle of candidates(x, z)) {
      const barycentric = weights(triangle, x, z);
      if (barycentric.some(weight => weight < -epsilon)) continue;
      const hit = depth(triangle, barycentric);
      if (hit < first && (!frame.explicit || hit >= -epsilon)) {
        first = hit;
        nearest = triangle;
      }
    }
    if (nearest) return { triangle: nearest, distance: frame.explicit ? Math.max(0, first) : first };
  }

  return {
    spacing: [Number.MAX_VALUE, Number.MAX_VALUE] as const,
    sampleHeight(x: number, z: number): number | null {
      return firstHit(x, z)?.distance ?? null;
    },
    sampleBeside(x: number, z: number, besideX: number, besideZ: number): number | null {
      const hit = firstHit(besideX, besideZ);
      if (!hit) return null;
      const distance = depth(hit.triangle, weights(hit.triangle, x, z));
      return frame.explicit ? Math.max(0, distance) : distance;
    },
    segmentBreaks(a: Vec3, b: Vec3): number[] {
      if (a[0] === b[0] && a[2] === b[2]) return [0, 1];
      const walk = [0, 1];
      const crossings = (p: number, q: number, min: number, step: number) => {
        if (p === q) return;
        for (let i = 0; i <= size; i++) {
          const t = (min + i * step - p) / (q - p);
          if (0 < t && t < 1) walk.push(t);
        }
      };
      crossings(a[0], b[0], minX, dx);
      crossings(a[2], b[2], minZ, dz);
      const steps = orderedParameters(walk);
      const visited = new Set<Triangle>();
      for (let i = 1; i < steps.length; i++) {
        for (const t of [steps[i - 1], (steps[i - 1] + steps[i]) / 2, steps[i]]) {
          for (const triangle of candidates(...interpolateXZ(a, b, t))) visited.add(triangle);
        }
      }
      const breaks = [0, 1];
      const spans: DepthSpan[] = [];
      for (const triangle of visited) {
        const startWeights = weights(triangle, a[0], a[2]), endWeights = weights(triangle, b[0], b[2]);
        const startDepth = depth(triangle, startWeights), endDepth = depth(triangle, endWeights);
        const start = frame.explicit ? [...startWeights, startDepth] : startWeights;
        const end = frame.explicit ? [...endWeights, endDepth] : endWeights;
        let lo = 0, hi = 1;
        for (let i = 0; i < start.length; i++) {
          const p = start[i], q = end[i];
          // A segment on the boundary must not be clipped by a rounding-only sign change.
          if (Math.abs(p) <= epsilon && Math.abs(q) <= epsilon) continue;
          if (p < 0 && q < 0) { lo = 1; hi = 0; break; }
          if (p < 0) lo = Math.max(lo, p / (p - q));
          else if (q < 0) hi = Math.min(hi, p / (p - q));
        }
        if (lo <= hi) breaks.push(lo, hi);
        if (lo < hi) spans.push({ lo, hi, start: startDepth, end: endDepth });
      }
      for (const { lo, hi } of nearestSpans(spans)) breaks.push(lo, hi);
      return orderedParameters(breaks);
    },
  };
}

const defaultPlane = {};
const indices = new WeakMap<object, WeakMap<object, ReturnType<typeof projectionIndex>>>();

export function projectMesh(target: object, rawPlane: unknown, drawing: unknown, spacing: number | undefined, offset: number,
  path: string): ContextValues {
  const frame = projectionFrame(rawPlane, path);
  const key = rawPlane && typeof rawPlane === 'object' ? rawPlane : defaultPlane;
  let planes = indices.get(target);
  if (!planes) indices.set(target, planes = new WeakMap());
  let index = planes.get(key);
  if (!index) planes.set(key, index = projectionIndex(target, frame, path));
  const placed = mapDrawing(drawing, frame.place, path);
  const local = drapeFeature(index, placed, { spacing, offset: -offset }, path);
  if (!local) fail('missing-height', path + ': no target surface');
  const world = frame.toWorld;
  switch (local.kind) {
  case 'point': {
    const position = world(local.position);
    return { feature: { ...local, position }, geometry: { primitive: 'points', vertices: [position] } };
  }
  case 'curve': {
    const vertices = local.vertices.map(world);
    return { feature: { ...local, vertices }, geometry: { primitive: 'curve', vertices } };
  }
  case 'ribbon': {
    const sections = local.sections.map(([a, b]) => [world(a), world(b)]);
    const mesh = ribbonMesh(local.sections);
    const positions: number[] = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      positions.push(...world([mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]));
    }
    return { feature: { ...local, sections }, geometry: { ...mesh, positions } };
  }
  }
}
