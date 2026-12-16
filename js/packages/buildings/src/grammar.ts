import {
  type ContextValue, type ContextValues, fail, type Formula, formula, freeze, isRecord, seededRandom,
} from '@vim3d/core';

import { type BuildingKind, buildingKinds } from './kinds.js';
import { partMakers } from './makers.js';
import { glassOf, type PartMesh } from './mesh.js';
import { area2, loopsMeet, loopsOf, outlined, type Pt, skeleton, tidy, triangulate, within } from './skeleton.js';
import type { SurfaceImage } from './surface-image.js';

/**
 * A shape grammar over boxes (after Wonka et al. 2003 and Müller et al. 2006).
 *
 * A shape is a name and a scope: a box in space with an origin, three axes and three sizes. A rule replaces a named
 * shape by others, mostly by cutting its scope into parts. A name with no rule is a final piece and becomes geometry.
 * Where a plant's rules add, a building's divide: the whole comes first and the detail later.
 */
type Vec3 = [number, number, number];
type Invalid = (message: string) => never;
/** Which walls of an outline are fronts: those that face forward, every one, or only the one that faces forward most. */
export const frontChoices = ['facing', 'all', 'one'] as const;

/** A box: `x`, `y` and `z` are unit axes, `size` its lengths along them. A flat scope has a `z` size of 0 and faces `z`. */
export interface Scope {
  readonly origin: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
  readonly size: Vec3;
  /** The corners of a flat piece that is not a rectangle, such as the top of an angled bay. */
  readonly shape?: readonly Vec3[];
  /**
   * The outline of a shape that is not a rectangle, anticlockwise seen from the way it faces. For a flat shape, its
   * corners along `x` and `y`. For a solid, the outline it stands on, seen from above: along `x`, and back from its
   * front (its far side in `z`).
   */
  readonly outline?: readonly Pt[];
  /** Courtyards: loops inside the outline that are left open, each clockwise in the outline's own measures. */
  readonly holes?: readonly (readonly Pt[])[];
  /** A solid whose top is tilted: how much higher it is at its far side across x, and along z. */
  readonly slope?: readonly [number, number];
  /** A solid pushed out of a wall and still standing against it: its back is never seen. */
  readonly backed?: boolean;
}

type Part = { flexible: boolean; size: Formula; then: Item[]; repeat: boolean };
type Item =
  | { op: 'name'; name: string }
  | { op: 'push' } | { op: 'pop' }
  | { op: 'split'; axis: 0 | 1 | 2; parts: Part[] }
  | { op: 'comp'; faces: Map<string, Item[]> }
  | { op: 'bay'; out: Formula; cant: Formula; faces: Map<string, Item[]> }
  | { op: 'extrude'; by: Formula }
  | { op: 'slope'; by: [Formula, Formula] }
  | { op: 'inset'; by: Formula }
  | { op: 'place'; by: [Formula, Formula, Formula, Formula] }
  | { op: 'move' | 'size'; by: [Formula, Formula, Formula] };
type Rule = { accepts?: Formula; condition: string; then: Item[]; weight: number };

/** What arithmetic in a rule can name, besides the node's own `params`: the scope's sizes and its place in a split. */
const scopeNames = ['w', 'h', 'd', 'index', 'count'] as const;
const faceNames = ['front', 'back', 'left', 'right', 'top', 'bottom', 'side', 'court', 'all'];
const maxPieces = 100_000, maxDepth = 64;

const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const negate = (a: Vec3): Vec3 => [0 - a[0], 0 - a[1], 0 - a[2]];

/** The first = that stands alone: not part of <=, >=, == or !=. */
function equals(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '=') continue;
    if (text[i + 1] === '=') { i++; continue; }
    if (i && '<>!'.includes(text[i - 1])) continue;
    return i;
  }
  return -1;
}

/** The last : outside every bracket, which is where a rule's weight begins. */
function weightAt(text: string): number {
  let depth = 0, found = -1;
  for (let i = 0; i < text.length; i++) {
    if ('({'.includes(text[i])) depth++;
    else if (')}'.includes(text[i])) depth--;
    else if (text[i] === ':' && !depth) found = i;
  }
  return found;
}

function readRules(raw: readonly string[], names: Readonly<Record<string, number>>, invalid: Invalid): Map<string, Rule[]> {
  const rules = new Map<string, Rule[]>();
  const read = (text: string) => formula(text, scopeNames, names, invalid);
  for (const entry of raw) {
    const split = equals(entry);
    const head = split < 0 ? null : /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\?([\s\S]*))?$/.exec(entry.slice(0, split));
    if (!head) return invalid(`invalid rule '${entry}'`);
    let body = entry.slice(split + 1), weight = 1;
    const colon = weightAt(body);
    if (colon >= 0) {
      weight = Number(body.slice(colon + 1).trim());
      if (!(weight >= 0 && weight <= 1)) return invalid('rule weight must be between 0 and 1');
      body = body.slice(0, colon);
    }
    let at = 0;
    const wrong = (what: string): never => invalid(`${what} at character ${at + 1} of '${body.trim()}'`);
    const space = () => { while (at < body.length && /\s/.test(body[at])) at++; };
    const take = (char: string) => { space(); return body[at] === char ? (at++, true) : false; };
    const expect = (char: string) => { if (!take(char)) wrong(`expected ${char}`); };
    /** The text inside the bracket that opens here, split at its top-level commas. */
    const inBrackets = (): string[] => {
      expect('(');
      const found: string[] = [];
      let depth = 1, from = at;
      for (; at < body.length; at++) {
        if (body[at] === '(') depth++;
        else if (body[at] === ')' && --depth === 0) break;
        else if (body[at] === ',' && depth === 1) { found.push(body.slice(from, at)); from = at + 1; }
      }
      if (at >= body.length) wrong('missing )');
      found.push(body.slice(from, at++));
      return found;
    };
    const sequence = (ends: string): Item[] => {
      const items: Item[] = [];
      for (;;) {
        space();
        if (at >= body.length || ends.includes(body[at])) return items;
        if (take('[')) { items.push({ op: 'push' }); continue; }
        if (take(']')) { items.push({ op: 'pop' }); continue; }
        const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(body.slice(at))?.[0];
        if (!word) return wrong(`unexpected '${body[at]}'`);
        at += word.length;
        space();
        if (word === 'split' && body[at] === '(') {
          const letter = inBrackets().join(',').trim();
          if (letter.length !== 1 || !'xyz'.includes(letter)) return wrong('split takes x, y or z');
          const axis = 'xyz'.indexOf(letter) as 0 | 1 | 2;
          expect('{');
          const parts: Part[] = [];
          do {
            const flexible = take('~');
            space();
            let depth = 0;
            const from = at;
            for (; at < body.length && !(body[at] === ':' && !depth); at++) {
              if (body[at] === '(') depth++;
              else if (body[at] === ')') depth--;
              else if ('{}|'.includes(body[at])) return wrong('a part needs a size and a colon, as in 1.2: Window');
            }
            if (at >= body.length) return wrong('a part needs a size and a colon, as in 1.2: Window');
            const size = read(body.slice(from, at++).trim());
            const then = sequence('|}*');
            parts.push({ flexible, size, then, repeat: take('*') });
          } while (take('|'));
          expect('}');
          items.push({ op: 'split', axis, parts });
        } else if (word === 'comp' && (body[at] === '{' || body[at] === '(')) {
          if (body[at] === '(') inBrackets();
          expect('{');
          const faces = new Map<string, Item[]>();
          do {
            space();
            const face = /^[a-z]+/.exec(body.slice(at))?.[0];
            if (!face || !faceNames.includes(face)) return wrong('a face is one of ' + faceNames.join(', '));
            at += face.length;
            expect(':');
            faces.set(face, sequence('|}'));
          } while (take('|'));
          expect('}');
          items.push({ op: 'comp', faces });
        } else if (word === 'bay' && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 2) return wrong('bay takes how far it stands out and how far its sides are cut back');
          expect('{');
          const faces = new Map<string, Item[]>();
          do {
            space();
            const face = /^[a-z]+/.exec(body.slice(at))?.[0];
            if (!face || !['front', 'side', 'left', 'right', 'top', 'bottom'].includes(face)) return wrong('a bay has front, side, left, right, top and bottom');
            at += face.length;
            expect(':');
            faces.set(face, sequence('|}'));
          } while (take('|'));
          expect('}');
          items.push({ op: 'bay', out: read(inputs[0].trim()), cant: read(inputs[1].trim()), faces });
        } else if (word === 'extrude' && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 1) return wrong('extrude takes one length');
          items.push({ op: 'extrude', by: read(inputs[0].trim()) });
        } else if (word === 'inset' && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 1) return wrong('inset takes one length');
          items.push({ op: 'inset', by: read(inputs[0].trim()) });
        } else if (word === 'place' && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 4) return wrong('place takes a place and a size: x, y, width, depth');
          items.push({ op: 'place', by: inputs.map(input => read(input.trim())) as [Formula, Formula, Formula, Formula] });
        } else if (word === 'slope' && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 1 && inputs.length !== 2) return wrong('slope takes one or two lengths');
          items.push({ op: 'slope', by: [read(inputs[0].trim()), read((inputs[1] ?? '0').trim())] });
        } else if ((word === 'move' || word === 'size') && body[at] === '(') {
          const inputs = inBrackets();
          if (inputs.length !== 3) return wrong(word + ' takes three numbers');
          items.push({ op: word, by: inputs.map(input => read(input.trim())) as [Formula, Formula, Formula] });
        } else items.push({ op: 'name', name: word });
      }
    };
    const then = sequence('');
    if (at < body.length) wrong(`unexpected '${body[at]}'`);
    const listed = rules.get(head[1]) ?? [];
    const condition = head[2]?.trim() ?? '';
    listed.push({ ...(condition && { accepts: read(condition) }), condition, then, weight });
    rules.set(head[1], listed);
  }
  return rules;
}

