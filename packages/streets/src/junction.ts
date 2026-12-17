import { fail } from '@vim3d/core';

import { pavingKinds, sidewalkColors } from './ground.js';
import { colorOf, type Invalid, type Made, made, Mesh, oneOf, type Places, type Props, type Rgb, shade, type Vec3 } from './kit.js';
import { aside, type Flat, layer, markingKinds, markInto, stroke } from './paint.js';
import { standingParts, type StreetPart } from './parts.js';
import { railsInto, roadColors, roadTraffic } from './road.js';
import { type BuiltStreet, type Drawn, streetBuilt, type StreetKinds, streetKinds } from './street.js';
import { coverInto } from './wear.js';

/** The ways into a junction: `east` is toward +x, `south` toward +z. */
export const armNames = ['east', 'west', 'south', 'north'] as const;
export type Arm = typeof armNames[number];
const ways: Readonly<Record<Arm, Flat>> = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };

/** The junctions `geo:junction` knows by name: which ways in each has. */
export const junctionKinds: Readonly<Record<string, { readonly about: string; readonly arms: readonly Arm[] }>> = {
  cross: { about: 'Two streets cross: four ways in, a rounded corner between each two.', arms: ['east', 'west', 'south', 'north'] },
  tee: { about: 'A street ends at another: three ways in, and an unbroken sidewalk across from the one that ends.', arms: ['east', 'west', 'south'] },
  bend: { about: 'A street turns a corner: two ways in, with the sidewalk carried round the outside.', arms: ['east', 'south'] },
};

/** The ground of a junction, as its two streets make it. */
interface Shape {
  /** Half the width of the road that runs along z, and of the one that runs along x. */
  hx: number; hz: number;
  /** The width of the sidewalks beside the road along z, and beside the one along x. */
  wx: number; wz: number;
  radius: number; curb: number; curbWidth: number; gutter: number; crosswalk: number; crossing: string;
  asphalt: Rgb; paving: Rgb; curbColor: Rgb; gutterColor: Rgb; paint: Rgb; pad: Rgb; iron: Rgb;
  /** The joints of the paving: their colour and width, and how long and how deep one piece is. A width of 0: none. */
  jointColor: Rgb; joint: number; unit: readonly [number, number];
  /** The lanes with rails in them, of the road along x and of the one along z: where each lies across its road, and its kind. */
  rails: readonly [readonly { at: number; kind: string }[], readonly { at: number; kind: string }[]]; railColor: Rgb; bedColor: Rgb;
}

/** Where a crossing lies on a way in: how far from the crossing road's curb it starts, and how long it is. None where there is no room. */
const crossingOn = (shape: Shape, arm: Arm): { from: number; long: number } | undefined => {
  const room = arm === 'east' || arm === 'west' ? shape.wx : shape.wz, from = Math.max(0.4, shape.radius * 0.5), long = Math.min(shape.crosswalk, room - from - 0.15);
  return shape.crossing !== 'none' && long >= 1 ? { from, long } : undefined;
};

/**
 * The middle of a junction, about the origin: the asphalt where the roads cross, and in each of its four corners
 * what the ways in on either side call for. Between two ways in, a sidewalk corner with a rounded curb; beside
 * one, the sidewalk carried straight across; beside none, the outside of a bend.
 */
