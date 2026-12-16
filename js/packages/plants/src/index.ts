import {
  BUILTIN_CONTEXTS, type ExtensionContextDefinition, type ExtensionNodeEvalContext, type ExtensionNodeType, type ExtensionPropDefinition, freeze,
} from '@vim3d/core';

import { type BarkPattern } from './bark-image.js';
import { type PlantCatalog, plantCatalog } from './catalog.js';
import {
  bedColors, bedDefaults, type BedKind, bedKinds, bedOf, hedgeColors, hedgeDefaults, type HedgeKind, hedgeKinds, hedgeOf, lawnColors, lawnDefaults,
  type LawnKind, lawnKinds, lawnOf,
} from './grounds.js';
import {
  evaluatePlant, evaluateStamp, flowerDefaults, flowerMesh, fruitDefaults, fruitMesh, leafDefaults, leafMesh, type PlantKinds,
  tubeColors, tubeMesh,
} from './plant.js';
import { plantKinds } from './plant-kinds.js';

export const name = '@vim3d/plants';
export { barkImage, type BarkLook, type BarkPattern, barkPatterns } from './bark-image.js';
export { type CatalogPlant, type CatalogPlanting, type CatalogPlantPart, type PlantCatalog, plantCatalogMarkdown, type PlantPicture, type PlantShown } from './catalog.js';
export { type CrownOptions, type CrownShape, crownShapes, growCrown } from './crown.js';
export {
  bedColors, bedDefaults, type BedKind, bedKinds, bedMost, type BedPlant, type GroundMesh, hedgeColors, hedgeDefaults, type HedgeKind, hedgeKinds,
  lawnColors, lawnDefaults, type LawnKind, lawnKinds, lawnMost,
} from './grounds.js';
export { type LeafImage, leafImage, type LeafLook, type Venation, venations } from './leaf-image.js';
export { flowerMesh, fruitMesh, leafMesh, leafShapes, type PlantKinds, type PlantMesh, tubeMesh,type TubeOptions } from './plant.js';
export { plantKinds } from './plant-kinds.js';

const ports = <T extends 'number' | 'object' | 'string'>(type: T, ...names: string[]) => names.map(name => ({ name, type }));
const numeric = (defaults: Record<string, number>): ExtensionPropDefinition[] => Object.entries(defaults)
  .map(([name, value]) => ({ name, type: 'number', default: value }));

export interface PlantsOptions {
  /** Plant definitions to add to the built-in kinds, by name. One with a built-in's name takes its place. */
  readonly kinds?: PlantKinds;
  /** Kinds of lawn, hedge and bed to add to the built-in ones, by name. */
  readonly lawns?: Readonly<Record<string, LawnKind>>;
  readonly hedges?: Readonly<Record<string, HedgeKind>>;
  readonly beds?: Readonly<Record<string, BedKind>>;
}

/**
 * The plant nodes: `geo:tube`, `geo:leaf`, `geo:flower`, `geo:fruit`, `geo:stamp` and `geo:plant`, and the planting
 * that covers ground: `geo:lawn`, `geo:hedge` and `geo:bed`.
 * `others` are the node types a stamp or a plant may also make copies of, besides these and Vim3D's own.
 */
