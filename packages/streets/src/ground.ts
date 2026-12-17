import { fail } from '@vim3d/core';

import { chance, colorOf, type Invalid, type Made, made, Mesh, oneOf, type Places, type Props, reader, type Rgb, shade, type Vec3 } from './kit.js';
import { paintOf } from './paint.js';

/** Paint lies this far above what it is painted on, so that the two are never mistaken for each other. */
const lift = 0.012;
/** A flat rectangle lying level at a height, facing up. */
const flat = (mesh: Mesh, x0: number, x1: number, z0: number, z1: number, y: number, color: Rgb): void => {
  if (x1 - x0 > 1e-6 && z1 - z0 > 1e-6) mesh.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], color, [0, 1, 0]);
};

export const curbDefaults = { length: 40, height: 0.15, width: 0.15, gutter: 0.45 };
export const curbColors = { color: '#b3b0a8', gutterColor: '#9a9892' };
/** A curb painted to say who may stop there: red for no one, yellow for loading, white for setting down, green for a short stay, blue for a blue badge. */
export const curbPaints = ['none', 'red', 'yellow', 'white', 'green', 'blue'] as const;

function curbInto(mesh: Mesh, x0: number, x1: number, height: number, width: number, gutter: number, color: Rgb, pan: Rgb): void {
  mesh.box([x0, 0, 0], [x1, height, width], color, false, 'd');
  if (gutter > 0) mesh.box([x0, 0, -gutter], [x1, lift, 0], pan, false, 'db');
}

/** A curb along x: its face to the road at z = 0, its top `height` above the road, and a gutter at its foot. */
export function curbMesh(props: Props, node: string): Made {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const read = reader(props, curbDefaults, invalid);
  const length = read('length', 0.1, 5000), mesh = new Mesh(), paint = oneOf(props, 'paint', curbPaints, 'none', invalid);
  curbInto(mesh, -length / 2, length / 2, read('height', 0.01, 1), read('width', 0.02, 2), read('gutter', 0, 3),
    paint === 'none' ? colorOf(props, 'color', curbColors.color, invalid) : paintOf({ paint }, 'paint', paint, invalid), colorOf(props, 'gutterColor', curbColors.gutterColor, invalid));
  return made(mesh);
}

/** A paving: how its pieces are laid, how large one is (along the walk, then across it), the joint between them, and how far their shade varies. */
export interface PavingKind {
  readonly about: string;
  /** `grid`: in rows and columns. `bond`: each row half a piece along from the last. `courses`: rows of pieces of differing lengths. `herringbone`, `basket`: bricks twice as long as wide. */
  readonly lay: 'grid' | 'bond' | 'courses' | 'herringbone' | 'basket';
  readonly unit: readonly [number, number];
  readonly joint: number;
  readonly vary: number;
  /** Every so many pieces along, a wider joint: where one pour of concrete ends. */
  readonly heavy?: number;
  /** A second colour, for every other piece. */
  readonly alt?: string;
  readonly colors?: Readonly<Record<string, string>>;
}