function junctionMesh(shape: Shape, has: (arm: Arm) => boolean): Made {
  const { hx, hz, wx, wz, radius, curbWidth: cw, curb } = shape, mesh = new Mesh(), X = hx + wx, Z = hz + wz;
  mesh.box([-X, -0.25, -Z], [X, 0, Z], shape.asphalt, false, 'd');
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      const px = has(sx > 0 ? 'east' : 'west'), pz = has(sz > 0 ? 'south' : 'north'), world = ([u, v]: Flat): Flat => [sx * u, sz * v];
      const up = (points: readonly Flat[], y: number): Vec3[] => points.map((point): Vec3 => { const [x, z] = world(point); return [x, y, z]; });
      // What this corner is: a sidewalk corner between two ways in, the outside of a bend, or a sidewalk carried
      // straight on beside the one road that passes. A street with no sidewalk leaves its side of a corner bare.
      const lay = px && pz ? (wx && wz ? 'corner' : '') : !px && !pz && wx && wz ? 'outside' : wz && (px || !pz) ? 'along' : wx && (pz || !px) ? 'over' : '';
      if (!lay) continue;
      // The line of the curb, written with the road on its right.
      const turn = Array.from({ length: 9 }, (_, i): Flat => { const angle = (-90 - 90 * i / 8) * Math.PI / 180; return [hx + radius + Math.cos(angle) * radius, hz + radius + Math.sin(angle) * radius]; });
      const line: Flat[] = lay === 'corner' ? [[X, hz], ...turn, [hx, Z]] : lay === 'along' ? [[X, hz], [0, hz]] : lay === 'over' ? [[hx, 0], [hx, Z]] : [[hx, 0], [hx, hz], [0, hz]];
      const back = aside(line, -cw), path = line.map(world);
      // Mirrored, the line is followed the other way, so that the road is still on its right.
      if (sx * sz < 0) path.reverse();
      stroke(mesh, path, -cw / 2, cw, shape.curbColor, curb);
      if (shape.gutter > 0) stroke(mesh, path, shape.gutter / 2, shape.gutter, shape.gutterColor, layer.line);
      for (let i = 0; i + 1 < path.length; i++) {
        const a = path[i], b = path[i + 1];
        mesh.face([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], curb, b[1]], [a[0], curb, a[1]]], shade(shape.curbColor, 0.9), [-(b[1] - a[1]), 0, b[0] - a[0]]);
      }
      // The paving behind the curb, out to the edges of the junction, and its sides where it ends.
      const paved: Flat[][] = lay === 'corner' ? [[[X, Z], ...back]] : lay === 'along' ? [[[X, Z], ...back, [0, Z]]] : lay === 'over' ? [[...back, [X, Z], [X, 0]]]
        : [[[hx + cw, 0], [X, 0], [X, Z], [hx + cw, Z]], [[0, hz + cw], [hx + cw, hz + cw], [hx + cw, Z], [0, Z]]];
      for (const area of paved) mesh.face(up(area, curb), shape.paving, [0, 1, 0]);
      // Its joints. The rows of each sidewalk that comes to this corner run on across it, so that where two meet
      // they make squares; beside a road that passes, the joints across the walk are counted from the middle.
      if (shape.joint > 0) {
        const [long, deep] = shape.unit, r2 = Math.max(0, radius - cw), cx = hx + radius, cz = hz + radius;
        // Round the turn of the curb, the paving begins at the back of the curb's arc.
        const round = (t: number, c: number, other: number, o: number): number => (t >= c ? o : other - Math.sqrt(Math.max(0, r2 * r2 - (c - t) ** 2)));
        // Where the paving begins on a line across the corner, counted from the middle of the junction. None: no paving on that line.
        const vFrom = (u: number): number | undefined => (lay === 'corner' ? (u < hx + cw ? undefined : round(u, cx, cz, hz + cw)) : lay === 'along' ? hz + cw : lay === 'over' ? (u < hx + cw ? undefined : 0) : u >= hx + cw ? 0 : hz + cw);
        const uFrom = (v: number): number | undefined => (lay === 'corner' ? (v < hz + cw ? undefined : round(v, cz, cx, hx + cw)) : lay === 'over' ? hx + cw : lay === 'along' ? (v < hz + cw ? undefined : 0) : v >= hz + cw ? 0 : hx + cw);
        const rows = (from: number, wide: number): number[] => { const count = Math.max(1, Math.round((wide - cw) / deep)); return Array.from({ length: count - 1 }, (_, i) => from + cw + (wide - cw) * (i + 1) / count); };
        const steps = (most: number): number[] => Array.from({ length: Math.max(0, Math.ceil((most - 0.2) / long) - 1) }, (_, i) => (i + 1) * long);
        const us = [...(lay === 'along' ? steps(X) : lay === 'outside' ? steps(hx + cw) : []), ...(lay !== 'along' && wx ? rows(hx, wx) : [])];
        const vs = [...(lay === 'over' ? steps(Z) : lay === 'outside' ? steps(hz + cw) : []), ...(lay !== 'over' && wz ? rows(hz, wz) : [])];
        for (const u of us) { const v = vFrom(u); if (v !== undefined && Z - v > 0.05) stroke(mesh, [world([u, v]), world([u, Z])], 0, shape.joint, shape.jointColor, curb + 0.002); }
        for (const v of vs) { const u = uFrom(v); if (u !== undefined && X - u > 0.05) stroke(mesh, [world([u, v]), world([X, v])], 0, shape.joint, shape.jointColor, curb + 0.002); }
      }
      const z0 = lay === 'corner' || lay === 'along' ? hz : 0, x0 = lay === 'corner' || lay === 'over' ? hx : 0;
      mesh.face(up([[X, z0], [X, Z]], 0).concat(up([[X, Z], [X, z0]], curb)), shade(shape.paving, 0.8), [sx, 0, 0]);
      mesh.face(up([[x0, Z], [X, Z]], 0).concat(up([[X, Z], [x0, Z]], curb)), shade(shape.paving, 0.8), [0, 0, sz]);
      // A pad of studs to feel underfoot where each crossing meets this corner, clear of the turn of the curb.
      const pad = (along: number, least: number, most: number, flip: boolean): void => {
        const middle = Math.max(along, least + 0.6);
        if (middle + 0.6 > most) return;
        const [a0, a1, b0, b1] = [middle - 0.6, middle + 0.6, (flip ? hx : hz) + cw + 0.04, (flip ? hx : hz) + cw + 0.64];
        const corners: Flat[] = flip ? [[b0, a0], [b1, a0], [b1, a1], [b0, a1]] : [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
        mesh.face(up(corners, curb + 0.004), shape.pad, [0, 1, 0]);
      };
      const over = crossingOn(shape, sx > 0 ? 'east' : 'west'), across = crossingOn(shape, sz > 0 ? 'south' : 'north');
      if (px && over && lay !== 'over') pad(hx + over.from + over.long / 2, pz ? hx + radius : hx, X - 0.05, false);
      if (pz && across && lay !== 'along') pad(hz + across.from + across.long / 2, px ? hz + radius : hz, Z - 0.05, true);
    }
  }
  // Rails run on from each way in to the middle, where they meet those of the way in opposite.
  for (const arm of armNames.filter(has)) {
    const [dx, dz] = ways[arm], lies = dz === 0, reach = lies ? X : Z;
    for (const lane of shape.rails[lies ? 0 : 1]) {
      // A way in is its street turned to point out of the junction: its lanes lie across it as its own right hand has them.
      railsInto(lane.kind, (a0, a1, c0, c1, y, color) => {
        const corners = [[a0, c0], [a1, c0], [a1, c1], [a0, c1]].map(([a, c]): Vec3 => [dx * a - dz * (lane.at + c), y, dz * a + dx * (lane.at + c)]);
        mesh.face(corners, color, [0, 1, 0]);
      }, 0, reach, shape.railColor, shape.bedColor, shape.iron);
    }
  }
  // A crossing over each way in, between its two corners.
  for (const arm of armNames.filter(has)) {
    const place = crossingOn(shape, arm), [dx, dz] = ways[arm], lies = dz === 0;
    if (place) markInto(mesh, markingKinds[shape.crossing], [dx * (hx + place.from), dz * (hz + place.from)], [dx, dz], 2 * (lies ? hz : hx) - 0.5, place.long, shape.paint);
  }
  coverInto(mesh, 'manhole', { at: [hx * 0.3, -hz * 0.28], along: [1, 0], y: layer.cover }, 0.68, 0.68, 3, shape.iron, shade(shape.iron, 0.72), [0.004, 0.004, 0.005]);
  return made(mesh);
}

