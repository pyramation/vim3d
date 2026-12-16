import { fail } from '@vim3d/core';

import type { PartKind } from './furniture.js';
import { colorOf, type Invalid, type Made, made, Mesh, type Props, reader, type Rgb, type Vec3 } from './kit.js';

/** A place on the ground: x and z. */
export type Flat = readonly [number, number];

/**
 * How far above the road each thing lies, so that no two are ever mistaken for each other: a mend in the asphalt,
 * then a lane painted all over, then lines and signs, then iron covers.
 */
export const layer = { wear: 0.004, fill: 0.008, line: 0.012, cover: 0.016 };

/** Paints by name. A colour of paint can be given as one of these or as any colour. */
export const paints: Readonly<Record<string, string>> = { white: '#e4e2d8', yellow: '#d6ad36', green: '#4f9a4c', red: '#a53a2d', blue: '#2b63a8', black: '#1b1c1e' };

/** A colour of paint: one by name, or any colour. */
export function paintOf(props: Props, name: string, otherwise: string, invalid: Invalid): Rgb {
  const value = props[name] ?? otherwise;
  if (typeof value !== 'string' || !(Object.hasOwn(paints, value) || /^#[0-9a-fA-F]{6}$/.test(value))) {
    return invalid(`${name} must be a paint (${Object.keys(paints).join(', ')}) or a colour such as "#a0522d"`);
  }
  const hex = paints[value] ?? value;
  return colorOf({ [name]: hex }, name, hex, invalid);
}

/** A line of points made ready to be followed at a distance to one side: its spans, their lengths, and a place on each. */
function framed(points: readonly Flat[]) {
  const path = points.filter((point, i) => i === 0 || Math.hypot(point[0] - points[i - 1][0], point[1] - points[i - 1][1]) > 1e-9);
  const closed = path.length > 3 && Math.hypot(path[0][0] - path[path.length - 1][0], path[0][1] - path[path.length - 1][1]) < 1e-9;
  if (closed) path.pop();
  const count = path.length, spans = closed ? count : count - 1;
  const lengths: number[] = [], sides: Flat[] = [];
  for (let i = 0; i < spans; i++) {
    const a = path[i], b = path[(i + 1) % count], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(length);
    sides.push([-(b[1] - a[1]) / length, (b[0] - a[0]) / length]);
  }
  // At a corner the distance is kept: the line beside it runs out along the line that halves the corner.
  const mitres = path.map((_, i): Flat => {
    if (spans < 1) return [0, 0];
    const before = sides[closed ? (i - 1 + spans) % spans : Math.max(0, i - 1)], after = sides[closed ? i : Math.min(spans - 1, i)];
    const sum = [before[0] + after[0], before[1] + after[1]], size = Math.hypot(sum[0], sum[1]);
    if (size < 1e-6) return after;
    const scale = 1 / Math.max(0.35, (sum[0] * after[0] + sum[1] * after[1]) / size) / size;
    return [sum[0] * scale, sum[1] * scale];
  });
  /** The place a share `t` of the way along span `i`, a distance `d` to the right. */
  const at = (i: number, t: number, d: number): Flat => {
    const a = path[i], b = path[(i + 1) % count], m = mitres[i], n = mitres[(i + 1) % count];
    return [a[0] + (b[0] - a[0]) * t + (m[0] + (n[0] - m[0]) * t) * d, a[1] + (b[1] - a[1]) * t + (m[1] + (n[1] - m[1]) * t) * d];
  };
  return { path, closed, spans, lengths, at };
}

/** The line that runs beside a line of points, a distance to its right (toward +z for a line that runs along +x). */
export function aside(points: readonly Flat[], distance: number): Flat[] {
  const { closed, spans, at } = framed(points);
  if (spans < 1) return [...points];
  const beside = Array.from({ length: spans }, (_, i) => at(i, 0, distance));
  return closed ? [...beside, beside[0]] : [...beside, at(spans - 1, 1, distance)];
}

/**
 * A band of paint along a line of points on the ground: `width` wide, its middle `offset` to the right of the line
 * (toward +z for a line that runs along +x), at height `y`. `dash` breaks it: so much painted, so much bare, and
 * where the first dash starts. A line whose last point is its first goes all the way round.
 */
export function stroke(mesh: Mesh, points: readonly Flat[], offset: number, width: number, color: Rgb, y: number, dash?: readonly [number, number, number?]): void {
  const { spans, lengths, at: place } = framed(points);
  if (spans < 1 || !(width > 0)) return;
  const at = (i: number, t: number, d: number): [number, number, number] => { const [x, z] = place(i, t, d); return [x, y, z]; };
  const band = (i: number, t0: number, t1: number): void =>
    mesh.face([at(i, t0, offset - width / 2), at(i, t1, offset - width / 2), at(i, t1, offset + width / 2), at(i, t0, offset + width / 2)], color, [0, 1, 0]);
  let run = 0;
  for (let i = 0; i < spans; i++) {
    const length = lengths[i];
    if (!dash) band(i, 0, 1);
    else {
      const [on, off, start = off / 2] = dash, period = on + off;
      for (let k = Math.floor((run - start) / period); start + k * period < run + length; k++) {
        const a = Math.max(run, start + k * period), b = Math.min(run + length, start + k * period + on);
        if (b - a > 1e-6) band(i, (a - run) / length, (b - run) / length);
      }
    }
    run += length;
  }
}

/** A kind of painted line: its stripes side by side, each so many line-widths to the right of the middle, whole or dashed. */
export interface LineKind extends PartKind { readonly stripes: readonly { readonly at: number; readonly dashed?: boolean }[] }

const lineNumbers = { length: 24, width: 0.12, dash: 3, gap: 6 };
/** The lines `geo:line` and a road know by name. Any of them in any paint. */
export const lineKinds: Readonly<Record<string, LineKind>> = {
  solid: { about: 'One unbroken line: not to be crossed.', numbers: lineNumbers, stripes: [{ at: 0 }] },
  dashed: { about: 'Dashes: lanes that may be changed, or a middle that may be passed over.', numbers: lineNumbers, stripes: [{ at: 0, dashed: true }] },
  dotted: { about: 'Short dashes close together: a lane carried on across a junction or into a turn.', numbers: { ...lineNumbers, dash: 0.6, gap: 1.2 }, stripes: [{ at: 0, dashed: true }] },
  double: { about: 'Two unbroken lines: no passing either way.', numbers: lineNumbers, stripes: [{ at: -1 }, { at: 1 }] },
  'solid-dashed': { about: 'An unbroken line with dashes beside it on the right: only traffic on the dashed side may cross.', numbers: lineNumbers, stripes: [{ at: -1 }, { at: 1, dashed: true }] },
  'dashed-solid': { about: 'The same the other way about: the dashes on the left.', numbers: lineNumbers, stripes: [{ at: -1, dashed: true }, { at: 1 }] },
  'double-dashed': { about: 'Two lines of dashes: the edge of a lane whose direction changes through the day.', numbers: lineNumbers, stripes: [{ at: -1, dashed: true }, { at: 1, dashed: true }] },
  wide: { about: 'One broad unbroken line: the edge of a bus lane or a bike lane.', numbers: { ...lineNumbers, width: 0.24 }, stripes: [{ at: 0 }] },
};
export const lineColors = { color: 'white' };

/** A line of a kind painted along a line of points. */
export function paintLine(mesh: Mesh, path: readonly Flat[], kind: LineKind, width: number, dash: number, gap: number, color: Rgb, y = layer.line): void {
  for (const stripe of kind.stripes) stroke(mesh, path, stripe.at * width, width, color, y, stripe.dashed ? [dash, gap] : undefined);
}

/** A list of places on the ground, as a scene gives it. */
export function flats(value: unknown, name: string, least: number, most: number, invalid: Invalid): Flat[] {
  if (!Array.isArray(value) || value.length < least || value.length > most
    || !value.every(point => Array.isArray(point) && point.length === 2 && point.every(part => typeof part === 'number' && Number.isFinite(part)))) {
    return invalid(`${name} must be a list of ${least} to ${most} places, each [x, z]`);
  }
  return value as Flat[];
}

/** `geo:line`: a painted line of a kind, along x from end to end of its `length`, or along a `path` of places. */
export function lineMesh(props: Props, node: string): Made {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const name = props.kind ?? 'solid';
  if (typeof name !== 'string' || !Object.hasOwn(lineKinds, name)) return invalid('kind must be one of ' + Object.keys(lineKinds).join(', '));
  const kind = lineKinds[name], read = reader(props, kind.numbers, invalid);
  const length = read('length', 0.1, 5000), width = read('width', 0.01, 2), dash = read('dash', 0.05, 100), gap = read('gap', 0.05, 100);
  const path = props.path === undefined ? [[-length / 2, 0], [length / 2, 0]] as Flat[] : flats(props.path, 'path', 2, 512, invalid);
  const mesh = new Mesh();
  paintLine(mesh, path, kind, width, dash, gap, paintOf(props, 'color', lineColors.color, invalid));
  return made(mesh);
}

/**
 * Letters for painting on a road or a sign: each a few strokes on a grid 4 wide and 6 tall, written as pairs of
 * digits (across, then up), with a space between one stroke and the next.
 */
const glyphs: Readonly<Record<string, string>> = {
  A: '000416364440 0242', B: '00063645443303 3342413000', C: '4536160501103041', D: '00063645413000', E: '46060040 0333', F: '460600 0333',
  G: '45361605011030414323', H: '0006 4046 0343', I: '0006', J: '4641301001', K: '0006 4603 0340', L: '060040', M: '0006234640', N: '00064046',
  O: '100105163645413010', P: '00063645443303', Q: '100105163645413010 2240', R: '00063645443303 2340', S: '453616050413334241301001', T: '0646 2620',
  U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040',
  0: '100105163645413010', 1: '052620', 2: '05163645440040', 3: '05163645443323 3342413010 1001', 4: '360242 3630', 5: '460603334241301001',
  6: '4536160501103041423303', 7: '064610', 8: '1304051636454433130201103041423313', 9: '0110304145361605041343', '-': '0333',
};
const glyphWidths: Readonly<Record<string, number>> = { I: 0, 1: 2, '-': 3, ' ': 2 };

/** The strokes of a line of lettering, on the grid, and how wide the whole is. Letters it does not have are left as gaps. */
export function lettering(text: string): { strokes: Flat[][]; wide: number } {
  const strokes: Flat[][] = [];
  let wide = 0;
  for (const letter of text.toUpperCase()) {
    if (wide > 0) wide += 1.5;
    for (const run of (glyphs[letter] ?? '').split(' ').filter(Boolean)) {
      strokes.push(Array.from({ length: run.length / 2 }, (_, i): Flat => [wide + Number(run[i * 2]), Number(run[i * 2 + 1])]));
    }
    wide += glyphWidths[letter] ?? 4;
  }
  return { strokes, wide };
}

const plus = (a: Vec3, b: Vec3, by: number): Vec3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];

