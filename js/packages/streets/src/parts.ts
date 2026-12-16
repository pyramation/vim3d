import {
  benchColors, benchKinds, benchMesh, bikeRackColors, bikeRackKinds, bikeRackMesh, binColors, binKinds, binMesh, bollardColors, bollardKinds, bollardMesh,
  hydrantColors, hydrantKinds, hydrantMesh, mailboxColors, mailboxKinds, mailboxMesh, meterColors, meterKinds, meterMesh,
  type PartKinds, planterColors, planterKinds, planterParts, signColors, signKinds, signMesh, treeGrateColors, treeGrateKinds, treeGrateMesh,
} from './furniture.js';
import { curbColors, curbDefaults, curbMesh, roadCentres, roadColors, roadCrosswalks, roadDefaults, roadMesh, sidewalkColors, sidewalkDefaults, sidewalkParts } from './ground.js';
import type { Props } from './kit.js';
import { lampColors, lampKinds, lampParts, signalColors, signalKinds, signalParts } from './lights.js';

/** A part of a street, as a node: what it is, what it takes and what it gives. The nodes and the catalogue are both made from these. */
export interface StreetPart {
  readonly type: string;
  readonly about: string;
  /** Its kinds, each with its own numbers: the first is the one it is unless told. */
  readonly kinds?: PartKinds;
  /** Or, with no kinds, its numbers as they come. */
  readonly numbers?: Readonly<Record<string, number>>;
  /** Words it takes from a few: the first of each is the one it has unless told. */
  readonly choices?: Readonly<Record<string, readonly string[]>>;
  readonly colors: Readonly<Record<string, string>>;
  /** Lists it takes. */
  readonly lists?: Readonly<Record<string, string>>;
  /** What it gives besides `geometry`, and what each is. */
  readonly gives?: Readonly<Record<string, string>>;
  readonly make: (props: Props, node: string) => Record<string, unknown>;
}

/** What each number of a part is, by the part's type and the number's name. Lengths are in scene units. */
export const partNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:road': {
    length: 'How long it is, along x.', width: 'From curb to curb.', lanes: 'How many lanes of traffic, shared between the two ways. An odd count is one-way and has no middle line.',
    parking: 'The width of the lane for standing cars along each curb. 0: none.', line: 'How wide a painted line is. 0: no paint.',
    dash: 'How long each dash of a dashed line is.', gap: 'The gap between dashes.', stall: 'How long each parking space is, from tick to tick.', crosswalk: 'How wide a crossing is, along the road.',
  },
  'geo:curb': { length: 'How long it is, along x.', height: 'How high its top is above the road.', width: 'How wide its top is.', gutter: 'The width of the gutter at its foot. 0: none.' },
  'geo:sidewalk': {
    length: 'How long it is, along x.', width: 'From the face of the curb to the back of the paving.', curb: 'How high the curb is.', curbWidth: 'How wide the top of the curb is.',
    gutter: 'The width of the gutter. 0: none.', slab: 'How large each slab of paving is.', joint: 'The width of the joints between slabs.',
    strip: 'The width of a planted strip between the curb and the paving. 0: none.', pits: 'How far apart tree pits are. 0: none.', pit: 'How large each tree pit is.',
    drive: 'How wide each driveway is.', ramp: 'How far back a driveway slopes up to the paving.', seed: 'Another shading of the slabs.',
  },
  'geo:bench': { length: 'How long it is.', height: 'How high the seat is.', depth: 'From front to back.', back: 'How high the back rises above the seat. 0: no back.', slats: 'How many boards make the seat.' },
  'geo:lamp': { height: 'How tall it is, to its top.', arm: 'How far an arm reaches from the post.', arms: 'How many arms or lanterns it has, from 1 to 4, set evenly round the post.', base: 'The radius of its foot.' },
  'geo:signal': { height: 'How tall its post is.', arm: 'How far the arm of a mast reaches over the road.', heads: 'How many sets of lights it carries.' },
  'geo:bollard': { height: 'How tall it is.', radius: 'How thick it is: its radius, or half its width.' },
  'geo:bin': { height: 'How tall it is.', radius: 'Its radius, or half its width.' },
  'geo:hydrant': { height: 'How tall it is.', radius: 'The radius of its barrel.' },
  'geo:bike-rack': { width: 'How wide one hoop, bend or ring is.', height: 'How tall it is.', tube: 'The radius of its tube.', count: 'How many hoops or rings stand one behind another, or how many bends a wave has.', spacing: 'How far apart the hoops or rings stand.' },
  'geo:planter': { length: 'How long it is, or its width across if it is round.', width: 'From front to back.', height: 'How tall it is.' },
  'geo:meter': { height: 'How tall it is.', heads: 'One head or two.' },
  'geo:sign': { height: 'How high its lower edge is above the ground.', size: 'How wide it is.' },
  'geo:mailbox': { height: 'How tall it is.', width: 'How wide it is.', depth: 'From front to back.' },
  'geo:tree-grate': { size: 'How large it is, each way.', hole: 'The width of the hole for the trunk.', bars: 'How many bars it has.' },
};

