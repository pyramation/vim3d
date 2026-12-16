import { fail } from '@vim3d/core';

import { colorOf, type Invalid, isOn, Mesh, oneOf, type PartMesh, type Props, reader, type Rgb, shade, type Vec3 } from './mesh.js';

/**
 * The ornament a painted wooden house front is finished with: brackets, friezes, balusters, columns and patterned
 * shingles. Each is a helper that other parts use, and a part of its own for a grammar's final pieces.
 *
 * All are built in a wall piece's frame: x across it, y up it, z out of the wall.
 */

/**
 * A bracket under a shelf: between `x0` and `x1`, hanging `height` below `top`, standing `out` at its head. Scrolled,
 * it is deep at the head, sweeps in, and curls at the foot; plain, it is two blocks.
 */
export function consoleBracket(mesh: Mesh, x0: number, x1: number, top: number, height: number, out: number, scroll: boolean, color: Rgb): void {
  if (!(x1 - x0 > 1e-9 && height > 1e-9 && out > 1e-9)) return;
  if (!scroll) {
    mesh.box([x0, top - height * 0.55, 0], [x1, top, out], color, false, 'bt');
    mesh.box([x0, top - height, 0], [x1, top - height * 0.55, out * 0.45], color, false, 'bt');
    return;
  }
  const steps = 6, profile: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    profile.push([top - height * t, out * (0.22 + 0.78 * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.3))) + 0.16 * Math.exp(-(((t - 0.86) / 0.1) ** 2)))]);
  }
  for (let i = 0; i < steps; i++) {
    const [ya, za] = profile[i], [yb, zb] = profile[i + 1];
    mesh.face([[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], color, [0, zb - za, ya - yb]);
    mesh.face([[x0, ya, 0], [x0, ya, za], [x0, yb, zb], [x0, yb, 0]], shade(color, 0.9), [-1, 0, 0]);
    mesh.face([[x1, ya, 0], [x1, ya, za], [x1, yb, zb], [x1, yb, 0]], shade(color, 0.9), [1, 0, 0]);
  }
  mesh.face([[x0, top, 0], [x1, top, 0], [x1, top, profile[0][1]], [x0, top, profile[0][1]]], color, [0, 1, 0]);
  mesh.face([[x0, top - height, 0], [x1, top - height, 0], [x1, top - height, profile[steps][1]], [x0, top - height, profile[steps][1]]], color, [0, -1, 0]);
}

export const bracketDefaults = { width: 0.12, height: 0.5, out: 0.35, scroll: 1 };

/** One bracket, filling its piece: as wide and as high as the piece, standing `out`. */
export function bracketMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, bracketDefaults, invalid);
  const w = read('width', 0.005), h = read('height', 0.01), mesh = new Mesh();
  consoleBracket(mesh, 0, w, h, h, read('out', 0.01, 3), isOn(read('scroll')), colorOf(props, 'color', '#f2efe6', invalid));
  return mesh.mesh;
}

export const friezeMotifs = ['plain', 'panels', 'discs', 'swags', 'dentils', 'scallops', 'diamonds'] as const;
type Motif = typeof friezeMotifs[number];

