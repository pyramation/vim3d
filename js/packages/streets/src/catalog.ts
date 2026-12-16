import { gridChoices, gridDefaults, gridNotes, gridOf, junctionChoices, junctionDefaults, junctionKinds, junctionNotes, junctionOf } from './junction.js';
import { paints } from './paint.js';
import { partColors, partNotes, partNumbers, type StreetPart, streetParts } from './parts.js';
import { type StreetDefinition, type StreetKinds, streetKinds, streetOf } from './street.js';

/**
 * The catalogue: every part of a street and every kind of street the package knows, described as data, each with
 * a scene that shows it. `docs/streets/README.md` is written from this, so a host can list the same things.
 */
export interface StreetPicture { readonly name: string; readonly labels: readonly string[]; readonly scene: string; readonly size: readonly [number, number] }

export interface CatalogPart {
  readonly type: string;
  readonly about: string;
  /** Its kinds, each with what it is and the numbers and colours it comes with. None: the part has no kinds. */
  readonly kinds: readonly { readonly name: string; readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors: Readonly<Record<string, string>>; readonly choices: Readonly<Record<string, string>>; readonly words: Readonly<Record<string, string>>; readonly section?: readonly string[] }[];
  /** Its numbers: what each means, and what it is as it comes where the part has no kinds. */
  readonly numbers: readonly { readonly name: string; readonly value?: number; readonly note: string }[];
  readonly choices: readonly { readonly name: string; readonly from: readonly string[] }[];
  readonly colors: readonly { readonly name: string; readonly value: string }[];
  readonly lists: readonly { readonly name: string; readonly note: string }[];
  /** What it gives besides `geometry`. */
  readonly gives: readonly { readonly name: string; readonly note: string }[];
  /** Words it takes as written, and what each is unless told. */
  readonly words: readonly { readonly name: string; readonly value: string }[];
  /** Things it knows by name that are not kinds of it: the lanes of a road, the pavings of a sidewalk. */
  readonly tables: readonly { readonly title: string; readonly about: string; readonly rows: readonly { readonly name: string; readonly about: string }[] }[];
  /** Where it belongs: the ground itself, what lies on it, or what stands on it. */
  readonly group: StreetPart['group'];
  /** Its first picture, and all of them. */
  readonly picture: StreetPicture;
  readonly pictures: readonly StreetPicture[];
}

/** How much there is of a street: what is made, and what that comes to when every part is drawn at every place. */
export interface StreetWeight { readonly things: number; readonly made: number; readonly drawn: number }

export interface StreetCatalog {
  readonly parts: readonly CatalogPart[];
  readonly streets: readonly { readonly name: string; readonly about: string; readonly definition: StreetDefinition; readonly weight: StreetWeight; readonly picture: StreetPicture }[];
  /** One street after dark, with its lanterns made to glow. */
  readonly night: StreetPicture;
  /** Where streets meet: a junction, and a grid of blocks. */
  readonly networks: readonly CatalogNetwork[];
}

/** A node that lays out more than one street. */
export interface CatalogNetwork {
  readonly type: string;
  readonly about: string;
  /** A scene that uses it, as a scene would write it. */
  readonly example: string;
  readonly settings: readonly { readonly name: string; readonly value: string; readonly note: string }[];
  readonly kinds: readonly { readonly name: string; readonly about: string; readonly arms: readonly string[] }[];
  readonly gives: readonly { readonly name: string; readonly note: string }[];
  /** How much there is of the one in its first picture. */
  readonly weight: StreetWeight;
  readonly pictures: readonly StreetPicture[];
}

const header = (when: string, eye: readonly number[], look: readonly number[], fovy: number, ground: string, note: string): string => `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T${when}:00-07:00
include skies/fair.vim3d
view transform agx
display none

# ${note}

s Cam0
position ${eye.join(' ')}
camera lookat ${look.join(' ')}
fovy ${fovy}
zfar 4000

node /geo/ground geo:pattern
set kind ${ground}
set width 600
set depth 600
add geo
name ground
position 0 -0.03 0
connect /geo/ground/geometry /obj/ground/geometry
`;

/**
 * How each part is pictured: how far apart its kinds stand, where the camera is and what it looks at, how each is
 * turned, how many go in one picture, and settings for the picture alone (for every kind, or by kind).
 */
