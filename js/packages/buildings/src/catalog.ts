import type { ContextValues } from '@vim3d/core';

import { gableDefaults, gableFields, turretDefaults } from './crown.js';
import { evaluateBuilding, evaluateGrammar } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import { partMakers } from './makers.js';
import {
  balusterKinds, balustradeDefaults, bracketDefaults, capitals, columnDefaults, corniceDefaults, friezeDefaults, friezeMotifs, shinglePatterns, shinglesDefaults,
} from './ornament.js';
import {
  chimneyDefaults, doorDefaults, panelDefaults, panelMotifs, porticoDefaults, roofDefaults, roofKinds, sidingDefaults, stairsDefaults, storefrontDefaults,
  surfaces, windowDefaults,
} from './parts.js';

/**
 * The catalogue: everything the package can make, described as data. Each kind of building and each part comes with
 * what it is, every number and choice it takes, its paints, and scenes that show it. `docs/buildings/README.md` is
 * written from this, so a host can list the same things: a kind's options for a form, a paint's colours for a swatch.
 */
type Range = number | readonly [number, number];
type Values = Record<string, unknown>;

/** One thing in a picture: what the caption says of it, and the props that make it. */
export interface Shown { readonly label: string; readonly props: Readonly<Values> }
/** A picture: a scene with its things in a row from left to right, and the size to render it at. */
export interface Picture { readonly name: string; readonly labels: readonly string[]; readonly shown: readonly Shown[]; readonly scene: string; readonly size: readonly [number, number] }
/** How heavy a building is: triangles at each level of detail, and with each way of making it lighter. */
export interface Weight { readonly full: number; readonly image: number; readonly panels: number; readonly mass: number; readonly drawn: number; readonly stored: number }

export interface CatalogKind {
  readonly name: string;
  readonly about: string;
  readonly width: Range;
  readonly depth: Range;
  readonly floors: Range;
  /** A number of the kind: fixed, or a range the seed picks from. `option` is true for one that is on from 0.5. */
  readonly params: readonly { readonly name: string; readonly value: Range; readonly option: boolean; readonly note: string }[];
  readonly paints: readonly string[];
  /** The names of the kind's colours, which `colors` can set one at a time. */
  readonly colors: readonly string[];
  readonly parts: readonly { readonly name: string; readonly type: string }[];
  readonly weight: Weight;
  readonly pictures: readonly Picture[];
}

export interface CatalogPart {
  readonly type: string;
  readonly about: string;
  readonly numbers: readonly { readonly name: string; readonly value: number }[];
  readonly choices: readonly { readonly name: string; readonly values: readonly string[] }[];
  readonly colors: readonly string[];
  /** Whether it has a `glass` output beside `geometry`. */
  readonly glass: boolean;
  readonly pictures: readonly Picture[];
}

/** A set of paints, and the kinds that share it. */
export interface CatalogPaints {
  readonly name: string;
  readonly kinds: readonly string[];
  readonly paints: readonly { readonly name: string; readonly colors: Readonly<Record<string, string>> }[];
  /** The paints as a chart: a row to each paint, a square to each colour. An SVG. */
  readonly chart: string;
  readonly pictures: readonly Picture[];
}

export interface Catalog {
  readonly kinds: readonly CatalogKind[];
  readonly paints: readonly CatalogPaints[];
  readonly parts: readonly CatalogPart[];
  /** Pictures of what every building takes: the levels of detail. */
  readonly options: readonly Picture[];
}

type PartSpec = {
  about: string; defaults: Readonly<Record<string, number>>; colors: string[]; choices?: Record<string, readonly string[]>; glass?: boolean;
  /**
   * Where a picture puts it. `opening`: in a hole in a wall. `wall`: against a wall. `lot`: on the ground, or for a
   * roof on a house. Those three are placed by a grammar, as in a building. With none it stands by itself.
   */
  on?: 'opening' | 'wall' | 'lot'; low?: number; shown: [string, Values][];
};
const wall = '#c2ae8e', trim = '#f3ecd2', accent = '#2f6b73', dark = '#5a2a2a';

