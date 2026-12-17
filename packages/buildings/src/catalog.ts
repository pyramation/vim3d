import { type ContextValues, measureGeometry, sceneValue, showcase } from '@vim3d/core';

import { blockDefaults, blockHouses, blockKinds, blockNotes, blockTowers } from './blocks.js';
import { gableDefaults, gableFields, turretDefaults } from './crown.js';
import { evaluateBuilding, evaluateGrammar } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import { litColors, litDefaults, litNotes } from './lit.js';
import { partMakers } from './makers.js';
import {
  balusterKinds, balustradeDefaults, bracketDefaults, capitals, columnDefaults, corniceDefaults, fenceDefaults, fenceKinds,
  friezeDefaults, friezeMotifs, shinglePatterns, shinglesDefaults,
} from './ornament.js';
import {
  chimneyDefaults, deckDefaults, deckStairs, doorDefaults, panelDefaults, panelMotifs, porticoDefaults, roofDefaults, roofKinds, sidingDefaults, stairsDefaults, storefrontDefaults,
  surfaces, windowDefaults,
} from './parts.js';
import { evaluateRow, rowChoices, rowDefaults, rowKinds, rowNotes } from './row.js';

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
  /** `geo:row`: its settings, and pictures of rows. */
  readonly row: { readonly settings: readonly { readonly name: string; readonly value: string; readonly note: string }[]; readonly pictures: readonly Picture[] };
}