/** A matrix: where a thing stands and which way its +x and +z point, a column at a time. */
const frame = (x: Flat, z: Flat, at: Vec3): number[] => [x[0], 0, x[1], 0, 0, 1, 0, 0, z[0], 0, z[1], 0, ...at, 1];
/** One matrix after another: the second applied first. */
function after(a: readonly number[], b: readonly number[], from = 0): number[] {
  const out: number[] = [];
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) out.push(a[row] * b[from + column * 4] + a[4 + row] * b[from + column * 4 + 1] + a[8 + row] * b[from + column * 4 + 2] + a[12 + row] * b[from + column * 4 + 3]);
  }
  return out;
}
const everywhere = (places: readonly number[][], matrices: readonly number[]): number[] => {
  const out: number[] = [];
  for (const place of places) for (let i = 0; i < matrices.length; i += 16) out.push(...after(place, matrices, i));
  return out;
};
const moved = (place: readonly number[], [x, y, z]: Vec3): Vec3 => [place[0] * x + place[8] * z + place[12], y + place[13], place[2] * x + place[10] * z + place[14]];

export const junctionDefaults = { length: 0, crossLength: -1, corner: 1.5, crosswalk: 3, trees: -1, cars: -1, traffic: -1, people: -1, far: 0, seed: 0, time: 0 };
export const junctionChoices = { crossing: ['zebra', 'ladder', 'lines', 'none'], control: ['none', 'stop', 'signals'] } as const;
export const junctionNotes: Readonly<Record<string, string>> = {
  length: 'How long the street on each way in along x is. 0: the junction alone, for streets of the scene to meet at.',
  crossLength: 'How long the street on each way in along z is. -1: as long as `length`.',
  corner: 'The radius of the curb at each corner. It is never more than the sidewalks leave room for.',
  crosswalk: 'How long each crossing is, along the street it crosses. A narrow sidewalk leaves less.',
  trees: 'How far apart the tree pits of its streets are. 0: none. -1: as the kinds have them.',
  cars: 'The share of the spaces along the curbs of its streets that have a car in them. 0: none. -1: as the kinds have them.',
  traffic: 'How busy the lanes of its streets are, from 0 to 1. -1: as the kinds have them.',
  people: 'How many people are on the sidewalks of its streets, from 0, none, to 1, crowded. -1: as the kinds have them.',
  time: 'How many seconds have gone by: those who walk have walked on and what drives has driven on, each along its own stretch of street and round again. An expression drives it: `expr /geo/town/time "$T"`.',
  far: 'From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always.',
  seed: 'Another shading of the paving and scattering of wear.',
};

