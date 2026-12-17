# Vim3D in C++

Vim3D began as a vi-style 3D modeler, animation tool, and scene viewer built
with C++ and OpenGL. You could type commands directly into the editor or save
them in a scene file and run the same sequence again. That idea carried
forward into Vim3D: a scene you can build, edit, and share as plain text.

<img width="420" alt="The original Vim3D editor and scene in action" src="https://user-images.githubusercontent.com/545047/116325858-06630980-a778-11eb-83ca-dea22267ad7c.gif">

## Build and run

On Ubuntu, install the compiler and graphics libraries:

```sh
sudo apt-get update
sudo apt-get install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
```

From the repository root, enter this directory and build:

```sh
cd cpp
make -C src CC="g++ -std=c++14"
./src/vim3d scenes/tutorial
```

Build with C++14 on Linux. If you change compiler flags, run `make -C src clean`
first. On macOS, install the Xcode command-line tools, then run `make -C src`
from `cpp/`; the Makefile links the system GLUT and OpenGL frameworks.

Run from `cpp/` so the bundled scenes can find their assets. Press **:** to
enter a command, **Enter** to run it, or **Esc** to cancel. Try `add cube`, then
`translate 0 10 0`.

`./src/vim3d --check scenes/tutorial` checks the scene without opening a
window. The interactive viewer needs an OpenGL display; for unattended
rendering on Linux, see [recording with a virtual display](docs/recording.md#linux-without-a-desktop).

## Original documentation

- [C++ scene format](docs/scene-format.md) and [grammar](docs/grammar.md)
- [Scene files and examples](docs/scenes.md)
- [Interactive controls](docs/basic-commands.md), [cheat sheet](docs/cheat-sheet.md), and [command table](docs/commands.md)
- [Recording](docs/recording.md), [export](docs/export.md), and [the Blender workflow](docs/blender.md)