/**
 * Lettering on a flat face: lines of it one under another about a middle, each letter `tall`, made narrower where a
 * line would be wider than `most`. `right` and `up` are the directions of the face; it is read from the side they
 * turn toward. A `/` in the text starts a new line.
 */
export function written(mesh: Mesh, text: string, middle: Vec3, right: Vec3, up: Vec3, tall: number, color: Rgb, most = Infinity, weight = 0.15): void {
  const lines = text.split('/').map(line => line.trim()), pitch = tall * 1.45;
  const toward: Vec3 = [right[1] * up[2] - right[2] * up[1] + 0, right[2] * up[0] - right[0] * up[2] + 0, right[0] * up[1] - right[1] * up[0] + 0];
  lines.forEach((line, row) => {
    const { strokes, wide } = lettering(line);
    if (!strokes.length) return;
    const unit = tall / 6, across = wide > 0 ? Math.min(unit, most / wide) : unit, half = tall * weight / 2;
    const foot = (lines.length - 1) / 2 * pitch - row * pitch - tall / 2;
    const at = ([x, y]: readonly number[], dx = 0, dy = 0): Vec3 => plus(plus(middle, right, (x - wide / 2) * across + dx), up, foot + y * unit + dy);
    for (const run of strokes) {
      for (let i = 0; i < run.length - 1; i++) {
        const a = run[i], b = run[i + 1], x = (b[0] - a[0]) * across, y = (b[1] - a[1]) * unit, size = Math.hypot(x, y);
        if (!(size > 0)) continue;
        // Each stroke is a little longer than its line, so that two that meet at a corner close it.
        const ux = x / size * half, uy = y / size * half;
        mesh.face([at(a, -ux + uy, -uy - ux), at(b, ux + uy, uy - ux), at(b, ux - uy, uy + ux), at(a, -ux - uy, -uy + ux)], color, toward);
      }
    }
  });
}

