import { freeze, seededRandom } from '@vim3d/core';

// Held here because an image is drawn a pixel at a time, and looking `Math` up as a global each time is slow where
// globals are wrapped, as they are under a test runner.
const math = Math;

/**
 * A leaf drawn into a small image: its outline (as coverage), its veins and its colours. The image is a function of
 * a few numbers and a seed, so a scene stores none of it, and every leaf of a kind shares the one image.
 *
 * Across the image is across the blade (the midrib runs up the middle); up the image is from stalk to tip.
 */
export type LeafImage = {
  readonly width: number; readonly height: number; readonly pixels: readonly number[];
  /** The image repeats in both directions (bark does); otherwise it is used once. */
  readonly repeat?: boolean;
};

export type Venation = 'pinnate' | 'palmate' | 'parallel' | 'open' | 'none';
export const venations: readonly Venation[] = ['pinnate', 'palmate', 'parallel', 'open', 'none'];

export interface LeafLook {
  /** Width along the leaf, 0 at the stalk to 1 at the tip, in any unit: it is scaled to fill the image. */
  readonly profile: (t: number) => number;
  /** Blade width over blade length. */
  readonly aspect: number;
  readonly lobes: number;
  readonly lobeDepth: number;
  readonly teeth: number;
  readonly toothDepth: number;
  readonly venation: Venation;
  /** How dense the veins are: about the number of side veins on each side of the midrib. */
  readonly veins: number;
  /** 0 to 1: how much of the blade between the side veins is open, as in a monstera. */
  readonly holes: number;
  readonly color: Rgb;
  readonly tipColor: Rgb;
  readonly veinColor: Rgb;
  readonly edgeColor?: Rgb;
  readonly seed: number;
  /** Pixels across; the image is twice as tall. */
  readonly resolution: number;
}

type Rgb = readonly [number, number, number];

/** A fixed number from 0 to 1 for whole numbers. */
function hash(a: number, b: number, c: number): number {
  let h = math.imul(a + 1, 0x9e3779b1) ^ math.imul(b + 1, 0x85ebca6b) ^ math.imul(c + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 0x100000000;
}

/** Smooth noise from -1 to 1. */
function noise(x: number, y: number, seed: number): number {
  const ix = math.floor(x), iy = math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return (a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy) * 2 - 1;
}

/** Cells: the gap between the nearest and second-nearest scattered point. It is zero along the borders between cells. */
function cellBorder(x: number, y: number, seed: number): number {
  const ix = math.floor(x), iy = math.floor(y);
  let first = 9, second = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      const d = math.hypot(cx + hash(cx, cy, seed) - x, cy + hash(cx, cy, seed + 1) - y);
      if (d < first) [first, second] = [d, first];
      else if (d < second) second = d;
    }
  }
  return second - first;
}

interface Blade {
  /** Whether a point is in the blade; `margin` below 1 keeps away from the edge. x is from the midrib, y along it. */
  readonly inside: (x: number, y: number, margin?: number) => boolean;
  /** 0 at the edge of the blade, 1 at its middle; below 0 outside. */
  readonly inward: (x: number, y: number) => number;
  /** Where the blade ends along the midrib. */
  readonly tip: number;
  /** The directions of the main veins of a palmate leaf, in radians from the midrib. */
  readonly mains: readonly number[];
}

