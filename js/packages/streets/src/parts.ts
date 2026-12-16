import {
  benchColors, benchKinds, benchMesh, bikeRackColors, bikeRackKinds, bikeRackMesh, binColors, binKinds, binMesh, bollardColors, bollardKinds, bollardMesh,
  hydrantColors, hydrantKinds, hydrantMesh, mailboxColors, mailboxKinds, mailboxMesh, meterColors, meterKinds, meterMesh,
  type PartKinds, planterColors, planterKinds, planterParts, signColors, signKinds, signMesh, treeGrateColors, treeGrateKinds, treeGrateMesh,
} from './furniture.js';
import { curbColors, curbDefaults, curbMesh, curbPaints, pavingKinds, sidewalkColors, sidewalkDefaults, sidewalkParts } from './ground.js';
import type { Props } from './kit.js';
import { lampColors, lampKinds, lampParts, signalColors, signalKinds, signalParts } from './lights.js';
import { lineColors, lineKinds, lineMesh, markingColors, markingKinds, markingMesh, paints } from './paint.js';
import { laneTypes, roadChoices, roadColors, roadDefaults, roadKinds, roadMesh } from './road.js';
import {
  barrierColors, barrierKinds, barrierMesh, coneColors, coneKinds, coneMesh, newsboxColors, newsboxKinds, newsboxMesh, poleColors, poleKinds, poleParts,
  shelterColors, shelterKinds, shelterMesh,
} from './roadside.js';
import { tramColors, tramKinds, tramMesh } from './trams.js';
import { carChoices, carColors, carKinds, carParts, motorcycleChoices, motorcycleColors, motorcycleKinds, motorcycleMesh } from './vehicles.js';
import { coverColors, coverKinds, coverMesh, patchColors, patchKinds, patchMesh } from './wear.js';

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
  /** Words it takes as they are written, each with what it is unless told. */
  readonly words?: Readonly<Record<string, string>>;
  /** Tables of things it knows by name, for the catalogue: a title, a line about them, and each with what it is. */
  readonly tables?: readonly { readonly title: string; readonly about: string; readonly rows: Readonly<Record<string, string>> }[];
  /** Where it belongs in the catalogue. */
  readonly group: 'ground' | 'paint' | 'stands';
  /** What it gives besides `geometry`, and what each is. */
  readonly gives?: Readonly<Record<string, string>>;
  /**
   * It is joined to the next of its kind (a pole, by its wires): a street stands them evenly along its length and
   * tells each how far the next is with `span`, and `ahead` or `back` where one way is another length.
   */
  readonly strung?: boolean;
  readonly make: (props: Props, node: string) => Record<string, unknown>;
}