/** The pavings `geo:sidewalk` knows by name. */
export const pavingKinds: Readonly<Record<string, PavingKind>> = {
  slabs: { about: 'Square slabs of concrete, each a little lighter or darker than the next.', lay: 'grid', unit: [1.2, 1.2], joint: 0.02, vary: 0.1 },
  scored: { about: 'Concrete poured in place and scored into squares, with a wider joint every few squares where one pour ends.', lay: 'grid', unit: [0.9, 0.9], joint: 0.014, vary: 0.05, heavy: 4 },
  plain: { about: 'Brushed concrete in long pours, jointed only where one ends.', lay: 'grid', unit: [3.6, 99], joint: 0.02, vary: 0.07 },
  tinted: { about: 'Scored concrete darkened with lampblack, as in the middle of a city.', lay: 'grid', unit: [0.9, 0.9], joint: 0.014, vary: 0.06, heavy: 4, colors: { color: '#66676a', jointColor: '#3f4042' } },
  brick: { about: 'Brick laid in rows along the walk, each row half a brick along from the last.', lay: 'bond', unit: [0.22, 0.11], joint: 0.008, vary: 0.3, colors: { color: '#8b4b3b', jointColor: '#5e5750' } },
  herringbone: { about: 'Brick laid in a zigzag.', lay: 'herringbone', unit: [0.22, 0.11], joint: 0.008, vary: 0.3, colors: { color: '#8b4b3b', jointColor: '#5e5750' } },
  basket: { about: 'Brick laid in pairs, each pair turned against the next.', lay: 'basket', unit: [0.22, 0.11], joint: 0.008, vary: 0.3, colors: { color: '#94574a', jointColor: '#5e5750' } },
  flags: { about: 'Stone flags in rows, of whatever lengths came from the quarry.', lay: 'courses', unit: [0.9, 0.6], joint: 0.012, vary: 0.2, colors: { color: '#aba593', jointColor: '#6f6b60' } },
  setts: { about: 'Small blocks of granite.', lay: 'bond', unit: [0.18, 0.13], joint: 0.014, vary: 0.34, colors: { color: '#7e7d7b', jointColor: '#474645' } },
  checker: { about: 'Square pavers of two colours by turns.', lay: 'grid', unit: [0.4, 0.4], joint: 0.006, vary: 0.06, alt: '#6c6d70' },
};
/** A walk is never paved with more pieces than this: beyond it they are made larger. */
export const pavingMost = 8000;

export const sidewalkDefaults = { length: 40, width: 3, curb: 0.15, curbWidth: 0.15, gutter: 0.45, slab: 0, joint: -1, strip: 0, pits: 0, pit: 1.2, drive: 3, ramp: 0.9, seed: 0 };
export const sidewalkColors = { color: '#bcb9b0', jointColor: '#77746d', curbColor: '#b3b0a8', gutterColor: '#9a9892', stripColor: '#4f6f37', pitColor: '#3f3024', edgeColor: '#8f8c85' };

/**
 * A sidewalk along x beside a road: a curb with its face at z = 0, and behind it (toward +z) paving in slabs, up
 * to `width` from the curb's face. `strip` is a planted strip between curb and paving; `pits` is how far apart
 * tree pits are cut in the paving; `drives` lists where driveways cross it, each a place along x; `zones` lists
 * lengths of curb that are painted, each `[from, to, paint]`.
 */