interface View {
  gap: number; eye: readonly number[]; look: readonly number[]; fovy: number; turn?: number; per?: number; ground?: string; size?: readonly [number, number];
  set?: string; sets?: Readonly<Record<string, string>>;
  /** For a row that has this kind in it, what differs. */
  rows?: Readonly<Record<string, Partial<View>>>;
}
const across = 'set width 2.6\n', yellow = 'set color yellow\n';
const views: Readonly<Record<string, View>> = {
  'geo:road': {
    gap: 22, eye: [0, 52, 92], look: [0, 0, 3], fovy: 31, turn: 90, per: 5, ground: 'concrete', size: [1200, 520],
    set: 'set length 44\nset crosswalks start\nset stops start\nset covers 20\nset drains 22\nset wear 0.35\n',
  },
  'geo:line': {
    gap: 1.7, eye: [0, 13, 27], look: [0, 0, 1], fovy: 26, turn: 90, ground: 'asphalt', set: 'set length 30\n',
    sets: { double: yellow, 'solid-dashed': yellow, 'dashed-solid': yellow, 'double-dashed': yellow },
  },
  'geo:marking': {
    gap: 3.1, eye: [0, 13, 15.5], look: [0, 0, 0.6], fovy: 29, turn: 90, per: 9, ground: 'asphalt',
    sets: { 'stop-bar': across, yield: across, zebra: across, ladder: across, lines: across, hatch: 'set length 5\nset width 1\n' },
  },
  'geo:cover': { gap: 1.6, eye: [0, 4.2, 5.2], look: [0, 0, 0.3], fovy: 31, ground: 'asphalt' },
  'geo:patch': { gap: 2.8, eye: [0, 7, 9], look: [0, 0, 0.4], fovy: 28, turn: 90, ground: 'asphalt', sets: { trench: 'set length 5\n', crack: 'set length 4\n' } },
  'geo:bench': { gap: 2.9, eye: [0.9, 2.4, 8], look: [0, 0.3, 0], fovy: 30, turn: -18 },
  'geo:lamp': { gap: 3, eye: [0, 5, 20.5], look: [0, 4.9, 0], fovy: 30, turn: 90 },
  'geo:signal': { gap: 5, eye: [-1.5, 3.6, 13.5], look: [-1.5, 3.3, 0], fovy: 30, turn: -90 },
  'geo:bollard': { gap: 1.3, eye: [0.6, 1.2, 4.6], look: [0, 0.4, 0], fovy: 26 },
  'geo:bin': { gap: 1.5, eye: [0.6, 1.5, 4.6], look: [0, 0.5, 0], fovy: 26, turn: -15 },
  'geo:hydrant': { gap: 1.2, eye: [0.5, 0.9, 2.6], look: [0, 0.36, 0], fovy: 30, turn: 25 },
  'geo:bike-rack': { gap: 2.6, eye: [1, 1.7, 6.2], look: [0, 0.4, 0], fovy: 26, turn: -25 },
  'geo:planter': { gap: 2.8, eye: [0.8, 2.6, 8.6], look: [0, 0.2, 0], fovy: 28, turn: -15 },
  'geo:meter': { gap: 1.2, eye: [0.4, 1.3, 3.8], look: [0, 0.72, 0], fovy: 28, turn: 15 },
  'geo:mailbox': { gap: 1.5, eye: [1.2, 1.4, 3.6], look: [0, 0.62, 0], fovy: 30, turn: 20 },
  'geo:tree-grate': { gap: 2, eye: [0.8, 1.6, 2.6], look: [0, 0, 0], fovy: 34 },
  'geo:sign': { gap: 1.5, eye: [0.2, 2.5, 8.2], look: [0, 2.45, 0], fovy: 22, turn: 8, per: 5, size: [1200, 330] },
  'geo:shelter': { gap: 6, eye: [1, 2.6, 13], look: [0, 1.3, 0], fovy: 30, turn: 22 },
  'geo:pole': { gap: 9, eye: [3, 6, 34], look: [0, 5.6, 0], fovy: 26, turn: 62, size: [1200, 520], set: 'set span 8\n' },
  'geo:cone': { gap: 1.3, eye: [0.4, 1.1, 4.6], look: [0, 0.45, 0], fovy: 28, turn: 20, ground: 'asphalt' },
  'geo:barrier': { gap: 4.2, eye: [1, 2.4, 13.5], look: [0, 0.75, 0], fovy: 30, turn: 24, ground: 'asphalt' },
  'geo:newsbox': { gap: 2.1, eye: [0.5, 1.3, 5.2], look: [0, 0.62, 0], fovy: 30, turn: 18 },
  'geo:tram': { gap: 1, eye: [0, 4.4, 25], look: [0, 1.7, 0], fovy: 26, turn: -32, per: 1, ground: 'asphalt', size: [1200, 380] },
  'geo:motorcycle': { gap: 3.2, eye: [0, 1.7, 8], look: [0, 0.6, 0], fovy: 26, turn: -36, ground: 'asphalt', size: [1200, 340] },
  // Cars are shown the way they are best looked at: near, on a pale floor, their glass clear so that the seats show.
  'geo:car': {
    gap: 6.6, eye: [0, 2.5, 15.5], look: [0, 0.65, 0], fovy: 21, turn: -38, per: 3, ground: 'concrete', size: [1200, 340], set: 'set glass clear\n',
    // The long ones stand further apart and are seen from further off.
    rows: { bus: { gap: 13.5, eye: [1.5, 3.2, 22.5], look: [1.5, 1, 0] } },
  },
};

