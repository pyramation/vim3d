import { buildings } from '@vim3d/buildings';
import { type ExtensionContextDefinition } from '@vim3d/core';
import { type HostKinds } from '@vim3d/kit';
import { patterns } from '@vim3d/patterns';
import { parkParts, parks } from '@vim3d/parks';
import { people, personParts } from '@vim3d/people';
import { structureParts, structures } from '@vim3d/structures';
import { plants } from '@vim3d/plants';
import { streetParts, streets } from '@vim3d/streets';
import { vehicleParts, vehicles } from '@vim3d/vehicles';

export const name = '@vim3d/assets';
export { withSkies } from '@vim3d/patterns';

/** A package of assets: its name, what it holds, its catalogue page in the repository, and the function that adds its nodes. */
export interface AssetPackage {
  readonly name: string;
  readonly about: string;
  readonly page: string;
  /** The node types it has that take kinds of a host's own. */
  readonly kinded: readonly string[];
  readonly install: (base: readonly ExtensionContextDefinition[], kinds?: HostKinds) => readonly ExtensionContextDefinition[];
}

const kinded = (parts: readonly { type: string; kinds?: unknown; fixed?: boolean }[]): string[] => parts.filter(part => part.kinds && !part.fixed).map(part => part.type);

/** Every package of assets, in the order they are installed. A new category is one more line here. */
export const assetPackages: readonly AssetPackage[] = [
  { name: '@vim3d/patterns', about: 'Skies, clouds, water and surfaces.', page: 'docs/patterns/README.md', kinded: [], install: base => patterns(base) },
  { name: '@vim3d/vehicles', about: 'Cars, vans, a bus, motorcycles and trams.', page: 'docs/vehicles/README.md', kinded: kinded(vehicleParts), install: (base, kinds) => vehicles(base, { kinds }) },
  { name: '@vim3d/people', about: 'People by kind, with builds, clothes, hair, hats, bags and poses.', page: 'docs/people/README.md', kinded: kinded(personParts), install: (base, kinds) => people(base, { kinds }) },
  { name: '@vim3d/streets', about: 'Streets, junctions and grids of blocks, and everything that lies or stands in a street.', page: 'docs/streets/README.md', kinded: kinded(streetParts), install: (base, kinds) => streets(base, { parts: kinds }) },
  { name: '@vim3d/structures', about: 'Suspension bridges and viaducts.', page: 'docs/structures/README.md', kinded: kinded(structureParts), install: (base, kinds) => structures(base, { kinds }) },
  { name: '@vim3d/parks', about: 'Playgrounds and what is in them, fountains, monuments, steps and paved squares.', page: 'docs/parks/README.md', kinded: kinded(parkParts), install: (base, kinds) => parks(base, { kinds }) },
  { name: '@vim3d/plants', about: 'Trees, palms, shrubs, flowers, lawns, hedges and beds.', page: 'docs/plants/README.md', kinded: [], install: base => plants(base) },
  { name: '@vim3d/buildings', about: 'Buildings, rows of houses, and their windows, doors, roofs and ornament.', page: 'docs/buildings/README.md', kinded: [], install: base => buildings(base) },
];

export interface AssetsOptions {
  /**
   * Kinds of a host's own, by node type and name: `{ 'geo:car': { patrol: { from: 'sedan', colors: { color: '#101820' } } } }`.
   * Each is a definition laid over the kind it is `from`, and is then a `kind` a scene asks for by name.
   */
  readonly kinds?: HostKinds;
}

/**
 * Adds every asset node to a host's contexts:
 *
 *     compileScene(source, { contexts: assets(), readFile: withSkies() })
 *
 * The Vim3D command-line tool, its viewer and the Blender exporter all install the assets with this, so a scene
 * uses any of their nodes with nothing to import.
 */
export function assets(base: readonly ExtensionContextDefinition[] = [], options: AssetsOptions = {}): readonly ExtensionContextDefinition[] {
  const kinds = options.kinds ?? {}, known = assetPackages.flatMap(one => one.kinded);
  for (const type of Object.keys(kinds)) if (!known.includes(type)) throw new Error(`No asset ${type} that takes kinds: there are ${known.join(', ')}`);
  return assetPackages.reduce((contexts, one) => one.install(contexts, Object.fromEntries(Object.entries(kinds).filter(([type]) => one.kinded.includes(type)))), base);
}
