# Rendering Vim3D scenes in Blender

Vim3D and Blender do different halves of the same job:

- **Vim3D is the scene language and its compiler.** A scene is plain text, one
  command a line, the same commands typed at the `:` prompt. Vim3D runs it and
  works out where everything is on every frame: curves, copies, paths, `ref`
  and `register` animations, `at` commands. It does that in about a second for a
  few hundred frames.
- **Blender is the renderer.** It lights what Vim3D worked out: HDRI studio
  light, soft shadows, reflections. It takes a second or more a frame on a GPU.

So: **animate in Vim3D, render once in Blender.** Tune everything that moves in
Vim3D, check the look on one Blender frame, then render the range once.
Blender's time buys the look, never the motion.

## How a scene gets to Blender

It happens in two steps, not as a stream:

1. **Vim3D exports the scene.** `export FILE.json FRAMES quit` (see
   [export.md](export.md)) steps the scene from frame 0 exactly as `record` does
   and writes, for every frame, each drawn object's triangles and colours, its
   matrix, every light and the camera. `vim3d --no-window` does this with no
   window or screen.
2. **The export becomes glTF, and Blender renders it.** The
   [Constructive Media Engine](https://github.com/constructive-io/media-engine)
   writes the export as a glTF binary (`.glb`) with the motion baked in as
   keyframes (frame N at N / fps seconds), lights as `KHR_lights_punctual`,
   and the camera. Blender, run with no window, imports it and renders each
   frame as a numbered PNG or EXR.

glTF is a standard, so the same file opens in anything that reads glTF
(three.js, game engines, other renderers).

## Running it

Install the engine and its Blender plugin, with Blender itself and a built
`vim3d` on the PATH:

```sh
pip install "constructive-media @ git+https://github.com/constructive-io/media-engine"
pip install "media-engine-blender @ git+https://github.com/constructive-io/media-engine-plugins#subdirectory=plugins/blender-render"
```

Then:

```sh
media draw scene.vim3d out/preview --frames 0-89 --video                      # Vim3D draws it: seconds
media draw scene.vim3d out/final   --frames 0-89 --video --renderer blender   # Blender renders it
media draw scene.vim3d out/one     --frames 45 --renderer blender             # one frame, to check the look
media visualize song.wav out/song.mp4 --scene scene.vim3d --renderer blender  # moved by a recording
```

Each job leaves `frames/frame_000000.png` …, named by frame number, so a frame
can be looked at on its own and a range can be split across machines.
`result.json` beside them says how long each frame took and what went wrong,
if anything. The engine checks the scene with `vim3d --check` first, so a
mistake fails with its line number instead of rendering wrong.

## Lighting it

Blender settings go in the engine's render setting. An HDRI (as
[Poly Haven](https://polyhaven.com/hdris)'s, free and CC0) gives real light and
reflections; turn the bridge's own lights down so the HDRI does the work:

```sh
export CONSTRUCTIVE_MEDIA_EXTRA_RENDER='{"vim3d": {"lux": 80},
  "blender": {"world": "brown_photostudio_02_2k.hdr", "world_strength": 1.4, "world_rotation": 120}}'
```

A scene's `view bgcolor` stays what the camera sees behind everything; the HDRI
lights the rest. Colours are screen colours in Vim3D, converted to light for
Blender, so a brand colour comes out as itself.

## What carries over, and what does not

| Vim3D | In Blender |
| --- | --- |
| cubes, spheres, grids, OBJ files, swept and copied geometry | meshes |
| `diffuse`, `ambient`, `emission`, `shininess` | a material: colour, glow, roughness |
| `copy … align`, children | a hierarchy of objects |
| lights, spot cones, their colours | lights (Vim3D's do not fade, so each is given the strength that lights the scene's middle) |
| the camera: `position`, `camera lookat`, `up`, `fovy`, `znear`, `zfar` | the camera |
| anything `register`, `ref`, `path`, `lookat` or `at` moves | keyframes on every frame |
| `view bgcolor` | the world's colour, seen by the camera |
| textures | not yet |
| light colours that change as it plays | by `KHR_animation_pointer`, which not every importer reads |
| an object added by `at` | not exported (export lists objects when it starts) |

Blender gets the result, not the recipe: change *copy along the curve* in the
scene and render again, rather than editing it in Blender.

## Example

The Constructive intro was made this way: the mark from
[`scenes/constructive.vim3d`](../cpp/scenes/constructive.vim3d) falling into place on
the hits of a sting, then CONSTRUCTIVE rising in the brand kit's cube alphabet,
tuned in Vim3D at a second a try and rendered once in Blender's Cycles at
1080p, 250 frames in ten minutes on an Apple M4 Max.
