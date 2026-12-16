import { seededRandom } from '@vim3d/core';

// Held here because looking `Math` up as a global in every inner loop is slow where globals are wrapped, as they are
// under a test runner.
const math = Math;

/**
 * A tree grown into a crown by competing for space (after Runions, Lane and Prusinkiewicz, 2007).
 *
 * Points are scattered through the shape the crown is to fill. Each pulls on the nearest twig within `reach`; a twig
 * grows one `step` toward the average of the points pulling on it; a point is used up when a twig comes within
 * `clear` of it. Branches end up evenly spread through the shape, never crossing, and denser where there is room.
 */
export type CrownShape = 'round' | 'dome' | 'cone' | 'column' | 'vase' | 'weeping';
export const crownShapes: readonly CrownShape[] = ['round', 'dome', 'cone', 'column', 'vase', 'weeping'];

export interface CrownOptions {
  readonly shape: CrownShape;
  readonly height: number;
  readonly spread: number;
  /** How far up the bare trunk runs, as a share of the height. */
  readonly trunk: number;
  /** How many points are scattered: more make a denser, twiggier crown. */
  readonly points: number;
  readonly reach: number;
  readonly step: number;
  readonly clear: number;
  /** Below zero the shoots lean down as they grow, above zero up. */
  readonly lift: number;
  readonly seed: number;
}

type Vec3 = [number, number, number];
export type CrownLine = { primitive: 'curve'; vertices: Vec3[] };
export type CrownMark = { position: Vec3; tangent: Vec3; up: Vec3; symbol: string; value: number; radius: number };

/** The crown's radius at height `t` (0 at its base, 1 at its top), as a share of half the spread. */
function outline(shape: CrownShape, t: number): number {
  switch (shape) {
  case 'round': return math.sqrt(math.max(0, 1 - (2 * t - 1) ** 2));
  case 'dome': return math.sqrt(math.max(0, 1 - t * t));
  case 'cone': return 1 - t;
  case 'column': return math.min(1, 6 * t, 4 * (1 - t)) * 0.9 + 0.1 * math.sin(math.PI * t);
  case 'vase': return math.min(1, 0.25 + 0.75 * t) * math.sqrt(math.max(0, 1 - math.max(0, (t - 0.7) / 0.3) ** 2));
  default: return math.sqrt(math.max(0, 1 - (1.6 * t - 0.6) ** 2)) * (t < 0.375 ? 0.85 + 0.4 * t : 1);
  }
}

const maxNodes = 6000;