export function sidewalkParts(props: Props, node: string): { geometry: Made; trees: Places } {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const read = reader(props, sidewalkDefaults, invalid);
  const length = read('length', 0.5, 5000), width = read('width', 0.5, 50), height = read('curb', 0.01, 1), curbWidth = read('curbWidth', 0.02, 2);
  const gutter = read('gutter', 0, 3), strip = read('strip', 0, 20), pits = read('pits', 0, 500);
  const paving = pavingKinds[oneOf(props, 'paving', Object.keys(pavingKinds), 'slabs', invalid)], slab = read('slab', 0, 20), joint = read('joint', -1, 0.2) < 0 ? paving.joint : read('joint', 0, 0.2);
  const pit = read('pit', 0.3, 5), drive = read('drive', 1, 20), ramp = read('ramp', 0.2, 5), seed = read('seed', -2147483648, 2147483647);
  const tone = (name: keyof typeof sidewalkColors): Rgb => colorOf(props, name, paving.colors?.[name] ?? sidewalkColors[name], invalid);
  const color = tone('color'), lines = tone('jointColor'), curb = tone('curbColor'), pan = tone('gutterColor'), planted = tone('stripColor'), soil = tone('pitColor'), edging = tone('edgeColor');
  const inner = curbWidth + strip;
  if (width - inner < 0.2) return invalid('width must leave room for paving behind the curb and the strip');
  const drives = props.drives ?? [];
  if (!Array.isArray(drives) || !drives.every(at => typeof at === 'number' && Number.isFinite(at))) return invalid('drives must be a list of numbers: where along it each driveway is');
  const x0 = -length / 2, x1 = length / 2, mesh = new Mesh();
  const zones = (props.zones ?? []) as unknown[];
  if (!Array.isArray(zones) || zones.length > 200 || !zones.every(zone => Array.isArray(zone) && zone.length === 3 && typeof zone[0] === 'number' && typeof zone[1] === 'number' && zone[1] > zone[0])) {
    return invalid('zones must be a list of painted lengths of curb, each [from, to, paint], such as [-4, 2, "red"]');
  }
  const painted = (zones as [number, number, unknown][]).map(([from, to, paint]) => ({ from, to, color: paintOf({ paint }, 'paint', 'red', message => invalid('zones: ' + message)) }));
  // A run of curb, painted where a zone lies along it.
  const curbRun = (from: number, to: number, tall: number): void => {
    const cuts = [from, to, ...painted.flatMap(zone => [zone.from, zone.to]).filter(x => x > from && x < to)].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const middle = (cuts[i] + cuts[i + 1]) / 2;
      if (cuts[i + 1] - cuts[i] > 1e-6) curbInto(mesh, cuts[i], cuts[i + 1], tall, curbWidth, gutter, painted.find(zone => middle > zone.from && middle < zone.to)?.color ?? curb, pan);
    }
  };
  // Where driveways cross, in order and not overlapping: the curb drops there and the ground ramps up to the paving.
  const cuts = [...drives as number[]].sort((a, b) => a - b).map(at => [Math.max(x0, at - drive / 2), Math.min(x1, at + drive / 2)] as const).filter(([a, b]) => b - a > 0.2)
    .reduce<(readonly [number, number])[]>((kept, cut) => (kept.length && cut[0] < kept[kept.length - 1][1] + 0.05 ? kept : [...kept, cut]), []);
  // Paving of one rectangle, in pieces laid on a pattern that is the same along the whole walk.
  const band = width - inner, alt = paving.alt === undefined ? undefined : colorOf({}, 'alt', paving.alt, invalid);
  let [long, deep] = paving.unit.map(size => size * (slab > 0 ? slab / paving.unit[0] : 1));
  const crowd = Math.sqrt(length * band / (long * Math.min(deep, band)) / pavingMost);
  if (crowd > 1) { long *= crowd; deep *= crowd; }
  const rows = Math.max(1, Math.round(band / deep)), even = (n: number): boolean => ((n % 2) + 2) % 2 === 0;
  const pave = (a: number, b: number, z0: number): void => {
    if (b - a < 1e-6 || width - z0 < 1e-6) return;
    flat(mesh, a, b, z0, width, height - 0.004, lines);
    const piece = (xa: number, xb: number, za: number, zb: number, i: number, j: number, wider = 0): void =>
      flat(mesh, Math.max(a, xa + joint / 2 + wider), Math.min(b, xb - joint / 2), Math.max(z0, za + joint / 2), Math.min(width, zb - joint / 2), height,
        shade(alt && !even(i + j) ? alt : color, 1 - paving.vary * 0.6 + paving.vary * chance(i, j, seed)));
    if (paving.lay === 'herringbone' || paving.lay === 'basket') {
      // Bricks twice as long as wide, on a grid of squares one brick wide.
      for (let i = Math.floor((a - x0) / deep) - 2; x0 + i * deep < b; i++) {
        for (let j = -2; inner + j * deep < width; j++) {
          const xa = x0 + i * deep, za = inner + j * deep, turn = (((i - j) % 4) + 4) % 4;
          const lying = paving.lay === 'herringbone' ? turn === 0 : even(Math.floor(i / 2) + Math.floor(j / 2)) && even(i);
          const standing = paving.lay === 'herringbone' ? turn === 3 : !even(Math.floor(i / 2) + Math.floor(j / 2)) && even(j);
          if (lying) piece(xa, xa + 2 * deep, za, za + deep, i, j);
          else if (standing) piece(xa, xa + deep, za, za + 2 * deep, i, j);
        }
      }
      return;
    }
    for (let j = 0; j < rows; j++) {
      const za = inner + band * j / rows, zb = inner + band * (j + 1) / rows;
      if (paving.lay === 'courses') {
        // Each row is its own run of lengths, begun before the walk does.
        for (let i = 0, x = x0 - long * chance(j, 71, seed); x < b; i++) {
          const run = long * (0.6 + 0.9 * chance(i, j + 1000, seed));
          if (x + run > a) piece(x, x + run, za, zb, i, j);
          x += run;
        }
        continue;
      }
      const shift = paving.lay === 'bond' && j % 2 ? long / 2 : 0;
      for (let i = Math.floor((a - x0 + shift) / long); x0 + i * long - shift < b; i++) {
        piece(x0 + i * long - shift, x0 + (i + 1) * long - shift, za, zb, i, j, paving.heavy && i % paving.heavy === 0 ? 0.02 : 0);
      }
    }
  };
  const low = 0.025;
  let from = x0;
  for (const [a, b] of [...cuts, [x1, x1] as const]) {
    // An ordinary stretch: curb, strip and paving.
    if (a - from > 1e-6) {
      curbRun(from, a, height);
      if (strip > 0) flat(mesh, from, a, curbWidth, inner, height - 0.02, planted);
      pave(from, a, inner);
    }
    if (b - a > 1e-6) {
      // A driveway: a low curb, a ramp, and cheeks where the ramp meets the walk each side.
      const top = Math.min(width, Math.max(inner, curbWidth + ramp));
      curbInto(mesh, a, b, low, curbWidth, gutter, curb, pan);
      mesh.face([[a, low, curbWidth], [b, low, curbWidth], [b, height, top], [a, height, top]], shade(color, 0.92), [0, 1, 0]);
      for (const [x, way] of [[a, 1], [b, -1]] as const) mesh.face([[x, low, curbWidth], [x, height, curbWidth], [x, height, top]] as Vec3[], shade(color, 0.8), [way, 0, 0]);
      pave(a, b, top);
    }
    from = b;
  }
  mesh.face([[x0, 0, width], [x1, 0, width], [x1, height, width], [x0, height, width]], shade(color, 0.8), [0, 0, 1]);
  for (const [x, way] of [[x0, -1], [x1, 1]] as const) mesh.face([[x, 0, curbWidth], [x, height, curbWidth], [x, height, width], [x, 0, width]], shade(color, 0.8), [way, 0, 0]);
  // Tree pits: squares of soil with an edging, set in the paving just behind the curb, clear of the driveways.
  const trees: Places = { points: [] };
  if (pits > 0) {
    const size = Math.min(pit, width - inner - 0.3), z0 = inner + 0.12;
    for (let x = x0 + pits / 2; x < x1 - size / 2; x += pits) {
      if (size < 0.3 || cuts.some(([a, b]) => x + size / 2 > a - 0.2 && x - size / 2 < b + 0.2)) continue;
      flat(mesh, x - size / 2, x + size / 2, z0, z0 + size, height + 0.008, edging);
      flat(mesh, x - size / 2 + 0.07, x + size / 2 - 0.07, z0 + 0.07, z0 + size - 0.07, height + 0.016, soil);
      trees.points.push({ position: [x, height + 0.016, z0 + size / 2] });
    }
  } else if (strip > 0.5) {
    // With a planted strip the trees stand in it.
    for (let x = x0 + 4; x < x1 - 1; x += 8) if (!cuts.some(([a, b]) => x > a - 0.6 && x < b + 0.6)) trees.points.push({ position: [x, height - 0.02, curbWidth + strip / 2] });
  }
  return { geometry: made(mesh), trees };
}