/** The blade's outline. Lengths are in blade lengths. */
function blade(look: LeafLook): Blade {
  const { aspect } = look;
  if (look.venation === 'palmate') {
    // A hand-shaped leaf: main veins fan from the stalk, and the outline reaches out along each and dips between.
    const count = math.max(1, math.round((look.lobes || 5) / 2)), fan = 1.18 / (count + 0.35);
    const mains = [...Array(2 * count + 1).keys()].map(k => (k - count) * fan);
    const base = 0.16, sharp = fan * 0.42;
    const reach = (angle: number) => {
      let lobe = 0;
      for (const main of mains) lobe = math.max(lobe, math.exp(-(((angle - main) / sharp) ** 2)) * (1 - 0.32 * math.abs(main)));
      const round = math.max(0, math.cos(math.min(math.PI / 2, math.abs(angle) * 0.62)));
      const saw = look.teeth ? 1 - look.toothDepth * 0.5 * (1 - ((math.abs(angle) * look.teeth * 0.5) % 1)) : 1;
      return (1 - base) * (look.lobes ? round ** 0.5 * (1 - look.lobeDepth * (1 - lobe)) : round ** 0.7) * saw;
    };
    // Scale sideways so the widest point just fills the width.
    let widest = 1e-9;
    for (let a = -2.4; a <= 2.4; a += 0.01) widest = math.max(widest, math.abs(math.sin(a)) * reach(a));
    const squeeze = aspect / 2 / widest;
    const inward = (x: number, y: number) => {
      const px = x / squeeze, py = y - base, r = math.hypot(px, py);
      if (r < 1e-6) return 1;
      const angle = math.atan2(px, py);
      return math.abs(angle) > 2.4 ? -1 : 1 - r / reach(angle);
    };
    return { inside: (x, y, margin = 1) => inward(x, y) > 1 - margin, inward, tip: 1, mains: mains.map(a => math.atan2(math.sin(a) * squeeze, math.cos(a))) };
  }
  const raw = (v: number) => {
    if (v <= 0 || v >= 1) return 0;
    // Lobes are narrow slits cut toward the midrib; teeth are a fine saw along the edge.
    const notch = look.lobes ? 1 - look.lobeDepth * (0.5 + 0.5 * math.cos(2 * math.PI * look.lobes * v)) ** 3 : 1;
    const saw = look.teeth ? 1 - look.toothDepth * (1 - ((v * look.teeth) % 1)) : 1;
    return math.max(0, look.profile(v)) * notch * saw;
  };
  let most = 1e-9, tip = 0;
  for (let i = 1; i < 400; i++) {
    const w = raw(i / 400);
    most = math.max(most, w);
    if (w > most * 0.04) tip = i / 400;
  }
  const half = (v: number) => raw(v) / most * 0.5 * aspect;
  const inward = (x: number, y: number) => {
    const h = half(y);
    return h > 0 ? 1 - math.abs(x) / h : -1;
  };
  return { inside: (x, y, margin = 1) => inward(x, y) > 1 - margin, inward, tip, mains: [] };
}

interface Veins { x: number[]; y: number[]; parent: number[]; main: boolean[]; radius: number[]; spacing: number }

/**
 * The vein network. The main veins are laid out directly: the midrib, and side veins that leave it at an angle and
 * curve toward the tip (or, in a palmate leaf, the veins fanning from the stalk). The fine veins between them are
 * grown after Runions et al. (2005): hormone sources scattered in the blade each pull on the nearest vein node; a
 * pulled node grows a step toward the average of its sources; a source is used up when a vein comes close.
 */