/** What a junction or a grid of them comes to: everything made once and drawn where it stands. */
export interface Network { geometry: unknown; lanterns: unknown; trees: Places; lamps: Places }

/**
 * Lays out junctions, each with the ways in it is given, and a street on each way in. Every junction of one shape
 * is one mesh, every street along x is one street, and every street along z another: each is drawn at all its places.
 */
function laid(props: Props, node: string, kinds: StreetKinds, parts: readonly StreetPart[], defaults: Readonly<Record<string, number>>) {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const number = (name: string, least: number, most: number): number => {
    const value = props[name] ?? defaults[name];
    return typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most ? value : invalid(`${name} must be a number from ${least} to ${most}`);
  };
  const named = (name: string, otherwise: string): string => {
    const value = props[name] ?? otherwise;
    return typeof value === 'string' && Object.hasOwn(kinds, value) ? value : invalid(`${name} must be a kind of street: ${Object.keys(kinds).join(', ')}`);
  };
  const street = named('street', 'residential'), cross = named('cross', street);
  const crossing = oneOf(props, 'crossing', junctionChoices.crossing, 'zebra', invalid), control = oneOf(props, 'control', junctionChoices.control, 'none', invalid);
  const corner = number('corner', 0.3, 20), crosswalk = number('crosswalk', 1, 10), trees = number('trees', -1, 500), far = number('far', 0, 100000), seed = number('seed', -2147483648, 2147483647);
  const cars = number('cars', -1, 1), traffic = number('traffic', -1, 1), people = number('people', -1, 1), time = number('time', -1e7, 1e7);
  // A street that comes to a junction paints no crossing of its own, and stops where it is told to.
  const built = (kind: string, length: number): BuiltStreet => streetBuilt({ kind, length, seed, trees, ...(cars >= 0 && { cars }), ...(traffic >= 0 && { traffic }), ...(people >= 0 && { people }), road: { crosswalks: 'none', stops: control === 'none' ? 'none' : 'start' } }, node, kinds, parts, false);
  const along = built(street, 2), over = built(cross, 2), walk = along.walk ?? over.walk ?? {};
  const paving = pavingKinds[typeof walk.paving === 'string' && Object.hasOwn(pavingKinds, walk.paving) ? walk.paving : 'slabs'];
  const tone = (from: Props, name: string, otherwise: string): Rgb => colorOf(from, name, otherwise, invalid);
  const size = (from: Props | undefined, name: string, otherwise: number): number => (typeof from?.[name] === 'number' ? from[name] : otherwise);
  // A sidewalk too narrow to stand on counts as none.
  const wide = (from: Props | undefined): number => { const width = size(from, 'width', from ? 3 : 0); return width > 0.3 ? width : 0; };
  const wx = wide(over.walk), wz = wide(along.walk), curbWidth = size(walk, 'curbWidth', 0.15);
  const shape: Shape = {
    hx: over.width / 2, hz: along.width / 2, wx, wz, radius: Math.max(0.3, Math.min(corner, (wx || wz) - curbWidth - 0.2, (wz || wx) - curbWidth - 0.2)),
    curb: size(walk, 'curb', 0.15), curbWidth, gutter: size(walk, 'gutter', 0.45), crosswalk, crossing,
    asphalt: tone(along.road, 'color', roadColors.color), paving: tone(walk, 'color', paving.colors?.color ?? sidewalkColors.color),
    curbColor: tone(walk, 'curbColor', sidewalkColors.curbColor), gutterColor: tone(walk, 'gutterColor', sidewalkColors.gutterColor),
    paint: tone(along.road, 'crossingColor', roadColors.crossingColor), pad: tone({}, 'pad', '#c9a227'), iron: tone(along.road, 'coverColor', roadColors.coverColor),
    jointColor: tone(walk, 'jointColor', paving.colors?.jointColor ?? sidewalkColors.jointColor), joint: size(walk, 'joint', -1) < 0 ? paving.joint : size(walk, 'joint', 0),
    // Pieces as the walk has them, but none smaller than a hand's breadth of lines would show: small bricks are drawn in threes.
    rails: [along, over].map(one => roadTraffic(one.road, node).lanes.filter(lane => lane.kind === 'tracks' || lane.kind === 'cable').map(lane => ({ at: (lane.z0 + lane.z1) / 2, kind: lane.kind }))) as unknown as Shape['rails'],
    railColor: tone(along.road, 'railColor', roadColors.railColor), bedColor: tone(along.road, 'bedColor', roadColors.bedColor),
    unit: paving.unit.map(one => Math.max(0.3, one * (size(walk, 'slab', 0) > 0 ? size(walk, 'slab', 0) / paving.unit[0] : 1))) as [number, number],
  };
  const X = shape.hx + wx, Z = shape.hz + wz;
  const part = (type: string): StreetPart => parts.find(one => one.type === type) ?? invalid(`there is no part ${type}`);

  /** Everything, for junctions at these places with these ways in, and streets this long on them. */
  const network = (nodes: readonly { at: Flat; arms: readonly Arm[] }[], length: number, crossLength: number, more: readonly Drawn[] = []): Network => {
    const grounds: Drawn[] = [...more], standing: (Drawn & { tall: boolean })[] = [], lanterns: Drawn[] = [], trees2: Places = { points: [] }, lamps: Places = { points: [] };
    // The middles, one mesh for each set of ways in.
    const middles = new Map<string, Drawn>();
    for (const { at, arms } of nodes) {
      const key = armNames.filter(arm => arms.includes(arm)).join(' ');
      if (!middles.has(key)) middles.set(key, { geometry: junctionMesh(shape, arm => arms.includes(arm)), matrices: [] });
      middles.get(key)!.matrices.push(...frame([1, 0], [0, 1], [at[0], 0, at[1]]));
    }
    grounds.push(...middles.values());
    const fleet = new Map<string, Drawn & { tall: boolean }>(), strings = new Map<string, Drawn & { lantern?: Made }>();
    // The streets: one along x and one along z, each standing on every way in of its own.
    for (const [lies, long, sample] of [[true, length, along], [false, crossLength, over]] as const) {
      // A way in toward the west or the north is the same street turned half way round.
      const turned: boolean[] = [];
      const places = nodes.flatMap(({ at, arms }) => arms.filter(arm => (ways[arm][1] === 0) === lies).map(arm => {
        const [dx, dz] = ways[arm], out = (lies ? X : Z) + long / 2;
        turned.push(dx + dz < 0);
        return frame([dx, dz], [-dz, dx], [at[0] + dx * out, 0, at[1] + dz * out]);
      }));
      if (long < 2 || !places.length) continue;
      const one = long === 2 ? sample : built(lies ? street : cross, long);
      grounds.push({ geometry: one.ground, matrices: places.flat() });
      for (const thing of one.standing) standing.push({ geometry: thing.geometry, tall: thing.tall, matrices: everywhere(places, thing.matrices) });
      for (const light of one.lanterns) lanterns.push({ geometry: light.geometry, matrices: everywhere(places, light.matrices) });
      // What is strung along a street keeps to one side of it all the way, across every junction.
      places.forEach((place, index) => {
        for (const each of one.strings(turned[index], lies ? X : Z)) {
          const key = `${lies} ${turned[index]} ${each.key}`;
          if (!strings.has(key)) strings.set(key, { geometry: each.geometry, lantern: each.lantern, matrices: [] });
          for (let i = 0; i < each.matrices.length; i += 16) strings.get(key)!.matrices.push(...after(place, each.matrices, i));
          for (const light of each.lights) lamps.points.push({ ...light, position: moved(place, light.position) });
        }
      });
      // Each stretch of street has cars of its own: the same few cars, standing at other places.
      places.forEach((place, index) => {
        for (const [key, matrices] of one.fleet(index * 2 + (lies ? 1 : 2), time)) {
          if (!fleet.has(key)) fleet.set(key, { geometry: one.car(key, time), tall: false, matrices: [] });
          for (let i = 0; i < matrices.length; i += 16) fleet.get(key)!.matrices.push(...after(place, matrices, i));
        }
      });
      for (const place of places) {
        for (const tree of one.trees.points) trees2.points.push({ position: moved(place, tree.position) });
        for (const light of one.lamps.points) lamps.points.push({ ...light, position: moved(place, light.position) });
      }
    }
    for (const each of strings.values()) {
      standing.push({ geometry: each.geometry, matrices: each.matrices, tall: true });
      if (each.lantern) lanterns.push({ geometry: each.lantern, matrices: each.matrices });
    }
    // People before cars, so that what a street has without cars is the start of what it has with them.
    standing.push(...[...fleet].filter(([key]) => key.startsWith('person:')).map(([, one]) => one), ...[...fleet].filter(([key]) => !key.startsWith('person:')).map(([, one]) => one));
    // What tells traffic to stop: at the corner on the right of each way in, facing those who arrive by it.
    if (control !== 'none') {
      const posts = new Map<string, { made: { geometry: Made; lantern?: Made; points?: Places }; places: number[][] }>();
      for (const { at, arms } of nodes) {
        for (const arm of arms) {
          const [dx, dz] = ways[arm], lies = dz === 0, right: Flat = [dz, -dx], own = lies ? wz : wx;
          // On the corner, behind its pad of studs; where there is no corner, on the sidewalk of the way in, or beside its road.
          const out = (lies ? X : Z) + (wx && wz ? -0.45 : 0.6), side = (lies ? shape.hz : shape.hx) + (own ? Math.min(shape.curbWidth + 1, Math.max(0.6, own - 0.4)) : 0.6);
          const stand: Vec3 = [at[0] + dx * out + right[0] * side, own ? shape.curb : 0, at[1] + dz * out + right[1] * side];
          const key = control === 'stop' ? 'stop' : lies ? 'green' : 'red';
          if (!posts.has(key)) {
            posts.set(key, {
              places: [],
              made: (control === 'stop' ? part('geo:sign').make({ kind: 'stop' }, node)
                : part('geo:signal').make({ kind: 'mast', lit: key, arm: Math.max(2.5, Math.min(7, (lies ? shape.hz : shape.hx) * 0.9)) }, node)) as { geometry: Made; lantern?: Made; points?: Places },
            });
          }
          // A sign faces those who arrive; a signal's arm reaches over their lanes and its lights face them.
          posts.get(key)!.places.push(control === 'stop' ? frame([dz, -dx], [dx, dz], stand) : frame([dx, dz], [-right[0], -right[1]], stand));
        }
      }
      for (const { made: post, places } of posts.values()) {
        standing.push({ geometry: post.geometry, tall: true, matrices: places.flat() });
        if (post.lantern?.indices.length) lanterns.push({ geometry: post.lantern, matrices: places.flat() });
        for (const place of places) for (const light of post.points?.points ?? []) lamps.points.push({ ...light, position: moved(place, light.position) });
      }
    }
    const drawn = (which: readonly Drawn[]): unknown[] => which.filter(one => one.matrices.length).map(({ geometry, matrices }) => ({ kind: 'instances', matrices, geometry }));
    const full = { kind: 'merge', geometries: [...drawn(grounds), ...drawn(standing)] };
    return {
      geometry: far > 0 ? { kind: 'lod', levels: [{ distance: 0, geometry: full }, { distance: far, geometry: { kind: 'merge', geometries: [...drawn(grounds), ...drawn(standing.filter(one => one.tall))] } }] } : full,
      lanterns: { kind: 'merge', geometries: drawn(lanterns) }, trees: trees2, lamps,
    };
  };
  return { network, number, invalid, shape, X, Z };
}