/** What each number of a part is, by the part's type and the number's name. Lengths are in scene units. */
export const partNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:road': {
    length: 'How long it is, along x.', width: 'From curb to curb. With a section, the lanes of traffic are widened or narrowed to make it up.',
    lanes: 'With no section: how many lanes of traffic, shared between the two ways. An odd count is one-way and has no middle line.',
    parking: 'With no section: the width of the lane for standing cars along each curb. 0: none.', line: 'How wide a painted line is. 0: no paint.',
    dash: 'How long each dash of a dashed line is.', gap: 'The gap between dashes.', stall: 'How long each parking space is, from tick to tick.', crosswalk: 'How wide a crossing is, along the road.',
    symbols: 'How far apart the bicycles of a bike lane are painted, and the arrows of a turning lane; a bus lane is lettered two thirds as often. 0: none.',
    covers: 'How far apart manholes are, each in a lane of traffic, some with a valve cap or a lid beside them. 0: none.', drains: 'How far apart the storm drains in each gutter are. 0: none.',
    wear: 'From 0, a new road, to 1, an old one: mends, sealed cracks, stains and potholes.', seed: 'Another scattering of covers and wear.',
  },
  'geo:line': { length: 'How long it is, along x, where it has no `path`.', width: 'How wide one stripe of it is.', dash: 'How long each dash is.', gap: 'The gap between dashes.' },
  'geo:marking': { length: 'From its foot to its head, the way traffic travels.', width: 'How wide it is, across the lane.' },
  'geo:cover': { length: 'How long it is.', width: 'How wide it is. A round one is this across.', bars: 'How many bars a grate has, rings a manhole has, or squares a lid has along it.' },
  'geo:patch': { length: 'How long it is, along x.', width: 'How wide it is.', seed: 'Another shape of it.' },
  'geo:curb': { length: 'How long it is, along x.', height: 'How high its top is above the road.', width: 'How wide its top is.', gutter: 'The width of the gutter at its foot. 0: none.' },
  'geo:sidewalk': {
    length: 'How long it is, along x.', width: 'From the face of the curb to the back of the paving.', curb: 'How high the curb is.', curbWidth: 'How wide the top of the curb is.',
    gutter: 'The width of the gutter. 0: none.', slab: 'How large each piece of paving is, along the walk. 0: the size the paving comes in.', joint: 'The width of the joints between pieces. -1: the width the paving comes with.',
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
  'geo:shelter': {
    length: 'How long it is, along x.', depth: 'From its back wall to the front of its roof.', height: 'To the underside of its roof.', bench: 'From 0.5, a bench inside.',
    panel: 'From 0.5, one end is closed by a lit panel for a poster.', back: 'Its back and ends: 0 open, 1 glass, 2 solid.',
  },
  'geo:pole': {
    height: 'How tall it is.', arms: 'How many cross arms it has, one under another.', arm: 'The length of a cross arm.', wires: 'How many wires each arm carries.',
    lines: 'How many thicker cables hang lower down.', transformer: 'From 0.5, a transformer hangs under its arms.', span: 'How far it is to the next pole: its wires reach half that far each way. 0: no wires.', ahead: 'The span toward +x, where it is not `span`. -1: as `span`.', back: 'The span toward -x. -1: as `span`.',
    sag: 'How far a wire hangs at the middle between two poles.', light: 'From 0.5, a street light on an arm toward +z.',
  },
  'geo:cone': { height: 'How tall it is.', radius: 'Its radius at its foot.', bands: 'How many bands go round it.' },
  'geo:barrier': { length: 'How long it is.', height: 'How tall it is.', depth: 'How far its feet reach, front to back.' },
  'geo:newsbox': { height: 'How tall it is.', width: 'How wide one box is.', depth: 'From front to back.', count: 'How many boxes stand side by side.' },
  'geo:tram': {
    length: 'From end to end.', width: 'Across.', height: 'To the top of its roof.', floor: 'How high its floor is above the rails.',
    open: 'The share of its length, at the front, that has no walls: posts, benches that face the street, and a board to stand on.', windows: 'How many windows each side of its closed part has.',
    clerestory: 'From 0.5, a raised strip with small windows along its roof.', pole: 'What reaches the wire: 0 nothing, 1 a pole that trails behind, 2 an arm that folds.', taper: 'How far from each end it begins to narrow: a rounded end. 0: square.',
  },
  'geo:car': {
    length: 'From bumper to bumper.', width: 'Across, without its mirrors.', height: 'To its roof.', wheelbase: 'From the front axle to the back one.', wheel: 'The radius of a wheel.',
    tyre: 'The width of a wheel.', clearance: 'How far its floor is above the road.', hood: 'The height of the bonnet.', belt: 'The height of the line where the body ends and the glass begins.',
    deck: 'The height of the boot, or of the floor of a pickup\'s bed.', cabinBack: 'Where the cabin begins, as a share of the length from the back bumper.',
    roofBack: 'Where the roof begins, likewise: the back window leans from `cabinBack` to here.', roofFront: 'Where the roof ends: the windscreen leans from here to `cabinFront`.',
    cabinFront: 'Where the cabin ends, at the foot of the windscreen.', nose: 'How wide the front is, as a share of the width: less than 1 and the body narrows to its nose.',
    tail: 'How wide the back is, likewise.', roof: 'How wide the roof is, as a share of the width at the belt.', ride: 'Raises the body on its wheels, or with less than 0 lowers it.',
    steer: 'How far the front wheels are turned, in degrees: to the left with more than 0.', scoop: 'From 0.5, a scoop on the bonnet.', rearWheel: 'How much larger the back wheels are than the front.',
    rim: 'The radius of the rim of a wheel. 0: as its `wheels` have it.', noseLength: 'How long the nose is ahead of the bonnet. 0: 6% of the length; a bus has a short one for a flat front.',
    bed: 'From 0.5, the deck behind the cabin is an open bed.', board: 'From 0.5, an open car carries a surfboard in its other seat.',
  },
  'geo:motorcycle': {
    wheelbase: 'From the front axle to the back one.', wheel: 'The radius of a wheel.', tyre: 'The width of a wheel.', rake: 'How far its fork leans back, in degrees.', seat: 'The height of its seat.',
    bars: 'How far its handlebars rise above the head of the fork.', steer: 'How far the front wheel is turned, in degrees: to the left with more than 0.',
  },
};