/** The parts, in the order of the specification's table. */
const partSpecs: Readonly<Record<string, PartSpec>> = {
  'geo:window': {
    about: 'An opening set back into the wall: glass, a frame with glazing bars, and a surround of casing, sill, hood, keystone and slim columns.',
    defaults: windowDefaults, colors: ['frameColor', 'glassColor', 'trimColor', 'sillColor', 'wallColor', 'sashColor', 'keyColor', 'capitalColor'], glass: true,
    on: 'opening', low: 0.9,
    shown: [
      ['as it comes', {}],
      ['an arch, a hood and a keystone', { height: 2.2, arch: 0.5, hood: 0.22, keystone: 0.14, trim: 0.12, keyColor: accent }],
      ['a gabled hood on scrolled brackets', { height: 2, hood: 0.2, pediment: 1, scroll: 1 }],
      ['slim columns each side', { height: 2.2, arch: 0.4, colonnettes: 0.12, keystone: 0.15, trim: 0.03, sashColor: dark, capitalColor: '#d9a441' }],
      ['many small panes', { width: 2.4, height: 2.2, rows: 4, columns: 5, arch: 0.25, trim: 0, frame: 0.04 }],
    ],
  },
  'geo:door': {
    about: 'An opening with a leaf of raised panels, glass in its upper rows, a light over it, and a surround.',
    defaults: doorDefaults, colors: ['color', 'frameColor', 'glassColor', 'trimColor', 'wallColor'], glass: true,
    on: 'opening',
    shown: [
      ['as it comes', { color: accent }],
      ['glazed, with a light over it', { height: 2.6, glazed: 0.4, transom: 0.18, color: dark }],
      ['an arch and a hood', { height: 2.7, arch: 0.6, transom: 0.2, hood: 0.2, color: '#3a3352' }],
      ['a garage door', { width: 2.5, height: 2.1, panels: 3, columns: 4, trim: 0.09, color: '#7d8794' }],
    ],
  },
  'geo:roof': {
    about: 'A roof over a rectangle, or over any outline given as `footprint`: flat with a parapet, hip, gable, shed or mansard, with dormers.',
    defaults: roofDefaults, colors: ['color', 'wallColor', 'gableColor', 'trimColor', 'glassColor'], choices: { kind: roofKinds, ridge: ['x', 'y'] }, glass: true, on: 'lot',
    shown: [...roofKinds.map((kind): [string, Values] => [kind, { kind }]), ['a hip with dormers', { kind: 'hip', dormers: 2, pitch: 38, width: 12 }]],
  },
  'geo:siding': {
    about: 'A flat piece of wall in boards, or with `bond` in brick. As a mesh every board is a strip; as an image the wall is one piece.',
    defaults: sidingDefaults, colors: ['color', 'lineColor'], choices: { surface: surfaces },
    shown: [
      ['boards', { color: '#9aa88a' }],
      ['narrow boards', { board: 0.1, color: '#b8a5c2' }],
      ['brick, as an image', { board: 0.085, bond: 0.22, surface: 'image', color: '#8a4f3d', lineColor: '#a57f6e' }],
    ],
  },
  'geo:cornice': {
    about: 'The top of a wall: a frieze, brackets with a motif between each two, a row of small blocks, and mouldings stepping out to the crown.',
    defaults: corniceDefaults, colors: ['color', 'accentColor', 'bracketColor', 'dentilColor', 'friezeColor', 'crownColor'], choices: { frieze: friezeMotifs },
    on: 'opening', low: 0.5,
    shown: [
      ['as it comes', { color: trim, accentColor: accent }],
      ['brackets in pairs, garlands between', { pairs: 1, frieze: 'swags', color: trim, accentColor: '#b5483c' }],
      ['plain blocks, discs between', { scroll: 0, frieze: 'discs', color: trim, accentColor: accent }],
      ['no brackets', { brackets: 0, frieze: 'plain', color: trim }],
    ],
  },
  'geo:frieze': {
    about: 'A band across a wall with a moulding above and below and a motif repeated along it.',
    defaults: friezeDefaults, colors: ['color', 'motifColor', 'mouldColor'], choices: { motif: friezeMotifs },
    on: 'opening', low: 0.4,
    shown: friezeMotifs.map(motif => [motif, { motif, width: 2.4, color: trim, motifColor: accent }]),
  },
  'geo:bracket': {
    about: 'One bracket: deep at the head, sweeping in, with a curl at the foot.',
    defaults: bracketDefaults, colors: ['color'],
    on: 'wall', low: 0.3,
    shown: [['scrolled', { color: trim }], ['plain blocks', { scroll: 0, color: trim }]],
  },
  'geo:panel': {
    about: 'A raised panel in a moulded frame, as under a window, with a figure on its field.',
    defaults: panelDefaults, colors: ['color', 'frameColor', 'motifColor'], choices: { motif: panelMotifs },
    on: 'opening', low: 0.4,
    shown: panelMotifs.map(motif => [motif, { motif, color: accent, frameColor: trim, motifColor: '#d9a441' }]),
  },
  'geo:stairs': {
    about: 'Steps down from a door, out from the wall, between two walls that slope with them or two rails on balusters.',
    defaults: stairsDefaults, colors: ['color', 'wallColor', 'trimColor', 'balusterColor', 'postColor', 'accentColor'], choices: { kind: balusterKinds },
    on: 'wall',
    shown: [['walls each side', { wallColor: wall }], ['turned balusters', { balusters: 1, wallColor: wall, balusterColor: trim, postColor: trim }], ['square balusters', { balusters: 1, kind: 'square', wallColor: wall, balusterColor: trim, postColor: trim }]],
  },
  'geo:balustrade': {
    about: 'Balusters between two rails, with a post at each end.',
    defaults: balustradeDefaults, colors: ['color', 'railColor', 'postColor', 'accentColor'], choices: { kind: balusterKinds },
    on: 'wall',
    shown: balusterKinds.map(kind => [kind, { kind, color: trim }]),
  },
  'geo:portico': {
    about: 'A porch over a door: two columns and two flat ones against the wall, a beam, and a small gable or a flat top with a balustrade.',
    defaults: porticoDefaults, colors: ['color', 'accentColor', 'capitalColor', 'balusterColor'], choices: { capital: capitals },
    on: 'wall',
    shown: [
      ['as it comes', { color: trim }],
      ['round fluted columns, small blocks under a flat top', { round: 1, flutes: 1, capital: 'corinthian', pediment: 0, dentils: 1, column: 0.26, color: trim, capitalColor: '#d9a441' }],
      ['an arch and a balustrade', { round: 1, arch: 1, pediment: 0, balcony: 0.8, capital: 'ionic', color: trim }],
      ['a row of spindles and a balustrade', { spindles: 0.4, pediment: 0, balcony: 0.8, color: trim, accentColor: accent }],
    ],
  },
  'geo:column': {
    about: 'A round column with a base and a head, plain or fluted.',
    defaults: columnDefaults, colors: ['color', 'capitalColor'], choices: { capital: capitals },
    on: 'wall',
    shown: [...capitals.map((capital): [string, Values] => [capital, { capital, color: trim }]), ['corinthian, fluted, its head in gold', { capital: 'corinthian', flutes: 1, color: trim, capitalColor: '#d9a441' }]],
  },
  'geo:shingles': {
    about: 'A wall of shaped shingles in rows, each row half a shingle along from the one below.',
    defaults: shinglesDefaults, colors: ['color', 'altColor', 'lineColor'], choices: { pattern: shinglePatterns },
    shown: shinglePatterns.map(pattern => [pattern, { pattern, width: 2, height: 1.2, color: '#9db7cf', altColor: '#c9d6e3' }]),
  },
  'geo:pediment': {
    about: 'The triangle of wall under a roof\'s two slopes: shingles, boards or plain, with a sunburst, a window, boards along the slopes, a truss and a finial.',
    defaults: gableDefaults, colors: ['color', 'altColor', 'lineColor', 'trimColor', 'bargeColor', 'sunColor', 'sunAltColor', 'finialColor', 'glassColor', 'sashColor'],
    choices: { field: gableFields, pattern: shinglePatterns }, glass: true,
    shown: [
      ['shingles under a sunburst', { color: '#2f6b73', altColor: '#2e5fa3', trimColor: trim, sunColor: '#d9a441', sunAltColor: '#7b2d3a' }],
      ['boards, with a truss', { field: 'boards', truss: 1, sunburst: 0, color: '#b5533c', trimColor: '#4a5b7a' }],
      ['plain, the sunburst over most of it', { field: 'plain', sunburst: 0.75, window: 0, color: '#e6cf7a', trimColor: trim, sunColor: '#b5483c', sunAltColor: trim }],
    ],
  },
  'geo:turret': {
    about: 'A round turret against a wall, with rings round it, windows facing out, a pointed roof and a spike.',
    defaults: turretDefaults, colors: ['color', 'bandColor', 'roofColor', 'trimColor', 'glassColor', 'finialColor'], glass: true,
    on: 'wall',
    shown: [['as it comes', { color: '#9db7cf', bandColor: trim, trimColor: trim }], ['taller, with three floors of windows', { height: 9.5, storey: 3.1, bands: 3, color: '#b8a5c2', bandColor: trim, trimColor: trim }]],
  },
  'geo:chimney': {
    about: 'A shaft, a band and two pots, standing up from a rectangle.',
    defaults: chimneyDefaults, colors: ['color', 'potColor'], on: 'lot',
    shown: [['as it comes', { color: '#8a4f3d' }], ['wide', { width: 1.4, height: 3, color: '#8a4f3d' }]],
  },
  'geo:storefront': {
    about: 'A shop front: a pier each end, a sign band, show windows over a low solid base with a row of small lights above, a door set back, and an awning.',
    defaults: storefrontDefaults, colors: ['color', 'bulkheadColor', 'fasciaColor', 'glassColor', 'wallColor', 'doorColor', 'awningColor', 'awningAltColor'], glass: true,
    on: 'opening',
    shown: [
      ['as it comes', {}],
      ['three panes a window, a striped awning', { width: 6, bays: 3, awning: 1.2, color: '#2f3a52', awningColor: '#8a2f3a' }],
      ['the door at one end', { doorAt: 0.15, recess: 0.5, color: '#274a3a' }],
    ],
  },
};

