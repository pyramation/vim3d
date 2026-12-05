# @vim3d/cli

Check Spec 2 scenes and evaluate renderer-independent JSON snapshots:

```sh
npx --package @vim3d/cli vim3d-cli check path/to/scene.vim3d
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frame 12
npx --package @vim3d/cli vim3d-cli eval path/to/scene.vim3d --frames 0:12 -o frames.json
```

`check` compiles the scene without evaluating frames and is silent on success.
`eval` writes one snapshot (frame 0 by default) or an array for the inclusive
`--frames START:END` range. JSON goes to stdout unless you pass `--output FILE`
(`-o FILE`). Ranges are streamed. An output file is replaced only after the
whole range succeeds; if evaluation fails midway on stdout, discard the
incomplete output.

Both commands accept `--fps FPS` (default 30) and `--frame-count COUNT` to
configure the clip length. Frames are zero-based and must be below the clip
length when set. Includes resolve relative to the including file; relative
channel asset paths resolve from the root scene's directory. Diagnostics go to
stderr and exit with a nonzero status.
