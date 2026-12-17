import { type ContextValues, measureGeometry, sceneValue, showcase, type ShowcaseOptions } from '@vim3d/core';

import { barkPatterns } from './bark-image.js';
import { crownShapes } from './crown.js';
import {
  bedDefaults, type BedKind, bedKinds, hedgeDefaults, type HedgeKind, hedgeKinds, lawnDefaults, type LawnKind, lawnKinds,
} from './grounds.js';
import { venations } from './leaf-image.js';
import { flowerDefaults, fruitDefaults, leafDefaults, leafShapes, type PlantKinds } from './plant.js';
import { plantKinds } from './plant-kinds.js';

/**
 * The catalogue: every plant the package grows by name and every part it makes, described as data. Each comes with
 * what it is, the numbers and choices it takes, and scenes that show it. `docs/plants/README.md` is written from
 * this, so a host can list the same things.
 */
type Values = Record<string, unknown>;
/** One thing in a picture: what the caption says of it, and the props that make it. */
export interface PlantShown { readonly label: string; readonly props: Readonly<Values> }
/** A picture: a scene with its things in a row from left to right, and the size to render it at. */
export interface PlantPicture { readonly name: string; readonly shown: readonly PlantShown[]; readonly scene: string; readonly size: readonly [number, number] }

export interface CatalogPlant {
  readonly name: string;
  readonly about: string;
  /** Its numbers: what each is as it comes, the least and the most it can be, and what it changes. */
  readonly params: readonly { readonly name: string; readonly value: number; readonly min: number; readonly max: number; readonly note: string }[];
  /** Triangles for seed 1 with every leaf and ridge of bark built, and with them drawn as images. */
  readonly weight: { readonly mesh: number; readonly image: number };
  readonly pictures: readonly PlantPicture[];
}

export interface CatalogPlantPart {
  readonly type: string;
  readonly about: string;
  readonly numbers: readonly { readonly name: string; readonly value: number }[];
  readonly choices: readonly { readonly name: string; readonly values: readonly string[] }[];
  readonly colors: readonly string[];
  readonly pictures: readonly PlantPicture[];
}

/** Planting that covers ground: a lawn, a hedge or a bed, with its kinds. */
export interface CatalogPlanting {
  readonly type: string;
  readonly about: string;
  /** Each kind: what it is, what it sets, and its triangles: as stored, and as drawn when each part stands at every place. */
  readonly kinds: readonly { readonly name: string; readonly about: string; readonly sets: string; readonly weight: { readonly stored: number; readonly drawn: number } }[];
  /** The node's numbers. -1 as it comes: the kind's own. */
  readonly numbers: readonly { readonly name: string; readonly value: number; readonly note: string }[];
  readonly others: readonly { readonly name: string; readonly note: string }[];
  readonly colors: readonly string[];
  readonly pictures: readonly PlantPicture[];
}
/** The kinds of lawn, hedge and bed a catalogue lists. */
export interface PlantingKinds {
  readonly lawns: Readonly<Record<string, LawnKind>>;
  readonly hedges: Readonly<Record<string, HedgeKind>>;
  readonly beds: Readonly<Record<string, BedKind>>;
}

export interface PlantCatalog {
  readonly kinds: readonly CatalogPlant[];
  readonly parts: readonly CatalogPlantPart[];
  readonly plantings: readonly CatalogPlanting[];
  /** A garden: a lawn, a hedge round it, beds and a tree, each a node. */
  readonly garden: PlantPicture;
  /** Choices that belong to no one part: the bark a stem can have, and the shapes a grown crown can fill. */
  readonly lists: readonly { readonly name: string; readonly where: string; readonly values: readonly string[] }[];
}

/** What the four numbers every kind takes change. */
const notes: Readonly<Record<string, string>> = {
  height: 'How tall it stands.',
  spread: 'How wide it reaches.',
  age: 'How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades.',
  thickness: 'The radius of its trunk or stem at the ground.',
};