function growVeins(look: LeafLook, shape: Blade): Veins {
  const veins: Veins = { x: [0], y: [0], parent: [-1], main: [true], radius: [], spacing: 1 };
  const { aspect } = look;
  const add = (x: number, y: number, parent: number, main: boolean) =>
    (veins.x.push(x), veins.y.push(y), veins.parent.push(parent), veins.main.push(main)) - 1;
  if (look.venation === 'none') return veins;
  const count = math.max(1, math.round(look.veins));
  if (look.venation === 'parallel') {
    // Veins that follow the outline from stalk to tip, as in a grass or a palm leaflet.
    for (let k = -count; k <= count; k++) {
      let last = 0;
      for (let i = 1; i <= 40; i++) {
        const y = shape.tip * i / 40;
        let reach = 0;
        for (let x = 0; x < aspect; x += aspect / 80) if (shape.inside(x, y)) reach = x;
        last = add(k / (count + 0.6) * reach, y, last, k === 0);
      }
    }
    return veins;
  }
  const random = seededRandom(look.seed * 31 + 7);
  const step = 0.012;
  /** Draws a vein from a node in a direction that turns as it goes, until it leaves the blade. */
  const run = (from: number, angle: number, turn: number, margin: number) => {
    let last = from, x = veins.x[from], y = veins.y[from];
    for (let i = 0; i < 300; i++) {
      x += math.sin(angle) * step;
      y += math.cos(angle) * step;
      if (!shape.inside(x, y, margin)) break;
      last = add(x, y, last, true);
      angle += turn;
    }
    return last;
  };
  if (look.venation === 'palmate') {
    const base = add(0, 0.16, 0, true);
    for (const main of shape.mains) run(base, main, 0, 0.97);
  } else if (look.venation === 'pinnate') {
    // The midrib, then side veins on alternate sides. With lobes, one side vein runs into each lobe.
    const rib: number[] = [0];
    for (let y = step; y < shape.tip * 0.985; y += step) rib.push(add(0, y, rib[rib.length - 1], true));
    const lean = 52 * math.PI / 180, each = look.lobes || count;
    veins.spacing = (look.lobes ? 1 / look.lobes : shape.tip / (each + 1)) * math.sin(lean);
    for (let k = 0; k < each; k++) {
      for (const side of [-1, 1]) {
        const y = look.lobes
          ? (k + 0.5) / look.lobes - 0.16 * aspect / math.tan(lean)
          : shape.tip * (k + (side > 0 ? 0.65 : 0.35)) / (each + 0.6) * 0.93;
        const from = rib[math.max(1, math.min(rib.length - 1, math.round(y / step)))];
        run(from, side * lean, -side * 0.0105, look.lobes ? 0.985 : 0.93);
      }
    }
  }
  // Fine veins fill the rest.
  const sources: [number, number][] = [];
  const wanted = math.min(420, math.round(34 * count * math.max(0.25, aspect)));
  const gap = math.sqrt(aspect * 0.6 / wanted);
  for (let tries = 0; sources.length < wanted && tries < wanted * 30; tries++) {
    const y = random() * shape.tip, x = (random() * 2 - 1) * 0.5 * aspect;
    if (shape.inside(x, y, 0.94) && sources.every(([sx, sy]) => math.hypot(sx - x, sy - y) > gap * 0.7)) sources.push([x, y]);
  }
  const kill = gap * 0.5, grow = math.max(step, kill * 0.6);
  for (let round = 0; round < 70 && sources.length && veins.x.length < 3200; round++) {
    const pull = new Map<number, [number, number]>();
    for (let s = sources.length - 1; s >= 0; s--) {
      const [sx, sy] = sources[s];
      let near = 0, best = Infinity;
      for (let n = 0; n < veins.x.length; n++) {
        const dx = veins.x[n] - sx, dy = veins.y[n] - sy, d = dx * dx + dy * dy;
        if (d < best) [best, near] = [d, n];
      }
      best = math.sqrt(best);
      if (best < kill) {
        sources.splice(s, 1);
        continue;
      }
      const sum = pull.get(near) ?? [0, 0];
      sum[0] += (sx - veins.x[near]) / best;
      sum[1] += (sy - veins.y[near]) / best;
      pull.set(near, sum);
    }
    let grew = false;
    for (const [node, [dx, dy]] of pull) {
      const size = math.hypot(dx, dy);
      if (size < 1e-6) continue;
      const x = veins.x[node] + dx / size * grow, y = veins.y[node] + dy / size * grow;
      // Two sources pulling opposite ways would grow the same step for ever.
      let taken = false;
      for (let n = veins.x.length - 1; n >= 0 && !taken; n--) taken = math.hypot(veins.x[n] - x, veins.y[n] - y) < grow * 0.3;
      if (taken || !shape.inside(x, y)) continue;
      add(x, y, node, false);
      grew = true;
    }
    if (!grew) break;
  }
  return veins;
}

/** Vein thickness by Murray's law, from the tips to the stalk: the cube of a vein is the sum of its branches' cubes. */
function thicken(veins: Veins, stalk: number, finest: number): void {
  const cubes = veins.x.map(() => 0), children = veins.x.map(() => 0);
  for (let n = 1; n < veins.x.length; n++) children[veins.parent[n]]++;
  for (let n = veins.x.length - 1; n >= 0; n--) {
    if (!children[n]) cubes[n] = 1;
    if (n) cubes[veins.parent[n]] += cubes[n];
  }
  const scale = stalk / math.cbrt(cubes[0] || 1);
  veins.radius = cubes.map((cube, n) => math.max(veins.main[n] ? finest * 1.6 : finest, math.cbrt(cube) * scale));
}

const images = new Map<string, LeafImage>();

