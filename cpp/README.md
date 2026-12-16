# Vim3D: the original C++ app

[![CI](https://github.com/pyramation/vim3d/actions/workflows/ci.yml/badge.svg)](https://github.com/pyramation/vim3d/actions/workflows/ci.yml)

Vim3D is a vi-style 3D modeling, animation, and scene viewer written in C++ and
OpenGL. Use the command line inside the window to build a scene interactively, or
put the same commands in a text file and run them without keyboard input.

<img width="420" alt="Vim3D scene and editor in action" src="https://user-images.githubusercontent.com/545047/116325858-06630980-a778-11eb-83ca-dea22267ad7c.gif">

## Start here

There are two Vim3Ds in this repository. The newer one is [Vim3D 2](../readme.md): scenes written as text and built from
packages of digital assets (streets, buildings, plants, cars, people, skies), drawn in a browser or rendered in Blender.
**[The starter](../starter/README.md) is the quickest way in**: nine scenes of a few lines each, and commands to
look at and render them.

<a href="../starter/README.md"><img width="420" alt="A neighbourhood from the starter" src="../assets/neighbourhood.webp"></a>

The original is the C++ program described below.

On Ubuntu, install the build dependencies, then run these commands from the
repository root, entering `cpp/` before building and running:

```sh
sudo apt-get install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
cd cpp
make -C src CC="g++ -std=c++14"
./src/vim3d scenes/tutorial
./src/vim3d --check scenes/tutorial   # check a scene without opening a window
```

Press **:** to enter a command, **Enter** to run it, and **Esc** to cancel.
Try `add cube`, then `translate 0 10 0`. Left-drag to orbit, middle-drag to
zoom, or right-drag to pan.

## Coordinate system and units

Vim3D uses a **right-handed, Y-up** coordinate system, with **1 scene unit = 1 meter**.
In a geographically aligned scene, **+X is east, +Y is up, and −Z is north**
(so +Z is south). For example, moving 10 meters north changes Z by −10.
Author rotations and camera field of view in degrees.

See the [coordinate conventions](../docs/SPEC.md#coordinate-system-and-units).

## Guides

- [Vim3D specification](../docs/SPEC.md) — scene syntax, frame order, channels,
  expressions, and the node graph.
- [Legacy scene format](../docs/LEGACY-SPEC.md) — reference for the native executable.
- [Legacy scene grammar](../docs/grammar.md): the exact syntax and expansion rules, for a
  reader in any language, tested by the [conformance suite](../conformance) of native output.
- [Build and run](../docs/build.md) — dependencies, platform notes, and launch paths.
- [Interactive controls and commands](../docs/basic-commands.md) — keyboard, mouse,
  and a first modeling exercise; see also the [command cheat sheet](../docs/cheet-sheet.md).
- [Scene and channel format](../docs/scenes.md) — commands, assets, animation, and
  runnable examples.
- [Unattended recording](../docs/recording.md) — render numbered PPM (or PNG) frames on a
  desktop or with a virtual display, then optionally encode them as video.
- [Rendering in Blender](../docs/blender.md): Vim3D works out the motion, Blender lights it;
  how a scene gets there, the commands, and what carries over.
- [Export for another renderer](../docs/export.md) — write the drawn scene, frame
  by frame, as JSON that a converter turns into glTF for Blender.
- [Agent skills](../docs/agent-skills.md) — install reusable skills for scene
  authoring, public data by reference, and city GIS.
- [Build a live San Francisco scene](../docs/sf-city.md) — view-scoped terrain
  and city data, interactive Three.js previews, and Blender Cycles renders.
- [Buildings: the catalogue](../docs/buildings/README.md): every kind of building, paint and part
  that `@vim3d/buildings` makes, pictured, with its numbers and choices.
- [Plants: the catalogue](../docs/plants/README.md): every kind of plant and part that
  `@vim3d/plants` grows, and its lawns, hedges and planted beds, pictured, with their numbers and choices.
- [Patterns: the catalogue](../docs/patterns/README.md): every texture `@vim3d/patterns` knows
  by name, pictured, with its numbers, colours and the expressions it is written in.
- [Streets: the catalogue](../docs/streets/README.md): roads by the lane with their painted lines,
  bike and bus lanes, manholes and wear; sidewalks in ten pavings; lamp posts, signals, benches and
  whole streets by kind, junctions and grids of blocks from `@vim3d/streets`, pictured, with their
  numbers.
- [Vehicles: the catalogue](../docs/vehicles/README.md): fourteen kinds of car, van and bus, motorcycles
  and trams from `@vim3d/vehicles`, pictured, with their numbers, choices and colours.
- [People: the catalogue](../docs/people/README.md): eight kinds of person from `@vim3d/people`, with
  their builds, poses, clothes, hair, hats and bags, pictured.
- [Digital assets](../docs/assets.md): what an asset is, the four ways to say what you want (a kind, its
  settings, a definition, kinds of your own), and how to write a package of them.
- [`@vim3d/assets`](../packages/assets): all of the above installed with one call, and
  [`@vim3d/kit`](../packages/kit), what a package of assets of your own is made with.

## JavaScript data plugins

- [`@vim3d/geojson`](../packages/geojson) — fetch, simplify and project GeoJSON.
- [`@vim3d/tiles`](../packages/tiles) — stream GeoJSON or custom tiles based on
  the camera view and level of detail.

## Third-party code

[`src/third_party`](src/third_party) holds Sean Barrett's
[stb_image and stb_image_write](https://github.com/nothings/stb), public domain or MIT
([LICENSE-stb.txt](src/third_party/LICENSE-stb.txt)), for reading pictures and writing PNG frames.
