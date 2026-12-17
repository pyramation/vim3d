import { type ContextValue, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, freeze } from '@vim3d/core';

import { blockChoices, blockDefaults, evaluateBlocks } from './blocks.js';
import { gableDefaults, gableMesh, turretDefaults, turretMesh } from './crown.js';
import { evaluateBuilding, evaluateGrammar } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import { litColors, litDefaults, litGlass } from './lit.js';
import { glassOf, type PartMesh } from './mesh.js';
import {
  balustradeDefaults, balustradeMesh, bracketDefaults, bracketMesh, columnDefaults, columnMesh, corniceDefaults, corniceMesh, fenceDefaults, fenceMesh, friezeDefaults, friezeMesh,
  shinglesDefaults, shinglesMesh,
} from './ornament.js';
import {
  chimneyDefaults, chimneyMesh, deckDefaults, deckMesh, doorDefaults, doorMesh, panelDefaults, panelMesh, porticoDefaults, porticoMesh,
  roofDefaults, roofMesh, sidingDefaults, sidingMesh, stairsDefaults, stairsMesh, storefrontDefaults, storefrontMesh, windowDefaults, windowMesh,
} from './parts.js';
import { evaluateRow, rowChoices, rowDefaults } from './row.js';

export const name = '@vim3d/buildings';
export { blockChoices, blockDefaults, blockHouses, blockKinds, blockMost, blockNotes, blockTowers, evaluateBlocks } from './blocks.js';
export { buildingCatalog, type Catalog, type CatalogKind, catalogMarkdown, type CatalogPaints, type CatalogPart, type Picture, type Shown, type Weight } from './catalog.js';
export { gableFields, gableMesh, turretMesh } from './crown.js';
export { derive, type GrammarOptions, type Piece, type Scope } from './grammar.js';
export { type BuildingKind, buildingKinds } from './kinds.js';
export { litColors, litDefaults, litGlass, litNotes } from './lit.js';
export { partMakers } from './makers.js';
// The kit every part is built with, for other packages that make parts.
export { colorOf, type Invalid, isOn, Mesh, oneOf, type PartMesh, type Props, reader, type Rgb, shade, type Vec3 } from './mesh.js';
export { balusterKinds, capitals, corniceMesh, fenceKinds, fenceMesh, friezeMotifs, shinglePatterns } from './ornament.js';
export { deckMesh, deckStairs, doorMesh, panelMotifs, roofKinds, roofMesh, sidingMesh, storefrontMesh, windowMesh } from './parts.js';
export { evaluateRow, rowChoices, rowDefaults, rowKinds, rowMost, rowNotes } from './row.js';
export { type RoofFace, type Skeleton, skeleton, type SkeletonOptions, tidy, triangulate } from './skeleton.js';

const numeric = (defaults: Record<string, number>): ExtensionPropDefinition[] => Object.entries(defaults)
  .map(([name, value]) => ({ name, type: 'number', default: value }));
const strings = (...names: string[]): ExtensionPropDefinition[] => names.map(name => ({ name, type: 'string' }));
const geometry = [{ name: 'geometry', type: 'object' as const }];
/** A part as outputs: everything but its glass, and its glass. */
const split = ({ glass, ...mesh }: PartMesh) => ({
  geometry: freeze({ ...mesh }) as unknown as ContextValue,
  glass: freeze({ ...glassOf({ ...mesh, glass }) }) as unknown as ContextValue,
});

/** A footprint can be written on the node or wired in from another node's output, such as `geo:footprint`'s. */
const wired = [{ name: 'footprint', type: 'object' as const }];
const withFootprint = (props: Record<string, ContextValue>, inputs: Record<string, ContextValue>): Record<string, ContextValue> => (inputs.footprint === undefined ? props : { ...props, footprint: inputs.footprint });