/** A motif repeated along a band from `x0` to `x1` between `y0` and `y1`, standing a little out from depth `z`. */
export function friezeBand(mesh: Mesh, x0: number, x1: number, y0: number, y1: number, motif: Motif, spacing: number, tone: Rgb, z = 0): void {
  const run = x1 - x0, h = y1 - y0;
  if (motif === 'plain' || !(run > 1e-9 && h > 1e-9)) return;
  const count = Math.min(400, Math.max(1, Math.round(run / spacing))), cell = run / count;
  for (let i = 0; i < count; i++) {
    const a = x0 + i * cell, b = a + cell, mid = (a + b) / 2, half = (y0 + y1) / 2;
    if (motif === 'panels') {
      const gap = Math.min(cell * 0.12, 0.08);
      mesh.box([a + gap, y0 + h * 0.12, z], [b - gap, y1 - h * 0.12, z + 0.025], tone, false, 'b');
    } else if (motif === 'dentils') {
      mesh.box([a + cell * 0.25, y0, z], [b - cell * 0.25, y1, z + Math.min(0.06, h * 0.6)], tone, false, 'bt');
    } else if (motif === 'discs') {
      const radius = Math.min(cell, h) * 0.36;
      mesh.disc(mid, half, radius, z + 0.025, 10, tone);
      mesh.disc(mid, half, radius * 0.42, z + 0.04, 8, shade(tone, 1.25));
    } else if (motif === 'diamonds') {
      const rx = Math.min(cell * 0.42, h * 0.5), ry = h * 0.4;
      mesh.face([[mid - rx, half, z + 0.025], [mid, half - ry, z + 0.025], [mid + rx, half, z + 0.025], [mid, half + ry, z + 0.025]], tone, [0, 0, 1]);
    } else if (motif === 'scallops') {
      const radius = Math.min(cell * 0.46, h), corners: Vec3[] = [];
      for (let k = 0; k <= 5; k++) corners.push([mid - radius * Math.cos(Math.PI * k / 5), y1 - radius * Math.sin(Math.PI * k / 5), z + 0.02]);
      mesh.face(corners, tone, [0, 0, 1]);
    } else {
      // A swag: a garland hanging between two knots.
      const thick = Math.min(h * 0.18, 0.09), sag = h * 0.52, steps = 7, line: [number, number][] = [];
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        line.push([a + u * cell, y1 - h * 0.16 - sag * (1 - (2 * u - 1) ** 2) - thick * (1 - Math.abs(2 * u - 1)) * 0.5]);
      }
      for (let k = 0; k < steps; k++) {
        const [ax, ay] = line[k], [bx, by] = line[k + 1], fat = thick * (0.7 + 0.6 * (1 - Math.abs((2 * k + 1) / steps - 1)));
        mesh.face([[ax, ay - fat / 2, z + 0.03], [bx, by - fat / 2, z + 0.03], [bx, by + fat / 2, z + 0.03], [ax, ay + fat / 2, z + 0.03]], tone, [0, 0, 1]);
      }
      // A knot where each garland hangs from, kept inside the band at its two ends.
      const knot = thick * 0.8, within = (x: number) => Math.min(Math.max(x, x0 + knot), x1 - knot);
      mesh.disc(within(a), y1 - h * 0.16, knot, z + 0.04, 8, shade(tone, 1.15));
      if (i === count - 1) mesh.disc(within(b), y1 - h * 0.16, knot, z + 0.04, 8, shade(tone, 1.15));
    }
  }
}

export const friezeDefaults = { width: 4, height: 0.45, spacing: 0.5, mould: 0.06, out: 0.05 };

/** A band across a wall: a moulding above and below, and a motif repeated between them. */
export function friezeMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, friezeDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.01), mould = Math.min(read('mould', 0, 1), h / 3), out = read('out', 0, 1);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const motifColor = props.motifColor === undefined ? shade(color, 0.8) : colorOf(props, 'motifColor', '', invalid);
  const mouldColor = props.mouldColor === undefined ? color : colorOf(props, 'mouldColor', '', invalid);
  const mesh = new Mesh();
  mesh.face([[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], color, [0, 0, 1]);
  if (mould > 0 && out > 0) {
    mesh.box([0, 0, 0], [w, mould, out], mouldColor);
    mesh.box([0, h - mould, 0], [w, h, out * 1.3], mouldColor);
  }
  friezeBand(mesh, 0, w, mould + h * 0.06, h - mould - h * 0.06, oneOf(props, 'motif', friezeMotifs, 'dentils', invalid), read('spacing', 0.02), motifColor);
  return mesh.mesh;
}

export const corniceDefaults = { width: 4, height: 1, out: 0.4, spacing: 0.62, brackets: 1, pairs: 0, scroll: 1, dentils: 1 };

/**
 * A cornice across the top of a wall: a frieze, brackets at even steps (single or in `pairs`, scrolled or plain)
 * with a motif between each two, a row of small blocks, and mouldings that step out to the crown.
 */