const solid = (mesh: (props: Props, node: string) => unknown) => (props: Props, node: string) => ({ geometry: mesh(props, node) });

export const streetParts: readonly StreetPart[] = [
  {
    type: 'geo:road', group: 'ground', about: 'A road along x: asphalt from curb to curb about z = 0, with its paint. It is a `kind`, or a `section` of your own: its lanes from the left curb to the right.',
    kinds: roadKinds, numbers: roadDefaults, choices: roadChoices, colors: roadColors,
    lists: { section: 'Its lanes from the left curb (z below 0) to the right, each a few words: what it is, then its width, its direction (`forward` along +x, `back`, `both`) or its kind, as wanted. A line can be named between two lanes: its paint, then its kind.' },
    tables: [
      { title: 'Lane', about: 'What a lane of a `section` can be. The words after its name can be a width, a direction, and one of its kinds.', rows: Object.fromEntries(Object.entries(laneTypes).map(([name, lane]) => [name, `${lane.about} ${lane.width} wide unless told.`])) },
    ],
    make: solid(roadMesh),
  },
  {
    type: 'geo:curb', group: 'ground', about: 'A curb along x, its face to the road at z = 0, with a gutter at its foot.', numbers: curbDefaults, choices: { paint: curbPaints }, colors: curbColors, make: solid(curbMesh),
  },
  {
    type: 'geo:sidewalk', group: 'ground', about: 'A sidewalk along x: a curb with its face at z = 0 and paving behind it, with a planted strip, tree pits, driveways and painted curbs as asked.',
    numbers: sidewalkDefaults, choices: { paving: Object.keys(pavingKinds) }, colors: sidewalkColors,
    lists: {
      drives: 'Where along it each driveway crosses: numbers, each a place along x. Each is `drive` wide.',
      zones: `Lengths of curb that are painted, each \`[from, to, paint]\`: the paint is one of ${Object.keys(paints).join(', ')}, or any colour.`,
    },
    tables: [{ title: 'Paving', about: 'What `paving` can be. A paving that has colours of its own keeps them unless `color` or `jointColor` is set.', rows: Object.fromEntries(Object.entries(pavingKinds).map(([name, paving]) => [name, paving.about])) }],
    gives: { trees: 'A place for a tree in each pit, or along the planted strip.' }, make: sidewalkParts,
  },
  {
    type: 'geo:line', group: 'paint', about: 'A painted line along x, or along a `path` of places, in any paint.', kinds: lineKinds, colors: lineColors,
    lists: { path: 'Places for it to run through in place of a straight length, each `[x, z]`. It keeps its width round corners; a path that ends where it began goes all the way round.' }, make: solid(lineMesh),
  },
  {
    type: 'geo:marking', group: 'paint', about: 'A sign painted on a road, its middle at the origin, drawn to be read by traffic that travels along +x.', kinds: markingKinds, colors: markingColors,
    words: { text: 'STOP' }, make: solid(markingMesh),
  },
  { type: 'geo:cover', group: 'paint', about: 'An iron cover lying in a road or a sidewalk, its length along x.', kinds: coverKinds, colors: coverColors, make: solid(coverMesh) },
  { type: 'geo:patch', group: 'paint', about: 'Wear on a road, lying at the origin with its length along x.', kinds: patchKinds, colors: patchColors, make: solid(patchMesh) },
  { type: 'geo:bench', group: 'stands', about: 'A bench along x, its front toward +z.', kinds: benchKinds, colors: benchColors, make: solid(benchMesh) },
  {
    type: 'geo:lamp', group: 'stands', about: 'A street lamp. An arm, where it has one, reaches toward +z; `arms` sets more of them round the post.', kinds: lampKinds, colors: lampColors,
    gives: { lantern: 'The part of it that is lit, as a mesh of its own, for a scene to make glow.', points: 'Where its lights are: places for lights of the scene.' }, make: lampParts,
  },
  {
    type: 'geo:signal', group: 'stands', about: 'A traffic signal. Its lights face +x; the arm of a mast reaches toward +z, over the road.', kinds: signalKinds, choices: { lit: ['green', 'amber', 'red', 'none'] },
    colors: signalColors, gives: { lantern: 'The light that is on, as a mesh of its own, for a scene to make glow.', points: 'Where the lit lights are.' }, make: signalParts,
  },
  { type: 'geo:bollard', group: 'stands', about: 'A bollard: a post that keeps wheels off a pavement.', kinds: bollardKinds, colors: bollardColors, make: solid(bollardMesh) },
  { type: 'geo:bin', group: 'stands', about: 'A litter bin for a sidewalk or a park.', kinds: binKinds, colors: binColors, make: solid(binMesh) },
  { type: 'geo:hydrant', group: 'stands', about: 'A fire hydrant. Its large outlet faces +z.', kinds: hydrantKinds, colors: hydrantColors, make: solid(hydrantMesh) },
  { type: 'geo:bike-rack', group: 'stands', about: 'A bike rack across x, to lock a frame to.', kinds: bikeRackKinds, colors: bikeRackColors, make: solid(bikeRackMesh) },
  {
    type: 'geo:planter', group: 'stands', about: 'A planter with soil in it, and places for what grows there.', kinds: planterKinds, colors: planterColors,
    gives: { points: 'Places on its soil for plants.' }, make: planterParts,
  },
  { type: 'geo:meter', group: 'stands', about: 'A parking meter. Its face is toward +z.', kinds: meterKinds, colors: meterColors, make: solid(meterMesh) },
  {
    type: 'geo:sign', group: 'stands', about: 'A sign on a post, facing +z, with what it says written on it.', kinds: signKinds, colors: signColors,
    words: { text: '', cross: '' }, make: solid(signMesh),
  },
  { type: 'geo:mailbox', group: 'stands', about: 'A post box. Its flap is toward +z.', kinds: mailboxKinds, colors: mailboxColors, make: solid(mailboxMesh) },
  { type: 'geo:tree-grate', group: 'stands', about: 'A grate that lies round the foot of a street tree.', kinds: treeGrateKinds, colors: treeGrateColors, make: solid(treeGrateMesh) },
  { type: 'geo:shelter', group: 'stands', about: 'A bus shelter. Its back wall is along x at z = 0 and it is open toward +z.', kinds: shelterKinds, colors: shelterColors, make: solid(shelterMesh) },
  {
    type: 'geo:pole', group: 'stands', about: 'A utility pole. Its wires run along x, half a `span` each way, so that poles a `span` apart are joined by them.', kinds: poleKinds, colors: poleColors,
    gives: { lantern: 'The lit part of its street light, where it has one.', points: 'Where its light is: a place for a light of the scene.' }, strung: true, make: poleParts,
  },
  { type: 'geo:cone', group: 'stands', about: 'A cone, a barrel or a post stood in a road to keep traffic off part of it.', kinds: coneKinds, colors: coneColors, make: solid(coneMesh) },
  { type: 'geo:barrier', group: 'stands', about: 'A barrier, its length along x.', kinds: barrierKinds, colors: barrierColors, make: solid(barrierMesh) },
  { type: 'geo:newsbox', group: 'stands', about: 'Newspaper boxes, their doors toward +z.', kinds: newsboxKinds, colors: newsboxColors, words: { text: 'NEWS' }, make: solid(newsboxMesh) },
  {
    type: 'geo:car', group: 'stands', about: 'A vehicle, standing on the road with its front toward +x: a car, a van or a bus. A street parks them along its curbs and drives them in its lanes.', kinds: carKinds, choices: carChoices, colors: carColors,
    gives: { glass: 'With `glass clear`: its windows, as a mesh of their own, for a scene to draw so that the seats show through.' }, make: carParts,
  },
  {
    type: 'geo:motorcycle', group: 'stands', about: 'A motorcycle, standing on its wheels with its front toward +x. A street parks one in a space now and then.',
    kinds: motorcycleKinds, choices: motorcycleChoices, colors: motorcycleColors, make: solid(motorcycleMesh),
  },
  {
    type: 'geo:tram', group: 'stands', about: 'A car that runs on rails in the street, its front toward +x. A street runs them in its lanes that have `tracks` or a `cable`.', kinds: tramKinds, colors: tramColors,
    words: { text: '' }, make: solid(tramMesh),
  },
];

/** Every colour a part takes by name: its own and any a kind of it has of its own. */
export const partColors = (part: StreetPart): string[] =>
  [...new Set([...Object.keys(part.colors), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.colors ?? {}))])];
/** Every number a part takes by name. */
export const partNumbers = (part: StreetPart): string[] =>
  [...new Set([...Object.keys(part.numbers ?? {}), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.numbers))])];
