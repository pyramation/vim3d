import { type ContextValues, sceneValue, showcase } from '@vim3d/core';

import type { PatternDefinition, PatternKinds } from './pattern.js';
import { patternKinds } from './pattern-kinds.js';

/**
 * The catalogue: every pattern the package knows by name, described as data. Each comes with what it is, its
 * numbers and colours, the definition itself, and scenes that show it. `docs/patterns/README.md` is written from
 * this, so a host can list the same things.
 */
type Values = Record<string, unknown>;
/** One thing in a picture: what the caption says of it, and the props that make it. */
export interface PatternShown { readonly label: string; readonly props: Readonly<Values> }
/** A picture: a scene with its things in a row from left to right, and the size to render it at. */
export interface PatternPicture { readonly name: string; readonly shown: readonly PatternShown[]; readonly scene: string; readonly size: readonly [number, number] }

export interface CatalogPattern {
  readonly name: string;
  readonly about: string;
  /** How far one tile reaches, in scene units. */
  readonly size: number;
  /** Its numbers: what each is as it comes, the least and the most it can be, and what it changes. */
  readonly params: readonly { readonly name: string; readonly value: number; readonly min?: number; readonly max?: number; readonly note: string }[];
  readonly colors: readonly { readonly name: string; readonly value: string }[];
  /** Which images it gives besides its colours. */
  readonly relief: boolean;
  readonly roughness: boolean;
  /** The definition, as a scene would write it. */
  readonly definition: PatternDefinition;
}

export interface PatternCatalog {
  readonly kinds: readonly CatalogPattern[];
  /** Every kind as a panel, a few to a picture; then one kind changed by its numbers, colours and seed. */
  readonly pictures: readonly PatternPicture[];
  readonly changed: PatternPicture;
  /** The functions an expression can call, for the page. */
  readonly functions: readonly { readonly name: string; readonly gives: string }[];
}

type Evaluate = (type: string, props: Values) => ContextValues;
// Each is shown lying flat, from above, where the sun reaches it.
const panel = { width: 2.4, depth: 2.4, resolution: 256 };

function picture(name: string, shown: readonly PatternShown[], evaluate: Evaluate): PatternPicture {
  const things = shown.map(one => ({ type: 'geo:pattern', props: one.props, outputs: { geometry: evaluate('geo:pattern', { ...one.props }).geometry } as ContextValues }));
  return { name, shown, ...showcase(name, shown.map(one => one.label), things, 0.3, { from: [0, 1, 0.5], rest: true, at: '13:00' }) };
}

const functions: PatternCatalog['functions'] = [
  { name: 'noise2(x, y)', gives: 'Smooth noise, from −1 to 1.' },
  { name: 'fbm(x, y, octaves, gain)', gives: 'Noise summed over several scales, each finer and fainter: from −1 to 1. Clouds, blotches, grain.' },
  { name: 'ridged(…)`, `billow(…)', gives: 'The same sum with sharp ridges, or with rounded billows: from 0 to 1.' },
  { name: 'worley(x, y)', gives: 'The distance to the nearest of a scatter of points: round cells, pebbles, pits.' },
  { name: 'worley2(x, y)', gives: '0 along the lines where two cells meet: joints, cracks, veins.' },
  { name: 'cell(x, y)', gives: 'A number from 0 to 1 for the cell a place is in: a different shade for every stone.' },
  { name: 'brick(x, y, length, height, mortar)', gives: 'How far a place is into its brick: 0 in a joint.' },
  { name: 'brickid(x, y, length, height)', gives: 'A number from 0 to 1 for the brick a place is in.' },
  { name: 'checker(x, y)', gives: '0 or 1, in squares.' },
  { name: 'smoothstep(a, b, x)`, `step(edge, x)', gives: 'A soft or a hard edge at a value.' },
  { name: 'mix(a, b, u)`, `clamp`, `fit`, `bias`, `gain', gives: 'Shaping a value.' },
  { name: 'fract(x)`, `floor(x)`, `modulo(a, b)', gives: 'Repeating: stripes, rows, boards.' },
  { name: 'rand(seed)', gives: 'A number from 0 to 1 for a whole number: a tone for each row or board.' },
];

/** Everything the package makes, described. `evaluate` builds a node of a type from its props. */
export function patternCatalog(evaluate: Evaluate, kinds: PatternKinds = patternKinds): PatternCatalog {
  const entries = Object.entries(kinds).map(([name, kind]): CatalogPattern => ({
    name, about: kind.about ?? '', size: kind.size ?? 1,
    params: Object.entries(kind.params ?? {}).map(([param, range]) => ({
      name: param, ...(typeof range === 'number' ? { value: range } : { value: range.default, ...(range.min !== undefined && { min: range.min }), ...(range.max !== undefined && { max: range.max }) }),
      note: kind.notes?.[param] ?? '',
    })),
    colors: Object.entries(kind.colors ?? {}).map(([color, value]) => ({ name: color, value })),
    relief: kind.height !== undefined, roughness: kind.roughness !== undefined,
    definition: kind,
  }));
  const shown = entries.map(entry => ({ label: entry.name, props: { kind: entry.name, ...panel } })), each = 5, pictures: PatternPicture[] = [];
  for (let i = 0; i < shown.length; i += each) pictures.push(picture(`patterns-${i / each + 1}`, shown.slice(i, i + each), evaluate));
  const changed = picture('pattern-changed', [
    { label: 'brick as it comes', props: { kind: 'brick', ...panel } },
    { label: 'another seed', props: { kind: 'brick', seed: 7, ...panel } },
    { label: 'longer bricks, wider joints', props: { kind: 'brick', params: { across: 3, courses: 10, mortar: 0.025 }, ...panel } },
    { label: 'other colours', props: { kind: 'brick', colors: { dark: '#7d745f', brick: '#a39a80', light: '#c2b99c', mortar: '#5a564c' }, ...panel } },
    { label: 'all alike', props: { kind: 'brick', params: { vary: 0 }, colors: { mortar: '#e9e5da' }, ...panel } },
  ], evaluate);
  return { kinds: entries, pictures, changed, functions };
}

