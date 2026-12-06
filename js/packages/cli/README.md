# @vim3d/cli

The npm package `@vim3d/cli` provides the `vim3d-cli` executable for checking,
evaluating, rendering and viewing Spec 2 scenes:

```sh
npx --package @vim3d/cli vim3d-cli check path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frame 12
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frames 0:12 -o frames.json
npx --package @vim3d/cli vim3d-cli render path/to/scene.vim3d --t 0,0.25,0.5,1 --out shots
npx --package @vim3d/cli vim3d-cli render path/to/scene.vim3d --frames 0-240 --out frames
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d --blocks --tex caption.tex
```

`check` compiles the scene without evaluating frames and is silent on success.
`eval` writes one snapshot (frame 0 by default) or an array for the inclusive
`--frames START:END` range. JSON goes to stdout unless you pass `--output FILE`
(`-o FILE`). A range is written frame by frame only after all frames evaluate
successfully.

Scene commands accept `--fps FPS` (default 30) and `--frame-count COUNT` to
configure the clip length. Frames are zero-based and must be below the clip
length when set. Includes resolve relative to the including file; relative
channel asset paths resolve from the root scene's directory. Diagnostics go to
stderr and exit with a nonzero status.

## tile

```sh
vim3d-cli tile input.geojson --out ./tiles --origin 40,-75,0
```

Convert a local WGS84 GeoJSON FeatureCollection into a v1 tileset. Point
the loader at `tileset.json` in the new output directory. Features are
assigned whole to one leaf, with IDs and properties intact, and tile bounds
enclose their projected geometry. Overview tiles sample representative
features rather than repeating the full detail. Adjust `--max-features`
(500), `--max-positions` (50000), or `--max-depth` (16) to fit the input.
Coincident features or a single oversized feature that cannot fit the
limits fail rather than creating an oversized payload. Bounds cover input
geometry, not later styling such as extrusion or widened roads.

## render

`render` writes 960 × 540 PNGs under `--out` using the scene's `view camera`
(or `Cam0` if unset); pass `--camera NAME` to override it. Choose one mode:

- `--frames START-END[:STEP]` captures a sequence for video assembly. Frame
  numbers are zero-based and the end is inclusive. The step is a positive
  integer (default 1); for example, `--frames 0-4:2` evaluates the whole
  scene at frames 0, 2 and 4. Camera progress, lights and other animations
  all use the authored expressions at each frame's `$F`. Output is numbered
  in capture order: `shot-0001.png`, `shot-0002.png`, and so on.
- `--t PROGRESS,...` overrides the selected path-following camera's authored
  progress with normalized distances from 0 to 1, in input order. The
  whole scene uses the same `$F` for every capture: `--frame` (default 0).
  Filenames remain `shot-1.png`, `shot-2.png`, and so on.

If `--out` already contains any `shot-<digits>.png` files, `render` stops
before capturing. Choose a new directory or remove the old shots yourself.

Rendering requires Chrome or Chromium and runs headlessly with software WebGL;
pass `--browser PATH` if the executable is not named `google-chrome`.
Relative texture images load from the scene file's directory or its subdirectories.

## view

`view` serves the scene on `http://127.0.0.1:3000/` and opens it in your
browser. By default it plays in the Three.js viewer (space plays and pauses,
arrow keys step frames). `--blocks` renders it inside a Blocks page instead:
a `latex2js:Tex` caption above a `vim3d:Scene` block, with the latex2react and
@vim3d/react registry layers composed over the Blocks renderer, as in the
interactive-paper example. `--tex FILE` replaces the default caption with the
file's TeX. The page reloads when the scene, its includes or the TeX file
change.

Both modes have camera navigation: drag or Option-drag orbits; Shift-drag,
Option-Shift-drag, right-drag or a two-finger drag pans; Option-Cmd-drag, the
wheel or a pinch zooms; W/A/S/D fly, Q/E go down and up; F frames the scene
and R resets to the scene camera. Navigation keeps its view through playback and live
reloads. `--no-controls` turns it off.

Pass `--port PORT` (`0` picks a free port), `--host HOST`, `--no-open` to
skip opening a browser, and `--fps`/`--frame-count` as for `eval`. Press
Ctrl+C to stop the server.

### Streamed geometry in the Three.js viewer

```sh
vim3d-cli view scene.vim3d --builders ./builders.mjs
```

The trusted host module must be a self-contained ES module (bundle any
dependencies) that can load in both Node and the browser. Its default export
is an array of `{ type, props?, build }` registrations. For example, register
`type: 'geo:buildings'` with `props: [{ name: 'height', type: 'number' }]`
and a `build(tile, { origin, props })` function returning an
`Object3D` or a promise for one. In your scene, wire a `source:tiles`
node's `source` output to the builder's `source` input. The CLI uses the
registrations to compile the scene and the viewer uses the same registrations
to load its graph and build visible tiles. Reloading the scene aborts old
requests; restart the CLI after editing the builder module itself.