type PartSpec = {
  about: string; defaults: Readonly<Record<string, number>>; colors: string[]; choices?: Record<string, readonly string[]>; glass?: boolean;
  /**
   * Where a picture puts it. `opening`: in a hole in a wall. `wall`: against a wall. `lot`: on the ground, or for a
   * roof on a house. Those three are placed by a grammar, as in a building. With none it stands by itself.
   */
  on?: 'opening' | 'wall' | 'lot'; low?: number; over?: number; each?: number; shown: [string, Values][];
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
  'geo:fence': {
    about: 'A fence along its piece: posts, and between them pickets with pointed tops, boards edge to edge under a cap, three rails, or iron bars with spear points. A gate can hang in the middle between two taller posts.',
    defaults: fenceDefaults, colors: ['color', 'postColor', 'gateColor'], choices: { kind: fenceKinds }, each: 3,
    shown: [
      ['pickets, with a gate', { gate: 1 }],
      ['boards, taller', { kind: 'board', height: 1.8, color: '#9a7a58' }],
      ['rails', { kind: 'rail', height: 1.2, bay: 2, color: '#8a6f52' }],
      ['iron, with a gate', { kind: 'iron', height: 1.4, gate: 1.2, gateColor: '#2f3a3a' }],
      ['pickets far apart, on dark posts', { spacing: 0.16, picket: 0.07, height: 0.9, width: 4, postColor: '#5a2a2a' }],
      ['boards with a gate in another colour', { kind: 'board', height: 1.6, width: 5, gate: 1, color: '#7b8a7a', gateColor: '#b5462f' }],
    ],
  },
  'geo:deck': {
    about: 'A deck against a wall: a floor of boards on a frame and posts, a railing round its three open sides, and a flight of steps down from the front or from one side. A skirt of upright boards can close it in underneath.',
    defaults: deckDefaults, colors: ['color', 'frameColor', 'postColor', 'railColor', 'balusterColor', 'skirtColor'], choices: { kind: balusterKinds, stairs: deckStairs },
    on: 'wall', over: 2.4, each: 3,
    shown: [
      ['as it comes', { railColor: trim, postColor: trim }],
      ['steps from the front', { stairs: 'front', railColor: trim, postColor: trim }],
      ['low, wide, with steps from the side', { width: 6, height: 0.9, stairs: 'right', railColor: trim, postColor: trim }],
      ['a skirt, turned balusters, steps from the left', { height: 1.6, stairs: 'left', skirt: 1, kind: 'turned', color: '#8a8f8c', frameColor: '#f2efe6', skirtColor: '#f2efe6' }],
      ['low and narrow, on spindles', { width: 3, out: 1.2, height: 0.4, bay: 3, kind: 'spindle', color: '#6e5a48', railColor: '#2f3a3a' }],
      ['no rail: a platform with steps', { width: 3, out: 2, height: 0.55, rail: 0, stairs: 'front', steps: 1.6 }],
    ],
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
    const edge = +Math.max(0.3, width * 0.22).toFixed(2), low = spec.low ?? 0, over = spec.over ?? +Math.max(0.3, height * 0.12).toFixed(2);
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

/** Pictures of a list of things, a few to a picture. */
function pictures(name: string, shown: readonly Shown[], make: (props: Readonly<Values>) => Thing, each: number, gap: number): Picture[] {
  const out: Picture[] = [];
  // A few more than fit go in one picture all the same; many are shared out evenly.
  if (shown.length <= each + 2) each = shown.length;
  else each = Math.ceil(shown.length / Math.ceil(shown.length / each));
  for (let i = 0; i < shown.length; i += each) {
    const some = shown.slice(i, i + each);
    const title = shown.length > each ? `${name}-${i / each + 1}` : name, labels = some.map(one => one.label);
    out.push({ name: title, labels, shown: some, ...showcase(title, labels, some.map(one => make(one.props)), gap) });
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
const triangles = (outputs: ContextValues) => { const a = measureGeometry(outputs.geometry), b = measureGeometry(outputs.glass); return { drawn: a.drawn + b.drawn, stored: a.stored + b.stored }; };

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
    pictures: pictures('part-' + type.slice(4), spec.shown.map(([label, props]) => ({ label, props })), props => part(type, { ...props }), spec.each ?? 7, type === 'geo:roof' ? 1.5 : spec.each ? 1.2 : 0.4),
  }));
  const rows: [string, string, Values][] = [
    ['row', 'as it comes: the painted houses of San Francisco', { count: 7, seed: 4 }],
    ['row-edwardian', 'one kind, eight different houses of it', { kinds: ['edwardian'], count: 7, seed: 2 }],
    ['row-shops', 'a street of shops: a shop front and an awning under every bay, the flats over it', { kinds: ['edwardian'], count: 7, seed: 5, params: { shop: 1, awning: 1.1 } }],
    ['row-georgian', 'a terrace: wider lots, shallow houses', { kinds: ['georgian'], count: 5, lot: 12.5, depth: 10, variety: 5 }],
    ['row-modern', 'wide lots and two kinds by turns', { kinds: ['modern', 'edwardian'], count: 6, lot: 10.5, depth: 13 }],
    ['row-warehouse', 'a street of warehouses', { kinds: ['warehouse'], count: 4, lot: 18, depth: 20, variety: 4 }],
  ];
  const row = {
    settings: [
      { name: 'points', value: '', note: 'The lots, wired in or written: each a place, or an object with a `position`, `side` (the way its front looks, +z left out) and `lot` (its width and depth). A grid of streets gives them as `lots`. Left out: a row of `count` lots along x, their fronts on the x axis, looking toward +z.' },
      { name: 'kinds', value: list(rowKinds), note: 'The kinds of building in the row, taken by turns as the different buildings are made.' },
      ...Object.entries(rowDefaults).map(([name, value]) => ({ name, value: String(value), note: rowNotes[name] })),
      { name: 'detail', value: '`lod`', note: `${list(rowChoices.detail)}. With \`lod\` every building has its three levels and each group of them shows the one for its distance.` },
      { name: 'surfaces', value: '`mesh`', note: `${list(rowChoices.surfaces)}, as a building takes it.` },
      { name: 'params`, `parts`, `colors`, `paint`, `floors', value: '', note: 'Given to every building of the row, as `geo:building` takes them.' },
    ],
    pictures: rows.flatMap(([name, label, props]) => pictures(name, [{ label, props }], given => ({ type: 'geo:row', props: given, glass: true, outputs: evaluateRow({ path: at, props: given as ContextValues, inputs: {} }, kinds) }), 1, 1)),
  };
  const options = pictures('detail', ['full', 'panels', 'mass'].map(detail => ({ label: detail, props: { kind: 'victorian', seed: 2, paint: 'sage', detail } })), make, 3, 1.2);
  return { kinds: entries, paints, parts, options, row };
}

