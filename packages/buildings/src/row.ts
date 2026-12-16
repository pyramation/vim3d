import { type ContextValue, type ContextValues, fail, freeze } from '@vim3d/core';

import { evaluateBuilding } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import { type Invalid } from './mesh.js';

/** The numbers of a row, as they come. */
export const rowDefaults = { count: 6, lot: 8, depth: 14, gap: 0.3, setback: -1, variety: 8, near: 120, far: 420, cell: 64, seed: 1 };
export const rowChoices = { detail: ['lod', 'full', 'panels', 'mass'], surfaces: ['mesh', 'image'] } as const;
/** The kinds a row is made of when none are named: San Francisco's painted houses. */
export const rowKinds = ['italianate', 'victorian', 'queenanne', 'edwardian'] as const;
export const rowNotes: Readonly<Record<string, string>> = {
  count: 'Without `points`: how many lots there are, side by side along x.',
  lot: 'The width of each lot, where a point does not give its own.',
  depth: 'How deep each building is, front wall to back. A shallow lot leaves less.',
  gap: 'The slot left between two neighbours.',
  setback: 'How far the front wall stands back from the front of the lot, for the steps. -1: as far as the longest steps of the row reach, so that no step is on the sidewalk.',
  variety: 'How many different buildings are made. Each is drawn on every lot it is given to, and no two neighbours are the same one.',
  near: 'With `detail lod`: from here, a group of buildings is drawn as flat panels.',
  far: 'With `detail lod`: from here, as plain boxes.',
  cell: 'With `detail lod`: buildings are grouped by squares of ground this wide, and each group changes its level by its own distance.',
  seed: 'Another row: other buildings, in another order.',
};
/** A row makes at most this many different meshes at each level. */
export const rowMost = 96;

