# @vim3d/cli

Check, evaluate and view Spec 2 scenes:

```sh
npx --package @vim3d/cli vim3d-cli check path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frame 12
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frames 0:12 -o frames.json
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli view path/to/scene.vim3d --blocks --tex caption.tex
```

`check` compiles the scene without evaluating frames and is silent on success.
`eval` writes one snapshot (frame 0 by default) or an array for the inclusive
`--frames START:END` range. JSON goes to stdout unless you pass `--output FILE`
(`-o FILE`). A range is written frame by frame only after all frames evaluate
successfully.

Both commands accept `--fps FPS` (default 30) and `--frame-count COUNT` to
configure the clip length. Frames are zero-based and must be below the clip
length when set. Includes resolve relative to the including file; relative
channel asset paths resolve from the root scene's directory. Diagnostics go to
stderr and exit with a nonzero status.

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