export function corniceMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, corniceDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.05), out = read('out', 0, 3), spacing = read('spacing', 0.1);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const accent = tone('accentColor', shade(color, 0.85)), bracketColor = tone('bracketColor', color), dentilColor = tone('dentilColor', color);
  const motif = oneOf(props, 'frieze', friezeMotifs, 'panels', invalid);
  const mesh = new Mesh();
  const frieze = h * 0.58;
  mesh.face([[0, 0, 0], [w, 0, 0], [w, frieze, 0], [0, frieze, 0]], tone('friezeColor', color), [0, 0, 1]);
  mesh.box([0, 0, 0], [w, h * 0.07, 0.05], color);
  // Mouldings, each standing out further than the one below.
  mesh.box([0, frieze, 0], [w, h * 0.7, out * 0.4], color);
  mesh.box([0, h * 0.7, 0], [w, h * 0.86, out], color);
  mesh.box([0, h * 0.86, 0], [w, h, out * 1.12], tone('crownColor', shade(color, 1.04)));
  if (isOn(read('dentils'))) friezeBand(mesh, 0, w, h * 0.62, h * 0.7, 'dentils', 0.16, dentilColor, out * 0.4);
  const count = Math.max(2, Math.round(w / spacing) + 1), thick = Math.min(0.11, w / count / 3);
  const pairs = isOn(read('pairs')), span = pairs ? thick * 2.5 : thick, scroll = isOn(read('scroll'));
  const at = (i: number) => (w - span) * i / (count - 1);
  for (let i = 0; i < count; i++) {
    const x = at(i);
    if (isOn(read('brackets'))) {
      for (const start of pairs ? [x, x + thick * 1.5] : [x]) consoleBracket(mesh, start, start + thick, h * 0.7, h * 0.58, out * 0.85, scroll, bracketColor);
    }
    if (i < count - 1 && motif !== 'dentils') {
      const gap = (at(i + 1) - x - span) * (motif === 'panels' ? 0.02 : 0);
      friezeBand(mesh, x + span + gap, at(i + 1) - gap, h * 0.15, frieze - h * 0.07, motif, w, accent);
    }
  }
  return mesh.mesh;
}

export const balusterKinds = ['turned', 'square', 'spindle'] as const;
type Baluster = typeof balusterKinds[number];
const turned: readonly (readonly [number, number])[] = [[0, 0.62], [0.12, 0.62], [0.3, 1], [0.56, 0.4], [0.86, 0.5], [1, 0.62]];
const spindle: readonly (readonly [number, number])[] = [[0, 0.5], [0.44, 0.5], [0.5, 0.95], [0.56, 0.5], [1, 0.5]];

/**
 * A run of balusters between two rails, from foot `a` to foot `b`, which may be at different heights (as beside
 * steps): the balusters stand upright and the rails follow the slope.
 */
export function balusterRun(
  mesh: Mesh, a: Vec3, b: Vec3, height: number, spacing: number, kind: Baluster, thick: number, rail: number, color: Rgb, railColor: Rgb,
): void {
  const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (run < 1e-6 || !(height > rail * 2.2)) return;
  const low = 0.05 + rail * 0.7, high = height - rail;
  mesh.beam([a[0], a[1] + 0.05, a[2]], [b[0], b[1] + 0.05, b[2]], thick * 1.2, rail * 0.7, railColor);
  mesh.beam([a[0], a[1] + high, a[2]], [b[0], b[1] + high, b[2]], thick * 1.7, rail, railColor);
  const count = Math.min(200, Math.max(1, Math.round(run / spacing)));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t, r = thick / 2;
    if (kind === 'square') mesh.box([x - r * 0.7, y + low, z - r * 0.7], [x + r * 0.7, y + high, z + r * 0.7], color);
    else mesh.lathe(x, z, (kind === 'turned' ? turned : spindle).map(([u, k]) => [y + low + (high - low) * u, r * k] as const), kind === 'turned' ? 5 : 4, color);
  }
}