/** A row of one node, once for each of a few settings of it, from left to right. */
function row(name: string, type: string, view: View, labels: readonly string[], setting: (label: string) => string, note: string, lit = false, glazed = false): StreetPicture {
  const span = (labels.length - 1) * view.gap, turned = view.turn ? `rotate ${view.turn} 0 1 0\n` : '';
  let scene = header('15:30', view.eye, view.look, view.fovy, view.ground ?? 'concrete', `${note}: ${labels.join(', ')}, from left to right.`);
  labels.forEach((label, i) => {
    // Seen from the far side, the row runs the other way.
    const at = `position ${+((i * view.gap - span / 2) * (view.eye[2] < 0 ? -1 : 1)).toFixed(3)} 0 0\n${turned}`, node = `${type.slice(4)}-${label}`;
    scene += `\nnode /geo/${node} ${type}\n${setting(label)}${view.set ?? ''}${view.sets?.[label] ?? ''}add geo\nname ${node}\n${at}connect /geo/${node}/geometry /obj/${node}/geometry\n`;
    if (lit) scene += `add geo\nname ${node}-light\n${at}emission 2.4 2.1 1.4 1\nconnect /geo/${node}/lantern /obj/${node}-light/geometry\n`;
    // Glass a scene can see through is an object of its own, a quarter solid.
    if (glazed) scene += `add geo\nname ${node}-glass\n${at}diffuse 1 1 1 0.25\nroughness 0.2\nconnect /geo/${node}/glass /obj/${node}-glass/geometry\n`;
  });
  return { name, labels, scene, size: view.size ?? [1200, 420] };
}
/** Rows of so many, where one row would be too long: the first has the name, the next `-2` after it. */
const rows = (name: string, all: readonly string[], per: number, one: (name: string, labels: readonly string[]) => StreetPicture): StreetPicture[] =>
  Array.from({ length: Math.ceil(all.length / per) }, (_, i) => one(i ? `${name}-${i + 1}` : name, all.slice(i * per, (i + 1) * per)));

function partPictures(part: StreetPart): StreetPicture[] {
  const name = part.type.slice(4), lit = Boolean(part.gives && 'lantern' in part.gives);
  if (part.kinds) {
    const view = views[part.type] ?? { gap: 2, eye: [0, 1.5, 6], look: [0, 0.5, 0], fovy: 30 };
    const pictures = rows(name, Object.keys(part.kinds), view.per ?? 99, (called, labels) => row(called, part.type, { ...view, ...labels.map(label => view.rows?.[label]).find(Boolean) }, labels, kind => `set kind ${kind}\n`, part.type, lit, part.type === 'geo:car'));
    if (part.type === 'geo:car') {
      // What is painted on a car, and a few of them with glass to see through.
      const near: View = { ...view, gap: 5, eye: [0, 3, 19], look: [0, 0.7, 0], size: [1200, 340] }, dark: View = { ...near, gap: 7.2, eye: [0, 3, 17.5], set: '' };
      pictures.push(row(`${name}-livery`, part.type, near, part.choices?.livery ?? [], livery => `set livery ${livery}\nset color "#a8352b"\nset bandColor "#efe9da"\n`, `${part.type}, a sedan by livery`, false, true));
      pictures.push(row(`${name}-tinted`, part.type, dark, ['sedan', 'crossover', 'cargo-van', 'shuttle'], kind => `set kind ${kind}\n`, `${part.type} as it comes, its glass tinted and nothing drawn behind it`));
    }
    return pictures;
  }
  // The ground parts: a short length of each, seen from the road side.
  const more = part.type === 'geo:sidewalk' ? 'set length 24\nset pits 8\nset drives [-7]\nset zones [[-1, 5, "red"], [5, 10, "yellow"]]\n' : 'set length 24\n';
  const pictures: StreetPicture[] = [{
    name, labels: [name], size: [1200, 420],
    scene: `${header('15:30', [-9.5, 2.8, -4.2], [-1, 0, 1.6], 44, 'asphalt', `${part.type}.`)}\nnode /geo/part ${part.type}\n${more}add geo\nname part\nconnect /geo/part/geometry /obj/part/geometry\n`,
  }];
  // And each thing it has a choice of that changes how it looks.
  const shown: Readonly<Record<string, View & { choice: string }>> = {
    'geo:sidewalk': { choice: 'paving', gap: 3.5, eye: [0, 6.6, -7], look: [0, 0, 1.2], fovy: 36, per: 5, ground: 'asphalt', set: 'set length 3\nset width 2.4\n' },
    'geo:curb': { choice: 'paint', gap: 2.4, eye: [0, 3.4, -8.5], look: [0, 0, -0.4], fovy: 32, ground: 'asphalt', set: 'set length 2\n' },
  };
  const view = shown[part.type];
  if (view) pictures.push(...rows(`${name}-${view.choice}`, part.choices?.[view.choice] ?? [], view.per ?? 99, (called, labels) => row(called, part.type, view, labels, choice => `set ${view.choice} ${choice}\n`, `${part.type}, by ${view.choice}`)));
  return pictures;
}

