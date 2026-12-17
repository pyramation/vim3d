# @vim3d/buildings

Buildings for [Vim3D](https://github.com/vim3d/vim3d) scenes, made by rules that cut a shape into parts.

Install the nodes by passing `buildings()` as the `contexts` of whatever compiles the scene:

```ts
import { compileScene } from '@vim3d/core';
import { buildings } from '@vim3d/buildings';

const scene = compileScene({ path: 'street.vim3d', text }, { contexts: buildings() });
```

```vim3d
node /geo/house geo:building
set kind victorian
set seed 7
```

- `geo:building`: one building of a kind (`italianate`, `victorian`, `queenanne`, `edwardian`, `georgian`, `modern`, `contemporary`, `warehouse`, `tower`), varied by `seed`. `paint` names one of the kind's colour schemes (`teal`, `terracotta`, `butter` and more for the San Francisco kinds), `params` holds a kind's options (`{"turret": 1}`), and `parts` changes any number or colour of any part. `detail` (`full`, `panels`, `mass`) makes it lighter for far away.
- `geo:row`: a different building on every lot, a few made and each drawn at its lots, with levels of detail by distance. Its lots are `points` (a grid of streets gives them) or a row of its own. What it passes on reaches every building: `set kinds ["edwardian"]` and `set params {"shop": 1, "awning": 1.1}` make a street of shops with flats over them.
- `geo:grammar`: the rules themselves: `split`, repeat, `comp`, `extrude`, `bay`, `slope`, `inset`, `place`.
- Both take a `footprint`: a lot of any shape, written out or wired from `geo:footprint`. Each edge is a wall, and the roof follows the outline (hip, gable, mansard, shed or flat, from its straight skeleton). A list of outlines is a lot with courtyards.
- Both have a `glass` output beside `geometry`: connect it to an object with low `roughness` for windows that reflect.
- `geo:blocks`: a building on every outline of a list, as map data has them, each with its height or floors: towers for the tall, houses for the house-sized, kinds whose walls repeat for the rest. Flat panels as it comes, or `detail auto` with an `eye` for whole buildings near and boxes far.
- `geo:lit`: lit windows after dark. Connect any `glass` to it and it gives `warm`, `cool` (and both as `lit`) and `dark` glass: `share` of the windows lit, chosen by `seed`. Draw the lit ones with an `emission`.
- `geo:window`, `geo:door`, `geo:roof`, `geo:siding`, `geo:cornice`, `geo:panel`, `geo:stairs`, `geo:portico`, `geo:chimney`, `geo:bracket`, `geo:frieze`, `geo:balustrade`, `geo:column`, `geo:shingles`, `geo:pediment`, `geo:turret`, `geo:storefront`: the parts, each a node of its own.

Pass kinds of your own with `buildings([], { kinds })`.

[The catalogue](https://github.com/vim3d/vim3d/blob/master/docs/buildings/README.md) shows every kind, paint and part with its
numbers and choices. It is written from `buildingCatalog()`, which describes them as data: use it to list a kind's
options in a form, or a paint's colours as swatches. `node scripts/catalog.mjs` writes the page again, and with
`--render` its pictures.

The Vim3D command line installs them for every scene. The nodes and the rule language are described under
"Buildings" in the [specification](https://github.com/vim3d/vim3d/blob/master/docs/SPEC.md).