/** A post at the end of a rail: a square shaft, a cap, a ball on it, and a panel on its face. */
export function newelPost(mesh: Mesh, x: number, y: number, z: number, size: number, height: number, color: Rgb, cap: Rgb, panel?: Rgb): void {
  const s = size / 2;
  mesh.box([x - s, y, z - s], [x + s, y + height, z + s], color);
  mesh.box([x - s - 0.04, y + height, z - s - 0.04], [x + s + 0.04, y + height + 0.06, z + s + 0.04], cap);
  mesh.lathe(x, z, [[y + height + 0.06, s * 0.45], [y + height + 0.1, s * 0.45], [y + height + 0.16, s * 0.95], [y + height + 0.26, s * 0.95], [y + height + 0.34, 0]], 6, cap);
  if (panel) {
    mesh.face([[x - s * 0.55, y + height * 0.2, z + s + 0.006], [x + s * 0.55, y + height * 0.2, z + s + 0.006], [x + s * 0.55, y + height * 0.82, z + s + 0.006], [x - s * 0.55, y + height * 0.82, z + s + 0.006]], panel, [0, 0, 1]);
  }
}

export const balustradeDefaults = { width: 2, height: 0.95, spacing: 0.14, baluster: 0.08, rail: 0.07, posts: 0.16, out: 0 };

/** A balustrade across its piece: a post each end (`posts` their size, 0 for none) and balusters between rails. */
export function balustradeMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, balustradeDefaults, invalid);
  const w = read('width', 0.05), h = read('height', 0.2), posts = Math.min(read('posts', 0, 1), w / 3), z = read('out', -5, 5);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const railColor = props.railColor === undefined ? color : colorOf(props, 'railColor', '', invalid);
  const postColor = props.postColor === undefined ? railColor : colorOf(props, 'postColor', '', invalid);
  const mesh = new Mesh();
  balusterRun(mesh, [posts, 0, z], [w - posts, 0, z], h, read('spacing', 0.03), oneOf(props, 'kind', balusterKinds, 'turned', invalid), read('baluster', 0.01, 0.5), read('rail', 0.01, 0.5), color, railColor);
  if (posts > 0) {
    for (const x of [posts / 2, w - posts / 2]) {
      newelPost(mesh, x, 0, z, posts, h + 0.08, postColor, railColor, props.accentColor === undefined ? undefined : colorOf(props, 'accentColor', '', invalid));
    }
  }
  return mesh.mesh;
}

export const fenceDefaults = { width: 6, height: 1.1, posts: 0.1, bay: 2.4, picket: 0.09, spacing: 0.07, gate: 0 };
export const fenceKinds = ['picket', 'board', 'rail', 'iron'] as const;

/**
 * A fence along its piece, standing on the ground: posts no more than `bay` apart, and between them pickets with
 * pointed tops, boards edge to edge under a cap, three rails, or iron bars with spear points. `gate` is the width
 * of a gate in the middle, between two taller posts: a framed leaf of the same kind with a brace across it.
 */