/** How a street is pictured: from where, and with which tree in its pits. */
const streetViews: Readonly<Record<string, { eye: readonly number[]; look: readonly number[]; ground: string; tree?: string }>> = {
  residential: { eye: [-41, 2.4, 1.8], look: [10, 2.6, 5], ground: 'concrete', tree: 'set kind tree\nset height 7\nset spread 5\n' },
  bikeway: { eye: [-49, 5.2, 4.4], look: [0, 0.6, -1], ground: 'concrete', tree: 'set kind tree\nset height 6\nset spread 4\n' },
  transit: { eye: [-49, 5.6, 3.2], look: [0, 0.6, -1.5], ground: 'concrete', tree: 'set kind tree\nset height 7\nset spread 4.4\n' },
  main: { eye: [-41, 2.6, 2.6], look: [10, 2.4, 7], ground: 'concrete', tree: 'set kind tree\nset height 6\nset spread 3.6\n' },
  avenue: { eye: [-45, 7, 16.5], look: [6, 1, -2], ground: 'concrete', tree: 'set kind palm\nset height 8\n' },
  alley: { eye: [-26, 2.2, 0.9], look: [10, 1.6, 0], ground: 'concrete' },
  path: { eye: [-24, 2, 2.4], look: [10, 0.9, -0.5], ground: 'grass', tree: undefined },
};

function streetPicture(name: string, label: string, when = '15:30'): StreetPicture {
  const kind = name.replace(/^street-/, '').replace(/-at-night$/, ''), view = streetViews[kind] ?? streetViews.residential, night = when > '20:30' || when < '05:00';
  let scene = `${header(when, view.eye, view.look, 46, view.ground, `${label}.`)}
node /geo/street geo:street
set kind ${kind}
set length 90
add geo
name street
connect /geo/street/geometry /obj/street/geometry
add geo
name lanterns
emission ${night ? '5 4.2 2.6 1' : '1.6 1.5 1.2 1'}
connect /geo/street/lanterns /obj/lanterns/geometry
`;
  // After dark, a light at every lamp.
  if (night) scene += '\nadd light\nname lights\nlight point\nlight intensity 60\nconnect /geo/street/lamps /obj/lights/points\n';
  // A tree of one kind, copied to every place the street has for one.
  if (view.tree) scene += `\nnode /geo/tree geo:plant\n${view.tree}set seed 4\nnode /geo/trees geo:copy\nset orient none\nset instances on\nconnect /geo/street/trees /geo/trees/points\nconnect /geo/tree/geometry /geo/trees/geometry\nadd geo\nname trees\nconnect /geo/trees/geometry /obj/trees/geometry\n`;
  return { name, labels: [label], scene, size: [1200, 460] };
}

const triangles = (value: unknown): { made: number; drawn: number; things: number } => {
  if (typeof value !== 'object' || value === null) return { made: 0, drawn: 0, things: 0 };
  const { kind, geometries, geometry, matrices, indices } = value as Record<string, unknown>;
  if (kind === 'merge' && Array.isArray(geometries)) return geometries.map(triangles).reduce((a, b) => ({ made: a.made + b.made, drawn: a.drawn + b.drawn, things: a.things + b.things }), { made: 0, drawn: 0, things: 0 });
  if (kind === 'instances' && Array.isArray(matrices)) {
    const one = triangles(geometry);
    return { made: one.made, drawn: one.made * matrices.length / 16, things: matrices.length / 16 };
  }
  const count = Array.isArray(indices) ? indices.length / 3 : 0;
  return { made: count, drawn: count, things: 0 };
};

const shown = (name: string, at = ''): string => `add geo\nname ${name}\n${at}connect /geo/${name}/geometry /obj/${name}/geometry\nadd geo\nname ${name}-lit\n${at}emission 1.6 1.5 1.2 1\nconnect /geo/${name}/lanterns /obj/${name}-lit/geometry\n`;
const crossroads = 'node /geo/corner geo:junction\nset street main\nset cross residential\nset length 30\nset control signals\n';
const town = 'node /geo/town geo:grid\nset columns 3\nset rows 2\nset width 96\nset depth 60\nset control stop\n';
const houses = `node /geo/houses geo:row
connect /geo/town/lots /geo/houses/points
add geo
name houses
connect /geo/houses/geometry /obj/houses/geometry
add geo
name glass
roughness 0.08
connect /geo/houses/glass /obj/glass/geometry
node /geo/tree geo:plant
set kind tree
set height 7
set spread 5
node /geo/trees geo:copy
set orient none
set instances on
connect /geo/town/trees /geo/trees/points
connect /geo/tree/geometry /geo/trees/geometry
add geo
name trees
connect /geo/trees/geometry /obj/trees/geometry
`;

