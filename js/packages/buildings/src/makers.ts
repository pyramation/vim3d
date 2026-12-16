import { gableMesh, turretMesh } from './crown.js';
import type { PartMesh, Props } from './mesh.js';
import { balustradeMesh, bracketMesh, columnMesh, corniceMesh, fenceMesh, friezeMesh, shinglesMesh } from './ornament.js';
import { chimneyMesh, deckMesh, doorMesh, panelMesh, porticoMesh, roofMesh, sidingMesh, stairsMesh, storefrontMesh, windowMesh } from './parts.js';

/** The part nodes by type, for a grammar to put at its final pieces. */
export const partMakers: Readonly<Record<string, (props: Props, node: string) => PartMesh>> = {
  'geo:window': windowMesh, 'geo:door': doorMesh, 'geo:roof': roofMesh, 'geo:siding': sidingMesh,
  'geo:cornice': corniceMesh, 'geo:panel': panelMesh, 'geo:stairs': stairsMesh, 'geo:portico': porticoMesh, 'geo:chimney': chimneyMesh,
  'geo:bracket': bracketMesh, 'geo:frieze': friezeMesh, 'geo:balustrade': balustradeMesh, 'geo:column': columnMesh,
  'geo:shingles': shinglesMesh, 'geo:pediment': gableMesh, 'geo:turret': turretMesh, 'geo:storefront': storefrontMesh, 'geo:deck': deckMesh, 'geo:fence': fenceMesh,
};