export function fenceMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, fenceDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.2, 6), kind = oneOf(props, 'kind', fenceKinds, 'picket', invalid), iron = kind === 'iron';
  const post = Math.min(read('posts', 0.02, 0.6), w / 4) * (iron ? 0.6 : 1), bay = read('bay', 0.5, 20);
  const wide = read('picket', 0.01, 0.6), space = read('spacing', 0, 1);
  const color = colorOf(props, 'color', iron ? '#1e2022' : '#f2efe6', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const postColor = tone('postColor', color), gateColor = tone('gateColor', color);
  const mesh = new Mesh();
  const half = post / 2, gate = Math.min(read('gate', 0, 10), w - 4 * post - 0.2);
  /** The infill between two posts, from `a` to `b` along the fence, its top at `top`. */
  const fill = (a: number, b: number, top: number, paint: Rgb) => {
    const run = b - a;
    if (run < 0.05) return;
    if (kind === 'rail') {
      for (const share of [0.3, 0.6, 0.9]) mesh.box([a, top * share - 0.05, -0.02], [b, top * share + 0.05, 0.02], paint);
      return;
    }
    // Two rails behind the uprights, and the uprights across them.
    const thin = iron ? 0.012 : 0.018, bar = iron ? 0.02 : wide, gap = kind === 'board' ? 0.004 : iron ? Math.max(space, 0.09) : space;
    for (const y of iron ? [0.12, top - 0.16] : [top * 0.22, top * 0.72]) mesh.box([a, y - 0.035, iron ? -0.012 : -thin - 0.04], [b, y + 0.035, iron ? 0.012 : -thin], kind === 'board' ? shade(paint, 0.85) : paint);
    const count = Math.max(1, Math.floor((run + gap) / (bar + gap))), step = run / count;
    for (let k = 0; k < count; k++) {
      const x0 = a + k * step + (step - bar) / 2, x1 = x0 + bar, mid = (x0 + x1) / 2, shadeOf = kind === 'board' && k % 2 ? shade(paint, 0.94) : paint;
      if (iron) {
        mesh.box([x0, 0.04, -bar / 2], [x1, top - 0.02, bar / 2], paint);
        mesh.lathe(mid, 0, [[top - 0.02, bar * 0.6], [top + 0.03, bar * 1.3], [top + 0.13, 0]], 4, paint);
      } else if (kind === 'board') {
        mesh.box([x0, 0.03, -thin], [x1, top - 0.04, thin], shadeOf);
      } else {
        // A picket: square to its shoulders, then a point.
        const shoulder = top - Math.min(bar * 0.9, top * 0.2);
        mesh.box([x0, 0.05, -thin], [x1, shoulder, thin], paint, false, 't');
        mesh.face([[x0, shoulder, thin], [x1, shoulder, thin], [mid, top, thin]], paint, [0, 0, 1]);
        mesh.face([[x0, shoulder, -thin], [x1, shoulder, -thin], [mid, top, -thin]], paint, [0, 0, -1]);
        mesh.face([[x0, shoulder, -thin], [x0, shoulder, thin], [mid, top, thin], [mid, top, -thin]], paint, [-1, 1, 0]);
        mesh.face([[x1, shoulder, -thin], [x1, shoulder, thin], [mid, top, thin], [mid, top, -thin]], paint, [1, 1, 0]);
      }
    }
    if (kind === 'board') mesh.box([a, top - 0.04, -0.045], [b, top, 0.045], shade(paint, 0.9));
  };
  const stand = (x: number, top: number) => {
    mesh.box([x - half, 0, -half], [x + half, top, half], postColor);
    if (iron) mesh.lathe(x, 0, [[top, half * 0.6], [top + 0.05, half], [top + 0.12, half], [top + 0.2, 0]], 6, postColor);
    else mesh.box([Math.max(0, x - half - 0.015), top, -half - 0.015], [Math.min(w, x + half + 0.015), top + 0.03, half + 0.015], shade(postColor, 0.9));
  };
  // The stretches of fence: one, or one each side of the gate.
  const open: [number, number] | undefined = gate >= 0.4 ? [(w - gate) / 2, (w + gate) / 2] : undefined;
  const stretch = (from: number, to: number) => {
    const bays = Math.max(1, Math.ceil((to - from - post) / bay));
    for (let k = 0; k <= bays; k++) {
      const x = from + half + (to - from - post) * k / bays;
      if (!(open && (Math.abs(x - half - open[1]) < 1e-9 || Math.abs(x + half - open[0]) < 1e-9))) stand(x, h + 0.06);
      if (k < bays) fill(x + half, from + half + (to - from - post) * (k + 1) / bays - half, h, color);
    }
  };
  if (!open) { stretch(0, w); return mesh.mesh; }
  stretch(0, open[0]);
  stretch(open[1], w);
  // The gate: two taller posts, and a leaf hung between them clear of the ground, framed and braced.
  for (const x of [open[0] - half, open[1] + half]) stand(x, h + 0.22);
  const a = open[0] + 0.02, b = open[1] - 0.02;
  fill(a, b, h, gateColor);
  if (!iron) {
    const low = h * 0.22, high = h * 0.72, length = Math.hypot(b - a, high - low), along: Vec3 = [(b - a) / length, (high - low) / length, 0];
    const brace: Vec3[] = [[a, low - 0.035, -0.06], [a + along[1] * 0.07, low + 0.035, -0.06], [b, high + 0.035, -0.06], [b - along[1] * 0.07, high - 0.035, -0.06]];
    for (const way of [-1, 1]) mesh.face(brace, shade(gateColor, 0.85), [0, 0, way]);
  } else mesh.box([a, h * 0.5 - 0.02, -0.012], [b, h * 0.5 + 0.02, 0.012], gateColor);
  // A latch on the side that opens.
  mesh.box([b - 0.1, h * 0.72 - 0.03, 0.02], [b - 0.02, h * 0.72 + 0.03, 0.05], shade(postColor, 0.35));
  return mesh.mesh;
}