export function leafImage(look: LeafLook, key: string): LeafImage {
  const cached = images.get(key);
  if (cached) return cached;
  const width = look.resolution, height = look.resolution * 2, { aspect } = look;
  const shape = blade(look);
  const veins = growVeins(look, shape);
  // Veins are sized against the blade's narrower side, so a grass blade is not all vein.
  const fine = math.min(1, aspect * 1.6);
  thicken(veins, (0.0075 + 0.003 * math.min(1, aspect)) * fine, 0.0014 * fine);

  // How strongly each pixel is vein, and how far it is from the nearest one.
  const strength = new Float32Array(width * height), distance = new Float32Array(width * height).fill(9);
  const sharp = math.max(0.3, math.min(1, height / 256));
  const soft = 1 / height;
  for (let n = 1; n < veins.x.length; n++) {
    const p = veins.parent[n];
    const ax = veins.x[p], ay = veins.y[p], bx = veins.x[n], by = veins.y[n], r = (veins.radius[p] + veins.radius[n]) / 2;
    const reach = math.max(r + soft * 1.5, 0.09);
    const i0 = math.max(0, math.floor(((math.min(ax, bx) - reach) / aspect + 0.5) * width));
    const i1 = math.min(width - 1, math.ceil(((math.max(ax, bx) + reach) / aspect + 0.5) * width));
    const j0 = math.max(0, math.floor((math.min(ay, by) - reach) * height));
    const j1 = math.min(height - 1, math.ceil((math.max(ay, by) + reach) * height));
    const ex = bx - ax, ey = by - ay, span = ex * ex + ey * ey || 1e-12;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = ((i + 0.5) / width - 0.5) * aspect, y = (j + 0.5) / height;
        const along = math.max(0, math.min(1, ((x - ax) * ex + (y - ay) * ey) / span));
        const d = math.hypot(x - ax - ex * along, y - ay - ey * along), at = j * width + i;
        if (veins.main[n] && d < distance[at]) distance[at] = d;
        // A vein thinner than a pixel is drawn fainter, not wider.
        const s = math.max(0, math.min(1, 1 - (d - r) / (soft * 1.5))) * math.min(1, 0.35 + r / soft * sharp);
        if (s > strength[at]) strength[at] = s;
      }
    }
  }

  const netted = look.venation === 'pinnate' || look.venation === 'palmate';
  const cells = 9 * math.max(1, look.veins);
  const pixels: number[] = new Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / height;
    const along = math.max(0, math.min(1, v / (shape.tip || 1))) ** 1.4;
    for (let i = 0; i < width; i++) {
      const x = ((i + 0.5) / width - 0.5) * aspect, at = j * width + i;
      const inward = shape.inward(x, v);
      let vein = strength[at];
      // The finest veins close into a net of small cells.
      if (netted && vein < 0.28) vein = math.max(vein, 0.28 * math.max(0, 1 - cellBorder(x * cells, v * cells, look.seed) / 0.07));
      const mottle = 1 + 0.07 * noise(x * 14, v * 14, look.seed + 3) + 0.04 * noise(x * 47, v * 47, look.seed + 5);
      let open = false;
      if (look.holes > 0 && inward > 0.16 && inward < 0.86) {
        // A hole opens in the middle of the gap between two main veins, as in a monstera.
        open = distance[at] > veins.spacing * (0.52 - 0.2 * look.holes) * (1 + 0.12 * noise(x * 9, v * 9, look.seed + 9));
      }
      for (let c = 0; c < 3; c++) {
        let tone = look.color[c] + (look.tipColor[c] - look.color[c]) * along;
        if (look.edgeColor) tone += (look.edgeColor[c] - tone) * math.max(0, math.min(1, 1 - inward)) ** 2.5;
        tone = tone * mottle;
        tone += (look.veinColor[c] - tone) * vein * 0.9;
        pixels[at * 4 + c] = math.max(0, math.min(255, math.round(tone)));
      }
      pixels[at * 4 + 3] = inward > 0 && !open ? 255 : 0;
    }
  }
  const image = freeze({ width, height, pixels });
  if (images.size >= 48) images.delete(images.keys().next().value!);
  images.set(key, image);
  return image;
}
