# Vim3D

[![CI](https://github.com/vim3d/vim3d/actions/workflows/ci.yml/badge.svg)](https://github.com/vim3d/vim3d/actions/workflows/ci.yml)

Build and animate 3D scenes from a few lines of plain text. With Vim3D, you can
make a street or a garden from procedural assets, bring in real-world map data,
and see your scene take shape in Three.js or render it with Blender Cycles.

**Start with the [scene starter](starter/README.md), read the [specification](docs/SPEC.md),
or give your coding agent the [Vim3D skills](.agents/skills/README.md).**

| Neighbourhood | Cable car | Night street |
| :---: | :---: | :---: |
| [![A neighbourhood of painted houses](assets/neighbourhood.webp)](starter/scenes/neighbourhood.vim3d) | [![A cable car on a city street](assets/cable-car.webp)](starter/scenes/cable-car.vim3d) | [![A street lit by lamps after dark](assets/night.webp)](starter/scenes/night.vim3d) |

## Start with a scene

With Node.js 22+ and pnpm, build the CLI from the checkout and open one of the
starter's nine scenes:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
node starter/vim3d.mjs view street
```

Open [`starter/scenes/street.vim3d`](starter/scenes/street.vim3d), change
`set kind main` to `set kind avenue`, and save to update the browser preview.
The [starter guide](starter/README.md) shows how to check, preview, and render
the other scenes.

## Docs and agent skills

- [Agent skills and installation](.agents/skills/README.md): reusable instructions
  for scene authoring, sourcing public data, and building cities. The
  [agent guide](docs/agent-skills.md) explains how to use them in another repository.
- [Vim3D specification](docs/SPEC.md): scene syntax, the node graph, channels,
  expressions, evaluation order, and [coordinate conventions](docs/SPEC.md#coordinate-system-and-units).
- [Digital assets](docs/assets.md): customize and compose assets. See the illustrated
  catalogs for [buildings](docs/buildings/README.md), [plants](docs/plants/README.md),
  [patterns](docs/patterns/README.md), [streets](docs/streets/README.md),
  [vehicles](docs/vehicles/README.md), and [people](docs/people/README.md).
- [San Francisco guide](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md): stream public terrain and city data into
  Three.js and render a selected view with Blender. The
  [San Francisco starter](https://github.com/san-francisco-data/vim3d-sf-starter)
  shows this workflow on real city data.
- [Documentation](docs/) and [conformance fixtures](conformance/): examples,
  format references, and test cases for implementers.

## Packages

The [pnpm workspace](pnpm-workspace.yaml) lives at the repository root.

| Package | Use it to |
| --- | --- |
| [`@vim3d/cli`](packages/cli) | Check scenes, preview them with live reload, and render images or frames. |
| [`@vim3d/core`](packages/core) and [`@vim3d/parser`](packages/vim3d-parser) | Parse scenes, compile scene graphs, and evaluate frames. |
| [`@vim3d/threejs`](packages/threejs) and [`@vim3d/react`](packages/react) | Embed a viewer or scene player on the web. |
| [`@vim3d/blender`](packages/blender) | Export scene frames for Blender Cycles. |
| [`@vim3d/assets`](packages/assets) and [`@vim3d/kit`](packages/kit) | Use the procedural asset library or write your own asset packages. |
| [`@vim3d/geojson`](packages/geojson) and [`@vim3d/tiles`](packages/tiles) | Project map data and stream tiles or elevation as the camera moves. |

## History

Vim3D started as a vi-style modeler with a command line inside the 3D viewport.
The [original C++ project](cpp/README.md) includes its build instructions and
scene format.
