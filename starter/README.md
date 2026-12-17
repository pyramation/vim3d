# Vim3D starter

A place to start with Vim3D: thirteen scenes of a few lines each, and commands to check, look at and render
them. Nothing here is a model file. Every street, house, car, person, tree and sky is made by a node from one of Vim3D's
packages of digital assets, from a kind, a few numbers and a seed.

| | |
|---|---|
| ![A main street](https://raw.githubusercontent.com/vim3d/gallery/main/starter/street.jpg) `street` | ![A row of painted houses](https://raw.githubusercontent.com/vim3d/gallery/main/starter/houses.jpg) `houses` |
| ![A neighbourhood](https://raw.githubusercontent.com/vim3d/gallery/main/starter/neighbourhood.jpg) `neighbourhood` | ![A garden](https://raw.githubusercontent.com/vim3d/gallery/main/starter/garden.jpg) `garden` |
| ![Cars](https://raw.githubusercontent.com/vim3d/gallery/main/starter/cars.jpg) `cars` | ![The street after dark](https://raw.githubusercontent.com/vim3d/gallery/main/starter/night.jpg) `night` |
| ![A street with a cable car](https://raw.githubusercontent.com/vim3d/gallery/main/starter/cable-car.jpg) `cable-car` | ![A waterfront](https://raw.githubusercontent.com/vim3d/gallery/main/starter/waterfront.jpg) `waterfront` |
| ![People on a sidewalk](https://raw.githubusercontent.com/vim3d/gallery/main/starter/people.jpg) `people` | ![People walking](https://raw.githubusercontent.com/vim3d/gallery/main/starter/walkers.gif) `walkers` |
| ![A bridge over a strait](https://raw.githubusercontent.com/vim3d/gallery/main/starter/bridge.jpg) `bridge` | ![A park](https://raw.githubusercontent.com/vim3d/gallery/main/starter/park.jpg) `park` |
| ![A town from outlines at dusk](https://raw.githubusercontent.com/vim3d/gallery/main/starter/town.jpg) `town` | |

## The first five minutes

With Node.js 24 or newer, install the CLI globally and clone the example scenes:

```sh
npm install -g vim3d
git clone https://github.com/vim3d/vim3d.git
cd vim3d/starter
vim3d check scenes/street.vim3d
vim3d view scenes/street.vim3d
```

The CLI has the asset packages built in, so you can copy this folder anywhere
and make it a project of its own.

To test a change to Vim3D itself, build and run the local CLI from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
node packages/cli/dist/cli.js check starter/scenes/street.vim3d
```

`view` opens the scene in your browser. Open `scenes/street.vim3d` in an editor, change `set kind main` to
`set kind avenue`, save, and the picture changes.

| Command | What it does |
|---|---|
| `vim3d check scenes/street.vim3d` | Compiles the scene and reports any errors. |
| `vim3d view scenes/street.vim3d` | Opens the scene in a browser. Drag to look around. It is drawn again when the file is saved. |
| `vim3d render scenes/street.vim3d --frames 0-0 --out out/street --size 960x480` | Writes `out/street/shot-0001.png`. Use `--frames 0-48` to render an animation. |

Rendering needs Chrome or Chromium. If the executable is not named `google-chrome`,
pass `--browser /path/to/executable`. Choose an output directory without existing shots.

## How a scene is put together

A scene is a text file. This is all of `houses`, less its camera and ground:

```
node /geo/houses geo:row
set count 7
set seed 4
add geo
name houses
connect /geo/houses/geometry /obj/houses/geometry
```

- `node /geo/houses geo:row` makes a **node**: something that builds geometry. `geo:row` builds a row of houses.
- `set count 7` is one of its settings. Every setting has a value already, so a node with none set still works.
- `add geo` adds an **object** to draw, and `connect` gives it the node's geometry.

Some nodes give more than geometry. A street gives the places of its trees and its lamps, so the scene can stand
any tree it likes at each and light each one. A row of houses gives its glass apart, so glass can shine, and
`geo:lit` turns that glass into lit windows and dark ones for a street after dark. The scenes show each of these
once.

## What there is to build with

Each package has a page that shows every kind it has, with pictures and every setting:

| Package | Nodes | The page |
|---|---|---|
| `@vim3d/streets` | `geo:street`, `geo:junction`, `geo:grid`; roads by the lane, sidewalks, lamps, signals, signs, benches, shelters | [streets](../docs/streets/README.md) |
| `@vim3d/vehicles` | `geo:car`, `geo:motorcycle`, `geo:tram`; fourteen kinds of car, van and bus, three motorcycles, three trams | [vehicles](../docs/vehicles/README.md) |
| `@vim3d/people` | `geo:person`; eight kinds of person, eleven poses, and their clothes, hair, hats, bags and what they carry | [people](../docs/people/README.md) |
| `@vim3d/structures` | `geo:bridge`, `geo:viaduct`; three kinds of suspension bridge, and viaducts on piers or arches for a road, a railway or a path | [structures](../docs/structures/README.md) |
| `@vim3d/parks` | `geo:playground`, `geo:swings`, `geo:slide`, `geo:climber`, `geo:fountain`, `geo:monument`, `geo:steps`, `geo:plaza` | [parks](../docs/parks/README.md) |
| `@vim3d/buildings` | `geo:building`, `geo:row`, `geo:blocks` (a building on every outline of a list), `geo:lit` (lit windows); nine kinds of building, and their windows, doors, roofs and ornament as nodes of their own | [buildings](../docs/buildings/README.md) |
| `@vim3d/plants` | `geo:plant`, `geo:lawn`, `geo:hedge`, `geo:bed`; trees, palms, shrubs, flowers, grass | [plants](../docs/plants/README.md) |
| `@vim3d/patterns` | `geo:pattern`, `geo:water`, `geo:clouds`, and skies by name (`include skies/fair.vim3d`) | [patterns](../docs/patterns/README.md) |

The command-line tool has all eight built in, through `@vim3d/assets`: a scene uses any of their nodes with nothing
to import. [Digital assets](../docs/assets.md) says how kinds, settings and definitions work for all of them, and
how to add your own. The whole
language is in [the specification](../docs/SPEC.md).

## Making it yours

Copy a scene to a new name in `scenes/` and it is in the list. Things to try are in the comment at the top of
each scene. Three that go a long way:

- **`set seed N`** on a street, a row, a house or a plant gives another one of the same kind.
- **`set kind NAME`** swaps the whole thing: a main street for an alley, an oak for a palm, a sedan for a bus, a
  commuter for a jogger.
- **`world datetime`** moves the sun, and `include skies/NAME.vim3d` changes the weather: `clear`, `fair`, `hazy`,
  `mackerel`, `broken`, `overcast`, `mist`, `storm`.

## Nodes of your own

![Crates on a quay](https://raw.githubusercontent.com/vim3d/gallery/main/starter/crates.jpg)

`own/crates.mjs` is a package that belongs to this project: forty lines that add one node, `geo:crate`, with two
kinds. `own/crates.vim3d` uses it beside Vim3D's own nodes. The tool is told about it with `--use`:

```sh
vim3d check own/crates.vim3d --use own/crates.mjs
vim3d view own/crates.vim3d --use own/crates.mjs
```

Leave `view` open and change `crates.mjs`: the picture is drawn again when you save.
[Digital assets](../docs/assets.md) says how such a package is written.

For a city built from real map data, see
[vim3d-sf-starter](https://github.com/san-francisco-data/vim3d-sf-starter), which builds San Francisco on Vim3D
from the city's public data.
