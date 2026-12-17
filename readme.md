# Vim3D

[![CI](https://github.com/vim3d/vim3d/actions/workflows/ci.yml/badge.svg)](https://github.com/vim3d/vim3d/actions/workflows/ci.yml)

Vim3D is a JavaScript and TypeScript toolkit for building and animating 3D
scenes from plain text. Use procedural assets to build a street or a garden from
a few lines, stream real-world map data, and preview in Three.js or render with
Blender Cycles.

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

## Legacy C++: where Vim3D began

Vim3D started as a vi-style modeler and scene viewer written in C++ and OpenGL.
You could type commands directly into the window or run the same commands from
a scene file. The original application, bundled scenes, and native tests now
live in [`cpp/`](cpp/README.md); see the [build instructions](docs/build.md)
and the [legacy scene format](docs/LEGACY-SPEC.md).

<img width="420" alt="The original Vim3D scene and editor in action" src="https://user-images.githubusercontent.com/545047/116325858-06630980-a778-11eb-83ca-dea22267ad7c.gif">
