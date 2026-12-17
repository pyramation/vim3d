import { type ContextValues, sceneValue, showcase } from '@vim3d/core';

import { cloudKinds } from './cloud-kinds.js';
import { cloudHeights } from './clouds.js';
import type { PatternDefinition, PatternKinds } from './pattern.js';
import { patternKinds } from './pattern-kinds.js';
import { skyFile, skyScene } from './skies.js';
import { type SkyDefinition, type SkyKinds, skyKinds } from './sky-kinds.js';
import { type WaterKinds, waterKinds, type Wave } from './water-kinds.js';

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
  /** Every kind of cloud, each with a picture of the sky it makes, and one kind at four times of day. */
  readonly clouds: readonly (CatalogPattern & { readonly height: number; readonly picture: PatternPicture })[];
  readonly cloudsByDay: readonly PatternPicture[];
  /** Every kind of water: what it is, its waves, its surface as a pattern, and a picture. */
  readonly waters: readonly {
    readonly name: string; readonly about: string; readonly waves: readonly Wave[]; readonly flow?: { readonly speed: number; readonly toward: number };
    readonly surface: CatalogPattern; readonly picture: PatternPicture;
  }[];
  /** Every sky by name: what it is, what it sets, the file a scene includes it by, and a picture. */
  readonly skies: readonly { readonly name: string; readonly about: string; readonly sky: SkyDefinition; readonly file: string; readonly text: string; readonly picture: PatternPicture }[];
  /** A few skies at other times of day. */
  readonly skiesByDay: readonly PatternPicture[];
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

