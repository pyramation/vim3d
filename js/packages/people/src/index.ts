import { type ExtensionContextDefinition, type ExtensionNodeType } from '@vim3d/core';
import { partNodeTypes, withNodes } from '@vim3d/kit';

import { personParts } from './parts.js';

export const name = '@vim3d/people';
export { type CatalogPerson, type PeopleCatalog, peopleCatalog, peopleCatalogMarkdown, type PersonPicture } from './catalog.js';
export { type Figure, figureSolids, joints, type Pose } from './figure.js';
export { personNotes, personParts } from './parts.js';
export { personChoices, personColors, personKinds, personMesh } from './person.js';
export { poses } from './poses.js';

/** The node types of the package: `geo:person`. */
export const peopleNodeTypes = (): ExtensionNodeType[] => partNodeTypes(personParts);

/**
 * Adds the people nodes to a host's contexts:
 *
 *     compileScene(source, { contexts: people() })
 */
export function people(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
  return withNodes(base, peopleNodeTypes());
}