type Vec3 = [number, number, number];
type Mesh = { positions: readonly number[]; indices: readonly number[] };
interface Lot { at: Vec3; side: readonly [number, number]; width: number; deep: number }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const triple = (value: unknown): value is Vec3 => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
/** A number from 0 up to 1 for a whole number and a seed, the same every time. */
const chance = (i: number, seed: number): number => {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(seed + 7, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/**
 * `geo:row`: a building on every lot, each lot's front to its street, no two neighbours alike. A few different
 * buildings are made (`variety`) and each is drawn at every lot it is given to. The lots are `points` (each a
 * place, with `side` the way its front looks and `lot` its width and depth), or `count` lots side by side along x
 * with their fronts on the x axis, looking toward +z.
 */
export function evaluateRow({ path, props, inputs }: { path: string; props: ContextValues; inputs: ContextValues }, kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): ContextValues {
  const invalid: Invalid = message => fail('invalid-geometry', `${path}: ${message}`);
  const number = (name: keyof typeof rowDefaults, least: number, most: number, whole = false): number => {
    const value = props[name] ?? rowDefaults[name];
    return typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most && (!whole || Number.isInteger(value))
      ? value : invalid(`${name} must be a ${whole ? 'whole ' : ''}number from ${least} to ${most}`);
  };
  const choice = <T extends string>(name: keyof typeof rowChoices, from: readonly T[]): T => {
    const value = props[name] ?? from[0];
    return (from as readonly unknown[]).includes(value) ? value as T : invalid(`${name} must be one of ${from.join(', ')}`);
  };
  const count = number('count', 1, 2000, true), lot = number('lot', 3, 200), depth = number('depth', 3, 200), gap = number('gap', 0, 20);
  const variety = number('variety', 1, 32, true), near = number('near', 1, 100000), far = number('far', 2, 1000000), cell = number('cell', 10, 100000);
  const seed = number('seed', -1000000, 1000000, true), given = number('setback', -1, 50);
  const detail = choice('detail', rowChoices.detail), surfaces = choice('surfaces', rowChoices.surfaces);
  if (detail === 'lod' && !(far > near)) return invalid('far must be more than near');
  const named = props.kinds ?? rowKinds;
  if (!Array.isArray(named) || !named.length || !named.every(kind => typeof kind === 'string' && Object.hasOwn(kinds, kind))) {
    return invalid('kinds must be a list of kinds of building: ' + Object.keys(kinds).join(', '));
  }
  const { params, parts, colors, paint, floors } = props;

  // The lots: the points given, or a row along x.
  const places = inputs.points ?? props.points;
  let lots: Lot[];
  if (places === undefined) {
    lots = Array.from({ length: count }, (_, i) => ({ at: [(i + 0.5 - count / 2) * lot, 0, 0] as Vec3, side: [0, 1] as const, width: lot, deep: -1 }));
  } else {
    const list = Array.isArray(places) ? places : isRecord(places) ? places.points : undefined;
    if (!Array.isArray(list)) return invalid('points must be a list of places, or what a node gives as places');
    if (list.length > 20000) return invalid('points must be no more than 20000 places');
    lots = list.map((point: unknown, i): Lot => {
      const at = triple(point) ? point : isRecord(point) && triple(point.position) ? point.position : invalid(`points[${i}] must be a place: three numbers, or an object with a position`);
      const record = isRecord(point) ? point : {}, side = record.side ?? [0, 0, 1], size = record.lot;
      if (!triple(side) || Math.hypot(side[0], side[2]) < 1e-9) return invalid(`points[${i}].side must be a direction along the ground`);
      if (size !== undefined && !(Array.isArray(size) && size.length === 2 && size.every(each => Number.isFinite(each) && each > 0))) return invalid(`points[${i}].lot must be a width and a depth`);
      const length = Math.hypot(side[0], side[2]), [width, deep] = (size as [number, number] | undefined) ?? [lot, -1];
      // A point is the middle of its lot: its front is half the lot's depth toward `side`.
      return { at: [at[0], at[1], at[2]], side: [side[0] / length, side[2] / length], width, deep };
    });
  }

  // One building: a variant of a size, at a level. The same one is asked for many times and made once.
  const made = new Map<string, ContextValues>();
  const build = (variant: number, width: number, deep: number, level: string): ContextValues => {
    const key = `${variant} ${width} ${deep} ${level}`, before = made.get(key);
    if (before) return before;
    if (made.size >= rowMost * 3) return invalid(`the lots are of too many sizes: a row makes no more than ${rowMost} different buildings`);
    const built = evaluateBuilding({
      path, props: {
        kind: named[variant % named.length] as string, seed: seed * 131 + variant * 17 + 1, width, depth: deep, detail: level, surfaces, instances: 'off', fronts: 'facing',
        ...(params !== undefined && { params }), ...(parts !== undefined && { parts }), ...(colors !== undefined && { colors }), ...(paint !== undefined && { paint }), ...(floors !== undefined && { floors }),
      },
    }, kinds);
    made.set(key, built);
    return built;
  };
  const round = (value: number): number => Math.round(value * 100) / 100;
  // How far the steps of the row come forward of its front walls: the buildings stand that far back, in one line.
  const reach = (width: number, deep: number): number => {
    let most = 0;
    for (let variant = 0; variant < variety; variant++) {
      const { positions } = build(variant, width, deep, 'full').geometry as unknown as Mesh;
      for (let i = 2; i < positions.length; i += 3) most = Math.max(most, positions[i] - deep / 2);
    }
    return most;
  };
  const backs = new Map<string, number>();

  // Each lot's building: which one, how large, and where it stands.
  const drawn = new Map<string, { variant: number; width: number; deep: number; matrices: number[] }>();
  let last = -1;
  lots.forEach((each, i) => {
    let variant = Math.floor(chance(i, seed) * variety);
    if (variant === last && variety > 1) variant = (variant + 1 + Math.floor(chance(i, seed + 1) * (variety - 1))) % variety;
    last = variant;
    const width = round(Math.max(2, each.width - gap));
    // Without a depth of its own, a lot is as deep as the building and its steps.
    const size = `${width} ${each.deep < 0 ? depth : each.deep}`;
    let back = given;
    if (back < 0) {
      if (!backs.has(size)) backs.set(size, Math.min(reach(width, round(each.deep < 0 ? depth : Math.max(3, Math.min(depth, each.deep * 0.7)))), each.deep < 0 ? 50 : each.deep * 0.4));
      back = backs.get(size)!;
    }
    const deep = round(each.deep < 0 ? depth : Math.max(3, Math.min(depth, each.deep - back)));
    const whole = each.deep < 0 ? deep + back : each.deep, [sx, sz] = each.side;
    // With `points` the place is the middle of the lot; in a row of its own, the lots' fronts are on the x axis.
    const front = places === undefined ? 0 : whole / 2, out = front - back - deep / 2;
    const key = `${variant} ${width} ${deep}`;
    let one = drawn.get(key);
    if (!one) drawn.set(key, one = { variant, width, deep, matrices: [] });
    // Its +z is turned to `side`, about the upright.
    one.matrices.push(sz, 0, -sx, 0, 0, 1, 0, 0, sx, 0, sz, 0, each.at[0] + sx * out, each.at[1], each.at[2] + sz * out, 1);
  });

  // Each different building is one mesh at each level, drawn at all its lots. With levels, the renderer groups the
  // lots by squares of ground and shows each group at the level for its own distance.
  const output = (which: 'geometry' | 'glass'): ContextValue => {
    const mesh = (one: { variant: number; width: number; deep: number }, level: string): Mesh | null => {
      const found = which === 'glass' && level === 'mass' ? undefined : build(one.variant, one.width, one.deep, level)[which] as unknown as Mesh | undefined;
      return found?.indices?.length ? found : null;
    };
    return {
      kind: 'merge',
      geometries: [...drawn.values()].flatMap((one): unknown[] => {
        if (detail !== 'lod') {
          const only = mesh(one, detail);
          return only ? [{ kind: 'instances', matrices: one.matrices, geometry: only }] : [];
        }
        return [{ kind: 'instances', matrices: one.matrices, cell, levels: [{ distance: 0, geometry: mesh(one, 'full') }, { distance: near, geometry: mesh(one, 'panels') }, { distance: far, geometry: mesh(one, 'mass') }] }];
      }),
    } as unknown as ContextValue;
  };
  return freeze({ geometry: output('geometry'), glass: output('glass') });
}
