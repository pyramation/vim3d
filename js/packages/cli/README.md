# @vim3d/cli

The npm package `@vim3d/cli` provides the `vim3d-cli` executable for checking,
evaluating, rendering and viewing Spec 2 scenes:

```sh
npx --package @vim3d/cli vim3d-cli check path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frame 12
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frames 0:12 -o frames.json
npx --package @vim3d/cli vim3d-cli render path/to/scene.vim3d --t 0,0.25,0.5,1 --out shots
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d --blocks --tex caption.tex
```

`check` compiles the scene without evaluating frames and is silent on success.
`eval` writes one snapshot (frame 0 by default) or an array for the inclusive
`--frames START:END` range. JSON goes to stdout unless you pass `--output FILE`
(`-o FILE`). A range is written frame by frame only after all frames evaluate
successfully.

All commands accept `--fps FPS` (default 30) and `--frame-count COUNT` to
configure the clip length. Frames are zero-based and must be below the clip
length when set. Includes resolve relative to the including file; relative
channel asset paths resolve from the root scene's directory. Diagnostics go to
stderr and exit with a nonzero status.

## render

`render` captures a path-following camera at each `--t` value (normalized
distance from 0 to 1, in input order), writing 960 × 540 PNGs named
`shot-1.png`, `shot-2.png`, and so on under `--out`. It uses the scene's
`view camera` (or `Cam0` if unset); pass `--camera NAME` to override it.
Each progress value replaces that camera's authored progress expression
for the capture. The rest of the scene is evaluated at `--frame` (default 0).
It requires Chrome or Chromium and runs headlessly with software WebGL;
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