/**
 * A kind of sign painted on a road. Its shapes are given in a box: the first number runs from 0 at the foot to 1
 * at the head, the way traffic travels, and the second from -0.5 at the left to 0.5 at the right.
 */
export interface MarkingKind extends PartKind {
  /** Filled shapes, each a ring of corners with no dents. */
  readonly shapes?: readonly (readonly Flat[])[];
  /** Lines of paint, each a run of places and its width as a share of the whole width. */
  readonly strokes?: readonly { readonly path: readonly Flat[]; readonly width: number }[];
  /** Shapes repeated side by side, every so far `across` the width or `along` the length: each in a box of its own. */
  readonly cells?: { readonly every: number; readonly way: 'across' | 'along'; readonly shapes: readonly (readonly Flat[])[] };
  /** Lettering: each word on a row of its own, the first nearest the reader. */
  readonly text?: string;
}

const rect = (a0: number, a1: number, c0: number, c1: number): Flat[] => [[a0, c0], [a1, c0], [a1, c1], [a0, c1]];
const ring = (a: number, c: number, along: number, across: number, steps = 14): Flat[] =>
  Array.from({ length: steps + 1 }, (_, i): Flat => [a + Math.sin(i % steps / steps * 2 * Math.PI) * along, c + Math.cos(i % steps / steps * 2 * Math.PI) * across]);