const leaf = '#3f7a34', tip = '#6f9a3c';
type PartSpec = { about: string; defaults: Readonly<Record<string, number>>; colors: string[]; choices?: Record<string, readonly string[]>; view: ShowcaseOptions; shown: [string, Values][] };
const partSpecs: Readonly<Record<string, PartSpec>> = {
  'geo:leaf': {
    about: 'One leaf: a blade of a given shape along a midrib, arched, folded and twisted, with lobes, teeth, a wavy edge, veins and holes. As a mesh the blade is built; as an image it is a short strip with the leaf drawn on it.',
    defaults: leafDefaults, colors: ['color', 'tipColor', 'ribColor', 'edgeColor', 'veinColor'], choices: { shape: leafShapes, venation: venations, detail: ['mesh', 'image'] },
    view: { from: [0, 1, 0.45], rest: true },
    shown: [
      ...leafShapes.map((shape): [string, Values] => [shape, { shape, width: shape === 'needle' || shape === 'strap' || shape === 'sword' ? 0.14 : 0.5, arch: 8, color: leaf, tipColor: tip }]),
      ['lobed, with veins from one point', { shape: 'round', width: 0.9, lobes: 5, lobeDepth: 0.5, veins: 5, venation: 'palmate', arch: 8, detail: 'image', color: leaf, tipColor: tip }],
      ['toothed, with veins off the midrib', { shape: 'ovate', width: 0.5, teeth: 14, veins: 7, arch: 8, detail: 'image', color: leaf, tipColor: tip }],
      ['with holes between the veins', { shape: 'heart', width: 0.8, holes: 0.7, veins: 6, arch: 8, detail: 'image', color: '#2f6b3a', tipColor: '#3f7a34' }],
    ],
  },
  'geo:flower': {
    about: 'One flower at the end of a stem: petals in one or more rings round a centre, opened and curled by so much.',
    defaults: flowerDefaults, colors: ['color', 'tipColor', 'edgeColor', 'centerColor'], choices: { shape: leafShapes },
    view: { from: [-0.3, 0.3, 1], rest: true, turn: -90 },
    shown: [
      ['as it comes, tipped with pink', { tipColor: '#e6a8bf', centerColor: '#d9a441' }],
      ['eight narrow petals in two rings', { petals: 8, layers: 2, width: 0.03, color: '#e9c9d8', tipColor: '#c9698a', centerColor: '#d9a441' }],
      ['a cup, hardly open', { petals: 6, open: 25, curl: 5, width: 0.07, shape: 'ovate', color: '#d94f3a', tipColor: '#e9a23a', centerColor: '#3a2c20' }],
      ['wide open and curled back', { petals: 5, open: 95, curl: 60, shape: 'heart', width: 0.08, color: '#f2e9a0', tipColor: '#e9c23a', centerColor: '#8a5a2a' }],
    ],
  },
  'geo:fruit': {
    about: 'One fruit hanging from a stalk: round, or longer than it is wide.',
    defaults: fruitDefaults, colors: ['color', 'tipColor'],
    view: { from: [-0.3, 0.35, 1], rest: true },
    shown: [['as it comes', { color: '#e08a2a' }], ['long', { length: 1.7, color: '#e9d23a', tipColor: '#9aa83a' }], ['flat', { length: 0.7, size: 0.1, color: '#b5332a' }]],
  },
};

type Evaluate = (type: string, props: Values) => ContextValues;

const plantingNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:lawn': {
    width: 'How wide the ground is, along x, about the origin.', depth: 'How deep, along z.', height: 'How tall the grass stands.',
    density: 'Tufts to a square unit of ground. 0: bare ground.', blades: 'Blades in a tuft.', stripes: 'The width of each mown stripe, on a rectangle. 0: none.',
    flowers: 'Flowers to a square unit. 0: none.', far: 'From further off than this only the ground is drawn. 0: the grass always.', seed: 'Another scattering.',
  },
  'geo:hedge': {
    length: 'How long it is, along x, about the origin.', height: 'How tall.', width: 'How wide.', round: 'How far its top edges are rounded off, from 0 (square) to 1.',
    bumps: 'How far its surface swells and dips, as a share of its width.', leaf: 'How long each leaf is.', leaves: 'Sprays of leaves to a square unit of its surface. 0: none.',
    far: 'From further off than this only its body is drawn. 0: its leaves always.', seed: 'Another shape and scattering.',
  },
  'geo:bed': {
    width: 'How wide the bed is, along x, about the origin.', depth: 'How deep, along z.', spacing: 'How far apart its plants stand.', edge: 'How high the edging round it stands. 0: none.',
    sorts: 'How many different plants of each kind are grown, from 1 to 8. Each is drawn at every place one of it stands.',
    far: 'From further off than this only the soil and edging are drawn. 0: the plants always.', seed: 'Another planting.',
  },
};
const plantingSpecs: readonly { type: string; about: string; defaults: Readonly<Record<string, number>>; from: keyof PlantingKinds; shown: Values; others: Readonly<Record<string, string>> }[] = [
  {
    type: 'geo:lawn', from: 'lawns', defaults: lawnDefaults, shown: { width: 3, depth: 3 },
    about: 'Ground under grass. The ground is one sheet; the grass is four tufts, each drawn at thousands of places. A lawn that would be more than 60,000 tufts is thinned to that many.',
    others: { outline: 'A list of corners, each `[x, z]`: ground of any shape, in place of `width` and `depth`.' },
  },
  {
    type: 'geo:hedge', from: 'hedges', defaults: hedgeDefaults, shown: { length: 3 },
    about: 'A hedge along a path. Its body is one mesh that swells and dips; its leaves are three sprays, each drawn all over it.',
    others: { path: 'A list of places, each `[x, z]`, in place of `length`: the hedge runs through them, keeping its width round corners. A path that ends where it began is a ring.' },
  },
  {
    type: 'geo:bed', from: 'beds', defaults: bedDefaults, shown: { width: 3, depth: 2 },
    about: 'A planted bed: soil, an edging, and plants. Each kind of plant is grown a few times over and each is drawn wherever one stands. It also gives `points`: where each plant is, and its kind.',
    others: {
      outline: 'A list of corners, each `[x, z]`: a bed of any shape, in place of `width` and `depth`.',
      plants: 'A list, in place of the kind\'s own: each a kind of plant, or `{ "kind", "share", "props" }` with how much of the bed is its and settings for its `geo:plant`.',
      detail: '`mesh` or `image`, for every plant in it.',
    },
  },
];
const gardenScene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T15:30:00-07:00
world sky on
world sky lighting on
world sky intensity 0.7
world sun on
view transform agx
display none

# A garden: a lawn, a hedge round three sides, two beds and a tree.

s Cam0
position -7.5 4.6 11
camera lookat 0.5 0.4 -1
fovy 36

node /geo/ground geo:box
set width 60
set height 0.1
set depth 60
add geo
name ground
position 0 -0.06 0
diffuse 0.62 0.6 0.55 1
connect /geo/ground/geometry /obj/ground/geometry

node /geo/lawn geo:lawn
set kind lawn
set width 12
set depth 8
add geo
name lawn
connect /geo/lawn/geometry /obj/lawn/geometry

node /geo/hedge geo:hedge
set kind box
set path [[-6.4, 4.2], [-6.4, -4.4], [6.4, -4.4], [6.4, 4.2]]
add geo
name hedge
connect /geo/hedge/geometry /obj/hedge/geometry

node /geo/border geo:bed
set kind border
set width 10
set depth 1.4
add geo
name border
position 0 0 -3.2
connect /geo/border/geometry /obj/border/geometry

node /geo/roses geo:bed
set kind roses
set outline [[3.2, 0.2], [5.6, 0.2], [5.6, 3.4], [4.4, 3.8], [3.2, 3]]
add geo
name roses
connect /geo/roses/geometry /obj/roses/geometry