export function growCrown(options: CrownOptions, leaf: string): { lines: CrownLine[]; marks: CrownMark[] } {
  const { shape, height, spread, reach, step, clear, lift } = options;
  const random = seededRandom(options.seed);
  const base = height * options.trunk, tall = height - base, half = spread / 2;

  // The points to grow toward, scattered evenly through the shape.
  const targets: Vec3[] = [];
  for (let tries = 0; targets.length < options.points && tries < options.points * 40; tries++) {
    const t = random(), x = random() * 2 - 1, z = random() * 2 - 1;
    if (math.hypot(x, z) <= outline(shape, t)) targets.push([x * half, base + t * tall, z * half]);
  }

  // The twigs so far: where each is, and which it grew from. The trunk comes first, straight up to the crown.
  const at: Vec3[] = [[0, 0, 0]], from: number[] = [-1];
  // A grid of the twigs, so the nearest to a point is found without looking at them all.
  const cell = reach, grid = new Map<string, number[]>();
  const slot = (p: Vec3) => `${math.floor(p[0] / cell)},${math.floor(p[1] / cell)},${math.floor(p[2] / cell)}`;
  const add = (p: Vec3, parent: number) => {
    at.push(p);
    from.push(parent);
    const key = slot(p), held = grid.get(key);
    if (held) held.push(at.length - 1);
    else grid.set(key, [at.length - 1]);
  };
  grid.set(slot(at[0]), [0]);
  // The trunk stops a reach short of the lowest points, so the first boughs leave it at different heights.
  let lowest = height;
  for (const p of targets) lowest = math.min(lowest, p[1]);
  for (let y = step; y < math.max(step * 2, math.min(base, lowest) - reach * 0.4); y += step) add([0, y, 0], at.length - 1);

  let left = targets.length;
  const used = targets.map(() => false);
  for (let round = 0; round < 400 && left && at.length < maxNodes; round++) {
    const pull = new Map<number, Vec3>();
    let pulled = false;
    targets.forEach((p, index) => {
      if (used[index]) return;
      let nearest = -1, distance = Infinity;
      const cx = math.floor(p[0] / cell), cy = math.floor(p[1] / cell), cz = math.floor(p[2] / cell);
      const near: number[] = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const held = grid.get(`${cx + i},${cy + j},${cz + k}`);
        if (held) for (const node of held) near.push(node);
      }
      for (const node of near) {
        const d = math.hypot(p[0] - at[node][0], p[1] - at[node][1], p[2] - at[node][2]);
        if (d < distance && d <= reach) { distance = d; nearest = node; }
      }
      if (nearest < 0) return;
      if (distance < clear) {
        used[index] = true;
        left--;
        return;
      }
      const sum = pull.get(nearest) ?? [0, 0, 0];
      sum[0] += (p[0] - at[nearest][0]) / distance;
      sum[1] += (p[1] - at[nearest][1]) / distance;
      sum[2] += (p[2] - at[nearest][2]) / distance;
      pull.set(nearest, sum);
      pulled = true;
    });
    if (!pulled) {
      // Nothing is within reach of any twig: the topmost twig grows straight on until something is.
      let top = 0;
      for (let i = 1; i < at.length; i++) if (at[i][1] > at[top][1]) top = i;
      if (at[top][1] > height) break;
      add([at[top][0], at[top][1] + step, at[top][2]], top);
      continue;
    }
    const before = at.length;
    for (const [node, sum] of pull) {
      sum[1] += lift;
      const size = math.hypot(...sum);
      if (size < 1e-6) continue;
      const next: Vec3 = [at[node][0] + sum[0] / size * step, at[node][1] + sum[1] / size * step, at[node][2] + sum[2] / size * step];
      // Two points pulling the same way round after round would grow the same twig again.
      let twin = false;
      for (const other of grid.get(slot(next)) ?? []) {
        if (from[other] === node && math.hypot(next[0] - at[other][0], next[1] - at[other][1], next[2] - at[other][2]) < step * 0.3) twin = true;
      }
      if (!twin && at.length < maxNodes) add(next, node);
    }
    if (at.length === before) break;
  }

  // The twigs as lines, each running from one fork to the next, a line always after the one it grows from.
  const children: number[][] = at.map((): number[] => []);
  for (let i = 1; i < at.length; i++) children[from[i]].push(i);
  const lines: CrownLine[] = [], marks: CrownMark[] = [];
  const starts: number[] = [0];
  let leaves = 0;
  const golden = 137.5 * math.PI / 180;
  while (starts.length) {
    const start = starts.shift()!;
    for (const first of children[start]) {
      const vertices: Vec3[] = [at[start]];
      let node = first;
      for (;;) {
        vertices.push(at[node]);
        if (children[node].length !== 1) break;
        node = children[node][0];
      }
      lines.push({ primitive: 'curve', vertices });
      if (children[node].length) { starts.push(node); continue; }
      // A twig that forks no further carries leaves: one at its end and one at each step back along it, turning
      // round the twig by the golden angle so that none shades the next.
      for (let k = vertices.length - 1; k >= math.max(1, vertices.length - 6); k--) {
        const a = vertices[k - 1], b = vertices[k];
        const length = math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
        const along: Vec3 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
        // Two directions square to the twig, to lean the leaf out by.
        const hint: Vec3 = math.abs(along[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const dotted = hint[0] * along[0] + hint[1] * along[1] + hint[2] * along[2];
        let u: Vec3 = [hint[0] - along[0] * dotted, hint[1] - along[1] * dotted, hint[2] - along[2] * dotted];
        const size = math.hypot(...u);
        u = [u[0] / size, u[1] / size, u[2] / size];
        const v: Vec3 = [along[1] * u[2] - along[2] * u[1], along[2] * u[0] - along[0] * u[2], along[0] * u[1] - along[1] * u[0]];
        const end = k === vertices.length - 1;
        // Leaves in pairs, one each side of the twig, each pair turned on from the last by the golden angle. At the
        // end of the twig they carry on along it; further back they lean out to the side.
        const turn = golden * leaves++, lean = end ? 0.3 : 0.8;
        for (const side of [0, math.PI]) {
          const c = math.cos(turn + side), s = math.sin(turn + side);
          const out: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
          const tangent: Vec3 = [along[0] * (1 - lean) + out[0] * lean, along[1] * (1 - lean) + out[1] * lean, along[2] * (1 - lean) + out[2] * lean];
          const tangentSize = math.hypot(...tangent);
          marks.push({
            position: b, tangent: [tangent[0] / tangentSize, tangent[1] / tangentSize, tangent[2] / tangentSize],
            up: [-out[0] * (1 - lean) + along[0] * lean, -out[1] * (1 - lean) + along[1] * lean, -out[2] * (1 - lean) + along[2] * lean],
            symbol: leaf, value: 1, radius: 1,
          });
        }
      }
    }
  }
  return { lines, marks };
}