/** Shapes squeezed into part of the box, from one height to another. */
const within = <T extends readonly Flat[]>(shapes: readonly T[], a0: number, a1: number): Flat[][] => shapes.map(shape => shape.map(([a, c]): Flat => [a0 + a * (a1 - a0), c]));

const arrow = [rect(0, 0.62, -0.13, 0.13), [[0.58, -0.5], [1, 0], [0.58, 0.5]] as Flat[]];
const bent = (side: number): Flat[][] => [rect(0, 0.72, -side * 0.42, -side * 0.18), rect(0.5, 0.72, -side * 0.18, side * 0.08), [[0.34, side * 0.08], [0.61, side * 0.5], [0.88, side * 0.08]]];
const both = (side: number): Flat[][] => [
  rect(0, 0.7, -side * 0.34, -side * 0.14), [[0.66, -side * 0.5], [1, -side * 0.24], [0.66, side * 0.02]],
  rect(0.3, 0.44, -side * 0.14, side * 0.16), [[0.2, side * 0.16], [0.37, side * 0.5], [0.54, side * 0.16]],
];
const bicycle: { path: Flat[]; width: number }[] = [
  { path: ring(0.25, -0.28, 0.23, 0.19), width: 0.06 }, { path: ring(0.25, 0.28, 0.23, 0.19), width: 0.06 },
  { path: [[0.25, -0.28], [0.25, -0.02], [0.57, -0.11], [0.25, -0.28]], width: 0.06 }, { path: [[0.57, -0.11], [0.6, 0.16], [0.25, -0.02]], width: 0.06 },
  { path: [[0.25, 0.28], [0.6, 0.16], [0.72, 0.12], [0.72, 0.02]], width: 0.06 }, { path: [[0.57, -0.11], [0.67, -0.14]], width: 0.06 }, { path: [[0.67, -0.23], [0.67, -0.05]], width: 0.08 },
];
const squeezed = (strokes: typeof bicycle, a0: number, a1: number): typeof bicycle => strokes.map(one => ({ path: within([one.path], a0, a1)[0], width: one.width }));

