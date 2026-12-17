import { type CatalogPart, catalogPart, type CatalogPicture, type Part, partMarkdown, pictureRow, type View } from '@vim3d/kit';

import { parkNotes, parkParts } from './parts.js';

/**
 * The catalogue: every part of a park the package knows, described as data, each with scenes that show it.
 * `docs/parks/README.md` is written from this, so a host can list the same things.
 */
export type ParkPicture = CatalogPicture;
export type CatalogPark = CatalogPart;

const size: [number, number] = [1200, 440];
/** How each part is pictured: its kinds in a row, or (`each`) one kind to a picture. */
const views: Readonly<Record<string, View & { each?: Readonly<Record<string, Partial<View>>> }>> = {
  'geo:playground': { gap: 0, eye: [-9, 12, 27], look: [0, 0.4, 0], fovy: 34, ground: 'grass', size, each: { pocket: { eye: [-5, 7, 15] }, adventure: { eye: [-14, 18, 40] } } },
  'geo:swings': { gap: 7.5, eye: [0, 3.2, 17], look: [0, 1.2, 0], fovy: 30, turn: 24, ground: 'grass', size },
  'geo:slide': { gap: 7.5, eye: [0, 3.4, 18], look: [1.2, 1, 0], fovy: 30, turn: -24, ground: 'grass', size },
  'geo:climber': { gap: 7.5, eye: [0, 4, 19], look: [0, 1.6, 0], fovy: 30, turn: 12, ground: 'grass', size },
  'geo:fountain': { gap: 10, eye: [0, 5.5, 22], look: [0, 1.2, 0], fovy: 30, ground: 'stone', size },
  'geo:monument': { gap: 11, eye: [0, 8, 56], look: [0, 12, 0], fovy: 30, turn: 20, ground: 'stone', size },
  'geo:steps': { gap: 12, eye: [0, 4.5, 24], look: [0, 0.6, -1], fovy: 32, turn: 20, ground: 'stone', size },
  'geo:plaza': { gap: 0, eye: [-10, 15, 40], look: [0, 0, 0], fovy: 34, ground: 'grass', size, each: { court: { eye: [-7, 11, 28] } } },
};

function pictures(part: Part): ParkPicture[] {
  const name = part.type.slice(4), kinds = Object.keys(part.kinds ?? {}), view = views[part.type];
  if (view.each) return kinds.map(kind => pictureRow(`${name}-${kind}`, part.type, { ...view, ...view.each![kind] }, [kind], one => `set kind ${one}\n`, `${part.type}, the kind ${kind}`));
  return [pictureRow(name, part.type, view, kinds, kind => `set kind ${kind}\n`, part.type)];
}

export interface ParksCatalog { readonly parts: readonly CatalogPark[] }

export function parkCatalog(parts: readonly Part[] = parkParts): ParksCatalog {
  return { parts: parts.map(part => catalogPart(part, parkNotes, pictures(part))) };
}

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function parkCatalogMarkdown(catalog: ParksCatalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks'): string {
  const group = (which: string): string => catalog.parts.filter(part => part.group === which).map(part => partMarkdown(part, images)).join('');
  return `# Parks

Everything here is made by \`@vim3d/parks\`: a playground and each thing in it, a fountain, a monument, steps and a paved
square, each one node. Nothing is a stored model: each is built from a kind and a few numbers when the scene is read, and
any number, choice or colour can be set.

This page is written by \`packages/parks/scripts/catalog.mjs\` from the package's own data. Lengths are in scene units,
which are metres. Everything stands on the ground, at y = 0.

- [A playground in three lines](#a-playground-in-three-lines)
- [Play](#play): ${catalog.parts.filter(part => part.group === 'play').map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [Squares](#squares): ${catalog.parts.filter(part => part.group === 'squares').map(part => `[\`${part.type}\`](#${part.type.replace(':', '')})`).join(', ')}
- [Swinging](#swinging), [water with a look of its own](#water-with-a-look-of-its-own), [a kind of your own](#a-kind-of-your-own)

## A playground in three lines

    node /geo/play geo:playground
    set kind neighbourhood
    add geo
    name play
    connect /geo/play/geometry /obj/play/geometry

\`set seed 3\` sets the same things out another way; \`set climbers 2\` adds another thing to climb. Everything a
playground stands in itself is a node of its own below, to put where you want it.

## Play

${group('play')}## Squares

${group('squares')}## Swinging

\`swing\` is how far the seats of a \`geo:swings\` have swung, in degrees. It is an input as well as a setting, so an
expression drives it through time:

    node /geo/swings geo:swings
    expr /geo/swings/swing "sin($T * 2.4) * 30"
    add geo
    name swings
    connect /geo/swings/geometry /obj/swings/geometry

## Water with a look of its own

A fountain gives its \`stone\` and its \`water\` apart as well as together, so a scene can draw them as two objects
and make the water shine:

    node /geo/fountain geo:fountain
    add geo
    name stone
    connect /geo/fountain/stone /obj/stone/geometry
    add geo
    name water
    roughness 0.08
    connect /geo/fountain/water /obj/water/geometry

## A kind of your own

A \`definition\` is a kind written in the scene: laid over the kind it is \`from\`, it says only what differs, as \`numbers\`, \`choices\` and \`colors\`. A setting of the node is laid over that in turn.

    node /geo/mine geo:monument
    set definition {"from": "column", "numbers": {"height": 40, "figure": 5}, "choices": {"pose": "wave"}, "colors": {"bronze": "#6b5a2e"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.
`.trimEnd() + '\n';
}