/** The faces of a box as flat scopes, each with x along the face, y up it and z facing out. */
function facesOf({ origin, x, y, z, size: [sx, sy, sz] }: Scope): Record<string, Scope> {
  return {
    front: { origin: add(origin, z, sz), x, y, z, size: [sx, sy, 0] },
    back: { origin: add(origin, x, sx), x: negate(x), y, z: negate(z), size: [sx, sy, 0] },
    right: { origin: add(add(origin, x, sx), z, sz), x: negate(z), y, z: x, size: [sz, sy, 0] },
    left: { origin, x: z, y, z: negate(x), size: [sz, sy, 0] },
    top: { origin: add(add(origin, y, sy), z, sz), x, y: negate(z), z: y, size: [sx, sz, 0] },
    bottom: { origin, x, y: z, z: negate(y), size: [sx, sz, 0] },
  };
}

export interface Piece {
  readonly name: string;
  readonly scope: Scope;
  readonly index: number;
  readonly count: number;
}

export interface GrammarOptions {
  readonly rules: readonly string[];
  /** The name the start shape has. Default: the first rule's. */
  readonly start?: string;
  readonly scope: Scope;
  readonly params: Readonly<Record<string, number>>;
  readonly seed: number;
  /** Which walls of an outline `comp` calls `front`. Default: `facing`. */
  readonly fronts?: typeof frontChoices[number];
}