/** The signs `geo:marking` paints on a road. Each is drawn for traffic that travels along +x. */
export const markingKinds: Readonly<Record<string, MarkingKind>> = {
  arrow: { about: 'An arrow: straight on.', numbers: { length: 2.6, width: 0.8 }, shapes: arrow },
  left: { about: 'An arrow that turns left.', numbers: { length: 2.6, width: 1.3 }, shapes: bent(1).map(shape => shape.map(([a, c]): Flat => [a, -c])) },
  right: { about: 'An arrow that turns right.', numbers: { length: 2.6, width: 1.3 }, shapes: bent(1) },
  'left-straight': { about: 'An arrow for a lane that goes straight on or turns left.', numbers: { length: 2.8, width: 1.5 }, shapes: both(-1) },
  'straight-right': { about: 'An arrow for a lane that goes straight on or turns right.', numbers: { length: 2.8, width: 1.5 }, shapes: both(1) },
  bike: { about: 'A bicycle, drawn long so that it looks right from the saddle.', numbers: { length: 1.8, width: 1 }, strokes: bicycle },
  'bike-lane': { about: 'A bicycle and an arrow ahead of it: a lane for bicycles.', numbers: { length: 4.4, width: 1 }, strokes: squeezed(bicycle, 0, 0.42), shapes: within(arrow.map(shape => shape.map(([a, c]): Flat => [a, c * 0.6])), 0.52, 1) },
  sharrow: {
    about: 'A bicycle under two chevrons: a lane shared by bicycles and cars.', numbers: { length: 2.8, width: 1 },
    strokes: [...squeezed(bicycle, 0, 0.62), { path: [[0.66, -0.4], [0.8, 0], [0.66, 0.4]], width: 0.1 }, { path: [[0.82, -0.4], [0.96, 0], [0.82, 0.4]], width: 0.1 }],
  },
  diamond: { about: 'A diamond: a lane kept for buses or shared cars.', numbers: { length: 3.6, width: 0.9 }, strokes: [{ path: [[0.05, 0], [0.5, -0.4], [0.95, 0], [0.5, 0.4], [0.05, 0]], width: 0.12 }] },
  'stop-bar': { about: 'The line to stop behind.', numbers: { length: 0.4, width: 3.3 }, shapes: [rect(0, 1, -0.5, 0.5)] },
  yield: { about: 'A row of teeth pointing at traffic that must give way.', numbers: { length: 0.75, width: 3.3 }, cells: { every: 0.6, way: 'across', shapes: [[[1, -0.36], [0, 0], [1, 0.36]]] } },
  zebra: { about: 'A crossing of bars that lie along the road.', numbers: { length: 3, width: 9 }, cells: { every: 0.9, way: 'across', shapes: [rect(0, 1, -0.25, 0.25)] } },
  ladder: {
    about: 'A crossing of bars between two lines.', numbers: { length: 3, width: 9 },
    cells: { every: 0.9, way: 'across', shapes: [rect(0.08, 0.92, -0.25, 0.25)] }, shapes: [rect(0, 0.07, -0.5, 0.5), rect(0.93, 1, -0.5, 0.5)],
  },
  lines: { about: 'A crossing marked by two lines only.', numbers: { length: 3, width: 9 }, shapes: [rect(0, 0.1, -0.5, 0.5), rect(0.9, 1, -0.5, 0.5)] },
  hatch: {
    about: 'Slanting bars between two lines: ground not to be driven on.', numbers: { length: 12, width: 1.2 },
    cells: { every: 2, way: 'along', shapes: [[[0.1, -0.4], [0.24, -0.4], [0.9, 0.4], [0.76, 0.4]]] }, shapes: [rect(0, 1, -0.5, -0.41), rect(0, 1, 0.41, 0.5)],
  },
  word: { about: 'A word or two in tall letters: `text`. Each word has a row of its own, the first nearest the reader.', numbers: { length: 2.4, width: 2.2 }, text: 'STOP' },
};
export const markingColors = { color: 'white' };