function networks(kinds: StreetKinds, parts: readonly StreetPart[]): CatalogNetwork[] {
  const names = list(Object.keys(kinds)), weigh = (built: { geometry: unknown; lanterns: unknown }): StreetWeight => {
    const all = triangles(built.geometry), lit = triangles(built.lanterns);
    return { things: all.things, made: all.made + lit.made, drawn: all.drawn + lit.drawn };
  };
  const settings = (defaults: Readonly<Record<string, number>>, notes: Readonly<Record<string, string>>, choices: Readonly<Record<string, readonly string[]>>, said: Readonly<Record<string, string>>) => [
    { name: 'street', value: '`residential`', note: `The kind of street that runs along x: ${names}.` },
    { name: 'cross', value: 'as `street`', note: 'The kind of street that runs along z.' },
    ...Object.entries(defaults).map(([name, value]) => ({ name, value: String(value), note: notes[name] })),
    ...Object.entries(choices).map(([name, from]) => ({ name, value: '`' + from[0] + '`', note: `${said[name]} One of ${list(from)}.` })),
  ];
  const said = {
    crossing: 'The crossings over each way in.', control: 'What stops traffic: a stop sign on each way in, or signals, green along x and red along z.',
    edges: 'Whether the streets run on past the outermost junctions, or stop at them.', fronts: 'Which streets the lots of a block face: `all`, with the lots at its two ends turned to the cross streets, or only those `along` x.', ground: 'Whether the ground of each block is drawn, level with the sidewalks.',
  };
  const kindly = Object.keys(junctionKinds);
  return [{
    type: 'geo:junction',
    about: 'Where streets meet, about the origin: the asphalt where the roads cross, a sidewalk corner with a rounded curb between each two ways in, a crossing over each, and a pad of studs where a crossing meets a corner. With `length`, a street stands on each way in: `street` along x, `cross` along z.',
    example: crossroads + shown('corner'),
    settings: [
      { name: 'kind', value: '`cross`', note: `${list(kindly)}.` }, { name: 'arms', value: '', note: 'Its ways in, in place of the kind\'s: a list of `east` (toward +x), `west`, `south` (toward +z), `north`.' },
      ...settings(junctionDefaults, junctionNotes, junctionChoices, said),
    ],
    kinds: Object.entries(junctionKinds).map(([name, kind]) => ({ name, about: kind.about, arms: kind.arms })),
    gives: [
      { name: 'lanterns', note: 'The lit part of every lamp and signal.' }, { name: 'trees', note: 'A place for a tree in every pit of its streets.' },
      { name: 'lamps', note: 'Where every light is, with its colour.' },
    ],
    weight: weigh(junctionOf({ street: 'main', cross: 'residential', length: 30, control: 'signals' }, 'catalog', kinds, parts)),
    pictures: [
      { name: 'junction', labels: ['a main street crossed by a residential one, with signals'], size: [1200, 560], scene: `${header('15:30', [-30, 17, 26], [0, 0, 1], 40, 'concrete', 'geo:junction.')}\n${crossroads}${shown('corner')}` },
      {
        name: 'junction-rails', labels: ['a streetcar street crossed by a cable car line: the rails of each run on across'], size: [1200, 560],
        scene: `${header('15:30', [-26, 15, 23], [0, 0, 1], 40, 'concrete', 'geo:junction: rails.')}\nnode /geo/corner geo:junction\nset street streetcar\nset cross cable\nset length 30\nset control signals\nset traffic 1\n${shown('corner')}`,
      },
      {
        name: 'junction-kinds', labels: kindly, size: [1200, 400],
        scene: header('15:30', [0, 84, 70], [0, 0, 2], 30, 'concrete', `geo:junction: ${kindly.join(', ')}, from left to right.`)
          + kindly.map((kind, i) => `\nnode /geo/${kind} geo:junction\nset kind ${kind}\nset length 16\nset control stop\n${shown(kind, `position ${(i - (kindly.length - 1) / 2) * 54} 0 0\n`)}`).join(''),
      },
    ],
  }, {
    type: 'geo:grid',
    about: 'Blocks of streets, about the origin: streets of one kind along x and of another along z, a junction wherever two meet, and the ground of each block between. Every street along x is one street drawn at all its places, and so is every junction of one shape, so a large grid is made as little as a small one.',
    example: town + shown('town') + houses,
    settings: settings(gridDefaults, gridNotes, gridChoices, said),
    kinds: [],
    gives: [
      { name: 'lots', note: 'Places to build: the middle of each lot, with `side`, the way its front looks, and `lot`, its width and depth. `geo:row` of `@vim3d/buildings` stands a different house on each, its front to its street; `geo:copy` with `orient horizontal` stands any one thing on each.' },
      { name: 'blocks', note: 'The middle of each block.' }, { name: 'lanterns', note: 'The lit part of every lamp and signal.' },
      { name: 'trees', note: 'A place for a tree in every pit.' }, { name: 'lamps', note: 'Where every light is, with its colour.' },
    ],
    weight: weigh(gridOf({ columns: 3, rows: 2, width: 96, depth: 60, control: 'stop' }, 'catalog', kinds, parts)),
    pictures: [{ name: 'grid', labels: ['three blocks by two, with a row of houses on its lots'], size: [1200, 620], scene: `${header('15:30', [-170, 120, 215], [-6, 0, 18], 36, 'concrete', 'geo:grid.')}\n${town}${shown('town')}${houses}` },
      { name: 'grid-street', labels: ['the same grid from one of its streets'], size: [1200, 560], scene: `${header('16:40', [-23.5, 2.6, 2.6], [4, 6.4, -14], 58, 'concrete', 'geo:grid, from the street.')}\n${town}${shown('town')}${houses}` }],
  }];
}

