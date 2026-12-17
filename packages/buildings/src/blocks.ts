import { type ContextValue, type ContextValues, fail, freeze } from '@vim3d/core';

import { evaluateBuilding } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import { type Invalid } from './mesh.js';

/** The numbers of `geo:blocks`, as they come. */
export const blockDefaults = { floors: 3, storey: 3.3, tall: 7, house: 10, base: 0, near: 120, far: 420, seed: 1 };
export const blockChoices = { detail: ['panels', 'full', 'mass', 'auto', 'lod'], fronts: ['all', 'facing', 'one'] } as const satisfies Record<string, readonly string[]>;
/**
 * The kinds its buildings are when none are named. `kinds` are those whose walls repeat along any length, for a
 * block of any size; `towers` those of `tall` floors or more; `houses` those for an outline no larger than a house.
 */
export const blockKinds = ['warehouse', 'contemporary', 'georgian'] as const;
export const blockTowers = ['modern', 'contemporary'] as const;
export const blockHouses = ['italianate', 'victorian', 'queenanne', 'edwardian'] as const;
export const blockNotes: Readonly<Record<string, string>> = {
  floors: 'How many floors a building has whose outline gives neither `floors` nor `height`.',
  storey: 'The height of a floor, to reckon how many floors an outline with a `height` has and so whether it is tall. Its building is then given the floors that bring it nearest that height, whatever the floors of its kind are.',
  tall: 'A building of this many floors or more is one of `towers`, and a lower one is one of `kinds` or of `houses`.',
  house: 'A lower building whose outline is no more than this across its shorter way, and no more than two and a half times this across its longer, is one of `houses`: a kind that is one house, and does not repeat along a long wall. 0: none are.',
  base: 'How high the ground is under a building whose outline does not give its own `base`: the building stands on it.',
  near: 'With `detail auto` or `lod`: from this far away, a building is flat panels.',
  far: 'With `detail auto` or `lod`: from this far away, a plain box.',
  seed: 'Another town on the same outlines: other kinds, and other buildings of each.',
};
/** The most outlines, and the most floors a building is given. */
export const blockMost = { lots: 4000, floors: 80 };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Geometry a building gives, a mesh or its levels of detail, lifted by `by`. */
function raised(geometry: unknown, by: number): ContextValue {
  if (!by || !isRecord(geometry)) return geometry as ContextValue;
  if (Array.isArray(geometry.levels)) return { ...geometry, levels: geometry.levels.map((level: Record<string, unknown>) => ({ ...level, geometry: raised(level.geometry, by) })) } as unknown as ContextValue;
  if (!Array.isArray(geometry.positions)) return geometry as ContextValue;
  return { ...geometry, positions: (geometry.positions as number[]).map((value, at) => (at % 3 === 1 ? value + by : value)) } as unknown as ContextValue;
}
/** A number from 0 up to 1 for a place on the ground and a seed, the same every time. */
const chance = (x: number, z: number, seed: number): number => {
  let h = (Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ Math.imul((seed | 0) + 11, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/**
 * A building on every outline. `lots` is a list of outlines on the ground, as map data has them: each a footprint
 * (corners `[x, z]`, or the outline and then its courtyards), or an object with a `footprint` and what is known of
 * the building: its `height` or its `floors`, a `base` (how high its ground is), and a `kind` or a `seed` to fix
 * which one it is. Every wall of every
 * outline is dressed as a wall of its kind: windows by the bay, floors, a cornice and a roof that follows the plan.
 * A building is chosen by where its outline is, so it stays the same one when outlines are added or taken away.
 *
 * A town is many buildings, so each is made as flat panels unless `detail` says otherwise: `full`, every part;
 * `mass`, a box; `auto`, whichever of the three suits how far the building is from `eye`, and only that one is
 * made; `lod`, all three for a renderer to change between, which is three times the work.
 */
export function evaluateBlocks({ path, props, inputs }: { path: string; props: ContextValues; inputs: ContextValues }, kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): ContextValues {
  const invalid: Invalid = message => fail('invalid-geometry', `${path}: ${message}`);
  const number = (name: keyof typeof blockDefaults, least: number, most: number, whole = false): number => {
    const value = props[name] ?? blockDefaults[name];
    return typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most && (!whole || Number.isInteger(value))
      ? value : invalid(`${name} must be a ${whole ? 'whole ' : ''}number from ${least} to ${most}`);
  };
  const choice = <T extends string>(name: keyof typeof blockChoices, from: readonly T[]): T => {
    const value = props[name] ?? from[0];
    return (from as readonly unknown[]).includes(value) ? value as T : invalid(`${name} must be one of ${from.join(', ')}`);
  };
  const house = number('house', 0, 1000), floors = number('floors', 1, blockMost.floors, true), storey = number('storey', 2, 10), tall = number('tall', 1, blockMost.floors + 1, true);
  const ground = number('base', -100000, 100000), near = number('near', 1, 100000), far = number('far', 2, 1000000), seed = number('seed', -1000000, 1000000, true);
  const detail = choice('detail', blockChoices.detail), fronts = choice('fronts', blockChoices.fronts);
  if ((detail === 'lod' || detail === 'auto') && !(far > near)) return invalid('far must be more than near');
  const eye = inputs.eye ?? props.eye ?? [0, 0, 0];
  if (!(Array.isArray(eye) && eye.length === 3 && eye.every(Number.isFinite))) return invalid('eye must be a place: three numbers');
  const named = (name: 'kinds' | 'towers' | 'houses', usual: readonly string[]): readonly string[] => {
    const list = props[name] ?? usual;
    return Array.isArray(list) && list.length && list.every(kind => typeof kind === 'string' && Object.hasOwn(kinds, kind))
      ? list as string[] : invalid(`${name} must be a list of kinds of building: ${Object.keys(kinds).join(', ')}`);
  };
  const low = named('kinds', blockKinds), high = named('towers', blockTowers), small = named('houses', blockHouses);
  const { params, parts, colors, paint } = props;

  const given = inputs.lots ?? props.lots;
  const lots = Array.isArray(given) ? given : isRecord(given) && Array.isArray(given.lots) ? given.lots : undefined;
  if (!lots) return invalid('lots must be a list of outlines: each a footprint, or an object with a footprint and its height, floors, kind or seed');
  if (lots.length > blockMost.lots) return invalid(`lots must be no more than ${blockMost.lots} outlines`);

  const geometries: ContextValue[] = [], glass: ContextValue[] = [];
  lots.forEach((lot: unknown, i: number) => {
    const record = isRecord(lot) ? lot : { footprint: lot }, footprint = record.footprint;
    // The outline, or the first of the outline and its courtyards: where the building is.
    const ring = Array.isArray(footprint) && Array.isArray(footprint[0]) && Array.isArray(footprint[0][0]) ? footprint[0] : footprint;
    if (!Array.isArray(ring) || ring.length < 3 || !ring.every(corner => Array.isArray(corner) && corner.length === 2 && corner.every(Number.isFinite))) {
      return invalid(`lots[${i}] must be a footprint, [x, z] corners, or an object with one`);
    }
    const x = ring.reduce((sum: number, corner: number[]) => sum + corner[0], 0) / ring.length, z = ring.reduce((sum: number, corner: number[]) => sum + corner[1], 0) / ring.length;
    if (record.base !== undefined && !(typeof record.base === 'number' && Number.isFinite(record.base))) return invalid(`lots[${i}].base must be a number`);
    const base = record.base as number | undefined ?? ground;
    for (const name of ['height', 'floors', 'seed'] as const) {
      if (record[name] !== undefined && !(typeof record[name] === 'number' && Number.isFinite(record[name]) && (name === 'seed' ? Number.isSafeInteger(record[name]) : (record[name] as number) > 0))) {
        return invalid(`lots[${i}].${name} must be ${name === 'seed' ? 'a whole number' : 'a number more than 0'}`);
      }
    }
    const storeys = Math.max(1, Math.min(blockMost.floors, Math.round(record.floors as number ?? (record.height === undefined ? floors : record.height as number / storey))));
    const [short, long] = [0, 1].map(axis => Math.max(...ring.map((corner: number[]) => corner[axis])) - Math.min(...ring.map((corner: number[]) => corner[axis]))).sort((a, b) => a - b);
    const from = storeys >= tall ? high : short <= house && long <= house * 2.5 ? small : low;
    if (record.kind !== undefined && !(typeof record.kind === 'string' && Object.hasOwn(kinds, record.kind))) return invalid(`lots[${i}].kind must be one of ${Object.keys(kinds).join(', ')}`);
    const kind = record.kind as string | undefined ?? from[Math.floor(chance(x, z, seed) * from.length)];
    const own = record.seed as number | undefined ?? Math.floor(chance(x, z, seed + 1) * 1000000) + 1;
    const make = (count: number, level: Record<string, ContextValue>): ContextValues => evaluateBuilding({
      path: `${path} lots[${i}]`, props: {
        kind, footprint: footprint as ContextValue, floors: count, seed: own, fronts, ...level,
        ...(params !== undefined && { params }), ...(parts !== undefined && { parts }), ...(colors !== undefined && { colors }), ...(paint !== undefined && { paint }),
      },
    }, kinds);
    // A kind has floors of its own height. Given a height, the plain box of the building is measured and its floors
    // changed to those that come nearest it.
    let count = storeys;
    if (record.floors === undefined && record.height !== undefined) {
      const top = (floorCount: number): number => {
        const { positions } = make(floorCount, { detail: 'mass' }).geometry as unknown as { positions: readonly number[] };
        let most = 0;
        for (let at = 1; at < positions.length; at += 3) most = Math.max(most, positions[at]);
        return most;
      };
      const first = top(count), each = count > 1 ? (first - top(count - 1)) : first;
      if (each > 0) count = Math.max(1, Math.min(blockMost.floors, count + Math.round((record.height as number - first) / each)));
    }
    // With `auto` the one level its distance asks for; with `lod` the building makes all three.
    const built = make(count, detail === 'auto' ? { detail: 'auto', distance: Math.hypot(x - (eye[0] as number), base - (eye[1] as number), z - (eye[2] as number)), near, far } : detail === 'lod' ? { detail, near, far } : { detail });
    geometries.push(raised(built.geometry, base));
    glass.push(raised(built.glass, base));
  });
  return freeze({ geometry: { kind: 'merge', geometries }, glass: { kind: 'merge', geometries: glass } } as unknown as ContextValues);
}