/** A picture and, under it, what each thing in it is and the settings that make it. */
function shownAs(one: PatternPicture, images: string): string {
  const made = (props: Readonly<Values>): string => Object.entries(props).filter(([name]) => !(name in panel)).map(([name, value]) => `\`set ${name} ${sceneValue(value)}\``).join(', ');
  return `![${one.shown.map(each => each.label).join(', ')}](${images}/${one.name}.jpg)\n\n`
    + `Left to right:\n\n${one.shown.map((each, i) => `${i + 1}. ${each.label === each.props.kind ? `\`${each.label}\`` : `${each.label}: ${made(each.props)}`}`).join('\n')}\n\n`;
}

/** The catalogue as a page of Markdown, with its pictures at `images/<name>.jpg`. */
export function patternCatalogMarkdown(catalog: PatternCatalog, images = 'images'): string {
  let page = `# Patterns: the catalogue

Every texture \`@vim3d/patterns\` knows by name: ${catalog.kinds.length} kinds. Each is a few expressions over a place on a
surface, baked to images, and \`geo:pattern\` puts one on a mesh. A scene can change a kind's numbers and colours,
or write a pattern of its own in the same words.

This page is written by the package from its own data (\`patternsCatalog()\`), so it lists what the code holds:
\`node js/packages/patterns/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. What a
definition can hold is in the specification under [Patterns](../SPEC-2.md#patterns).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Changing a kind](#changing-a-kind)
- [Writing your own](#writing-your-own)

## Using one

A mesh or a box connected to the node comes out wearing the pattern, at its true size on every face: a brick is as
long on a short wall as on a long one.

    node /geo/wall geo:box
    set width 6
    set height 3
    set depth 0.3
    node /geo/brick geo:pattern
    set kind brick
    connect /geo/wall/geometry /geo/brick/geometry
    add geo
    name wall
    connect /geo/brick/geometry /obj/wall/geometry

With nothing connected, the node gives a piece of surface \`width\` by \`depth\`, lying \`flat\` or standing
\`upright\` (\`lie\`): a floor, a path, a panel. \`resolution\` is the size of the image (128; up to 1024), and
\`size\` how far one tile of it reaches.

## Kinds

${catalog.pictures.map(one => shownAs(one, images)).join('')}`;
  for (const kind of catalog.kinds) {
    page += `### \`${kind.name}\`\n\n${kind.about}\n\nA tile is ${kind.size} across. It gives its colours${kind.relief ? ', its relief' : ''}${kind.roughness ? ' and its roughness' : ''}.\n\n`;
    if (kind.params.length) {
      page += '| Number | As it comes | From | To | What it changes |\n| --- | ---: | ---: | ---: | --- |\n'
        + kind.params.map(param => `| \`${param.name}\` | ${param.value} | ${param.min ?? ''} | ${param.max ?? ''} | ${param.note} |\n`).join('') + '\n';
    }
    if (kind.colors.length) page += `Colours: ${kind.colors.map(color => `\`${color.name}\` ${color.value}`).join(', ')}.\n\n`;
    // The definition without what is said of it above.
    const definition = Object.fromEntries(Object.entries(kind.definition as PatternDefinition & Values).filter(([key]) => key !== 'about' && key !== 'notes'));
    page += `<details><summary>Its definition</summary>\n\n\`\`\`json\n${JSON.stringify(definition, null, 2)}\n\`\`\`\n\n</details>\n\n`;
  }
  page += `## Changing a kind

\`params\` changes its numbers and \`colors\` its colours, each by name; \`seed\` gives another of the same.

${shownAs(catalog.changed, images)}## Writing your own

Set \`definition\` instead of \`kind\`. Open any definition above for a start: each is what a scene would write.

    node /geo/veined geo:pattern
    set definition {"size": 2, "let": {"w": "fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)", "vein": "pow(abs(sin((@u * 2 + @v + @w) * $PI)), 0.35)"}, "color": {"ramp": "@vein", "stops": [[0, "#4c4b55"], [0.55, "#cdc8c0"], [1, "#f1eee7"]]}, "roughness": "0.12 + 0.25 * (1 - @vein)"}

An expression reads the place (\`@u\`, \`@v\` from 0 to 1 across a tile; \`@x\`, \`@y\` the same in scene units),
\`@size\`, \`@seed\`, \`@t\`, each of \`params\`, and each value named in \`let\`, in the order written. It can call:

| Function | Gives |
| --- | --- |
${catalog.functions.map(one => `| \`${one.name}\` | ${one.gives} |\n`).join('')}
Each noise also takes a seed and a period. For a tile that repeats with no seam, give the period: the number of
units the tile holds, as in \`fbm(@u * 8, @v * 8, 5, 0.5, 0, 8)\`. The whole list, with every argument, is in the
specification under [Expressions](../SPEC-2.md#3-expressions).
`;
  return page;
}
