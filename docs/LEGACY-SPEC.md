# The Vim3D scene format, versions 1 and 2

For the new language and evaluator, see the [Vim3D 2.0 Specification](SPEC.md).

This is the reference for what a Vim3D scene file is and what each line of it
does. It describes the program as it behaves today. [Scene files and examples](scenes.md)
is the gentler introduction; this is what to check a scene against. The exact
syntax, for writing a reader in another language, is in [grammar.md](grammar.md),
with a conformance suite of the native engine's output.

The words **must**, **should** and **may** mean what they usually mean in a
specification. A *core* command is one this document defines and promises to
keep working; the others are listed at the end and may change.

## 1. Files

- A scene is a plain text file, ASCII or UTF-8, with LF or CRLF line endings. It
  **should** be named with the extension `.vim3d`. Files with no extension (as
  in `scenes/`) are read the same way.
- A scene is a list of commands, one per line. Lines have no fixed length limit.
- A line is split into words on **spaces and tabs**. A leading `:` (as typed in
  the window) is allowed and ignored; a colon anywhere else is part of a word.
- A word in **double quotes** may hold spaces: `file "my models/ship.obj"`.
- The first word is the command; the rest are its arguments. Arguments are
  numbers or names. Names **should not** contain spaces.
- A `#` that starts a word begins a **comment**, to the end of the line, whether
  it starts the line or follows a command: `diffuse 1 0 0 1   # red`. A `#`
  inside a word (`a#b`) is part of the word.
- Blank lines do nothing.
- Paths (to channels, OBJ files, textures, scenes) are read from the folder
  Vim3D was **started in**, not the scene's own folder. Run Vim3D from the
  scene's folder, or use absolute paths. (The Constructive Media Engine runs
  each scene from its own folder.)

### 1.1 Errors

By default a scene has no errors. A command that is not known does nothing. A
command with the wrong number of arguments, or naming an object that does not
exist, usually does nothing and leaves a message in the window's status line,
which an unattended run never shows. A scene can be wrong and still run.

**Strict mode** checks each line before it runs:

- `vim3d --check scene.vim3d` checks a whole scene and runs nothing that
  draws, records, exports or quits. No window opens. It prints
  `scene.vim3d: fine` and exits 0, or one line for each problem and exits 2.
- A line `strict` in a scene checks every line after it, for that run. A
  strict run with problems stops with exit 2 before it records, exports or
  draws anything.

Each problem is printed as `FILE:LINE: message`. Strict mode finds:

- a command that is not known (a misspelling);
- the wrong number of arguments, or a word where a number should be;
- a name that nothing has, where a name is needed (`s`, `register`, `ref`,
  `path`, `copy`, `lookat`, `children`, `sweep`), a `register` channel that is
  not a channel, and a value that cannot move (`register ball tz2 …`);
- `name` with a name already taken, or with nothing current;
- a command for the wrong kind of current object (`up` with no camera
  selected, `light …` with no light);
- a file that is not there (`load`, `load channel`, `file`, `texture`), a
  `record` folder that is not there, and a point between `begin` and `end`
  that is not one to three numbers;
- a `begin` with no `end`.

Commands outside the core (§11) are known, so they are not problems, but
their arguments are not checked.

### 1.2 Version 2: include, repeat and define

A file whose first line (after blank lines and comments) is `vim3d 2` is
version 2. Everything in version 1 holds, and three more things may be written.
A file with no version line, or with `vim3d 1`, is version 1, and reads exactly
as before: in it `include`, `repeat` and `define` are not commands (strict mode
says so).