/** Rewrites the start shape until only final pieces are left. */
export function derive(options: GrammarOptions, invalid: Invalid): Piece[] {
  const rules = readRules(options.rules, options.params, invalid);
  const start = options.start ?? rules.keys().next().value;
  if (start === undefined) return invalid('rules cannot be empty');
  const random = seededRandom(options.seed);
  const pieces: Piece[] = [];
  type Place = { index: number; count: number };
  const values = (scope: Scope, place: Place) => [scope.size[0], scope.size[1], scope.size[2], place.index, place.count];
  const number = (value: number, what: string) => (Number.isFinite(value) ? value : invalid(what + ' must be a finite number'));

  function shape(name: string, scope: Scope, place: Place, depth: number): void {
    // A shape squeezed to nothing makes nothing, whatever its rule would have done.
    if (name === 'Nil' || scope.size[0] <= 1e-9 || scope.size[1] <= 1e-9) return;
    const listed = rules.get(name);
    if (!listed) {
      if (pieces.length >= maxPieces) return invalid(`more than ${maxPieces} pieces`);
      pieces.push({ name, scope, ...place });
      return;
    }
    if (depth > maxDepth) return invalid(`rules nest more than ${maxDepth} deep at ${name}`);
    const input = values(scope, place);
    // Rules are tried in the order written: the first whose condition holds is used, so a rule with no condition
    // after others is what happens otherwise. Rules that follow it with the same condition are its alternatives,
    // and chance picks among them by weight.
    const first = listed.findIndex(rule => !rule.accepts || rule.accepts(input) !== 0);
    if (first < 0) return;
    let last = first;
    while (last + 1 < listed.length && listed[last + 1].condition === listed[first].condition) last++;
    const open = listed.slice(first, last + 1).filter(rule => rule.weight > 0);
    if (!open.length) return;
    let chosen = open[open.length - 1];
    if (open.length > 1) {
      let draw = random() * open.reduce((sum, rule) => sum + rule.weight, 0);
      for (const rule of open) if ((draw -= rule.weight) < 0) { chosen = rule; break; }
    }
    run(chosen.then, scope, place, depth + 1);
  }

  function run(items: readonly Item[], from: Scope, place: Place, depth: number): void {
    let scope = from;
    const held: Scope[] = [];
    for (const item of items) {
      const input = values(scope, place);
      switch (item.op) {
      case 'name': shape(item.name, scope, place, depth); break;
      case 'push': held.push(scope); break;
      case 'pop': {
        const back = held.pop();
        if (!back) return invalid('unmatched ]');
        scope = back;
        break;
      }
      case 'move': {
        const [dx, dy, dz] = item.by.map(by => number(by(input), 'a move'));
        scope = { ...scope, origin: add(add(add(scope.origin, scope.x, dx), scope.y, dy), scope.z, dz), backed: false };
        break;
      }
      case 'size': {
        const size = item.by.map(by => number(by(input), 'a size')) as Vec3;
        // A size worked out from a shape too small for it comes out below zero: that is no shape at all.
        // An outline is stretched with its shape.
        const flat = !(scope.size[2] > 1e-9), [ox, oy] = [scope.size[0], scope.size[flat ? 1 : 2]], [nx, ny] = [size[0], size[flat ? 1 : 2]];
        const stretched = (loop: readonly Pt[]) => loop.map(([u, v]): Pt => [u * nx / ox, v * ny / oy]);
        const outline = scope.outline && ox > 0 && oy > 0 ? stretched(scope.outline) : undefined;
        scope = { ...scope, size: size.some(length => length < 0) ? [0, 0, 0] : size, backed: false, outline, holes: outline && scope.holes?.map(stretched) };
        break;
      }
      case 'slope': {
        // The top of a solid tilted: so much higher at its far side across x, and so much at its far side along z.
        if (!(scope.size[2] > 1e-9)) return invalid('slope needs a solid shape');
        if (scope.outline) return invalid('slope needs a box: a shape with an outline has none');
        const by: [number, number] = [number(item.by[0](input), 'a slope'), number(item.by[1](input), 'a slope')];
        scope = { ...scope, slope: by[0] || by[1] ? by : undefined };
        break;
      }
      case 'inset': {
        // The shape drawn in from its edges all round, by following its outline as it shrinks.
        const by = number(item.by(input), 'an inset'), flat = !(scope.size[2] > 1e-9), [sx, , sz] = scope.size, deep = flat ? scope.size[1] : sz;
        if (by < 0) return invalid('an inset cannot be below 0');
        let ring: readonly Pt[] | undefined = scope.outline ?? [[0, 0], [sx, 0], [sx, deep], [0, deep]];
        let holes: readonly (readonly Pt[])[] = scope.holes ?? [];
        if (by > 0) {
          // What is left runs anticlockwise; a courtyard, wider now, clockwise. The largest piece is kept, with
          // the courtyards inside it.
          const left = skeleton([ring, ...holes], { until: by }).loops;
          const open = left.filter(loop => area2(loop) < 0);
          ring = left.filter(loop => area2(loop) > 0).map(loop => tidy(loop)).filter((loop): loop is Pt[] => loop !== undefined).sort((a, b) => area2(b) - area2(a))[0];
          holes = ring ? open.filter(loop => within(loop[0], ring!)).map(loop => tidy(loop)?.reverse()).filter((loop): loop is Pt[] => loop !== undefined) : [];
        }
        if (!ring) { scope = { ...scope, size: [0, 0, 0], outline: undefined, holes: undefined }; break; }
        const us = ring.map(p => p[0]), vs = ring.map(p => p[1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
        // The box is drawn in round what is left. A rectangle that is still one needs no outline.
        const moved = (loop: readonly Pt[]) => loop.map(([u, v]): Pt => [u - u0, v - v0]);
        const outline = scope.outline || holes.length ? moved(ring) : undefined, courts = holes.length ? holes.map(moved) : undefined;
        scope = flat
          ? { ...scope, origin: add(add(scope.origin, scope.x, u0), scope.y, v0), size: [u1 - u0, v1 - v0, 0], outline, holes: courts, shape: undefined }
          : { ...scope, origin: add(add(scope.origin, scope.x, u0), scope.z, sz - v1), size: [u1 - u0, scope.size[1], v1 - v0], outline, holes: courts, backed: false };
        break;
      }
      case 'place': {
        // A rectangle on a flat shape, its corner so far along and so far up it: what `move` and `size` would make.
        // On a shape with an outline it is moved to the nearest place where all of it is on the shape, and made
        // smaller while there is none. What stands on a roof stays on the roof, whatever the lot.
        if (scope.size[2] > 1e-9) return invalid('place needs a flat shape, such as a top');
        const [x, y, wide, deep] = item.by.map(by => number(by(input), 'a place'));
        if (wide < 0 || deep < 0) { scope = { ...scope, size: [0, 0, 0], outline: undefined, holes: undefined }; break; }
        let at: [number, number, number, number] | undefined = [x, y, wide, deep];
        if (scope.outline) {
          const outline = scope.outline, holes = scope.holes ?? [], [sx, sy] = scope.size;
          const fits = (u: number, v: number, w: number, d: number) => {
            const ring: Pt[] = [[u, v], [u + w, v], [u + w, v + d], [u, v + d]];
            return ring.every(p => within(p, outline)) && !loopsMeet(ring, outline) && holes.every(hole => !loopsMeet(ring, hole) && !within(hole[0], ring) && !within(ring[0], hole));
          };
          at = undefined;
          for (let scale = 1, turn = 0; !at && turn < 5; turn++, scale *= 0.7) {
            const w = wide * scale, d = deep * scale;
            if (fits(x, y, w, d)) { at = [x, y, w, d]; break; }
            // Tried on a grid over the shape's box, the nearest that fits wins.
            let nearest = Infinity;
            for (let i = 0; i <= 32; i++) {
              for (let j = 0; j <= 32; j++) {
                const u = (sx - w) * i / 32, v = (sy - d) * j / 32, far = Math.hypot(u - x, v - y);
                if (far < nearest && sx >= w && sy >= d && fits(u, v, w, d)) { nearest = far; at = [u, v, w, d]; }
              }
            }
          }
        }
        scope = at
          ? { ...scope, origin: add(add(scope.origin, scope.x, at[0]), scope.y, at[1]), size: [at[2], at[3], 0], outline: undefined, holes: undefined, shape: undefined, backed: false }
          : { ...scope, size: [0, 0, 0], outline: undefined, holes: undefined };
        break;
      }
      case 'extrude': {
        const by = number(item.by(input), 'an extrusion');
        if (scope.size[2] > 1e-9) return invalid('extrude needs a flat shape, such as a face or a lot');
        const [sx, sy] = scope.size;
        if (scope.z[1] > 0.999) {
          // A lot lying on the ground becomes a mass standing on it, with y up.
          scope = { origin: add(scope.origin, scope.y, sy), x: scope.x, y: scope.z, z: negate(scope.y), size: [sx, Math.abs(by), sy], outline: scope.outline, holes: scope.holes };
          if (by < 0) scope = { ...scope, origin: add(scope.origin, scope.y, by) };
        } else {
          // A face pushed out of the wall, or into it when the length is below zero.
          scope = { ...scope, origin: by < 0 ? add(scope.origin, scope.z, by) : scope.origin, size: [sx, sy, Math.abs(by)], backed: by > 0, outline: undefined, holes: undefined };
        }
        break;
      }
      case 'bay': {
        // An angled bay on a face: a narrower front standing out, a slanted face each side, and caps above and below.
        const out = number(item.out(input), 'a bay'), [w, h] = scope.size;
        const cant = Math.min(Math.max(0, number(item.cant(input), 'a bay')), w / 2 - 0.01);
        if (scope.size[2] > 1e-9 || !(out > 0)) return invalid('bay needs a flat face and a length above 0 to stand out');
        const { origin: o, x, y, z } = scope, slant = Math.hypot(cant, out), solo = { index: 0, count: 1 };
        const mix = (a: number, b: number): Vec3 => [x[0] * a + z[0] * b, x[1] * a + z[1] * b, x[2] * a + z[2] * b];
        const flats: Record<string, Scope> = { front: { origin: add(o, mix(cant, out)), x, y, z, size: [w - 2 * cant, h, 0] } };
        if (cant > 1e-9) {
          flats.left = { origin: o, x: mix(cant / slant, out / slant), y, z: mix(-out / slant, cant / slant), size: [slant, h, 0] };
          flats.right = { origin: add(o, mix(w - cant, out)), x: mix(cant / slant, -out / slant), y, z: mix(out / slant, cant / slant), size: [slant, h, 0] };
        } else {
          flats.left = { origin: o, x: z, y, z: negate(x), size: [out, h, 0] };
          flats.right = { origin: add(o, mix(w, out)), x: negate(z), y, z: x, size: [out, h, 0] };
        }
        for (const [face, flat] of Object.entries(flats)) {
          const then = item.faces.get(face) ?? (face !== 'front' ? item.faces.get('side') : undefined);
          if (then) run(then, flat, solo, depth);
        }
        for (const [face, lift] of [['bottom', 0], ['top', h]] as const) {
          const then = item.faces.get(face);
          if (!then) continue;
          const at = add(o, y, lift);
          const shape = [at, add(at, x, w), add(at, mix(w - cant, out)), add(at, mix(cant, out))];
          run(then, { origin: at, x, y: z, z: lift ? y : negate(y), size: [w, out, 0], shape }, solo, depth);
        }
        break;
      }
      case 'comp': {
        if (!(scope.size[2] > 1e-9)) return invalid('comp needs a solid shape');
        if (scope.slope) return invalid('a shape with a slope cannot be taken apart: slope it last');
        if (scope.outline) {
          // A wall for each edge of the outline, facing out, then the top and the underside with the outline's shape.
          const points = scope.outline, [sx, sy, sz] = scope.size, n = points.length;
          const walls = points.map((p, i) => {
            const q = points[(i + 1) % n], length = Math.hypot(q[0] - p[0], q[1] - p[1]), du = (q[0] - p[0]) / length, dv = (q[1] - p[1]) / length;
            return { p, length, du, dv };
          });
          // Which way a wall faces: `dv` across and `du` forward. The one that faces forward most, the longest of those.
          const best = walls.reduce((b, wall) => (wall.du > b.du + 1e-9 || (Math.abs(wall.du - b.du) <= 1e-9 && wall.length > b.length) ? wall : b));
          const fronts = options.fronts ?? 'facing';
          for (const wall of walls) {
            const { p, length, du, dv } = wall;
            const facing = Math.abs(du) >= Math.abs(dv) ? (du > 0 ? 'front' : 'back') : dv > 0 ? 'right' : 'left';
            const face = fronts === 'all' || wall === best ? 'front' : fronts === 'one' && facing === 'front' ? 'side' : facing;
            const then = item.faces.get(face) ?? item.faces.get('side') ?? item.faces.get('all');
            if (!then) continue;
            const along: Vec3 = [0, 1, 2].map(c => scope.x[c] * du - scope.z[c] * dv) as Vec3, out: Vec3 = [0, 1, 2].map(c => scope.x[c] * dv + scope.z[c] * du) as Vec3;
            run(then, { origin: add(add(scope.origin, scope.x, p[0]), scope.z, sz - p[1]), x: along, y: scope.y, z: out, size: [length, sy, 0] }, { index: 0, count: 1 }, depth);
          }
          // A courtyard's walls face into it. Each is a `court`, or failing that a `side`.
          for (const hole of scope.holes ?? []) {
            hole.forEach((p, i) => {
              const q = hole[(i + 1) % hole.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]), du = (q[0] - p[0]) / length, dv = (q[1] - p[1]) / length;
              const then = item.faces.get('court') ?? item.faces.get('side') ?? item.faces.get('all');
              if (!then) return;
              const along: Vec3 = [0, 1, 2].map(c => scope.x[c] * du - scope.z[c] * dv) as Vec3, out: Vec3 = [0, 1, 2].map(c => scope.x[c] * dv + scope.z[c] * du) as Vec3;
              run(then, { origin: add(add(scope.origin, scope.x, p[0]), scope.z, sz - p[1]), x: along, y: scope.y, z: out, size: [length, sy, 0] }, { index: 0, count: 1 }, depth);
            });
          }
          const top = item.faces.get('top') ?? item.faces.get('all'), bottom = item.faces.get('bottom') ?? item.faces.get('all');
          if (top) {
            run(top, { origin: add(add(scope.origin, scope.y, sy), scope.z, sz), x: scope.x, y: negate(scope.z), z: scope.y, size: [sx, sz, 0], outline: points, holes: scope.holes }, { index: 0, count: 1 }, depth);
          }
          if (bottom) {
            const under = (loop: readonly Pt[]) => loop.map(([u, v]): Pt => [u, sz - v]).reverse();
            run(bottom, { origin: scope.origin, x: scope.x, y: scope.z, z: negate(scope.y), size: [sx, sz, 0], outline: under(points), holes: scope.holes?.map(under) }, { index: 0, count: 1 }, depth);
          }
          break;
        }
        for (const [face, flat] of Object.entries(facesOf(scope))) {
          const then = item.faces.get(face) ?? (face !== 'top' && face !== 'bottom' ? item.faces.get('side') : undefined) ?? item.faces.get('all');
          if (then) run(then, flat, { index: 0, count: 1 }, depth);
        }
        break;
      }
      case 'split': {
        if (scope.slope) return invalid('a shape with a slope cannot be split: slope it last');
        if (scope.outline && !(item.axis === 1 && scope.size[2] > 1e-9)) return invalid('a shape with an outline is split along y only: take it apart with comp first');
        const length = scope.size[item.axis];
        const wanted = item.parts.map(part => {
          const size = number(part.size(input), 'a part size');
          return size >= 0 ? size : invalid('a part size cannot be negative');
        });
        let fixed = 0, flexible = 0, repeated = 0;
        item.parts.forEach((part, i) => {
          if (part.repeat) repeated += wanted[i];
          else if (part.flexible) flexible += wanted[i];
          else fixed += wanted[i];
        });
        // As many copies of the repeated parts as come nearest to their wanted size, and never none.
        const copies = repeated > 0 ? Math.max(1, Math.round((length - fixed - flexible) / repeated)) : 0;
        // Flexible and repeated parts stretch or shrink together to fill what the fixed parts leave.
        const loose = flexible + copies * repeated;
        const stretch = loose > 0 ? Math.max(0, length - fixed) / loose : 0;
        // Fixed parts keep their size unless they do not fit, when all shrink alike.
        const squeeze = fixed > length ? length / fixed : 1;
        const laid: { part: Part; size: number }[] = [];
        for (let i = 0; i < item.parts.length; i++) {
          if (!item.parts[i].repeat) {
            laid.push({ part: item.parts[i], size: wanted[i] * (item.parts[i].flexible ? stretch : squeeze) });
            continue;
          }
          // Repeated parts that stand together repeat together: A* B* gives A B A B.
          let last = i;
          while (last + 1 < item.parts.length && item.parts[last + 1].repeat) last++;
          for (let copy = 0; copy < copies; copy++) {
            for (let k = i; k <= last; k++) laid.push({ part: item.parts[k], size: wanted[k] * stretch });
          }
          i = last;
        }
        const kept = laid.filter(({ size }) => size > 1e-9);
        const axis = [scope.x, scope.y, scope.z][item.axis];
        let along = 0;
        kept.forEach(({ part, size }, index) => {
          const sizes = [...scope.size] as Vec3;
          sizes[item.axis] = size;
          run(part.then, { ...scope, shape: undefined, origin: add(scope.origin, axis, along), size: sizes } as Scope, { index, count: kept.length }, depth);
          along += size;
        });
        break;
      }
      }
    }
    if (held.length) return invalid('unclosed [');
  }

  shape(start, options.scope, { index: 0, count: 1 }, 0);
  return pieces;
}

type Rgb = [number, number, number];

/** `#rrggbb` as linear red, green and blue, which is what a mesh's colours are. */
/**
 * A footprint read: corners `[x, z]` on the ground in either order round, or a list of such lists, the outline first
 * and then its courtyards. Gives the box round it (its left edge, its front edge at the greatest z, its width and
 * depth), its outline in that box, anticlockwise seen from above, and the courtyards, clockwise.
 */
function readFootprint(given: unknown, invalid: Invalid): { left: number; front: number; width: number; depth: number; outline: Pt[]; holes: Pt[][] } {
  const loops = loopsOf(given);
  if (!loops) return invalid('footprint must be a list of 3 to 200 [x, z] corners, or a list of such lists: the outline, then up to 16 courtyards');
  const xs = loops[0].map(p => p[0]), zs = loops[0].map(p => p[1]), left = Math.min(...xs), front = Math.max(...zs);
  const read = outlined(loops.map(loop => loop.map(([x, z]): Pt => [x - left, front - z])));
  return typeof read === 'string' ? invalid(read) : { left, front, width: Math.max(...xs) - left, depth: front - Math.min(...zs), ...read };
}

function linear(value: unknown, what: string, invalid: Invalid): Rgb {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return invalid(what + ' must be a colour such as "#a0522d"');
  return [1, 3, 5].map(at => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
}

/** A shade of warm grey for a name with no colour given, fixed by the name. */
function shadeOf(name: string): Rgb {
  let bits = 0;
  for (const char of name) bits = Math.imul(bits ^ char.charCodeAt(0), 0x9e3779b1);
  const light = 0.35 + 0.4 * (((bits >>> 8) & 0xff) / 255);
  return [light, light * 0.97, light * 0.92];
}

/** `detail auto` picks a level from how far away the building is: full nearer than `near`, one box beyond `far`. */
function levelOf(props: ContextValues, invalid: Invalid): ContextValues {
  if (props.detail !== 'auto') return props;
  const { distance, near = 80, far = 400, ...rest } = props;
  for (const [name, value] of Object.entries({ distance: distance ?? 0, near, far })) {
    if (typeof value !== 'number' || !(value >= 0)) return invalid(name + ' must be a number, 0 or more');
  }
  const away = (distance ?? 0) as number;
  return { ...rest, detail: away < (near as number) ? 'full' : away < (far as number) ? 'panels' : 'mass' };
}

export function evaluateGrammar({ path, props: given }: { path: string; props: ContextValues }): ContextValues {
  const invalid: Invalid = message => fail('invalid-geometry', `${path}: ${message}`);
  if (given.detail === 'lod') {
    // Every level at once, for a renderer to change between as the camera moves: full up to `near`, panels up to
    // `far`, and the one box beyond.
    const { near = 80, far = 400, ...rest } = given;
    if (typeof near !== 'number' || typeof far !== 'number' || !(near > 0) || !(far > near)) return invalid('near must be more than 0 and far more than near');
    const [full, panels, mass] = ['full', 'panels', 'mass'].map(detail => evaluateGrammar({ path, props: { ...rest, detail } }));
    const levels = (pick: (level: ContextValues) => ContextValue | undefined) => ({
      kind: 'lod', levels: [{ distance: 0, geometry: pick(full) }, { distance: near, geometry: pick(panels) }, { distance: far, geometry: pick(mass) }],
    }) as unknown as ContextValue;
    // The one box has no glass: beyond `far` nothing is drawn for it.
    return freeze({ geometry: levels(level => level.geometry), glass: levels(level => (level === mass ? null : level.glass) as ContextValue), points: full.points });
  }
  const props = levelOf(given, invalid);
  const key = JSON.stringify(props);
  const before = results.get(key);
  if (before) return before;
  const { rules, start, width, height, depth, params = {}, colors = {}, parts = {}, seed, detail = 'full', glass: glazing = ['Glass'], surfaces = 'mesh', instances = 'off', fronts = 'facing' } = props;
  if (surfaces !== 'mesh' && surfaces !== 'image') return invalid('surfaces must be mesh or image');
  if (!(frontChoices as readonly unknown[]).includes(fronts)) return invalid('fronts must be one of ' + frontChoices.join(', '));
  const lot = props.footprint === undefined ? undefined : readFootprint(props.footprint, invalid);
  if (instances !== 'on' && instances !== 'off') return invalid('instances must be on or off');
  if (!Array.isArray(glazing) || !glazing.every(name => typeof name === 'string')) return invalid('glass must be a list of names');
  if (detail !== 'full' && detail !== 'panels' && detail !== 'mass') return invalid('detail must be full, panels, mass, auto or lod');
  if (!Array.isArray(rules) || !rules.length || !rules.every(rule => typeof rule === 'string')) return invalid('rules must be a list of rule strings');
  if (start !== undefined && typeof start !== 'string') return invalid('start must be a name');
  // A footprint gives the lot its shape and its size: the width and the depth are then the box round it.
  const sizes = lot ? { width: lot.width, height, depth: lot.depth } : { width, height, depth };
  for (const [name, value] of Object.entries(sizes)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return invalid(name + ' must be a number, 0 or more');
  }
  if (!(sizes.width as number > 0) || !(sizes.depth as number > 0)) return invalid('width and depth must be more than 0');
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  if (!isRecord(params) || !Object.values(params).every(value => typeof value === 'number' && Number.isFinite(value))) {
    return invalid('params must be an object of numbers');
  }
  if (!isRecord(colors)) return invalid('colors must be an object of colour strings');
  if (!isRecord(parts)) return invalid('parts must be an object of parts by name');
  for (const [name, part] of Object.entries(parts)) {
    if (!isRecord(part) || typeof part.type !== 'string' || !Object.hasOwn(partMakers, part.type)) {
      return invalid(`parts.${name} needs a type, one of ${Object.keys(partMakers).join(', ')}`);
    }
  }
  const clash = Object.keys(params).find(name => (scopeNames as readonly string[]).includes(name));
  if (clash) return invalid(`a parameter cannot be named ${clash}`);
  const w = sizes.width as number, h = height as number, d = sizes.depth as number;
  // With a height the start shape is a box standing on the ground; without, a lot lying on it, to be extruded.
  // A box is centred on the node. A footprint stays where its corners are.
  const [left, front] = lot ? [lot.left, lot.front] : [-w / 2, d / 2];
  const scope: Scope = h > 0
    ? { origin: [left, 0, front - d], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], size: [w, h, d], ...(lot && { outline: lot.outline, ...(lot.holes.length && { holes: lot.holes }) }) }
    : { origin: [left, 0, front], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0], size: [w, d, 0], ...(lot && { outline: lot.outline, ...(lot.holes.length && { holes: lot.holes }) }) };
  const pieces = derive({
    rules: rules as string[], ...(start !== undefined && { start: start as string }), scope, fronts: fronts as typeof frontChoices[number],
    params: { width: w, height: h, depth: d, ...params as Record<string, number> }, seed,
  }, invalid);

  const positions: number[] = [], normals: number[] = [], colours: number[] = [], indices: number[] = [], panes: number[] = [];
  const tones = new Map<string, Rgb>();
  const built = new Map<string, PartMesh>();
  // Pieces drawn with an image, gathered by image: each image is a mesh of its own.
  const imaged = new Map<SurfaceImage, { positions: number[]; normals: number[]; colors: number[]; uvs: number[]; indices: number[] }>();
  // With instances on: where each part's mesh is put, sixteen numbers a place.
  const placed = new Map<PartMesh, { matrices: number[]; scopes: Scope[] }>();
  const quad = (origin: Vec3, u: Vec3, v: Vec3, normal: Vec3, tone: Rgb, glass = false) => {
    const first = positions.length / 3;
    for (const corner of [origin, add(origin, u), add(add(origin, u), v), add(origin, v)]) {
      positions.push(...corner);
      normals.push(...normal);
      colours.push(...tone);
    }
    (glass ? panes : indices).push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const scaled = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
  for (const { name, scope: at } of pieces) {
    const [sx, sy, sz] = at.size;
    if (sx <= 1e-9 || sy <= 1e-9) continue;
    if (at.shape) {
      let tone = tones.get(name);
      if (!tone) tones.set(name, tone = colors[name] === undefined ? shadeOf(name) : linear(colors[name], 'colors.' + name, invalid));
      const first = positions.length / 3;
      for (const corner of at.shape) { positions.push(...corner); normals.push(...at.z); colours.push(...tone); }
      // Wound so the face looks the way the piece faces.
      const [a, b, c] = at.shape, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      const flip = n[0] * at.z[0] + n[1] * at.z[1] + n[2] * at.z[2] < 0;
      for (let i = 1; i < at.shape.length - 1; i++) indices.push(first, first + (flip ? i + 1 : i), first + (flip ? i : i + 1));
      continue;
    }
    const part = parts[name] as Record<string, ContextValue> | undefined;
    if (at.outline && !(part?.type === 'geo:roof' && detail === 'full' && sz <= 1e-9)) {
      // A shape with an outline and no roof to put on it: the outline itself, flat, or standing as a solid.
      const given = part?.color ?? colors[name];
      let tone = tones.get(name);
      if (!tone) tones.set(name, tone = given === undefined ? shadeOf(name) : linear(given, 'colors.' + name, invalid));
      const loops = [at.outline, ...(at.holes ?? [])], points = loops.flat(), cut = triangulate(at.outline, at.holes), solid = sz > 1e-9;
      // Flat, its corners lie along x and y. Standing, along x and back from its far side in z, at the top.
      const corner = ([u, v]: Pt, up: number): Vec3 => (solid ? add(add(add(at.origin, at.x, u), at.z, sz - v), at.y, up) : add(add(at.origin, at.x, u), at.y, v));
      const cap = (up: number, toward: Vec3, turned: boolean) => {
        const first = positions.length / 3;
        for (const point of points) { positions.push(...corner(point, up)); normals.push(...toward); colours.push(...tone!); }
        for (let i = 0; i < cut.length; i += 3) indices.push(first + cut[i], first + cut[i + (turned ? 2 : 1)], first + cut[i + (turned ? 1 : 2)]);
      };
      if (!solid) { cap(0, at.z, false); continue; }
      cap(sy, at.y, false);
      cap(0, negate(at.y), true);
      for (const loop of loops) {
        loop.forEach((p, i) => {
          const q = loop[(i + 1) % loop.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]), du = (q[0] - p[0]) / length, dv = (q[1] - p[1]) / length;
          quad(corner(p, 0), [0, 1, 2].map(c => (at.x[c] * du - at.z[c] * dv) * length) as Vec3, scaled(at.y, sy), [0, 1, 2].map(c => at.x[c] * dv + at.z[c] * du) as Vec3, tone!);
        });
      }
      continue;
    }
    // Things that stand in front of a wall have no flat stand-in: without their part they are left out.
    if (part && detail !== 'full' && standing.includes(part.type as string)) continue;
    if (part && detail !== 'full') {
      // Without its part a piece is a flat panel in the part's main colour: glass for a window, the leaf for a door.
      // Steps stand in front of a wall, so without them their piece is that wall.
      const flat = part.type === 'geo:window' ? part.glassColor ?? '#27384a' : part.type === 'geo:stairs' ? part.wallColor ?? colors[name] : part.color ?? colors[name];
      if (flat !== undefined && !tones.has(name)) tones.set(name, linear(flat, `parts.${name}`, invalid));
    } else if (part && (sx < 0.3 || sy < 0.3) && roomy.includes(part.type as string)) {
      // Too small a piece for its part, as on a lot the kind was not written for: a plain panel in the wall's colour.
      const flat = part.wallColor ?? part.color ?? colors[name];
      if (flat !== undefined && !tones.has(name)) tones.set(name, linear(flat, `parts.${name}`, invalid));
    } else if (part) {
      // A part is made to the piece's size, once for each size, and set in the piece's own frame.
      const { type, ...own } = part;
      const size: Record<string, number> = type === 'geo:roof' || type === 'geo:chimney' ? { width: sx, depth: sy } : { width: sx, height: sy };
      // Siding keeps its boards in line from piece to piece by knowing how high the piece stands.
      if (type === 'geo:siding') size.offset = at.origin[1];
      // A roof over a shape with an outline is made to the outline.
      const over = type === 'geo:roof' && at.outline ? { footprint: (at.holes?.length ? [at.outline, ...at.holes] : at.outline) as unknown as ContextValue } : undefined;
      const made = JSON.stringify([name, sx.toFixed(4), sy.toFixed(4), size.offset?.toFixed(4), over?.footprint]);
      let mesh = built.get(made);
      if (!mesh) built.set(made, mesh = partMakers[type as string]({ ...(type === 'geo:siding' && { surface: surfaces }), ...own, ...size, ...over }, `${path}/parts/${name}`));
      if (mesh.image && mesh.uvs) {
        let group = imaged.get(mesh.image);
        if (!group) imaged.set(mesh.image, group = { positions: [], normals: [], colors: [], uvs: [], indices: [] });
        const first = group.positions.length / 3;
        for (let i = 0; i < mesh.positions.length; i += 3) {
          for (let c = 0; c < 3; c++) {
            group.positions.push(at.origin[c] + at.x[c] * mesh.positions[i] + at.y[c] * mesh.positions[i + 1] + at.z[c] * mesh.positions[i + 2]);
            group.normals.push(at.x[c] * mesh.normals[i] + at.y[c] * mesh.normals[i + 1] + at.z[c] * mesh.normals[i + 2]);
          }
        }
        group.colors.push(...mesh.colors);
        group.uvs.push(...mesh.uvs);
        for (const index of mesh.indices) group.indices.push(first + index);
        continue;
      }
      if (instances === 'on') {
        let places = placed.get(mesh);
        if (!places) placed.set(mesh, places = { matrices: [], scopes: [] });
        places.matrices.push(...at.x, 0, ...at.y, 0, ...at.z, 0, ...at.origin, 1);
        places.scopes.push(at);
        // Its glass still goes into the one mesh, for the glass output.
        const base = positions.length / 3, used = new Map<number, number>();
        for (const index of mesh.glass) {
          let to = used.get(index);
          if (to === undefined) {
            used.set(index, to = base + used.size);
            for (let c = 0; c < 3; c++) {
              positions.push(at.origin[c] + at.x[c] * mesh.positions[index * 3] + at.y[c] * mesh.positions[index * 3 + 1] + at.z[c] * mesh.positions[index * 3 + 2]);
              normals.push(at.x[c] * mesh.normals[index * 3] + at.y[c] * mesh.normals[index * 3 + 1] + at.z[c] * mesh.normals[index * 3 + 2]);
              colours.push(mesh.colors[index * 3 + c]);
            }
          }
          panes.push(to);
        }
        continue;
      }
      const first = positions.length / 3;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const [px, py, pz] = [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]];
        const [nx, ny, nz] = [mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]];
        for (let c = 0; c < 3; c++) {
          positions.push(at.origin[c] + at.x[c] * px + at.y[c] * py + at.z[c] * pz);
          normals.push(at.x[c] * nx + at.y[c] * ny + at.z[c] * nz);
        }
      }
      for (const c of mesh.colors) colours.push(c);
      for (const index of mesh.indices) indices.push(first + index);
      for (const index of mesh.glass) panes.push(first + index);
      continue;
    }
    let tone = tones.get(name);
    if (!tone) tones.set(name, tone = colors[name] === undefined ? shadeOf(name) : linear(colors[name], 'colors.' + name, invalid));
    const glass = glazing.includes(name) || (part !== undefined && part.type === 'geo:window');
    if (sz <= 1e-9) quad(at.origin, scaled(at.x, sx), scaled(at.y, sy), at.z, tone, glass);
    else if (at.slope) {
      // A solid with a tilted top: its sides are upright still, cut off at the top's height at each corner.
      const [rx, rz] = at.slope;
      const corner = (i: number, j: number, k: number): Vec3 => add(add(add(at.origin, at.x, i * sx), at.z, j * sz), at.y, k * Math.max(0, sy + i * rx + j * rz));
      const sides: [string, Vec3[], Vec3][] = [
        ['front', [corner(0, 1, 0), corner(1, 1, 0), corner(1, 1, 1), corner(0, 1, 1)], at.z],
        ['back', [corner(1, 0, 0), corner(0, 0, 0), corner(0, 0, 1), corner(1, 0, 1)], negate(at.z)],
        ['right', [corner(1, 1, 0), corner(1, 0, 0), corner(1, 0, 1), corner(1, 1, 1)], at.x],
        ['left', [corner(0, 0, 0), corner(0, 1, 0), corner(0, 1, 1), corner(0, 0, 1)], negate(at.x)],
        ['top', [corner(0, 1, 1), corner(1, 1, 1), corner(1, 0, 1), corner(0, 0, 1)], add(add(at.y, at.x, -rx / sx), at.z, -rz / sz)],
        ['bottom', [corner(0, 0, 0), corner(1, 0, 0), corner(1, 1, 0), corner(0, 1, 0)], negate(at.y)],
      ];
      for (const [side, corners, toward] of sides) {
        if (at.backed && side === 'back') continue;
        const size = Math.hypot(...toward), first = positions.length / 3;
        for (const point of corners) {
          positions.push(...point);
          normals.push(toward[0] / size, toward[1] / size, toward[2] / size);
          colours.push(...tone);
        }
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    } else {
      // A shape pushed out of a wall has its back against the wall, where nothing sees it.
      for (const [side, face] of Object.entries(facesOf(at))) if (!(at.backed && side === 'back')) quad(face.origin, scaled(face.x, face.size[0]), scaled(face.y, face.size[1]), face.z, tone);
    }
  }
  // A part put in only one or two places is not worth a draw of its own: it goes into the one mesh.
  for (const [mesh, { scopes }] of placed) {
    if (scopes.length >= 3) continue;
    placed.delete(mesh);
    for (const at of scopes) {
      const first = positions.length / 3;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        for (let c = 0; c < 3; c++) {
          positions.push(at.origin[c] + at.x[c] * mesh.positions[i] + at.y[c] * mesh.positions[i + 1] + at.z[c] * mesh.positions[i + 2]);
          normals.push(at.x[c] * mesh.normals[i] + at.y[c] * mesh.normals[i + 1] + at.z[c] * mesh.normals[i + 2]);
        }
      }
      for (const c of mesh.colors) colours.push(c);
      for (const index of mesh.indices) indices.push(first + index);
    }
  }
  if (detail === 'mass') {
    // The whole building as one box: the space its pieces take up, in the colour most of its walls have.
    const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity];
    const areas = new Map<string, number>();
    for (const { name, scope: at } of pieces) {
      const [sx, sy, sz] = at.size;
      for (let corner = 0; corner < 8; corner++) {
        const point = add(add(add(at.origin, at.x, corner & 1 ? sx : 0), at.y, corner & 2 ? sy : 0), at.z, corner & 4 ? sz : 0);
        for (let c = 0; c < 3; c++) { low[c] = Math.min(low[c], point[c]); high[c] = Math.max(high[c], point[c]); }
      }
      if (Math.abs(at.z[1]) < 0.5) areas.set(name, (areas.get(name) ?? 0) + sx * sy);
    }
    positions.length = normals.length = colours.length = indices.length = panes.length = 0;
    imaged.clear();
    placed.clear();
    if (pieces.length) {
      const most = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? pieces[0].name;
      const part = parts[most] as Record<string, ContextValue> | undefined;
      const given = colors[most] ?? part?.color;
      const tone = given === undefined ? shadeOf(most) : linear(given, 'colors.' + most, invalid);
      if (lot) {
        // On a footprint, the one shape is the footprint standing as high as the pieces reach.
        const loops = [lot.outline, ...lot.holes], points = loops.flat(), cut = triangulate(lot.outline, lot.holes), tall = high[1] - low[1];
        const corner = ([u, v]: Pt, up: number): Vec3 => [lot.left + u, low[1] + up, lot.front - v];
        for (const [up, toward, turned] of [[tall, [0, 1, 0], false], [0, [0, -1, 0], true]] as const) {
          const first = positions.length / 3;
          for (const point of points) { positions.push(...corner(point, up)); normals.push(...toward); colours.push(...tone); }
          for (let i = 0; i < cut.length; i += 3) indices.push(first + cut[i], first + cut[i + (turned ? 2 : 1)], first + cut[i + (turned ? 1 : 2)]);
        }
        for (const loop of loops) {
          loop.forEach((p, i) => {
            const q = loop[(i + 1) % loop.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
            quad(corner(p, 0), [q[0] - p[0], 0, -(q[1] - p[1])], [0, tall, 0], [(q[1] - p[1]) / length, 0, (q[0] - p[0]) / length], tone);
          });
        }
      } else {
        const box: Scope = { origin: low, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], size: [high[0] - low[0], high[1] - low[1], high[2] - low[2]] };
        for (const face of Object.values(facesOf(box))) quad(face.origin, scaled(face.x, face.size[0]), scaled(face.y, face.size[1]), face.z, tone);
      }
    }
  }
  const result = freeze({
    // One mesh; or that mesh, one more for each image a wall is drawn with, and each part once with its places.
    geometry: (imaged.size || placed.size
      ? { kind: 'merge', geometries: [
        { primitive: 'mesh', positions, indices, normals, colors: colours },
        ...[...imaged].map(([image, group]) => ({ primitive: 'mesh', ...group, image })),
        ...[...placed].map(([mesh, { matrices }]) => ({
          kind: 'instances', matrices,
          geometry: { primitive: 'mesh', positions: mesh.positions, indices: mesh.indices, normals: mesh.normals, colors: mesh.colors },
        })),
      ] }
      : { primitive: 'mesh', positions, indices, normals, colors: colours }) as unknown as ContextValue,
    // The glass of every window, as a mesh of its own, so a scene can give it a shine the walls do not have.
    glass: glassOf({ primitive: 'mesh', positions, indices, normals, colors: colours, glass: panes }) as unknown as ContextValue,
    // Each final piece, as somewhere to put a part: where it is, which way it faces, and how big it is.
    points: pieces.map(({ name, scope: at, index, count }) => ({
      position: at.origin, tangent: at.x, up: at.y, normal: at.z, size: at.size, symbol: name, value: at.size[0], index, count,
    })) as unknown as ContextValue,
  });
  if (results.size >= 32) results.delete(results.keys().next().value!);
  results.set(key, result);
  return result;
}

