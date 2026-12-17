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

[![Vim3D aerial render of San Francisco's Civic Center and Market Street](https://raw.githubusercontent.com/vim3d/gallery/main/readme/sf-city.webp)](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md)

*Rendered in Blender Cycles from the [San Francisco data repo](https://github.com/san-francisco-data/vim3d-sf-starter).*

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
- 🏙️ **Procedural assets** — Generate buildings, streets, bridges, parks, people, vehicles, and plants from the [asset library](docs/assets.md).
- 🗺️ **Live public map data** — Stream terrain and city data into a scene, as in the [San Francisco walkthrough](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md).
- 🤖 **Agent skills** — Give your coding agent [guides for authoring scenes and sourcing public data](.agents/skills/README.md).

## Install

With Node.js 24 or newer, install the CLI globally:

```sh
npm install -g vim3d
```

Clone the repository for the example scenes:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
```

## Open your first scene

From the repository root:

```sh
vim3d check starter/scenes/street.vim3d
vim3d view starter/scenes/street.vim3d
```

`check` exits silently if the scene is valid. The viewer opens in your browser. Try
changing `set kind main` to `set kind avenue` in the
[street scene](starter/scenes/street.vim3d). Save to see the street update.

## Render a PNG

Install Chrome or Chromium, then run this from a second terminal at the
repository root, or stop the viewer with Ctrl+C:

```sh
vim3d render starter/scenes/street.vim3d --frames 0-0 --out starter/out/street --size 960x480
```

Open `starter/out/street/shot-0001.png` to see the result. If the browser
executable is not named `google-chrome`, add `--browser /path/to/executable`.
To render again, choose a new output directory or remove the previous PNG.

## What to try next

- Pick another starter scene in the [starter guide](starter/README.md).
- Change what a node builds using the [asset catalogs](docs/assets.md).
- Learn the [scene language](docs/SPEC.md), or give your editor's coding agent
  the [Vim3D skills](.agents/skills/README.md).

## Find your way around the repo

- [`starter/`](starter/README.md): ten ready-to-run scenes.
- [`docs/`](docs/): language and asset guides, including runnable
  [scene examples](docs/examples/).
- [`packages/`](packages/): the runtime, CLI, viewers, and asset libraries.
- [`examples/`](examples/): app integrations, including the standalone
  [interactive paper](examples/interactive-paper/README.md).

## History

Vim3D started as a vi-style modeler with a command line inside the 3D viewport.
The [original C++ project](cpp/README.md) includes its build instructions and
scene format.
