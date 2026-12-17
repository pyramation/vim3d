# @vim3d/cli

## Photo-to-scene prototype

### Terrain and simulated beams

Add `--terrain 'https://example.com/terrarium/{z}/{x}/{y}.png'` to stream
Terrarium XYZ tiles for the view. The command samples only intersecting tiles
at zoom 12 (at most 24), builds a heightfield, and raises building
footprints to match where the DEM covers them. Footprints without any
covered vertices are omitted. DEM heights are relative to the DEM sample at the EXIF
location, not converted from a vertical datum to WGS84 ellipsoid heights.

With `--beam-origin lat,lon,height` (height in metres above the DEM) and
`--beam-target lat,lon`, the photo command stages a simulation.
`--beam-clearance` sets the vertical gap **at the target**, in metres
(default 152.4 m / 500 ft). The centerline angles toward that height;
intermediate terrain and buildings do not change the angle. Use
`--beam-mask x1,y1,x2,y2,x3,y3,...` to select baked-in light in the photo
with a polygon in normalized displayed image coordinates. The renderer
retouches saturated pixels in that area at runtime; occluded textures and
unmapped foreground details cannot be recovered from the photo.

For coordinates starting with a negative latitude, join the flag and value
with `=`: for example, `--beam-origin=-37.81,144.96,3` and
`--beam-target=-37.82,144.97`. Use the same form for `--wide-landmark`.

The four captures show the photo projection with simulated beams hidden, the
same view with beams, an oblique terrain view, and a side-elevation chart.
The terrain view exaggerates the beam width and brightness for visibility
without changing the simulated path or the photo-pose captures. Use
`--beam-target-label "Summit name"` to mark the target in that view and
`--wide-landmark lat,lon,label` to identify another place in the frame.
Approximate input coordinates, DEM resolution, missing obstacles, and the
centerline approximation make this an illustration, not a field measurement
or a plan for operating lasers.

Each authored ray is inspected against the DEM and modeled building footprints
and the CLI reports sampled hits and gaps. In the beam-on and wide views,
solid red markers denote sampled hits; outlined markers denote the nearest
positive sampled gap under 10 m for a ray. Use the renderer-independent
`aimForClearance` and `inspectBeam` exports of `@vim3d/core` for other scenes.

### Basic photo reconstruction

Recreate the view from a geotagged photo as a ground plane and extruded
building footprints. Supply an HTTP(S) building source that supports byte
ranges and run with Chrome installed:

```sh
vim3d-cli photo input.jpg \
  --source https://example.com/data/buildings.pmtiles --out preview
```

The output directory contains a reusable Vim3D massing scene with the refined
camera (`photo.vim3d`) and three PNGs:

- `shot-1.png`: the photo projected onto the geometry from the refined pose.
- `shot-2.png`: the same projection viewed from a camera moved sideways and up.
- `shot-3.png`: the source photo and refined render side by side, with the
  detected photo skyline in cyan and the rendered silhouette in yellow.

The projection is applied by the Three.js renderer, not stored in the scene.
Surfaces outside the photo frustum or occluded in its depth map use flat
colors. The scene contains the photo's coordinates, and the PNGs contain
photo pixels; only share them where appropriate. The source image stays local.

The camera uses EXIF GPS latitude/longitude, true-north image direction, image
dimensions/orientation and 35 mm-equivalent focal length. Altitude, if present,
anchors the world origin beneath the 1.6 m eye; no terrain or vertical datum
conversion is available. The lens is approximated as rectilinear. A
coarse-to-fine search compares the detected sky boundary to building silhouettes
rendered from candidate poses. It searches heading within 30° of true-north
EXIF (or all headings if missing), pitch within 20° of level, and horizontal
offsets within the reported GPS error, capped at 20 m. The command prints the
refined pose, offset, and silhouette score. `--heading` and `--pitch` lock
those axes; roll is not inferred. Alignment can be unreliable where the
skyline is obscured or inaccurate. Objects missing from the map do not gain
3D geometry, and may appear painted on visible surfaces.

The photo and moved-camera frusta across the pose search are enclosed in a
geographic bounding box (400 m forward depth per view by default, adjustable
with `--range`). The readers in
`@vim3d/tiles` use a FlatGeobuf packed R-tree or a PMTiles quadtree/zoom
directory and HTTP range requests; they never download the entire archive.
PMTiles reads only the overlapping tiles at `--zoom` (default 15, reduced when
needed to fit the tile budget and clamped by the archive), decoding
`building,building_part` layers by default. If the combined query exceeds
the budget even at the archive's lowest available zoom, the command retries
with photo-only bounds and warns that the moved view may omit buildings.
FlatGeobuf
must be indexed and in WGS84. Tile requests are tile-granular; the prototype
filters candidate polygons by bounds, retaining the search envelope so the
moved camera has geometry beyond the photo frustum. Overlapping fragments with
the same source ID are unioned before extrusion. Footprints use the
`height` and `min_height` properties in metres; use `--height-field` for a
different top-height property. Missing heights fall back to 3 m per mapped
floor or 9 m.

For an interactive viewer, PMTiles zooms offer discrete detail levels;
for 3D Tiles, `geometricError` and screen-space error provide the equivalent
refinement criterion. The prototype selects one detail level for one photo;
it does not load 3D Tiles or implement interactive refinement.

## Scene commands

Use `vim3d-cli` from the npm package `@vim3d/cli` to check, evaluate, render
and view Vim3D scenes:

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

`render` writes PNGs, 960 × 540 or the `--size WIDTHxHEIGHT` given, under `--out` using the scene's `view camera`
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

### A project's own asset packages

```sh
vim3d-cli check scene.vim3d --use ./crates.mjs
vim3d-cli view scene.vim3d --use ./crates.mjs
vim3d-cli render scene.vim3d --use ./crates.mjs --frames 0-0 --out out
```

`--use <module.mjs>` adds node types of your own to `check`, `eval`, `render` and `view`, over the asset
packages the tool has built in. Give it more than once for more than one package; they are laid one over the
other in the order given.

The module's default export is a function `(base, tools) => contexts`. `base` is the contexts there are, and
`tools` is `{ core, kit }`: `@vim3d/core` and [`@vim3d/kit`](../kit/README.md), which every asset package is
written with. Because the module is given them, it imports nothing, and the same file runs in the tool and
in the browser:

```js
export default function crates(base, { kit }) {
  const { made, partNodeTypes, setUp, withNodes } = kit;
  const kinds = { small: { about: 'A small crate.', numbers: { size: 0.4 } } };
  const colors = { color: '#9a7b4f' };
  return withNodes(base, partNodeTypes([{
    type: 'geo:crate', group: 'boxes', about: 'A wooden crate.', kinds, colors,
    make: (props, node) => {
      const { read, tone, mesh } = setUp(props, node, kinds, colors, 'invalid-crate');
      const size = read('size', 0.1, 5);
      mesh.box([-size / 2, 0, -size / 2], [size / 2, size, size / 2], tone('color'));
      return { geometry: made(mesh) };
    },
  }]));
}
```

While `view` is open, saving the module draws the scene again with it. A module that cannot be read, or that
adds a node type that is already there, is reported where the picture would be. The module is code and runs
with your permissions: use only ones you trust. The tool never loads one that was not named on its command
line. `--use` needs the Three.js viewer (not `--blocks`). [`starter/own`](../../starter/own) is a worked example.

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