export function plantNodeTypes(options: PlantsOptions = {}, others: readonly ExtensionNodeType[] = []): ExtensionNodeType[] {
  const kinds: PlantKinds = options.kinds ? { ...plantKinds, ...options.kinds } : plantKinds;
  const lawns = { ...lawnKinds, ...options.lawns }, hedges = { ...hedgeKinds, ...options.hedges }, beds = { ...bedKinds, ...options.beds };
  const builtin = BUILTIN_CONTEXTS.find(context => context.name === 'geo')!.nodeTypes;
  const lookup = (type: string) => nodes.find(node => node.type === type) ?? others.find(node => node.type === type)
    ?? builtin.find(node => node.type === type);
  const nodes: ExtensionNodeType[] = [
    {
      type: 'geo:tube', inputs: ports('object', 'paths'), outputs: ports('object', 'geometry'),
      props: [{ name: 'paths', type: 'object' }, ...numeric({ radius: 1, sides: 6, bark: 0, ridges: 0, seed: 0 }),
        { name: 'detail', type: 'string', default: 'mesh' }, { name: 'pattern', type: 'string', default: 'furrowed' },
        { name: 'color', type: 'string' }, { name: 'barkColor', type: 'string' }],
      evaluate: ({ path, props, inputs }) => ({ geometry: freeze({ ...tubeMesh(inputs.paths ?? props.paths, {
        radius: props.radius as number, sides: props.sides as number, bark: props.bark as number, ridges: props.ridges as number,
        seed: props.seed as number, detail: props.detail as string, pattern: props.pattern as BarkPattern,
        ...tubeColors(props, path),
      }, path) }) }),
    },
    {
      type: 'geo:leaf', inputs: [], outputs: ports('object', 'geometry'),
      props: [...numeric(leafDefaults), { name: 'shape', type: 'string', default: 'lance' }, { name: 'color', type: 'string' },
        { name: 'tipColor', type: 'string' }, { name: 'ribColor', type: 'string' }, { name: 'edgeColor', type: 'string' },
        { name: 'veinColor', type: 'string' }, { name: 'detail', type: 'string', default: 'mesh' },
        { name: 'venation', type: 'string', default: 'pinnate' }, { name: 'seed', type: 'number', default: 0 }],
      evaluate: ({ path, props }) => ({ geometry: freeze({ ...leafMesh(props, path) }) }),
    },
    {
      type: 'geo:flower', inputs: [], outputs: ports('object', 'geometry'),
      props: [...numeric(flowerDefaults), { name: 'shape', type: 'string', default: 'spoon' }, { name: 'color', type: 'string' },
        { name: 'tipColor', type: 'string' }, { name: 'edgeColor', type: 'string' }, { name: 'centerColor', type: 'string' }],
      evaluate: ({ path, props }) => ({ geometry: freeze({ ...flowerMesh(props, path) }) }),
    },
    {
      type: 'geo:fruit', inputs: [], outputs: ports('object', 'geometry'),
      props: [...numeric(fruitDefaults), { name: 'color', type: 'string' }, { name: 'tipColor', type: 'string' }],
      evaluate: ({ path, props }) => ({ geometry: freeze({ ...fruitMesh(props, path) }) }),
    },
    {
      type: 'geo:stamp', inputs: ports('object', 'points'), outputs: ports('object', 'geometry'),
      props: [{ name: 'type', type: 'string', required: true }, { name: 'props', type: 'object' }, { name: 'bind', type: 'object' },
        { name: 'points', type: 'object' }, { name: 'orient', type: 'string', default: 'full' }],
      evaluate: context => ({ geometry: freeze(evaluateStamp(context, lookup)) }),
    },
    {
      type: 'geo:plant', inputs: [], outputs: ports('object', 'geometry', 'stems', 'leaves', 'points', 'polylines'),
      props: [{ name: 'kind', type: 'string' }, { name: 'definition', type: 'object' }, { name: 'params', type: 'object' },
        { name: 'height', type: 'number' }, { name: 'spread', type: 'number' }, { name: 'age', type: 'number' },
        { name: 'thickness', type: 'number' }, { name: 'seed', type: 'number', default: 1 }, { name: 'detail', type: 'string' }],
      evaluate: context => evaluatePlant(context, lookup, kinds),
    },
    {
      type: 'geo:lawn', inputs: [], outputs: ports('object', 'geometry'),
      props: [{ name: 'kind', type: 'string', default: 'lawn' }, ...numeric(lawnDefaults), { name: 'outline', type: 'object' }, ...ports('string', ...lawnColors)],
      evaluate: ({ path, props }) => freeze(lawnOf(props, path, lawns)),
    },
    {
      type: 'geo:hedge', inputs: [], outputs: ports('object', 'geometry'),
      props: [{ name: 'kind', type: 'string', default: 'box' }, ...numeric(hedgeDefaults), { name: 'path', type: 'object' }, ...ports('string', ...hedgeColors)],
      evaluate: ({ path, props }) => freeze(hedgeOf(props, path, hedges)),
    },
    {
      type: 'geo:bed', inputs: [], outputs: ports('object', 'geometry', 'points'),
      props: [{ name: 'kind', type: 'string', default: 'border' }, ...numeric(bedDefaults), { name: 'outline', type: 'object' }, { name: 'plants', type: 'object' },
        { name: 'detail', type: 'string' }, ...ports('string', ...bedColors)],
      evaluate: context => freeze(bedOf(context.props, context.path, own => evaluatePlant({ ...context, props: { seed: 1, ...own }, inputs: {} }, lookup, kinds).geometry, beds)),
    },
  ];
  return nodes;
}

/**
 * Installs the plant nodes: returns `base` (a host's other extension contexts) with the plant nodes added to its
 * geometry context. Pass the result as `contexts` when compiling a scene.
 *
 *     compileScene(source, { contexts: plants() })
 */
export function plants(
  base: readonly ExtensionContextDefinition[] = [], options: PlantsOptions = {},
): readonly ExtensionContextDefinition[] {
  const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
  const nodes = plantNodeTypes(options, geo?.nodeTypes ?? []);
  const taken = geo?.nodeTypes.find(node => nodes.some(own => own.type === node.type));
  if (taken) throw new Error('Duplicate node type: ' + taken.type);
  const extended: ExtensionContextDefinition = geo
    ? { ...geo, nodeTypes: [...geo.nodeTypes, ...nodes] }
    : { name: 'geo', stage: 'geo', nodeTypes: nodes };
  return geo ? base.map(context => (context === geo ? extended : context)) : [...base, extended];
}

/**
 * The catalogue of the plants and parts the package makes, as data: each kind with what it is, its numbers and
 * its weight in triangles, each part with its numbers and choices, and a scene that shows each.
 */
export function plantsCatalog(options: PlantsOptions = {}): PlantCatalog {
  const nodes = plantNodeTypes(options);
  return plantCatalog((type, props) => {
    const node = nodes.find(one => one.type === type);
    if (!node) throw new Error('No such node type: ' + type);
    const defaults = Object.fromEntries((node.props ?? []).filter(prop => prop.default !== undefined).map(prop => [prop.name, prop.default]));
    const made = node.evaluate({ path: 'catalog', props: { ...defaults, ...props }, inputs: {} } as unknown as ExtensionNodeEvalContext);
    if (!made) throw new Error(type + ' gave nothing');
    return made;
  }, options.kinds ? { ...plantKinds, ...options.kinds } : plantKinds,
  { lawns: { ...lawnKinds, ...options.lawns }, hedges: { ...hedgeKinds, ...options.hedges }, beds: { ...bedKinds, ...options.beds } });
}
