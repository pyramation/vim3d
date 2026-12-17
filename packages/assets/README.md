# @vim3d/assets

Every package of Vim3D's digital assets in one. A digital asset is a node that builds something from a kind, a few
numbers and a seed: a street, a car, a house, a tree, a sky. Nothing is a stored model.

```ts
import { assets, withSkies } from '@vim3d/assets';
import { compileScene } from '@vim3d/core';

const scene = compileScene(source, { contexts: assets(), readFile: withSkies() });
```

`assets(base)` adds the nodes of every package below to contexts a host already has. The Vim3D command-line tool, its
viewer and the Blender exporter install them with this one call, so a scene uses any of the nodes with nothing to
import.

| Package | What it holds | Its page |
| --- | --- | --- |
| `@vim3d/patterns` | Skies, clouds, water and surfaces. | [patterns](../../docs/patterns/README.md) |
| `@vim3d/vehicles` | Cars, vans, a bus, motorcycles and trams. | [vehicles](../../docs/vehicles/README.md) |
| `@vim3d/people` | People by kind, with builds, clothes, hair, hats, bags and poses. | [people](../../docs/people/README.md) |
| `@vim3d/streets` | Streets, junctions and grids of blocks, and everything that lies or stands in a street. | [streets](../../docs/streets/README.md) |
| `@vim3d/structures` | Suspension bridges and viaducts. | [structures](../../docs/structures/README.md) |
| `@vim3d/parks` | Playgrounds and what is in them, fountains, monuments, steps and paved squares. | [parks](../../docs/parks/README.md) |
| `@vim3d/plants` | Trees, palms, shrubs, flowers, lawns, hedges and beds. | [plants](../../docs/plants/README.md) |
| `@vim3d/buildings` | Buildings, rows of houses, and their windows, doors, roofs and ornament. | [buildings](../../docs/buildings/README.md) |

`assets(base, { kinds })` adds kinds of your own by name to any node that has kinds:
`{ 'geo:car': { patrol: { from: 'sedan', colors: { color: '#101820' } } } }`. Each is a definition laid over the
kind it is `from`. [Digital assets](../../docs/assets.md) has the whole of it.

`assetPackages` is the same list as data. For one category alone, use its own package: `vehicles()`, `people()`, `streets()`,
`plants()`, `buildings()`, `patterns()`. Each takes the contexts made so far, so they stack in any order.

A package of your own is written the same way, with the tools in [`@vim3d/kit`](../kit/README.md): parts as data,
made into nodes with `partNodeTypes` and added with `withNodes`.
