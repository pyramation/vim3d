import { type ContextValue, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, freeze } from '@vim3d/core';

import { evaluateBuilding, evaluateGrammar } from './grammar.js';
import { type BuildingKind, buildingKinds } from './kinds.js';
import {
  chimneyDefaults, chimneyMesh, corniceDefaults, corniceMesh, doorDefaults, doorMesh, glassOf, panelDefaults, panelMesh, type PartMesh, porticoDefaults, porticoMesh,
  roofDefaults, roofMesh, sidingDefaults, sidingMesh, stairsDefaults, stairsMesh, windowDefaults, windowMesh,
} from './parts.js';

export const name = '@vim3d/buildings';
export { derive, type GrammarOptions, type Piece, type Scope } from './grammar.js';
export { type BuildingKind, buildingKinds } from './kinds.js';
export { doorMesh, type PartMesh, roofKinds, roofMesh, sidingMesh, windowMesh } from './parts.js';

const numeric = (defaults: Record<string, number>): ExtensionPropDefinition[] => Object.entries(defaults)
  .map(([name, value]) => ({ name, type: 'number', default: value }));
const strings = (...names: string[]): ExtensionPropDefinition[] => names.map(name => ({ name, type: 'string' }));
const geometry = [{ name: 'geometry', type: 'object' as const }];
/** A part as outputs: everything but its glass, and its glass. */
const split = ({ glass, ...mesh }: PartMesh) => ({
  geometry: freeze({ ...mesh }) as unknown as ContextValue,
  glass: freeze({ ...glassOf({ ...mesh, glass }) }) as unknown as ContextValue,
});

/** The building nodes: `geo:building`, `geo:grammar`, and the parts `geo:window`, `geo:door` and `geo:roof`. */
export function buildingNodeTypes(kinds: Readonly<Record<string, BuildingKind>> = buildingKinds): ExtensionNodeType[] {
  return [
    {
      type: 'geo:building', inputs: [], outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }, { name: 'points', type: 'object' }],
      props: [
        { name: 'kind', type: 'string' }, { name: 'definition', type: 'object' }, { name: 'floors', type: 'number' },
        { name: 'width', type: 'number' }, { name: 'depth', type: 'number' }, { name: 'params', type: 'object' },
        { name: 'colors', type: 'object' }, { name: 'seed', type: 'number', default: 1 },
        { name: 'detail', type: 'string', default: 'full' }, { name: 'distance', type: 'number' },
        { name: 'near', type: 'number' }, { name: 'far', type: 'number' },
      ],
      evaluate: context => evaluateBuilding(context, kinds),
    },
    {
      type: 'geo:grammar', inputs: [], outputs: [{ name: 'geometry', type: 'object' }, { name: 'glass', type: 'object' }, { name: 'points', type: 'object' }],
      props: [
        { name: 'rules', type: 'object', required: true }, { name: 'start', type: 'string' },
        { name: 'width', type: 'number', default: 10 }, { name: 'height', type: 'number', default: 0 },
        { name: 'depth', type: 'number', default: 10 }, { name: 'params', type: 'object' }, { name: 'colors', type: 'object' },
        { name: 'parts', type: 'object' }, { name: 'detail', type: 'string', default: 'full' }, { name: 'distance', type: 'number' },
        { name: 'near', type: 'number' }, { name: 'far', type: 'number' }, { name: 'glass', type: 'object' },
        { name: 'seed', type: 'number', default: 1 },
      ],
      evaluate: evaluateGrammar,
    },
    {
      type: 'geo:window', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(windowDefaults), ...strings('frameColor', 'glassColor', 'trimColor', 'sillColor', 'wallColor')],
      evaluate: ({ path, props }) => split(windowMesh(props, path)),
    },
    {
      type: 'geo:door', inputs: [], outputs: [...geometry, { name: 'glass', type: 'object' as const }],
      props: [...numeric(doorDefaults), ...strings('color', 'frameColor', 'glassColor', 'trimColor', 'wallColor')],
      evaluate: ({ path, props }) => split(doorMesh(props, path)),
    },
    ...([
      ['geo:cornice', corniceDefaults, corniceMesh, ['color', 'accentColor']],
      ['geo:panel', panelDefaults, panelMesh, ['color', 'frameColor']],
      ['geo:stairs', stairsDefaults, stairsMesh, ['color', 'wallColor', 'trimColor']],
      ['geo:portico', porticoDefaults, porticoMesh, ['color']],
      ['geo:chimney', chimneyDefaults, chimneyMesh, ['color', 'potColor']],
    ] as const).map(([type, defaults, make, colours]): ExtensionNodeType => ({
      type, inputs: [], outputs: geometry, props: [...numeric(defaults), ...strings(...colours)],
      evaluate: ({ path, props }) => ({ geometry: split(make(props, path)).geometry }),
    })),
    {
      type: 'geo:siding', inputs: [], outputs: geometry,
      props: [...numeric(sidingDefaults), ...strings('color', 'lineColor')],
      evaluate: ({ path, props }) => ({ geometry: split(sidingMesh(props, path)).geometry }),
    },
    {
      type: 'geo:roof', inputs: [], outputs: geometry,
      props: [...numeric(roofDefaults), { name: 'kind', type: 'string', default: 'hip' }, ...strings('ridge', 'color', 'wallColor', 'gableColor', 'trimColor')],
      evaluate: ({ path, props }) => ({ geometry: split(roofMesh(props, path)).geometry }),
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
