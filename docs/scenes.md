# Scene files and examples

This is the introduction. [LEGACY-SPEC.md](LEGACY-SPEC.md) is the full definition of the format.

A file that starts with `vim3d 2` may also `include` other files, `repeat` lines and
`define` commands of its own (LEGACY-SPEC.md §1.2).

A scene file is plain text containing Vim3D commands, evaluated in order. It
does not require an extension or a header. Use one command per line, separate
arguments with spaces, and omit the interactive `:` prefix. Prefer LF line
endings. Lines have no fixed length limit. Paths and
names are not shell-quoted; use names without whitespace or colons. Blank
lines and standalone `#` notes are fine between commands; do not put comments
inside point blocks or after command arguments.

Check a scene with `./src/vim3d --check path/to/scene`: it prints each problem as
`FILE:LINE: message`, or `fine`, and opens no window. A `strict` line in a
scene makes a run with a problem stop before drawing. See [LEGACY-SPEC.md §1.1](LEGACY-SPEC.md#11-errors).

Launch with `./src/vim3d path/to/scene` or use `load path/to/scene` inside an
open session to run commands against the current scene. Run from `cpp/`
for all bundled asset paths. Give objects explicit unique names before
using them in later commands; most transforms and material commands act on
the current object, so use `select <name>` when changing targets.

For example:

```text
add sphere 4
name ball
translate 0 4 0
diffuse 0.2 0.5 1 1
add light
translate 10 15 10
```

To script a curve instead of clicking points, wrap coordinates in
`begin draw` and `end`, as in [`scenes/tutorial`](../cpp/scenes/tutorial). Each
three-value row is an `x y z` point. Apply `bspline 5`, `bezier 5`, or
`bezier2 5` afterward to interpolate the curve.

## Assets and animation

- `file objects/sphere.obj` imports geometry from an OBJ file; `open` and `o`
  are aliases. `texture textures/stone.ppm` applies a picture (PNG, JPG, PPM and others) to the
  current geometry.
- `load channel Channels/zeroToOne.chan` reads a channel. Use plain text with
  two numbers per line (`x y`), no header, and at least one sample. When
  animating, Vim3D uses the row order and the `y` values, not the `x` column
  as timestamps.
- `name ramp` names the channel you just loaded.
  `register ball tx ramp 1 20 -10` drives the ball's X position with the
  channel. The optional values shown are the sampling rate in rows per frame,
  value multiplier, and value offset, respectively. At rate 1, frame 0 reads
  row 0, frame 1 reads row 1, and sampling wraps at the end of the channel.
  See the [cheat sheet](cheet-sheet.md) for the full signature.

## Bundled examples

Run any of these with `./src/vim3d scenes/<name>` from `cpp/`:

| Scene | What to look for |
| --- | --- |
| [`constructive.vim3d`](../cpp/scenes/constructive.vim3d) | The Constructive mark: six cubes from the brand kit's grid, a background colour, two lights and a camera. |
| [`constructive-v2.vim3d`](../cpp/scenes/constructive-v2.vim3d) | The same mark in version 2, each cube made by a `define`d `dropcube` command that can land it on a chosen frame. |
| [`tutorial`](../cpp/scenes/tutorial) | Scripted points, spline interpolation, extrusion, and copies along a curve. |
| [`animate`](../cpp/scenes/animate) | Channels driving geometry, camera motion, and light properties. |
| [`demoday`](../cpp/scenes/demoday) | A larger scene with OBJ assets, multiple cameras, and a channel. |
| [`wolf`](../cpp/scenes/wolf) | Textures from `textures/`. |
| [`record-demo`](../cpp/scenes/record-demo) | A lit sphere moving across the frame. This scene exits on its own; [create its output directory before launching it](recording.md#run-the-example). |

Some older scenes are historical examples rather than standalone demos.
`bscene` and `demoday2`, for example, reference assets under
`objects/buildings/` and `images/tex/` that are not included.
