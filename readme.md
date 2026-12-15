# Vim3D

[![CI](https://github.com/pyramation/vim3d/actions/workflows/ci.yml/badge.svg)](https://github.com/pyramation/vim3d/actions/workflows/ci.yml)

Vim3D is a vi-style 3D modeling, animation, and scene viewer written in C++ and
OpenGL. Use the command line inside the window to build a scene interactively, or
put the same commands in a text file and run them without keyboard input.

<img width="420" alt="Vim3D scene and editor in action" src="https://user-images.githubusercontent.com/545047/116325858-06630980-a778-11eb-83ca-dea22267ad7c.gif">

## Start here

On Ubuntu, install the build dependencies, then run these commands from the
repository root:

```sh
sudo apt-get install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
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

See the coordinate conventions in the [scene format](docs/SPEC.md#coordinate-system-and-units)
and the [Vim3D 2.0 specification](docs/SPEC-2.md#coordinate-system-and-units).

## Guides

- [The scene format](docs/SPEC.md): what a scene file is and what each command does, with
  the core commands, time and channels, and the known pitfalls. Check scenes against it.
- [The scene grammar](docs/grammar.md): the exact syntax and expansion rules, for a
  reader in any language, tested by the [conformance suite](conformance) of native output.
- [Vim3D 2.0 specification](docs/SPEC-2.md) — frame order, channels, expressions,
  and the node graph.
- [Build and run](docs/build.md) — dependencies, platform notes, and launch paths.
- [Interactive controls and commands](docs/basic-commands.md) — keyboard, mouse,
  and a first modeling exercise; see also the [command cheat sheet](docs/cheet-sheet.md).
- [Scene and channel format](docs/scenes.md) — commands, assets, animation, and
  runnable examples.
- [Unattended recording](docs/recording.md) — render numbered PPM (or PNG) frames on a
  desktop or with a virtual display, then optionally encode them as video.
- [Rendering in Blender](docs/blender.md): Vim3D works out the motion, Blender lights it;
  how a scene gets there, the commands, and what carries over.
- [Export for another renderer](docs/export.md) — write the drawn scene, frame
  by frame, as JSON that a converter turns into glTF for Blender.
- [Agent skills](docs/agent-skills.md) — install reusable skills for scene
  authoring, public data by reference, and city GIS.
- [Build a live San Francisco scene](docs/sf-city.md) — view-scoped terrain
  and city data, interactive Three.js previews, and Blender Cycles renders.

## JavaScript data plugins

- [`@vim3d/geojson`](js/packages/geojson) — fetch, simplify and project GeoJSON.
- [`@vim3d/tiles`](js/packages/tiles) — stream GeoJSON or custom tiles based on
  the camera view and level of detail.

## Third-party code

[`src/third_party`](src/third_party) holds Sean Barrett's
[stb_image and stb_image_write](https://github.com/nothings/stb), public domain or MIT
([LICENSE-stb.txt](src/third_party/LICENSE-stb.txt)), for reading pictures and writing PNG frames.