node /geo/tree geo:plant
set kind blossom
set height 4.5
set detail image
add geo
name tree
position -3.6 0 0.6
connect /geo/tree/geometry /obj/tree/geometry
`;
/** Pictures of a list of things, a few to a picture. */
function pictures(name: string, shown: readonly PlantShown[], type: string, evaluate: Evaluate, each: number, gap: (box: readonly number[]) => number, options?: ShowcaseOptions): PlantPicture[] {
  const out: PlantPicture[] = [];
  for (let i = 0; i < shown.length; i += each) {
    const some = shown.slice(i, i + each), title = shown.length > each ? `${name}-${i / each + 1}` : name;
    const things = some.map(one => ({ type, props: one.props, outputs: { geometry: evaluate(type, { ...one.props }).geometry } as ContextValues }));
    const widest = Math.max(...things.map(thing => { const { box } = measureGeometry(thing.outputs.geometry); return Math.max(box[3] - box[0], options?.turn ? box[5] - box[2] : 0); }));
    out.push({ name: title, shown: some, ...showcase(title, some.map(one => one.label), things, gap([widest]), options) });
  }
  return out;
}

/**
 * Everything the package makes, described. `evaluate` builds a node of a type from its props: pass the `evaluate`
 * of the node types the package is installed with, as `scripts/catalog.mjs` does.
 */
export function plantCatalog(
  evaluate: Evaluate, kinds: PlantKinds = plantKinds, grounds: PlantingKinds = { lawns: lawnKinds, hedges: hedgeKinds, beds: bedKinds },
): PlantCatalog {
  const within = (value: number, { min, max }: { min: number; max: number }) => +Math.min(max, Math.max(min, value)).toPrecision(3);
  const entries = Object.entries(kinds).map(([name, kind]): CatalogPlant => {
    const params = Object.entries((kind.params ?? {}) as Record<string, { default: number; min: number; max: number }>);
    const of = (param: string) => params.find(([key]) => key === param)?.[1];
    const height = of('height'), spread = of('spread'), age = of('age');
    const shown: PlantShown[] = [
      ...[1, 2, 3].map(seed => ({ label: 'seed ' + seed, props: { kind: name, seed } })),
      ...(height ? [{ label: 'shorter', props: { kind: name, seed: 1, height: within(height.default * 0.6, height) } }] : []),
      ...(spread ? [{ label: 'wider', props: { kind: name, seed: 1, spread: within(spread.default * 1.5, spread) } }] : []),
      ...(age ? [{ label: 'younger', props: { kind: name, seed: 1, age: within(Math.round(age.default * 0.6), age) } }] : []),
    ];
    const weigh = (detail: string) => measureGeometry(evaluate('geo:plant', { kind: name, seed: 1, detail }).geometry).drawn;
    return {
      name, about: typeof kind.about === 'string' ? kind.about : '',
      params: params.map(([param, range]) => ({ name: param, value: range.default, min: range.min, max: range.max, note: notes[param] ?? '' })),
      weight: { mesh: weigh('mesh'), image: weigh('image') },
      pictures: pictures('plant-' + name, shown, 'geo:plant', evaluate, 6, ([wide]) => wide * 0.12),
    };
  });
  const parts = Object.entries(partSpecs).map(([type, spec]): CatalogPlantPart => ({
    type, about: spec.about, colors: spec.colors,
    numbers: Object.entries(spec.defaults).map(([name, value]) => ({ name, value })),
    choices: Object.entries(spec.choices ?? {}).map(([name, values]) => ({ name, values })),
    pictures: pictures('part-' + type.slice(4), spec.shown.map(([label, props]) => ({ label, props })), type, evaluate, 6, ([wide]) => wide * (spec.view.turn ? 0.5 : 0.25), spec.view),
  }));
  const plantings = plantingSpecs.map((spec): CatalogPlanting => {
    const own = grounds[spec.from] as unknown as Readonly<Record<string, { about: string; colors: Readonly<Record<string, string>> } & Readonly<Record<string, unknown>>>>;
    const shown = Object.keys(own).map(name => ({ label: name, props: { kind: name, ...spec.shown } }));
    return {
      type: spec.type, about: spec.about, colors: Object.keys(Object.values(own)[0].colors),
      kinds: Object.entries(own).map(([name, kind]) => {
        const { stored, drawn } = measureGeometry(evaluate(spec.type, { kind: name, ...spec.shown }).geometry);
        const sets = Object.entries(kind).filter(([key]) => key !== 'about').map(([key, value]) => (key === 'colors'
          ? Object.entries(value as Record<string, string>).map(([color, hex]) => `\`${color}\` ${hex}`).join(', ')
          : key === 'plants' ? 'plants ' + (value as { kind: string; share?: number }[]).map(plant => `\`${plant.kind}\`${plant.share && plant.share !== 1 ? ' ×' + plant.share : ''}`).join(', ')
            : `\`${key}\` ${String(value)}`)).join(', ');
        return { name, about: kind.about, sets, weight: { stored, drawn } };
      }),
      numbers: Object.entries(spec.defaults).map(([name, value]) => ({ name, value, note: plantingNotes[spec.type][name] ?? '' })),
      others: Object.entries(spec.others).map(([name, note]) => ({ name, note })),
      pictures: pictures('planting-' + spec.type.slice(4), shown, spec.type, evaluate, 5, ([wide]) => wide * 0.12, { from: [-0.3, 0.42, 1], at: '15:00' }),
    };
  });
  return {
    kinds: entries, parts, plantings,
    garden: { name: 'planting-garden', shown: [{ label: 'a garden', props: {} }], scene: gardenScene, size: [1200, 520] },
    lists: [
      { name: 'Bark', where: '`pattern` of `geo:tube`, and `stems.pattern` of a plant\'s definition', values: barkPatterns },
      { name: 'Crown shapes', where: '`skeleton.crown.shape` of a plant\'s definition, for a crown grown by competing for space', values: crownShapes },
    ],
  };
}

