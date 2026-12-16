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
  readonly kinds: readonly { readonly name: string; readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors: Readonly<Record<string, string>> }[];
  /** Its numbers: what each means, and what it is as it comes where the part has no kinds. */
  readonly numbers: readonly { readonly name: string; readonly value?: number; readonly note: string }[];
  readonly choices: readonly { readonly name: string; readonly from: readonly string[] }[];
  readonly colors: readonly { readonly name: string; readonly value: string }[];
  readonly lists: readonly { readonly name: string; readonly note: string }[];
  /** What it gives besides `geometry`. */
  readonly gives: readonly { readonly name: string; readonly note: string }[];
  readonly picture: StreetPicture;
}

/** How much there is of a street: what is made, and what that comes to when every part is drawn at every place. */
export interface StreetWeight { readonly things: number; readonly made: number; readonly drawn: number }

export interface StreetCatalog {
  readonly parts: readonly CatalogPart[];
  readonly streets: readonly { readonly name: string; readonly about: string; readonly definition: StreetDefinition; readonly weight: StreetWeight; readonly picture: StreetPicture }[];
  /** One street after dark, with its lanterns made to glow. */
  readonly night: StreetPicture;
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

/** How each part is pictured: how far apart its kinds stand, where the camera is and what it looks at, and how each is turned. */
const views: Readonly<Record<string, { gap: number; eye: readonly number[]; look: readonly number[]; fovy: number; turn?: number }>> = {
  'geo:bench': { gap: 2.9, eye: [0.9, 2.4, 8], look: [0, 0.3, 0], fovy: 30, turn: -18 },
  'geo:lamp': { gap: 3, eye: [0, 5, 20.5], look: [0, 4.9, 0], fovy: 30, turn: 90 },
  'geo:signal': { gap: 5, eye: [-1.5, 3.6, 13.5], look: [-1.5, 3.3, 0], fovy: 30, turn: -90 },
  'geo:bollard': { gap: 1.3, eye: [0.6, 1.2, 4.6], look: [0, 0.4, 0], fovy: 26 },
  'geo:bin': { gap: 1.5, eye: [0.6, 1.5, 4.6], look: [0, 0.5, 0], fovy: 26, turn: -15 },
  'geo:hydrant': { gap: 1.2, eye: [0.5, 0.9, 2.6], look: [0, 0.36, 0], fovy: 30, turn: 25 },
  'geo:bike-rack': { gap: 2.6, eye: [1, 1.7, 6.2], look: [0, 0.4, 0], fovy: 26, turn: -25 },
  'geo:planter': { gap: 2.8, eye: [0.8, 2.6, 8.6], look: [0, 0.2, 0], fovy: 28, turn: -15 },
  'geo:meter': { gap: 1.2, eye: [0.4, 1.3, 3.8], look: [0, 0.72, 0], fovy: 28, turn: 15 },
  'geo:sign': { gap: 2.2, eye: [0.5, 1.8, 9], look: [0, 1.7, 0], fovy: 26, turn: 12 },
  'geo:mailbox': { gap: 1.5, eye: [1.2, 1.4, 3.6], look: [0, 0.62, 0], fovy: 30, turn: 20 },
  'geo:tree-grate': { gap: 2, eye: [0.8, 1.6, 2.6], look: [0, 0, 0], fovy: 34 },
};

function partPicture(part: StreetPart): StreetPicture {
  const name = part.type.slice(4), lit = part.gives && 'lantern' in part.gives;
  if (!part.kinds) {
    // The ground parts: a short length of each, seen from the road side.
    const more = part.type === 'geo:road' ? 'set crosswalks end\nset length 40\n' : part.type === 'geo:sidewalk' ? 'set length 24\nset pits 8\nset drives [-7]\n' : 'set length 24\n';
    const eye = part.type === 'geo:road' ? [-17, 5.5, 13] : [-14, 2.6, -4], look = part.type === 'geo:road' ? [4, 0, -1] : [0, 0, 1.6];
    return {
      name, labels: [name], size: [1200, 420],
      scene: `${header('15:30', eye, look, 40, 'asphalt', `${part.type}.`)}\nnode /geo/part ${part.type}\n${more}add geo\nname part\nconnect /geo/part/geometry /obj/part/geometry\n`,
    };
  }
  const kinds = Object.keys(part.kinds), view = views[part.type] ?? { gap: 2, eye: [0, 1.5, 6], look: [0, 0.5, 0], fovy: 30 };
  const span = (kinds.length - 1) * view.gap, eye = view.eye, turned = view.turn ? `rotate ${view.turn} 0 1 0\n` : '';
  let scene = header('15:30', eye, view.look, view.fovy, 'concrete', `${part.type}: ${kinds.join(', ')}, from left to right.`);
  kinds.forEach((kind, i) => {
    const at = `position ${+(i * view.gap - span / 2).toFixed(3)} 0 0\n${turned}`;
    scene += `\nnode /geo/${name}-${kind} ${part.type}\nset kind ${kind}\nadd geo\nname ${name}-${kind}\n${at}connect /geo/${name}-${kind}/geometry /obj/${name}-${kind}/geometry\n`;
    if (lit) scene += `add geo\nname ${name}-${kind}-light\n${at}emission 2.4 2.1 1.4 1\nconnect /geo/${name}-${kind}/lantern /obj/${name}-${kind}-light/geometry\n`;
  });
  return { name, labels: kinds, scene, size: [1200, 420] };
}

/** How a street is pictured: from where, and with which tree in its pits. */
const streetViews: Readonly<Record<string, { eye: readonly number[]; look: readonly number[]; ground: string; tree?: string }>> = {
  residential: { eye: [-41, 2.4, 1.8], look: [10, 2.6, 5], ground: 'concrete', tree: 'set kind tree\nset height 7\nset spread 5\n' },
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

/** Everything the package makes, described. */
export function streetCatalog(kinds: StreetKinds = streetKinds, parts: readonly StreetPart[] = streetParts): StreetCatalog {
  return {
    parts: parts.map((part): CatalogPart => ({
      type: part.type, about: part.about,
      kinds: Object.entries(part.kinds ?? {}).map(([name, kind]) => ({ name, about: kind.about, numbers: kind.numbers, colors: kind.colors ?? {} })),
      numbers: partNumbers(part).map(name => ({ name, ...(part.numbers && { value: part.numbers[name] }), note: partNotes[part.type]?.[name] ?? '' })),
      choices: Object.entries(part.choices ?? {}).map(([name, from]) => ({ name, from })),
      colors: partColors(part).map(name => ({ name, value: part.colors[name] ?? '' })),
      lists: Object.entries(part.lists ?? {}).map(([name, note]) => ({ name, note })),
      gives: Object.entries(part.gives ?? {}).map(([name, note]) => ({ name, note })),
      picture: partPicture(part),
    })),
    streets: Object.entries(kinds).map(([name, definition]) => {
      const built = streetOf({ kind: name, length: 90 }, 'catalog', kinds, parts), all = triangles(built.geometry), lit = triangles(built.lanterns);
      return {
        name, about: definition.about ?? '', definition, picture: streetPicture('street-' + name, name),
        weight: { things: all.things, made: all.made + lit.made, drawn: all.drawn + lit.drawn },
      };
    }),
    night: streetPicture('street-main-at-night', 'main, after dark', '21:40'),
  };
}

const list = (names: readonly string[]): string => names.map(name => '`' + name + '`').join(', ');

/** The catalogue as a page of Markdown, with pictures from `images/`. */
export function streetCatalogMarkdown(catalog: StreetCatalog, images = 'images'): string {
  const ground = catalog.parts.filter(part => !part.kinds.length), furniture = catalog.parts.filter(part => part.kinds.length);
  let page = `# Streets

Everything here is made by \`@vim3d/streets\`: the ground between buildings. A whole street is one node; so is each
thing that stands in it. Nothing is a stored model: each is built from a few numbers when the scene is read, and a
street makes each of its parts once and draws it at every place it stands.

This page is written by \`js/packages/streets/scripts/catalog.mjs\` from the package's own data. Lengths are in
scene units, which are metres.

- [A street in three lines](#a-street-in-three-lines): ${catalog.streets.map(street => `[\`${street.name}\`](#${street.name})`).join(', ')}
- [Changing a street](#changing-a-street), [lit lanterns](#lit-lanterns), [trees](#trees)
- [The ground](#the-ground): ${ground.map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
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
how far \`back\` from the face of the curb, and which way it faces (\`road\`, \`walk\`, \`along\`).

    node /geo/street geo:street
    set length 40
    set definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}, {"type": "geo:bollard", "every": 2, "back": 0.3}]}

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

\`lamps\` are the places of the lights themselves, for a scene that wants a light at each.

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
  const described = (part: CatalogPart): string => {
    let text = `### \`${part.type}\`\n\n![${part.type}](${images}/${part.picture.name}.jpg)\n\n${part.about}\n\n`;
    if (part.kinds.length) {
      const names = part.numbers.map(number => number.name);
      text += `| Kind | What it is | ${names.map(name => '`' + name + '`').join(' | ')} |\n| --- | --- | ${names.map(() => '---:').join(' | ')} |\n`
        + part.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${names.map(name => kind.numbers[name] ?? '').join(' | ')} |\n`).join('')
        + `\n${part.numbers.map(number => `\`${number.name}\`: ${number.note}`).join(' ')}\n\n`;
    } else {
      text += '| Setting | As it comes | Meaning |\n| --- | ---: | --- |\n' + part.numbers.map(number => `| \`${number.name}\` | ${number.value} | ${number.note} |\n`).join('')
        + part.choices.map(choice => `| \`${choice.name}\` | \`${choice.from[0]}\` | One of ${list(choice.from)}. |\n`).join('')
        + part.lists.map(one => `| \`${one.name}\` | | ${one.note} |\n`).join('') + '\n';
    }
    if (part.kinds.length && part.choices.length) text += part.choices.map(choice => `\`${choice.name}\` is one of ${list(choice.from)}.`).join(' ') + '\n\n';
    text += `Colours: ${part.colors.map(color => `\`${color.name}\`${color.value ? ' ' + color.value : ''}`).join(', ')}.`
      + (part.kinds.some(kind => Object.keys(kind.colors).length) ? ' ' + part.kinds.filter(kind => Object.keys(kind.colors).length)
        .map(kind => `\`${kind.name}\` comes with ${Object.entries(kind.colors).map(([name, value]) => `\`${name}\` ${value}`).join(' and ')}.`).join(' ') : '') + '\n\n';
    if (part.gives.length) text += `Besides \`geometry\` it gives ${part.gives.map(give => `\`${give.name}\`: ${give.note}`).join(' ')}\n\n`;
    return text;
  };
  page += `## The ground\n\n${ground.map(described).join('')}## What stands in a street\n\nEach stands at the origin on the ground at y = 0. A kind is the numbers it comes with; set any of them and yours is used.\n\n    node /geo/seat geo:bench\n    set kind park\n    set length 2.4\n    add geo\n    name seat\n    connect /geo/seat/geometry /obj/seat/geometry\n\n${furniture.map(described).join('')}`;
  return page.trimEnd() + '\n';
}