const solid = (mesh: (props: Props, node: string) => unknown) => (props: Props, node: string) => ({ geometry: mesh(props, node) });

export const streetParts: readonly StreetPart[] = [
  {
    type: 'geo:road', about: 'A road along x: asphalt from curb to curb about z = 0, with its paint: the middle line, lanes, parking, crossings.',
    numbers: roadDefaults, choices: { centre: roadCentres, crosswalks: roadCrosswalks }, colors: roadColors, make: solid(roadMesh),
  },
  { type: 'geo:curb', about: 'A curb along x, its face to the road at z = 0, with a gutter at its foot.', numbers: curbDefaults, colors: curbColors, make: solid(curbMesh) },
  {
    type: 'geo:sidewalk', about: 'A sidewalk along x: a curb with its face at z = 0 and paving in slabs behind it, with a planted strip, tree pits and driveways as asked.',
    numbers: sidewalkDefaults, colors: sidewalkColors, lists: { drives: 'Where along it each driveway crosses: numbers, each a place along x. Each is `drive` wide.' },
    gives: { trees: 'A place for a tree in each pit, or along the planted strip.' }, make: sidewalkParts,
  },
  { type: 'geo:bench', about: 'A bench along x, its front toward +z.', kinds: benchKinds, colors: benchColors, make: solid(benchMesh) },
  {
    type: 'geo:lamp', about: 'A street lamp. An arm, where it has one, reaches toward +z; `arms` sets more of them round the post.', kinds: lampKinds, colors: lampColors,
    gives: { lantern: 'The part of it that is lit, as a mesh of its own, for a scene to make glow.', points: 'Where its lights are: places for lights of the scene.' }, make: lampParts,
  },
  {
    type: 'geo:signal', about: 'A traffic signal. Its lights face +x; the arm of a mast reaches toward +z, over the road.', kinds: signalKinds, choices: { lit: ['green', 'amber', 'red', 'none'] },
    colors: signalColors, gives: { lantern: 'The light that is on, as a mesh of its own, for a scene to make glow.', points: 'Where the lit lights are.' }, make: signalParts,
  },
  { type: 'geo:bollard', about: 'A bollard: a post that keeps wheels off a pavement.', kinds: bollardKinds, colors: bollardColors, make: solid(bollardMesh) },
  { type: 'geo:bin', about: 'A litter bin for a sidewalk or a park.', kinds: binKinds, colors: binColors, make: solid(binMesh) },
  { type: 'geo:hydrant', about: 'A fire hydrant. Its large outlet faces +z.', kinds: hydrantKinds, colors: hydrantColors, make: solid(hydrantMesh) },
  { type: 'geo:bike-rack', about: 'A bike rack across x, to lock a frame to.', kinds: bikeRackKinds, colors: bikeRackColors, make: solid(bikeRackMesh) },
  {
    type: 'geo:planter', about: 'A planter with soil in it, and places for what grows there.', kinds: planterKinds, colors: planterColors,
    gives: { points: 'Places on its soil for plants.' }, make: planterParts,
  },
  { type: 'geo:meter', about: 'A parking meter. Its face is toward +z.', kinds: meterKinds, colors: meterColors, make: solid(meterMesh) },
  { type: 'geo:sign', about: 'A sign on a post, facing +z. It has no lettering.', kinds: signKinds, colors: signColors, make: solid(signMesh) },
  { type: 'geo:mailbox', about: 'A post box. Its flap is toward +z.', kinds: mailboxKinds, colors: mailboxColors, make: solid(mailboxMesh) },
  { type: 'geo:tree-grate', about: 'A grate that lies round the foot of a street tree.', kinds: treeGrateKinds, colors: treeGrateColors, make: solid(treeGrateMesh) },
];

/** Every colour a part takes by name: its own and any a kind of it has of its own. */
export const partColors = (part: StreetPart): string[] =>
  [...new Set([...Object.keys(part.colors), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.colors ?? {}))])];
/** Every number a part takes by name. */
export const partNumbers = (part: StreetPart): string[] =>
  [...new Set([...Object.keys(part.numbers ?? {}), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.numbers))])];
