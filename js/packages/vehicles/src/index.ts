import { type ExtensionContextDefinition, type ExtensionNodeType } from '@vim3d/core';
import { type HostKinds, partNodeTypes, withKinds, withNodes } from '@vim3d/kit';

import { vehicleParts } from './parts.js';

export const name = '@vim3d/vehicles';
export { carChoices, carKinds, carPaints, carParts, motorcycleChoices, motorcycleKinds, motorcycleMesh } from './cars.js';
export { type CatalogVehicle, vehicleCatalog, vehicleCatalogMarkdown, type VehiclePicture } from './catalog.js';
export { vehicleNotes, vehicleParts } from './parts.js';
export { tramKinds, tramMesh } from './trams.js';

export interface VehiclesOptions {
  /** Kinds of a host's own, by node type and name: each a definition laid over the kind it is `from`. */
  readonly kinds?: HostKinds;
}

/** The node types of the package: `geo:car`, `geo:motorcycle` and `geo:tram`. */
export const vehicleNodeTypes = (options: VehiclesOptions = {}): ExtensionNodeType[] => partNodeTypes(withKinds(vehicleParts, options.kinds));

/**
 * Adds the vehicle nodes to a host's contexts:
 *
 *     compileScene(source, { contexts: vehicles() })
 *
 * With `kinds`, a host adds vehicles of its own: `vehicles([], { kinds: { 'geo:car': { patrol: { from: 'sedan', colors: { color: '#101820' } } } } })`.
 */
export function vehicles(base: readonly ExtensionContextDefinition[] = [], options: VehiclesOptions = {}): readonly ExtensionContextDefinition[] {
  return withNodes(base, vehicleNodeTypes(options));
}