/**
 * `geo:junction`: where streets meet, about the origin. Its ways in are its `kind`'s, or `arms`; the streets are
 * `street` along x and `cross` along z, and with a `length` one of them stands on each way in.
 */
export function junctionOf(props: Props, node: string, kinds: StreetKinds = streetKinds, parts: readonly StreetPart[] = standingParts): Network {
  const { network, number, invalid } = laid(props, node, kinds, parts, junctionDefaults);
  const kind = oneOf(props, 'kind', Object.keys(junctionKinds), 'cross', invalid), arms = props.arms ?? junctionKinds[kind].arms;
  if (!Array.isArray(arms) || !arms.every(arm => (armNames as readonly unknown[]).includes(arm)) || new Set(arms).size !== arms.length) return invalid(`arms must be a list of ways in, each once: ${armNames.join(', ')}`);
  const length = number('length', 0, 2000), crossLength = number('crossLength', -1, 2000);
  for (const [name, long] of [['length', length], ['crossLength', crossLength]] as const) if (long > 0 && long < 2) return invalid(`${name} must be 0, or 2 or more`);
  return network([{ at: [0, 0], arms: arms as Arm[] }], length, crossLength < 0 ? length : crossLength);
}

export const gridDefaults = { columns: 2, rows: 2, width: 100, depth: 60, lot: 8, lotDepth: 20, corner: 1.5, crosswalk: 3, trees: -1, cars: -1, traffic: -1, people: -1, far: 0, seed: 0, time: 0 };
export const gridChoices = { ...junctionChoices, edges: ['open', 'closed'], ground: ['paved', 'none'], fronts: ['all', 'along'] } as const;
export const gridNotes: Readonly<Record<string, string>> = {
  columns: 'How many blocks there are along x.', rows: 'How many blocks there are along z.',
  width: 'From the middle of one junction to the middle of the next, along x.', depth: 'The same along z.',
  lot: 'About how wide each lot is, along its street. The lots of a block are all one width, which fills it.', lotDepth: 'How deep each lot is, back from the sidewalk. Never more than half the block.',
  corner: junctionNotes.corner, crosswalk: junctionNotes.crosswalk, trees: junctionNotes.trees, cars: junctionNotes.cars, traffic: junctionNotes.traffic, people: junctionNotes.people, time: junctionNotes.time, far: junctionNotes.far, seed: junctionNotes.seed,
};
/** A grid has at most this many junctions. */
export const gridMost = 400;

