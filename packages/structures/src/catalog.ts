import { type CatalogPart, catalogPart, type CatalogPicture, type Part, partMarkdown, sceneHeader } from '@vim3d/kit';

import { structureNotes, structureParts } from './parts.js';

/**
 * The catalogue: every kind of structure the package knows, described as data, each with a scene that shows it.
 * `docs/structures/README.md` is written from this, so a host can list the same things.
 */
export type StructurePicture = CatalogPicture;
export type CatalogStructure = CatalogPart;

/** How each kind is pictured: the camera, and whether it stands over water. */
const views: Readonly<Record<string, { eye: readonly number[]; look: readonly number[]; fovy: number; water: boolean; set?: string }>> = {
  'bridge-suspension': { eye: [-110, 76, 480], look: [0, 50, 0], fovy: 35, water: true },
  'bridge-grand': { eye: [-190, 135, 840], look: [0, 92, 0], fovy: 35, water: true },
  'bridge-footbridge': { eye: [-14, 12, 70], look: [0, 9, 0], fovy: 35, water: true },
  'bridge-deck': { eye: [-150, 52, 58], look: [-205, 36, 0], fovy: 40, water: true, set: 'set deck truss\n' },
  'viaduct-road': { eye: [-22, 18, 88], look: [0, 6.5, 0], fovy: 35, water: false },
  'viaduct-rail': { eye: [-22, 19, 88], look: [0, 7.5, 0], fovy: 35, water: false },
  'viaduct-arches': { eye: [-22, 21, 88], look: [0, 9, 0], fovy: 35, water: false },
  'viaduct-top': { eye: [-30, 14.5, 10], look: [0, 10.6, 0], fovy: 40, water: false, set: 'set kind rail\n' },
};

function picture(name: string, type: string, labels: readonly string[], settings: string, note: string): StructurePicture {
  const view = views[name];
  let scene = sceneHeader('16:10', view.eye, view.look, view.fovy, view.water ? 'sand' : 'grass', note).replace('zfar 4000', 'zfar 20000').replaceAll('600', '6000');
  if (view.water) scene = scene.replace('position 0 -0.03 0', 'position 0 -6 0') + '\nnode /geo/water geo:water\nset kind harbour\nset width 6000\nset depth 6000\nset cuts 160\nadd geo\nname water\nconnect /geo/water/geometry /obj/water/geometry\n';
  const node = name;
  scene += `\nnode /geo/${node} ${type}\n${settings}add geo\nname ${node}\nconnect /geo/${node}/geometry /obj/${node}/geometry\n`;
  return { name, labels, scene, size: [1200, 480] };
}

function pictures(part: Part): StructurePicture[] {
  const name = part.type.slice(4), kinds = Object.keys(part.kinds ?? {});
  const all = kinds.map(kind => picture(`${name}-${kind}`, part.type, [kind], `set kind ${kind}\n`, `${part.type}, the kind ${kind}`));
  if (name === 'bridge') all.push(picture('bridge-deck', part.type, ['a deck of truss, from beside a tower'], views['bridge-deck'].set!, `${part.type} with a deck of truss, near a tower`));
  if (name === 'viaduct') all.push(picture('viaduct-top', part.type, ['the tracks of a rail viaduct'], views['viaduct-top'].set!, `${part.type}, the kind rail, from above its deck`));
  return all;
}

export interface StructuresCatalog { readonly parts: readonly CatalogStructure[] }

export function structureCatalog(parts: readonly Part[] = structureParts): StructuresCatalog {
  return { parts: parts.map(part => catalogPart(part, structureNotes, pictures(part))) };
}

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function structureCatalogMarkdown(catalog: StructuresCatalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures'): string {
  return `# Structures

Everything here is made by \`@vim3d/structures\`: a bridge or a viaduct is one node. Nothing is a stored model: each is
built from a kind and a few numbers when the scene is read, and any number, choice or colour can be set.

This page is written by \`packages/structures/scripts/catalog.mjs\` from the package's own data. Lengths are in scene
units, which are metres. A structure lies along x, centred on the origin, with the water or the ground at y = 0.

- [A bridge in three lines](#a-bridge-in-three-lines)
${catalog.parts.map(part => `- [\`${part.type}\`](#${part.type.replace(':', '')})`).join('\n')}
- [Something on the deck](#something-on-the-deck), [from far off](#from-far-off), [a kind of your own](#a-kind-of-your-own)

## A bridge in three lines

    node /geo/bridge geo:bridge
    set kind suspension
    add geo
    name bridge
    connect /geo/bridge/geometry /obj/bridge/geometry

Change \`set kind\` for another bridge, or set any number below: \`set span 900\` is the same bridge over wider water,
with as many more hangers as it needs.

${catalog.parts.map(part => partMarkdown(part, images).replace(/^### /, '## ')).join('')}## Something on the deck

The top of a deck is at \`height\`, flat from end to end, so anything that stands on the ground stands on a deck when it
is moved up by that much. A car on the \`suspension\` bridge, in its right-hand lane:

    node /geo/car geo:car
    add geo
    name car
    position 40 34 3.6
    connect /geo/car/geometry /obj/car/geometry

With \`lanes 0\` and \`walk 0\` a bridge has a bare deck, to lay a \`geo:road\` of your own on.

## From far off

\`far\` is a distance. From further off than that, what is too fine to see is not drawn: hangers, the posts of
railings, lines on the road, sleepers. A \`grand\` bridge is about 17,000 triangles whole and 2,500 from far off.

    set far 1500

## A kind of your own

A \`definition\` is a kind written in the scene: laid over the kind it is \`from\`, it says only what differs, as \`numbers\`, \`choices\` and \`colors\`. A setting of the node is laid over that in turn.

    node /geo/mine geo:bridge
    set definition {"from": "suspension", "numbers": {"span": 240, "tower": 40, "crossbars": 2}, "choices": {"deck": "truss"}, "colors": {"color": "#2f5d50"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.
`.trimEnd() + '\n';
}