/** What the pictures of each kind show after seeds 1 to 3: its options, on and off. */
const kindShown: Readonly<Record<string, [string, Values][]>> = {
  italianate: [['blocks up the corners and brackets in pairs', { seed: 4, params: { quoins: 1, pairs: 1 } }], ['a board up the corners and single brackets', { seed: 5, params: { quoins: 0, pairs: 0 } }]],
  victorian: [['a small gable over the bay', { seed: 4, params: { gablet: 1 } }], ['none', { seed: 5, params: { gablet: 0 } }]],
  queenanne: [['a turret', { seed: 4, params: { turret: 1 } }], ['a truss in the gable and a dormer', { seed: 5, params: { turret: 0, truss: 1, dormers: 1 } }]],
  edwardian: [['garlands in the cornice', { seed: 4, params: { garlands: 1 } }], ['a shop with an awning', { seed: 5, params: { shop: 1, awning: 1.2 } }]],
  georgian: [['no dormers', { seed: 4, params: { dormers: 0 } }]],
  modern: [],
  contemporary: [['the fins level', { seed: 3, params: { rake: 0 } }]],
  warehouse: [],
  tower: [],
};

/** A value as a scene writes it: a number bare, anything else as JSON. */
const written = (value: unknown): string => (typeof value === 'number' ? String(+value.toFixed(4)) : JSON.stringify(value));
const settings = (props: Readonly<Values>): string => Object.entries(props).map(([name, value]) => `set ${name} ${written(value)}\n`).join('');