/** Everything the package makes, described. */
export function streetCatalog(kinds: StreetKinds = streetKinds, parts: readonly StreetPart[] = streetParts): StreetCatalog {
  return {
    parts: parts.map((part): CatalogPart => ({
      ...(pictures => ({ picture: pictures[0], pictures }))(partPictures(part)),
      type: part.type, about: part.about, group: part.group,
      kinds: Object.entries(part.kinds ?? {}).map(([name, kind]) => ({ name, about: kind.about, numbers: kind.numbers, colors: kind.colors ?? {}, choices: kind.choices ?? {}, words: (kind as { words?: Readonly<Record<string, string>> }).words ?? {}, ...('section' in kind && { section: (kind as { section?: readonly string[] }).section }) })),
      words: Object.entries(part.words ?? {}).map(([name, value]) => ({ name, value })),
      tables: (part.tables ?? []).map(table => ({ title: table.title, about: table.about, rows: Object.entries(table.rows).map(([name, about]) => ({ name, about })) })),
      numbers: partNumbers(part).map(name => ({ name, ...(part.numbers && { value: part.numbers[name] }), note: partNotes[part.type]?.[name] ?? '' })),
      choices: Object.entries(part.choices ?? {}).map(([name, from]) => ({ name, from })),
      colors: partColors(part).map(name => ({ name, value: part.colors[name] ?? '' })),
      lists: Object.entries(part.lists ?? {}).map(([name, note]) => ({ name, note })),
      gives: Object.entries(part.gives ?? {}).map(([name, note]) => ({ name, note })),
    })),
    streets: Object.entries(kinds).map(([name, definition]) => {
      const built = streetOf({ kind: name, length: 90 }, 'catalog', kinds, parts), all = triangles(built.geometry), lit = triangles(built.lanterns);
      return {
        name, about: definition.about ?? '', definition, picture: streetPicture('street-' + name, name),
        weight: { things: all.things, made: all.made + lit.made, drawn: all.drawn + lit.drawn },
      };
    }),
    night: streetPicture('street-main-at-night', 'main, after dark', '21:40'),
    networks: networks(kinds, parts),
  };
}

const list = (names: readonly string[]): string => names.map(name => '`' + name + '`').join(', ');

