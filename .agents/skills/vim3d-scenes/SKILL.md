---
name: vim3d-scenes
description: Author, edit and check Vim3D scenes (.vim3d), the plain-text 3D scene format of vi-style commands; animate them with channels, record frames, or export them for Blender.
---

# Use Vim3D

Read the [scene specification](https://github.com/pyramation/vim3d/blob/master/docs/SPEC.md)
before writing a scene. These examples use the native executable; follow the
[build guide](https://github.com/pyramation/vim3d/blob/master/docs/build.md)
and put `vim3d` on your PATH (or invoke it by absolute path). Installing the
skill does not install the executable or the example scenes.

For live GIS data, terrain, or a camera-scoped city app, use the companion
[`vim3d-city-gis`](https://github.com/pyramation/vim3d/blob/master/.agents/skills/vim3d-city-gis/SKILL.md)
skill and the JavaScript Spec 2 toolchain.

## Write a scene

1. **Start from an example** in [the upstream scenes directory](https://github.com/pyramation/vim3d/tree/master/scenes):
   [`constructive.vim3d`](https://github.com/pyramation/vim3d/blob/master/scenes/constructive.vim3d) (six cubes, a
   background colour, two lights and a camera) and
   [`record-demo`](https://github.com/pyramation/vim3d/blob/master/scenes/record-demo) are short and current. Name new
   files `*.vim3d`.
2. **One command a line, words split on spaces or tabs.** `# …` comments may
   follow a command; quote a path with spaces (`file "my models/ship.obj"`).
   What each command takes is in the [command reference](https://github.com/pyramation/vim3d/blob/master/docs/commands.md),
   made from the same table Vim3D runs and checks from.
3. **Create, name, set.** `add`, `file`, `load channel` and `begin draw … end`
   make the new thing current; `name` it at once, then set it. Use `s NAME`
   to go back to something. Names must be unique: a taken name is silently
   not given.
4. **Set up the camera by selecting `Cam0`:** `s Cam0`, `position`,
   `camera lookat`, `up`, `fovy 30`–`50`. Never `add cam` and name it `Cam0`.
5. **Know the sizes.** Y is up. A cube is 10 units from its corner at the
   origin; a sphere's radius is 10 unless given (`add sphere 4`). From a
   camera at negative z, positive x is on the left. `m` moves *by*,
   `position` puts *at*.
6. **Light it**: at least one `add light` with `diffuse 1 1 1 1` and
   `light atten 1 0 0`: lights fade with distance by default, and a scene
   lit from far off comes out dark. Give objects an `ambient` so their
   shadowed sides are not black.
7. **Animate with channels.** A channel is a file of `x y` rows, one a frame,
   repeating when the scene is longer. `register OBJ ty CH 1 SCALE OFFSET`
   *sets* a value each frame; `rx`/`ry`/`rz` *turn by how much the channel
   changed*. `path OBJ CURVE` moves one curve point a frame. `ref` makes one
   value follow another.
8. **Change things at a frame with `at`**: `at 90 s logo` then `at 90 diffuse 1 0 0 1`
   runs at frame 90 in a recording, an export and the window alike. Select in
   the `at` lines; add objects up front (an object added by `at` is not exported).
9. **Repeat, include and define in version 2** (`vim3d 2` as the first line):
   `repeat N` … `end` with `$i` (0, 1, …) in names and file names;
   `include FILE` from the including file's folder; and `define NAME PARAM …`
   … `end` for a command of your own, its lines put in place with each `$PARAM`
   filled in. No arithmetic: place repeated things with arguments, a channel
   each (`x$i.chan`), a curve, or `copy … align`. Keep a scene flat unless the
   repetition is real. For example
   ([`constructive-v2.vim3d`](https://github.com/pyramation/vim3d/blob/master/scenes/constructive-v2.vim3d)):

   ```
   define dropcube NAME X Y LAND
   add cube
   name $NAME
   compute
   m $X 400 0
   diffuse 1 1 1 1
   at $LAND s $NAME
   at $LAND position $X $Y 0
   end
   dropcube c1 -10 30 27
   ```
10. **Paths in a scene are read from where Vim3D starts**: run it from the
   scene's folder, or use absolute paths.

## Pictures on surfaces

Draw an outline, `extrude` it into a surface (or `poly close` it into a face), then
`poly texture S T` and `texture FILE`. PNG, JPG, HDR and the like load as they are;
TIFF, HEIC, WebP and AVIF load when `ffmpeg` (or a Mac's `sips`) is there to convert
them. A picture it cannot read shows as a checkerboard, with the reason printed.

## Run and check it

By default a mistake does nothing (an unknown command, a wrong argument count,
a missing name), so check every scene:

1. `vim3d --check scene.vim3d` from the folder the scene's paths are read
   from. It opens no window. Fix every `FILE:LINE: message` until it prints
   `fine`. Put `strict` as the first line of a scene you hand to someone else,
   so a run with a problem stops (exit 2) instead of drawing something wrong.
2. Make a fresh folder and end the scene with `record DIR 3 320 180 png`
   (PNG frames you can open; leave off `png` for PPM, which the media engine reads). Run it
   with a timeout (`timeout 60 vim3d scene.vim3d`). It draws off screen at
   any size, with no window showing; it needs a display for OpenGL (Xvfb on a
   Linux machine with none). An export does not: `vim3d --no-window scene.vim3d`. Exit 0 and three `frame00000N.png` files of the right size mean
   it ran.
3. **Open a frame and look**: the objects, the framing, the light. For motion,
   compare frames far apart.
4. For positions and names, end with `export out.json 3 quit` in place of
   `record` and read the JSON: every drawn object, and its matrix each frame.
5. Report the paths of what you made and anything you could not check.

When you change Vim3D itself, run `tests/check-scenes.sh` and `tests/record-demo.sh`
in the Vim3D checkout (see the [build guide](https://github.com/pyramation/vim3d/blob/master/docs/build.md#tests)).

## Animate here, render there

**Animate in Vim3D, render once in Blender.** Vim3D works out the motion
both ways. Drawn by Vim3D, it computes each frame and draws it in OpenGL: all
the frames of an 8 s intro in about a second. Rendered by Blender, Vim3D still
computes every frame (its `export`), the bridge bakes that motion into the
glTF as keyframes, and Blender only lights and renders frames it is handed:
about a second *a frame* on a GPU. Blender's time buys the look, never the
motion. So:

1. Tune everything that moves in Vim3D: timing, which beat a thing lands on,
   heights, paths, the camera. Each try is a second; look at a few frames.
2. Check the look on **one** Blender frame (`--frames 200`), small: light
   strength (`{"vim3d": {"lux": …}}`), colours, framing.
3. Render the whole range in Blender once, when the motion is settled.

Do not re-render a range in Blender to fix motion: the motion it shows is
exactly what the Vim3D preview showed.

## Render it well

See the [native Blender workflow](https://github.com/pyramation/vim3d/blob/master/docs/blender.md)
for how to install the optional media tools, light the scene, and run the
export. Vim3D is the quick preview. For final frames, the media engine
renders the same file with Blender, exporting it to glTF on the way:

```sh
media draw scene.vim3d out/preview --frames 0-89 --video                      # Vim3D, seconds
media draw scene.vim3d out/final --frames 0-89 --video --renderer blender     # Blender, Cycles
media visualize song.wav out/song.mp4 --scene scene.vim3d                     # moved by a recording
```

Under `media visualize` the scene gets the recording's channels by name
(`loudness`, `bass`, `mid`, `treble`, `onset`, `travel`) before its own lines.

For command spelling see the [cheat sheet](https://github.com/pyramation/vim3d/blob/master/docs/cheet-sheet.md);
for the interactive window see the [controls guide](https://github.com/pyramation/vim3d/blob/master/docs/basic-commands.md).