type Box = [number, number, number, number, number, number];
/** The box round a geometry value, and how many triangles it holds: as drawn, and as stored. */
function measure(value: unknown, box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]): { box: Box; drawn: number; stored: number } {
  let drawn = 0, stored = 0;
  const walk = (at: unknown, places?: readonly number[]): void => {
    if (at === null || typeof at !== 'object') return;
    const { kind, positions, indices, geometries, geometry, matrices, levels } = at as Record<string, unknown>;
    if (kind === 'merge' && Array.isArray(geometries)) for (const each of geometries) walk(each, places);
    else if (kind === 'instances' && Array.isArray(matrices)) walk(geometry, matrices as number[]);
    else if (kind === 'lod' && Array.isArray(levels)) walk((levels[0] as { geometry?: unknown }).geometry, places);
    else if (Array.isArray(positions) && Array.isArray(indices)) {
      const count = places ? places.length / 16 : 1;
      drawn += indices.length / 3 * count;
      stored += indices.length / 3;
      for (let place = 0; place < count; place++) {
        const m = places?.slice(place * 16, place * 16 + 16);
        for (let i = 0; i < positions.length; i += 3) {
          const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]] as number[];
          const p = m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z];
          for (let axis = 0; axis < 3; axis++) {
            box[axis] = Math.min(box[axis], p[axis]);
            box[axis + 3] = Math.max(box[axis + 3], p[axis]);
          }
        }
      }
    }
  };
  walk(value);
  return { box, drawn, stored };
}