export const capitals = ['plain', 'doric', 'ionic', 'corinthian'] as const;
export type Capital = typeof capitals[number];

/** A round column about the upright line through (`cx`, `cz`), from `y0` to `y1`: a base, a shaft that narrows, and a capital. */
export function roundColumn(
  mesh: Mesh, cx: number, cz: number, y0: number, y1: number, radius: number,
  { sides = 12, flutes = false, taper = 0.86, capital = 'doric' as Capital, color, capitalColor = color }: { sides?: number; flutes?: boolean; taper?: number; capital?: Capital; color: Rgb; capitalColor?: Rgb },
): void {
  const h = y1 - y0;
  if (!(h > 1e-6 && radius > 1e-6)) return;
  const around = flutes ? Math.max(16, sides + sides % 2) : sides;
  const base = Math.min(radius * 0.9, h * 0.08), head = Math.min(radius * (capital === 'corinthian' ? 2.4 : capital === 'plain' ? 0.6 : 1.2), h * 0.2);
  const top = y1 - head, narrow = radius * taper, wide = 1.36;
  mesh.box([cx - radius * wide, y0, cz - radius * wide], [cx + radius * wide, y0 + base * 0.45, cz + radius * wide], color);
  mesh.lathe(cx, cz, [[y0 + base * 0.45, radius * 1.28], [y0 + base * 0.8, radius * 1.28], [y0 + base, radius]], around, color);
  // The shaft is upright for a third of its height, then narrows: flutes are stripes of shade.
  mesh.lathe(cx, cz, [[y0 + base, radius], [y0 + base + (top - y0 - base) / 3, radius], [top, narrow]], around, flutes ? side => (side % 2 ? shade(color, 0.7) : color) : color);
  const slab = (low: number, high: number, half: number, tone: Rgb) => mesh.box([cx - half, low, cz - half], [cx + half, high, cz + half], tone);
  if (capital === 'corinthian') {
    // Two rows of leaves under a flared bell.
    mesh.lathe(cx, cz, [[top, narrow], [top + head * 0.3, narrow * 1.3], [top + head * 0.33, narrow * 1.02], [top + head * 0.6, narrow * 1.45], [top + head * 0.63, narrow * 1.1], [top + head * 0.86, narrow * 1.62]], around, capitalColor);
    slab(top + head * 0.86, y1, narrow * 1.7, capitalColor);
  } else if (capital === 'ionic') {
    mesh.lathe(cx, cz, [[top, narrow], [top + head * 0.25, narrow * 1.15]], around, capitalColor);
    // A scroll each side, under the slab.
    for (const side of [-1, 1]) {
      mesh.box([cx + side * narrow * 1.55 - narrow * 0.42, top - head * 0.15, cz - narrow * 1.12], [cx + side * narrow * 1.55 + narrow * 0.42, top + head * 0.72, cz + narrow * 1.12], capitalColor);
    }
    mesh.box([cx - narrow * 1.6, top + head * 0.25, cz - narrow * 1.05], [cx + narrow * 1.6, top + head * 0.72, cz + narrow * 1.05], capitalColor);
    slab(top + head * 0.72, y1, narrow * 1.5, capitalColor);
  } else {
    mesh.lathe(cx, cz, [[top, narrow], [top + head * 0.5, narrow * (capital === 'plain' ? 1.15 : 1.4)]], around, capitalColor);
    slab(top + head * 0.5, y1, narrow * (capital === 'plain' ? 1.25 : 1.5), capitalColor);
  }
}

export const columnDefaults = { width: 0.4, height: 3, sides: 12, flutes: 0, taper: 0.86 };