const range = (value: Range, unit = ''): string => (typeof value === 'number' ? value + unit : value[0] === value[1] ? value[0] + unit : `${value[0]} to ${value[1]}${unit}`);
/** A picture and, under it, what each thing in it is and the settings that make it. */
function shownAs(picture: Picture, images: string): string {
  // A building's kind is the heading it is under.
  const made = (props: Readonly<Values>): string => Object.entries(props).filter(([name]) => !('seed' in props && name === 'kind')).map(([name, value]) => `\`${name} ${sceneValue(value)}\``).join(', ');
  const lines = picture.shown.map(one => (made(one.props) && !/^seed \d+$/.test(one.label) && !(Object.keys(one.props).length === 1 && Object.values(one.props)[0] === one.label)
    ? `${one.label}: ${made(one.props)}` : one.label));
  return `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n`
    + (lines.length > 1 ? `Left to right:\n\n${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}\n\n` : '');
}
const list = (names: readonly string[]): string => names.map(name => '`' + name + '`').join(', ');
const count = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function catalogMarkdown(catalog: Catalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings'): string {
  let page = `# Buildings: the catalogue

Everything \`@vim3d/buildings\` makes: ${catalog.kinds.length} kinds of building, their paints, and the ${catalog.parts.length} parts they are built
from. Each is a node in a scene, and everything about it is an option.

This page is written by the package from its own data (\`buildingCatalog()\`), so it lists what the code holds:
\`node packages/buildings/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. What each
number means, and the rules themselves, are in the specification under [Buildings](../SPEC.md#buildings).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Paints](#paints)
- [Rows](#rows): a different building on every lot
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
  page = page.replace('## Parts\n', `## Rows

\`geo:row\` stands a building on every lot, each lot's front to its street and no two neighbours alike. It makes a few
different buildings (\`variety\`), each a kind and a seed of its own, and draws each at every lot it is given to: a
street of two hundred houses stores eight.

    node /geo/row geo:row
    set count 7
    set seed 4
    add geo
    name row
    connect /geo/row/geometry /obj/row/geometry
    add geo
    name glass
    roughness 0.08
    connect /geo/row/glass /obj/glass/geometry

${catalog.row.pictures.map(picture => `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n${picture.shown.map(one => `${one.label[0].toUpperCase()}${one.label.slice(1)}: ${Object.entries(one.props).map(([name, value]) => `\`${name} ${sceneValue(value)}\``).join(', ')}.`).join('')}\n\n`).join('')}| Setting | As it comes | Meaning |
| --- | --- | --- |
${catalog.row.settings.map(setting => `| \`${setting.name}\` | ${setting.value} | ${setting.note} |\n`).join('')}
The buildings stand in one line: with \`setback -1\` their front walls are as far back from the front of the lots as
the longest steps among them reach. From \`near\` a group of them is drawn as flat panels and from \`far\` as boxes;
the groups are squares of ground \`cell\` wide, so the houses at the far end of a long street are light while the
near ones are whole.

## Blocks

\`geo:blocks\` stands a building on every outline in \`lots\`, as map data has them: each a footprint, or an object
with a \`footprint\` and what is known of the building: its \`height\` or its \`floors\`, and \`base\`, how high its
ground is. Every wall of every outline
is dressed as a wall of its kind, and a courtyard is left open.

![A town from outlines at dusk: houses, blocks and towers, some windows lit](${images}/blocks.jpg)

    node /geo/town geo:blocks
    set lots [{"footprint": [[0, 0], [24, 0], [24, 22], [0, 22]], "height": 62}, {"footprint": [[30, 0], [37, 0], [37, 14], [30, 14]], "floors": 3}, [[44, 0], [70, 2], [66, 24], [44, 22]]]
    add geo
    name town
    connect /geo/town/geometry /obj/town/geometry
    add geo
    name glass
    roughness 0.08
    connect /geo/town/glass /obj/glass/geometry

A building of \`tall\` floors or more is one of \`towers\` (${blockTowers.map(kind => '`' + kind + '`').join(', ')}); a lower one on an
outline the size of a house is one of \`houses\` (${blockHouses.map(kind => '`' + kind + '`').join(', ')}); the rest are one of \`kinds\`
(${blockKinds.map(kind => '`' + kind + '`').join(', ')}), whose walls repeat along any length. Each list can be any kinds of building. An
outline can name its own \`kind\` and \`seed\`.

| Setting | As it comes | What it is |
| --- | --- | --- |
${Object.entries(blockDefaults).map(([name, value]) => `| \`${name}\` | ${value} | ${blockNotes[name]} |\n`).join('')}| \`detail\` | \`panels\` | \`panels\`: every building as flat panels, light enough for a town. \`full\`: every part. \`mass\`: plain boxes. \`auto\`: whichever of the three suits how far each building is from \`eye\`, and only that one is made. \`lod\`: all three, for a renderer to change between. |
| \`eye\` | \`[0, 0, 0]\` | With \`detail auto\`: where the buildings are seen from. A setting or an input. |
| \`fronts\` | \`all\` | Which walls are fronts, as on \`geo:building\`. |
| \`params\`, \`parts\`, \`colors\`, \`paint\` |  | Given to every building, as \`geo:building\` takes them. |

A building is chosen by where its outline is and by \`seed\`, so it stays the same building when outlines are added
or taken away. Its glass goes to \`geo:lit\` like any other.

## Lit windows

\`geo:lit\` takes glass, of a building, a row or any part that gives it, and gives it back as windows that are lit and
windows that are dark. The lit ones come as \`warm\` and \`cool\` (and both together as \`lit\`), to draw with an
\`emission\` each; \`dark\` is the rest, as it was.

![A row of houses after dark, some windows lit warm and a few cool](${images}/lit.jpg)

    node /geo/row geo:row
    node /geo/lit geo:lit
    set share 0.45
    connect /geo/row/glass /geo/lit/glass
    add geo
    name windows-warm
    emission 1.7 0.95 0.35 1
    connect /geo/lit/warm /obj/windows-warm/geometry
    add geo
    name windows-cool
    emission 0.6 0.9 1.5 1
    connect /geo/lit/cool /obj/windows-cool/geometry
    add geo
    name windows-dark
    roughness 0.08
    connect /geo/lit/dark /obj/windows-dark/geometry

| Setting | As it comes | What it is |
| --- | --- | --- |
${Object.entries(litDefaults).map(([name, value]) => `| \`${name}\` | ${value} | ${litNotes[name]} |\n`).join('')}| \`warmColor\`, \`coolColor\` | \`${litColors.warmColor}\`, \`${litColors.coolColor}\` | The colours of the two lights. |

A window is lit or dark by where it is and by \`seed\`, so the same windows are lit at every frame and when more
houses are added to the street.

## Parts
`);
  page += `## A building from rules

Every kind above is a short list of rules, run by \`geo:grammar\`. A rule replaces a named shape by others, mostly by cutting its box into parts; a name with no rule is a final piece, and a part stands in it. \`rules\` is the list and \`start\` names the shape to begin with (the first rule's, left out). \`params\` are numbers the rules use.

    node /geo/house geo:grammar
    set rules ["Lot = extrude(floors * 3 + 0.6) Mass", "Mass = comp { front: Front | side: Wall | top: Roof }", "Front = split(y) { ~3: Floor * | 0.6: Cornice }", "Floor = split(x) { 0.4: Wall | ~2.2: Bay * | 0.4: Wall }", "Bay = split(x) { ~1: Wall | 1.1: Opening | ~1: Wall }", "Opening = split(y) { 0.9: Wall | 1.5: Window | ~1: Wall }"]
    set width 9
    set depth 12
    set params {"floors": 3}

[The specification](../SPEC.md#buildings) has every rule there is. A \`definition\` on \`geo:building\` is such rules with the numbers, parts and colours that finish them, and a program adds its own by name with \`buildings(contexts, { kinds })\`. [Digital assets](../assets.md) says how kinds and definitions work across every package.

`;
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
