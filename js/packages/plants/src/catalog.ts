import { type ContextValues, measureGeometry, sceneValue, showcase, type ShowcaseOptions } from '@vim3d/core';

import { barkPatterns } from './bark-image.js';
import { crownShapes } from './crown.js';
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

export interface PlantCatalog {
  readonly kinds: readonly CatalogPlant[];
  readonly parts: readonly CatalogPlantPart[];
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
export function plantCatalog(evaluate: Evaluate, kinds: PlantKinds = plantKinds): PlantCatalog {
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
  return {
    kinds: entries, parts,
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

/** The catalogue as a page of Markdown, with its pictures at `images/<name>.jpg`. */
export function plantCatalogMarkdown(catalog: PlantCatalog, images = 'images'): string {
  let page = `# Plants: the catalogue

Everything \`@vim3d/plants\` grows by name: ${catalog.kinds.length} kinds of plant, and the parts they are made of. Each is a node in a
scene.

This page is written by the package from its own data (\`plantCatalog()\`), so it lists what the code holds:
\`node js/packages/plants/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. How a plant
is grown, and how to write one of your own, is in the specification under [Plants](../SPEC-2.md#plants).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Parts](#parts): ${catalog.parts.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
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
  page += `## How heavy each kind is

Triangles for seed 1. With \`detail "image"\` each leaf is a short strip with the leaf drawn on it, and bark is
drawn on the stem.

| Kind | \`detail "mesh"\` | \`detail "image"\` |
| --- | ---: | ---: |
${catalog.kinds.map(kind => `| \`${kind.name}\` | ${count(kind.weight.mesh)} | ${count(kind.weight.image)} |\n`).join('')}`;
  return page;
}
