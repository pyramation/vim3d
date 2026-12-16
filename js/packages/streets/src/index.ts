import { type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, freeze } from '@vim3d/core';

import { gridChoices, gridDefaults, gridOf, junctionChoices, junctionDefaults, junctionOf } from './junction.js';
import { partColors, partNumbers, type StreetPart, streetParts } from './parts.js';
import { type StreetKinds, streetKinds, streetOf } from './street.js';

export const name = '@vim3d/streets';
export { type CatalogPart, type StreetCatalog, streetCatalog, streetCatalogMarkdown, type StreetPicture, type StreetWeight } from './catalog.js';
export { type PartKind, type PartKinds, signKinds } from './furniture.js';
export { curbPaints, type PavingKind, pavingKinds, pavingMost } from './ground.js';
export { type Arm, armNames, gridChoices, gridDefaults, gridMost, gridNotes, gridOf, junctionChoices, junctionDefaults, junctionKinds, junctionNotes, junctionOf, type Network } from './junction.js';
export { arc, type Made, type Places, tube } from './kit.js';
export { lampKinds, signalKinds } from './lights.js';
export { aside, type Flat, lettering, type LineKind, lineKinds, type MarkingKind, markingKinds, paints, stroke, written } from './paint.js';
export { partColors, partNotes, partNumbers, type StreetPart, streetParts } from './parts.js';
export { laneTypes, type RoadKind, roadKinds, type RoadLane, roadTraffic, roadWidth } from './road.js';
export { barrierKinds, coneKinds, newsboxKinds, poleKinds, shelterKinds } from './roadside.js';
export { type BuiltStreet, type Drawn, streetBuilt, type StreetDefinition, type StreetFurniture, type StreetKinds, streetKinds, streetOf } from './street.js';
export { tramKinds } from './trams.js';
export { carChoices, carKinds, carPaints, motorcycleChoices, motorcycleKinds } from './vehicles.js';
export { coverKinds, patchKinds } from './wear.js';

export interface StreetsOptions {
  /** Streets to add to the built-in kinds of street, by name. */
  readonly kinds?: StreetKinds;
}

const object = (names: readonly string[]) => names.map(output => ({ name: output, type: 'object' as const }));

/** The node types of the package: one for each part of a street, and `geo:street` for a whole one. */
export function streetNodeTypes(options: StreetsOptions = {}): ExtensionNodeType[] {
  const kinds = options.kinds ? { ...streetKinds, ...options.kinds } : streetKinds;
  const nodes = streetParts.map((part: StreetPart): ExtensionNodeType => {
    const props: ExtensionPropDefinition[] = [
      ...(part.kinds ? [{ name: 'kind', type: 'string' as const, default: Object.keys(part.kinds)[0] }] : []),
      // A part with kinds has no numbers of its own: each kind comes with its own, and a number set is used in their place.
      ...partNumbers(part).map(number => ({ name: number, type: 'number' as const, ...(part.numbers && !part.kinds && { default: part.numbers[number] }) })),
      // A choice of a part that has kinds and settings both is left for the kind to make.
      ...Object.entries(part.choices ?? {}).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, ...(!(part.kinds && (part.numbers || Object.values(part.kinds).some(kind => kind.choices))) && { default: first }) })),
      ...Object.keys(part.words ?? {}).map(word => ({ name: word, type: 'string' as const })),
      ...partColors(part).map(color => ({ name: color, type: 'string' as const })),
      ...Object.keys(part.lists ?? {}).map(list => ({ name: list, type: 'object' as const })),
    ];
    return {
      type: part.type, inputs: [], outputs: object(['geometry', ...Object.keys(part.gives ?? {})]), props,
      evaluate: ({ path, props: given }) => freeze(part.make(given, path)) as unknown as ContextValues,
    };
  });
  return [...nodes, {
    type: 'geo:street', inputs: [], outputs: object(['geometry', 'lanterns', 'trees', 'lamps']),
    props: [
      { name: 'kind', type: 'string', default: 'residential' }, { name: 'definition', type: 'object' }, { name: 'length', type: 'number', default: 60 },
      { name: 'trees', type: 'number', default: -1 }, { name: 'seed', type: 'number', default: 0 }, { name: 'far', type: 'number', default: 0 },
      { name: 'road', type: 'object' }, { name: 'walk', type: 'object' }, { name: 'furniture', type: 'object' }, { name: 'cars', type: 'number' }, { name: 'traffic', type: 'number' },
    ],
    evaluate: ({ path, props }) => freeze(streetOf(props, path, kinds)) as unknown as ContextValues,
  }, {
    type: 'geo:junction', inputs: [], outputs: object(['geometry', 'lanterns', 'trees', 'lamps']),
    props: [
      { name: 'kind', type: 'string', default: 'cross' }, { name: 'arms', type: 'object' }, { name: 'street', type: 'string', default: 'residential' }, { name: 'cross', type: 'string' },
      ...Object.entries(junctionDefaults).map(([number, value]) => ({ name: number, type: 'number' as const, default: value })),
      ...Object.entries(junctionChoices).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, default: first })),
    ],
    evaluate: ({ path, props }) => freeze(junctionOf(props, path, kinds)) as unknown as ContextValues,
  }, {
    type: 'geo:grid', inputs: [], outputs: object(['geometry', 'lanterns', 'trees', 'lamps', 'lots', 'blocks']),
    props: [
      { name: 'street', type: 'string', default: 'residential' }, { name: 'cross', type: 'string' },
      ...Object.entries(gridDefaults).map(([number, value]) => ({ name: number, type: 'number' as const, default: value })),
      ...Object.entries(gridChoices).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, default: first })),
    ],
    evaluate: ({ path, props }) => freeze(gridOf(props, path, kinds)) as unknown as ContextValues,
  }];
}

/**
 * Adds the street nodes to a host's contexts:
 *
 *     compileScene(source, { contexts: streets() })
 */
export function streets(base: readonly ExtensionContextDefinition[] = [], options: StreetsOptions = {}): readonly ExtensionContextDefinition[] {
  const geo = base.find(context => context.name === 'geo' && context.stage === 'geo'), nodes = streetNodeTypes(options);
  const taken = geo?.nodeTypes.find(node => nodes.some(own => own.type === node.type));
  if (taken) throw new Error('Duplicate node type: ' + taken.type);
  const extended: ExtensionContextDefinition = geo ? { ...geo, nodeTypes: [...geo.nodeTypes, ...nodes] } : { name: 'geo', stage: 'geo', nodeTypes: nodes };
  return geo ? base.map(context => (context === geo ? extended : context)) : [...base, extended];
}