type Thing = { type: string; props: Values; glass: boolean; outputs: ContextValues };
const at = 'catalog';
function building(props: Values, kinds: Readonly<Record<string, BuildingKind>>): Thing {
  return { type: 'geo:building', props, glass: true, outputs: evaluateBuilding({ path: at, props: { seed: 1, ...props } as ContextValues }, kinds) };
}
/** A part as a scene shows it: placed by a grammar in a wall, against one or on the ground, or the node by itself. */
function part(type: string, given: Values): Thing {
  const spec = partSpecs[type];
  if (!spec.on) return { type, props: given, glass: !!spec.glass, outputs: { geometry: partMakers[type](given, at) } as unknown as ContextValues };
  const roof = type === 'geo:roof';
  const { width = roof ? 8 : spec.defaults.width, depth = roof ? 6 : spec.defaults.depth, height = spec.defaults.height, ...rest } = given as Record<string, number>;
  let props: Values;
  if (roof) props = { rules: ['Lot = extrude(3) Mass', 'Mass = comp { side: Wall | top: Roof }'], width, depth, colors: { Wall: wall }, parts: { Roof: { type, wallColor: wall, ...rest } } };
  else if (spec.on === 'lot') props = { rules: ['Lot = Part'], width, depth, parts: { Part: { type, height, ...rest } } };
  else {
    // A piece of wall, with the part in a hole the part's size, or standing against the wall there.
    const edge = +Math.max(0.3, width * 0.22).toFixed(2), low = spec.low ?? 0, over = +Math.max(0.3, height * 0.12).toFixed(2);
    props = {
      rules: [
        'Mass = comp { front: Front | side: Wall | top: Wall }',
        `Front = split(x) { ${edge}: Wall | ${width}: Bay | ${edge}: Wall }`,
        `Bay = split(y) { ${low}: Wall | ${height}: ${spec.on === 'wall' ? 'Wall Part' : 'Part'} | ${over}: Wall }`,
      ],
      width: +(width + 2 * edge).toFixed(2), height: +(low + height + over).toFixed(2), depth: 0.3, colors: { Wall: wall }, parts: { Part: { type, wallColor: wall, ...rest } },
    };
    if (!spec.colors.includes('wallColor')) delete ((props.parts as Values).Part as Values).wallColor;
  }
  return { type: 'geo:grammar', props, glass: true, outputs: evaluateGrammar({ path: at, props: { height: 0, seed: 1, ...props } as ContextValues }) };
}

const fovy = 30, lean = [-0.34, 0.2, 1] as const;
/** A scene with things in a row from left to right, on the ground, and a camera that just takes them all in. */
function pictureOf(name: string, shown: readonly Shown[], things: readonly Thing[], gap: number): Picture {
  const labels = shown.map(one => one.label);
  const boxes = things.map(thing => measure(thing.outputs.geometry, measure(thing.outputs.glass).box).box);
  let x = 0, body = '';
  const all: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  things.forEach((thing, i) => {
    const box = boxes[i], move = x - box[0], place = `position ${+move.toFixed(3)} 0 0\n`;
    body += `\nnode /geo/a${i} ${thing.type}\n${settings(thing.props)}add geo\nname a${i}\n${place}roughness 0.85\nconnect /geo/a${i}/geometry /obj/a${i}/geometry\n`;
    if (thing.glass) body += `add geo\nname g${i}\n${place}roughness 0.08\nmetalness 0.35\nconnect /geo/a${i}/glass /obj/g${i}/geometry\n`;
    for (let axis = 0; axis < 3; axis++) {
      all[axis] = Math.min(all[axis], box[axis] + (axis ? 0 : move));
      all[axis + 3] = Math.max(all[axis + 3], box[axis + 3] + (axis ? 0 : move));
    }
    x += box[3] - box[0] + gap;
  });
  // The camera looks at the row from in front, a little to the left and above. It is aimed and set back so that the
  // row just fills the picture, and the picture is given the row's shape, within limits.
  const length = Math.hypot(...lean), away = lean.map(v => v / length), forward = away.map(v => -v);
  const right = [-forward[2] / Math.hypot(forward[0], forward[2]), 0, forward[0] / Math.hypot(forward[0], forward[2])];
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const along = (corner: number[], axis: number[]) => corner[0] * axis[0] + corner[1] * axis[1] + corner[2] * axis[2];
  const tanUp = Math.tan(fovy * Math.PI / 360) * 0.94;
  let middle = [0, 1, 2].map(axis => (all[axis] + all[axis + 3]) / 2), aspect = 2, distance = 1;
  for (let turn = 0; turn < 8; turn++) {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => [all[n & 1 ? 3 : 0], all[n & 2 ? 4 : 1], all[n & 4 ? 5 : 2]].map((v, axis) => v - middle[axis]));
    const fit = (tanAcross: number) => Math.max(...corners.map(corner => Math.max(Math.abs(along(corner, right)) / tanAcross, Math.abs(along(corner, up)) / tanUp) - along(corner, forward)));
    distance = fit(tanUp * aspect);
    // Where the corners fall in the picture, as slopes from the line of sight.
    const seen = corners.map(corner => [along(corner, right), along(corner, up)].map(v => v / (distance + along(corner, forward))));
    const across = [Math.min(...seen.map(s => s[0])), Math.max(...seen.map(s => s[0]))], upward = [Math.min(...seen.map(s => s[1])), Math.max(...seen.map(s => s[1]))];
    middle = middle.map((v, axis) => v + (right[axis] * (across[0] + across[1]) + up[axis] * (upward[0] + upward[1])) / 2 * distance);
    aspect = Math.min(4, Math.max(1.25, (across[1] - across[0]) / (upward[1] - upward[0])));
  }
  const size: [number, number] = [1200, Math.round(1200 / aspect / 2) * 2];
  const eye = middle.map((v, axis) => +(v + away[axis] * distance).toFixed(3)), span = Math.ceil(Math.max(all[3] - all[0], all[5] - all[2], distance) * 6);
  const scene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T10:30:00-07:00
