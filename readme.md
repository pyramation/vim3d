# Vim3D

**Build a 3D scene from text and see your edits live.** Vim3D is a JavaScript and
TypeScript toolkit for building and animating 3D scenes. A few lines of
`.vim3d` can generate a street, a row of houses, or a garden.

[![Vim3D aerial render of San Francisco's Civic Center and Market Street](assets/readme/sf-city.webp)](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md)

*Rendered in Blender Cycles from [DataSF](https://datasf.org/opendata/)
building, park, and street-tree data on
[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).*

## Contents

- [Install](#install)
- [Open your first scene](#open-your-first-scene)
- [Render a PNG](#render-a-png)
- [What to try next](#what-to-try-next)
- [Find your way around the repo](#find-your-way-around-the-repo)
- [History](#history)

## Install

You need Node.js 22+ and pnpm. From a terminal:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
```

## Open your first scene

From the repository root:

```sh
node starter/vim3d.mjs check street
node starter/vim3d.mjs view street
```

`check` should print `ok    street`. The viewer opens in your browser. Try
changing `set kind main` to `set kind avenue` in the
[street scene](starter/scenes/street.vim3d). Save to see the street update.

## Render a PNG

Install Chrome or Chromium (or point `CHROME` at its executable), then run this
from a second terminal at the repository root, or stop the viewer with Ctrl+C:

```sh
node starter/vim3d.mjs render street --size 960x480
```

Open `starter/out/street.png` to see the result. It reflects the version of the
scene you last saved.

## What to try next

- Pick another starter scene in the [starter guide](starter/README.md).
- Change what a node builds using the [asset catalogs](docs/assets.md).
- Learn the [scene language](docs/SPEC.md), or give your editor's coding agent
  the [Vim3D skills](.agents/skills/README.md).

## Find your way around the repo

- [`starter/`](starter/README.md): nine ready-to-run scenes and one command wrapper.
- [`docs/`](docs/): language and asset guides, including runnable
  [scene examples](docs/examples/).
- [`packages/`](packages/): the runtime, CLI, viewers, and asset libraries.
- [`examples/`](examples/): app integrations, including the standalone
  [interactive paper](examples/interactive-paper/README.md).

## History

Vim3D started as a vi-style modeler with a command line inside the 3D viewport.
The [original C++ project](cpp/README.md) includes its build instructions and
scene format.
