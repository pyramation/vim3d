import { type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, freeze } from '@vim3d/core';
import { type HostKinds, partNodeTypes, withKinds, withNodes } from '@vim3d/kit';
import { personParts } from '@vim3d/people';
import { vehicleParts } from '@vim3d/vehicles';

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
  /** Kinds of a host's own for the parts of a street, by node type and name: each a definition laid over the kind it is `from`. */
  readonly parts?: HostKinds;
}

/** `time` is an input as well as a setting: an expression drives it, and people walk and cars drive as it goes. */
const clock = [{ name: 'time', type: 'number' as const }];
const timed = (props: ContextValues, inputs: ContextValues): ContextValues => (typeof inputs.time === 'number' ? { ...props, time: inputs.time } : props);
const object = (names: readonly string[]) => names.map(output => ({ name: output, type: 'object' as const }));

/** The node types of the package: one for each part of a street, and `geo:street` for a whole one. */
export function streetNodeTypes(options: StreetsOptions = {}): ExtensionNodeType[] {
  const kinds = options.kinds ? { ...streetKinds, ...options.kinds } : streetKinds;
  // A street stands its own parts, a host's kinds of them among them, and the vehicles and people of the other packages.
  const own = withKinds(streetParts, options.parts), parts = [...own, ...vehicleParts, ...personParts];
  const nodes = partNodeTypes(own);
  return [...nodes, {
    type: 'geo:street', inputs: clock, outputs: object(['geometry', 'lanterns', 'trees', 'lamps']),
    props: [
      { name: 'kind', type: 'string', default: 'residential' }, { name: 'definition', type: 'object' }, { name: 'length', type: 'number', default: 60 },
      { name: 'trees', type: 'number', default: -1 }, { name: 'seed', type: 'number', default: 0 }, { name: 'far', type: 'number', default: 0 },
      { name: 'road', type: 'object' }, { name: 'walk', type: 'object' }, { name: 'furniture', type: 'object' }, { name: 'cars', type: 'number' }, { name: 'traffic', type: 'number' }, { name: 'people', type: 'number' }, { name: 'time', type: 'number', default: 0 },
    ],
    evaluate: ({ path, props, inputs }) => freeze(streetOf(timed(props, inputs), path, kinds, parts)) as unknown as ContextValues,
  }, {
    type: 'geo:junction', inputs: clock, outputs: object(['geometry', 'lanterns', 'trees', 'lamps']),
    props: [
      { name: 'kind', type: 'string', default: 'cross' }, { name: 'arms', type: 'object' }, { name: 'street', type: 'string', default: 'residential' }, { name: 'cross', type: 'string' },
      ...Object.entries(junctionDefaults).map(([number, value]) => ({ name: number, type: 'number' as const, default: value })),
      ...Object.entries(junctionChoices).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, default: first })),
    ],
    evaluate: ({ path, props, inputs }) => freeze(junctionOf(timed(props, inputs), path, kinds, parts)) as unknown as ContextValues,
  }, {
    type: 'geo:grid', inputs: clock, outputs: object(['geometry', 'lanterns', 'trees', 'lamps', 'lots', 'blocks']),
    props: [
      { name: 'street', type: 'string', default: 'residential' }, { name: 'cross', type: 'string' },
      ...Object.entries(gridDefaults).map(([number, value]) => ({ name: number, type: 'number' as const, default: value })),
      ...Object.entries(gridChoices).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, default: first })),
    ],
    evaluate: ({ path, props, inputs }) => freeze(gridOf(timed(props, inputs), path, kinds, parts)) as unknown as ContextValues,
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
