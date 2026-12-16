# Build and run

## Linux

On Ubuntu, install a C++ compiler, Make, and the OpenGL, GLU, and GLUT
development libraries:

```sh
sudo apt-get update
sudo apt-get install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
```

From the repository root, enter `cpp/` first:

```sh
cd cpp
make -C src CC="g++ -std=c++14"
./src/vim3d scenes/demoday
```

Use C++14 with GCC 11: the source's legacy `vector` macro interferes with
libstdc++ headers in the compiler's default C++17 mode. If switching compiler
options after a previous build, run `make -C src clean` first; Make does not
automatically rebuild objects just because the compiler flags changed.

## macOS

The Makefile has a Darwin target that links the system GLUT and OpenGL
frameworks. With the Xcode command-line tools installed, enter `cpp/` and try
`make -C src CC="c++ -std=c++14"`. The Linux commands above are verified;
this macOS build has not been verified.

## Launch

`./src/vim3d [sceneFile]` opens one window. Omit the scene file to start editing
(if a local file named `scene1` exists, Vim3D loads it by default).

Run from `cpp/` for the bundled scenes, even though the executable
is in `src/`. Relative scene, channel, object, texture, and output paths resolve
against the process's working directory, not against the executable or scene
file. Paths inside a scene should not contain spaces.

Vim3D needs an OpenGL-capable display. On a machine without a desktop, use
[unattended recording with Xvfb](recording.md#linux-without-a-desktop).

## Tests

From `cpp/`, after building:

```sh
tests/check-scenes.sh                                   # vim3d --check on every bundled scene
tests/record-demo.sh                                    # records scenes/record-demo and checks the frames
tests/export-no-window.sh                               # exports a scene with no window, no OpenGL, no screen
tests/docs.sh                                           # docs/commands.md and LEGACY-SPEC.md agree with the command table
tests/regression.sh OLD/vim3d src/vim3d                 # every scene records and exports byte for byte as OLD did
xvfb-run -a -s "-screen 0 1280x1024x24" tests/record-demo.sh   # the same on Linux with no screen
```

CI runs them on Ubuntu (recordings under Xvfb, the export with no screen), and the check on macOS, for
every pull request; the regression compares the pull request's vim3d with its base's.