/** The catalogue as a page of Markdown, with pictures from `images/`. */
export function streetCatalogMarkdown(catalog: StreetCatalog, images = 'images'): string {
  const ground = catalog.parts.filter(part => part.group === 'ground'), lying = catalog.parts.filter(part => part.group === 'paint'), furniture = catalog.parts.filter(part => part.group === 'stands');
  let page = `# Streets

Everything here is made by \`@vim3d/streets\`: the ground between buildings. A whole street is one node; so is each
thing that stands in it. Nothing is a stored model: each is built from a few numbers when the scene is read, and a
street makes each of its parts once and draws it at every place it stands.

This page is written by \`js/packages/streets/scripts/catalog.mjs\` from the package's own data. Lengths are in
scene units, which are metres.

- [A street in three lines](#a-street-in-three-lines): ${catalog.streets.map(street => `[\`${street.name}\`](#${street.name})`).join(', ')}
- [Changing a street](#changing-a-street), [a road by its lanes](#a-road-by-its-lanes), [lit lanterns](#lit-lanterns), [trees](#trees)
- [Where streets meet](#where-streets-meet): ${catalog.networks.map(one => `[\`${one.type}\`](#${one.type.replace(':', '')})`).join(', ')}
- [The ground](#the-ground): ${ground.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [Paint, covers and wear](#paint-covers-and-wear): ${lying.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [What stands in a street](#what-stands-in-a-street): ${furniture.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}

## A street in three lines

    node /geo/street geo:street
    set kind main
    set length 90
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry

The street runs along x with the middle of its road at z = 0.

| Setting | As it comes | Meaning |
| --- | --- | --- |
| \`kind\` | \`residential\` | ${list(catalog.streets.map(street => street.name))}, or \`definition\` for a street of your own. |
| \`length\` | 60 | How long it is. |
| \`trees\` | the kind's own | How far apart its tree pits are. 0: none. |
| \`road\`, \`walk\` | | Settings for its [\`geo:road\`](#georoad) and for the [\`geo:sidewalk\`](#geosidewalk) each side, laid over the kind's own. |
| \`furniture\` | | A list to stand along it in place of the kind's own. |
| \`far\` | 0 | From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always. |
| \`seed\` | 0 | Another shading of the paving. |

It gives \`geometry\`, and three more things: \`lanterns\`, the lit part of every lamp and signal; \`trees\`, a place
for a tree in every pit; and \`lamps\`, where every light is.

`;
  for (const street of catalog.streets) {
    const { road, walk, median, furniture: stands = [] } = street.definition;
    page += `### \`${street.name}\`\n\n![${street.name}](${images}/${street.picture.name}.jpg)\n\n${street.about}\n\n`
      + `Road: ${Object.entries(road ?? {}).map(([key, value]) => `\`${key}\` ${String(value)}`).join(', ')}. `
      + (walk ? `Sidewalk: ${Object.entries(walk).map(([key, value]) => `\`${key}\` ${String(value)}`).join(', ')}. ` : 'No sidewalk. ')
      + (median ? `An island ${median} wide down the middle. ` : '') + (street.definition.grates ? 'A grate in every tree pit.' : '') + '\n\n'
      + '| Along it | Kind | Every | From | Side | Behind the curb | Facing |\n| --- | --- | ---: | ---: | --- | ---: | --- |\n'
      + stands.map(item => `| \`${item.type}\` | ${String((item.props as { kind?: unknown } | undefined)?.kind ?? '')} | ${item.every >= 10000 ? 'once' : item.every} | ${item.start ?? 0} | ${item.sides ?? 'both'} | ${item.sides === 'middle' ? '' : item.back ?? 0.6} | ${item.face ?? 'road'} |\n`).join('')
      + `\nAt 90 long it stands ${street.weight.things} things. It is made as ${Math.round(street.weight.made).toLocaleString('en-US')} triangles, which draw as ${Math.round(street.weight.drawn).toLocaleString('en-US')}.\n\n`;
  }
  page += `## Changing a street

A setting of the road or the sidewalk is laid over the kind's own:

    node /geo/street geo:street
    set kind residential
    set road {"width": 9, "parking": 0, "centre": "dashed"}
    set walk {"width": 4, "strip": 1.2, "drives": [-12, 4, 20]}

A street of your own is a \`definition\`: a \`road\`, a \`walk\` (left out: no sidewalk), a \`median\`, \`grates\`, and
\`furniture\`, a list. Each thing in the list is a part and where it stands: \`type\`, its \`props\`, how far apart
(\`every\`), how far along the first is (\`start\`), which \`sides\` (\`both\`, \`left\`, \`right\`, \`alternate\`, \`middle\`),
how far \`back\` from the face of the curb, and which way it faces (\`road\`, \`walk\`, \`along\`, or \`traffic\`: toward
those who drive on its side). \`from end\` measures \`start\` from the end traffic on its side leaves by: a stop sign.

    node /geo/street geo:street
    set length 40
    set definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}, {"type": "geo:bollard", "every": 2, "back": 0.3}]}

## A road by its lanes

A road is a \`kind\`, or a \`section\` of your own: its lanes from the left curb to the right, each a few words. The
first word is what the lane is; after it, as wanted, come its width, its direction (\`forward\` is along +x) and its
kind. The lines between lanes follow from the lanes: yellow between opposite ways, white dashes between lanes that
go the same way, an unbroken white line beside a bike lane or a bus lane. Where another line is wanted, name it
between the two lanes: its paint, then [its kind](#geoline).

    node /geo/street geo:street
    set kind main
    set road {"section": ["parking", "bike green", "buffer posts", "drive", "yellow solid-dashed", "drive", "bike", "parking angle 5"]}

The same goes for a road on its own, and \`covers\`, \`drains\` and \`wear\` put iron and age into it:

    node /geo/road geo:road
    set section ["white solid", "shoulder", "drive back", "yellow double", "drive", "drive", "white solid"]
    set length 60
    set covers 25
    set wear 0.6

## Lit lanterns

A lamp's post and its lantern come out apart, so that a scene can make the lantern glow. On a street, every
lantern is in \`lanterns\`:

    node /geo/street geo:street
    set kind main
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry
    add geo
    name lanterns
    emission 5 4.2 2.6 1
    connect /geo/street/lanterns /obj/lanterns/geometry

![${catalog.night.labels[0]}](${images}/${catalog.night.name}.jpg)

\`lamps\` are the places of the lights themselves, each with the colour of its lantern. One light of the scene,
given them as its \`points\`, shines at every one:

    node /geo/street geo:street
    set kind main
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry
    add light
    name lights
    light point
    light intensity 60
    connect /geo/street/lamps /obj/lights/points

## Trees

\`trees\` is a place for a tree in every pit. With \`@vim3d/plants\`, one tree drawn at each:

    node /geo/street geo:street
    set kind residential
    node /geo/tree geo:plant
    set kind tree
    set height 7
    node /geo/trees geo:copy
    set orient none
    set instances on
    connect /geo/street/trees /geo/trees/points
    connect /geo/tree/geometry /geo/trees/geometry
    add geo
    name trees
    connect /geo/trees/geometry /obj/trees/geometry

`;
  const paintNames = Object.keys(paints).join('`, `');
  const described = (part: CatalogPart): string => {
    let text = `### \`${part.type}\`\n\n${part.pictures.map(picture => `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n`).join('')}${part.about}\n\n`;
    // A part with kinds and settings both (a road): its kinds are sections, and its settings are its own.
    const settled = part.numbers.some(number => number.value !== undefined);
    if (part.kinds.length && settled) {
      text += '| Kind | What it is | Its lanes |\n| --- | --- | --- |\n'
        + part.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${(kind.section ?? []).map(lane => '`' + lane + '`').join(' ')} |\n`).join('') + '\n';
    } else if (part.kinds.length) {
      const names = part.numbers.map(number => number.name);
      text += `| Kind | What it is | ${names.map(name => '`' + name + '`').join(' | ')} |\n| --- | --- | ${names.map(() => '---:').join(' | ')} |\n`
        + part.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${names.map(name => kind.numbers[name] ?? '').join(' | ')} |\n`).join('')
        + `\n${part.numbers.map(number => `\`${number.name}\`: ${number.note}`).join(' ')}\n\n`;
    }
    if (settled) {
      text += '| Setting | As it comes | Meaning |\n| --- | ---: | --- |\n' + part.numbers.map(number => `| \`${number.name}\` | ${number.value} | ${number.note} |\n`).join('')
        + part.choices.map(choice => `| \`${choice.name}\` | \`${choice.from[0]}\` | One of ${list(choice.from)}. |\n`).join('')
        + part.lists.map(one => `| \`${one.name}\` | | ${one.note} |\n`).join('') + '\n';
    } else {
      if (part.choices.length) text += part.choices.map(choice => `\`${choice.name}\` is one of ${list(choice.from)}.`).join(' ') + '\n\n';
      // A kind may come with choices of its own.
      const chosen = part.kinds.filter(kind => Object.keys(kind.choices).length);
      if (chosen.length) text += `Each is the first of these unless the kind has its own: ${chosen.map(kind => `\`${kind.name}\` ${Object.entries(kind.choices).map(([name, value]) => `${name} \`${value}\``).join(', ')}`).join('; ')}.\n\n`;
      if (part.words.length && part.group === 'paint') text += part.words.map(word => `\`${word.name}\` is written as it is to be painted: \`${word.value}\` unless told.`).join(' ') + '\n\n';
      else if (part.words.length) {
        // What stands has its words by kind, or one for them all.
        const own = part.kinds.filter(kind => Object.keys(kind.words).length);
        text += `${list(part.words.map(word => word.name))} ${part.words.length > 1 ? 'are' : 'is'} what is written on it, in capital letters, figures and hyphens; a \`/\` starts a new line.`
          + (own.length ? ` As they come: ${own.map(kind => `\`${kind.name}\` ${Object.entries(kind.words).map(([name, value]) => `${Object.keys(kind.words).length > 1 ? name + ' ' : ''}\`${value}\``).join(', ')}`).join('; ')}.` : ` As it comes: ${part.words.map(word => `\`${word.value}\``).join(', ')}.`) + '\n\n';
      }
      if (part.lists.length) text += part.lists.map(one => `\`${one.name}\`: ${one.note}`).join(' ') + '\n\n';
    }
    for (const table of part.tables) {
      text += `${table.about}\n\n| ${table.title} | What it is |\n| --- | --- |\n${table.rows.map(one => `| \`${one.name}\` | ${one.about} |\n`).join('')}\n`;
    }
    text += `Colours: ${part.colors.map(color => `\`${color.name}\`${color.value ? ' ' + color.value : ''}`).join(', ')}.`
      + (part.kinds.some(kind => Object.keys(kind.colors).length) ? ' ' + part.kinds.filter(kind => Object.keys(kind.colors).length)
        .map(kind => `\`${kind.name}\` comes with ${Object.entries(kind.colors).map(([name, value]) => `\`${name}\` ${value}`).join(' and ')}.`).join(' ') : '') + '\n\n';
    if (part.gives.length) text += `Besides \`geometry\` it gives ${part.gives.map(give => `\`${give.name}\`: ${give.note}`).join(' ')}\n\n`;
    return text;
  };
  const indented = (scene: string): string => scene.trimEnd().split('\n').map(line => '    ' + line).join('\n');
  page += `## Where streets meet\n\n${catalog.networks.map(one => `### \`${one.type}\`\n\n${one.pictures.map(picture => `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n`).join('')}${one.about}\n\n${indented(one.example)}\n\n`
    + `| Setting | As it comes | Meaning |\n| --- | --- | --- |\n${one.settings.map(setting => `| \`${setting.name}\` | ${setting.value} | ${setting.note} |\n`).join('')}\n`
    + (one.kinds.length ? `| Kind | What it is | Its ways in |\n| --- | --- | --- |\n${one.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${list(kind.arms)} |\n`).join('')}\n` : '')
    + `Besides \`geometry\` it gives ${one.gives.map(give => `\`${give.name}\`: ${give.note}`).join(' ')}\n\n`
    + `The one pictured first stands ${one.weight.things.toLocaleString('en-US')} things. It is made as ${Math.round(one.weight.made).toLocaleString('en-US')} triangles, which draw as ${Math.round(one.weight.drawn).toLocaleString('en-US')}.\n\n`).join('')}`;
  page += `## The ground\n\n${ground.map(described).join('')}## Paint, covers and wear\n\nWhat lies on a road. A road paints its own lines and signs, and scatters its own covers and wear; these are the same things one at a time, to put where you want them. Each lies at the origin, just above y = 0.\n\n    node /geo/words geo:marking\n    set kind word\n    set text "SLOW SCHOOL"\n    set color yellow\n    add geo\n    name words\n    connect /geo/words/geometry /obj/words/geometry\n\nA paint is one of \`${paintNames}\`, or any colour.\n\n${lying.map(described).join('')}## What stands in a street\n\nEach stands at the origin on the ground at y = 0. A kind is the numbers it comes with; set any of them and yours is used.\n\n    node /geo/seat geo:bench\n    set kind park\n    set length 2.4\n    add geo\n    name seat\n    connect /geo/seat/geometry /obj/seat/geometry\n\n${furniture.map(described).join('')}`;
  return page.trimEnd() + '\n';
}
