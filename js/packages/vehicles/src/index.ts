import { type ExtensionContextDefinition, type ExtensionNodeType } from '@vim3d/core';
import { partNodeTypes, withNodes } from '@vim3d/kit';

import { vehicleParts } from './parts.js';

export const name = '@vim3d/vehicles';
export { carChoices, carKinds, carPaints, carParts, motorcycleChoices, motorcycleKinds, motorcycleMesh } from './cars.js';
export { type CatalogVehicle, vehicleCatalog, vehicleCatalogMarkdown, type VehiclePicture } from './catalog.js';
export { vehicleNotes, vehicleParts } from './parts.js';
export { tramKinds, tramMesh } from './trams.js';

/** The node types of the package: `geo:car`, `geo:motorcycle` and `geo:tram`. */
export const vehicleNodeTypes = (): ExtensionNodeType[] => partNodeTypes(vehicleParts);

/**
 * Adds the vehicle nodes to a host's contexts:
 *
 *     compileScene(source, { contexts: vehicles() })
 */
export function vehicles(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
  return withNodes(base, vehicleNodeTypes());
}