world sky on
world sky lighting on
world sky intensity 0.7
world sun on
view transform agx
display none

# ${name}, from left to right: ${labels.join('; ')}.

s Cam0
position ${eye.join(' ')}
camera lookat ${middle.map(v => +v.toFixed(3)).join(' ')}
fovy ${fovy}

node /geo/ground geo:box
set width ${span}
set height 0.1
set depth ${span}
add geo
name ground
position ${+((all[0] + all[3]) / 2).toFixed(3)} -0.05 0
diffuse 0.62 0.6 0.55 1
connect /geo/ground/geometry /obj/ground/geometry
${body}`;
  return { name, labels, shown, scene, size };
}

/** Pictures of a list of things, a few to a picture. */
function pictures(name: string, shown: readonly Shown[], make: (props: Readonly<Values>) => Thing, each: number, gap: number): Picture[] {
  const out: Picture[] = [];
  // A few more than fit go in one picture all the same; many are shared out evenly.
  if (shown.length <= each + 2) each = shown.length;
  else each = Math.ceil(shown.length / Math.ceil(shown.length / each));
  for (let i = 0; i < shown.length; i += each) {
    const some = shown.slice(i, i + each);
    out.push(pictureOf(shown.length > each ? `${name}-${i / each + 1}` : name, some, some.map(one => make(one.props)), gap));
  }
  return out;
}

/** A chart of paints: a row to each paint, a square to each colour, with the colours' names across the top. */
function chartOf(paints: readonly { name: string; colors: Readonly<Record<string, string>> }[]): string {
  const names = [...new Set(paints.flatMap(paint => Object.keys(paint.colors)))], left = 92, cell = 62, row = 30, top = 22;
  const text = (x: number, y: number, words: string, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${words}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${left + names.length * cell}" height="${top + paints.length * row}" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="#444">\n`
    + `<rect width="100%" height="100%" fill="#ffffff"/>\n`
    + names.map((name, i) => text(left + i * cell + (cell - 4) / 2, 14, name, 'middle')).join('\n') + '\n'
    + paints.map((paint, j) => text(4, top + j * row + 18, paint.name) + '\n' + names.map((name, i) => (paint.colors[name] === undefined ? ''
      : `<rect x="${left + i * cell}" y="${top + j * row + 2}" width="${cell - 4}" height="${row - 4}" fill="${paint.colors[name]}" stroke="#00000022"><title>${paint.name} ${name} ${paint.colors[name]}</title></rect>`)).join('')).join('\n')
    + '\n</svg>\n';
}

const palettesOf = (kind: BuildingKind) => Object.entries(kind.palettes as Readonly<Record<string, Readonly<Record<string, string>>>>).map(([name, colors]) => ({ name, colors }));
const triangles = (outputs: ContextValues) => { const a = measure(outputs.geometry), b = measure(outputs.glass); return { drawn: a.drawn + b.drawn, stored: a.stored + b.stored }; };