/** The building nodes: `geo:building`, `geo:grammar`, and the parts `geo:window`, `geo:door` and `geo:roof`. */
export function buildingNodeTypes(kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): ExtensionNodeType[] {
  return [
    {
      type: 'geo:building', inputs: wired, outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }, { name: 'points', type: 'object' }],
      props: [
        { name: 'kind', type: 'string' }, { name: 'definition', type: 'object' }, { name: 'floors', type: 'number' },
        { name: 'width', type: 'number' }, { name: 'depth', type: 'number' }, { name: 'params', type: 'object' },
        { name: 'colors', type: 'object' }, { name: 'paint', type: 'string' }, { name: 'parts', type: 'object' }, { name: 'seed', type: 'number', default: 1 },
        { name: 'detail', type: 'string', default: 'full' }, { name: 'distance', type: 'number' },
        { name: 'near', type: 'number' }, { name: 'far', type: 'number' }, { name: 'surfaces', type: 'string', default: 'mesh' }, { name: 'instances', type: 'string', default: 'off' },
        { name: 'footprint', type: 'object' }, { name: 'fronts', type: 'string', default: 'facing' },
      ],
      evaluate: ({ path, props, inputs }) => evaluateBuilding({ path, props: withFootprint(props, inputs) }, kinds),
    },
    {
      // A building on every outline: see `evaluateBlocks`.
      type: 'geo:blocks', inputs: [{ name: 'lots', type: 'object' as const }, { name: 'eye', type: 'object' as const }], outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }],
      props: [
        { name: 'lots', type: 'object' }, { name: 'eye', type: 'object' }, { name: 'kinds', type: 'object' }, { name: 'towers', type: 'object' }, { name: 'houses', type: 'object' }, ...numeric(blockDefaults),
        ...Object.entries(blockChoices).map(([name, [first]]) => ({ name, type: 'string' as const, default: first })),
        { name: 'params', type: 'object' }, { name: 'parts', type: 'object' }, { name: 'colors', type: 'object' }, { name: 'paint', type: 'string' },
      ],
      evaluate: ({ path, props, inputs }) => evaluateBlocks({ path, props, inputs }, kinds),
    },
    {
      // Glass as lit windows and dark ones: see `litGlass`.
      type: 'geo:lit', inputs: [{ name: 'glass', type: 'object' as const }], outputs: [{ name: 'lit', type: 'object' }, { name: 'warm', type: 'object' }, { name: 'cool', type: 'object' }, { name: 'dark', type: 'object' }],
      props: [...numeric(litDefaults), ...strings(...Object.keys(litColors))],
      evaluate: ({ path, props, inputs }) => freeze(litGlass(props, path, inputs.glass)) as unknown as Record<string, ContextValue>,
    },
    {
      type: 'geo:row', inputs: [{ name: 'points', type: 'object' as const }], outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }],
      props: [
        { name: 'points', type: 'object' }, { name: 'kinds', type: 'object' }, ...numeric(rowDefaults),
        ...Object.entries(rowChoices).map(([name, [first]]) => ({ name, type: 'string' as const, default: first })),
        { name: 'params', type: 'object' }, { name: 'parts', type: 'object' }, { name: 'colors', type: 'object' }, { name: 'paint', type: 'string' }, { name: 'floors', type: 'number' },
      ],
      evaluate: ({ path, props, inputs }) => evaluateRow({ path, props, inputs }, kinds),
    },
    {
      type: 'geo:grammar', inputs: wired, outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }, { name: 'points', type: 'object' }],
      props: [
        { name: 'rules', type: 'object', required: true }, { name: 'start', type: 'string' },
        { name: 'width', type: 'number', default: 10 }, { name: 'height', type: 'number', default: 0 },
        { name: 'depth', type: 'number', default: 10 }, { name: 'params', type: 'object' }, { name: 'colors', type: 'object' },
        { name: 'parts', type: 'object' }, { name: 'detail', type: 'string', default: 'full' }, { name: 'distance', type: 'number' },
        { name: 'near', type: 'number' }, { name: 'far', type: 'number' }, { name: 'glass', type: 'object' }, { name: 'surfaces', type: 'string', default: 'mesh' }, { name: 'instances', type: 'string', default: 'off' },
        { name: 'footprint', type: 'object' }, { name: 'fronts', type: 'string', default: 'facing' },
        { name: 'seed', type: 'number', default: 1 },
      ],
      evaluate: ({ path, props, inputs }) => evaluateGrammar({ path, props: withFootprint(props, inputs) }),
    },
    {
      type: 'geo:window', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(windowDefaults), ...strings('frameColor', 'glassColor', 'trimColor', 'sillColor', 'wallColor', 'sashColor', 'keyColor', 'capitalColor')],
      evaluate: ({ path, props }) => split(windowMesh(props, path)),
    },
    {
      type: 'geo:door', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(doorDefaults), ...strings('color', 'frameColor', 'glassColor', 'trimColor', 'wallColor')],
      evaluate: ({ path, props }) => split(doorMesh(props, path)),
    },
    ...([
      ['geo:cornice', corniceDefaults, corniceMesh, ['frieze', 'color', 'accentColor', 'bracketColor', 'dentilColor', 'friezeColor', 'crownColor']],
      ['geo:panel', panelDefaults, panelMesh, ['motif', 'color', 'frameColor', 'motifColor']],
      ['geo:stairs', stairsDefaults, stairsMesh, ['kind', 'color', 'wallColor', 'trimColor', 'balusterColor', 'postColor', 'accentColor']],
      ['geo:deck', deckDefaults, deckMesh, ['kind', 'stairs', 'color', 'frameColor', 'postColor', 'railColor', 'balusterColor', 'skirtColor']],
      ['geo:fence', fenceDefaults, fenceMesh, ['kind', 'color', 'postColor', 'gateColor']],
      ['geo:portico', porticoDefaults, porticoMesh, ['capital', 'color', 'accentColor', 'capitalColor', 'balusterColor']],
      ['geo:chimney', chimneyDefaults, chimneyMesh, ['color', 'potColor']],
      ['geo:bracket', bracketDefaults, bracketMesh, ['color']],
      ['geo:frieze', friezeDefaults, friezeMesh, ['motif', 'color', 'motifColor', 'mouldColor']],
      ['geo:balustrade', balustradeDefaults, balustradeMesh, ['kind', 'color', 'railColor', 'postColor', 'accentColor']],
      ['geo:shingles', shinglesDefaults, shinglesMesh, ['pattern', 'color', 'altColor', 'lineColor']],
    ] as const).map(([type, defaults, make, colours]): ExtensionNodeType => ({
      type, inputs: [], outputs: geometry, props: [...numeric(defaults), ...strings(...colours)],
      evaluate: ({ path, props }) => ({ geometry: split(make(props, path)).geometry }),
    })),
    {
      type: 'geo:column', inputs: [], outputs: geometry,
      props: [...numeric(columnDefaults), { name: 'out', type: 'number' }, ...strings('capital', 'color', 'capitalColor')],
      evaluate: ({ path, props }) => ({ geometry: split(columnMesh(props, path)).geometry }),
    },
    {
      type: 'geo:pediment', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(gableDefaults), ...strings('field', 'pattern', 'color', 'altColor', 'lineColor', 'trimColor', 'bargeColor', 'sunColor', 'sunAltColor', 'finialColor', 'glassColor', 'sashColor')],
      evaluate: ({ path, props }) => split(gableMesh(props, path)),
    },
    {
      type: 'geo:turret', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(turretDefaults), { name: 'out', type: 'number' }, ...strings('color', 'bandColor', 'roofColor', 'trimColor', 'glassColor', 'finialColor')],
      evaluate: ({ path, props }) => split(turretMesh(props, path)),
    },
    {
      type: 'geo:siding', inputs: [], outputs: geometry,
      props: [...numeric(sidingDefaults), ...strings('color', 'lineColor', 'surface')],
      evaluate: ({ path, props }) => ({ geometry: split(sidingMesh(props, path)).geometry }),
    },
    {
      type: 'geo:roof', inputs: wired, outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(roofDefaults), { name: 'kind', type: 'string', default: 'hip' }, { name: 'footprint', type: 'object' }, ...strings('ridge', 'color', 'wallColor', 'gableColor', 'trimColor', 'glassColor')],
      evaluate: ({ path, props, inputs }) => split(roofMesh(withFootprint(props, inputs), path)),
    },
    {
      type: 'geo:storefront', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(storefrontDefaults), ...strings('color', 'bulkheadColor', 'fasciaColor', 'glassColor', 'wallColor', 'doorColor', 'awningColor', 'awningAltColor')],
      evaluate: ({ path, props }) => split(storefrontMesh(props, path)),
    },
  ];
}

/**
 * Installs the building nodes: returns `base` (a host's other extension contexts) with the building nodes added to
 * its geometry context. Pass the result as `contexts` when compiling a scene.
 *
 *     compileScene(source, { contexts: buildings() })
 */
export function buildings(
  base: readonly ExtensionContextDefinition[] = [], options: { kinds?: Readonly<Record<string, BuildingKind>> } = {},
): readonly ExtensionContextDefinition[] {
  const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
  const nodes = buildingNodeTypes(options.kinds);
  const taken = geo?.nodeTypes.find(node => nodes.some(own => own.type === node.type));
  if (taken) throw new Error('Duplicate node type: ' + taken.type);
  const extended: ExtensionContextDefinition = geo
    ? { ...geo, nodeTypes: [...geo.nodeTypes, ...nodes] }
    : { name: 'geo', stage: 'geo', nodeTypes: nodes };
  return geo ? base.map(context => (context === geo ? extended : context)) : [...base, extended];
}
