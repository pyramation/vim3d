// From san-francisco-data/vim3d-sf-starter (packages/sf-scenes/src/vehicles/high-roof-van.mjs), under The San Francisco License:
// the notice is in this package's README.
import { type P, type Solid } from './solid.js';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerp = (a: P, b: P, t: number): P => a.map((v, i) => mix(v, b[i], t));
type Cut = (polygon: P[]) => P[][];

function windowCutout(points: P[], [u, v]: number[]): Cut {
  const limits = [u, v].map(i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))]);
  const winding = Math.sign(points.reduce((area, a, i) => {
    const b = points[(i + 1) % points.length];
    return area + a[u] * b[v] - b[u] * a[v];
  }, 0));
  return polygon => {
    if ([u, v].some((axis, i) => polygon.every(p => p[axis] <= limits[i][0])
      || polygon.every(p => p[axis] >= limits[i][1]))) return [polygon];
    const outside: P[][] = [];
    let inside = polygon;
    for (let i = 0; i < points.length && inside.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const distance = (p: P): number => winding * ((b[u] - a[u]) * (p[v] - a[v]) - (b[v] - a[v]) * (p[u] - a[u]));
      const inner: P[] = [], outer: P[] = [];
      for (let j = 0; j < inside.length; j++) {
        const p = inside[j], q = inside[(j + 1) % inside.length];
        const dp = distance(p), dq = distance(q);
        (dp >= 0 ? inner : outer).push(p);
        if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
          const hit = lerp(p, q, dp / (dp - dq));
          inner.push(hit);
          outer.push(hit);
        } else if (dp === 0) outer.push(p);
      }
      if (outer.length >= 3) outside.push(outer);
      inside = inner;
    }
    return inside.length >= 3 ? outside : [polygon];
  };
}

function loft(rings: P[][], cutouts?: Record<number, Cut[]>): Solid {
  const n = rings[0].length;
  const indices: number[] = [];
  const positions: number[] = rings.flat(2);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + (i + 1) % n;
      const cuts = cutouts?.[i];
      if (!cuts) indices.push(a, b, a + n, b, b + n, a + n);
      else for (const triangle of [[a, b, a + n], [b, b + n, a + n]]) {
        const points = triangle.map(index => positions.slice(index * 3, index * 3 + 3));
        const pieces = cuts.reduce((pieces: P[][], cut) => pieces.flatMap(cut), [points]);
        if (pieces.length === 1 && pieces[0] === points) indices.push(...triangle);
        else for (const piece of pieces) {
          const start = positions.length / 3;
          positions.push(...piece.flat());
          for (let j = 1; j < piece.length - 1; j++) indices.push(start, start + j, start + j + 1);
        }
      }
    }
  }
  const end = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(j => positions.slice(3 * j, 3 * j + 3));
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2])
      + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (volume < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return { positions, indices };
}