/**
 * `geo:grid`: blocks of streets, about the origin: streets of one kind along x and of another along z, a junction
 * wherever two meet, and the ground of each block between. `lots` are places to build, each facing its street.
 */
export function gridOf(props: Props, node: string, kinds: StreetKinds = streetKinds, parts: readonly StreetPart[] = standingParts): Network & { lots: Places; blocks: Places } {
  const { network, number, invalid, shape, X, Z } = laid(props, node, kinds, parts, gridDefaults);
  const columns = Math.round(number('columns', 1, 40)), rows = Math.round(number('rows', 1, 40)), width = number('width', 10, 2000), depth = number('depth', 10, 2000);
  const lot = number('lot', 2, 500), lotDepth = number('lotDepth', 2, 500);
  const open = oneOf(props, 'edges', gridChoices.edges, 'open', invalid) === 'open', ground = oneOf(props, 'ground', gridChoices.ground, 'paved', invalid);
  const fronts = oneOf(props, 'fronts', gridChoices.fronts, 'all', invalid);
  if ((columns + 1) * (rows + 1) > gridMost) return invalid(`columns and rows must make no more than ${gridMost} junctions`);
  const length = width / 2 - X, crossLength = depth / 2 - Z;
  if (length < 2 || crossLength < 2) return invalid(`width must be at least ${+(2 * X + 4).toFixed(2)} and depth at least ${+(2 * Z + 4).toFixed(2)}: room for the junctions and a street between them`);
  const nodes: { at: Flat; arms: Arm[] }[] = [];
  for (let i = 0; i <= columns; i++) {
    for (let j = 0; j <= rows; j++) {
      const arms = armNames.filter(arm => open || (arm === 'east' ? i < columns : arm === 'west' ? i > 0 : arm === 'south' ? j < rows : j > 0));
      nodes.push({ at: [(i - columns / 2) * width, (j - rows / 2) * depth], arms });
    }
  }
  // The blocks between: each the same slab of ground, level with the sidewalks, and the same lots round its edge.
  const bx = width / 2 - X, bz = depth / 2 - Z, slab = new Mesh(), lots: Places = { points: [] }, blocks: Places = { points: [] }, places: number[] = [];
  slab.box([-bx, 0, -bz], [bx, shape.curb, bz], shade(shape.paving, 0.82), false, 'd');
  const deep = Math.min(lotDepth, bz);
  // Lots at the two ends of a block face the cross streets, where the block is long enough to leave a lot between them.
  const ends = fronts === 'all' && 2 * bx - 2 * deep >= lot && deep <= bx, run = bx - (ends ? deep : 0);
  const count = Math.max(1, Math.floor(2 * run / lot)), each = 2 * run / count, over = Math.max(1, Math.floor(2 * bz / lot)), eachOver = 2 * bz / over;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const x = (i + 0.5 - columns / 2) * width, z = (j + 0.5 - rows / 2) * depth;
      places.push(...frame([1, 0], [0, 1], [x, 0, z]));
      blocks.points.push({ position: [x, shape.curb, z] });
      // A lot faces its street: `side` is the way its front looks.
      for (const side of [-1, 1]) {
        for (let k = 0; k < count; k++) lots.points.push({ position: [x - run + (k + 0.5) * each, shape.curb, z + side * (bz - deep / 2)], side: [0, 0, side], lot: [each, deep] });
        for (let k = 0; k < (ends ? over : 0); k++) lots.points.push({ position: [x + side * (bx - deep / 2), shape.curb, z - bz + (k + 0.5) * eachOver], side: [side, 0, 0], lot: [eachOver, deep] });
      }
    }
  }
  return { ...network(nodes, length, crossLength, ground === 'paved' ? [{ geometry: made(slab), matrices: places }] : []), lots, blocks };
}
