import { buildings } from '@vim3d/buildings';
import { type ExtensionContextDefinition } from '@vim3d/core';
import { patterns } from '@vim3d/patterns';
import { people } from '@vim3d/people';
import { plants } from '@vim3d/plants';
import { streets } from '@vim3d/streets';
import { vehicles } from '@vim3d/vehicles';

export const name = '@vim3d/assets';
export { withSkies } from '@vim3d/patterns';

/** A package of assets: its name, what it holds, its catalogue page in the repository, and the function that adds its nodes. */
export interface AssetPackage {
  readonly name: string;
  readonly about: string;
  readonly page: string;
  readonly install: (base: readonly ExtensionContextDefinition[]) => readonly ExtensionContextDefinition[];
}

/** Every package of assets, in the order they are installed. A new category is one more line here. */
export const assetPackages: readonly AssetPackage[] = [
  { name: '@vim3d/patterns', about: 'Skies, clouds, water and surfaces.', page: 'docs/patterns/README.md', install: base => patterns(base) },
  { name: '@vim3d/vehicles', about: 'Cars, vans, a bus, motorcycles and trams.', page: 'docs/vehicles/README.md', install: base => vehicles(base) },
  { name: '@vim3d/people', about: 'People by kind, with builds, clothes, hair, hats, bags and poses.', page: 'docs/people/README.md', install: base => people(base) },
  { name: '@vim3d/streets', about: 'Streets, junctions and grids of blocks, and everything that lies or stands in a street.', page: 'docs/streets/README.md', install: base => streets(base) },
  { name: '@vim3d/plants', about: 'Trees, palms, shrubs, flowers, lawns, hedges and beds.', page: 'docs/plants/README.md', install: base => plants(base) },
  { name: '@vim3d/buildings', about: 'Buildings, rows of houses, and their windows, doors, roofs and ornament.', page: 'docs/buildings/README.md', install: base => buildings(base) },
];

/**
 * Adds every asset node to a host's contexts:
 *
 *     compileScene(source, { contexts: assets(), readFile: withSkies() })
 *
 * The Vim3D command-line tool, its viewer and the Blender exporter all install the assets with this, so a scene
 * uses any of their nodes with nothing to import.
 */
export function assets(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
  return assetPackages.reduce((contexts, one) => one.install(contexts), base);
}
