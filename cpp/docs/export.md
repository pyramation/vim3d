# Export a scene for another renderer

`export <file.json> [<frames>] [quit]` writes the scene as it is drawn, so another
program can render it. The Constructive Media Engine reads it, writes a glTF
(`.glb`), and hands that to Blender for final frames; Vim3D stays the quick preview.

```
export out/scene.json 300 quit
```

What is written:

- **nodes**: every object that is drawn (templates are left out), each with its
  parent, and either a `mesh` or a `light`;
- **mesh**: the object's polygons as triangles, in the object's own space, one part
  for each material, each with `diffuse`, `specular`, `emission`, `shininess`,
  `positions` and `normals` (three numbers for each corner);
- **light**: `type` (`point`, `spot` or `directional`), `cutoff`, `direction`
  and `ambient`;
- **camera**: its `name`, `znear` and `zfar`;
- **samples**, one for each frame: every node's `matrices` (relative to its parent),
  every light's and object's `colors`, and the camera's `eye`, `focus`, `up` and
  `fovy`;
- **background**: the clear colour.

Frames are stepped from time 0 exactly as `record` steps them, so frame N of an
export is frame N of a recording. Matrices are 16 numbers, column by column, as
OpenGL takes them. With `quit` it exits once the file is written (status 0, or 1 when
the file cannot be written), for use as the last line of a scene file.

Exporting needs no OpenGL. `vim3d --no-window scene` runs a scene's commands with
no window, no OpenGL and no display at all, so an export runs on a server or in CI
with nothing else installed. From `cpp/`:

```
./src/vim3d --no-window scene-ending-in-export.vim3d
```

A scene run with `--no-window` cannot `record` (it stops with exit 2), and exits 0
at its end if nothing quit it first.