Spec 2 ([SPEC.md](SPEC.md)) is a different language, run by `@vim3d/core`,
not by this reader. A line written in it is an error in every file and every
mode, reported as `FILE:LINE: … is Spec 2; this vim3d reads Spec 1: run Spec 2
scenes with @vim3d/core`: `expr`, `parent`, `add null`, a JSON `load channel`,
a `/obj` or `/ch` node path, a `ch()`, `chf()` or `cht()` read, or an expression
variable (`$F`, `$T`, `$FPS`, `$NFRAMES`, `$PI`, `$TAU`, `$E`) in an argument of
any command but a file one (`file`, `load`, `texture`, `record`, `export`,
`save`, `write`, `normalmap`). The line is dropped. Vim3D stops when it reads a
scene with one, at the start or at a `load`, before running any of that scene's
lines: it prints the problems and exits with status 2.

- **`include FILE`** runs the lines of FILE there, as if they were written in
  its place. FILE is read from the **including file's folder** (or as given,
  when it starts with `/`). The paths inside FILE's own commands are still read
  from where Vim3D started (§1). FILE is version 1 unless its own first line
  says `vim3d 2`. Includes may nest, 16 deep at most.
- **`repeat N`** … **`end`** runs the lines between them N times. In those
  lines `$i` is replaced by the count, from 0. A `begin` … `end` or another
  `repeat` … `end` inside is fine; each `end` closes the nearest open block.
  In a repeat inside a repeat, `$i` is the inner one's count.

```
vim3d 2
include lights.vim3d
repeat 3
add sphere 6
name ball$i
load channel x$i.chan
name x$i
register ball$i tx x$i 1 1 0
end
```

- **`define NAME PARAM …`** … **`end`** makes a command of its own: after it,
  a line `NAME arg …` is replaced by the lines between `define` and `end`, with
  each `$PARAM` replaced by its argument (an argument with spaces, quoted on the
  calling line, goes in quoted). It is text put in place, nothing more:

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

  makes a cube `c1` that waits out of sight and lands at (−10, 30) on frame 27.
  [`scenes/constructive-v2.vim3d`](../cpp/scenes/constructive-v2.vim3d) builds the
  Constructive mark with it, and draws frame for frame what
  `constructive.vim3d` draws.

  - A define is used after it is written, in its file and in the files after
    it, including the file that included it: put shared defines in a file and
    `include` it first.
  - One define may use another. One that uses itself, directly or through
    others, is refused, as is a call with the wrong number of arguments, a
    `NAME` that is already a command or a define, and a name that is not
    letters, digits and `_`. Strict mode reports each at its line.
  - `$i` inside a define is not the enclosing repeat's count: pass it in
    (`dropcube c$i …` on the repeated line).

There is nothing else: no variables, no arithmetic. `$i` is a word put into
the line (`ball$i`, `x$i.chan`), not a number to work with, so `m $i 0 0` moves
by 0, 1, 2 units. Place repeated things with channels, curves (`copy … align`)
or per-copy files, as above.

### 1.3 The command table

Every command, with what it takes and what it needs as the current object, is
in one table in the source, `cpp/src/Commands.cpp`. Vim3D runs each line from it,
strict mode checks each line against it, `help` lists it, and
[commands.md](commands.md) is made from it (`./cpp/src/vim3d --commands`), so they
always agree. Arguments are checked as real numbers: `m 1 2 x` is a problem,
where without strict mode `x` would quietly count as 0.

Reading a scene is two passes. First it is **expanded**: included files are
read in, repeats unrolled, defines put in place, and each line keeps the file
and line it was written on. Then the lines **run**, one by one, in order. A problem is always reported
at the file and line it was written on, even inside a repeat or an include.

## 2. How a scene runs

1. Vim3D opens its window and makes the default camera, `Cam0`.
2. The scene's commands run once, top to bottom, in order. Each acts on the
   scene as the commands before it left it.
3. Then time runs. Each frame, every animation (§7) is applied, then the frame
   is drawn. Interactively a frame is a tick of a 30-a-second clock.
   `record` and `export` (§8) step frame by frame from time 0 instead, as fast
   as they can, so a frame number always means the same moment.

## 3. The current object

Most commands act on **the current object**:

- `add`, `file`, `load channel` and `begin` … `end` make the thing they
  create the current object.