const results = new Map<string, ContextValues>();
/** Parts that stand in front of a wall or above it: they have no flat stand-in, so lighter levels leave them out. */
const standing = ['geo:portico', 'geo:chimney', 'geo:column', 'geo:balustrade', 'geo:bracket', 'geo:pediment', 'geo:turret'];
/** Parts that need room: in a piece under 0.3 either way they are a plain panel. */
const roomy = ['geo:window', 'geo:door', 'geo:stairs', 'geo:deck', 'geo:portico', 'geo:roof', 'geo:chimney', 'geo:turret', 'geo:storefront'];

/** One building of a kind. The seed picks every number given as a range, the colours, and between alternative rules. */
export function evaluateBuilding({ path, props }: { path: string; props: ContextValues }, kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): ContextValues {
  const invalid: Invalid = message => fail('invalid-geometry', `${path}: ${message}`);
  const { kind = 'victorian', definition, seed, params = {}, colors = {}, detail = 'full', distance, near, far, paint } = props;
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  if (!isRecord(params) || !isRecord(colors) || !isRecord(props.parts ?? {})) return invalid('params, colors and parts must be objects');
  let chosen: BuildingKind;
  if (definition !== undefined) {
    if (!isRecord(definition)) return invalid('definition must be an object');
    const base = typeof definition.kind === 'string' && Object.hasOwn(kinds, definition.kind) ? kinds[definition.kind] : undefined;
    if (definition.kind !== undefined && !base) return invalid('definition.kind must be one of ' + Object.keys(kinds).join(', '));
    // A definition is a whole kind, or changes to a named one.
    chosen = { ...(base ?? { width: 10, depth: 10, floors: 2, params: {}, palettes: {}, parts: {}, rules: [] }), ...definition as object } as BuildingKind;
    if (base) {
      chosen = { ...chosen, params: { ...base.params, ...definition.params as object }, parts: { ...base.parts, ...definition.parts as object } };
    }
  } else if (typeof kind === 'string' && Object.hasOwn(kinds, kind)) chosen = kinds[kind];
  else return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  if (!Array.isArray(chosen.rules) || !chosen.rules.length) return invalid('a definition needs rules');
  if (!(Array.isArray(chosen.palettes) || isRecord(chosen.palettes)) || !isRecord(chosen.parts) || !isRecord(chosen.params)) {
    return invalid('a definition\'s palettes must be a list or an object of named palettes, and its parts and params objects');
  }

  // Every number is drawn in a fixed order, whether or not the node overrides it, so changing one leaves the rest.
  const random = seededRandom(seed);
  const pick = (name: string, range: unknown, given: unknown, whole = false): number => {
    const [low, high] = Array.isArray(range) ? range as unknown[] : [range, range];
    if (typeof low !== 'number' || typeof high !== 'number' || !Number.isFinite(low) || !Number.isFinite(high) || high < low) {
      return invalid(`${name} must be a number or a range such as [2, 3]`);
    }
    const draw = random();
    if (given !== undefined) return typeof given === 'number' && Number.isFinite(given) ? given : invalid(name + ' must be a number');
    return whole ? Math.min(high, Math.floor(low + draw * (high - low + 1))) : low + draw * (high - low);
  };
  // On a footprint the lot is as wide and as deep as the footprint is. The draws are made either way.
  const lot = props.footprint === undefined ? undefined : readFootprint(props.footprint, invalid);
  const width = pick('width', chosen.width, lot?.width ?? props.width), depth = pick('depth', chosen.depth, lot?.depth ?? props.depth);
  const floors = pick('floors', chosen.floors, props.floors, true);
  if (!(floors >= 1 && floors <= 200 && Number.isInteger(floors))) return invalid('floors must be a whole number from 1 to 200');
  const numbers: Record<string, number> = { floors };
  for (const [name, range] of Object.entries(chosen.params)) numbers[name] = pick('params.' + name, range, params[name]);
  for (const [name, value] of Object.entries(params)) if (!(name in numbers)) numbers[name] = pick('params.' + name, value, value);
  // The seed picks a palette; `paint` names one instead. The draw is made either way, so the rest stays the same.
  const palettes = chosen.palettes as Readonly<Record<string, unknown>> | readonly unknown[];
  const names = Object.keys(palettes), drawn = names.length ? names[Math.floor(random() * names.length)] : undefined;
  if (paint !== undefined && (typeof paint !== 'string' || !names.includes(paint))) return invalid('paint must be one of ' + names.join(', '));
  const named = (paint as string | undefined) ?? drawn;
  const palette = named === undefined ? {} : (palettes as Readonly<Record<string, unknown>>)[named];
  if (!isRecord(palette)) return invalid('a palette must be an object of colours');
  const tones: Record<string, ContextValue> = { ...palette as Record<string, ContextValue>, ...colors as Record<string, ContextValue> };
  const parts: Record<string, Record<string, ContextValue>> = {};
  // The node's own `parts` change the kind's, a part at a time: any number or colour of any part is an option.
  const changes = (props.parts ?? {}) as Record<string, ContextValue>;
  for (const name of new Set([...Object.keys(chosen.parts), ...Object.keys(changes)])) {
    const own = (chosen.parts as Record<string, unknown>)[name] ?? {}, change = changes[name] ?? {};
    if (!isRecord(own) || !isRecord(change)) return invalid(`parts.${name} must be an object`);
    parts[name] = Object.fromEntries(Object.entries({ ...own, ...change }).map(([key, value]) => {
      // "@Trim" is one of the building's colours, and "$crown" one of its numbers.
      if (typeof value !== 'string' || !/^[@$]/.test(value)) return [key, value as ContextValue];
      const found = value[0] === '@' ? tones[value.slice(1)] : numbers[value.slice(1)];
      return [key, found === undefined ? invalid(`parts.${name}.${key} names ${value}, which is not a ${value[0] === '@' ? 'colour' : 'number'} of the building`) : found];
    }));
  }
  return evaluateGrammar({
    path,
    props: { rules: chosen.rules as string[], width, height: 0, depth, params: numbers, colors: tones, parts, detail, seed: Math.floor(random() * 2 ** 31),
      ...(distance !== undefined && { distance }), ...(near !== undefined && { near }), ...(far !== undefined && { far }),
      ...(props.surfaces !== undefined && { surfaces: props.surfaces }), ...(props.instances !== undefined && { instances: props.instances }),
      ...(props.footprint !== undefined && { footprint: props.footprint }), ...(props.fronts !== undefined && { fronts: props.fronts }) },
  });
}