/** A sky seen from the ground: someone standing in a field, looking up and ahead. */
function skyPicture(name: string, shown: PatternShown, when = '15:30'): PatternPicture {
  const settings = Object.entries(shown.props).map(([key, value]) => `set ${key} ${sceneValue(value)}\n`).join('');
  const scene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T${when}:00-07:00
world sky on
world sky lighting on
world sun on
view transform agx
display none

# ${name}: ${shown.label}.

s Cam0
position 0 1.7 0
camera lookat 0 42 -100
fovy 62

node /geo/ground geo:box
set width 4000
set height 0.1
set depth 4000
add geo
name ground
position 0 -0.05 0
diffuse 0.36 0.46 0.3 1
connect /geo/ground/geometry /obj/ground/geometry

node /geo/sky geo:clouds
${settings}add geo
name clouds
connect /geo/sky/geometry /obj/clouds/geometry
`;
  return { name, shown: [shown], scene, size: [1200, 460] };
}

/** Water seen from its bank, under a sky of cloud for it to mirror. `across` is how much of it there is. */
function waterPicture(name: string, shown: PatternShown, across: number): PatternPicture {
  const settings = Object.entries(shown.props).map(([key, value]) => `set ${key} ${sceneValue(value)}\n`).join('');
  const eye = Math.max(1.5, across * 0.018);
  const scene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T16:30:00-07:00
world sky on
world sky lighting on
world sun on
view transform agx
display none

# ${name}: ${shown.label}.

s Cam0
position 0 ${eye} ${+(across * 0.1).toFixed(2)}
camera lookat 0 0 ${+(-across * 0.08).toFixed(2)}
fovy 50
zfar 6000

node /geo/water geo:water
${settings}set width ${across}
set depth ${across}
set cuts 160
add geo
name water
connect /geo/water/geometry /obj/water/geometry

node /geo/sky geo:clouds
set kind cumulus
add geo
name clouds
connect /geo/sky/geometry /obj/clouds/geometry
`;
  return { name, shown: [shown], scene, size: [1200, 460] };
}
/** A sky over a few plain buildings on a lawn, to show its light and its shadows as well as its cloud. */
function weatherPicture(name: string, sky: string, label: string, when = '16:30'): PatternPicture {
  const block = (id: string, kind: string, size: readonly number[], at: readonly number[]): string => `
node /geo/${id} geo:box
set width ${size[0]}
set height ${size[1]}
set depth ${size[2]}
node /geo/${id}-wall geo:pattern
set kind ${kind}
connect /geo/${id}/geometry /geo/${id}-wall/geometry
add geo
name ${id}
position ${at[0]} ${size[1] / 2} ${at[1]}
connect /geo/${id}-wall/geometry /obj/${id}/geometry
`;
  const scene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T${when}:00-07:00
include ${skyFile(sky)}
view transform agx
display none

# ${name}: ${label}.

s Cam0
position 4 1.7 50
camera lookat -4 10 0
fovy 40
zfar 6000

node /geo/lawn geo:pattern
set kind grass
set width 1600
set depth 1600
add geo
name lawn
connect /geo/lawn/geometry /obj/lawn/geometry
${block('hall', 'plaster', [9, 12, 9], [-16, 6])}${block('shed', 'brick', [7, 7, 12], [6, 12])}${block('tower', 'concrete', [10, 22, 10], [-2, -34])}${block('store', 'plaster', [14, 8, 10], [26, -12])}${block('barn', 'wood', [12, 6, 8], [-42, -18])}`;
  return { name, shown: [{ label, props: {} }], scene, size: [1200, 460] };
}
/** How much water each kind is pictured with. */
const waterViews: Readonly<Record<string, number>> = { pond: 40, pool: 24, lake: 200, river: 120, harbour: 160, sea: 400 };

const described = (kinds: PatternKinds): CatalogPattern[] => Object.entries(kinds).map(([name, kind]): CatalogPattern => ({
  name, about: kind.about ?? '', size: kind.size ?? 1,
  params: Object.entries(kind.params ?? {}).map(([param, range]) => ({
    name: param, ...(typeof range === 'number' ? { value: range } : { value: range.default, ...(range.min !== undefined && { min: range.min }), ...(range.max !== undefined && { max: range.max }) }),
    note: kind.notes?.[param] ?? '',
  })),
  colors: Object.entries(kind.colors ?? {}).map(([color, value]) => ({ name: color, value })),
  relief: kind.height !== undefined, roughness: kind.roughness !== undefined,
  definition: kind,
}));

/** Everything the package makes, described. `evaluate` builds a node of a type from its props. */
export function patternCatalog(evaluate: Evaluate, kinds: PatternKinds = patternKinds, skies: PatternKinds = cloudKinds, waters: WaterKinds = waterKinds,
  weathers: SkyKinds = skyKinds): PatternCatalog {
  const named = Object.entries(weathers).map(([name, sky]) => ({
    name, about: sky.about ?? '', sky, file: skyFile(name), text: skyScene(name, sky), picture: weatherPicture('sky-' + name, name, name),
  }));
  const skiesByDay = ([['broken', 'dawn', '05:50'], ['mackerel', 'dusk', '20:25'], ['fair', 'night', '23:00']] as const).filter(([name]) => Object.hasOwn(weathers, name))
    .map(([name, label, when]) => weatherPicture(`sky-${name}-at-${label}`, name, `${name} at ${label}`, when));
  const water = Object.entries(waters).map(([name, kind]) => ({
    name, about: kind.about ?? '', waves: kind.waves ?? [], ...(kind.flow && { flow: kind.flow }), surface: described({ [name]: kind.surface })[0],
    picture: waterPicture('water-' + name, { label: name, props: { kind: name } }, waterViews[name] ?? 100),
  }));
  const clouds = described(skies).map(cloud => ({ ...cloud, height: cloudHeights[cloud.name] ?? 1500, picture: skyPicture('clouds-' + cloud.name, { label: cloud.name, props: { kind: cloud.name } }) }));
  const cloudsByDay = [['dawn', '05:50'], ['noon', '13:00'], ['dusk', '20:25'], ['night', '23:00']].map(([label, when]) => skyPicture('clouds-at-' + label, { label: 'cumulus at ' + label, props: { kind: 'cumulus', coverage: 0.5 } }, when));
  const entries = described(kinds);
  const shown = entries.map(entry => ({ label: entry.name, props: { kind: entry.name, ...panel } })), each = 5, pictures: PatternPicture[] = [];
  for (let i = 0; i < shown.length; i += each) pictures.push(picture(`patterns-${i / each + 1}`, shown.slice(i, i + each), evaluate));
  const changed = picture('pattern-changed', [
    { label: 'brick as it comes', props: { kind: 'brick', ...panel } },
    { label: 'another seed', props: { kind: 'brick', seed: 7, ...panel } },
    { label: 'longer bricks, wider joints', props: { kind: 'brick', params: { across: 3, courses: 10, mortar: 0.025 }, ...panel } },
    { label: 'other colours', props: { kind: 'brick', colors: { dark: '#7d745f', brick: '#a39a80', light: '#c2b99c', mortar: '#5a564c' }, ...panel } },
    { label: 'all alike', props: { kind: 'brick', params: { vary: 0 }, colors: { mortar: '#e9e5da' }, ...panel } },
  ], evaluate);
  return { kinds: entries, pictures, changed, clouds, cloudsByDay, waters: water, skies: named, skiesByDay, functions };
}

/** A picture and, under it, what each thing in it is and the settings that make it. */
function shownAs(one: PatternPicture, images: string): string {
  const made = (props: Readonly<Values>): string => Object.entries(props).filter(([name]) => !(name in panel)).map(([name, value]) => `\`set ${name} ${sceneValue(value)}\``).join(', ');
  return `![${one.shown.map(each => each.label).join(', ')}](${images}/${one.name}.jpg)\n\n`
    + `Left to right:\n\n${one.shown.map((each, i) => `${i + 1}. ${each.label === each.props.kind ? `\`${each.label}\`` : `${each.label}: ${made(each.props)}`}`).join('\n')}\n\n`;
}