/** Everything the package makes, described: the kinds, their paints, the parts, and scenes that show each. */
export function buildingCatalog(kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): Catalog {
  const make = (props: Readonly<Values>) => building({ ...props }, kinds);
  const families: { kinds: string[]; kind: BuildingKind }[] = [];
  const entries = Object.entries(kinds).map(([name, kind]): CatalogKind => {
    const family = families.find(one => one.kind.palettes === kind.palettes);
    if (family) family.kinds.push(name);
    else families.push({ kinds: [name], kind });
    const shown: Shown[] = [
      ...[1, 2, 3].slice(0, name === 'contemporary' ? 2 : 3).map(seed => ({ label: 'seed ' + seed, props: { kind: name, seed } })),
      ...(kindShown[name] ?? []).map(([label, props]) => ({ label, props: { kind: name, ...props } })),
    ];
    const weigh = (props: Values) => triangles(building({ kind: name, ...props }, kinds).outputs);
    const placed = weigh({ instances: 'on' });
    return {
      name, about: kind.about ?? '', width: kind.width, depth: kind.depth, floors: kind.floors,
      params: Object.entries(kind.params).map(([param, value]) => {
        const note = kind.notes?.[param] ?? '';
        return { name: param, value, option: note.startsWith('From 0.5'), note };
      }),
      paints: palettesOf(kind).map(paint => paint.name),
      colors: [...new Set(palettesOf(kind).flatMap(paint => Object.keys(paint.colors)))],
      parts: Object.entries(kind.parts).map(([part, props]) => ({ name: part, type: String(props.type) })),
      weight: { full: weigh({}).drawn, image: weigh({ surfaces: 'image' }).drawn, panels: weigh({ detail: 'panels' }).drawn, mass: weigh({ detail: 'mass' }).drawn, drawn: placed.drawn, stored: placed.stored },
      pictures: pictures('kind-' + name, shown, make, 5, name === 'tower' ? 8 : 1.2),
    };
  });
  const paints = families.map(({ kinds: names, kind }): CatalogPaints => {
    const name = names.length > 1 ? 'painted' : names[0], own = palettesOf(kind), on = names.length > 1 ? names[1] : names[0];
    return {
      name, kinds: names, paints: own, chart: chartOf(own),
      pictures: pictures('paints-' + name, own.map(paint => ({ label: paint.name, props: { kind: on, seed: 2, paint: paint.name } })), make, 6, on === 'tower' ? 8 : 1.2),
    };
  });
  const parts = Object.entries(partSpecs).map(([type, spec]): CatalogPart => ({
    type, about: spec.about, glass: !!spec.glass, colors: spec.colors,
    numbers: Object.entries(spec.defaults).map(([name, value]) => ({ name, value })),
    choices: Object.entries(spec.choices ?? {}).map(([name, values]) => ({ name, values })),
    pictures: pictures('part-' + type.slice(4), spec.shown.map(([label, props]) => ({ label, props })), props => part(type, { ...props }), 7, type === 'geo:roof' ? 1.5 : 0.4),
  }));
  const options = pictures('detail', ['full', 'panels', 'mass'].map(detail => ({ label: detail, props: { kind: 'victorian', seed: 2, paint: 'sage', detail } })), make, 3, 1.2);
  return { kinds: entries, paints, parts, options };
}

