# Vim3D: Toolkit reference

Vim3D is a JavaScript and TypeScript toolkit that compiles plain-text
`.vim3d` files into scene graphs. Evaluate a frame for a Three.js preview, or
use the Blender package to render with Cycles. Start here if you want to use
the CLI, embed a viewer, or build on the language.

## Contents

- [Install from source](#install-from-source)
- [Check your first scene](#check-your-first-scene)
- [Preview and render](#preview-and-render)
- [Architecture](#architecture)
- [Package map](#package-map)
- [Starter CLI reference](#starter-cli-reference)
- [Repository layout](#repository-layout)
- [Next steps](#next-steps)

## Install from source

Use Node.js 22+ and pnpm. The pnpm workspace is at the repository root.

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
```

## Check your first scene

Run these from the repository root. `list` shows scene names and descriptions.
`check` parses and compiles the [street scene](../../starter/scenes/street.vim3d)
and reports any diagnostics.

```sh
node starter/vim3d.mjs list
node starter/vim3d.mjs check street
```

## Preview and render

```sh
node starter/vim3d.mjs view street
```

The viewer opens in your browser and reloads the scene on save. To write a
PNG, install Chrome or Chromium (or set `CHROME` to its executable), then
stop the viewer or use a second terminal at the repository root:

```sh
node starter/vim3d.mjs render street --size 960x480
```

The resulting file is `starter/out/street.png`.

## Architecture

1. **Parse:** the parser reads commands from `.vim3d` source.
2. **Compile and evaluate:** the core builds the scene graph and evaluates
   it for a frame. Procedural asset nodes can supply geometry and data, such
   as the tree placement points from a street.
3. **Display or export:** Three.js displays the scene in the browser. React
   provides viewer components. The Blender package exports scenes for Cycles.

## Package map

| Task | Packages |
| --- | --- |
| Check, preview, or render from a terminal | [`@vim3d/cli`](../../packages/cli) |
| Parse scene files or evaluate frames | [`@vim3d/parser`](../../packages/vim3d-parser), [`@vim3d/core`](../../packages/core) |
| Embed a web viewer | [`@vim3d/threejs`](../../packages/threejs), [`@vim3d/react`](../../packages/react) |
| Render with Cycles | [`@vim3d/blender`](../../packages/blender) |
| Use or define procedural assets | [`@vim3d/assets`](../../packages/assets), [`@vim3d/kit`](../../packages/kit) |
| Project GeoJSON or stream map tiles and terrain | [`@vim3d/geojson`](../../packages/geojson), [`@vim3d/tiles`](../../packages/tiles) |

## Starter CLI reference

From the repository root, run `node starter/vim3d.mjs` followed by:

| Arguments | Result |
| --- | --- |
| `list` | List the bundled scenes |
| `check street` | Compile one scene; omit the name to check them all |
| `view street` | Start the browser viewer with live reload |
| `render street --size 960x480` | Render one frame to `starter/out/street.png` |

For full CLI options, including direct scene paths, evaluation, and frame
ranges, run:

```sh
node packages/cli/dist/cli.js --help
```

## Repository layout

| Path | Purpose |
| --- | --- |
| [`packages/`](../../packages/) | Modern JS/TS workspace packages |
| [`starter/`](../../starter/README.md) | Nine scenes and the starter command wrapper |
| [`docs/`](../) | Specification, guides, and [example scene files](../examples/) |
| [`examples/`](../../examples/) | App integrations, including the standalone [interactive paper](../../examples/interactive-paper/README.md) |
| [`cpp/`](../../cpp/README.md) | Original C++/OpenGL application, scenes, and native tests |
| [`conformance/`](../../conformance/) | Fixtures for comparing implementations |

## Next steps

- **Author scenes:** read the [specification](../SPEC.md) and [asset guide](../assets.md).
- **Work with geographic data:** follow the [San Francisco guide](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md).
- **Integrate:** start with the [React package](../../packages/react) for the
  browser or the [Blender package](../../packages/blender) for Cycles.
- **Use the legacy app:** see the [native build instructions](../build.md) and
  [legacy scene format](../LEGACY-SPEC.md).
