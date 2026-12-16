import { freeze } from '@vim3d/core';

import { type LeafImage } from './leaf-image.js';

// Held here because an image is drawn a pixel at a time, and looking `Math` up as a global each time is slow where
// globals are wrapped, as they are under a test runner.
const math = Math;

/**
 * Bark drawn into a small image that repeats in both directions: across the image is once round the stem, up the
 * image is along it. It is a shade to multiply the stem's own colour by: white on the ridges, `furrow` in the cracks.
 */
export type BarkPattern = 'furrowed' | 'plates' | 'bands' | 'smooth';
export const barkPatterns: readonly BarkPattern[] = ['furrowed', 'plates', 'bands', 'smooth'];

export interface BarkLook {
  readonly pattern: BarkPattern;
  /** How many ridges, plates or marks there are round the stem. */
  readonly ridges: number;
  /** 0 to 1: how dark and wide the cracks are. */
  readonly depth: number;
  /** The shade in the cracks, each of red, green and blue from 0 to 1. */
  readonly furrow: readonly [number, number, number];
  readonly seed: number;
  /** Pixels across; the image is twice as tall. */
  readonly resolution: number;
}

/** A fixed number from 0 to 1 for whole numbers. */
function hash(x: number, y: number, seed: number): number {
  let bits = math.imul(x | 0, 0x27d4eb2d) ^ math.imul(y | 0, 0x165667b1) ^ math.imul(seed | 0, 0x9e3779b1);
  bits = math.imul(bits ^ (bits >>> 15), 0x85ebca6b);
  bits = math.imul(bits ^ (bits >>> 13), 0xc2b2ae35);
  return ((bits ^ (bits >>> 16)) >>> 0) / 0x100000000;
}

const wrap = (n: number, period: number) => ((n % period) + period) % period;
const smooth = (t: number) => t * t * (3 - 2 * t);
const step = (low: number, high: number, value: number) => smooth(math.max(0, math.min(1, (value - low) / (high - low))));

/** Smooth noise from 0 to 1 that repeats every `px` by `py`. */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = math.floor(x), y0 = math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  const at = (i: number, j: number) => hash(wrap(x0 + i, px), wrap(y0 + j, py), seed);
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}

/** Noise summed over `octaves` scales, each twice as fine and half as strong, repeating every `px` by `py`. */
function fractal(x: number, y: number, px: number, py: number, seed: number, octaves: number): number {
  let sum = 0, weight = 0;
  for (let o = 0, scale = 1; o < octaves; o++, scale *= 2) {
    sum += noise(x * scale, y * scale, px * scale, py * scale, seed + o) / scale;
    weight += 1 / scale;
  }
  return sum / weight;
}

/**
 * Cells, one scattered point in each square of a `px` by `py` grid that repeats: the distance to the nearest point
 * and to the next nearest. Their difference is 0 on the lines where two cells meet, which is where bark cracks.
 */
function cells(x: number, y: number, px: number, py: number, seed: number): [number, number] {
  const cx = math.floor(x), cy = math.floor(y);
  let nearest = Infinity, next = Infinity;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gy = cy + j, wx = wrap(gx, px), wy = wrap(gy, py);
    const d = math.hypot(gx + 0.15 + 0.7 * hash(wx, wy, seed) - x, gy + 0.15 + 0.7 * hash(wx, wy, seed + 1) - y);
    if (d < nearest) { next = nearest; nearest = d; }
    else if (d < next) next = d;
  }
  return [nearest, next];
}

const images = new Map<string, LeafImage>();

export function barkImage(look: BarkLook): LeafImage {
  const key = JSON.stringify(look);
  const cached = images.get(key);
  if (cached) return cached;
  const width = look.resolution, height = width * 2;
  const around = math.max(1, math.round(look.ridges));
  const { depth, seed } = look;
  const pixels = new Array<number>(width * height * 4);
  // How many cells the image holds along the stem. Furrowed bark has long cells; plates are nearer square.
  const stretch = look.pattern === 'furrowed' ? 3.5 : 1.6;
  const along = math.max(1, math.round(around * 2 / stretch));
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const u = column / width, v = row / height;
      let ridge: number;
      if (look.pattern === 'furrowed' || look.pattern === 'plates') {
        // The cracks wander: the place looked up is pushed about by noise before the cells are found.
        const wander = look.pattern === 'furrowed' ? 0.45 : 0.25;
        const x = u * around + wander * (fractal(u * around, v * along * 2, around, along * 2, seed + 20, 3) - 0.5) * 2;
        const y = v * along + wander * 0.5 * (fractal(u * around, v * along * 2, around, along * 2, seed + 30, 3) - 0.5) * 2;
        const [nearest, next] = cells(x, y, around, along, seed);
        // Fine cracks inside the big ridges, at three times the scale and a third of the strength.
        const [fine, finer] = cells(x * 3, y * 3, around * 3, along * 3, seed + 5);
        ridge = step(0, 0.1 + 0.3 * depth, next - nearest) * (1 - 0.3 * depth * (1 - step(0, 0.25, finer - fine)));
      } else if (look.pattern === 'bands') {
        // Rings round the stem, as on a palm or bamboo: `ridges` of them in the image's height, each a little uneven.
        const y = v * around + 0.08 * (noise(u * 6, v * around, 6, around, seed) - 0.5);
        const from = y - math.floor(y);
        ridge = step(0, 0.08 + 0.12 * depth, math.min(from, 1 - from));
      } else {
        // Smooth bark with short marks across it (lenticels), as on a birch or cherry.
        const columns = around, rows = around * 3;
        const cx = math.floor(u * columns), cy = math.floor(v * rows);
        let mark = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const wx = wrap(cx + i, columns), wy = wrap(cy + j, rows);
          if (hash(wx, wy, seed + 3) > 0.45) continue;
          const dx = (u * columns - (cx + i + hash(wx, wy, seed))) / (0.25 + 0.35 * hash(wx, wy, seed + 2));
          const dy = (v * rows - (cy + j + hash(wx, wy, seed + 1))) / 0.07;
          mark = math.max(mark, 1 - step(0.6, 1, math.hypot(dx, dy)));
        }
        ridge = 1 - mark;
      }
      // Grain: fine streaks along the stem, and a slow mottling.
      const grain = 0.86 + 0.14 * fractal(u * around * 6, v * along * 3, around * 6, along * 3, seed + 40, 2);
      const mottle = 0.9 + 0.1 * fractal(u * 3, v * 4, 3, 4, seed + 50, 2);
      const dark = (1 - ridge) * math.min(1, 0.5 + depth);
      const at = (row * width + column) * 4;
      for (let c = 0; c < 3; c++) {
        const shade = (1 + (look.furrow[c] - 1) * dark) * grain * mottle;
        // Stored as sRGB, as images are.
        pixels[at + c] = math.round(255 * math.max(0, math.min(1, shade)) ** (1 / 2.2));
      }
      pixels[at + 3] = 255;
    }
  }
  const image = freeze({ width, height, pixels, repeat: true }) as LeafImage;
  if (images.size >= 24) images.delete(images.keys().next().value!);
  images.set(key, image);
  return image;
}
