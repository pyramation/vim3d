import type { Position } from './types.js';

function segmentDistanceSq(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return x * x + y * y;
}

/**
 * Douglas-Peucker simplification in coordinate units (degrees for WGS84 GeoJSON).
 * Keeps the first and last positions and the elevation of every kept position.
 */
export function simplifyLine<T extends Position>(points: readonly T[], tolerance: number): T[] {
  if (points.length <= 2 || !(tolerance > 0)) return points.slice();
  const toleranceSq = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxSq = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistanceSq(points[i], points[first], points[last]);
      if (d > maxSq) {
        maxSq = d;
        index = i;
      }
    }
    if (index !== -1 && maxSq > toleranceSq) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/**
 * Simplifies a closed linear ring. Returns null when the ring collapses below
 * the four positions GeoJSON requires.
 */
export function simplifyRing<T extends Position>(ring: readonly T[], tolerance: number): T[] | null {
  if (ring.length < 4) return null;
  const simplified = simplifyLine(ring, tolerance);
  return simplified.length < 4 ? null : simplified;
}