export interface VanPart { name: string; slot: string; geometry: Solid }
/** A tall delivery van, drawn as one hull with its windows cut out of it. */
export function highRoofVan({ length = 5.90, width = 2, height = 2.60, clearance = 0.34,
  axles = [-1.88, 1.91], radius = 0.35, lift = 0, twoTone = false }: { length?: number; width?: number; height?: number; clearance?: number; axles?: number[]; radius?: number; lift?: number; twoTone?: boolean } = {}): VanPart[] {
  const sx = width / 2, sy = height / 2.60, sz = length / 5.90;
  const parts: VanPart[] = [];
  const add = (name: string, slot: string, rings: P[][], cutouts?: Record<number, Cut[]>): void => { parts.push({ name, slot, geometry: loft(rings, cutouts) }); };
  const slab = (name: string, slot: string, points: P[], offset: P): void => add(name, slot, [
    points.map(p => p.map((v, i) => v - offset[i] * 0.4)),
    points.map(p => p.map((v, i) => v + offset[i])),
  ]);
  const cuboid = (name: string, slot: string, x: number, y: number, z: number, w: number, h: number, d: number): void => add(name, slot, [-1, 1].map(s => [
    [x - w / 2, y - h / 2, z + s * d / 2], [x + w / 2, y - h / 2, z + s * d / 2],
    [x + w / 2, y + h / 2, z + s * d / 2], [x - w / 2, y + h / 2, z + s * d / 2],
  ]));

  // Tail, cargo roof, brow, both ends of the windshield, hood and wrapped nose.
  // Rows are station, roof/hood height, half-width at the belt, and half-width at the upper shoulder.
  const profile = [
    [-2.95, 2.43, 0.89, 0.78], [-2.86, 2.56, 0.97, 0.86], [-2.70, 2.60, 1, 0.90],
    [1.02, 2.60, 1, 0.90], [1.25, 2.54, 0.99, 0.89], [1.51, 2.36, 0.98, 0.87],
    [2.21, 1.43, 0.97, 0.89], [2.59, 1.29, 0.95, 0.86],
    [2.80, 1.14, 0.90, 0.81], [2.92, 0.99, 0.81, 0.74], [2.95, 0.86, 0.73, 0.68],
  ];
  const sectionAt = (z: number): P => {
    const next = profile.findIndex(row => row[0] >= z - 1e-9);
    if (next <= 0) return profile[next === 0 ? 0 : profile.length - 1];
    const a = profile[next - 1], b = profile[next];
    return lerp(a, b, (z - a[0]) / (b[0] - a[0]));
  };
  const archRadius = radius + 0.07;
  const sill = clearance + lift;
  const wheelOpenings = axles.map(z => {
    const edge = Math.sqrt(Math.max(0, archRadius ** 2 - Math.max(0, sill - radius) ** 2));
    return { z, edge };
  });
  const ring = (z: number): P[] => {
    const [, top, w, shoulder] = sectionAt(z / sz);
    const t = top * sy + lift;
    const belt = Math.min(1.14 * sy + lift, t - 0.12 * sy);
    const f = Math.max(sill + Math.max(0, Math.abs(z / sz) - 2.68) * 0.4,
      ...wheelOpenings.map(({ z: axle, edge }) => Math.abs(z - axle) < edge
        ? radius + Math.sqrt(Math.max(0, archRadius ** 2 - (z - axle) ** 2)) : sill));
    const y = Math.min(f, t - 0.13 * sy);
    return [
      [-w * 0.92 * sx, y, z], [w * 0.92 * sx, y, z],
      [w * sx, Math.max(belt, y + 0.02 * sy), z], [shoulder * sx, t - 0.095 * sy, z],
      [(shoulder - 0.085) * sx, t, z], [-(shoulder - 0.085) * sx, t, z],
      [-shoulder * sx, t - 0.095 * sy, z], [-w * sx, Math.max(belt, y + 0.02 * sy), z],
    ];
  };
  const stations = new Set(profile.map(([z]) => z * sz));
  for (const { z, edge } of wheelOpenings) {
    for (const k of [-1.01, -0.995, -0.87, -0.33, 0, 0.33, 0.87, 0.995, 1.01]) {
      const station = z + k * edge;
      if (Math.abs(station) < length / 2) stations.add(station);
    }
  }
  const hull = [...stations].sort((a, b) => a - b).map(ring);
  const cap = (z: number): P[] => ring(z * sz).slice(4, 6).reverse();
  const [topL, topR] = cap(1.51), [bottomL, bottomR] = cap(2.21);
  const windshield = (u: number, v: number): P => lerp(lerp(bottomL, bottomR, u), lerp(topL, topR, u), v);
  const windscreen = [windshield(0.036, 0.06), windshield(0.964, 0.06),
    windshield(0.964, 0.93), windshield(0.036, 0.93)];
  const sideWindows = [
    [[0.99, 1.49], [1.45, 1.45], [1.51, 2.18], [1.04, 2.19], [0.96, 2.08]],
    [[1.45, 1.45], [1.98, 1.40], [1.51, 2.18]],
  ];
  const sideCutouts = sideWindows.map(window => windowCutout(window.map(([z, y]) => [0, y * sy + lift, z * sz]), [2, 1]));
  add('van-body', 'paint', hull, { 2: sideCutouts, 3: sideCutouts, 4: [windowCutout(windscreen, [0, 2])],
    5: sideCutouts, 6: sideCutouts });
  if (twoTone) {
    for (const s of [-1, 1]) {
      add(`rocker-accent-${s}`, 'accent', hull.slice(1, -1).map(section => {
        const [sill, belt] = s > 0 ? [section[1], section[2]] : [section[0], section[7]];
        const lo = lerp(sill, belt, 0.04), hi = lerp(sill, belt, 0.44);
        const out = ([x, y, z]: P): P => [x + s * 0.012, y, z];
        return [lo, out(lo), out(hi), hi];
      }));
    }
  }

  slab('windshield', 'glass', windscreen, [0, 0.012, 0.014]);

  const sidePoint = (s: number, z: number, y: number): P => {
    const [bottom, belt, shoulder] = ring(z * sz).slice(1, 4);
    const h = y * sy + lift;
    const [a, b] = h >= belt[1] ? [belt, shoulder] : [bottom, belt];
    const t = (h - a[1]) / (b[1] - a[1]);
    return [s * mix(a[0], b[0], t), h, z * sz];
  };
  for (const s of [-1, 1]) {
    const side = (name: string, slot: string, points: P[], thickness = 0.014): void => slab(`${name}-${s}`, slot,
      points.map(([z, y]) => sidePoint(s, z, y)), [s * thickness, 0, 0]);
    side('side-window', 'glass', sideWindows[0], 0.036);
    side('side-window-return', 'glass', sideWindows[1], 0.036);
    cuboid(`seat-${s}`, 'interior', s * 0.39 * sx, 1.63 * sy + lift, 1.26 * sz, 0.42 * sx, 0.58 * sy, 0.14 * sz);
    for (const [i, [a, b]] of ([[-2.83, -2.70], [-2.70, 1.02], [1.02, 1.51]] as number[][]).entries()) {
      const y = 0.70;
      // Break the protective moulding over the actual wheel openings.
      const cuts = [a, ...wheelOpenings.flatMap(({ z, edge }) => [(z - edge) / sz, (z + edge) / sz])
        .filter(z => z > a && z < b), b].sort((x, y) => x - y);
      for (let j = 1; j < cuts.length; j++) {
        const [lo, hi] = cuts.slice(j - 1, j + 1);
        if (wheelOpenings.some(({ z, edge }) => Math.abs((lo + hi) / 2 * sz - z) < edge)) continue;
        side(`side-trim-${i}-${j}`, 'trim', [[lo, y], [hi, y], [hi, y + 0.18], [lo, y + 0.18]], 0.022);
      }
    }
    for (const [i, z] of [-0.64, 0.93].entries()) {
      for (const [j, [lo, hi]] of ([[0.91, 1.14], [1.14, 2.30]] as number[][]).entries()) {
        side(`door-seam-${i}-${j}`, 'trim', [[z, lo], [z + 0.009, lo], [z + 0.009, hi], [z, hi]], 0.01);
      }
      side(`door-handle-${i}`, 'trim', [[z - 0.23, 1.22], [z - 0.07, 1.22],
        [z - 0.07, 1.26], [z - 0.23, 1.26]], 0.025);
    }
    cuboid(`mirror-arm-${s}`, 'trim', s * 1.005 * sx, 1.53 * sy + lift, 1.82 * sz, 0.24 * sx, 0.065, 0.09);
    cuboid(`mirror-${s}`, 'trim', s * 1.132 * sx, 1.60 * sy + lift, 1.83 * sz, 0.14, 0.23, 0.12);

    const lamp = (x: number, y: number, z: number): P => [s * x * sx, y * sy + lift, z * sz];
    slab(`headlamp-${s}`, 'light', [lamp(0.49, 0.86, 2.955), lamp(0.73, 0.82, 2.955),
      lamp(0.86, 1.025, 2.815), lamp(0.74, 1.10, 2.815)], [s * 0.018, 0.012, 0.022]);
    cuboid(`tail-lamp-${s}`, 'tail', s * 0.82 * sx, 1.01 * sy + lift, -2.955 * sz, 0.105 * sx, 0.43 * sy, 0.055);
  }
  const bumper = (s: number, name: string): void => add(name, 'trim', [[2.78, 0.89], [2.93, 0.82], [2.99, 0.70]].map(([z, w]) => [
    [-w * sx, 0.43 * sy + lift, z * sz * s], [w * sx, 0.43 * sy + lift, z * sz * s],
    [(w + 0.025) * sx, 0.68 * sy + lift, z * sz * s], [-(w + 0.025) * sx, 0.68 * sy + lift, z * sz * s],
  ]));
  bumper(1, 'front-bumper');
  bumper(-1, 'rear-bumper');
  cuboid('grille', 'trim', 0, 0.786 * sy + lift, 2.963 * sz, 0.95 * sx, 0.21 * sy, 0.04);
  for (const [i, y] of [0.742, 0.786, 0.830].entries()) {
    cuboid(`grille-bar-${i}`, 'chrome', 0, y * sy + lift, 2.989 * sz, 0.86 * sx, 0.014 * sy, 0.02);
  }
  cuboid('rear-door-seam', 'trim', 0, 1.50 * sy + lift, -2.956 * sz, 0.014, 1.65 * sy, 0.024);
  return parts;
}