/**
 * A sign of a kind painted on the ground: its foot at `origin`, read by someone who travels the way `way` points,
 * `width` across and `length` from foot to head.
 */
export function markInto(mesh: Mesh, kind: MarkingKind, origin: Flat, way: Flat, width: number, length: number, color: Rgb, y = layer.line, text = kind.text): void {
  const to = ([a, c]: Flat): Flat => [origin[0] + way[0] * a * length - way[1] * c * width, origin[1] + way[1] * a * length + way[0] * c * width];
  const fill = (shape: readonly Flat[]): void => mesh.face(shape.map((point): [number, number, number] => { const [x, z] = to(point); return [x, y, z]; }), color, [0, 1, 0]);
  kind.shapes?.forEach(fill);
  for (const one of kind.strokes ?? []) stroke(mesh, one.path.map(to), 0, one.width * width, color, y);
  if (kind.cells) {
    const across = kind.cells.way === 'across', count = Math.max(1, Math.round((across ? width : length) / kind.cells.every));
    for (let i = 0; i < count; i++) {
      for (const shape of kind.cells.shapes) fill(shape.map(([a, c]): Flat => (across ? [a, -0.5 + (i + 0.5 + c) / count] : [(i + a) / count, c])));
    }
  }
  if (text) {
    // Each word fills the width, up to letters half as wide as they are tall.
    const rows = text.trim().split(/\s+/).filter(Boolean).slice(0, 6), tall = length / (rows.length + (rows.length - 1) * 0.4);
    rows.forEach((word, row) => {
      const { strokes, wide } = lettering(word), fit = Math.min(width / Math.max(wide, 1), tall / 6 * 0.75), weight = Math.max(0.5 * fit, Math.min(0.9 * fit, 0.14));
      // The strokes have a width of their own, which the letters make room for.
      const across = Math.min((width - weight) / Math.max(wide, 1), fit), up = (tall - weight) / 6;
      for (const path of strokes) stroke(mesh, path.map(([right, high]): Flat => to([(row * 1.4 * tall + weight / 2 + high * up) / length, (right - wide / 2) * across / width])), 0, weight, color, y);
    });
  }
}

/** `geo:marking`: a sign painted on a road, its middle at the origin, drawn for traffic that travels along +x. */
export function markingMesh(props: Props, node: string): Made {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const name = props.kind ?? 'arrow';
  if (typeof name !== 'string' || !Object.hasOwn(markingKinds, name)) return invalid('kind must be one of ' + Object.keys(markingKinds).join(', '));
  const kind = markingKinds[name], read = reader(props, kind.numbers, invalid), length = read('length', 0.05, 200), width = read('width', 0.05, 200);
  const text = props.text ?? kind.text;
  if (text !== undefined && (typeof text !== 'string' || text.length > 40)) return invalid('text must be a word or a few, up to 40 letters');
  const mesh = new Mesh();
  markInto(mesh, kind, [-length / 2, 0], [1, 0], width, length, paintOf(props, 'color', markingColors.color, invalid), layer.line, kind.text === undefined ? undefined : text as string);
  return made(mesh);
}