/** A round column standing in the middle of its piece, just in front of the wall, or `out` from it. */
export function columnMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, columnDefaults, invalid);
  const w = read('width', 0.02), h = read('height', 0.1), radius = w / 2 / 1.36;
  const out = props.out === undefined ? radius * 1.36 : reader(props, { out: 0 }, invalid)('out', -5, 5);
  const color = colorOf(props, 'color', '#f2efe6', invalid), mesh = new Mesh();
  roundColumn(mesh, w / 2, out, 0, h, radius, {
    sides: Math.round(read('sides', 3, 48)), flutes: isOn(read('flutes')), taper: read('taper', 0.3, 1), capital: oneOf(props, 'capital', capitals, 'doric', invalid),
    color, capitalColor: props.capitalColor === undefined ? color : colorOf(props, 'capitalColor', '', invalid),
  });
  return mesh.mesh;
}

export const shinglePatterns = ['fishscale', 'diamond', 'square', 'sawtooth', 'hexagon'] as const;
export type ShinglePattern = typeof shinglePatterns[number];

/**
 * Rows of shaped shingles over a rectangle at depth `z`, each row half a shingle along from the one below, odd rows
 * in `alt`. `inside`, when given, leaves out any shingle that would cross the edge of a shape, as in a gable.
 */
export function shingleField(
  mesh: Mesh, x0: number, x1: number, y0: number, y1: number, pattern: ShinglePattern, size: number, color: Rgb, alt: Rgb, z: number,
  inside?: (x: number, y: number) => boolean,
): void {
  if (!(x1 - x0 > 1e-9 && y1 - y0 > 1e-9)) return;
  // Never more than about 5,000 shingles: over a big wall they are made bigger.
  const scale = Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / (size * size * 0.72) / 5000));
  const rows = Math.max(1, Math.round((y1 - y0) / (size * scale * 0.72))), rise = (y1 - y0) / rows;
  const columns = Math.max(1, Math.round((x1 - x0) / (size * scale))), step = (x1 - x0) / columns, gap = step * 0.05;
  for (let row = 0; row < rows; row++) {
    const y = y0 + row * rise, top = y + rise, shift = row % 2 ? step / 2 : 0, tone = row % 2 ? alt : color;
    for (let column = shift ? -1 : 0; column < columns; column++) {
      const a = Math.max(x0, x0 + column * step + shift) + gap, b = Math.min(x1, x0 + (column + 1) * step + shift) - gap, mid = (a + b) / 2;
      if (b - a < step * 0.25) continue;
      if (inside && !(inside(a, top) && inside(b, top) && inside(a, y) && inside(b, y))) continue;
      const butt: [number, number][] = [];
      if (pattern === 'fishscale') {
        const ry = Math.min(rise * 0.7, (b - a) / 2);
        for (let k = 0; k <= 4; k++) butt.push([mid - (b - a) / 2 * Math.cos(Math.PI * k / 4), y + ry - ry * Math.sin(Math.PI * k / 4)]);
      } else if (pattern === 'diamond') butt.push([a, y + rise * 0.55], [mid, y], [b, y + rise * 0.55]);
      else if (pattern === 'sawtooth') butt.push([a, y], [b, y + rise * 0.6]);
      else if (pattern === 'hexagon') butt.push([a, y + rise * 0.35], [a + (b - a) * 0.28, y], [b - (b - a) * 0.28, y], [b, y + rise * 0.35]);
      else butt.push([a, y + rise * 0.1], [b, y + rise * 0.1]);
      mesh.face([[a, top, z], ...butt.map(([px, py]): Vec3 => [px, py, z]), [b, top, z]], tone, [0, 0, 1]);
    }
  }
}

export const shinglesDefaults = { width: 3, height: 1, size: 0.16 };

/** A wall of patterned shingles: fish scales, diamonds, squares, saw teeth or hexagons. */
export function shinglesMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, shinglesDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.01), color = colorOf(props, 'color', '#b5533c', invalid);
  const alt = props.altColor === undefined ? color : colorOf(props, 'altColor', '', invalid);
  const line = props.lineColor === undefined ? shade(color, 0.5) : colorOf(props, 'lineColor', '', invalid);
  const mesh = new Mesh();
  mesh.face([[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], line, [0, 0, 1]);
  shingleField(mesh, 0, w, 0, h, oneOf(props, 'pattern', shinglePatterns, 'fishscale', invalid), read('size', 0.03), color, alt, 0.012);
  return mesh.mesh;
}
