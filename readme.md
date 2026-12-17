<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/logo-dark.webp">
    <img src="assets/readme/logo-light.webp" alt="Vim3D’s extruded V monogram" width="160" height="160">
  </picture>
</p>

# Vim3D

<p align="center">
  <a href="https://github.com/vim3d/vim3d/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/vim3d/vim3d/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="BSD 3-Clause license" src="https://img.shields.io/badge/license-BSD--3--Clause-blue.svg"></a>
</p>

**Build and animate 3D scenes from plain text.**

Vim3D is a JavaScript and TypeScript toolkit for turning `.vim3d` files into
scenes you can edit in a text editor, preview in your browser, and render in
Blender. Build a street or garden with procedural assets, or bring in real
terrain and buildings for a city scene.

[![Vim3D aerial render of San Francisco's Civic Center and Market Street](assets/readme/sf-city.webp)](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md)

*Rendered in Blender Cycles from [DataSF](https://datasf.org/opendata/)
building, park, and street-tree data on
[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).*

## Contents

- [Features](#features)
- [Install](#install)
- [Open your first scene](#open-your-first-scene)
- [Render a PNG](#render-a-png)
- [What to try next](#what-to-try-next)
- [Find your way around the repo](#find-your-way-around-the-repo)
- [History](#history)

## Features

- 📝 **Plain-text scenes** — Describe geometry, lighting, cameras, and animation in [`.vim3d` files](docs/SPEC.md).
- 🔄 **Live Three.js preview** — Open a scene in the browser and see your changes as you save.
- 🎬 **Blender Cycles rendering** — Render frames with [`@vim3d/blender`](packages/blender/README.md).
- 🏙️ **Procedural assets** — Generate buildings, streets, people, vehicles, and plants from the [asset library](docs/assets.md).
- 🗺️ **Live public map data** — Stream terrain and city data into a scene, as in the [San Francisco walkthrough](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md).
- 🤖 **Agent skills** — Give your coding agent [guides for authoring scenes and sourcing public data](.agents/skills/README.md).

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