- `s NAME` (or `select NAME`) makes the object called `NAME` current.
- Nothing else changes it.

So a scene is a run of *create, name, set*:

```
add sphere 4
name ball
m 0 4 0
diffuse 0.2 0.5 1 1
```

Commands that take names (`s`, `register`, `ref`, `path`, `lookat`, `copy`,
`sweep`) find objects by name, wherever they are in the file. The camera
commands `fovy`, `znear` and `zfar` act on the camera being looked through,
which is `Cam0` unless a scene changes it, whatever is current.

## 4. Names

- `name NAME` names the current object. Names **must** be unique: naming a
  second object with a name already taken does nothing, and the object keeps
  its own name.
- Objects that are never named get names of their own (`Geo3`, `Chan0`, …),
  which a scene **should not** rely on.
- The default camera is `Cam0`. To set it up, select it: `s Cam0`. Do not
  `add cam` and name it `Cam0`; that makes a second camera, which keeps its
  own name.
- Name an object straight after it is made, before anything refers to it.

## 5. Space

### Coordinate system and units

Vim3D uses a **right-handed, Y-up** coordinate system. Distances and dimensions
are in scene units, with **1 scene unit = 1 meter**. For geographic alignment,
**+X is east, +Y is up, and −Z is north** (so +Z is south).
Rotations and camera field of view are specified in degrees.
See also [geographic alignment in the Vim3D 2.0 specification](SPEC.md#coordinate-system-and-units).

- From a camera at negative z looking toward positive z, positive x is on the
  **left** of the picture.
- Every object has a 4×4 matrix (its position, turn and size) relative to its
  parent; a top-level object's parent is the world.

| Primitive | Made by | Size and place |
| --- | --- | --- |
| cube | `add cube` | 10 units on a side, from its corner at the origin to (10, 10, 10) |
| sphere | `add sphere [R]` or `add sphere [W H]` | radius 10 unless given, centred on the origin |
| grid | `add grid N`, `add grid NX NZ SIZE [TX TZ]` | a flat grid in x and z, N divisions of SIZE units (10 when not given) |
| empty | `add geo` | nothing drawn; a parent, a path follower, or a target to look at |
| light | `add light` | a point light at the origin |
| camera | `add cam` | another camera (rarely needed: set up `Cam0` instead) |

### 5.1 Placing and turning

| Command | Does |
| --- | --- |
| `m X Y Z` (`translate`, `mv`) | moves the current object **by** (X, Y, Z); a camera's eye and focus move together |
| `position X Y Z` | puts the current object **at** (X, Y, Z); for a camera, its eye |
| `rotate DEG X Y Z` | turns the current object or light DEG degrees about the axis (X, Y, Z) through its own origin |
| `scale X Y Z` | stretches the current object along its own axes, turned or not; its lighting is not changed |
| `matrix M0 … M15` | sets the whole matrix, 16 numbers column by column |

## 6. What things look like

### 6.1 Materials

On the current object, each colour four numbers from 0 to 1 (red, green, blue,
alpha):

| Command | Sets |
| --- | --- |
| `diffuse R G B A` | its colour under light |
| `ambient R G B A` | its colour in shadow |
| `specular R G B A` | the colour of its highlight |
| `emission R G B A` | light it gives off itself |
| `shininess S` | how tight the highlight is, 0 to 128 |
| `texture FILE` | a picture laid on it, for geometry with texture coordinates (`poly texture`): PNG, JPG, PPM, BMP, TGA, GIF, HDR, PSD, PIC and PNM as they are, and anything `ffmpeg` (or, on a Mac, `sips`) can read, such as TIFF, HEIC, WebP and AVIF, by way of a PNG |
| `compute` | works out its normals, one to a face (`compute smooth` blends them across corners) |

### 6.2 Lights

A light's `diffuse`, `ambient` and `specular` are the colours it gives.
A new light is white (`diffuse 1 1 1 1`, `specular 1 1 1 1`, `ambient 0.1 0.1 0.1 0.1`).
A light **fades with distance** unless told not to: at d units it gives
1 / (1 + 0.1 d) of its strength (`constant 1`, `linear 0.1`, `quadratic 0`), so a
light 100 units off gives about a ninth. A scene lit from far away, as most
scenes framed from a distance are, should say `light atten 1 0 0`: full
strength at any distance.

| Command | Does |
| --- | --- |
| `light point`, `light dir`, `light spot` | makes it a point, directional or spot light (a spot shining along (−1, −1, 0)) |
| `light spot X Y Z` | makes it a spot light, shining along (X, Y, Z) |
| `light cutoff DEG` | a spot light's cone, half-angle in degrees |
| `light ltype N` | 0 directional (from its position toward the origin), 1 point, 2 spot |
| `light atten C L Q` | how it fades: constant, linear, quadratic |
| `light constant C`, `light linear L`, `light quadratic Q` | one of those |

### 6.3 The camera

The default camera `Cam0` starts at (−16, 10, −16), looking at (0, 1, 0)
with +Y up. Select it first (`s Cam0`), then:

| Command | Does |
| --- | --- |
| `position X Y Z` | where the eye is |
| `camera lookat X Y Z` | the point it looks at |
| `up X Y Z` | which way is up in the picture |
| `fovy DEG` | how tall the view is, in degrees (default 90: wide; 30 to 50 looks natural) |
| `znear N`, `zfar N` | near and far clipping distances (defaults 0.1 and 500 meters) |

### 6.4 The picture

| Command | Does |
| --- | --- |
| `view bgcolor R G B` | the background colour |
| `display none` | draws only the scene (no grid, axes or terminal), as `record` does |

## 7. Shape and motion

### 7.1 Curves and shapes from curves

```
begin draw
0 0 0
10 5 0
20 0 0
end
name arc
bezier 30
```

Between `begin draw` and `end`, each line is a point: `X Y Z`, or `X Z` (y
0), or a single `Y` (x counting up). Then on the current curve:

| Command | Does |
| --- | --- |
| `bezier N`, `bezier2 N`, `bspline N` | smooths it, N points a span |
| `extrude X Y Z` | pulls it into a surface along (X, Y, Z) |
| `extrude FACE X Y Z` | pulls one face (by number) out along (X, Y, Z) |
| `revolve DEG X Y Z` | turns it into a surface of revolution |
| `sweep CROSS [hallway] [onpath]` | sweeps the curve named CROSS along the current one |
| `copy THING` | a new object that shares THING's geometry (not a separate copy of it); it becomes current |
| `copy THING CURVE [align] [geo]` | puts a copy of THING at every point of CURVE; `align` turns each copy along the curve, `geo` copies the whole object rather than its polygons. The copies are children of a new object, which is current |
| `children lookat NAME` | each child of the current object turns to face NAME, every frame |
| `file FILE.obj` | reads geometry from an OBJ file (with its MTL materials) |

### 7.2 Time and channels

A **channel** is a list of numbers, one a frame. It is a text file with two
numbers a line, `x y`; only the `y` values are used, in the order they are
written. It **must** have at least one line.

```
load channel ramp.chan
name ramp
```

Frame numbers start at 0. At frame `t`, an animation reads row
`(freq × t + shift) mod length`: a channel shorter than the scene **repeats**.

### 7.3 Animations

All of these are set up once and then act every frame, from frame `START` to
frame `END` when those are given (from the start, for ever, when not).

**`register OBJECT PARAM CHANNEL [FREQ SCALE OFFSET SHIFT START END]`**
drives one of OBJECT's values with CHANNEL. Defaults: FREQ 1, SCALE 1,
OFFSET 0, SHIFT 0.

- For `tx ty tz` (where it is), the colours `diffr diffg diffb diffa`,
  `specr …`, `ambr …`, and `shine`, the value **is** `SCALE × row + OFFSET`
  every frame. So `register ball ty bass 1 16 2` holds the ball's height
  between 2 and 18. (`tx`, `ty`, `tz` on a camera move its eye.)
- For `rx ry rz` (turning), each frame turns OBJECT about its own axis by
  `SCALE × (row before − row now)` degrees: the channel says **how far round
  it has gone**, and a steady climb makes a steady spin.

**`ref REF REFPARAM TARGET PARAM [FREQ SCALE OFFSET SHIFT START END]`**
(`reference`) makes TARGET's PARAM follow REF's REFPARAM:
`target = SCALE × ref + OFFSET` every frame. `ref l0 tx l0 diffr 10 0.0039 0`
makes a light redder the further it goes along x.

**`path TARGET CURVE [DX DY DZ FREQ SHIFT START END]`** moves TARGET along the
points of CURVE, **one point a frame** (times FREQ), offset by (DX, DY, DZ),
and round again at the end. A curve smoothed to 30 points goes round once a
second.

**`lookat OBJECT TARGET`** turns OBJECT to face TARGET every frame.

### 7.4 At a frame

**`at FRAME COMMAND …`** runs COMMAND when the frame clock reaches FRAME, the
same in `record`, in `export` and when the scene plays in the window. Commands
for the same frame run in the order they were written, before that frame's
animations are applied, so the frame drawn shows them.

```
at 10 s ball
at 10 diffuse 1 0.2 0.1 1
at 20 m 12 0 0
```

- What is current when an `at` command runs is whatever the commands before it
  left, so select first (`at 10 s ball`) rather than relying on the line
  before the `at`.
- Strict mode checks the command when the `at` line is read: it must be a
  command, with the right arguments, naming things that already exist.
  `at`, `strict`, `record` and `export` cannot be timed.
- `export` lists the objects there are when it starts, so an object an `at`
  command adds later is drawn by `record` but not exported. Change existing
  objects with `at`; add them up front, out of sight, if they appear later.

## 8. Unattended runs

These are the last line of a scene that is to be run without a person.

| Command | Does |
| --- | --- |
| `record DIR FRAMES [W H [png]]` | plays the scene from frame 0 and writes each frame to `DIR/frame000000.ppm` … (`.png` with `png`), drawing only the scene, then quits. DIR **must** exist. Draws off screen at W × H whatever the screen's size. See [recording](recording.md) |
| `export FILE.json [FRAMES] [quit]` | writes the scene as it is drawn, frame by frame, for another renderer. See [export](export.md) and [rendering in Blender](blender.md) |
| `quit` | closes the window, and Vim3D with it |

`record` draws off screen, at the size asked for whatever the screen's, with the
window hidden; it needs OpenGL and so a display (on Linux with none, Xvfb).
`export` needs neither: `vim3d --no-window scene` runs a scene's commands with no
window and no OpenGL, for exporting on a server. Such a run cannot `record`.

## 9. Checking a scene

1. `vim3d --check scene.vim3d` (§1.1). Fix every problem it prints.
   `vim3d --expand scene.vim3d` prints the lines that run once `include`,
   `repeat` and `define` are expanded ([grammar](grammar.md) §4).
2. Record a few frames small (`record out 3 320 180`) and look at one. Look
   for the objects, the camera's framing and the light.
3. For motion, look at frames apart from each other, and check that they
   differ where they should.
4. `export out.json 3 quit` lists every object that is drawn, with its
   position each frame. Check names and positions there rather than by eye.

## 10. Known behaviour to work around

- **Lights fade** (§6.2). A scene that looks dark is most often lit from too
  far: give its lights `light atten 1 0 0`.
- **Turning is relative** (§7.3): `rx`, `ry` and `rz` follow how a channel
  *changes*, not its value. To hold an angle, keep the channel still.
- **A channel repeats** when the scene is longer than it.
- **Paths are read from where Vim3D started** (§1), so a scene that works from
  one folder may load nothing from another.

## 10.1 Other names

Some commands have shorter names, which mean exactly the same: `q` for `quit`,
`m` and `mv` for `translate`, `s` for `select`, `l` for `light`, `cp` for `copy`,
`reg` for `register`, `ref` for `reference`, `cam` for `camera`, `disp` for
`display`, `time` for `timeline`, `open` and `o` for `file`, `refl` for
`reflection`, and `zNear` and `zFar` for `znear` and `zfar`. The full list,
with what each takes, is [commands.md](commands.md).

## 11. Commands outside the core

These exist and work interactively, but are not part of the format a scene
should be written in. They may change, or need the window:

`Vexplore`, `Sexplore`, `view model`, `view channel`, `draw`, `clear`,
`clearall`, `delete`, `help`, `h`, `list`, `ls`, `minfo`, `pinfo`, `history`,
`hinfo`, `tree`, `save`, `write`, `load SCENE`, `open`/`o` (use
`file`), `render`, `raytrace`, `timeline`, `time`, `display` (but `display
none`), `disp`, `geo`, `poly`, `convert`, `eval`, `testing`, `cloth`,
`channel EXPR`, `chan`, `c`, `normalmap`, `invertNormals`, `reflection`,
`refl`, `refraction`, `server`, `connect`, `send`, `obj`, `object`, `cam`
with a view name.

## 12. A worked example: the Constructive mark

The [Constructive](https://github.com/constructive-io/brand-kit) mark is a C made of six unit
cubes: the brand kit's `MARK_GRID`, rows top to bottom.

```
0 1 1
1 0 0
1 0 0
0 1 1
```

A filled cell at row `r`, column `c` is a cube at `x = −10 c`, `y = 10 (3 − r)`.
Negative x puts the C's back on the left, seen from in front (§5). The
camera sits up and to the side, toward the brand's isometric diagonal.
See [`scenes/constructive.vim3d`](../cpp/scenes/constructive.vim3d):

```
# The Constructive mark: six cubes, the brand kit's MARK_GRID.
view bgcolor 0.004 0.631 1.0

add cube
name c1
m -10 30 0
diffuse 1 1 1 1
# … one block like this for each filled cell …

add light
name key
m -60 90 -80
light atten 1 0 0

s Cam0
fovy 30
position 70 75 -110
camera lookat -5 20 5
up 0 1 0
```

To build it cube by cube on the beats of a recording, give each cube a
channel that holds it out of sight, then drops it to its place on a beat, and
register it: `register c1 ty drop1 1 1 0`. That is how the Constructive Media
Engine's examples animate the mark to music.

## 13. Versions

This document describes versions 1 and 2 of the format (§1.2), and strict mode (§1.1).

An `end` with nothing open used to cook whatever was current as geometry, and
crashed when that was a camera or a light. It now does nothing (strict mode
reports it).

Since the command table (§1.3), lines are read more simply: tabs are spaces, CRLF
line endings are fine, `"quotes"` hold spaces, a `#` starting a word anywhere is a
comment, and only a leading `:` is dropped (a colon inside a line used to split
words too). No bundled scene relied on the old way: every one records and exports
byte for byte as before (`cpp/tests/regression.sh`).

Textures were read only from PPM, with red and blue swapped and the picture
shifted by a header line it skipped; they are now read by stb_image, in their
own colours. Scenes with PPM textures (`wolf`) now show them as they are.

Before the lighting fixes, the `cube` primitive drew three of its faces lit from
inside (they now face out), `scale` changed how brightly an object was lit, and
`scale` on a turned object stretched it along the world's axes. Scenes that
relied on any of those now look as they were meant to.

Scenes saved by Vim3D before strict mode wrote `zNear` and `zFar`; both are
read as `znear` and `zfar`. `save` now writes those, and selects `Cam0`
(`s Cam0`) rather than making a second camera with that name.