/** A picture and, under it, what each thing in it is and the settings that make it. */
function shownAs(picture: PlantPicture, images: string): string {
  const made = (props: Readonly<Values>): string => Object.entries(props).filter(([name]) => !('seed' in props && name === 'kind')).map(([name, value]) => `\`${name} ${sceneValue(value)}\``).join(', ');
  const lines = picture.shown.map(one => (made(one.props) && !/^seed \d+$/.test(one.label) ? `${one.label}: ${made(one.props)}` : one.label));
  return `![${picture.shown.map(one => one.label).join(', ')}](${images}/${picture.name}.jpg)\n\n`
    + (lines.length > 1 ? `Left to right:\n\n${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}\n\n` : '');
}
const count = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function plantCatalogMarkdown(catalog: PlantCatalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants'): string {
  let page = `# Plants: the catalogue

Everything \`@vim3d/plants\` grows by name: ${catalog.kinds.length} kinds of plant, and the parts they are made of. Each is a node in a
scene.

This page is written by the package from its own data (\`plantCatalog()\`), so it lists what the code holds:
\`node packages/plants/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. How a plant
is grown, and how to write one of your own, is in the specification under [Plants](../SPEC.md#plants).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Parts](#parts): ${catalog.parts.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [Planting that covers ground](#planting-that-covers-ground): ${catalog.plantings.map(planting => `[\`${planting.type}\`](#${planting.type.replace(':', '')})`).join(', ')}
- [A plant of your own](#a-plant-of-your-own): a \`definition\`, \`geo:tube\` and \`geo:stamp\`
- [How heavy each kind is](#how-heavy-each-kind-is)

## Kinds

A kind is a skeleton, stems and leaves over a few numbers. The seed varies it: no two seeds grow the same plant.

    node /geo/tree geo:plant
    set kind oak
    set seed 7
    set height 10
    set detail image

`;
  for (const kind of catalog.kinds) {
    page += `### \`${kind.name}\`\n\n${kind.pictures.map(picture => shownAs(picture, images)).join('')}${kind.about}\n\n`
      + '| Number | As it comes | From | To | What it changes |\n| --- | ---: | ---: | ---: | --- |\n'
      + kind.params.map(param => `| \`${param.name}\` | ${param.value} | ${param.min} | ${param.max} | ${param.note} |\n`).join('') + '\n';
  }
  page += `## Parts

Each part is a node of its own, and a plant puts one at every mark of its skeleton. Sizes are in scene units.

`;
  for (const part of catalog.parts) {
    page += `### \`${part.type}\`\n\n${part.pictures.map(picture => shownAs(picture, images)).join('')}${part.about}\n\n`
      + '| Numbers | |\n| --- | --- |\n'
      + `| As it comes | ${part.numbers.map(number => `\`${number.name}\` ${number.value}`).join(', ')} |\n`
      + part.choices.map(choice => `| \`${choice.name}\` | ${choice.values.map(value => '`' + value + '`').join(', ')} |\n`).join('')
      + `| Colours | ${part.colors.map(color => '`' + color + '`').join(', ')} |\n\n`;
  }
  page += catalog.lists.map(list => `**${list.name}** (${list.where}): ${list.values.map(value => '`' + value + '`').join(', ')}.\n\n`).join('');
  page += `## A plant of your own

A kind is a **definition**: the numbers that can be set, a skeleton of stems that branch, and what grows at its marks. \`definition\` on \`geo:plant\` gives one in the scene in place of a \`kind\`, and \`params\` sets any of its numbers that are not \`height\`, \`spread\`, \`age\` or \`thickness\`:

    node /geo/reed geo:plant
    set definition {"params": {"height": {"default": 1.2, "min": 0.2, "max": 4}, "lean": 12}, "derive": {"leaf": "height*0.5"}, "skeleton": {"axiom": "^(90)[&(\${lean})S]/(120)[&(\${lean})S]/(120)[&(\${lean})S]", "rules": ["S = !(0.012)F(\${height})L"], "generations": 1, "angle": 25, "step": 1}, "stems": {"radius": 1, "sides": 5, "color": "#6a7a3a"}, "leaves": {"L": {"length": "leaf", "width": "leaf*0.08", "shape": "lance", "color": "#5d8a34"}}, "fit": false}
    set params {"lean": 20}
    set seed 3

[The specification](../SPEC.md#plants) says what each part of a definition means. A program that reads scenes adds definitions by name, and they are then kinds like the ones above: \`plants(contexts, { kinds: { reed: { ... } } })\`. [Digital assets](../assets.md) says how kinds and definitions work across every package.

Two more nodes are what a plant is made with, for a plant put together by hand. \`geo:tube\` wraps a tube round each curve of its \`paths\`, at \`radius\`, with \`sides\` sides; \`bark\` (0 to 1) cuts furrows that deep and \`ridges\` is how many run round the stem, in \`barkColor\`. \`geo:stamp\` makes a node of \`type\` at every point: \`props\` are the settings every copy shares, \`bind\` takes a setting from each point, and \`orient\` is how each copy is turned.

    node /geo/shoots geo:lsystem
    set axiom "^(90)!(0.06)A(6)"
    set rules ["A(n) ? n > 0 = F(0.45)!(n*0.008)[+(48)F(0.3)K(n)]/(137.5)A(n-1)"]
    set generations 7
    set marks K
    set seed 1
    node /geo/wood geo:tube
    connect /geo/shoots/polylines /geo/wood/paths
    node /geo/foliage geo:stamp
    set type geo:leaf
    set bind {"length": {"from": "value", "scale": 0.16, "offset": 0.3}}
    connect /geo/shoots/points /geo/foliage/points

`;
  page += `## Planting that covers ground

A lawn, a hedge and a bed are each one node. What repeats in them (a tuft of grass, a spray of leaves, a plant) is
made a few times and drawn at every place it stands, so a lawn of a hundred thousand triangles is stored as a
few hundred; and from further off than \`far\` only the ground or the body under it is drawn.

![a garden](${images}/${catalog.garden.name}.jpg)

That garden is a lawn, a hedge round three sides of it, two beds and a tree:

    node /geo/lawn geo:lawn
    set kind lawn
    set width 12
    set depth 8
    add geo
    name lawn
    connect /geo/lawn/geometry /obj/lawn/geometry

    node /geo/hedge geo:hedge
    set kind box
    set path [[-6.4, 4.2], [-6.4, -4.4], [6.4, -4.4], [6.4, 4.2]]
    add geo
    name hedge
    connect /geo/hedge/geometry /obj/hedge/geometry

    node /geo/roses geo:bed
    set kind roses
    set outline [[3.2, 0.2], [5.6, 0.2], [5.6, 3.4], [4.4, 3.8], [3.2, 3]]
    add geo
    name roses
    connect /geo/roses/geometry /obj/roses/geometry

A bush on its own is a plant (\`boxwood\`, \`lavender\`, \`hydrangea\`, \`rose\`, \`fern\`, \`agave\`, \`fountain\`, \`shrub\`),
and many of one are \`geo:copy\` with \`instances "on"\`: the plant once, drawn at every point.

`;
  for (const planting of catalog.plantings) {
    page += `### \`${planting.type}\`\n\n${planting.pictures.map(picture => shownAs(picture, images)).join('')}${planting.about}\n\n`
      + '| Kind | What it is | It sets | Stored | Drawn |\n| --- | --- | --- | ---: | ---: |\n'
      + planting.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${kind.sets} | ${count(kind.weight.stored)} | ${count(kind.weight.drawn)} |\n`).join('')
      + '\nStored and drawn are triangles, for the one pictured.\n\n'
      + '| Setting | As it comes | Meaning |\n| --- | ---: | --- |\n'
      + `| \`kind\` | \`${planting.kinds[0].name}\` | ${planting.kinds.map(kind => '`' + kind.name + '`').join(', ')}. |\n`
      + planting.numbers.map(number => `| \`${number.name}\` | ${number.value === -1 ? 'the kind\'s' : number.value} | ${number.note} |\n`).join('')
      + planting.others.map(other => `| \`${other.name}\` | | ${other.note} |\n`).join('')
      + `| ${planting.colors.map(color => '`' + color + '`').join(', ')} | the kind's | Colours, such as \`"#3f7a2c"\`. |\n\n`;
  }
  page += `## How heavy each kind is

Triangles for seed 1. With \`detail "image"\` each leaf is a short strip with the leaf drawn on it, and bark is
drawn on the stem.

| Kind | \`detail "mesh"\` | \`detail "image"\` |
| --- | ---: | ---: |
${catalog.kinds.map(kind => `| \`${kind.name}\` | ${count(kind.weight.mesh)} | ${count(kind.weight.image)} |\n`).join('')}`;
  return page;
}
