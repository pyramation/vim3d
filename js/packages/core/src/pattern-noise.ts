/**
 * The functions a pattern is written with: noise over a plane, sums of it, cells, and a few shapes. Every one is a
 * pure function of its numbers, built on an integer hash, so a pattern is the same on every machine and in every
 * renderer. Each noise takes a `seed`, and a `period`: above 0, the noise repeats every that many units, so an image
 * of it can be laid edge to edge. A second period, where given, is the one along y, for a pattern stretched one way.
 */

// Held once: looked up for every pixel, the global is many times slower where globals are wrapped, as under a test runner.
const math = Math;
const hash = (x: number, y: number, seed: number): number => {
  let bits = math.imul(x | 0, 0x27d4eb2d) ^ math.imul(y | 0, 0x165667b1) ^ math.imul(seed | 0, 0x9e3779b1);
  bits = math.imul(bits ^ (bits >>> 15), 0x85ebca6b);
  bits = math.imul(bits ^ (bits >>> 13), 0xc2b2ae35);
  return (bits ^ (bits >>> 16)) >>> 0;
};
const wrap = (n: number, period: number): number => (period > 0 ? ((n % period) + period) % period : n);
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const slant = math.SQRT1_2;
const gradients = [1, 0, -1, 0, 0, 1, 0, -1, slant, slant, -slant, slant, slant, -slant, -slant, -slant];
const whole = (period: number): number => (period > 0 ? math.max(1, math.round(period)) : 0);

/** Gradient noise over a plane, from -1 to 1, 0 at every whole-numbered point. */
export function noise2(x: number, y: number, seed = 0, period = 0, periodY = period): number {
  const x0 = math.floor(x), y0 = math.floor(y), fx = x - x0, fy = y - y0, p = whole(period), q = whole(periodY);
  if (!Number.isFinite(fx + fy)) return NaN;
  const corner = (i: number, j: number): number => {
    const g = (hash(wrap(x0 + i, p), wrap(y0 + j, q), seed) & 7) * 2;
    return gradients[g] * (fx - i) + gradients[g + 1] * (fy - j);
  };
  const u = fade(fx), v = fade(fy);
  const low = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * u, high = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * u;
  return math.max(-1, math.min(1, (low + (high - low) * v) * math.SQRT2));
}

const summed = (shape: (n: number) => number) => (x: number, y: number, octaves = 4, gain = 0.5, seed = 0, period = 0, periodY = period): number => {
  const count = math.max(1, math.min(12, math.round(octaves))), p = whole(period), q = whole(periodY);
  if (!Number.isFinite(count)) return NaN;
  let sum = 0, weight = 0, strength = 1, scale = 1;
  for (let o = 0; o < count; o++) {
    sum += shape(noise2(x * scale, y * scale, seed + o * 101, p * scale, q * scale)) * strength;
    weight += strength;
    strength *= gain;
    scale *= 2;
  }
  return sum / weight;
};
/** Noise summed over `octaves` scales, each twice as fine and `gain` as strong as the last: from -1 to 1. */
export const fbm = summed(n => n);
/** The same sum of ridges, sharp where the noise crosses 0: from 0 to 1. */
export const ridged = summed(n => 1 - math.abs(n));
/** The same sum of rounded billows: from 0 to 1. */
export const billow = summed(n => math.abs(n));

/** The nearest and second nearest of the points scattered one to a unit square, and which square the nearest is in. */
function cells(x: number, y: number, seed: number, period: number, periodY: number): [number, number, number] {
  const cx = math.floor(x), cy = math.floor(y), p = whole(period), q = whole(periodY);
  let nearest = Infinity, next = Infinity, id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const bits = hash(wrap(cx + i, p), wrap(cy + j, q), seed);
      const dx = cx + i + (bits & 0xffff) / 0x10000 - x, dy = cy + j + (bits >>> 16) / 0x10000 - y, d = dx * dx + dy * dy;
      if (d < nearest) { next = nearest; nearest = d; id = bits; } else if (d < next) next = d;
    }
  }
  return [math.sqrt(nearest), math.sqrt(next), id];
}
/** Cell noise: how far the nearest scattered point is, from 0 at a point to about 1. */
export const worley = (x: number, y: number, seed = 0, period = 0, periodY = period): number => cells(x, y, seed, period, periodY)[0];
/** How much further the second nearest point is than the nearest: 0 along the lines where two cells meet. */
export const worley2 = (x: number, y: number, seed = 0, period = 0, periodY = period): number => { const [a, b] = cells(x, y, seed, period, periodY); return b - a; };
/** A fixed number from 0 to 1 for the cell a place is in: the same all over one cell. */
export const cell = (x: number, y: number, seed = 0, period = 0, periodY = period): number => hash(cells(x, y, seed, period, periodY)[2], 7, seed) / 0x100000000;

/** 0 or 1, in squares one unit across. */
export const checker = (x: number, y: number): number => (math.floor(x) + math.floor(y)) & 1;
const course = (x: number, y: number, length: number, height: number): [number, number, number, number] => {
  const row = math.floor(y / height), along = x + (row & 1 ? length / 2 : 0), column = math.floor(along / length);
  return [along - column * length, y - row * height, column, row];
};
/**
 * Bricks `length` by `height` laid in courses, each half a brick along from the one below: how far a place is into
 * its brick from the joint round it, 0 anywhere in a joint `mortar` wide.
 */
export function brick(x: number, y: number, length: number, height: number, mortar = 0): number {
  if (!(length > 0 && height > 0 && mortar >= 0)) return NaN;
  const [bx, by] = course(x, y, length, height);
  return math.max(0, math.min(bx, length - bx, by, height - by) - mortar / 2);
}
/**
 * A fixed number from 0 to 1 for the brick a place is in, so that each brick can be its own shade. With `columns`
 * and `rows`, the numbers repeat every that many bricks along and courses up, for an image laid edge to edge.
 */
export function brickid(x: number, y: number, length: number, height: number, seed = 0, columns = 0, rows = columns): number {
  if (!(length > 0 && height > 0)) return NaN;
  const [, , column, row] = course(x, y, length, height);
  return hash(wrap(column, whole(columns)), wrap(row, whole(rows)), seed + 17) / 0x100000000;
}
/** `x` pushed toward 0 (`b` under 0.5) or toward 1 (over), keeping 0 and 1 where they are. */
export const bias = (x: number, b: number): number => (b > 0 && b < 1 ? x / ((1 / b - 2) * (1 - x) + 1) : NaN);
/** `x` pushed toward the ends (`g` under 0.5) or toward the middle (over), keeping 0, 0.5 and 1 where they are. */
export const gain = (x: number, g: number): number => (x < 0.5 ? bias(x * 2, g) / 2 : bias(x * 2 - 1, 1 - g) / 2 + 0.5);