const range = (value: Range, unit = ''): string => (typeof value === 'number' ? value + unit : value[0] === value[1] ? value[0] + unit : `${value[0]} to ${value[1]}${unit}`);
/** A picture and, under it, what each thing in it is and the settings that make it. */
function shownAs(picture: Picture, images: string): string {
  // A building's kind is the heading it is under.
  const made = (props: Readonly<Values>): string => Object.entries(props).filter(([name]) => !('seed' in props && name === 'kind')).map(([name, value]) => `\`${name} ${written(value)}\``).join(', ');
  const lines = picture.shown.map(one => (made(one.props) && !/^seed \d+$/.test(one.label) && !(Object.keys(one.props).length === 1 && Object.values(one.props)[0] === one.label)
    ? `${one.label}: ${made(one.props)}` : one.label));
  return `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n`
    + (lines.length > 1 ? `Left to right:\n\n${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}\n\n` : '');
}
const count = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The catalogue as a page of Markdown, with its pictures at `images/<name>.jpg` and its paint charts at `images/<name>.svg`. */
export function catalogMarkdown(catalog: Catalog, images = 'images'): string {
  let page = `# Buildings: the catalogue

Everything \`@vim3d/buildings\` makes: ${catalog.kinds.length} kinds of building, their paints, and the ${catalog.parts.length} parts they are built
from. Each is a node in a scene, and everything about it is an option.

This page is written by the package from its own data (\`buildingCatalog()\`), so it lists what the code holds:
\`node js/packages/buildings/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. What each
number means, and the rules themselves, are in the specification under [Buildings](../SPEC-2.md#buildings).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Paints](#paints)
- [Parts](#parts): ${catalog.parts.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [What every building takes](#what-every-building-takes)
- [How heavy each kind is](#how-heavy-each-kind-is)

## Kinds

A kind is a set of rules with its numbers as ranges. The seed picks within the ranges, between the rules that have
alternatives, and a paint. Anything the seed picks can be set instead.

    node /geo/house geo:building
    set kind queenanne
    set seed 7
    set paint "teal"
    set params {"turret": 1}

`;
  for (const kind of catalog.kinds) {
    page += `### \`${kind.name}\`\n\n${kind.pictures.map(picture => shownAs(picture, images)).join('')}${kind.about}\n\n`
      + `Its lot is ${range(kind.width)} wide and ${range(kind.depth)} deep, with ${range(kind.floors)} floors above the ground floor; \`width\`, \`depth\` and \`floors\` set them.\n\n`
      + '| `params` | The seed picks | What it changes |\n| --- | --- | --- |\n'
      + kind.params.map(param => `| \`${param.name}\` | ${param.option ? (typeof param.value === 'number' ? (param.value >= 0.5 ? 'on' : 'off') : 'on or off') : range(param.value)} | ${param.note} |\n`).join('')
      + `\n**Paints** (\`paint\`): ${kind.paints.map(paint => '`' + paint + '`').join(', ')}.\n\n`
      + `**Colours** (\`colors\`): ${kind.colors.map(color => '`' + color + '`').join(', ')}.\n\n`
      + `**Parts** (\`parts\`): ${kind.parts.map(part => `\`${part.name}\` a [\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}.\n\n`;
  }
  page += `## Paints

A paint is a set of colours that go together, by name. The seed picks one; \`paint\` names one; \`colors\` changes one
colour of it. A part's colour names one of them with \`@\`, as in \`"@Trim"\`.

`;
  for (const paints of catalog.paints) {
    page += `### ${paints.kinds.map(kind => '`' + kind + '`').join(', ')}\n\n![The paints of ${paints.kinds.join(', ')}](${images}/paints-${paints.name}.svg)\n\n`
      + paints.pictures.map(picture => shownAs(picture, images)).join('');
  }
  page += `## Parts

Each part is a node of its own, and a grammar builds one at every final piece that names it, to the piece's size:
\`set parts {"Window": {"type": "geo:window", "arch": 1}}\`. A building's \`parts\` changes any number or colour of a
kind's part. Sizes are in metres.

`;
  for (const part of catalog.parts) {
    page += `### \`${part.type}\`\n\n${part.pictures.map(picture => shownAs(picture, images)).join('')}${part.about}\n\n`
      + '| Numbers | |\n| --- | --- |\n'
      + `| As it comes | ${part.numbers.map(number => `\`${number.name}\` ${number.value}`).join(', ')} |\n`
      + part.choices.map(choice => `| \`${choice.name}\` | ${choice.values.map(value => '`' + value + '`').join(', ')} |\n`).join('')
      + `| Colours | ${part.colors.map(color => '`' + color + '`').join(', ')} |\n`
      + `| Outputs | \`geometry\`${part.glass ? ', `glass`' : ''} |\n\n`;
  }
  page += `## What every building takes

| Set | To |
| --- | --- |
| \`kind\`, \`seed\` | Which building. |
| \`width\`, \`depth\`, \`floors\` | Its lot and its height, in place of the seed's choice. |
| \`params\` | Any of the kind's numbers and options. |
| \`paint\`, \`colors\` | A paint by name; one colour. |
| \`parts\` | Any number or colour of any part. |
| \`detail\` | \`full\`, \`panels\`, \`mass\`, \`auto\` (from a \`distance\`) or \`lod\` (every level, for the renderer to change between). |
| \`surfaces\` | \`mesh\`, or \`image\`: brick and boards as small repeating images. |
| \`instances\` | \`on\`: each part made once and placed. |
| \`footprint\`, \`fronts\` | A lot of any shape, and which of its walls are fronts. |
| \`definition\` | A kind written in the scene, or changes to a named one. |

${catalog.options.map(picture => shownAs(picture, images)).join('')}## How heavy each kind is

Triangles for seed 1, glass included. \`surfaces "image"\`, \`detail "panels"\` and \`detail "mass"\` each make a
building lighter; with \`instances "on"\` the same triangles are drawn but fewer are stored.

| Kind | Full | Walls as images | Panels | Mass | Stored with instances |
| --- | ---: | ---: | ---: | ---: | ---: |
${catalog.kinds.map(kind => `| \`${kind.name}\` | ${count(kind.weight.full)} | ${count(kind.weight.image)} | ${count(kind.weight.panels)} | ${count(kind.weight.mass)} | ${count(kind.weight.stored)} |\n`).join('')}`;
  return page;
}
