import { type ExtensionContextDefinition, type ExtensionNodeType } from '@vim3d/core';
import { type HostKinds, partNodeTypes, withKinds, withNodes } from '@vim3d/kit';

import { personParts } from './parts.js';

export const name = '@vim3d/people';
export { type CatalogPerson, type PeopleCatalog, peopleCatalog, peopleCatalogMarkdown, type PersonPicture } from './catalog.js';
export { type Figure, figureSolids, hipHeight, joints, type Pose } from './figure.js';
export { personNotes, personParts } from './parts.js';
export { gaits, personChoices, personColors, personKinds, personMesh } from './person.js';
export { poses } from './poses.js';

export interface PeopleOptions {
  /** Kinds of a host's own, by node type and name: each a definition laid over the kind it is `from`. */
  readonly kinds?: HostKinds;
}

/** The node types of the package: `geo:person`. */
export const peopleNodeTypes = (options: PeopleOptions = {}): ExtensionNodeType[] => partNodeTypes(withKinds(personParts, options.kinds));

/**
 * Adds the people nodes to a host's contexts:
 *
 *     compileScene(source, { contexts: people() })
 *
 * With `kinds`, a host adds people of its own: `people([], { kinds: { 'geo:person': { guard: { from: 'professional', choices: { hat: 'cap' } } } } })`.
 */
export function people(base: readonly ExtensionContextDefinition[] = [], options: PeopleOptions = {}): readonly ExtensionContextDefinition[] {
  return withNodes(base, peopleNodeTypes(options));
}