/** A definition without what the page says of it in words. */
const definitionOf = (kind: CatalogPattern) => Object.fromEntries(Object.entries(kind.definition as PatternDefinition & Values).filter(([key]) => key !== 'about' && key !== 'notes'));

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function patternCatalogMarkdown(catalog: PatternCatalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns'): string {
  let page = `# Patterns: the catalogue

Every texture \`@vim3d/patterns\` knows by name: ${catalog.kinds.length} kinds. Each is a few expressions over a place on a
surface, baked to images, and \`geo:pattern\` puts one on a mesh. A scene can change a kind's numbers and colours,
or write a pattern of its own in the same words.

This page is written by the package from its own data (\`patternsCatalog()\`), so it lists what the code holds:
\`node packages/patterns/scripts/catalog.mjs\` writes it again, and \`--render\` makes the pictures. What a
definition can hold is in the specification under [Patterns](../SPEC.md#patterns).

- [Kinds](#kinds): ${catalog.kinds.map(kind => `[\`${kind.name}\`](#${kind.name})`).join(', ')}
- [Changing a kind](#changing-a-kind)
- [Writing your own](#writing-your-own)
- [Clouds](#clouds): ${catalog.clouds.map(cloud => `[\`${cloud.name}\`](#${cloud.name})`).join(', ')}
- [Water](#water): ${catalog.waters.map(water => `[\`${water.name}\`](#${water.name})`).join(', ')}
- [Skies](#skies): ${catalog.skies.map(sky => `[\`${sky.name}\`](#sky-${sky.name})`).join(', ')}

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
    page += `<details><summary>Its definition</summary>\n\n\`\`\`json\n${JSON.stringify(definitionOf(kind), null, 2)}\n\`\`\`\n\n</details>\n\n`;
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
specification under [Expressions](../SPEC.md#3-expressions).

## Clouds

\`geo:clouds\` is a layer of cloud: a pattern again, whose \`alpha\` is where there is cloud. It is drawn in the sky,
behind everything else, lit by the time of day, and casts no shadow.

    node /geo/sky geo:clouds
    set kind cumulus
    set coverage 0.5
    add geo
    name clouds
    connect /geo/sky/geometry /obj/clouds/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| \`kind\` | \`cumulus\` | ${catalog.clouds.map(cloud => '`' + cloud.name + '`').join(', ')}, or \`definition\` for a pattern of your own with an \`alpha\`. |
| \`coverage\` | the kind's own | How much of the sky it fills, from 0 to 1. |
| \`softness\` | the kind's own | How far its edges fade, from 0 to 1. |
| \`height\` | the kind's own | How high it floats, in scene units. |
| \`scale\` | 1 | Larger makes every cloud larger. |
| \`seed\` | 0 | Another sky of the same kind. |
| \`wind\`, \`speed\` | 270, 0 | Where the wind blows from, as a compass bearing, and how fast, in scene units a second: the layer drifts with the node's \`time\` input. |
| \`opacity\` | 1 | Thinner cloud, from 0 to 1. |
| \`horizon\` | the kind's own | From 0 to 1: how much of the layer holds to the horizon. At 0 it thins to nothing there, as scattered cloud does; at 1 it meets the horizon as one grey, as \`stratus\` and \`overcast\` do. |
| \`reach\` | 14 | How far the layer goes, in heights: at 14 it comes down to 4 degrees above the horizon. |
| \`resolution\` | 256 | The size of its image. |
| \`colors\` | | \`lit\` and \`base\`: the cloud in the light, and under its thick middle. |

`;
  for (const cloud of catalog.clouds) {
    page += `### \`${cloud.name}\`\n\n![${cloud.name}](${images}/${cloud.picture.name}.jpg)\n\n${cloud.about}\n\n`
      + `It floats at ${cloud.height}, covers ${cloud.params.find(param => param.name === 'coverage')?.value} of the sky and a tile of it is ${cloud.size} across. Colours: ${cloud.colors.map(color => `\`${color.name}\` ${color.value}`).join(', ')}.\n\n`
      + `<details><summary>Its definition</summary>\n\n\`\`\`json\n${JSON.stringify(definitionOf(cloud), null, 2)}\n\`\`\`\n\n</details>\n\n`;
  }
  page += `### Through the day

The same clouds at dawn, noon, dusk and night: \`set kind cumulus\`, \`set coverage 0.5\`.

${catalog.cloudsByDay.map(one => `![${one.shown[0].label}](${images}/${one.name}.jpg)\n`).join('\n')}
## Water

\`geo:water\` is a surface of water: a kind's waves move it, and a pattern is its colour and its ripples. It mirrors
the sky as sharply as the kind says.

    node /geo/bay geo:water
    set kind harbour
    set width 200
    set depth 120
    add geo
    name bay
    connect /geo/bay/geometry /obj/bay/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| \`kind\` | \`lake\` | ${catalog.waters.map(water => '`' + water.name + '`').join(', ')}, or \`definition\` for water of your own. |
| \`width\`, \`depth\` | 40, 40 | How much water, about the origin. |
| \`level\` | 0 | How high its surface lies. |
| \`calm\` | 1 | Multiplies the height of every wave: 0 is flat, 2 is rough. |
| \`wind\` | 0 | Turns the waves and the flow by so many degrees. |
| \`cuts\` | 64 | How finely the surface is cut along its longer side, to follow the waves. |
| \`seed\`, \`resolution\`, \`params\`, \`colors\` | | As for a pattern. A kind's colours are \`deep\` and \`shallow\`. |

The waves run with the node's \`time\` input. The edge of the water stays at its level, to meet a bank.

`;
  for (const water of catalog.waters) {
    page += `### \`${water.name}\`\n\n![${water.name}](${images}/${water.picture.name}.jpg)\n\n${water.about}\n\n`
      + (water.waves.length ? '| Wave | Crest to crest | Height | Runs toward |\n| ---: | ---: | ---: | ---: |\n' + water.waves.map((wave, i) => `| ${i + 1} | ${wave.length} | ${wave.height} | ${wave.toward}° |\n`).join('') + '\n' : 'It has no waves.\n\n')
      + `Colours: ${water.surface.colors.map(color => `\`${color.name}\` ${color.value}`).join(', ')}.${water.flow ? ` Its ripples slide toward ${water.flow.toward}° at ${water.flow.speed} a second.` : ''}\n\n`;
  }
  page += `## Skies

A sky by name is the weather in one line: how strong the sun is, how thick the air, and the cloud overhead.

    world origin 37.7749 -122.4194 10
    world datetime 2026-06-18T16:30:00-07:00
    include skies/broken.vim3d

The time of day stays the scene's own, from \`world datetime\`, so every sky has its dawn, noon, dusk and night.

Each sky is a small scene file, listed with it below: \`world\` lines for the sun, the light of the sky and the
haze, then a \`geo:clouds\` node and an object for each layer of cloud. \`vim3d-cli\` and \`vim3d-blender\` know them by
name, so the file need not be there. To change a sky, write \`world\` lines after the include (the last one of a
kind wins), set its clouds (they are \`/geo/sky-NAME\`, or \`/geo/sky-NAME-1\` and \`-2\` where there are two layers),
or copy its file beside your scene as \`skies/NAME.vim3d\` and edit it: a file that is there is used first.

| Sky | Sun | Light of the sky | Haze | Cloud |
| --- | ---: | ---: | --- | --- |
${catalog.skies.map(({ name, sky }) => `| [\`${name}\`](#sky-${name}) | ${sky.sun ?? 1} | ${sky.light ?? 1} | ${sky.haze ? `${sky.haze.density} a unit${sky.haze.height ? `, thinning over ${sky.haze.height}` : ''}` : 'none'} | ${(sky.clouds ?? []).map(layer => `\`${layer.kind}\`${layer.coverage === undefined ? '' : ' ' + layer.coverage}`).join(', ') || 'none'} |\n`).join('')}
Sun and light multiply the scene's own (\`world sun intensity\`, \`world sky intensity\`); the number after a cloud is
its coverage.

`;
  for (const sky of catalog.skies) {
    const lines = sky.text.replace(/^vim3d 2\n/, '').trimEnd().split('\n');
    page += `### Sky: \`${sky.name}\`\n\n![${sky.name}](${images}/${sky.picture.name}.jpg)\n\n${sky.about} [\`${sky.file}\`](${sky.file}):\n\n${lines.map(line => '    ' + line).join('\n')}\n\n`;
  }
  page += `### At other times of day\n\n${catalog.skiesByDay.map(one => `![${one.shown[0].label}](${images}/${one.name}.jpg)\n`).join('\n')}`;
  return page;
}
