import { type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, freeze } from '@vim3d/core';
import { partNodeTypes, withNodes } from '@vim3d/kit';

import { gridChoices, gridDefaults, gridOf, junctionChoices, junctionDefaults, junctionOf } from './junction.js';
import { streetParts } from './parts.js';
import { type StreetKinds, streetKinds, streetOf } from './street.js';

export const name = '@vim3d/streets';
export { type CatalogPart, type StreetCatalog, streetCatalog, streetCatalogMarkdown, type StreetPicture, type StreetWeight } from './catalog.js';
export { type PartKind, type PartKinds, signKinds } from './furniture.js';
export { curbPaints, type PavingKind, pavingKinds, pavingMost } from './ground.js';
export { type Arm, armNames, gridChoices, gridDefaults, gridMost, gridNotes, gridOf, junctionChoices, junctionDefaults, junctionKinds, junctionNotes, junctionOf, type Network } from './junction.js';
export { arc, type Made, type Places, tube } from './kit.js';
export { lampKinds, signalKinds } from './lights.js';
export { aside, type Flat, lettering, type LineKind, lineKinds, type MarkingKind, markingKinds, paints, stroke, written } from './paint.js';
export { partColors, partNotes, partNumbers, standingParts, type StreetPart, streetParts } from './parts.js';
export { laneTypes, type RoadKind, roadKinds, type RoadLane, roadTraffic, roadWidth } from './road.js';
export { barrierKinds, coneKinds, newsboxKinds, poleKinds, shelterKinds } from './roadside.js';
export { type BuiltStreet, type Drawn, streetBuilt, type StreetDefinition, type StreetFurniture, type StreetKinds, streetKinds, streetOf } from './street.js';
export { coverKinds, patchKinds } from './wear.js';

export interface StreetsOptions {
  /** Streets to add to the built-in kinds of street, by name. */
  readonly kinds?: StreetKinds;
}

const object = (names: readonly string[]) => names.map(output => ({ name: output, type: 'object' as const }));

/** The node types of the package: one for each part of a street, and `geo:street` for a whole one. */
export function streetNodeTypes(options: StreetsOptions = {}): ExtensionNodeType[] {
  const kinds = options.kinds ? { ...streetKinds, ...options.kinds } : streetKinds;
  const nodes = partNodeTypes(streetParts);
  return [...nodes, {
    type: 'geo:street', inputs: [], outputs: object(['geometry', 'lanterns', 'trees', 'lamps']),
    props: [
      { name: 'kind', type: 'string', default: 'residential' }, { name: 'definition', type: 'object' }, { name: 'length', type: 'number', default: 60 },
      { name: 'trees', type: 'number', default: -1 }, { name: 'seed', type: 'number', default: 0 }, { name: 'far', type: 'number', default: 0 },
      { name: 'road', type: 'object' }, { name: 'walk', type: 'object' }, { name: 'furniture', type: 'object' }, { name: 'cars', type: 'number' }, { name: 'traffic', type: 'number' }, { name: 'people', type: 'number' },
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
  return withNodes(base, streetNodeTypes(options));
}
