# Vim3D Specification

This specification defines frame evaluation, contexts, expressions, and the
node graph for `@vim3d/core` and `@vim3d/threejs`.

## Coordinate system and units

Vim3D uses a **right-handed, Y-up** coordinate system, with **1 scene unit = 1 meter**.
In the local geographic frame defined by [`world origin`](#world),
**+X is east, +Y is up, and −Z is north** (so +Z is south).
Rotations and camera field of view are specified in degrees;
[expression trigonometry](#3-expressions) uses radians.
Viewed from a camera at negative Z looking toward positive Z, positive X
appears on the left.

## Scene files

A scene is a UTF-8 text file, conventionally named with the `.vim3d`
extension. Write one command per line, with its operands separated by spaces
or tabs. LF and CRLF line endings are accepted. Blank lines are ignored, and
a leading colon is optional. A double-quoted word can contain spaces, for
example `include "shared lights.vim3d"`. A `#` at the start of a word begins
a comment to the end of the line; a `#` within a word or quoted operand is literal.

### Text expansion

Expansion happens before compilation. No header is required.

- `include FILE` inserts FILE's lines at that point in the same scene scope.
  Relative include paths are resolved from the file containing the directive.
  This is textual inclusion, not a [namespaced scene import](#scene-imports).
- `repeat N` … `end` expands a block a nonnegative integer number of times.
  Each `$i` in its lines is replaced with the zero-based iteration index
  (for example, `name ball$i`). Nested repeats use the innermost index
  inside the inner block. Each `end` closes the nearest open block.
- `define NAME PARAM …` … `end` defines a macro. A subsequent line
  `NAME ARG …` substitutes the arguments for `$PARAM` occurrences in the
  body. Arguments containing spaces are kept together. Definitions are
  available after declaration, including to the file that included them.
  Macro and parameter names use ASCII letters, digits and underscores.
  Duplicate definitions, reserved names, duplicate parameters, wrong
  argument counts and recursive calls are errors. To use a repeat index
  inside a macro, pass it as an argument.

For example, the following makes three spheres named `ball0` through
`ball2`. Substitution is textual, not an arithmetic expression.

```text
define ball NAME X
add sphere 0.4
name $NAME
position $X 0 0
end

repeat 3
ball ball$i $i
end
```

Expanded commands retain their source file and line for diagnostics.
`vim3d-cli check scene.vim3d` compiles a scene without rendering it and
reports source locations and diagnostic codes on failure. Frame evaluation
can report additional errors for values only known at runtime.

## 1. Contexts and names

**`/obj`** is a network of scene objects: geometry, cameras,
lights, beams, nulls (empty transforms), and curves. Adding a camera after a sphere
does not attach it to the sphere. Selection and source order are conveniences
for authoring, not graph edges. Parenting, constraints, and parameter reads
are explicit relationships. In text, `parent CHILD PARENT` sets a transform
parent; `parent CHILD /obj` removes it. An empty `add geo` may be used as a
null; `add null` creates one explicitly.

**`/ch`** is the network of time-varying numeric channels. A channel node may
provide one or more named scalar output ports: file samples, procedural
signals, math or filter results, or audio features.
`load channel FILE` reads a `.chan` file with one port, `value`, or a
`.json` file with the named ports defined in §5. It makes the channel
node current for `name`; its values are not object parameters.
`add channel` creates a channel with one port, `value`, which must be
driven by `expr`. **`/sim`**
is reserved for future dynamic, potentially stateful systems; it does not
define a simulator or an implicit feedback mechanism.
**`/audio`** supplies frame-local audio features. **`/img`** samples image,
video, or frame-sequence sources at scene time. **`/geo`** builds
procedural geometry that `/obj` geometry objects can instance. Hosts can
register additional contexts for plugin nodes (§7).

| Form | Meaning |
| --- | --- |
| `/obj/hero` | A scene object. |
| `/obj/hero/tx` | The object's scalar parameter, before world constraints. |
| `/ch/music/bass` | Output `bass` of channel node `music`. |
| `tx`, `./tx` | Parameter of the expression's owning object. |
| `../hero/tx` | Parameter of a peer of the owning node; `..` means a path scope, not a transform parent. |
| `/ch/ramp` | Short for `/ch/ramp/value` if the node has exactly that one output. |

Paths are case-sensitive. Relative paths start at the owning node's path;
`.` leaves it unchanged and `..` removes one segment. A path must not
traverse above the root. A segment is nonempty and cannot contain a slash
or a control character, or be `.` or `..`. The compiler must resolve
references to canonical absolute paths and reject unresolved paths and
ambiguous shorthand. In command positions requiring an object or channel
name, a bare name is resolved in the respective context, not by relative
expression rules.

Explicit names are preserved and unique within their context. Unnamed
nodes use a type prefix and a 1-based counter in creation order, skipping
occupied names: `geo1`, `cam1`, `light1`, `beam1`, `null1`, `curve1`, `ch1`.
Setup starts with the default camera `Cam0` current. It does not consume a
counter. Creating an object or channel makes it current. `s NAME` (or
`select NAME`) selects an existing node; an unqualified name that matches
both contexts is ambiguous and must be written as an absolute path.
`name NAME` renames the current node. Operands to `name` and `s` are literal
strings, never channel reads or expressions, whether quoted or unquoted.
A slash-prefixed operand to `s` is still a literal string: `s /obj/Deck`
resolves to the object named `Deck`. Quoting does not change that lookup.
For example, `name ch(1)` names the current node `ch(1)`. Dependency
references bind to the final names at compilation.

### Scene imports

`import PATH as NAME` compiles another scene in its own scope and makes
the resulting transform root `/obj/NAME` current. Quote paths that contain
spaces. `PATH` is relative to the file containing the import statement,
including when that statement comes from an included file or a macro body.
Unlike textual `include`, an import doesn't share selections, macros, or
local names with the calling scene.

```vim3d
import "buildings/city hall.vim3d" as east
m 12 0 0
import "buildings/city hall.vim3d" as west
m -12 0 0
rotate 180 0 1 0
```

Each alias creates an independent instance. A scene's unparented objects
become children of its transform root; existing parent relationships and
animation are preserved. Host commands can address imported nodes by their
qualified paths, such as `/obj/east/roof`, `/ch/east/anim/value`, or
`/geo/east/shape/geometry`. Nested imports add another segment in each
context, for example `/obj/east/annex/roof`. An import does not replace the
host's view or world settings. A host can select an imported camera
explicitly with `view camera /obj/east/eye`.

Aliases are single path segments and cannot reuse an occupied namespace.
Missing files and cyclic imports are errors at the import statement. Imports
cannot run in `at` events. Relative texture and map paths in an imported
scene resolve from the file that authored them; built-in assets and URLs
are unchanged. Saved graphs preserve the nested subnets and their boundary
connections without requiring the original scene files to load them.

### Scene view

Setup accepts `view camera CAMERA` (also `view cam CAMERA`),
`view bgcolor R G B`, and `display none` (also `disp none`). These select
a viewing camera, set the background colour with three finite numbers, and
request scene-only display without editor overlays, respectively. The
camera must already exist, and may be named by its bare name or absolute
object path. Choosing a viewing camera does not change the current node.
The Three.js player uses this camera unless the host supplies a camera.
When no camera is selected, cameras in the host scene take precedence
over imported cameras.

An authored camera with no transform starts at the origin, looking along
local −Z with +Y up. Its default vertical field of view is 45 degrees, and
its near and far clipping distances are 0.1 and 1000 meters.
`add cam` (also `add camera`) creates a camera and makes it current. Use
`s Cam0` to edit the default camera instead. On the current camera, set the
vertical field of view with `fovy DEG`, the clipping distances with `znear N`
and `zfar N`, and the up direction for `camera lookat` with `up X Y Z`.

Use `view transform standard|agx` to select the display transform without
changing the scene's lighting. Standard is the default; AgX compresses
highlights for display. The Blender CLI can override this choice with
`--view-transform standard|agx`.

The last setting of each kind wins. Core preserves authored settings as
optional `CompiledScene.view` metadata; the camera is stored as its final
canonical object path. The authored camera path and display transform survive
storage; background colour and overlay settings are not stored. An authored
transform is also available as `FrameSnapshot.displayTransform`. These commands
do not affect the evaluation graph and are not allowed in timed events.

### World

A scene may anchor its local frame to the Earth and carry a sun and sky.
Setup accepts:

| Command | Meaning |
| --- | --- |
| `world origin LAT LON [ELEV]` | WGS84 latitude and longitude in degrees and ellipsoid height in metres (default 0) of the scene origin |
| `world datetime ISO` | ISO 8601 date-time at frame 0, with `Z` or a `±hh:mm` offset; requires `world origin` |
| `world timezone TZ` (also `world tz`) | IANA zone name for host display; it does not change `datetime` |
| `world timescale N` | world seconds per scene second (default 1; 60 runs a minute per second) |
| `world sky on\|off`, `world sun on\|off` | whether a renderer draws the sky and the sun light (default on) |
| `world sky intensity N`, `world sun intensity N` | sky fill and sun (or moon) light multipliers, `N >= 0` (default 1); sky intensity 0 keeps the sky visible but lights nothing |
| `world sky lighting on\|off` | illuminate and reflect the rendered sky as an environment instead of using approximate sky fill (default off) |
| `world environment hdr ASSET`, `world environment nishita`, `world environment off` | choose an equirectangular Radiance `.hdr` / OpenEXR `.exr` asset, a physical Nishita atmosphere, or the ordinary sky (default) |
| `world environment intensity N` | scale environment illumination and reflections, `N >= 0` (default 1); 0 leaves the visible background unchanged |
| `world environment rotation DEG` | rotate an HDRI clockwise viewed from above, or set the Nishita sun's azimuth clockwise from north (default 0) |
| `world environment elevation DEG` | Nishita sun elevation in `[0, 90]` degrees without a geographic sun (default 30) |
| `world environment altitude M` | Nishita observer altitude in `[0, 60000]` metres (default 0) |
| `world environment air N`, `world environment dust N`, `world environment ozone N` | Nishita density multipliers in `[0, 10]` (default 1 each) |
| `world environment ground R G B` | optional Nishita lower-hemisphere colour in linear RGB, each channel in `[0, 1]`; no override by default |
| `world haze density N` | scattering coefficient per metre at height 0, `N >= 0` (default 0, clear air; night lasers read well at 0.005 to 0.02) |
| `world haze color R G B` | scattering albedo, linear RGB, each `>= 0` (default 1 1 1) |
| `world haze anisotropy G` | Henyey-Greenstein phase `g`, `-1 < G < 1` (default 0.7, forward: shafts glow brightest looking toward their source) |
| `world haze height N` | exponential falloff height in metres, `N >= 0`; density at height `y` is `density × exp(−y / N)`, and 0 keeps it uniform (default 0) |

The last setting of each kind wins. Like `view`, these are setup only and
are not allowed in timed events. Core preserves them as
`CompiledScene.world` and stores them in the `@scene` settings node, so
they survive the storage round trip.

With sky lighting on, `world sky intensity` scales illumination and
reflections but not the visible sky. `world sky off` disables both sky
visibility and this environment contribution. Explicit lights and the
automatic sun remain independent of environment lighting. Three.js
prefilters the underlying sky gradient for image-based lighting; Cycles
uses it as a sampled world shader.
Cycles traces the sky's natural occlusion in this mode. To add stronger
contact shading, `ao on` also darkens mesh base colours near occluders
within `ao radius`, with `ao strength` controlling how much the colour
darkens. `ao off` leaves only the traced shading.
Cycles tests geometry for this effect: a fully transparent mesh is
excluded, but haze boundaries can still occlude surfaces within range.

An explicit environment replaces both sky fill and gradient lighting
regardless of `world sky lighting`. `world sky off` hides its camera
background without disabling light or reflections. HDRI assets may be local
paths (relative to the scene for the Blender and Vim3D CLIs) or HTTP(S) URLs. Browsers
resolve paths relative to the viewer page unless the host supplies an asset
loader; cross-origin URLs need CORS. Three.js loads HDRIs asynchronously
and prefilters them for reflections. It uses an analytic sky gradient
while loading, if loading fails, and to approximate Nishita.

Cycles uses the Nishita sun disc instead of a second automatic sun light;
`world sun off` disables the disc and `world sun intensity` scales it.
A geographic sun overrides the manual azimuth and elevation, and Cycles
fades the atmosphere through twilight. Authored object lights remain
independent. Authored contact AO also applies to explicit environments.

An authored Nishita ground colour replaces the environment below the horizon
in the visible backdrop, lighting and reflections, without adding geometry.
It does not change the upper sky or affect HDRI environments.
`world environment intensity` still scales only lighting and reflections,
and `world sky off` still hides the backdrop.

The local east-north-up frame at the origin is mapped onto the
[scene axes](#coordinate-system-and-units).
The edit command `latlon LAT LON [ELEV]` sets the current object's
translation to the exact WGS84 position (ellipsoid to ECEF to local ENU,
no flat-earth approximation); `ELEV` defaults to the origin's height. It
requires a preceding `world origin`, which then cannot change, and works in
timed events (`at 10 latlon ...`); compilation lowers it to `position E U -N`.

When `world` is set, every frame snapshot carries `world`: the origin and
time zone, `time` (UTC ISO) and `epochMs` at `datetime + time × timescale`,
and, once origin and datetime are both set, `sun` with azimuth (degrees
clockwise from north), apparent elevation (degrees, with atmospheric
refraction) and `direction`, a unit vector toward the sun in scene axes.
Sun position follows the NOAA solar calculator (within 0.02° of NREL SPA
for 1900–2100). `daylight` is `smoothstep` of elevation from −6° to +6°
(0 at night, 1 in daylight, smooth through civil twilight), and 1 when
there is no sun. `sky`, `sunLight`, `skyLightIntensity` and `sunIntensity` echo the settings (intensities default to 1); without a geographic or Nishita sun the sky is drawn in daylight with no sun light.
[`docs/examples/world-city.vim3d`](examples/world-city.vim3d) is a textured city block whose afternoon runs into night (`world timescale 600`).
`@vim3d/threejs` draws a sky dome (day gradient, twilight glow, sun disc,
stars at night), a directional sun (moonlight at night) and hemisphere
ambient light from `world`. The sun casts soft shadows from every mesh onto
every mesh, its shadow camera fitted to the scene each frame (the player's
`shadows: false` option turns them off). Hosts read `geodeticToScene` and
`sceneToGeodetic` from `@vim3d/core` to place generated geometry.

### Path tracing

The following setup commands are stored in `CompiledScene.pathTracing`,
the `@scene` storage node and frame snapshots. Three.js ignores these
integrator controls.

| Command | Meaning |
| --- | --- |
| `pathtrace bounces max N` | total path bounce limit (default 12) |
| `pathtrace bounces diffuse N`, `pathtrace bounces glossy N` | diffuse and glossy bounce limits (defaults 4 and 4) |
| `pathtrace bounces transmission N`, `pathtrace bounces volume N` | transmission and volume bounce limits (defaults 12 and 2) |
| `pathtrace bounces transparent N` | transparent surface bounce limit (default 8) |
| `pathtrace clamp direct N`, `pathtrace clamp indirect N` | direct/indirect sample intensity caps, `0 <= N <= 100000000`, with 0 disabling the cap (default 0 each) |

Bounce limits are integers from 0 to 1024. The last setting for each limit
wins. These Cycles defaults apply only when an explicit environment or a
`pathtrace` command is authored. Otherwise existing Cycles settings are
unchanged. The controls tune the integrator but do not turn on environment
lighting by themselves.

### Lighting

Lights are `add light` objects; their pose follows §4 and their colour is
`diffuse` (linear RGB, alpha ignored). These edit commands set the current
light and may appear in timed events:

| Command | Meaning |
| --- | --- |
| `light point\|dir\|spot [DX DY DZ]\|area [W H]\|ambient\|hemisphere` | kind (default `point`); `spot` optionally aims along a direction, `area` optionally sets width and height in metres (default 1 1) |
| `light on\|off` | enable or disable the light |
| `light intensity N` | `N >= 0` (default 1), see units below |
| `light range N` | point and spot: distance in metres beyond which a renderer may cut the light; 0 (default) is unlimited, falloff is inverse-square either way |
| `light cone DEG` | spot half-angle, `0 < DEG <= 90` (default 60) |
| `light penumbra N` | spot edge, 0 (default) hard to 1 fading from the axis to the edge |
| `light ground R G B` | hemisphere ground colour (default 0 0 0); `diffuse` is the sky colour |
| `light shadow on\|off` | whether the light casts shadows (default off) |
| `light softness N` | shadow softness, `N >= 0` (default 0, sharp): emitter radius in metres for point and spot, angular diameter in degrees for directional (the sun is about 0.53); area lights soften by their size |

Light scalar ports are `intensity`, `range`, `cone`, `penumbra`,
`softness`, `width`, `height` and `groundr groundg groundb`, so `expr`,
references and channels animate them. Kinds and their units:

- `directional`: parallel light along −Z; intensity is irradiance on a
  surface facing it (a white sun at 1 lights a white diffuse surface to
  about 1/π of full white in Lambert terms; renderers map 1 to the same
  look they give today's default light).
- `point`, `spot`: emit from the light's origin (spot along −Z);
  intensity is radiant intensity, falling off with inverse-square distance.
- `area`: a one-sided W × H rectangle in the light's local XY plane,
  emitting along −Z; intensity is radiance of the face. Spot and area
  lights may be `lookat` subjects.
- `ambient`: uniform light from every direction; intensity is irradiance.
- `hemisphere`: sky colour from +Y blending to ground colour from −Y by
  the normal's Y; intensity is irradiance.

`ambient`, `hemisphere` and the world sky are environment fill. Every
frame snapshot's `lights[].light` carries `kind`, `enabled`, `position`,
`direction`, `color`, `intensity`, plus `groundColor` (hemisphere),
`range` (point, spot), `coneAngle` and `penumbra` (spot), `size` (area) and
`shadow: { enabled, softness }` (every kind but ambient and hemisphere).
A scene that sets none of these looks as it does without them.

Connect a geo node's object output to `/obj/NAME/points` to instance a
point light. The points use the same formats as the point attribute nodes
(an array or wrapper of XYZ positions or samples, or a points primitive).
The light's world matrix, including any parent transform, places each
sample's position. A sample can override `color` (linear RGB in [0, 1])
and `intensity` (finite and nonnegative); direct fields take precedence
over fields in `attributes`. Missing fields inherit from the light, as
do enablement, range and shadow settings. The template light itself
does not emit, and an empty cloud emits no lights. The authored object
retains its `light` template in the snapshot; `lightInstances` contains
the world-space copies in point order. A non-point template or an
invalid sample fails evaluation with `invalid-light-points`.

```text
add light
name emitters
light point
light intensity 2
node /geo/cloud geo:attribute-set
set points [[-1,0,0],[1,0,0]]
set attributes [{"name":"color","value":[0.3,0.6,1]}]
connect /geo/cloud/points /obj/emitters/points
```

`emission R G B A` sets a geometry or curve's emitted radiance (linear,
unclamped, default 0 0 0 1; ports `emisr emisg emisb emisa`). The material
snapshot carries `emission` only when any of R, G, B is non-zero.
Emission glows; it lights other surfaces only in renderers that trace
indirect light.

#### PBR materials

On the current geometry or curve, `diffuse R G B A`, `ambient R G B A`
and `specular R G B A` set the corresponding material channels; the
renderer's lighting model determines their contribution. `shininess N`
sets the highlight exponent. Use `emission R G B A` for emitted light.

Geometry objects also accept physically based material edit commands
(all work in timed events and expose matching scalar ports):

| Command | Meaning |
| --- | --- |
| `roughness N` | microfacet roughness, 0 (mirror) to 1 (matte) |
| `metalness N` | conductor factor, 0 (dielectric, default) to 1 (metal) |
| `transmission N` | dielectric transmission, 0 (opaque, default) to 1 (refracting glass) |
| `ior N` | index of refraction, `N ≥ 1` (default 1.5) |

When any of these is authored or driven, the material snapshot carries
`roughness`, `metalness`, `transmission` and/or `ior` (and `ior` whenever
`transmission` is set). Scenes that author only `diffuse`, `specular` and
`shininess` omit these fields; renderers derive roughness from `shininess`
(`sqrt(2 / (shininess + 2))`) unless `roughness` is set.

#### Material tags

`tag NAME [NAME ...]` gives the current `geo` or curve object semantic
tags, and `tag none` clears them. A tag is a lowercase identifier
(`[a-z][a-z0-9_-]*`); `none` is reserved. Each `tag` command replaces the
object's whole set. It is an edit command and works in timed events. The
material snapshot carries `tags` (sorted, unique) only when the set is
non-empty, and tags survive the storage round trip.

Tags say what a surface *is* (`water`, `road`, `glass`, `foliage`), not how
it is drawn: core gives them no meaning. Renderers and render plugins match
on tags instead of object names or material values, so a host can restyle
every tagged surface without knowing how the scene names its objects. The
tag `water` is the convention the built-in `@vim3d/threejs` water plugin
looks for.

```vim3d
add plane
name bay
diffuse 0.05 0.2 0.3 1
tag water
```

#### Ambient occlusion

| Command | Meaning |
| --- | --- |
| `ao on\|off` | ambient occlusion (default off) |
| `ao radius N` | metres, `N > 0` (default 1): only geometry closer than this occludes |
| `ao strength N` | 0 to 1 (default 1): how much fully occluded fill is removed |

Like `world`, `ao` is setup only; the last setting of each kind wins and
it survives the storage round trip (on the `@scene` node). Except for the
Cycles physical sky base-colour tint described above, AO darkens only
environment fill (ambient, hemisphere, sky), never direct lights:
`fill × (1 − strength × occlusion)`, where `occlusion` is the cosine-weighted
fraction of the hemisphere above the surface blocked within `radius`.
Every frame snapshot carries `ambientOcclusion: { enabled, radius, strength }`
once any `ao` command is used.

Haze (`world haze …`) is a participating medium filling the scene: it
scatters light from every source, so beams, spot cones and the sun show as
shafts, and it attenuates light and view rays by `exp(−∫ density)`. Every
frame's `world` carries `haze: { density, color, anisotropy, height }`
once any `world haze` command is used. With no haze command a scene is in
clear air.

Sample counts, shadow-map sizes, denoising, screen-space versus traced
AO, and volume step sizes or raymarched versus fogged haze are renderer options, not scene data: a realtime viewer and an offline
path tracer render the same scene fields.

### Textures

`texture ASSET` assigns a colour map to the current `geo` object,
`texture repeat U V` sets positive tile counts (default 1 1), and
`texture none` removes it. `texture normal ASSET` / `texture normal none`
and `texture roughness ASSET` / `texture roughness none` assign or clear a
tangent-space normal map and a linear roughness map (which multiplies the
scalar roughness, defaulting to 1 when `roughness` is not authored). All
are edit commands and work in timed events. The object's material snapshot
carries `texture`, `normalMap` and `roughnessMap` as `{ asset, repeat }`;
the diffuse colour still multiplies `texture`. `builtin:NAME` names a procedural
tile every renderer must provide: `asphalt`, `brick`, `concrete`, `grass`,
`stone`, `water`, `windows` and `wood`. Other assets are host-resolved URLs
or paths (`@vim3d/threejs` takes a `loadTexture` option; `@vim3d/blender`
resolves file paths relative to the scene directory); core never reads
them. An unknown `builtin:` name renders untextured. Renderers also give each
builtin a matching tangent-space normal map (brick mortar, paving joints,
window frames) so lit surfaces show relief unless an explicit `texture normal`
overrides it; host assets get no automatic normal map.

### Beams

`add beam` creates a visible, simulation-only light shaft such as a laser or
searchlight beam. It is drawn, but it does not light or shadow other objects.
It starts at the object's world origin and fires along its world −Z axis, like
a camera or spotlight, so `position`, `rotate`, `parent` (to a fixture node)
and `lookat` place and aim it. Its colour is `diffr diffg diffb`.

| Command | Meaning |
| --- | --- |
| `beam aim X Y Z` | sets the rotation so −Z points along (X, Y, Z) in the parent's frame (nonzero) |
| `beam length N` | metres to the far end, > 0 (default 100) |
| `beam width N` | diameter at the origin in metres, ≥ 0 (default 0.1) |
| `beam spread N` | half-angle divergence in degrees, 0 ≤ N < 90 (default 0.1) |
| `beam intensity N` | brightness multiplier, ≥ 0 (default 1) |
| `beam haze N` | fade along the beam, 0 (none) to 1 (gone at the far end) (default 0.5) |
| `beam on\|off` | enables or hides it (default on) |
| `beam light on\|off` | whether it is also a light (default off): a spot at its origin with cone half-angle `spread`, lighting and shadowing what it hits |

All are edit commands and work in timed events. `length`, `width`, `spread`,
`intensity` and `haze` are scalar ports, so `expr`, `ref` and channel
wires animate them like any parameter, and `diffr diffg diffb` can follow a
fixture's colour channels. The snapshot carries `beam: { origin, direction,
length, width, spread, color, intensity, haze, enabled, light }` in world space. A
renderer draws it additively (emissive, no depth writes) as a cone of radius
`width / 2` at the origin and `width / 2 + length × tan(spread)` at the end,
brighter at its core and fading by `1 − haze × t` along its length.
`@vim3d/threejs` (and so `vim3d-cli view`, `--blocks` and `vim3d:Scene`) draws
beams this way and leaves them out of shadow bounds. In a scene with `world
haze` a renderer that simulates the medium may instead show the beam as
light scattered by the haze, and then ignores the per-beam `haze` fade, which
is the fallback for renderers without a medium. With `beam light on` the
beam also lights the scene like a `spot` of colour `diffr diffg diffb`.
Its intensity follows the renderer's beam brightness, since `beam intensity`
is a brightness multiplier and not a photometric unit.

## 2. Storing the graph

A Vim3D scene is stored as a graph in the
[`@fbp/spec` storage schema](https://github.com/constructive-io/fbp/tree/main/packages/spec#storage-schema).
`CompiledScene.graph` remains the typed execution graph for existing callers.
To save and load a compiled scene:

```ts
const stored = toStorageGraph(compiled);
const text = serializeStorageGraph(stored);
const hash = await hashStorageGraph(stored);
const loaded = fromStorageGraph(JSON.parse(text));
```

`fromStorageGraph` returns the same result shape as `compileScene`. The saved
scene includes authored state, channel samples, drivers, constraints, timed
events, timing settings, the authored camera path, and the display transform,
so loading needs neither the original scene text nor its asset files.
Background color and overlay visibility are not saved. Supply the original
host context definitions as `{ contexts }` if the scene uses plugins; the graph stores their data and
type names, not executable implementations. Live inputs still come from the
host at evaluation time.

The root graph holds subnets for `obj`, `ch`, and the scene's other contexts,
so `/obj/hero` and `/ch/music` identify nodes by their existing scene paths. The reserved
`@scene` root node stores scene-wide settings. Stored nodes use only
`name`, `type`, `props`, `nodes`, and `edges`. Ports and property types
are declared by the inline definitions: for example, `scene:channel-2`
resolves to a definition with category `scene` and name `channel-2` in the
graph's `vim3d` context. Generated type names identify declaration shapes
within the saved graph, not scene paths or stable plugin identifiers.

A scope stores only edges whose endpoints are immediate children of that
scope. Dataflow across contexts uses their boundary ports. For example, to
sample `/ch/music/bass` from `obj`, an edge in `ch` wires `music.bass` to
the `value` input of a `graphOutput` exposing `music/bass`. A root edge
connects the two subnets:

```json
{"src": {"node": "ch", "port": "music/bass"}, "dst": {"node": "obj", "port": "ch/music/bass"}}
```

An edge in `obj` wires the `value` output of its `graphInput` to the
reading node. The boundary nodes declare each port's `portName` and
`dataType`; here both have type `number`. A stored expression uses
`$ch/music/bass` as its input address, which the loader resolves by following
the root connection. The loader rejects expression reads and dependency
links that disagree. Matching port types alone is not enough: the resolved
source must also be valid for the destination or read, such as a `/geo`
output for an object's geometry input or a ramp output for `chramp()`.
`ref: true` is only for property-to-property references,
not port connections. Dependencies between members of the same node stay
on that node. Transform parenting is a separate relationship, not containment.

`serializeStorageGraph` emits canonical JSON with object keys ordered by
UTF-8 bytes and nodes, props, edges, and declarations sorted in every scope,
including graphs nested inside definitions.
Order is preserved inside property values, such as sample arrays and timed
events. `hashStorageGraph` returns the lowercase SHA-256 hex digest using Web
Crypto. Reordering graph entries does not change it. These storage rules do
not add any scene text syntax.

`applySceneCommand(graph, line, selection?, { contexts })` applies one
modeling command to a stored graph and returns `{ graph, selection? }`
without changing its input, so an editor can keep the old graph for undo.
`selection` is the current node's path. It accepts `select` (`s`), `add`,
`copy [NAME]` (`cp`), `name`, `delete [NAME]` (`rm`), the property edits
of §1 on the current object, `set` on a context node, and `connect` to a
projector's `source`. New objects get the next free default name. A copy
keeps the original's drivers, input wires and ranges; copying an import
root copies its whole subgraph. Imported nodes cannot be renamed. `delete`
refuses cameras, import roots, and any object that is a parent, path or
aim target or is read by another node.

## 3. Expressions

`expr TARGET "EXPRESSION"` drives a writable scalar port or object
parameter. The second argument is **one scene word**; the grammar below
consumes its contents. To put a path literal inside that word, use single
quotes in scene text, e.g.:

```text
load channel ramp.chan
name ramp
add sphere 4
name hero
expr /obj/hero/ty "2 + 8 * ch('/ch/ramp/value')"
expr /obj/hero/tx "cos($T * $TAU)"
```

Both quote styles are accepted in the expression grammar (for example
`ch("/ch/music/bass")` in an AST editor). There are no escapes in path
literals; scene-word quoting is unchanged. For `expr`, TARGET must be an
absolute path. An output driven by a table cannot also be driven by an
expression.

```ebnf
expression = sum ;
sum        = product , { ("+" | "-") , product } ;
product    = unary , { ("*" | "/" | "%") , unary } ;
unary      = ("+" | "-") , unary | power ;
power      = primary , [ "^" , unary ] ;
primary    = number | variable | math-call | ref-call | "(" , expression , ")" ;
math-call  = function , "(" , expression , { "," , expression } , ")" ;
ref-call   = "ch" , "(" , path , ")"
           | ("chf" | "cht") , "(" , path , "," , expression , ")" ;
path       = "'" , { path-character - "'" } , "'"
           | '"' , { path-character - '"' } , '"' ;
variable   = "$F" | "$T" | "$FPS" | "$NFRAMES" | "$PI" | "$TAU" | "$E" ;
function   = "sin" | "cos" | "tan" | "atan2" | "abs" | "floor" | "ceil"
           | "round" | "min" | "max" | "clamp" | "lerp" | "fit"
           | "smoothstep" | "pow" | "sqrt" | "exp" | "log" | "noise" ;
number     = (digits , [ "." , [ digits ] ] | "." , digits) ,
             [ ("e" | "E") , [ "+" | "-" ] , digits ] ;
digits     = digit , { digit } ;
digit      = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;
```

`path-character` is any non-control character; path segments are validated
after tokenization. Spaces and tabs between expression tokens are ignored.
Sum and product operators associate left; exponentiation associates right
and binds more tightly than a leading sign (`-2^2 = -4`, `2^3^2 = 512`).
Arithmetic uses binary64 numbers. `%` is signed remainder, not the
Euclidean wrapping used for tracks. Division or remainder by zero, an
invalid function domain, and any non-finite result produce a diagnostic;
no host-language coercion is allowed.

| Names | Result |
| --- | --- |
| `$F`, `$T`, `$FPS`, `$NFRAMES` | Sample frame, sample frame divided by FPS, scene FPS, and the configured clip length in frames. Using `$NFRAMES` without a configured length is an error. |
| `$PI`, `$TAU`, `$E` | The usual constants, with `$TAU = 2 × $PI`. |
| `sin(x)`, `cos(x)`, `tan(x)`, `atan2(y,x)` | Trigonometry in radians. `atan2(0,0)` is an error. |
| `abs(x)`, `floor(x)`, `ceil(x)`, `round(x)` | Absolute value and integer rounding; nearest ties go toward positive infinity. |
| `min(x,...)`, `max(x,...)`, `clamp(x,lo,hi)` | Extrema of one or more arguments; clamp inclusively with `lo <= hi`. |
| `lerp(a,b,u)` | `a + (b-a) × u`; does not clamp. |
| `fit(x,a,b,c,d)` | `lerp(c,d,clamp((x-a)/(b-a),0,1))`, requiring `a < b`. |
| `fit01(x,c,d)`, `fit10(x,c,d)`, `fit11(x,c,d)` | Clamped remaps from 0→1, 1→0, and −1→1 respectively, to c→d. |
| `efit(x,a,b,c,d)` | `lerp(c,d,(x-a)/(b-a))` without clamping; requires `a != b`. |
| `sign(x)`, `deg(x)`, `rad(x)` | Sign (−1, 0, or 1), radians to degrees, and degrees to radians. |
| `modulo(a,b)` | `a - b × floor(a/b)`, requiring a nonzero divisor. |
| `rand(seed)` | Deterministic hash in [0, 1): truncate the seed, reduce modulo 2³², apply the noise mix below, and divide by 2³². |
| `smoothstep(a,b,x)` | `u² × (3-2u)`, where `u = clamp((x-a)/(b-a),0,1)` and `a < b`. |
| `pow(x,y)`, `sqrt(x)`, `exp(x)`, `log(x)` | Real power, nonnegative square root, base-e exponent and natural log (positive argument). |
| `noise(x[,seed])` | Deterministic one-dimensional value noise, defined below. |

`@vim3d/core` defines the functions below in `pattern-noise.ts`. They generate
values over a plane for patterns such as textures, clouds and water. Each
is a pure function based on an integer hash, so a pattern is the same on
every machine. A `seed` is a whole number (0 where left out). A
`period` above 0 makes the noise repeat every that many units both ways,
so that an image of it can be laid edge to edge; a second period after
it, where given, is the one along y.

| Names | Result |
| --- | --- |
| `noise2(x,y[,seed[,period[,periody]]])` | Gradient noise over a plane, from −1 to 1, 0 at every whole-numbered point. |
| `fbm(x,y[,octaves[,gain[,seed[,period[,periody]]]]])` | `noise2` summed over `octaves` scales (4; 1 to 12), each twice as fine and `gain` (0.5) as strong as the last, divided by the sum of the strengths: from −1 to 1. |
| `ridged(...)`, `billow(...)` | The same sum, of `1 − |noise2|` (sharp ridges) or of `|noise2|` (rounded billows): from 0 to 1. Arguments as `fbm`. |
| `worley(x,y[,seed[,period]])` | Cell noise: one point is scattered in each unit square, and this is the distance to the nearest. |
| `worley2(x,y[,seed[,period]])` | The distance to the second nearest point less the distance to the nearest: 0 along the lines where two cells meet. |
| `cell(x,y[,seed[,period]])` | A fixed number in [0, 1) for the cell a place is in, the same all over the cell. |
| `checker(x,y)` | 0 or 1, in squares one unit across. |
| `brick(x,y,length,height[,mortar])` | Bricks in courses, each half a brick along from the one below: how far a place is into its brick from the joint round it, 0 anywhere in a joint `mortar` wide. |
| `brickid(x,y,length,height[,seed[,columns[,rows]]])` | A fixed number in [0, 1) for the brick a place is in. With `columns` and `rows` the numbers repeat every that many bricks along and courses up. |
| `fract(x)`, `step(edge,x)`, `mix(a,b,u)`, `hypot(x,y)` | `x − floor(x)`; 0 below the edge and 1 from it; the same as `lerp`; `sqrt(x² + y²)`. |
| `bias(x,b)`, `gain(x,g)` | `x` in [0, 1] bent toward 0 or 1 (`b` below or above 0.5), or toward the ends or the middle (`g` below or above 0.5), keeping 0 and 1 (and for `gain` 0.5) where they are. `b` and `g` lie strictly between 0 and 1. |

A host evaluates an expression many times, once for each pixel of an
image, by compiling it:
`compileExpression(parseExpression(text, source, { attributes: true }), names, { seed })`
gives a function of the values of `names` (such as `['@x', '@y', '$T']`),
in that order. It reads no channels. `seed` is added to the seed of
every noise in the expression, so one number varies a whole pattern.

For `noise`, let `i = floor(x)`, `u = x-i`, and `s` be the seed (default
0). Require `i`, `i+1`, and `s` to be safe integers. Compute a lattice
value `h(j)` in [−1, 1]: start with `n = uint32(j) XOR uint32(s)`; then
`n = (n XOR (n >>> 16)) × 0x7feb352d`,
`n = (n XOR (n >>> 15)) × 0x846ca68b`,
`n = n XOR (n >>> 16)`. Bit operations, including the logical right shift
`>>>`, and multiplications are unsigned modulo 2³²; `uint32` means
Euclidean modulo 2³². Return
`lerp(h(i),h(i+1),u² × (3-2u))` where `h(j) = 2n/4294967295 - 1`.

`ch(path)` reads a scalar channel at the current sample frame or a scalar
object parameter at the current scene frame. It reads authored/evaluated
local parameters, not values adjusted by world constraints. `chf(path,f)`
reads a **channel** at the given signed, possibly fractional frame;
`cht(path,t)` does the same at `t × fps`. They do not run scene events at
the queried time. A channel may depend on other channels and audio, never
on objects;
live sources have no off-time reads. Within a sampled channel expression,
`$F`, `$T`, and implicit `ch()` use the queried sample time. In object
expressions they use the current scene time.

`node /ch/NAME ch:ramp` defines a scalar ramp. Use `set stops JSON` to
give it a nonempty array of `{"pos":0,"value":0,"interp":"linear"}` objects.
Positions must be distinct and in [0, 1]; the evaluator sorts the stops.
The left stop controls interpolation to the next: `linear` (default),
`smooth` (smoothstep), or `constant` (hold until the next stop).
`chramp(path,u)` reads a ramp at position `u`, clamped to [0, 1], holding
the endpoint values outside its stops. An ordinary channel read samples
the ramp at position 0.

`range TARGET MIN MAX [clamp|error]` declares inclusive bounds on an
absolute numeric parameter or port path. Bounds must be finite with
`MIN <= MAX`. The default `clamp` bounds the evaluated value;
`error` reports `range-violation` instead. Ranges apply before consumers
read the value, including before object transforms and constraints.
They bound local parameters, not constrained world-space positions.
An explicit color range takes precedence over the default [0, 1] clamp.

An implementation must parse to an AST, check operator/function arities and
literal reference paths, and extract a dependency edge for every reference,
including those in the time arguments. Edges used by range-limited bindings also
count when checking cycles. A change of sample time does not remove a
dependency or permit self-reference. No dynamic paths, mutable variables,
assignment, host JavaScript evaluation, or other side effects are allowed.

## 4. Evaluating a frame

A scene has integer frames `f = 0,1,2,…` at `t = f / fps`. The configured
finite positive FPS defaults to 30; display refresh, wall-clock time, and
audio buffer callbacks do not advance the evaluator. Compile once, then
run **six phases** for each frame. Replay from setup or from a matching
checkpoint must produce the same result as sequential evaluation for
deterministic sources. A failed frame emits a diagnostic, not a partial
snapshot or a committed checkpoint.

### Compilation

Use the [scene file and text expansion rules](#scene-files).
Expand and parse setup and timed commands, preserving source locations and
token boundaries.
Build object/channel tables and lower `register`, `ref`,
`path`, `lookat`, `children lookat`, and `expr` to typed dependencies.
Resolve names, check operands and frame ranges, and reject a cycle with
its ordered dependency path. A stable topological order breaks ties by
canonical node/port path (ascending UTF-8 bytes); source order is retained
only where specified. Validate the union of dependencies, even for
bindings with disjoint active ranges. Constraint and hierarchy dependencies
must be included, at the level of the values each operation reads/writes.

`register` requires a numeric channel and drives a supported scalar
translation, rotation, material, or light property. A bare channel name
selects its sole `value` port; an absolute channel path can select a
named output of a multi-output node. `ref` reads any exposed
scalar parameter, applies `scale × value + offset`, and writes a supported
scalar parameter. Object reads are always at the current frame; `FREQ`
and `SHIFT` in a `ref` command have no effect. For `register`, omitted
frequency, scale, offset, and shift are 1, 1, 0, 0. Constraint and driver ranges are
inclusive, default to `0..∞`, and have nonnegative integer endpoints when
specified. Source bindings persist until their range ends, not until an
event happens to write the same parameter.

### Phase 1: Timed events

Apply every `at f COMMAND …` in expanded source order, with the current
selection left by setup and earlier events. Events may select existing
objects and update authored properties. They must not change topology
(create, delete, rename, reparent, or install bindings), schedule further
events, change the clock, or trigger output. Validate each event against
the objects available at its source and the selection at its execution
point. The first evaluation applies frame 0 events before sampling.

Timed property edits persist in the authored state until another event
changes the property; they do not interpolate between frames.
`at 1 diffuse 1 0 0 1` needs no trailing `hold`. Channel extend modes
(`hold`, `clamp`, `cycle`, and `wrap`) are not modifiers for `at`.

### Phase 2: Channel context

Evaluate frame-local audio nodes (§7) before channels.

Resolve demanded channel samples in dependency order. A `.chan`
file is a nonempty table of finite `x y` rows. Ignore `x` for sampling.
Its cadence defaults to one row per scene frame, and its default sampling
is `step` and `wrap`. For a table whose sample rate is explicit, convert
sample frame `q` to row coordinate `r = q × sampleRate / fps`. Otherwise
`r = q`. A registration queries frame `q = freq × f + shift`.

For either mode let `i = floor(r)` and `a = r-i`. A lookup of integer
index `j` uses `j - N × floor(j/N)` in `wrap` or
`clamp(j,0,N-1)` in `clamp`, for track length `N`.
`step` reads index `i`; `linear` interpolates the looked-up values at
`i` and `i+1` using `a`. In `wrap` mode linear interpolation can cross
the last-to-first boundary. Sampling an empty table is invalid.
`cycle` is an alias for `wrap`; `hold` is an alias for `clamp`.
JSON tracks accept `boundary` or its alias `extend`.
`set extend MODE` (or `set /ch/NAME/extend MODE`) overrides a loaded
table's mode. On other deterministic channels it extends the scene frame
domain: `hold` clamps to frame zero and, when known, the last frame;
`cycle` wraps by the configured frame count, which is required.

Create a channel operator with `node /ch/NAME TYPE`. Each has a numeric
`value` input and output. Drive the input with `connect` or `expr` at
`/ch/NAME/value` or `/ch/NAME/input/value`. Read the output as
`ch('/ch/NAME')` or `ch('/ch/NAME/value')`. Use the explicit input path
to range the input separately from the output.

| Type | Properties and evaluation |
| --- | --- |
| `ch:limit` | `min` and `max` are optional bounds. `type` is `clamp` (default), `loop` (wrap to the lower bound at the upper bound), or `zigzag` (reflect at each bound). Loop and zigzag require finite, distinct bounds. Optional positive `quantize` rounds to the nearest zero-based step (ties toward positive infinity), then clamps again. |
| `ch:lag` | `lagUp` and `lagDown` are nonnegative time constants in seconds (both default to 0.1). Starting at the frame-zero input, approach each new input by `1 - exp(-1 / (fps × tau))` of the gap. A zero time constant snaps in that direction. |
| `ch:spring` | Positive `stiffness` (120), nonnegative `damping` (12), positive `mass` (1). Starts at the frame-zero input with zero velocity. Advances the damped harmonic oscillator exactly over each fixed frame step, holding that step's target at the input sampled for the step. |
| `ch:filter` | Nonnegative `width` in seconds (0.2), `type` is `gaussian` (default) or `box`. At each integer center, read offsets `-r…r` where `r = floor(width × fps / 2)`. Clamp each sample to the scene frame domain. Box weights are uniform; Gaussian weights are `exp(-2 × (offset/r)^2)`, normalized to sum to 1. A zero radius passes the input through. |

Temporal operators compute their samples from scene inputs, not playback
state. Lag, spring, and filter interpolate fractional samples between
integer results when smoothing. Operators requiring history reject
dependencies on current-frame-only audio or live channels. Limit and
zero-duration lag/filter can consume those channels at the current frame.

This phase establishes channel outputs as functions of sample time. If an
object's `chf` or `cht` time argument depends on another object parameter,
the sampler is called on demand once that argument is known in phase 3.
The channel subgraph still has no object inputs.

### Phase 3: Object parameters

Evaluate procedural geometry nodes (§7) after channels and before objects.

Start with the authored values from setup and phase 1. Resolve active scalar
drivers in dependency order. A driver overrides the authored value for
that frame; it does not mutate the authored value. An authored value
becomes visible again when its driver is inactive. Two simultaneously
active scalar drivers for the same port are an error, even if they would
produce the same value. Clamp computed color components to [0,1] before
exposing them to readers. `expr` and `ref` write absolute rotation angles.

All transform nodes expose parent-local position `tx ty tz`, Euler angles
`rx ry rz`, and scale `sx sy sz`. Material and light scalar ports include
`diffr diffg diffb diffa`, the corresponding `spec*` and `amb*` components,
and, for materials, `shine`. Camera scalar ports additionally include
`fovy`, `znear`, and `zfar`; beams have `diff*`, `spec*` and `amb*` plus
`length`, `width`, `spread`, `intensity` and `haze`; lights also have the lighting ports of §1 Lighting, and materials `emis*`, `roughness`, `metalness`, `transmission` and `ior`. Reading or writing an unsupported parameter
is an error. A stored node definition may expose more scalar ports with
explicit types; names are not inferred from an expression.

A rotation driven by `register` instead writes the authored axis angle
plus an accumulated delta. The delta is zero at its first active frame
and then adds `scale × (sample(f-1) - sample(f))` at each active frame,
using the same frequency and shift for both samples. Offset cancels.
This is equivalent to `scale × (sample(START) - sample(f))` for
deterministic inputs. The delta applies to the current authored angle,
so timed edits to that angle still take effect.

### Phase 4: Unconstrained transforms

Transform edits apply to the current object in command order:

| Command | Effect |
| --- | --- |
| `position X Y Z` | Sets the translation in parent space. |
| `translate X Y Z` (also `m` or `mv`) | Adds to the translation in parent space. |
| `rotate DEG X Y Z` | Rotates the current orientation about a nonzero axis in parent space; leaves translation unchanged. |
| `scale X Y Z` | Multiplies the scale along the object's local axes. |
| `matrix M0 … M15` | Sets the local affine matrix in column-major order. |

Use a right-handed coordinate system, Y up, with column vectors. Angles in
scene parameters are degrees. Apply fixed-axis X, then Y, then Z rotations
using the right-hand rule: `R = Rz × Ry × Rx`.
Construct `M_local = T × R × S` and compose
`M_world = M_parent × M_local` top down; a root's parent is identity.
Serialize matrices column by column. A static affine `matrix` may be
preserved as written; a node whose matrix is to be decomposed for TRS
drivers or constraints must admit a non-sheared, nonsingular TRS
representation. Use column lengths as scale magnitudes and normalize
the columns for rotation; assign a negative determinant to the Z scale
so the rotation is proper. If Euler angles are needed, take
`ry = asin(clamp(-R[2,0],-1,1))`,
`rx = atan2(R[2,1],R[2,2])`, and `rz = atan2(R[1,0],R[0,0])`
using zero-based row/column indices; if `abs(cos(ry)) <= 10⁻⁸`,
use `rx = 0` and `rz = atan2(-R[0,1],R[1,1])`. Convert to degrees.
Reject a projective or non-finite matrix.

The setup command `camera lookat X Y Z` sets an authored camera direction
towards a point in its parent space (world space for a root camera).
It does not create a target dependency; `lookat CAMERA TARGET` does.

### Phase 5: Constraints and final transforms

Read **final** positions/transforms for all declared dependencies, not the
preliminary positions of another constrained node. Execute the constraint
DAG in dependency order, recomposing descendants when an ancestor changes.
A node has at most one active translation constraint and one active
orientation constraint. These override their respective unconstrained
values in the snapshot, not the phase-3 values. More than one constraint
writing the same component in overlapping ranges is a compile error.

- **Path.** `path TARGET CURVE [DX DY DZ [FREQ_OR_EXPR [SHIFT [START END]]]]`
  samples the curve at vertex coordinate `u = freq × f + shift` when
  the operand is a numeric literal (defaults: frequency 1 and shift 0).
  A non-literal operand is one scene word containing a §3 expression;
  its value at the current frame is the vertex coordinate before adding
  `SHIFT`, not a frequency. References resolve relative to the follower.
  For example, `path Tour Rail 0 0 0 "ch('/ch/travel')"` follows the
  channel's output directly, with 0 at the first vertex and 0.5 halfway
  to the second. For curve vertices `P`, let `i = floor(u)` and
  `a = u - i`. Linearly interpolate between
  `P[wrap(i, P.length)]` and `P[wrap(i + 1, P.length)]` with weight
  `a`, using the phase-2 integer wrapping rule, including the last-to-first
  segment. Transform the sampled point by `M_curveWorld`, then add the
  world-space offsets (default zero) to get `goalWorld`. The follower
  local translation is the XYZ of `inverse(M_parentWorld) × goalWorld`.
  Use authored vertex order, not arc length. Empty paths or a singular
  parent inverse are errors.
- **Camera follow.** `camera follow CAMERA CURVE PROGRESS [DX DY DZ]`
  constrains both position and orientation. Resolve the camera and curve
  by bare name or absolute object path. Author a polyline as described in
  [scene primitives](#scene-primitives).
  `PROGRESS` is a literal or one scene word containing a §3 expression
  resolved relative to the camera. Clamp its finite value to [0,1], then
  multiply it by the total length of the curve in its final world space.
  Interpolate along that distance and add the optional world-space XYZ
  offset (default zero). For example,
  `camera follow Tour Rail "$F / 240" 0 1.7 0` travels the path in 240 frames.
  For repetition, use a repeating progress expression or loop the clip
  in the player.

  Camera −Z points along the forward tangent in authored vertex order,
  even if progress decreases. Skip zero-length segments; use the outgoing
  tangent at a corner and the last nonzero tangent at the end. A path
  with no nonzero segment is an error. Use the camera's authored `up`
  (world +Y by default), the look-at fallback for a parallel or zero hint,
  and the same parent/scale rules as look-at. The offset does not change
  the tangent. This is a setup constraint for the whole timeline and
  cannot be combined with `path` or an object `lookat` on the same camera.
  To render PNGs from the [camera-path example](examples/camera-path.vim3d),
  run from the repository root with [`@vim3d/cli`](../packages/cli/README.md):

  ```sh
  npx --package @vim3d/cli vim3d-cli render docs/examples/camera-path.vim3d --t 0.05,0.55 --out shots
  ```

  To evaluate the authored progress and the rest of the scene at each frame,
  use `--frames 0-240` instead of `--t 0.05,0.55`. `--t` uses
  `EvaluateFrameOptions.cameraProgress`, `{ camera, progress }`, which
  replaces the progress expression of the named camera (canonical object
  path) for that evaluation; it is an error if that camera has no active
  follow path at the frame.
- **Look-at.** Let `d = normalize(targetWorld - subjectWorld)` where
  the two positions are the corresponding origins. Coincident origins
  leave the subject's unconstrained orientation unchanged. The up hint
  is world +Y unless supplied by the camera's authored `up` or by a
  stored constraint's world-space up prop. A zero hint, or a normalized
  hint with `abs(dot(hint,d)) >= 1 - 10⁻⁸`, uses the world axis least
  aligned with `d` (ties X, Y, Z). Set `z = d` for geometry and nulls;
  set `z = -d` for cameras, spot and area lights and beams. Then `x = normalize(up × z)`,
  `y = z × x`, and `R_lookat = [x y z]` in world space. Point,
  directional, ambient and hemisphere lights are not valid look-at subjects.

For a positive uniform-scale parent, compute the local rotation as
`R_local = inverse(R_parent) × R_lookat`. For a nonuniform or reflected
parent, use its full invertible world linear transform `A`. Set
`z_local = normalize(inverse(A) × z) × sign(Sz)`; project
`inverse(A) × y` perpendicular to `z_local`, normalize it, and
multiply by `sign(Sy)` to get the local up axis. Form the local X axis
as up cross Z and recompute Y as Z cross X. Apply the same signed-axis
rule if the subject itself has negative Y or Z scale under a uniform
parent. Zero Y/Z scale or a singular parent is an error for a noncoincident
look-at. This keeps local scale unchanged and the transformed forward axis
aimed at the target. Under shear or nonuniform scale the resulting world
matrix need not have orthogonal columns; matching every world basis axis
exactly and preserving local scale are not in general both possible.

A look-at reads its own **position**, not its own final rotation. Two
root objects may face one another if neither's position depends on the
other's rotation. A parent aiming at a child whose position needs that
same parent rotation is a cycle. Path reads the curve world matrix,
the parent inverse, and any position expression dependencies; parenting
reads the parent's final world matrix. These
dependencies ensure a chain resolves within one frame. `children lookat`
expands to one constraint per direct transform child at compilation.

### Phase 6: Snapshot

Produce an immutable, renderer-independent snapshot. It contains frame
and time, visible scene data, authored/evaluated scalar outputs, and final
local and world transforms. Run extension nodes at this point if contexts
are registered (§7). Camera and light pose must reflect final
constraints. An exporter or `@vim3d/threejs` must consume these results,
not run a second animation or constraint pass.

## 5. Audio and spectral channels

| Tier | Source and contract |
| --- | --- |
| **1 — deterministic tables** | `@vim3d/core` accepts `.chan` files and JSON multi-channel tracks. Example: `{"sampleRate":30,"boundary":"clamp","interpolation":"linear","channels":{"bass":[0,1],"onset":[0,0]}}`. Rate is finite and positive, channels are nonempty equal-length finite arrays, and omitted sampling options use phase-2 defaults. Authors can supply `loudness`, `bass`, `mid`, `treble`, `onset`, `travel`, or any valid port names. |
| **2 — host-analyzed audio** | The `/audio` nodes in §7 (`audio:file`, `audio:mic`, `audio:fft`, `audio:envelope`) publish features the host supplies per frame in `EvaluateFrameOptions.audio`. Core does not decode or analyze audio, so results are portable only when the host supplies recorded features. |
| **3 — live channels** | Declare ports in `CompileOptions.liveChannels`, e.g. `{ music: ['bass', 'mid'] }`, to create `/ch/music` with those ports. Supply each frame's numbers in `EvaluateFrameOptions.liveChannels`, keyed by channel name or path, as `{ bass: 0.4, mid: 0.1 }` or `{ timestamp, values }`; a missing value is an error. Off-time reads of a live channel (`chf`, `cht`, a `register` with non-default frequency or shift) are errors, and `evaluateFrame(..., { deterministic: true })` rejects a scene with live channels. Imported scenes do not receive the host's live channels. |

These tiers do not make video frames an audio playback clock. Input
resolution and audio I/O belong to the host; playback, mixing, device
permissions, and media container output are outside this contract.

## 6. Core contract and conformance

These TypeScript shapes describe the API boundary.

```ts
interface Diagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: { readonly file: string; readonly line: number };
  readonly dependencyPath?: readonly string[];
}
interface EvaluationGraph {
  readonly name: string;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}
interface CompiledScene {
  readonly fps: number;
  readonly frameCount?: number;
  readonly graph: EvaluationGraph;
  readonly ranges?: Readonly<Record<string, { readonly min: number; readonly max: number; readonly mode: 'clamp' | 'error' }>>;
  readonly liveChannels: readonly string[];
  readonly view?: {
    readonly camera?: string;
    readonly backgroundColor?: readonly [number, number, number];
    readonly display?: 'none';
    readonly transform?: 'standard' | 'agx';
  };
  readonly world?: {
    readonly origin?: { readonly lat: number; readonly lon: number; readonly elevation: number };
    readonly datetime?: string;
    readonly timezone?: string;
    readonly timescale: number;
    readonly sky: boolean;
    readonly skyLighting?: boolean;
    readonly sun: boolean;
    readonly skyLightIntensity?: number;
    readonly sunIntensity?: number;
    readonly haze?: { readonly density: number; readonly color: readonly [number, number, number]; readonly anisotropy: number; readonly height: number };
    readonly environment?: EnvironmentSettings;
  };
  readonly ambientOcclusion?: { readonly enabled: boolean; readonly radius: number; readonly strength: number };
  readonly pathTracing?: PathTracingSettings;
}
interface FrameSnapshot {
  readonly frame: number;
  readonly time: number;
  readonly fps: number;
  readonly objects: readonly ObjectSnapshot[];
  readonly cameras: readonly ObjectSnapshot[];
  readonly lights: readonly ObjectSnapshot[];
  readonly channels: Readonly<Record<string, number>>;
  readonly contexts?: Readonly<Record<string, readonly ContextNodeSnapshot[]>>;
  readonly displayTransform?: 'standard' | 'agx';
  readonly world?: {
    readonly origin?: { readonly lat: number; readonly lon: number; readonly elevation: number };
    readonly timezone?: string;
    readonly time?: string;
    readonly epochMs?: number;
    readonly sun?: { readonly azimuth: number; readonly elevation: number; readonly direction: readonly [number, number, number] };
    readonly daylight: number;
    readonly sky: boolean;
    readonly skyLighting: boolean;
    readonly sunLight: boolean;
    readonly skyLightIntensity: number;
    readonly sunIntensity: number;
    readonly haze?: { readonly density: number; readonly color: readonly [number, number, number]; readonly anisotropy: number; readonly height: number };
    readonly environment?: EnvironmentSettings;
  };
  readonly ambientOcclusion?: { readonly enabled: boolean; readonly radius: number; readonly strength: number };
  readonly pathTracing?: PathTracingSettings;
}
type Result<T> = { readonly value: T } |
  { readonly diagnostics: readonly Diagnostic[] };
declare function compileScene(source: SceneSource, options?: CompileOptions): Result<CompiledScene>;
declare function evaluateFrame(scene: CompiledScene, frame: number, options?: EvaluateFrameOptions): Result<FrameSnapshot>;
```

`GraphNode` and `GraphEdge` follow §2. `SceneSource` carries root path
and text; compile options supply asset lookup, FPS, optional frame count,
live channel declarations, and optional extension context definitions.
`ranges` is keyed by parameter path (`range`, §3), `liveChannels` lists the
declared live channel paths, and `cameras` and `lights` are the entries of
`objects` of those kinds. `EnvironmentSettings` and `PathTracingSettings`
hold the `world environment` and `pathtrace` settings of §1.
The compiled scene also owns its immutable assets, setup, and event plan.
`ObjectSnapshot` carries canonical path, kind, optional parent path, final
local and world matrices, scalar parameters, and the applicable geometry,
visibility, camera, light, beam, and material data. A frame number must be a
nonnegative safe integer and, if length is supplied, less than that length.

Store fixtures under `conformance/v2/`. Use
`cases/<case>.vim3d` and adjacent input assets; put expected snapshots or
diagnostics in `expected/<case>.json`. A fixture specifies its FPS and
requested frames or relies on defaults documented with the case.
Core Jest tests should read these fixtures and compare identifiers and
diagnostics exactly, with an absolute numeric tolerance of `1e-6` for
snapshots. Expected results must follow this specification.

Coverage should include frame-zero events and quoted tokens; signed,
fractional and wrapped/clamped samples; rotation start and bounded
drivers; expression precedence and forbidden syntax; independent objects
and reversed-order reference chains; ambiguous writes and cycle paths;
curve and follower parents; explicit look-at up, degenerate directions
and scaled parents; replay versus sequential stepping; and a multi-output
recorded audio-feature table.

For example, with the following scene and a `ramp.chan` containing the two
rows `0 0.25` and `1 0.75`, the camera remains independent of the sphere.

```text
load channel ramp.chan
name ramp
add sphere 4
name hero
at 0 s hero
at 0 position 3 0 0
expr /obj/hero/ty "8 * ch('/ch/ramp')"
```

At frames 0, 1, and 2, `/obj/hero` has local and world translations
`(3,2,0)`, `(3,6,0)`, and `(3,2,0)` respectively.

## 7. Context registry

A host supplies plugin definitions through `CompileOptions.contexts`.
Each definition has a distinct `name` matching `^[a-z][a-z0-9_-]*$` (without
the slash), a `stage`, and a list of `nodeTypes`. The names `obj`, `ch`,
`sim`, `audio`, and `img` are reserved. One `{ name: 'geo', stage: 'geo', nodeTypes }`
entry can extend the built-in geometry context. It cannot replace built-in
node types; the namespace prefix of a type need not match its context.
`BUILTIN_CONTEXTS` lists the built-ins, including the reserved `sim` entry.
`createContextRegistry(extensions?)` provides the combined definitions by
name. There is no fixed limit on the number of contexts.

The order is **audio → channels → geometry → objects → media → projectors → evaluate plugins →
output plugins**. Dependencies cannot reach a later stage; cycles are
invalid even within one stage.

- **`geo`** nodes run with built-in geometry nodes before objects. Their
  evaluators must be pure functions of their declared inputs and props
  because results may be reused when the inputs are unchanged.
- **`evaluate`** nodes run after built-in channels, objects, and constraints.
  They are pure per-frame computations. They can read built-in values and
  other evaluate-stage outputs through declared inputs.
- **`output`** nodes are sinks. They run after all evaluate-stage nodes
  and receive the complete evaluated frame before any output nodes run.
  No node can read an output-stage port. Output side effects and safety
  gates belong to the plugin or host runner, not to scene text; scene
  props and inputs cannot disable a host safety gate.

Each node type has a unique `category:name` within its context. Its
`inputs` and `outputs` declare named ports of type `number`, `vector3`,
`matrix4`, `boolean`, `string`, or `object`. Vectors and matrices contain
3 and 16 finite numbers respectively, with matrices in column-major order.
Its `props` declare named `string`, `number`, `boolean`, or `object` values
with optional `default` and `required` fields. Object values are JSON objects
or arrays. The synchronous `evaluate(ctx)` callback receives frozen
`path`, `frame`, `time`, `fps`, `props` and `inputs`, with `snapshot` on
output nodes only. Undriven inputs and unset optional props are absent.
Return a record of all declared outputs, or return nothing for a node
with no outputs. All numbers in outputs must be finite.

| Setup command | Meaning |
| --- | --- |
| `node /CTX/NAME TYPE` | Create a node in a registered context and make it current. |
| `set KEY VALUE` or `set /CTX/NAME/KEY VALUE` | Set a declared prop. Strings follow the scene word rules; object values use a JSON literal. A later setting overrides an earlier one. |
| `connect SOURCE /CTX/NAME/INPUT` | Wire a typed output to an extension input of the same type. |
| `expr /CTX/NAME/INPUT "EXPRESSION"` | Drive a numeric extension input with the expression grammar in §3. |

Use `select /CTX/NAME` to make an existing extension node current. Channel
sources use `/ch/NAME/PORT` (or the sole-value shorthand). Object sources
use `/obj/NAME/PARAM`, `/obj/NAME/localMatrix`, `/obj/NAME/worldMatrix`,
or `/obj/NAME/snapshot`. Extension sources use `/CTX/NAME/PORT`.
In an extension expression, `ch()` reads a numeric source at the current
frame; `chf()` and `cht()` still read only built-in channels. Built-in
expressions cannot read plugin outputs.

Core validates registrations, names, types, stages, required props, and
single drivers at compile time. The typed execution graph exposes each extension node
with its context, type, declared ports and configured props, and an edge
for each source read by an input, including reads in expressions. Cycles
are diagnosed with an ordered dependency path. Within each stage, core
runs nodes in topological order with the canonical tie-break from §4.

When a built-in context node is authored or a plugin context is
registered, `FrameSnapshot.contexts` maps context names
(without slashes) to arrays of `ContextNodeSnapshot`, sorted by canonical
path. Each entry contains `path`, `context`, `type`, `stage`, `props`,
`inputs`, and `outputs`. The snapshot and nested values are immutable.
Otherwise, `contexts` is omitted. Object and channel snapshots keep their
existing fields.

### Audio nodes

| Type | Props (defaults) | Inputs | Outputs |
| --- | --- | --- | --- |
| `audio:file` | Required string `asset`, `gain` (1) | — | `signal` (object), `rms`, `peak` |
| `audio:mic` | Optional string `device`, `gain` (1) | — | `signal` (object), `rms`, `peak` |
| `audio:fft` | `fftSize` (2048), `smoothing` (0.8) | `signal` (object) | `bass`, `mid`, `high`, `centroid`, `flux`, `spectrum` (object) |
| `audio:envelope` | `attack` (0.01), `release` (0.1) in seconds | `value` | `value` |

Unmarked ports and props are numeric. Audio nodes can only read other
audio nodes. The host owns device access, decoding, FFT, and stateful
envelope analysis. `EvaluateFrameOptions.audio` supplies a map of
`AudioFrameData` by audio node path (preferred) or name: optional `rms`,
`peak`, `bass`, `mid`, `high`, `centroid`, `flux`, and `spectrum` (an
array of numbers). File and mic nodes emit a signal record with gain-scaled
RMS and peak. FFT outputs use supplied features or zero (empty array for
spectrum); the envelope emits supplied RMS or passes through its input
(zero if undriven). Core does not capture or analyze audio.

`ch('/audio/NAME/PORT')` reads a numeric value at the current frame in a
channel, object, or eligible registry-node expression. Off-frame sampling
of a channel that depends on audio is not supported. Numeric audio
ports can drive a channel or object parameter through `connect`. Audio
and channel ports can also connect to geometry or plugin inputs of
matching type.

### Media and projectors

The `/img` context is separate from the numeric `/ch` network. Its nodes
declare a required string prop `asset` and publish an object on `media`.
Core does not open or decode the asset; paths are relative to the scene
that declares them, like texture assets.

| Type | Asset and sampling |
| --- | --- |
| `img:image` | Still image. Sample `time` is always 0. |
| `img:video` | MP4 video. Sample `time` is scene time `$T = frame / sceneFps` plus optional nonnegative `start` seconds (default 0); past the end, hold the last frame. |
| `img:sequence` | Quoted filename pattern with one run of `#`, e.g. `"slides-####.png"`. `fps` (24), `first` (0), `count` (1), and `start` (0 seconds) select `first + min(count - 1, floor(($T + start) * fps))`; the placeholder width is the minimum number of digits. The sample contains the resolved filename, the file's frame number, and its time from the first sequence frame. |

`obj:projector` is a dedicated digital asset, independent of beams. Connect
an `/img` node's `media` output to its required object input `source`. All
numeric props have matching numeric input ports for live drivers or `expr`;
a driven input overrides its prop. Stored graphs retain these settings.
A panel can use `applySceneCommand(..., 'set KEY VALUE', path)` to edit props
and `connect /img/NAME/media /obj/NAME/source` to replace the source wire.

| Props | Meaning and defaults |
| --- | --- |
| `tx`, `ty`, `tz` | Position in scene metres (all 0). |
| `pan`, `tilt`, `roll` | Angles in degrees (all 0). With zero angles the projector faces −Z; positive pan turns towards +X, positive tilt towards +Y, and positive roll turns the horizontal raster axis towards its vertical axis. |
| `fovX`, `fovY` | Full horizontal and vertical fields of view at zero keystone (40°, 25°), strictly between 0° and 180°. |
| `keystoneX`, `keystoneY` | Perspective correction (both 0), with sum of absolute values below 1. For raster coordinates `u, v` in [−1, 1], the nominal angular slopes are divided by `1 + keystoneX * u + keystoneY * v`. |
| `brightness` | Nonnegative intensity multiplier (1; 0 disables projection). |
| `range` | Positive maximum throw distance in metres (100), measured along each ray. |

```
node /img/pattern img:video
set asset pattern.mp4
node /obj/projector obj:projector
set ty 3
set fovX 48
set fovY 28
connect /img/pattern/media /obj/projector/source
```

The projector publishes evaluated optics, orientation, and media sample
on `projector` in `FrameSnapshot.contexts.obj` (read via `frameProjectors`).
Three.js shows a frustum and an additive surface preview, seeking a
`THREE.VideoTexture` by scene time for video (serve MP4s with HTTP byte-range
support). Its preview does not cast
projector shadows. Blender Cycles renders a textured spot with real shadows;
video decoding uses `ffmpeg` and `ffprobe` on PATH.

`inspectProjector` in `@vim3d/core` casts a grid through raster cell centers.
Pass target IDs and world-space triangle meshes and/or the footprints
and terrain used by `inspectBeam`. The nearest hit per ray is reported:
target hits are on-target, non-target object hits beyond the nearest
sampled target plane are overspray, and other hits are obstructions.
A rear surface in shadow is not counted. With no sampled target depth,
non-target hits are obstructions. Increase the grid resolution or reduce
the footprint/terrain sampling interval for small details.

To try [the projector scene](examples/projector.vim3d), copy it into a
working directory and generate a test clip alongside it:

```sh
ffmpeg -f lavfi -i testsrc2=size=320x180:rate=24 -t 2 -pix_fmt yuv420p pattern.mp4
vim3d-blender projector.vim3d --frame 12 -o projection.png
```

### Geometry nodes

`source:tiles` publishes a serializable reader descriptor on its object
output `source`. Compilation and evaluation do not fetch data:

```
node /geo/buildings-data source:tiles
set config {"kind":"socrata","url":"https://example.com/resource/demo.geojson","bounds":[-75.1,40,-75,40.1],"origin":{"lat":40,"lon":-75,"elevation":0},"minZoom":12,"maxZoom":17,"idField":"id","geomField":"shape"}
```

The required object prop `config` and its output edges round-trip in the
storage graph. A host supplies the reader for `kind` and connects this
output to a tile-aware geometry builder's `source` input. If the host
declares named secondary object inputs on the builder, additional
`source:tiles` outputs may connect to those inputs with ordinary `connect`
statements and storage graph edges. The primary `source` input determines
the viewport grid and scene origin for the builder. Bounds are WGS84
`[west,south,east,north]`; the origin defines the local scene frame.
For the standard query-tile host, a secondary source's `config` may specify
`"marginMeters": 250` to expand its query around the primary cell by an
approximate distance in metres. The expanded bbox is clipped to the
secondary bounds, and a request that would cover the entire secondary
extent is skipped. The primary query and requested zoom are unchanged.

#### Scene primitives

Create geometry with `add`, then use `name` to give it a stable reference
and edit its transform and material while it is current.

| Command | Geometry in local space |
| --- | --- |
| `add cube` | A 10-metre cube with opposite corners at (0, 0, 0) and (10, 10, 10). |
| `add sphere [R [RY [DETAIL]]]` | A sphere centered at the origin, radius 10 by default. `RY` defaults to `R`; unequal radii give an ellipsoid. The tessellation detail defaults to 32. |
| `add grid` or `add grid W H` | An XY plane centered at the origin, 200 by 200 metres if no dimensions are given. |
| `add grid N` or `add grid NX NZ SPACING [X [Z]]` | An XZ grid with `NX` by `NZ` points (or `N` points on each axis), starting at `(X, 0, Z)`. The offsets default to zero, and spacing is 10 metres in the one-operand form. |
| `add circle [R [DETAIL]]`, `add ellipse [RX [RY [DETAIL]]]` | Closed outlines centered at the origin in the XY plane. Defaults are radius 10, radii 10 and 15, and detail 32. |
| `add circleFace [RX [RY [DETAIL]]]`, `add ellipseFace [DETAIL]` or `add ellipseFace RX RY [DETAIL]` | Filled XY discs, with default radii 10 and 10 for a circle, 20 and 10 for an ellipse, and detail 32. |
| `add ring [R [DETAIL]]` or `add ring RX RY DETAIL [WIDTH]` | An XY annulus, centered at the origin. Radius defaults to 10 and detail to 32. |

Author a curve with `begin draw` (or `begin`), one XYZ vertex per line,
then `end`. A vertex may be bare or prefixed with `point`, `vertex` or `v`.
The curve becomes current and is not implicitly closed. Repeat the first
vertex at the end if a closing segment is needed.

```text
begin draw
0 0 0
5 2 0
10 0 0
end
name Arc
```

Use [profile sweep](#profile-sweep) and
[footprint extrusion](#footprints-extruded-and-explicit-meshes) to build
surfaces and [copy to points](#copy-to-points) to instance geometry along a curve.

#### Architectural primitives

Use `add gable [WIDTH [DEPTH [HEIGHT [OVERHANG]]]]`,
`add hip [WIDTH [DEPTH [HEIGHT [OVERHANG]]]]`, or
`add baywindow [WIDTH [DEPTH [HEIGHT [ANGLE]]]]` in setup to create a
geometry object. The equivalent `/geo` nodes use the named props below.
Both forms produce a descriptor `{ primitive, args }` with the primitive
name and all four arguments in command order, including defaults. Objects
use ordinary transforms and materials.

All dimensions are positive finite lengths in local scene units. A roof
has its underside at `y = 0`, with its rectangular eaves centered on the
origin in XZ. Width is along X, depth along Z, and the eave dimensions
are `width + 2 × overhang` and `depth + 2 × overhang`. Overhang is
nonnegative. Height is the rise from the eaves to the ridge. A gable has
two sloping sides and vertical triangular ends, with its ridge parallel
to Z. A hip slopes on all four sides; its centered ridge runs along the
longer eave dimension and has length `|width − depth|`. A square hip
has a single apex.

A bay window is a closed trapezoidal prism with its rear face centered
on X at `z = 0`, its base at `y = 0`, and its three exposed faces
projecting toward +Z. Width measures the rear face, depth measures the
projection, and height measures the vertical extent. Angle in degrees
is measured between a canted side and the plane of the facade, and must
be strictly between 0 and 90. The front face has width
`width − 2 × depth / tan(angle)` and must be positive. The primitive
uses one material; it does not add separate glazing or trim.

Out-of-range dimensions are rejected with `invalid-geometry` at compilation
for `add` and at evaluation for `/geo` nodes.

#### Built-in nodes

| Type | Props (defaults) | Inputs | Outputs |
| --- | --- | --- | --- |
| `geo:box` | `width`, `height`, `depth` (1 each) | — | `geometry` (object) |
| `geo:sphere` | `radius` (1), `segments` (32) | — | `geometry` (object) |
| `geo:transform` | — | `geometry` (object), `tx`, `ty`, `tz`, `rx`, `ry`, `rz` (0 each), `sx`, `sy`, `sz` (1 each) | `geometry` (object) |
| `geo:merge` | — | `a`, `b` (objects), `items` (array of geometries) | `geometry` (object) |
| `geo:copy` | `points` (object), `orient` (`full`), `instances` (`off`) | `points` (object, overrides prop), `geometry` (object, required) | `geometry` (object) |
| `geo:difference` | — | `base`, `cutters` (objects, both required) | `geometry` (object) |
| `geo:openings` | `floors`, `floor_height`, `width`, `height`, `sill`, `spacing`, `margin`, `min_facet_width`, `depth`, `mode` (see below) | `base` (object, required), `cutters` (object, optional) | `geometry` (object) |
| `geo:footprint` | `plan` (`rect`), `width`, `depth` (1 each), `wingWidth`, `wingDepth` (see below) | — | `geometry`, `footprint` (objects) |
| `geo:extrude` | `footprint` (object), `height` (1), `base` (0), `roof` (string) | `footprint` (object), `base` (override props) | `geometry` (object) |
| `geo:stack` | `footprint` (object), `storeys` (object, required), `base` (0), `roof` (string) | `footprint` (object, overrides prop), `base` (number, overrides prop) | `geometry` (object) |
| `geo:lsystem` | `axiom` (string, required), `rules` (array of strings, empty), `seed` (integer, required), `generations` (1), `angle` (90°), `step` (1), `marks` (string, empty), `tropism` (`[0, -1, 0]`), `bend` (0°) | — | `geometry`, `polylines`, `polygons`, `footprint`, `points` (objects) |
| `geo:tube` | `paths` (object), `radius` (1), `sides` (6), `bark` (0), `ridges` (0), `detail` (`mesh`), `pattern` (`furrowed`), `color`, `barkColor` (`#rrggbb` strings), `seed` (0) | `paths` (object, overrides prop) | `geometry` (object) |
| `geo:leaf` | `length` (1), `width` (0.25), `arch` (30°), `fold` (0.2), `twist` (0°), `segments` (5), `stalk` (0), `shade` (1), `lobes` (0), `lobeDepth` (0.5), `wave` (0), `veins` (0), `shape` (`lance`), `color`, `tipColor`, `ribColor`, `edgeColor`, `veinColor` (`#rrggbb` strings), `detail` (`mesh`), and for `detail image`: `venation` (`pinnate`), `teeth` (0), `toothDepth` (0.15), `holes` (0), `resolution` (128), `seed` (0); for `shape taper`: `baseTaper` (0.6), `tipTaper` (1) | — | `geometry` (object) |
| `geo:flower` | `petals` (5), `length` (0.1), `width` (0.05), `open` (65°), `curl` (25°), `layers` (1), `center` (0.02), `fold` (0.15), `shade` (1), `shape` (`spoon`), `color`, `tipColor`, `edgeColor`, `centerColor` | — | `geometry` (object) |
| `geo:fruit` | `size` (0.08), `length` (1), `stalk` (0.02), `sides` (8), `shade` (1), `color`, `tipColor` | — | `geometry` (object) |
| `geo:stamp` | `type` (string, required), `props`, `bind`, `points` (objects), `orient` (`full`) | `points` (object, overrides prop) | `geometry` (object) |
| `geo:plant` | `kind` (string) or `definition` (object), `height`, `spread`, `age`, `thickness` (numbers), `params` (object), `seed` (1), `detail` (`mesh` or `image`) | — | `geometry`, `stems`, `leaves`, `points`, `polylines` (objects) |
| `geo:lawn`, `geo:hedge`, `geo:bed` | `kind` (string), numbers that are the kind's when -1, colours (strings), `seed` (0), `far`; `outline` (object) on a lawn and a bed, `path` (object) on a hedge, `plants` (object) and `detail` (string) on a bed. From `@vim3d/plants`: see "Planting that covers ground" under Plants. | | `geometry` (object); `geo:bed` also `points` |
| `geo:pattern` | `kind` (string) or `definition` (object), `params`, `colors` (objects), `seed` (0), `resolution` (128), `size`, `time` (0), `width` (2), `depth` (2), `lie` (`flat`). Installed by `@vim3d/patterns`: see Patterns below. | `geometry` (object, optional) | `geometry`, `image`, `normal`, `roughness` (objects) |
| `geo:clouds` | `kind` (`cumulus`) or `definition` (object), `coverage`, `softness`, `height` (each −1: the kind's own), `scale` (1), `reach` (14), `wind` (270), `speed` (0), `opacity` (1), `horizon` (−1: the kind's own), `seed` (0), `resolution` (256), `params`, `colors` (objects). Installed by `@vim3d/patterns`: see Clouds below. | `time` (number, optional) | `geometry`, `image` (objects) |
| `geo:water` | `kind` (`lake`) or `definition` (object), `width` (40), `depth` (40), `level` (0), `calm` (1), `wind` (0), `cuts` (64), `seed` (0), `resolution` (256), `params`, `colors` (objects). Installed by `@vim3d/patterns`: see Water below. | `time` (number, optional) | `geometry`, `image`, `normal` (objects) |
| `geo:junction` | *input* `time` (number); `time` (0), `kind` (`cross`; `tee`, `bend`) or `arms` (a list of `east`, `west`, `south`, `north`), `street` (`residential`), `cross` (as `street`), `length` (0), `crossLength` (−1: as `length`), `corner` (1.5), `crosswalk` (3), `crossing` (`zebra`), `control` (`none`; `stop`, `signals`), `trees` (−1), `cars` (−1), `traffic` (−1), `people` (−1), `far` (0), `seed` (0). See Streets below. | | `geometry`, `lanterns`, `trees`, `lamps` (objects) |
| `geo:grid` | *input* `time` (number); `time` (0), `columns` (2), `rows` (2), `width` (100), `depth` (60), `street`, `cross`, `lot` (8), `lotDepth` (20), `edges` (`open`; `closed`), `ground` (`paved`; `none`), `fronts` (`all`; `along`), and `corner`, `crosswalk`, `crossing`, `control`, `trees`, `cars`, `traffic`, `people`, `far`, `seed` as a junction has them. See Streets below. | | `geometry`, `lanterns`, `trees`, `lamps`, `lots`, `blocks` (objects) |
| `geo:street` | *input* `time` (number); `kind` (`residential`) or `definition` (object), `length` (60), `trees` (−1: the kind's own), `cars`, `traffic`, `people` (numbers: the kind's own), `time` (0), `far` (0), `seed` (0), `road`, `walk`, `furniture` (objects). Installed by `@vim3d/streets`: see Streets below. | | `geometry`, `lanterns`, `trees`, `lamps` (objects) |
| `geo:road` | `kind` (`two-way`) or `section` (object: a list of lanes); lengths and colours, the kind's unless set; `centre`, `crosswalks`, `crossing`, `stops`, `ways`, `traffic` (strings). From `@vim3d/streets`; see below. | | `geometry` (object) |
| `geo:curb`, `geo:sidewalk` | Lengths and colours, each with a value of its own; `geo:curb` has `paint` (string), `geo:sidewalk` has `paving` (string), `drives` and `zones` (objects). From `@vim3d/streets`; see below. | | `geometry` (object); `geo:sidewalk` also `trees` |
| `geo:line`, `geo:marking`, `geo:cover`, `geo:patch` | `kind` (string: the part's first kind), the part's numbers (the kind's unless set) and colours (strings); `geo:cover` and `geo:patch` take a `definition` (object); `geo:line` has `path` (object), `geo:marking` has `text` (string). From `@vim3d/streets`; see below. | | `geometry` (object) |
| `geo:bench`, `geo:lamp`, `geo:signal`, `geo:bollard`, `geo:bin`, `geo:hydrant`, `geo:bike-rack`, `geo:planter`, `geo:meter`, `geo:sign`, `geo:mailbox`, `geo:tree-grate`, `geo:shelter`, `geo:pole`, `geo:cone`, `geo:barrier`, `geo:newsbox` | `kind` (string: the part's first kind) or `definition` (object), the part's numbers (none with a value of its own: the kind's is used unless one is set) and colours (strings); `geo:signal` has `lit` (`green`); `geo:sign` has `text` and `cross`, and `geo:newsbox` `text` (strings). From `@vim3d/streets`; see below. | | `geometry` (object); `geo:lamp` and `geo:signal` also `lantern` and `points`; `geo:planter` also `points` |
| `geo:car`, `geo:motorcycle`, `geo:tram` | `kind` (string: the first kind) or `definition` (object), the vehicle's numbers (none with a value of its own: the kind's is used unless one is set) and colours (strings); `geo:car` and `geo:motorcycle` have their choices (strings: the kind's own); `geo:tram` has `text` (string). From `@vim3d/vehicles`; see below. | | `geometry` (object); `geo:car` also `glass` |
| `geo:bridge` | `kind` (`suspension`; `grand`, `footbridge`) or `definition` (object), `span`, `side`, `width`, `height`, `tower`, `clear`, `lanes`, `lane`, `walk`, `depth`, `leg`, `tiers`, `crossbars`, `cable`, `hanger`, `hangers`, `far` (numbers: the kind's own), `deck` (`girder`; `truss`), `ends` (`blocks`; `open`), `railing` (`bars`; `none`), `color`, `slab`, `road`, `line`, `center`, `paving`, `pier` (colours) | `geometry`, `lamps` (places) |
| `geo:viaduct` | `kind` (`road`; `rail`, `arches`) or `definition` (object), `length`, `width`, `height`, `piers`, `pier`, `depth`, `lanes`, `lane`, `tracks`, `far` (numbers: the kind's own), `form` (`beams`; `arches`), `parapet` (`wall`; `bars`, `none`), `color`, `road`, `line`, `center`, `paving`, `ballast`, `rail`, `sleeper` (colours) | `geometry` |
| `geo:playground` | `kind` (`neighbourhood`; `pocket`, `adventure`) or `definition` (object), `width`, `depth`, `swings`, `slides`, `climbers`, `pods`, `fence`, `gate`, `seed` (numbers: the kind's own), `surface` (`rubber`; `sand`, `bark`), `floor`, `track`, `podColor`, `color`, `fenceColor` (colours) | `geometry` |
| `geo:swings` | *input* `swing` (number); `kind` (`pair`; `row`, `tot`) or `definition` (object), `seats`, `height`, `bay`, `swing` (numbers: the kind's own), `seat` (`belt`; `bucket`), `color`, `seatColor`, `chain` (colours) | `geometry` |
| `geo:slide` | `kind` (`straight`; `wave`, `tot`) or `definition` (object), `height`, `length`, `width`, `bumps` (numbers: the kind's own), `color`, `chute`, `deck` (colours) | `geometry` |
| `geo:climber` | `kind` (`dome`; `net`, `helix`) or `definition` (object), `radius`, `height`, `bars`, `rings` (numbers: the kind's own), `form` (`dome`; `net`, `helix`), `color`, `net` (colours) | `geometry` |
| `geo:fountain` | `kind` (`basin`; `tiered`, `square`) or `definition` (object), `radius`, `rim`, `wall`, `tiers`, `jets`, `spray` (numbers: the kind's own), `plan` (`round`; `square`), `color`, `water`, `sprayColor` (colours) | `geometry`, `stone`, `water` |
| `geo:monument` | `kind` (`statue`; `column`, `obelisk`) or `definition` (object), `height`, `base`, `width`, `steps`, `figure` (numbers: the kind's own), `form` (`block`; `column`, `obelisk`), `pose` (`idle`; `wave`, `look-up`, `stroll`), `color`, `bronze` (colours) | `geometry` |
| `geo:steps` | `kind` (`flight`; `terrace`, `ramp`) or `definition` (object), `width`, `rise`, `steps`, `tread` (numbers: the kind's own), `sides` (`walls`; `open`, `rails`), `color`, `rail` (colours) | `geometry` |
| `geo:plaza` | `kind` (`square`; `court`, `terrace`) or `definition` (object), `width`, `depth`, `panel`, `band`, `border`, `raised`, `seed` (numbers: the kind's own), `paving` (`panels`; `checker`, `plain`), `color`, `bandColor`, `borderColor` (colours) | `geometry` |
| `geo:person` | *input* `travel` (number); `kind` (`commuter`) or `definition` (object), `travel`, `stride`, `wander`, `seed` (numbers: walking, below), `path` (object), the build's numbers `height`, `shoulders`, `depth`, `limbs`, `head` (none with a value of its own: the kind's is used unless one is set), the choices `pose`, `outerwear`, `hair`, `hat`, `bag`, `carries`, `glasses` (strings: the kind's own), `turns` (object) and colours (strings). From `@vim3d/people`; see below. | | `geometry` (object) |
| `geo:row` | `kinds` (list; the four San Francisco kinds), `count` (6), `lot` (8), `depth` (14), `gap` (0.3), `setback` (−1), `variety` (8), `detail` (`lod`; `full`, `panels`, `mass`), `near` (120), `far` (420), `cell` (64), `surfaces` (`mesh`), `seed` (1), and `params`, `parts`, `colors`, `paint`, `floors` for every building. See "Rows" under Buildings. | `points` (object, overrides prop) | `geometry`, `glass` (objects) |
| `geo:blocks` | *inputs* `lots`, `eye` (objects); `lots` (list, required), `kinds`, `towers`, `houses` (lists), `floors` (3), `storey` (3.3), `tall` (7), `house` (10), `base` (0), `near` (120), `far` (420), `seed` (1), `detail` (`panels`; `full`, `mass`, `auto`, `lod`), `eye` (`[0, 0, 0]`), `fronts` (`all`; `facing`, `one`), `params`, `parts`, `colors` (objects), `paint` (string) | `geometry`, `glass` |
| `geo:lit` | *input* `glass` (geometry); `share` (0.4), `cool` (0.2), `reach` (1), `dim` (0.45), `seed` (0) (numbers), `warmColor` (`#ffcf8a`), `coolColor` (`#cfe3ff`) (colours) | `lit`, `warm`, `cool`, `dark` |
| `geo:building` | `kind` (string) or `definition` (object), `floors`, `width`, `depth` (numbers), `params`, `colors`, `parts` (objects), `paint` (string), `seed` (1), `detail` (`full`), `footprint` (object), `fronts` (`facing`). From `@vim3d/buildings`; see below. | `footprint` (object) | `geometry`, `glass`, `points` (objects) |
| `geo:grammar` | `rules` (object, required), `start` (string), `width` (10), `height` (0), `depth` (10), `params`, `colors` (objects), `seed` (1), `footprint` (object), `fronts` (`facing`). From `@vim3d/buildings`; see below. | `footprint` (object) | `geometry`, `glass`, `points` (objects) |
| `geo:window`, `geo:door`, `geo:roof`, `geo:siding`, `geo:cornice`, `geo:panel`, `geo:stairs`, `geo:deck`, `geo:fence`, `geo:portico`, `geo:chimney`, `geo:bracket`, `geo:frieze`, `geo:balustrade`, `geo:column`, `geo:shingles`, `geo:pediment`, `geo:turret`, `geo:storefront` | The parts of a building, from `@vim3d/buildings`; see "Buildings" below. | — (`geo:roof`: `footprint`) | `geometry` (object); a window, a door, a roof, a pediment, a turret and a storefront also `glass` |
| `geo:mesh` | `positions` (object, required), `indices`, `uvs`, `normals`, `colors` (objects), `smooth` (boolean) | — | `geometry` (object) |
| `geo:terraform` | `grid` (object), `edits` (array, defaults to `[]`) | `grid`, `edits` (override props) | `grid` (object) |
| `geo:heightfield` | `grid` (object) | `grid` (object, overrides prop) | `heightfield`, `geometry` (objects) |
| `geo:height-sample` | `x`, `z` (0 each) | `heightfield` (object, required), `x`, `z` (override props) | `height` (number) |
| `geo:drape` | `feature`, `points` (objects), `spacing` (smaller grid spacing), `offset` (0), `footprintRadius` (0) | `heightfield` (object, required), exactly one of `feature` or `points` by wire or prop (objects; wires override props) | `feature`, `geometry`, `points` (objects) |
| `geo:projection-map` | `drawing`, `plane` (objects), `spacing` (see below), `offset` (0) | exactly one of `heightfield` or `target` (objects), `drawing` (object, overrides prop) | `feature`, `geometry` (objects) |
| `geo:project` | `plane` (object, required), `drawing` (object), `spacing` (optional), `offset` (0) | `target` (object, required), `drawing` (object, overrides prop) | `feature`, `geometry` (objects) |
| `geo:sweep` | `path`, `profile` (objects), `closed` (inferred from path), `profileClosed` (true) | `path`, `profile` (objects, override props) | `geometry` (object) |
| `geo:offset` | `curve` (object), `distance` (0), `miterLimit` (4) | `curve` (object), `distance` (number); both override props | `curve`, `geometry` (objects) |
| `geo:noise` | `x`, `z` (0 each), `algorithm` (`perlin`), `seed` (0), `frequency` (1), `amplitude` (1), `octaves` (1), `lacunarity` (2), `persistence` (0.5), `axis` (`y`) | Optional `geometry` (object); each prop can also be driven as an input of the same type | `value` (number), `geometry` (object) |
| `geo:place` | `point` (object), `orient` (`full`) | `geometry` (object, required), `point` (object, overrides prop) | `geometry` (object) |
| `geo:resample` | `curve` (object), exactly one of `length` or `count` (number), `loop` (boolean), `phase` (number) | `curve` (object), `phase` (number), override props | `geometry` (object), `points` (object) |
| `geo:point-tint` | `points`, `baseColor` (objects), `radius` (number) | `geometry`, `points` (objects), `radius` (number); inputs override props | `geometry` (object) |
| `geo:jitter` | `seed` (safe integer, required), `points` (object), `x`, `y`, `z`, `along`, `side`, `scale` (0 each) | `points` (object), each number prop as an input of the same name; all override props | `points`, `geometry` (objects) |
| `geo:attribute-random` | `seed` (safe integer, required), `attributes` (array, required), `points` (object) | `points` (object, overrides prop) | `points`, `geometry` (objects) |
| `geo:attribute-set` | `attributes` (array, required), `points` (object) | `points` (object, overrides prop) | `points`, `geometry` (objects) |
| `geo:point-filter` | `points`, `obstacle` (objects), `clearance` (0), `overlapRadius` (0) | `points`, `obstacle` (objects, override props) | `points` (object) |
| `geo:gable` | `width` (4), `depth` (6), `height` (2), `overhang` (0) | — | `geometry` (object) |
| `geo:hip` | `width` (4), `depth` (6), `height` (2), `overhang` (0) | — | `geometry` (object) |
| `geo:baywindow` | `width` (2), `depth` (0.5), `height` (1.5), `angle` (45°) | — | `geometry` (object) |

Geometry outputs are immutable descriptors: primitives carry `primitive`
and `args`, transforms wrap a descriptor with `translate`, optional
`rotate`, and `scale` vectors, and merges group descriptors in input order.
Transforms use `T · R · S`, with `rotate` in degrees in XYZ Euler order
(`R = Rx · Ry · Rz`). Use
`connect /geo/NAME/geometry /obj/NAME/geometry` to instance a descriptor
on an empty `add geo` object. The graph stays in `/geo` and is visible
in `snapshot.contexts.geo`; the receiving object's snapshot carries the
descriptor as `proceduralGeometry` and its own object transforms.

`geo:merge` accepts a geometry array on `items`, including nested arrays.
It flattens the arrays in list order after any connected `a` and `b`
inputs. Empty arrays contribute no geometry.

Two more geometry values are made by nodes and drawn by a renderer:

- `{ "kind": "instances", "geometry": <one mesh>, "matrices": [...] }`:
  the mesh drawn at many places. `matrices` holds sixteen numbers for
  each place, a column at a time (the x, y and z directions it is
  turned to, each followed by 0, then its position followed by 1).
- `{ "kind": "lod", "levels": [{ "distance": 0, "geometry": ... }, ...] }`:
  the same thing at several levels of detail. Each level is drawn from
  its `distance` from the camera, in scene metres, out to the next
  level's; a level whose `geometry` is `null` draws nothing.

An `instances` value may have `levels` in place of `geometry`: a list as
`lod` has, each level one mesh or `null`. The places are then grouped by
squares of ground `cell` wide (64, left out), and each group is drawn at
the level for the distance from the camera to the middle of its places.
A long street of one house so drawn is whole where the camera is and
plain boxes at its far end, and each level's mesh is stored once.

`@vim3d/threejs` draws both, changing the level as the camera moves.
The Blender exporter sends each thing at the one level the frame's
camera is at the distance for, and a mesh drawn by several groups once.
Other renderers and exporters do not, so a node gives them only when
asked.

`geo:difference` removes one or more closed, consistently outward-wound
solids from one base solid. For multiple cutters, wire a `geo:merge` (which
can contain nested merges) to `cutters`. Each solid uses the geometry
node's local coordinates, including any upstream `geo:transform`; for
example, use a rotated box for a window opening and make it deeper than
the wall. Only the result needs an `/obj` consumer, so the cutters are not
rendered. The snapshot contains `{ kind: 'difference', base, cutters }`;
the Three.js renderer evaluates the mesh and uses the receiving object's
material for all faces, including new cut faces. Boolean operands must not
be open surfaces, have zero thickness, or self-intersect.
See [the window cutout scene](examples/window-cutouts.vim3d).

#### Facade openings

`geo:openings` places rectangular openings on the vertical facets of one
closed `base` solid in the geometry node's local coordinates. A facet is
a connected coplanar patch of triangles with an approximately horizontal
outward normal. The layout uses the bottom of the base as the floor datum,
centers as many columns as fit within each facet's horizontal margins,
and skips rectangles that would extend outside a facet. It does not use
randomness.

`geo:stack` can supply the base, including setback storeys. Openings
cap the underside of the stack for subtraction and use the receiving
object's material for the resulting mesh; the stack's separate slab
lines are not part of that mesh.

| Prop | Default | Meaning |
| --- | --- | --- |
| `floors` | 1 | Number of floors to lay out, a nonnegative integer. Zero disables automatic layout. |
| `floor_height` | 3 | Vertical distance between floors. |
| `width`, `height` | 1.2, 1.5 | Opening dimensions. |
| `sill` | 0.8 | Height of each opening's bottom above its floor. |
| `spacing` | 2 | Horizontal center-to-center spacing. |
| `margin` | 0.3 | Minimum horizontal distance from openings to each facet's ends. |
| `min_facet_width` | 0 | Skip facets narrower than this. |
| `depth` | see below | Maximum distance the generated cutter extends inward along its facet normal. |
| `mode` | `cut` | `cut` or `inset`. |

In `cut` mode an omitted `depth` extends the opening through the solid
along the facet normal. For a solid building mass this can reach another
facade; set a depth to stop inside the mass. `inset` mode uses the same
CSG subtraction with a shallow default depth of 0.15; it does not add
separate panes. The optional `cutters` input takes one solid or a
`geo:merge` of placed solids, exactly like `geo:difference`; these are
combined with automatic cutters without changing their dimensions. Only
connect the output to an `/obj` to keep both the wall operand and the
cutters out of the rendered scene. The snapshot descriptor has
`kind: 'openings'`, the `base` and optional `cutters` descriptors, and
the layout props (omitting `depth` if unset). Missing `base` and
out-of-range layout values fail evaluation with `invalid-geometry`.
Lengths must be positive, except `sill`, `margin` and
`min_facet_width` can be zero. See the
[three-storey bay example](examples/facade-openings.vim3d).

#### Footprints, extruded and explicit meshes

`geo:footprint` generates a rectangle (`plan rect`) or an L (`plan L`) in
the horizontal plane. The lower corner is at `[0, 0]` in XZ, and the overall
dimensions extend along +X by `width` and +Z by `depth`, in scene metres.
For an L, the +X/+Z corner is removed: `wingWidth` is the remaining width
of the arm running along Z, and `wingDepth` is the remaining depth of
the arm running along X. Each defaults to half its corresponding overall
dimension and must be smaller than it. Rectangles ignore wing dimensions.
Unsupported plans and non-positive or non-finite dimensions fail with
`invalid-geometry` at evaluation.

The `footprint` output is an implicitly closed ring of `[x, z]` points,
without a duplicated endpoint. Connect it directly to the `footprint`
input of `geo:extrude` or `geo:stack`. As with a polygon from `geo:lsystem`,
the outline is a curve with its first vertex repeated at the end; it is
available on `geometry` as `{ primitive: 'curve', vertices }` at Y=0.
See the [footprint example](examples/footprint.vim3d).

`geo:extrude` requires a footprint from either its prop or input. It turns at least three `[x, z]` points (scene
metres in the horizontal plane, so `z` is −north) into
`{ primitive: 'extrude', footprint, height, base, roof? }` (the footprint must
be a simple polygon that encloses an area): walls from `base` up `height`
metres, a flat roof and a bottom cap, with outward normals in either
footprint winding. Renderers texture walls at one
tile per 4 metres with `v = y / 4` (so courses line up across buildings and
storeys) and `u` running 0 to a whole number of tiles along each wall (so
window columns and bricks never break at a corner), and roofs with
`u = x / 4`, `v = −z / 4`. The bottom cap uses the wall material and
the same planar UV projection as the roof. `roof` names a texture asset for the roof only
(for example `builtin:concrete`); without it the roof uses the object's
texture. `geo:mesh` carries arbitrary triangles as flat arrays: `positions`
(x, y, z per vertex), optional `indices` (vertex triples; else consecutive
triples, so the vertex count must be a multiple of 3), optional `uvs` (one
u, v per vertex) and optional `normals` (one x, y, z per vertex), as
`{ primitive: 'mesh', positions, indices?, uvs?, normals?, smooth? }`.
Without `normals`, faces are flat-shaded, or smooth-shaded across shared
indexed vertices when `smooth` is true. Without `uvs`, renderers project
each face onto the axis plane nearest its normal at one tile per 4 metres.
Both validate at
evaluation and fail with `invalid-geometry`. Set them with JSON, for
example `set footprint [[0,0],[12,0],[12,-9],[0,-9]]`.

`colors` is an optional flat array with one linear RGB triple per
vertex, each channel in [0, 1]. Renderers interpolate the colors over
faces and multiply them into the material's base color, including
any base color texture.

#### Point-cloud tint

`geo:point-tint` writes vertex colors to a `mesh` geometry input
without changing its topology or other fields. Feed `points` by prop
or input in the formats accepted by the point attribute nodes. Each
sample needs a linear RGB `color` in [0, 1] as a field or attribute.
The mesh and points must use the same coordinate space. At each vertex
each sample contributes weight `max(0, 1 - distance / radius)`, where
distance is Euclidean and `radius` is positive in metres (default 1).
Weights above a total of 1 are normalized; below 1 the unused weight
is filled by `baseColor` (linear RGB, default white). An empty cloud
yields `baseColor` at every vertex. Invalid inputs fail with
`invalid-point-tint`.

`geo:stack` extrudes a single simple footprint into a tower. Supply the
same `[x, z]` ring as for `geo:extrude` as a prop or via the `footprint`
input (for example, from `geo:footprint.footprint` or `geo:lsystem.footprint`). Give `storeys` as a
nonempty JSON array ordered from bottom to top:
`set storeys [{"height":4},{"height":3,"inset":1,"material":"builtin:brick"}]`.
Each `height` is positive; `inset` is a non-negative distance in metres
(default 0) inward from the preceding ring, or from the input ring for the
first storey. Corners are mitered; an inset that collapses or crosses the
ring fails with `invalid-geometry`. Each optional `material` is a texture
asset for that storey's walls and any ledge at its top, otherwise the
object's texture is used. The first storey starts at `base`; interior floor
boundaries have slab lines and any setbacks are covered by horizontal
ledges, without hidden caps between floors. The top cap uses `roof` or the
object's texture, as with `geo:extrude`. Walls and flat surfaces use the same
UV conventions as `geo:extrude`.

The immutable output is `{ primitive: 'stack', storeys, roof? }`. Each output
storey carries `{ footprint, height, base, material? }` with its resolved
ring and elevation. See [the stack example](examples/stack.vim3d).

#### Copy to points

`geo:copy` places one `geometry` input at every point and merges the
copies. It takes `points` as a JSON array, or as an object with a `points`
or `samples` array. Each item is a finite `[x, y, z]` or a sample with
`position: [x, y, z]` and optional XYZ vectors `tangent`, `side`, `normal`
and `up`. Samples can also supply `scale` as a finite number or an XYZ
vector; the default is `[1, 1, 1]`. All positions are local to the
receiving object.

- `full` (default) aligns local +X with tangent and local +Z with the
  perpendicular component of side; local +Y is Z × X. Without side, use
  `up` (or `normal`) as the Y hint and compute Z as X × hint. The default
  hint is world +Y, or world +Z if it is parallel to tangent. With only
  side, keep it as +Z and derive +X from the up hint (world +X is the
  fallback if side is parallel to world +Y). With only an up hint,
  keep it as +Y and use the projection of world +X onto its plane
  (world +Z if parallel). Invalid zero or collinear axes are rejected.
- `horizontal` keeps local +Y vertical. It uses the tangent projected
  onto XZ, or the projected side if there is no horizontal tangent.
  A supplied tangent or side with no usable horizontal direction is
  an error.
- `none` ignores the orientation vectors. A bare XYZ point just
  translates in every mode; scaling is applied when specified on a sample.

It is a shortcut for the FBP pattern `core:forEach(items = points)` whose
subnet runs `geo:place` on the shared `geometry` and the `item`, followed
by `geo:merge` over the collected list, and returns the same value.
To vary the copies per point (a building whose floors come from a point
attribute, a seeded size), write that pattern out: put the template's
nodes inside `core:forEach`, read point fields through promoted
`core:graphProp` parameters (direct field, then `attributes`, then the
default) and the per-item `seed` graph input, then end the subnet in
`geo:place` and merge its output.

The result is `{kind: "merge", geometries: [...]}`, with one transform per
point in input order. Empty points produce an empty `geometries` array.

`instances "on"` gives the same picture as one mesh drawn at every
point, in place of a copy for each: a tree in every pit of a street, a
post all along a fence. The geometry must then be a mesh or a merge of
meshes (merges inside merges are taken apart), and the result is a merge
with one `instances` value for each of those meshes, in order, each with
a matrix for each point in input order. A point's matrix scales, then
turns about x, y and z by the rotation its frame comes to, then moves to
its position. Any other geometry is an `invalid-copy` error, as is an
`instances` that is neither `off` nor `on`. Empty points give an empty
`geometries` array.

```text
add geo
name posts
node /geo/post geo:box
set height 3
node /geo/posts geo:copy
set points [[0,0,0],[5,0,0],[10,0,0]]
connect /geo/post/geometry /geo/posts/geometry
connect /geo/posts/geometry /obj/posts/geometry
```

See [copy-to-points.vim3d](examples/copy-to-points.vim3d) for copies
along a curve with per-point scale.

#### Placing geometry at a point

`geo:place` transforms one `geometry` descriptor by the frame of one
point. The point is a prop or input in the form `geo:copy` accepts for
each of its points: a finite `[x, y, z]`, or a sample with `position` and
optional `tangent`, `side`, `normal`, `up` and `scale`. `orient` takes
the same `full`, `horizontal` and `none` modes and applies the same
frame and scale rules as `geo:copy`, with the same errors.

The immutable output is one `{ kind: 'transform', geometry, translate,
scale, rotate? }`, the same entry `geo:copy` emits for that point, so
`geo:place` at each point followed by a merge reproduces `geo:copy`.
Inside `core:forEach`, wire the `item` graph input to `point`. This example stands a box at one sample with its local +X along +Z:

```text
add geo
name post
node /geo/box geo:box
set height 3
node /geo/post geo:place
set point {"position":[4,0,2],"tangent":[0,0,1]}
connect /geo/box/geometry /geo/post/geometry
connect /geo/post/geometry /obj/post/geometry
```

#### L-systems

`geo:lsystem` rewrites its axiom in parallel: each generation replaces
symbols from left to right, and replacements are not rewritten until the
next generation. A rule is `A = replacement`; its predecessor is one
case-sensitive ASCII letter. An empty replacement deletes the symbol. If
no rule applies, the symbol stays unchanged. Whitespace between symbols
is ignored.

Rules for the same symbol and arity can be weighted, for example
`set rules ["A = F : 0.3", "A = +F : 0.7"]`. Among matching alternatives
the chance of picking a rule is its weight divided by their sum. Weights
range from 0 (disabled) to 1 (the default). Choices are made in authored
order. The explicit safe integer `seed` initializes a fresh seeded random
stream for each evaluation, shared by rewrite choices and random turns.

A symbol can carry finite numeric arguments, for example `F(8)` or
`A(1.4, 0.16)`. Its rule gives each a name, as in
`"A(l, w) ? l > 0.1 && w > 0.002 = !(w)F(l)[&(45)A(l*0.6, w*0.707)]/(137.5)A(l*0.9, w*0.707)"`.
The optional condition after `?` and every argument in the replacement
are arithmetic over those names: numbers, `+ - * / % ^`, brackets, `pi`,
and `min`, `max`, `abs`, `round`, `floor`, `ceil`, `sqrt`, `sin`, `cos`,
`pow`, `exp`, `log`, `clamp`. A condition also has `<`, `<=`, `>`, `>=`,
`==`, `!=`, `&&` and `||`, and holds when it is not zero. Arguments in
the axiom are arithmetic over numbers alone. A rule matches a symbol
with the same count of arguments, so `A`, `A(n)` and `A(l, w)` are three
different things. The turtle reads a symbol's first argument.

The turtle starts at the origin, facing +X with +Y up. It interprets the
final string as follows (other letters are ignored):

| Symbol | Action |
| --- | --- |
| `F`, `f` | Move forward, drawing a line only for `F`. Distance is the argument in metres or `step` (positive). |
| `+`, `-` | Turn left or right about local up. From the initial heading a left turn is toward −Z. |
| `&`, `^` | Pitch down or up. |
| `~` | Turn by a uniformly drawn angle between minus and plus the turn angle. |
| `/`, `\` | Roll about the heading, so the next branch leaves the stem on another side. In `rules`, a JSON array, write the backslash twice. |
| `$` | Roll until local up is as near to straight up as the heading allows, so the branches that follow spread level. Nothing happens when heading straight up or down. |
| `!` | Set the radius the next stretch is drawn to; it needs an argument, as in `!(0.05)`. |
| `[`, `]` | Save or restore position, orientation and radius, ending the current polyline. |
| `{`, `.`, `}` | Start a polygon, record the current position, and close the polygon. Use `f` between vertices to avoid drawing the edges twice. |

Turns take an argument in degrees or use the `angle` prop. A pen-up move
ends the current polyline. Each polyline and polygon outline is a
`{ primitive: 'curve', vertices }` descriptor, with vertices as
`[x, y, z]` triples; polygon outlines repeat the first vertex at the end.
`geometry` merges these descriptors for instancing. `footprint` supplies
the first horizontal polygon with nonzero area as open `[x, z]` pairs
(no repeated endpoint), or an empty array if there is none. Wire it to
`geo:extrude.footprint` for walls and a roof.

Generations must be integers from 0 (trace the axiom directly) to 16.
The axiom and combined rules each have a 100,000-character limit, every
generation is capped at 100,000 symbols, and at most 64 alternatives are
allowed per predecessor and arity. Invalid rules, limit violations, and
unbalanced turtle delimiters report `invalid-geometry`.

Once a scene uses `!`, every polyline also carries `radii`, one per
vertex. A stretch tapers from the radius where it starts to the one set
for it. A branch that sets its radius before drawing starts at that
radius, not its parent's. Without `!` there are no `radii`.

`bend` turns the turtle toward `tropism` after every move, by `bend`
degrees when it faces straight across that direction and by nothing
when it already faces along it. With the default pull, straight down,
a shoot of many short steps hangs under its own weight; a negative
`bend` makes it reach up.

`marks` names letters that leave a point where the turtle stands. Each
point on the `points` output is `{ position, tangent, up, symbol, value,
radius }`: the turtle's position, heading and up, the letter, its
first argument if it has one (and `values`, all of them, when it has
more than one), and the radius there. This is what `geo:copy`
and `geo:stamp` take as points, so a mark is somewhere to put a leaf.

See [the L-system example](examples/lsystem.vim3d) for a Koch curve and
a three-facet bay footprint wired into an extrusion.

#### Plants

The nodes of this section (`geo:tube`, `geo:leaf`, `geo:flower`,
`geo:fruit`, `geo:stamp` and `geo:plant`) are not built into
`@vim3d/core`. They come from the package `@vim3d/plants`, which a host
installs through the context registry (§7):
`compileScene(source, { contexts: plants() })`. The Vim3D command line
and the Blender exporter install them for every scene. A scene that uses
one where they are not installed is rejected as naming an unknown node
type. `geo:lsystem`, with its marks, radii and `points` output, is built
in.

Every kind and part is shown, with its numbers and choices, in
[the catalogue](plants/README.md). The package writes that page from its
own data: `plantsCatalog()` gives each kind's numbers with their limits
and what they change, each part's numbers and choices, how many
triangles a kind makes with its leaves built and with them drawn, and
scenes that show it. A host that adds kinds of its own gets them in its
catalogue: `plantsCatalog({ kinds })`. A definition may say what the
plant is in `about`, which nothing reads but the catalogue.

The scenes of a catalogue are written by `showcase()` of `@vim3d/core`:
given the things to show, it stands them in a row on the ground and
sets a camera back so that the row just fills the picture, and gives the
size to render the picture at (`vim3d-cli render --size`). It can turn the
things, rest them on the ground, and be taken from another side.
`measureGeometry()` gives the box round any geometry value and its
triangles, as drawn and as stored.

A plant is three things: a skeleton (an L-system), stems (tubes round
the skeleton's lines), and leaves (a shape made at each of the
skeleton's marks). Each is a node, and `geo:plant` is the three of them
behind a few numbers. The result is grown when the scene is evaluated,
so a scene holds the recipe and not the triangles.

`geo:tube` wraps a tube with `sides` sides round each curve of `paths`
(one curve, a list, or a merge of them, such as `geo:lsystem.polylines`).
A curve with `radii` is drawn at those radii times `radius`; one without
is drawn at `radius`. The far end of each tube is closed. `bark` (0 to 1)
cuts furrows that deep, as a share of the radius; `ridges` is how many
run round the stem, or 0 for plain roughness. The mesh carries texture
coordinates: once round the stem, and distance along it.

With `detail image` and `bark` above 0 the bark is drawn into an image
instead, and the tube stays plain: it is not cut into short rings, so it
has fewer triangles. The mesh carries the image as `image: { width,
height, pixels, repeat: true }`, 128 by 256 RGBA bytes in sRGB that
repeat in both directions, to be multiplied by the mesh's colours: near
white on the ridges, and in the cracks `barkColor` as a share of
`color`. Across the image is once round the stem. Along it, the texture
coordinate counts turns round the stem, not distance (a stretch of
length `l` and mean radius `r` adds `l / (4 pi r)`), so the bark keeps
its proportions as the stem narrows. `pattern` is one of:

- `furrowed`: long ridges with cracks between, `ridges` of them round
  the stem. The cracks are the lines where two cells of a scattered
  grid meet (the second-nearest point's distance less the nearest's),
  with the grid pushed about by noise and a finer set of cracks inside.
- `plates`: the same with cells nearer square, as on a pine.
- `bands`: rings round the stem, as on a palm or bamboo.
- `smooth`: plain bark with short marks across it, as on a birch or
  cherry.

`bark` sets how dark and wide the cracks are. `seed` changes the image.

`geo:leaf` makes one leaf as a mesh with a colour at every corner. It
grows from the origin along +X, lies across Z, and bends toward −Y.
`length` and `width` are in scene units. `arch` is how far it bends over
by its tip and `twist` how far it turns about its midrib, in degrees.
`fold` lifts the edges into a V (0 is flat). `shape` is the outline:
`strap`, `sword`, `lance`, `ovate`, `heart`, `round`, `needle` or
`spoon`. `stalk` adds a bare stalk before the blade. `lobes` cuts that
many slits into each edge, `lobeDepth` of the way to the midrib, for a
split leaf. `wave` ruffles the edges. `color` runs to `tipColor` along
the leaf, `edgeColor` tints the edges, `ribColor` tints the midrib and,
with `veins`, that many side veins. `shade` multiplies them all. Both
faces are drawn, and the mesh carries texture coordinates: across the
blade, and along it.

`shape taper` gives the outline as two numbers instead of a name: the
half-width along the leaf is `t^baseTaper * (1 - t)^tipTaper`. Equal
values put the widest point in the middle; a larger `baseTaper` moves it
toward the tip, and larger values make the ends more pointed.

With `detail image` the leaf's outline, veins and colours are drawn
into an image that the node makes from its own numbers, and the mesh is
a plain strip as wide as the blade's widest point (four triangles a
segment) that the image is cut out of. The mesh carries the image as
`image: { width, height, pixels }`: `resolution` pixels across and twice
as many along, RGBA bytes with the stalk in the first row, colours in
sRGB, and alpha 255 inside the blade and 0 outside. A renderer draws the
mesh with the image multiplied by the mesh's colours, discards what is
see-through, and draws both faces. Leaves with the same numbers share
one image.

- `venation` is how the veins run. `pinnate`: a midrib with `veins` side
  veins on each side that curve toward the tip. `palmate`: main veins
  fanning from the stalk, with a hand-shaped outline of `lobes` points
  cut `lobeDepth` deep between them. `parallel`: `veins` veins on each
  side running from stalk to tip. `open`: veins that only fork, grown
  from the stalk. `none`: no veins.
- Between the main veins of a pinnate, palmate or open leaf, fine veins
  are grown: sources are scattered in the blade, each pulls on the
  nearest vein, a pulled vein grows a step toward the average of its
  sources, and a source is used up when a vein comes close. `seed`
  scatters the sources. A vein's thickness is the cube root of the sum
  of the cubes of the veins it feeds.
- `teeth` cuts that many saw teeth into each edge, `toothDepth` deep.
- `holes` (0 to 1) opens holes midway between the main veins.
- `veinColor` is the veins' colour (default: `ribColor`, or a paler
  shade of `color`).

`geo:flower` makes a flower at the end of a stem that runs along +X:
`petals` petals in each of `layers` rings round a centre of radius
`center`. `open` is how far the petals lean away from the stem's line
(90° is flat), and `curl` bends them back. A petal is a leaf, so `shape`,
`fold` and the colours mean what they do there; `centerColor` is the
middle.

`geo:fruit` makes a rounded fruit `size` across and `length` times as
long, hanging from the origin toward −Y on a stalk `stalk` long. `color`
runs to `tipColor` at its lower end.

`geo:stamp` makes a node of `type` at every point and moves it there, as
`geo:copy` moves a finished geometry. The difference is that each point
can set the node's parameters. `props` are the parameters every copy
shares. `bind` maps a parameter to a field of the point, read from the
point itself and then from its `attributes`: `{"length": "value"}`, or
`{"length": {"from": "value", "scale": 0.1, "offset": 0.3}}`. Points
that give the same values share one copy. When the node gives meshes the
result is one mesh, so a thousand leaves are one object to draw. `orient`
is as for `geo:copy`. A stamp cannot stamp `geo:stamp` or `geo:plant`.

```
node /geo/shoots geo:lsystem
set axiom "^(90)!(0.06)A(6)"
set rules ["A(n) ? n > 0 = F(0.45)!(n*0.008)[+(48)F(0.3)K(n)]/(137.5)A(n-1)"]
set generations 7
set marks K
set seed 1
node /geo/wood geo:tube
connect /geo/shoots/polylines /geo/wood/paths
node /geo/foliage geo:stamp
set type geo:leaf
set bind {"length": {"from": "value", "scale": 0.16, "offset": 0.3}}
connect /geo/shoots/points /geo/foliage/points
```

`geo:plant` grows a whole plant from a definition:

```
node /geo/oak geo:plant
set kind tree
set height 9
set spread 8
set age 7
set thickness 0.34
set seed 11
```

`kind` names a built-in definition: `tree`, `oak`, `conifer`, `palm`, `shrub`,
`willow`, `blossom`, `citrus`, `flower`, `grass`, `tropical`, `bamboo`,
`boxwood`, `lavender`, `hydrangea`, `fern`, `agave`, `rose` or `fountain`. `definition` gives one in the scene instead. `height`, `spread`,
`age` and `thickness` set the parameters of those names; `params` sets
any others the definition has. A parameter the definition lacks reports
`invalid-plant`, and a value outside a parameter's limits is held to
them. The same definition, parameters and `seed` always give the same
plant.

A definition is an object:

| Key | Meaning |
| --- | --- |
| `params` | The numbers that can be set: `{"height": {"default": 6, "min": 0.5, "max": 40}}`, or just a number. |
| `derive` | Numbers worked out from the parameters, in order: `{"leaf": "clamp(height*0.05, 0.03, 0.5)"}`. |
| `skeleton` | `axiom`, `rules`, `generations`, `angle`, `step`, as on `geo:lsystem`, and `gravity` (its `bend`, pulling down), `sag` and `stiffness` (below). `${...}` in the axiom and rules is replaced by its value. |
| `stems` | `radius` (multiplies the skeleton's radii), `sides`, `color`, and `thinColor` for stems thinner than `thin`. `bark`, `ridges` and `barkColor` (the furrows) apply to the thicker stems; `flare` widens the first stem where it meets the ground. `exponent`, `base` and `tip` set the widths by one law (below). |
| `leaves` | One entry per marked letter, holding `geo:leaf`'s parameters. |
| `fit` | `true` (the default) stretches the skeleton to stand `height` tall and `spread` wide when the definition has both parameters. |

Numbers in `derive`, `skeleton`, `stems` and a leaf entry can be given as
arithmetic over the parameters and earlier derived values: `+ - * / % ^`,
parentheses, `pi`, and `min`, `max`, `clamp`, `abs`, `round`, `floor`,
`ceil`, `sqrt`, `sin`, `cos`, `pow`. The plant's `seed` is available as
`seed`.

In a leaf entry, a mark's argument multiplies the leaf's `length`, so a
rule can write `L(0.6)` for a smaller leaf. `vary` gives each leaf its
own share of chance, drawn from the plant's seed: `{"length": 0.25}`
varies length by up to a quarter either way, and `twist` takes degrees.
`droop` (true by default) bends leaves toward the ground whichever way
their stem has rolled.

A leaf entry with a `type` puts that node at each mark in place of a
leaf: `geo:flower`, `geo:fruit`, or any geometry node that gives
coloured meshes, another `geo:plant` included. Its numbers can be
arithmetic too, and a mark's argument scales it. Fruit hangs straight
down; `droop` turns that on or off for any type. A frond or a flower is then a plant of its own, with its own
skeleton and leaves. `bind` works as on `geo:stamp`, with `index` (the
mark's number) as one more field, so `{"seed": "index"}` makes every
frond different.

**A crown grown by competing for space.** In place of an axiom and
rules, `skeleton.crown` grows the skeleton into a shape (after Runions,
Lane and Prusinkiewicz, 2007). Points are scattered through the shape.
Each pulls on the nearest twig within `reach`; a twig with points
pulling on it grows one `step` toward their average direction; a point
is used up when a twig comes within `clear` of it. Growth stops when no
point is left in reach. The branches fill the shape evenly and do not
cross. The definition needs `height` and `spread` parameters and
`stems.exponent`, since widths can only come from the law.

| `crown` field | Meaning |
| --- | --- |
| `shape` | `round` (the default), `dome`, `cone`, `column`, `vase` or `weeping`: the outline the crown fills, `spread` wide, from the top of the bare trunk to `height`. |
| `trunk` | How far up the bare trunk runs, as a share of the height (0.3). |
| `points` | How many points are scattered, 1 to 5000 (400). More make a denser, twiggier crown. |
| `step` | The length of each piece of stem (`height*0.035`). |
| `reach` | How far a point pulls from (six steps). |
| `clear` | How near a twig comes before a point is used up (two steps). |
| `lift` | Added to the upward pull at every step: above 0 the shoots reach up, below 0 they droop (0). |
| `leaf` | The letter of the leaf entry put on the twigs (the first entry). |

Leaves stand in pairs along the last pieces of each twig that forks no
further, each pair turned on from the last by 137.5 degrees. The plant's
`seed` scatters the points. At most 6000 pieces of stem are grown.

Two laws can stand in for numbers written into the rules.

**Widths.** With `stems.exponent` (n, from 1 to 4; trees measure between
2 and 3) the `!` widths in the rules are ignored, and where a stem forks
its width follows Leonardo's rule: `r^n` of the stem is the sum of `r^n`
of the stems it forks into. `stems.tip` is the width of an end shoot and
`stems.base` the width of the thickest stem at the ground (default: the
plant's `thickness`). With only one of them, every end shoot is alike
and the whole is scaled to fit. With both, a stem also thickens steadily
toward the ground, as if every stretch carried its share of leaves:
`r^n = e * tip^n + k * l`, where `e` is the number of end shoots above
the point, `l` the length of stem above it, and `k` is chosen so the
ground comes to `base`.

**Sag.** `skeleton.sag` (degrees) bends the grown skeleton under its own
weight, after the widths are set. Each piece of stem turns toward
straight down by

    sag * (piece length / plant height) * sin(angle from vertical)
        * (length of plant it carries / all of it)
        * (thickest stem's radius / its radius) ^ stiffness

and everything beyond it turns with it. `stiffness` is 3 unless given
(0 to 4; a solid beam's law is 4). A thin shoot hangs, a bough hardly
moves, and an upright stem does not bend. Leaves, flowers and fruit move
and turn with the stem they stand on. `gravity` bends each shoot as it
is drawn, whatever its width; `sag` knows the width and the load.

`detail image` on the plant draws the bark from an image when `stems`
has `bark` (its `pattern` picks which), and draws every leaf entry that does not say
otherwise from an image, which cuts a tree's leaf triangles by about six
times. All leaves of one entry share one image, whatever their size.

The outputs are `geometry` (stems and leaves merged), `stems` and
`leaves` (one mesh each, or for leaves one mesh for each image they are
drawn with), and the
fitted skeleton's `points` and `polylines`.

See [the leaves example](examples/leaves.vim3d) for seven leaves drawn
from images, and [the plants example](examples/plants.vim3d): the built-in kinds, a
fern defined in the scene whose fronds are plants, the same pieces
wired by hand, and a row with bark, hanging withes, blossom and fruit.

**Planting that covers ground.** `geo:lawn`, `geo:hedge` and `geo:bed`,
also from `@vim3d/plants`, are each one node. What repeats in them is
made a few times and is an `instances` value, drawn at every place it
stands. Each kind is pictured, with what it sets, in
[the catalogue](plants/README.md#planting-that-covers-ground).

    node /geo/lawn geo:lawn
    set kind meadow
    set width 12
    set depth 8
    add geo
    name lawn
    connect /geo/lawn/geometry /obj/lawn/geometry

All three take `kind`; numbers that are -1 as they come and are then
the kind's; colours; `seed`; and `far`. Above 0, `far` makes the
geometry levels of detail: everything, and from that distance only the
ground or body. A lawn and a bed cover a rectangle `width` by `depth`
about the origin, or the ground inside `outline`, a list of 3 to 256
corners `[x, z]` given either way round, which must not cross itself.

| Node | Its kinds | Its settings |
| --- | --- | --- |
| `geo:lawn` | `lawn`, `rough`, `meadow`, `dry`, `clover` | `height` of the grass, `density` (tufts to a square unit), `blades` in a tuft, `stripes` (the width of a mown stripe, on a rectangle), `flowers` to a square unit, `far` (60). Colours `color`, `tipColor`, `ground`, `flowerColor`. |
| `geo:hedge` | `box`, `low`, `round`, `tall`, `loose` | `length` (6) along x, or `path`, a list of 2 to 512 places `[x, z]`; `height`, `width`, `round` (0 to 1: how far its top is rounded), `bumps` (how far it swells and dips, as a share of its width), `leaf` (the length of a leaf), `leaves` (sprays to a square unit of its surface), `far` (40). Colours `color`, `tipColor`. |
| `geo:bed` | `border`, `roses`, `shade`, `dry`, `flowers` | `spacing` of its plants, `edge` (the height of its edging; 0: none), `sorts` (2: how many different plants of each kind are grown), `plants`, `detail` (`mesh` or `image`, for every plant), `far` (0). Colours `soil`, `edgeColor`. |

A lawn's geometry is its ground, a sheet at y = 0.012 so that it can lie
on other ground, and up to four tufts and two flowers, each an
`instances` value. The places are one to each square of a grid of side
1 / √`density`, moved about inside its square by the seed, kept where
they fall inside the outline. A lawn that would be more than 60,000
tufts is thinned to that many.

A hedge's `path` is followed at its middle; at a corner the hedge keeps
its width, and a path whose last place is its first is a ring with no
ends. Its geometry is its body, one mesh standing on y = 0, and three
sprays of leaves, each an `instances` value set on the body's surface.

A bed's `plants` is a list, each a kind of plant by name or
`{ "kind", "share", "props" }`: `share` (1) is how much of the bed is
that plant's, and `props` are settings of its `geo:plant`. Each plant
is grown `sorts` times, with seeds that follow from `seed`, and each
mesh of each is an `instances` value. A bed of more than 5,000 plants
is an error. It also gives `points`, a `{ "points": [...] }` of
`{ "position", "kind" }`, one for each plant.

A blade of grass and a leaf of a hedge are sent without normals, as the
leaves of a plant are: each face is lit as the side it is.

A setting out of its range, a kind there is none of, or an outline or
path that is not a list of places, is an `invalid-planting` error that
names the node and the setting.

#### Patterns

The pattern node (`geo:pattern`) is not built into `@vim3d/core`: the
`@vim3d/patterns` package installs it, and `vim3d-cli` commands install it
for every scene. Every kind it knows is pictured, with its numbers,
colours and definition, in [the catalogue](patterns/README.md).

A pattern is a texture written as expressions: a few of them, over a
place on a surface, that give its colour there and, where wanted, its
height, its roughness and how solid it is. The node bakes a pattern to
images. The same definition, seed and resolution give the same bytes on
every machine, so every renderer draws the same surface.

    node /geo/wall geo:box
    set width 6
    set height 3
    set depth 0.3
    node /geo/brick geo:pattern
    set kind brick
    connect /geo/wall/geometry /geo/brick/geometry
    add geo
    name wall
    connect /geo/brick/geometry /obj/wall/geometry

| Setting | Meaning |
| --- | --- |
| `kind` | A built-in pattern: `brick`, `stone`, `concrete`, `plaster`, `wood`, `marble`, `tiles`, `shingles`, `asphalt`, `sand`, `grass`, `rust`, `fabric`, `checker`, or one a host has added. |
| `definition` | A pattern written in the scene, as below. It is used instead of `kind`. |
| `params`, `colors` | Objects that change the pattern's numbers and colours by name. A number outside the range its pattern gives is brought to the nearest end. A name the pattern does not have is an error that lists those it has. |
| `seed` (0) | A whole number: another of the same pattern. It is `@seed`, and is added to the seed of every noise. |
| `resolution` (128) | The images are this many pixels each way: a whole number from 4 to 1024. |
| `size` | How far one tile of the image reaches, in scene units, in place of the pattern's own. |
| `time` (0) | `@t`, for a pattern that changes. |
| `width` (2), `depth` (2), `lie` (`flat`) | With nothing connected: the piece of surface the node makes, lying on the ground about the origin (`flat`) or standing on it facing +z (`upright`). |

Its outputs are `image` (colours), `normal` (relief) and `roughness`,
each `{ width, height, pixels, repeat: true }` with RGBA bytes row by row
from the bottom, and `geometry`. A pattern with no `height` gives a level
`normal`, and one with no `roughness` a white one, each a single pixel.

`geometry` is the geometry connected to the node's `geometry` input,
wearing the pattern: a mesh, a box, or a merge, transform, instances or
levels of detail of those. Anything else is an error that names it. Each
triangle is laid on the image from the side it most nearly faces (above
or below, front or back, left or right), one image tile to `size` scene
units, with up the surface up the image, so that courses run level round
a corner and a brick is the same size on every wall. Corners are no
longer shared between triangles. The mesh keeps its colours, which tint
the image, or is white. It carries `image` and, where the pattern has
them, `normalImage` and `roughnessImage`, which a renderer lays by the
same `uvs`. `@vim3d/threejs` draws the relief on any object, and the
roughness on one drawn with its physical material: an object that sets
`roughness`, `metalness`, `transmission` or `ior`, or any geometry under
sky lighting or an environment. The roughness image is then the
roughness, and the object's own number does not scale it. The Blender
exporter sends each image once (`images` of the render scene; a texture
names one as `image:N`), so Cycles draws the same pixels.

A definition is an object:

| Member | Meaning |
| --- | --- |
| `color` | Required. `"#rrggbb"`; `"@name"`, one of `colors`; `{ "ramp": EXPR, "stops": [[value, colour], ...] }`, the colour for each value of an expression, mixed between two stops and held past the ends; `{ "mix": [colour, colour], "by": EXPR }`, all the first at 0 and all the second at 1; or `{ "r": EXPR, "g": EXPR, "b": EXPR }`, each from 0 to 1. A colour inside a `mix` is any of these. |
| `height` | An expression: how high the surface stands, in scene units. Its slopes, taken across neighbouring pixels with the image repeating, become `normal`; `relief` (1) multiplies them. |
| `roughness` | An expression from 0 (a mirror) to 1. |
| `alpha` | An expression from 0 (nothing there) to 1. |
| `size` (1) | How far one tile reaches, in scene units. |
| `params` | Its numbers by name: each a number, or `{ "default", "min", "max" }`. |
| `colors` | Its colours by name, each `"#rrggbb"`. |
| `let` | Values by name, each an expression, worked out in the order written. One can read those before it. |
| `about`, `notes` | What it is and what each number changes, for a catalogue. |

An expression is as in section 3, with point attributes for names. It
reads `@u` and `@v` (the place, from 0 to 1 across a tile, at the middle
of a pixel), `@x` and `@y` (the same in scene units: `@u` and `@v` times
`@size`), `@size`, `@seed`, `@t`, each of `params` and each of `let`. It
reads no channel, and none of `$F`, `$FPS` or `$NFRAMES`. A value that is
not a finite number at some pixel is an error that names the place.

For the image to repeat with no seam, a noise is given its period: the
number of its units one tile holds. `fbm(@u * 8, @v * 8, 5, 0.5, 0, 8)`
repeats; `fbm(@u * 8, @v * 8, 5)` does not. `brickid` takes the number of
bricks and courses a tile holds the same way.

A host adds patterns of its own by name with
`patterns(contexts, { kinds })`, and `bakePattern(definition, options)`
makes the images with no scene.

#### Clouds

`geo:clouds`, also from `@vim3d/patterns`, is a layer of cloud. A kind
of cloud is a pattern, as a texture is: its `alpha` is where there is
cloud, and its colour how bright the cloud is there seen from below.
Every kind is pictured in [the catalogue](patterns/README.md#clouds).

    node /geo/sky geo:clouds
    set kind cumulus
    set coverage 0.5
    add geo
    name clouds
    connect /geo/sky/geometry /obj/clouds/geometry

| Setting | Meaning |
| --- | --- |
| `kind` (`cumulus`) | `cumulus`, `stratocumulus`, `altocumulus`, `cirrus`, `stratus`, `overcast`, or one a host has added. |
| `definition` | A pattern with an `alpha`, used instead of `kind`. |
| `coverage`, `softness` | From 0 to 1: how much of the sky the cloud fills, and how far its edges fade. Each sets the pattern's number of that name, where it has one. Left out (or −1), the kind's own stands. |
| `height` | How high the layer floats, in scene units, from 1 to 100000. Left out (or −1), the kind's own: cumulus 1500, stratocumulus 1800, altocumulus 4500, cirrus 9000, stratus 700, overcast 1200, and 1500 for a definition. |
| `scale` (1) | Multiplies the size of a tile of the pattern, from 0.05 to 20. |
| `reach` (14) | The layer is a level square about the origin reaching this many heights each way, from 1 to 60. |
| `wind` (270), `speed` (0) | The compass bearing the wind blows from, in degrees (north is −z, east is +x), and its speed in scene units a second. The image is laid `speed × time` further downwind, where `time` is the node's number input (0 with nothing connected). The image itself does not change. |
| `opacity` (1) | From 0 to 1: multiplies how solid the cloud is. |
| `horizon` | From 0 to 1: how much of the layer holds to the horizon. Left out (or −1), the kind's own: 1 for stratus and overcast, 0 for the rest and for a definition. |
| `seed` (0), `resolution` (256), `params`, `colors` | As for `geo:pattern`. A kind's colours are `lit` and `base`. |

Its outputs are `image` and `geometry`. The geometry is a mesh of 24 by
24 squares at `height`, finer toward the middle, with `uvs` that lay one
tile of the image to its size in scene units, the `image`, and
`sky: true` (and `opacity` when it is under 1).

With `horizon` above 0 the geometry also carries `horizon`, four numbers
from 0 to 1: the colour of the image taken as a whole (each pixel
weighted by its alpha) and the mean of its alpha times the setting. The
sheet then goes on past its reach: four more rings of squares at
`height`, at 1.6, 2.5, 12 and 150 times its reach, and a last ring under
the outermost, below the level of the origin by 0.06 of its distance, so
that the layer meets the horizon and passes under it.

A mesh with `sky: true` and an `image` is drawn in the sky, not as a
surface:

- It is drawn where it is from the camera, with perspective, but behind
  everything else, however far away that is, and in front of the sky and
  its stars. A camera with no perspective does not draw it.
- Its colour is the image's own bytes times the light of the time of
  day: white in daylight, warm while the sun is near the horizon, dim and
  blue at night. It takes no light from the scene's lights and casts and
  receives no shadow.
- It is as solid as the image's alpha times `opacity`, and thins to
  nothing between 9 and 1 degrees above the horizon. A mesh that carries
  `horizon` thins instead to that: with `f` the share of the image left
  (1 at 9 degrees, 0 at 1), it is as solid as `alpha × f + horizon[3] ×
  (1 − f)`, times `opacity`, and its colour is the image's and the
  horizon's weighted by those two terms.

A renderer that does not know `sky` draws the mesh as any other that
carries an image. The Blender exporter sends such a mesh with each
corner brought along its line of sight to nine tenths of the camera's
far distance, which leaves it where it was in the picture, and Cycles
draws it as light seen by the camera only. With no camera it is left
out. Cloud does not dim the sun: a scene under an overcast sets its sun
and sky to suit.

#### Skies

A sky by name is a scene file that sets the weather: `world` lines for
the sun, the light of the sky and the haze, then a `geo:clouds` node and
an object for each layer of cloud. A scene includes it:

    world origin 37.7749 -122.4194 10
    world datetime 2026-06-18T16:30:00-07:00
    include skies/broken.vim3d

`@vim3d/patterns` has eight, as data (`skyKinds`): `clear`, `fair`,
`hazy`, `mackerel`, `broken`, `overcast`, `mist` and `storm`. Each is
pictured, with its file, in [the catalogue](patterns/README.md#skies).
The time of day is not part of a sky: it is the scene's `world datetime`.

A sky is `{ about, sun, light, haze, clouds }`: `sun` and `light` (1
each) are written as `world sun intensity` and `world sky intensity`;
`haze`, `{ density, height, color }`, as the three `world haze` lines,
with density 0 where there is none; and each of `clouds`, a kind and any
of `geo:clouds`' settings, as a node `/geo/sky-NAME` on an object
`/obj/sky-NAME` (`-1`, `-2`, lowest first, where there are several).
Every file also writes `world sky on`, `world sky lighting on` and
`world sun on`, so a sky is the whole weather whatever came before it.
`skyScene(name, sky)` gives the text.

No file need be there. `withSkies(read)` wraps the function a host reads
a scene's files with: a file the host does not have whose path ends in
`skies/NAME.vim3d`, for a sky of that name, is that sky's text. A file
that is there comes first, so a scene may keep and change its own copy.
The `vim3d-cli` and `vim3d-blender` commands read through it. Since `world`
settings are last-one-wins, lines after the include change a sky.

#### Water

`geo:water`, also from `@vim3d/patterns`, is a surface of water. Every
kind is pictured in [the catalogue](patterns/README.md#water).

    node /geo/bay geo:water
    set kind harbour
    set width 200
    set depth 120
    add geo
    name bay
    connect /geo/bay/geometry /obj/bay/geometry

| Setting | Meaning |
| --- | --- |
| `kind` (`lake`) | `pond`, `pool`, `lake`, `river`, `harbour`, `sea`, or one a host has added. |
| `definition` | Water written in the scene, as below, used instead of `kind`. |
| `width` (40), `depth` (40), `level` (0) | A rectangle of water about the origin, with its surface at `level`. |
| `calm` (1) | Multiplies the height of every wave, from 0 (level) to 10. |
| `wind` (0) | Degrees added to the bearing of every wave and of the flow. |
| `cuts` (64) | The surface is cut into this many squares along its longer side, from 1 to 256, and in proportion along the other. |
| `seed` (0), `resolution` (256), `params`, `colors` | As for `geo:pattern`, for the water's surface. A kind's colours are `deep` and `shallow`. |

A definition is an object: `surface`, required, a pattern (its colour is
the water's, its `height` its ripples, and its `roughness` how sharply
the water mirrors); `waves`, a list of `{ "length", "height", "toward" }`
with optional `steep` (0.7) and `speed` (1); `flow`,
`{ "speed", "toward" }`; and `about`. Lengths and heights are in scene
units, and a bearing is a compass bearing in degrees: north is −z and
east is +x.

The surface is the sum of its waves (Gerstner waves). For a corner at
rest at (x, z), a wave of length L, height A (above the level; the
trough is as far below) and bearing unit vector d moves it, at the
node's `time` input t (0 with nothing connected):

    k = 2π / L        c = sqrt(9.81 / k) × speed        φ = k × (d · (x, z) − c × t)
    up by A × sin φ,  along d by q × A × cos φ,  q = min(steep, 1 / (k × A × N))

where N is the number of waves, so that the surface never folds over.
Its normal is `(−Σ dx k A cos φ, 1 − Σ q k A sin φ, −Σ dz k A cos φ)`,
normalized. The corners on the edge of the rectangle are not moved, so
that the water meets its banks.

Its outputs are `image`, `normal` and `geometry`: a mesh with those
normals, `uvs` that lay one tile of the surface pattern to its size in
scene units, slid `flow.speed × t` toward the flow's bearing, the
pattern's `image` and `normalImage`, and two members of its own:
`water: true`, and `roughness`, the pattern's roughness as one number
(0.08 where it has none). A renderer uses a mesh's `roughness` in place
of the object's own when it draws the mesh's image; the Blender exporter
sends it the same way. The viewer mirrors the sky in the water; Cycles
mirrors the scene. The water is opaque, and does not know the ground
under it.

#### Kinds and definitions

The nodes of the asset packages (streets, vehicles, people, buildings,
plants, patterns) each build a whole thing from a **definition**: data
that says what it is. A package's built-in definitions are its
**kinds**, asked for by name with `kind`. A node with no `kind` set is
its first kind. [Digital assets](assets.md) is the guide to them.

For a vehicle, a person and each thing that stands in a street (the
nodes whose rows above say `definition`, other than `geo:street`), a
kind is numbers, choices, colours and words, and every one of them is a
setting of the node by the same name. A `definition` is a kind written
in the scene, laid over a built-in one:

| In a definition | Meaning |
| --- | --- |
| `from` | The kind it is laid over. Left out: the node's `kind`, or its first kind. |
| `numbers` | An object of numbers of that kind, by name. A name the kind lacks is an error. |
| `choices` | An object of the words the node takes from a few, by name. |
| `colors` | An object of colours, by name, each `"#rrggbb"`. |
| `words` | An object of what is written on it, by name. |

What is used for each setting is, in order: the setting of the node,
the definition's, the kind's. So these three give the same mesh:

    node /geo/a geo:car
    set kind sedan
    set length 5.2
    set top sign
    node /geo/b geo:car
    set definition {"from": "sedan", "numbers": {"length": 5.2}, "choices": {"top": "sign"}}
    node /geo/c geo:car
    set kind sedan
    set definition {"numbers": {"length": 5.2}}
    set top sign

A `definition` that is not an object, a `from` there is no kind of, a
number the kind lacks, or a value of the wrong type is an error under
the node's own code (`invalid-street`, `invalid-vehicle`, `invalid-structure`, `invalid-park`,
`invalid-person`) that names the node and the setting. A number out of
its range, a colour that is not a colour and a choice there is none of
are errors as they are when set on the node.

`geo:road`, `geo:line` and `geo:marking` take no such definition: a
road's kinds are sections of lanes, written with `section`, and a line's
and a marking's are shapes. `geo:street`, `geo:building`, `geo:plant`,
`geo:pattern`, `geo:clouds` and `geo:water` have definitions of their
own shape, each described in its section below.

A host adds kinds of its own by name. For the nodes above they are
definitions by node type and name, each then a `kind` like any other,
with a `definition` in a scene laid over it in turn:
`assets(contexts, { kinds: { 'geo:car': { patrol: { from: 'sedan' } } } })`,
or `vehicles(contexts, { kinds })`, `people(contexts, { kinds })` and
`streets(contexts, { parts })` for one package. A name a node already
has, a `from` there is no kind of, and a node type that takes none are
errors when the contexts are made. `streets(contexts, { kinds })`,
`buildings(contexts, { kinds })`, `plants(contexts, { kinds })` and
`patterns(contexts, { kinds })` add whole streets, buildings, plants and
patterns the same way.

#### Streets

`@vim3d/streets` makes the ground between buildings: a whole street as
one node, and each thing that stands in one as a node of its own. None
is a stored model; each is built from its numbers. `vim3d-cli` commands
install the package. Every part and every kind is pictured, with its
numbers, in [the catalogue](streets/README.md).

    node /geo/street geo:street
    set kind main
    set length 90
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry

A street runs along x, `length` long about the origin, with the middle
of its road at z = 0 and the road's surface at y = 0.

| Setting | Meaning |
| --- | --- |
| `kind` (`residential`) | `residential`, `main`, `avenue`, `bikeway`, `transit`, `cable`, `streetcar`, `alley`, `path`, or one a host has added. |
| `definition` | A street written in the scene, as below, used instead of `kind`. |
| `length` (60) | From 2 to 5000. |
| `trees` (−1) | How far apart its tree pits are. 0: none. −1: as the kind has them. |
| `road`, `walk` | Settings of `geo:road` and `geo:sidewalk`, laid over the kind's own. A `road` that has a `kind` or a `section` takes the place of the kind's lanes and width. |
| `furniture` | A list, used in place of the kind's. |
| `cars` | The share of the spaces along its curbs that have a car in them, from 0 to 1. Left out: as the kind has it. |
| `traffic` | How busy its lanes are, from 0 (empty) to 1. Left out: as the kind has it. |
| `far` (0) | Above 0, the geometry is levels of detail: everything, and from this distance only the ground and its lamps, signals and signs. |
| `seed` (0) | Another shading of the paving, and other cars. |

The sidewalks stand at the edges of the road, however wide its lanes make
it.

A definition is an object: `road`, settings for a `geo:road`; `walk`,
settings for the `geo:sidewalk` on each side (left out: none, and what
stands along the street stands on the ground); `median`, the width of an
island down the middle of a road longer than 20; `grates`, `true` for a
`geo:tree-grate` in every pit; `cars`, `traffic` and `people`, as the
settings of those names; `furniture`; and `about`.

**Cars.** The vehicles are nodes of `@vim3d/vehicles`, which a street
parks and drives; a setting of one that is wrong is an `invalid-vehicle`
error that names the node and the setting. `geo:car` is a vehicle standing on the ground about the
origin, its front toward +x: a hull lofted from tail to nose, a cabin of
glass, bumpers, a grille, lamps, door seams, mirrors and wheels. Its
kinds are `sedan`, `taxi`, `hatchback`, `suv`, `crossover`, `robotaxi`,
`shuttle`, `convertible`, `lowrider`, `muscle`, `pickup`, `van`,
`cargo-van` and `bus`. A kind is its numbers, its choices and its
colours, and any of them can be set.

- Numbers: `length`, `width`, `height`, `wheelbase`, `wheel`, `tyre`,
  `clearance`; the heights `hood`, `belt` and `deck`; where the cabin
  stands, each a share of the length from the back bumper, `cabinBack`,
  `roofBack`, `roofFront`, `cabinFront`; how it narrows, `nose`, `tail`
  and `roof`; `ride`, `steer`, `scoop`, `rearWheel`, `rim`,
  `noseLength`, `bed` and `board`.
- Choices: `body` (`car`; `open`: no roof, two seats and a wheel in a
  tub; `fastback`: a roof that falls to the tail; `cargo`: a tall van in
  one hull), `windows` (`full`, `coupe`, `panel`, `row`, `one`),
  `wheels` (`steel`, `wire`, `mag`, `whitewall`, `turbine`), `livery`
  (`none`, `stripes`, `pinstripe`, `two-tone`, `checker`, `band`), `top`
  (`none`, `sign`, `rack`, `vinyl`), `spoiler` (`none`, `ducktail`,
  `wing`), `sensors` (`none`, `dome`, `pods`, `bar`: what a car that
  drives itself sees with) and `glass`.
- Colours: `color` (its paint; the sills are a shade of it),
  `bandColor` (what is painted on it), `trimColor`, `chromeColor`,
  `glassColor` (tinted glass), `clearColor` (clear glass), `tyreColor`,
  `hubColor`, `whitewallColor`, `lightColor`, `tailColor`, `signalColor`, `plateColor`, `interiorColor`,
  `seatColor`, `signColor`, `shadowColor`, `vinylColor`, `sensorColor`,
  `lensColor` and `boardColor`.

With `glass tinted` the windows are part of `geometry` and a closed car
is drawn without its seats. With `glass clear` the seats are drawn and
the windows are the `glass` output, a mesh of their own in
`clearColor`: connect it to an object that is partly solid
(`diffuse 1 1 1 0.25`) to see through them.

`people` (0 to 4; 0) seats that many people in a car, the driver first
with hands on the wheel (a car with `sensors` has no driver: all are
passengers). An open car, a van, a cargo van and a car with a `bed`
seat 2; more than there are seats for fills the seats. `seed` (0) says
who they are. Each is a `geo:person` of `@vim3d/people` in the pose
`sit`, made a little shorter where the roof is low, and part of
`geometry`. They are made only where they show: in an open car, or
with `glass clear`.

`geo:motorcycle` is a motorcycle on its two wheels, its front toward
+x: a `cruiser`, a `chopper` or a `standard`. Its numbers are
`wheelbase`, `wheel`, `tyre`, `rake`, `seat`, `bars` and `steer`; its
choices `wheels` and `livery` (`pinstripe`, `none`).

A street stands cars in the spaces of its parking lanes that lie
parallel to the curb, each facing the way of its side of the road, and
drives them in its lanes of traffic, each going the way of its lane; a
bus lane has buses, and now and then a space has a motorcycle. No car stands on a crossing or past a stop line. A
few different cars are made, each in a paint of its own, and each is
drawn at every place one of it stands, so a street full of cars costs
little more than a street with one of each. In a junction or a grid
every stretch of street has cars of its own.

**People.** A street has people on its sidewalks: `people`, from
0, none, to 1, crowded, or as its kind has them. A street with no
sidewalk and no cars, a path or a quiet alley, has them on the road
itself. Each is a `geo:person`
from `@vim3d/people`, standing on the sidewalk clear of its curb; those
who walk face one way or the other along the street, and those who
stand face any way. Sixteen different people are made at most, and each
is drawn at every place one of it stands. In a junction or a grid every
stretch of street has people of its own, and `people` there sets them
for all its streets (−1: as the kinds have them). From beyond `far`
they are not drawn.

**Through time.** `time` (0) on a street, a junction or a grid is how
many seconds have gone by. It is an input as well as a setting, so
`expr /geo/street/time "$T"` runs it with the scene. By `time` each
person who walks has gone on at the pace of the pose (`walk` 1.4 a
second, `stroll` 1.1, `swagger` 1.2, `jog` 3, `carry-board` 1.3), in
the step of the walk that distance brings (see
[People](#people): `travel`), and each car in a lane has driven on (a
car 9 a second, a bus 7, a tram 6). Each goes along its own stretch of
street and comes in again at the other end. Those who stand, and cars
at the curb, stay. The ground and what stands along it are built once
and kept: at each frame only the people who walk are made again, one of
each different person, and placed with the cars. With `time` 0 a street
is exactly as it is without it.

**Rails.** A lane of traffic of the kind `tracks` has two rails set in a
strip of concrete; `cable` has them closer, with the slot of a cable
between them and a hatch over it now and then. `geo:tram` is a car that
runs on them, its front toward +x: a `cablecar` (open at the front, with
benches that face the street and a board to stand on; `open` is the
share of its length that is so), a `streetcar` and a `tram`. Its numbers
are `length`, `width`, `height`, `floor`, `open`, `windows`,
`clerestory`, `pole` and `taper`; `text` is where it is going, written
on its front. With `traffic`, a street runs cable cars in its `cable`
lanes and streetcars in its `tracks` lanes, and no other traffic in
them. In a junction the rails of each way in run on to the middle, to
meet those of the way in opposite.

**Signs and lettering.** `geo:sign` writes `text` on its plate in
strokes: capital letters, figures and hyphens, a `/` starting a new
line, made narrower where a line is too long for the plate. Its kinds
are `stop`, `yield`, `round`, `panel`, `name` (two blades, `text` and
`cross`, each read from both sides), `speed` (the last line, the number,
large), `oneway` (an arrow toward +x), `warning` and `bus`; each comes
with words of its own, and `text ""` leaves it blank. `textColor` is the
colour of the letters.

**At the roadside.** `geo:shelter` is a bus shelter (`glass`, `canopy`,
`classic`), its back wall on z = 0 and open toward +z. `geo:pole` is a
utility pole (`wood`, `double`, `service`): cross arms with their wires,
lower cables, a transformer or a street light as its numbers say. Its
wires run along x and reach half a `span` each way (`ahead` and `back`
where one way is another length), hanging lowest at the far end by
`sag`, so that two poles a span apart are joined; with a light it gives
`lantern` and `points` as a lamp does. `geo:cone` is a `cone`, a `tall`
one, a `drum` or a `post`; `geo:barrier` a `sawhorse`, a `jersey`
barrier of concrete, one of plastic filled with `water`, a crowd `rail`
or a panel of site `fence`, its length along x; `geo:newsbox` a
newspaper `box`, a `rack` of them or a `cabinet`, with `text` on each.

Each thing in `furniture` is an object:

| Member | Meaning |
| --- | --- |
| `type` | A part's node type, such as `"geo:bench"`. Required. |
| `props` | The part's settings, as the node takes them. |
| `every` | How far apart they stand, from 0.5. Required. |
| `start` (0) | How far along the first one is. |
| `sides` (`both`) | `both`, `left` (z below 0), `right`, `alternate` (one side, then the other), or `middle` (on the line z = 0). |
| `back` (0.6) | How far behind the face of the curb. |
| `face` (`road`) | Which way its +z is turned: to the `road`, to the `walk`, `along` the street, or to the `traffic` that drives on its side (so a sign is read by those it is for). |
| `from` (`start`) | `end` measures `start` from the other end of its side: the end that traffic on that side leaves by, where a stop sign stands. |

The first on the right stands at x = `start` − `length` / 2 and the rest
follow toward +x; the left side is the right side turned half way round
about the origin. One that would stand in a tree pit is moved along to
clear it.

A part that is joined to the next of its kind (`geo:pole`, by its wires)
is stood another way: evenly from one end of the street to the other, as
near `every` apart as divides its length, half a span in from each end,
and each is told the span. Its wires so run the whole street and stop at
its ends. On a way in to a junction the first stands at the corner
instead, and its span toward the junction reaches the middle, to meet
the one from the street opposite; `left` and `right` are then the same
side of the road on both, so that one line of poles crosses every
junction of a grid.

The outputs:

| Output | What it is |
| --- | --- |
| `geometry` | A merge of the ground (one mesh: road, sidewalks, island) and, for each thing in `furniture` and for the grates, an `instances` geometry: the part's mesh once, and a matrix for each place. |
| `lanterns` | The same for the `lantern` of every part that gives one, at the same places. An object given it with an `emission` is the street's lights lit. |
| `trees` | Points: one for each tree pit, on the soil. |
| `lamps` | Points: where each light of each lamp and signal is, each with the `color` of its lantern; a signal's also has an `intensity`, since it is fainter than a lamp. Connected to the `points` of a point light, they are a light at every lamp. |

The parts are the nodes in the table above. Each stands at the origin
with y = 0 as the ground it stands on. One with kinds takes `kind` and
the numbers its kinds are written in; a number left unset is the
kind's. The kinds and numbers of all of them are data, `streetParts`,
which the catalogue lists.

`geo:lamp` gives its post as `geometry`, the part that is lit as
`lantern`, and `points`, one where each light is. Its numbers are
`height`, `arm`, `arms` (1 to 4 lanterns or arms round the post) and
`base`. `geo:signal` does the same; `lit` chooses which light is on
(`red`, `amber`, `green`, `none`), and only that one is in `lantern`.

`geo:sidewalk` has its curb's face at z = 0 and its paving toward +z.
`strip` is the width of a planted strip behind the curb, `pits` how far
apart tree pits are, and `drives` a list of places along x where a
driveway crosses: there the curb drops and the paving ramps. It gives
`trees`, a point for each pit or, with a strip, along the strip.

`paving` names how it is paved: `slabs`, `scored`, `plain`, `tinted`,
`brick`, `herringbone`, `basket`, `flags`, `setts` or `checker`. A
paving is data (`pavingKinds`): how its pieces are laid, the size of
one, the joint between them, how far their shade varies, and colours of
its own. Every piece is two triangles with a colour, so nothing is
textured. `slab` above 0 is the length of a piece, in place of the
paving's own, and `joint` from 0 the width of a joint. A walk has at
most 8,000 pieces: on a longer one they are made larger. `zones` is a
list of lengths of curb that are painted, each `[from, to, paint]`.
`geo:curb` takes `paint` for the whole of it: `none`, `red`, `yellow`,
`white`, `green` or `blue`.

**Roads.** `geo:road` is asphalt along x from curb to curb about z = 0,
with its paint, and it is a `kind` or a `section`. A section is a list
of lanes from the left curb (z below 0) to the right. Each lane is a
string of words: what it is, then in any order its width, its direction
and its kind.

    node /geo/road geo:road
    set section ["parking", "bike green", "buffer posts", "drive", "yellow solid-dashed", "drive", "bike", "parking angle 5"]

| Lane | As wide as | Kinds (the first unless told) |
| --- | ---: | --- |
| `drive` | 3.3 | `plain`; `straight`, `left`, `right`, `left-straight`, `straight-right`: an arrow where the lane ends; `sharrow`; `tracks`: rails for a streetcar; `cable`: rails with the slot of a cable between them |
| `parking` | 2.4 | `parallel` (a tick at each space, every `stall`), `angle`, `unmarked` |
| `bike` | 1.6 | `painted`, `green` (painted all over) |
| `bus` | 3.5 | `red` (painted all over), `painted` |
| `turn` | 3.3 | A middle lane for turning left out of either direction. |
| `buffer` | 0.9 | `hatched`, `posts`, `curb` (a low island), `planted` |
| `median` | 2 | `planted`, `paved`, `painted` |
| `shoulder` | 1.5 | |

A direction is `forward` (along +x), `back` or `both`. A lane with none
goes the way of its side of the road: with `traffic` `right`, lanes at
z above 0 go forward; with `ways` `one`, every lane does. A lane can
also be an object: `type`, `kind`, `way`, `width`.

The line between two lanes follows from them. Between lanes of traffic
that go opposite ways it is yellow, of the kind `centre` names
(`double`, `solid`, `dashed`, `solid-dashed`, `dashed-solid`, `none`);
between lanes that go the same way, white dashes; beside a bike lane, a
bus lane or a shoulder, an unbroken white line; each side of a `turn`
lane, a yellow `solid-dashed` line with the dashes on the lane's own
side. A buffer and a median paint their own edges. A string in the
section that begins with a paint (`white`, `yellow`, `green`, `red`,
`blue`, `black`) or is `none` names the line at that place instead: the
paint, then the kind of line, then if wanted its width. One before the
first lane or after the last runs along that edge of the road.

A kind of road is a section by name (`roadKinds`): `two-way`,
`one-way`, `four-lane`, `turn-lane`, `country`, `bike-lanes`,
`green-lanes`, `protected`, `transit`, `boulevard`, `cable`, `streetcar`. `two-way` has no
section: it is built from `width`, `lanes` (an odd count is one-way)
and `parking`, the width of a parking lane along each curb. With a
section the road is as wide as its lanes; a `width` set as well is made
up by widening or narrowing the `drive` lanes, none below 2.

`crosswalks` (`none`, `start`, `end`, `both`) paints a crossing of the
kind `crossing` names (`zebra`, `ladder`, `lines`), `crosswalk` long,
and `stops` a stop line across the lanes that come to that end. Other
paint stops short of both. `symbols` is how far apart the bicycles of a
bike lane and the arrows of a turn lane are painted. `covers` is how
far apart manholes are, `drains` the storm drains in each gutter, and
`wear` from 0 to 1 how much the road is mended, cracked, stained and
holed; `seed` scatters them otherwise. A road is one mesh.

**Paint, covers and wear, one at a time.** `geo:line` is a line of a
kind (`lineKinds`: `solid`, `dashed`, `dotted`, `double`,
`solid-dashed`, `dashed-solid`, `double-dashed`, `wide`) in a `color`
that is a paint by name or any colour. It runs along x for its
`length`, or through `path`, a list of 2 to 512 places `[x, z]`; at a
corner it keeps its width, and a path that ends where it began goes all
the way round. Each stripe of a kind lies so many line-widths to the
right of the path, which for a path along +x is toward +z.
`geo:marking` is a sign painted on the road for traffic that travels
along +x, `length` from foot to head and `width` across
(`markingKinds`): `arrow`, `left`, `right`, `left-straight`,
`straight-right`, `bike`, `bike-lane`, `sharrow`, `diamond`,
`stop-bar`, `yield`, `zebra`, `ladder`, `lines`, `hatch`, and `word`,
which writes `text` in strokes, each word on a row of its own with the
first nearest the reader. It has the letters A to Z, the digits and a
hyphen; any other is left as a gap. `geo:cover` is iron in the ground:
`manhole`, `drain`, `utility`, `valve`, `vault`. `geo:patch` is wear:
`patch`, `trench`, `crack`, `pothole`, `stain`, each another shape for
another `seed`. A pothole is drawn on the road and is not a hollow in
it.

Paint lies above the road in layers, so that no two surfaces share a
height: wear at 0.004, a lane painted all over at 0.008, lines and
markings at 0.012, covers at 0.016.

**Where streets meet.** `geo:junction` is the ground where streets meet,
about the origin. Its ways in are `east` (toward +x), `west`, `south`
(toward +z) and `north`: all four for the kind `cross`, east, west and
south for `tee`, east and south for `bend`, or the ones listed in
`arms`. `street` is the kind of street that runs along x and `cross` the
kind along z (the same, left out). The junction is the rectangle where
the two streets would overlap, sidewalks included: asphalt in the middle,
and in each of its four corners what the ways in on either side call
for. Between two ways in there is a sidewalk corner whose curb turns with
the radius `corner`, never more than the sidewalks leave room for; beside
one way in only, the sidewalk is carried straight across; beside none, it
goes round the outside of the bend. A street with no sidewalk leaves its
side of a corner bare, so an alley opens onto a street as a mouth of
asphalt. A crossing of the kind `crossing` (`zebra`, `ladder`, `lines`,
`none`) lies over each way in, `crosswalk` long where the sidewalk beside
it leaves room, with a pad of studs on the sidewalk at each end.

With `length` above 0 a street of that length stands on each way in
along x, and one `crossLength` long on each along z (−1: the same
length). Each starts at the edge of the junction and runs outward. A
street that comes to a junction paints no crossing of its own, and with
`control` set it has a stop bar at the junction and none at its far end.
`control stop` stands a stop sign on each way in; `control signals` a
signal on a mast, green for the street along x and red for the one along
z. Each stands on the corner to the right of those who arrive, facing
them. With `length` 0 the junction is the middle alone, for streets of
the scene to be brought to.

`geo:grid` is blocks of streets about the origin: `columns` blocks along
x and `rows` along z, the middles of its junctions `width` apart along x
and `depth` apart along z, with a street of the kind `street` along x and
`cross` along z between them. `edges open` runs the streets on half a
block past the outermost junctions; `closed` stops them there, with bends
at the corners of the grid and tees along its sides. `ground paved` draws
the ground of each block, level with the sidewalks. A grid may have 400
junctions.

Both give `lanterns`, `trees` and `lamps` as a street does, for all their
streets together. A grid also gives `blocks`, the middle of each block,
and `lots`: places to build round the edge of each block. Each point is
the middle of a lot `lotDepth` deep (never more than half the block)
whose front is at the back of the sidewalk, and carries `side`, the way
its front looks, and `lot`, its width and depth. With `fronts all` the
lots at the two ends of a block face the cross streets and those between
them face the streets along x; a block too short to leave a lot between
its ends, and `fronts along`, have lots along x only. The lots of one
side are all one width, about `lot`, and fill it. `geo:row` stands a
different building on each lot, its front to its street; `geo:copy`
with `orient horizontal` stands any one thing on each.

    node /geo/town geo:grid
    set columns 3
    set rows 2
    set control stop
    node /geo/houses geo:row
    connect /geo/town/lots /geo/houses/points

Nothing is made twice. A junction is one mesh for each set of ways in,
the street along x is one street and the street along z another, and
each thing that stands along them is one mesh; all are drawn as
instances at every place they stand. A grid of thirty-six blocks is made
of exactly as many triangles as a grid of four. With `far`, both are
levels of detail as a street is.

A setting that is not a number in its range, a colour that is not a
colour, a kind there is none of, or a part there is none of, is an
`invalid-street` error that names the node and the setting.

#### People

`@vim3d/people` makes people. `geo:person` is a person standing on the
ground about the origin, facing +z with the left hand toward +x: a
low-poly figure of closed solids, about 1,500 triangles, with a face.
None is a stored model. `vim3d-cli` commands install the package. Every
kind and every choice is pictured in
[the people catalogue](people/README.md).

Its kinds are `commuter`, `skater`, `professional`, `tourist`,
`shopper`, `courier`, `jogger` and `child`. A kind is a build, clothes,
a pose and colours, and any of them set is used in its place. The build
is `height` (0.8 to 2.6), and `shoulders`, `depth`, `limbs` and `head`
(each 0.6 to 1.6, where 1 is as most people are). The choices are
`pose` (`idle`, `sit-ground`, `jog`, `walk`, `swagger`, `wave`,
`stroll`, `carry-board`, `ride-board`, `sit`, `look-up`), `outerwear`
(`hoodie`, `jacket`, `puffer`, `coat`, `tee`), `hair` (`short`, `long`,
`ponytail`, `afro`, `buzz`, `bob`), `hat` (`none`, `beanie`, `cap`,
`cap-backwards`, `bucket`, `helmet`), `bag` (`none`, `daypack`,
`courier`, `messenger`), `carries` (`none`, `cup`, `tote`, `board`,
`riding`) and `glasses` (`none`, `sunglasses`). The colours are
`skinColor`, `hairColor`, `hatColor`, `color` (the outerwear),
`shirtColor`, `pantsColor`, `shoeColor`, `soleColor`, `accentColor`,
`bagColor`, `carriedColor`, `carriedAccentColor`, `metalColor`,
`eyeColor` and `gripColor`.

A pose is a turn about x, y and z, in degrees, at each of thirteen
joints: `pelvis`, `torso`, `head`, `shoulderL`, `elbowL`, `shoulderR`,
`elbowR`, `hipL`, `kneeL`, `ankleL`, `hipR`, `kneeR` and `ankleR`.
`turns` is an object of joints with turns of the scene's own, laid over
the pose. Whatever the pose, the lowest point of the person is at
y = 0; with `carries riding` that is the wheels of the board under the
feet.

**Walking.** `travel` (0) is how far the person has walked, in scene
units. In a pose that walks (`walk`, `stroll`, `swagger`, `jog`,
`carry-board`) it turns the arms and legs through a stride, one every
`stride` units (1.4; a jogger's is 2.4), and the lower foot is set on
the ground. `path` is a list of at least two `[x, z]` points: with one,
the person is also moved `travel` along it, facing the way it goes, and
comes back from the end, turning there. With no `path`, `wander` (0)
above 0 makes one: from the origin to five places within that distance,
chosen by `seed` (0). In a pose that does not walk a person is moved
along its path and does not step. `turns` are laid over the stride.

`travel` is an input as well as a setting, so an expression or a
channel drives it through time:

    node /geo/walker geo:person
    set pose walk
    set path [[-6, 0], [6, 0]]
    expr /geo/walker/travel "$T * 1.3"

With `travel` 0 and no path a person is exactly its pose.

A setting that is not a number in its range, a colour that is not a
colour, a kind or a choice there is none of, or a joint there is none
of, is an `invalid-person` error that names the node and the setting.

#### Structures

`@vim3d/structures` makes bridges and viaducts. Each lies along x,
centred on the origin, with the water or the ground at y = 0 and the
top of its deck at `height`, flat from end to end. Every kind, with its
numbers and a picture, is in
[the structures catalogue](structures/README.md).

**`geo:bridge`** is a suspension bridge: two towers `span` apart, a
side span of `side` beyond each (0: none), and a deck `width` wide
hung from two cables. A tower is two legs, one outside each edge of the
deck, `tower` high above it, rising in `tiers` that step in, joined by
`crossbars` above the deck and one bar below it, on a pier. Each cable
runs from the deck at one end over both towers to the deck at the
other, and hangs to `clear` above the deck at the middle of the main
span; a hanger joins it to the edge of the deck every `hangers`. The
deck carries `lanes` of road each way, each `lane` wide, and a walkway
each side of what is left, which must be at least `walk`; with no lanes
the whole deck is walkway. `deck` is a `girder` or a `truss` `depth`
deep. With `ends` `blocks` a block of concrete holds each cable at each
end. `lamps` is a place at the top of each tower leg.

**`geo:viaduct`** is a deck `length` long on piers about `piers` apart,
set evenly. With `form` `beams` each pier is a column `pier` thick with
a head; with `arches` the piers are walls and a round arch spans each
opening. It carries `lanes` of road each way, or `tracks` of railway
(two rails 1.435 apart on sleepers, on a bed of stone), not both; with
neither, a path. `parapet` is a `wall`, `bars` or `none`.

Both take `far`: from further off than that the node gives a second
level of detail without hangers, railing posts, road lines, sleepers
and footings. A setting out of range is an `invalid-structure` error
that names the node. Both take a `definition`
([Kinds and definitions](#kinds-and-definitions)).

#### Parks

`@vim3d/parks` makes what stands in a park and a square. Everything
stands on the ground at y = 0, about the origin. Every kind, with its
numbers and a picture, is in [the parks catalogue](parks/README.md).

**`geo:playground`** is a floor `width` by `depth` of `surface`
(`rubber`, `sand` or `bark`), a fence `fence` high round it (0: none)
with a gate `gate` wide in the middle of its front, toward +z, and on
it `swings`, `slides` and `climbers`, each on a round pad, set out from
left to right in an order `seed` chooses, with `pods` stepping pods
along the front. What does not fit is an error. Each thing in it is a
node of its own: **`geo:swings`** (`seats` on a beam `height` high,
each with `bay` of it, a `belt` or a `bucket`; `swing`, in degrees
forward of straight down, is an input too, so that
`expr /geo/swings/swing "sin($T * 2.4) * 30"` swings them),
**`geo:slide`** (a platform `height` high at the origin, a ladder
behind and a chute `length` toward +x with `bumps` rises) and
**`geo:climber`** (`form` `dome`, a dome of bars; `net`, a mast with
ropes to the ground; `helix`, two rails that wind upward; `radius`,
`height`, `bars` round it and `rings` up it).

**`geo:fountain`** is a pool of `radius` with a rim `rim` high and
`wall` thick, round or (`plan` `square`) square, with `tiers` bowls on
a stem and `jets` jets that rise `spray`. It gives `stone` and `water`
apart as well as `geometry`, which is both. **`geo:monument`** is
`steps` steps round a base `base` high and `width` wide, carrying
(`form`) a figure, a `column` with a figure on top, or an `obelisk`,
`height` in all. The figure is a person of `@vim3d/people`, `figure`
tall, in `pose`, every part the colour `bronze`. **`geo:steps`** climb
`rise` toward −z in `steps` treads each `tread` deep, `width` wide,
with `sides` `walls`, `open` or `rails`; one tread is a ramp.
**`geo:plaza`** is paving `width` by `depth`: `panels` about `panel`
across with a `band` between them, `checker`, or `plain`, inside a
`border`; `raised`, it has steps down across its front.

A setting out of range is an `invalid-park` error that names the node.
All of them take a `definition`
([Kinds and definitions](#kinds-and-definitions)). A fence by itself is
`geo:fence` of the buildings.

#### Buildings

`geo:building`, `geo:grammar` and the part nodes (`geo:window`,
`geo:door`, `geo:roof` and the rest) are not built into `@vim3d/core`. They come from the package
`@vim3d/buildings`, installed through the context registry (§7):
`compileScene(source, { contexts: buildings() })`. The Vim3D command
line and the Blender exporter install them for every scene.

Every kind, paint and part is shown, with its numbers and choices, in
[the catalogue](buildings/README.md). The package writes that page from
its own data: `buildingCatalog()` gives each kind's numbers with what
they change, its paints with their colours, its parts, how many
triangles it makes at each level of detail, and scenes that show it.

Where `geo:lsystem` rewrites a string, `geo:grammar` rewrites a
**shape**: a name and a box in space (an origin, three axes `x`, `y`,
`z` and three sizes). A rule replaces a named shape by others, mostly by
cutting its box into parts, and each part is rewritten in turn. A name
with no rule is a final piece. So a building is a short list of rules,
and the same rules on another lot give another building.

| Prop | Meaning |
| --- | --- |
| `rules` | A list of rule strings (required). |
| `start` | The name of the start shape (the first rule's). |
| `width`, `depth` | The start shape's size along X and Z (10 each). |
| `footprint` | The lot's outline in place of a rectangle: a list of `[x, z]` corners, in either order round, or a list of such lists, the outline and then its courtyards. Also an input, so it can be wired from `geo:footprint`. See "Lots of any shape" below. |
| `fronts` | On a footprint, which walls `comp` calls `front`: `facing` (the default), `all` or `one`. |
| `height` | Above 0, the start shape is a box that tall, standing on the ground and centred on the origin. At 0 (the default) it is a lot: a flat shape lying on the ground, to be extruded. |
| `params` | Numbers the rules can name: `{"floors": 3}`. |
| `colors` | The colour of final pieces by name: `{"Wall": "#c9b79a"}`. A name without one gets a grey fixed by the name. |
| `parts` | A part to build at final pieces, by name: `{"Window": {"type": "geo:window", "arch": 1}}`. See "Parts" below. |
| `glass` | Names of final pieces that are glass (`["Glass"]`). |
| `seed` | Chooses between rules with weights (1). |

A rule is `Name = successor`, `Name ? condition = successor`, and either
with `: weight` at the end. The successor is a list of the following.

| Written | Does |
| --- | --- |
| `Name` | Makes a shape of that name with the current box. |
| `split(x) { size: successor \| ... }` | Cuts the box along `x`, `y` or `z` into parts, in order. |
| `comp { face: successor \| ... }` | Replaces a solid by its faces: `front` (+z), `back`, `left`, `right`, `top`, `bottom`. `side` is every upright face without an entry of its own and `all` every face without one. A face with no entry is left out. A solid with an outline gives a wall for each of its edges, named by the way it faces, and for each edge of a courtyard a `court`. |
| `inset(length)` | Draws a lot, a top or a solid in from its edges all round by that much, as its outline shrinks. If the outline comes apart the largest piece is kept, and if nothing is left the shape is gone. For a yard round a building, or a tower in tiers. |
| `place(x, y, width, depth)` | On a flat shape, a rectangle `width` by `depth` with its corner `x` along and `y` up the shape: what `move(x, y, 0) size(width, depth, 0)` makes. On a shape with an outline it is moved to the nearest place where all of it is on the shape and clear of any courtyard, and made smaller, by three tenths up to four times, while there is no such place; then it is left out. The rectangle has no outline. It is how a chimney or a room on a roof stays on the roof, whatever the lot: `Top = Roof [ place(w * 0.6, h * 0.3, 0.75, 0.6) Chimney ]`. `extrude` then stands a mass on it. |
| `bay(out, cut) { face: successor \| ... }` | Makes an angled bay on a face: a `front` standing `out` from the wall and narrower by `cut` at each end, a slanted `left` and `right` face joining it to the wall (`side` is both), and a `top` and `bottom` cap. With a `cut` of 0 the bay is square. The front and sides are faces like any other. A cap is a four-cornered piece: give it a name, not a rule that cuts it. |
| `extrude(length)` | Gives a flat shape depth. A lot becomes a mass standing on it, with `y` up. Any other face is pushed out along the way it faces, or into the wall when the length is below 0. |
| `slope(across, along)` | Tilts the top of a solid: `across` higher at its far side in `x` than at its near side, and `along` higher at its far side in `z` (0 when left out). Below 0 is lower. Its sides stay upright and its footprint the same; a slope steeper than the solid is tall stops at its base. For a fin or a wall cut on a rake. It comes last: a shape with a slope cannot be split or taken apart into faces. |
| `move(x, y, z)`, `size(x, y, z)` | Moves the box along its own axes, or sets its three sizes. |
| `[`, `]` | Remembers the box, and puts it back. |
| `Nil` | Nothing. |

**Sizes in a split.** A part's size is fixed (`1.2`) or flexible
(`~1.2`). Fixed parts get their size. Flexible parts share what is left
in proportion to their sizes: with length `L`, fixed sizes summing to
`A` and flexible sizes `f_i`, part `i` is `f_i * (L - A) / sum(f)`.
Fixed parts that do not fit all shrink alike.

**Repeats.** A part followed by `*` is repeated. With `R` the sum of the
repeated parts' sizes and `F` the sum of the other flexible sizes, there
are `n = max(1, round((L - A - F) / R))` copies, and repeated parts are
then flexible, so the row always fills the length exactly. Repeated
parts that stand together repeat together: `~1: A * | ~3: B *` gives
`A B A B`.

**A face** from `comp` is a flat shape (its `z` size is 0) with `x`
along it, `y` up it (on the top, toward the back) and `z` the way it
faces, so `split(x)` on a facade cuts it into bays and `split(y)` into
floors.

**Arithmetic** in sizes and conditions is that of `geo:lsystem` rules.
It can name the node's `params`, `width`, `height` and `depth`; the
current box's sizes `w`, `h` and `d`; and `index` and `count`, the
shape's place in the split that made it (from 0) and how many parts that
split made.

**Which rule.** Rules for a name are tried in the order written, and
the first whose condition holds is used, so a rule with no condition
after others says what happens otherwise. The rules straight after it
with the same condition (or also none) are its alternatives: `seed`
picks among them by weight (1 unless given). If no rule's condition
holds the shape is dropped.

The outputs are `geometry`, one mesh with a colour at every corner (a
box for a solid piece, a rectangle for a flat one); `glass`, a second
mesh holding the glass of every window and every piece named in `glass`,
so a scene can connect it to an object with a shine the walls do not
have (`roughness 0.08`, `metalness 0.35`); and `points`, one
for each final piece: `{ position, tangent, up, normal, size, symbol,
value, index, count }`: the box's origin, its `x`, `y` and `z` axes, its
three sizes, its name, and its `x` size as `value`. These are what
`geo:stamp` takes, so a final piece is somewhere to put a window. At
most 100,000 pieces are made and rules nest at most 64 deep.

```vim3d
node /geo/house geo:grammar
set rules ["Lot = extrude(floors * 3 + 0.6) Mass", "Mass = comp { front: Front | side: Wall | top: Roof }", "Front = split(y) { ~3: Floor * | 0.6: Cornice }", "Floor = split(x) { 0.4: Wall | ~2.2: Bay * | 0.4: Wall }", "Bay = split(x) { ~1: Wall | 1.1: Opening | ~1: Wall }", "Opening = split(y) { 0.9: Wall | 1.5: Window | ~1: Wall }"]
set width 9
set depth 12
set params {"floors": 3}
```

**Parts.** A window, a door, a roof, a wall of boards, a cornice, a panel, steps,
a porch and a chimney are nodes of their own, each a
function of a few numbers, with a `geometry` output. Lengths are in
scene units and colours are `"#rrggbb"`.

A window or a door fills an opening: it is built with x across the
opening, y up it and z out of the wall, the opening's lower left corner
at the origin and the wall face at z = 0. The opening is cut back
`depth` into the wall, so the part carries its own reveal.

| Node | Props |
| --- | --- |
| `geo:window` | `width` (1.1), `height` (1.5), `depth` (0.12): the opening and how far the glass is set back. `frame` (0.06): the frame's width. `columns` (1), `rows` (2): panes across and up; with two rows the bar between is a heavier meeting rail, as on a sash window. `arch` (0): 0 is a flat top and 1 a half circle. `trim` (0.1): a casing round the opening. `sill` (0.08): how far a sill stands out. `hood` (0): how far a hood on two brackets stands out above. `pediment` (0): above 0, a small gable on the hood; 1 rises a quarter of its width. `frameColor`, `glassColor`, `trimColor`, `sillColor`, `wallColor`. Also `scroll` (0): the hood's two brackets scrolled. `keystone` (0): the size of a keystone at the head, in `keyColor`. `colonnettes` (0): the thickness of a slim round column each side, with a head in `capitalColor`. `sashColor`: the sashes and glazing bars in a colour of their own. Over an arch the casing and the hood follow the arch. |
| `geo:door` | `width` (1.1), `height` (2.3), `depth` (0.15), `frame` (0.07), `arch`, `trim` (0.12), `hood` as for a window. `panels` (3), `columns` (2): rows and columns of raised panels. `glazed` (0): the share of the rows, from the top, that are glass. `transom` (0): the share of the height taken by a light over the door. `color`, `frameColor`, `glassColor`, `trimColor`, `wallColor`. |
| `geo:siding` | `width` (4), `height` (3): a flat piece of wall. `board` (0.19): the height of one board (taller on a wall with room for more than 400). `offset` (0): how high the piece's lower edge stands; the lines between boards fall at whole numbers of `board` above the ground, so pieces side by side have their boards in line. A grammar sets it. `surface` (`mesh`): `mesh` makes a strip for every board and every line; `image` makes one flat piece with `uvs` and an `image` that repeats. `bond` (0): with an image, a brick's length, which makes the wall brick: courses `board` high with upright joints, each course half a brick along from the one below, each brick a little lighter or darker than the next. `color`, `lineColor`. |
| `geo:roof` | `kind` (`hip`), `width` (8), `depth` (10): the rectangle it covers, x and y along its sides and z up. `pitch` (30): the slope in degrees. `overhang` (0.3): how far the eaves pass the walls. `ridge`: `x` or `y`, the way a hip's or gable's ridge runs (along the longer side). `parapet` (0.5): the height of a flat roof's low wall. `rise` (2.4): the height of a mansard. `color`, `wallColor`. A gable also takes `gableColor`, for its two triangles of wall, and `trimColor`, which adds boards along its slopes. `dormers` (0): that many dormers along each of the two slopes beside the ridge of a hip or a gable, or along the front and back of a mansard. Each is a window in a small gabled box `dormerWidth` (1.3) wide with walls `dormerHeight` (1.4) high, in `wallColor` with `trimColor` round its window and `glassColor` in it. As many are made as fit, and none on a roof too low to hold one. Has a `glass` output. `footprint`: an outline to cover in place of the rectangle, as `[x, y]` corners, or the outline and then its courtyards; see "Lots of any shape". |
| `geo:cornice` | `width` (4), `height` (1): the band of wall it covers. `out` (0.4): how far its crown stands out. `spacing` (0.62): the step between brackets. A frieze, brackets with a motif between each two, a row of small blocks, and mouldings stepping out to the crown. `brackets` (1), `dentils` (1): 0 leaves the brackets or the small blocks out. `pairs` (0): 1 sets the brackets in pairs. `scroll` (1): scrolled brackets, or with 0 plain blocks. `frieze` (`panels`): the motif between brackets, one of a frieze's. `color`, `accentColor` (the motif), `bracketColor`, `dentilColor`, `friezeColor`, `crownColor`. |
| `geo:panel` | `width` (1), `height` (0.7), `border` (0.08): a raised panel in a moulded frame, as under a window. `motif` (`plain`): a figure on its field: `diamond`, `sunburst` (rays fanning up from the middle of the lower edge), `disc` or `cross`. `color`, `frameColor`, `motifColor`. |
| `geo:stairs` | `width` (1.6), `height` (2.6): steps down from a door, out from the wall, a riser about every 0.18. `tread` (0.28), `landing` (1): the depth of a step and of the top. `wall` (0.16): the thickness of the wall each side, which slopes with the steps and ends in a post with a ball on it. `balusters` (0): 1 makes each side a rail on balusters over a low string; `kind` (`turned`) and `spacing` (0.15) as for a balustrade. `color`, `wallColor`, `trimColor`, `balusterColor`, `postColor`, `accentColor` (a panel on each post). |
| `geo:deck` | `width` (4), `out` (2.6): a deck against a wall, that wide and that far out. `height` (2.6): its floor above the ground. `board` (0.14): the width of a floor board. `rail` (1): the height of the railing round its three open sides, 0 for none; `kind` (`square`) and `spacing` (0.12) are its balusters. `posts` (0.14): the size of a post, and `bay` (2.4) the most two posts stand apart; a deck high enough to see under stands on them. `stairs`: `none`, `front`, `left` or `right`, a flight `steps` (1.1) wide with treads `tread` (0.28) deep, down to the ground from that edge, with a gap in the railing for it. `skirt` (0): 1 closes in under the floor with upright boards. `color` (the boards), `frameColor`, `postColor`, `railColor`, `balusterColor`, `skirtColor`. |
| `geo:fence` | `width` (6), `height` (1.1): a fence along its piece, standing on the ground. `kind`: `picket` (pointed pickets on two rails), `board` (boards edge to edge under a cap), `rail` (three rails) or `iron` (bars with spear points). `posts` (0.1): the size of a post, and `bay` (2.4) the most two stand apart. `picket` (0.09): the width of a picket or a board, and `spacing` (0.07) the gap between pickets or bars. `gate` (0): the width of a gate in the middle, between two taller posts, braced and latched. `color`, `postColor`, `gateColor`. |
| `geo:portico` | `width` (1.7), `height` (3), `out` (0.9): a porch over a door: two columns with bases and heads, two flat ones against the wall, a beam, and with `pediment` (1) a small gable. `column` (0.17). `round` (0): 1 makes the two columns round, with `flutes` (0) and a `capital` (`doric`) as for a column. `arch` (0): an arch between the columns under the beam, 1 a half circle. `spindles` (0): the height of a row of spindles there in its place. `balcony` (0): the height of a balustrade round a flat top. `dentils` (0): 1 puts small blocks under the top. `color`, `accentColor`, `capitalColor`, `balusterColor`. |
| `geo:chimney` | `width` (0.7), `depth` (0.7), `height` (2.4): a shaft, a band and two pots, standing up from a rectangle. `color`, `potColor`. |
| `geo:bracket` | `width` (0.12), `height` (0.5), `out` (0.35): one bracket filling its piece: deep at the head, sweeping in, with a curl at the foot. `scroll` (1): with 0, two plain blocks. `color`. |
| `geo:frieze` | `width` (4), `height` (0.45): a band across a wall, with a moulding above and below (`mould` 0.06 high, standing `out` 0.05) and a `motif` repeated every `spacing` (0.5): `dentils` (the default), `panels`, `discs`, `swags` (garlands hanging between knots), `scallops`, `diamonds` or `plain`. `color`, `motifColor`, `mouldColor`. |
| `geo:balustrade` | `width` (2), `height` (0.95): balusters between two rails, with a post each end (`posts` 0.16 their size, 0 for none). `spacing` (0.14), `baluster` (0.08) and `rail` (0.07): the step between balusters and the thickness of each and of the rails. `kind` (`turned`): `turned`, `square` or `spindle`. `out` (0): how far from the wall it stands. `color`, `railColor`, `postColor`, `accentColor`. |
| `geo:column` | `width` (0.4), `height` (3): a round column in the middle of its piece, its base as wide as the piece. `sides` (12). `flutes` (0): 1 stripes the shaft. `taper` (0.86): how much narrower the top is. `capital` (`doric`): `plain`, `doric`, `ionic` or `corinthian`. `out`: how far from the wall its middle stands (just clear of it). `color`, `capitalColor`. |
| `geo:shingles` | `width` (3), `height` (1): a wall of shaped shingles `size` (0.16) wide in rows, each row half a shingle along from the one below. `pattern` (`fishscale`): `fishscale`, `diamond`, `square`, `sawtooth` or `hexagon`. Over about 5,000 shingles they are made bigger. `color`, `altColor` (odd rows), `lineColor` (the shadow between). |
| `geo:pediment` | `width` (7), `pitch` (40): the triangle of wall under a roof's two slopes, as wide as its piece and as high as the pitch makes it. `field` (`shingles`): `shingles` (with `pattern` and `size` as above), `boards` or `plain`. `sunburst` (0.4): the share of the height, from the top, filled by rays in two colours. `window` (0.8), `windowHeight` (1.1): a window in the field, left out where it does not fit. `barge` (0.24): boards along the two slopes, standing `out` (0.3) and reaching `eave` (0.3) past the wall each side, with a disc at each foot (`scrolls` 1). `truss` (0): 1 puts a tie, a post and two struts across the peak. `finial` (0.9): the height of a spike on the peak. `color`, `altColor`, `lineColor`, `trimColor`, `bargeColor`, `sunColor`, `sunAltColor`, `finialColor`, `glassColor`, `sashColor`. Has a `glass` output. |
| `geo:turret` | `width` (2.2), `height` (6): a round turret against a wall, as wide and as high as its piece, with a pointed roof `cone` (2.8) high above that and a spike (`finial` 0.8) on it. `sides` (12). `bands` (2): rings round it. `windows` (3): windows facing out, a row to each `storey` (3.4) of its height. `out`: how far from the wall its middle stands (a quarter of its width). `color`, `bandColor`, `roofColor`, `trimColor`, `glassColor`, `finialColor`. Has a `glass` output. |
| `geo:storefront` | `width` (5), `height` (3.4): a shop front. A pier (`pier` 0.22) each end and a sign band (`fascia` 0.5) across the top; between them show windows over a low solid base (`bulkhead` 0.5) with a row of small lights (`transom` 0.55) above, each show window in up to `bays` (2) panes. A door `door` (1.05) wide is set back `recess` (0.9) into the front, `doorAt` (0.5) of the way along from the left; a `door` of 0 is none. `awning` (0): how far a striped awning reaches out. `color`, `bulkheadColor`, `fasciaColor`, `glassColor`, `wallColor`, `doorColor`, `awningColor`, `awningAltColor`. Has a `glass` output. |

Roof kinds: `flat`; `hip`, four slopes, as high as half the shorter side
times tan(`pitch`); `gable`, two slopes and a triangle of wall at each
end; `shed`, one slope rising along y; `mansard`, steep slopes then a
flat top.

In a grammar's `parts`, an entry is a part's `type` and props. The part
is built at every final piece of that name, to the piece's `x` and `y`
sizes (which replace its `width` and `height`, or a roof's `width` and
`depth`) and in the piece's own frame, so a window faces out of whatever
wall it is in and a roof on a `top` face stands upright. `geo:stamp`
can place any other geometry at the grammar's `points`.

```vim3d
set parts {"Window": {"type": "geo:window", "hood": 0.18}, "Door": {"type": "geo:door", "transom": 0.2}, "Roof": {"type": "geo:roof", "kind": "mansard"}}
```

See [the buildings example](examples/buildings.vim3d).

**`geo:building`** is one building of a kind: a set of rules with the
numbers, parts and colours that finish them, run through `geo:grammar`
on a lot. Its outputs are the grammar's.

| Prop | Meaning |
| --- | --- |
| `kind` | `victorian` (the default), `italianate`, `queenanne`, `edwardian`, `georgian`, `modern`, `contemporary`, `warehouse` or `tower`. |
| `seed` | Picks everything the kind leaves open (1). |
| `width`, `depth` | The lot. The kind's own if not given. |
| `footprint`, `fronts` | A lot that is not a rectangle, as on `geo:grammar`. The width and depth are then the footprint's. |
| `floors` | Whole floors above the ground floor. |
| `params` | Any of the kind's numbers, such as `{"storey": 3.5}`. |
| `paint` | The name of one of the kind's palettes, in place of the seed's choice: `teal`. |
| `colors` | Colours by name, in place of the palette's: `{"Wall": "#ffffff"}`. |
| `parts` | Changes to the kind's parts, a part at a time: `{"Cornice": {"pairs": 1, "frieze": "swags"}}`. The rest of each part stays. |
| `definition` | A kind written in the scene, in place of `kind`. |
| `detail` | `full`, `panels`, `mass`, `auto` or `lod`. See "Detail" below. |
| `instances` | `off` (the default) or `on`: each part made once and placed. See "One part, many places" below. |
| `surfaces` | `mesh` (the default) or `image`: how boarded and brick walls are made. See "Walls as images" below. |
| `distance`, `near`, `far` | For `detail auto`: how far away the building is, and the two limits (80 and 400). |

| Kind | What it is |
| --- | --- |
| `italianate` | San Francisco, the 1870s. A flat false front under a deep cornice on scrolled brackets; a slanted bay the full height, its tall windows arched with slim columns between them; an arched window with a hood and a keystone over the door; a porch on fluted columns; a long flight of steps; boarded walls. |
| `victorian` | San Francisco, the 1880s: the Stick house. A square bay the full height with upright boards at its corners; panels with sunbursts under the windows and a band of discs over them; a porch on square posts with a row of spindles and a balustrade on top; a bracketed cornice that follows the bay. |
| `queenanne` | San Francisco, the 1890s. A gable to the street, its field in fish-scale shingles under a sunburst, with boards along the slopes and a finial; a slanted bay under it; a band of shingles between the floors; an arched porch on round columns with a balustrade on top. |
| `edwardian` | San Francisco after 1906: a flat classical front in two or three colours, of two or three floors. A slanted bay over the garage with two windows on its face and panels under them; the door set back behind two round columns up two steps; a band of small blocks over the ground floor; a deep cornice straight across. |
| `georgian` | A brick house: brick in courses, even bays of twelve-paned windows with shutters, the door in the middle up three steps under a porch with a gable, stone blocks up the corners, a band between the floors, a cornice, a hipped roof with a chimney at each end. |
| `modern` | A rendered box that stands out over the ground floor, glazed from floor to ceiling; beside it a boarded wall set back with a balcony and a glass rail at every floor; a glass room under a flat slab on the roof. |
| `contemporary` | A block of flats built since 2000, not even on purpose: boarded walls; two glazed bays in dark frames, of different heights, with a band at every floor that reaches past the bay; a pale fin taller than the wall; a stair tower between two fins; a few windows unevenly placed; a smaller box on the roof; a concrete ground floor with the garage and a slatted fence. |
| `warehouse` | Brick in courses, piers between the bays, wide arched windows of small panes with stone sills, a loading door under a canopy, corbels under a stone coping, a raised middle to the parapet. |
| `tower` | An office tower of the 1920s: a stone base with tall arched openings, piers running unbroken past dark panels and glass, solid corners, three setbacks, a crown and a mast. |

A kind gives each number as a value or a range, `[low, high]`, and the
seed picks within the range. It gives `palettes`, sets of colours that
go together, and the seed picks one. Where its rules have alternatives
the seed picks among them. So one kind and ten seeds are ten different
buildings of one family. A number given on the node replaces the seed's
choice and leaves every other choice as it was.

A `definition` has `rules`, `width`, `depth`, `floors`, `params`,
`palettes` and `parts`. With a `kind` of its own it is that kind with
changes: its `params` and `parts` are added to the kind's and the rest
replace it. `palettes` is an object of palettes by name, or a list of
them. It can say what it is in `about`, and what each of its `params`
changes in `notes`, by name; the catalogue shows both. A note that
begins "From 0.5" marks a number as an option that is on or off. A colour in a part can name one of the building's colours with
`@`, as in `"wallColor": "@Wall"`, and a number can name one of its
numbers with `$`, as in `"pairs": "$pairs"`. The rules can name
`floors` and every entry of `params`.

```vim3d
node /geo/house geo:building
set kind victorian
set seed 7
```

See [the street example](examples/street.vim3d).

**Paint and ornament.** Every kind's palettes have names. `paint`
names one, and `colors` changes any one colour of it. The four San
Francisco kinds are painted as that city's wooden houses are: a body
colour (`Wall`), a `Trim`, two accents (`Accent`, `Accent2`) that pick
out panels, brackets and small blocks, the sashes (`Sash`), and `Gold`
for capitals, finials and discs.

| Kinds | `paint` |
| --- | --- |
| `italianate`, `victorian`, `queenanne` | `teal`, `sage`, `terracotta`, `cream`, `dove`, `lavender`, `olive`, `butter`, `sky`, `plum`, `midnight`, `rose` |
| `edwardian` | `ivory`, `fog`, `sand`, `slate`, `mint`, `brick`, `white` |
| `georgian` | `bottle`, `navy`, `oxblood`, `buff` |
| `modern` | `white`, `charcoal`, `putty`, `ink` |
| `contemporary` | `graphite`, `sand`, `steel` |
| `warehouse` | `red`, `tan`, `buff`, `dark` |
| `tower` | `limestone`, `sandstone`, `verdigris`, `granite` |

Their ornament is a set of options in `params`. One that is on or off
is a number, on above 0.5; left out, the seed decides.

| Kind | Options |
| --- | --- |
| `italianate` | `quoins`: blocks up the corners in place of a panelled board. `pairs`: the cornice's brackets in pairs. `balusters`: balusters beside the steps in place of plain walls. `garage`: a garage door under the bay, or a small window. `crown`: the cornice's height. `out`, `cant`: how far the bay stands out and how much its sides slant. |
| `victorian` | `gablet`: a small gable with a sunburst standing over the bay. `balusters`, `garage`, `crown`, `out` as above. |
| `queenanne` | `turret`: a round turret at the corner by the door. `truss`: a truss across the gable's peak. `sunburst`: the share of the gable the sunburst fills. `pitch`: the roof's slope. `dormers`: how many dormers on each slope of the roof (0). `balusters`, `garage`, `out`, `cant` as above. |
| `edwardian` | `garlands`: garlands in the cornice's frieze, on scrolled brackets set wide, in place of plain blocks set close. `garage`: a garage door, or a window. `shop`: a shop front under the bay in place of either, with the flats' own door beside it. `awning`: how far the shop's awning reaches out. |
| `georgian` | `dormers`: how many dormers on each long slope of the roof (2). |
| `contemporary` | `rake`: how much lower the top of each fin is at its outer edge than at the wall (0.55); 0 is level. `deck` (0): 1 gives the back a deck at the first floor, with a glazed door onto it and steps down to the yard. |

Everything else is a part, and `parts` changes any of its props:

```vim3d
node /geo/house geo:building
set kind queenanne
set seed 4
set paint "terracotta"
set params {"turret": 1, "truss": 1}
set parts {"Gable": {"pattern": "diamond", "finial": 1.4}, "Portico": {"arch": 0, "spindles": 0.3}}
```

See [the painted houses example](examples/painted-houses.vim3d).

**Detail.** `geo:grammar` and `geo:building` take `detail`, for a
building seen from far away:

| `detail` | What is made |
| --- | --- |
| `full` | Everything (the default). |
| `panels` | No parts. A piece with a part is a flat panel in the part's main colour: a window its glass (still in the `glass` output), a door its leaf, siding its boards' colour, a roof a flat top. Usually a tenth of the triangles. |
| `mass` | One box round the whole building, in the colour that covers most of its walls: 12 triangles. |

The rules run the same at every level, so the building is the same
size and the `points` are the same. Parts that stand in front of a wall
or above it (a porch, a chimney, a column, a balustrade, a bracket, a
pediment, a turret) are left out below `full`, and steps are the wall
behind them.

`detail auto` picks the level from `distance`, how far the building is
from where it is looked at: `full` nearer than `near` (80), `panels` up
to `far` (400), `mass` beyond. Whatever places many buildings (a
script, a city importer) sets each one's distance.

`detail lod` gives every level at once, for the renderer to change
between as the camera moves: `geometry` is a `lod` value with `full`
from 0, `panels` from `near` and `mass` from `far`, and `glass` is one
with nothing beyond `far`. It is three times the work to make and is
only drawn by `@vim3d/threejs`.

**Blocks.** `geo:blocks` stands a building on every outline in `lots`,
a setting or an input: a list of at most 4000, each a footprint as
`geo:building` takes one (corners `[x, z]`, or the outline and then its
courtyards), or an object with a `footprint` and any of `height`,
`floors`, `base`, `kind` and `seed`.

    node /geo/town geo:blocks
    set lots [{"footprint": [[0, 0], [24, 0], [24, 22], [0, 22]], "height": 62}, [[30, 0], [37, 0], [37, 14], [30, 14]]]

A building has the `floors` its outline gives; or, given a `height`,
the floors that bring it nearest that height, found by measuring it,
since each kind has floors of its own height; or `floors` of the node.
It stands on its outline's `base`, the height of its ground, or the
node's `base`: on a hill each outline gives its own, and a `height` is
from there.
Its kind is the outline's `kind`, or one drawn from a list: `towers`
(`modern`, `contemporary`) when it has `tall` floors or more (a `height`
is reckoned at `storey` a floor for this); `houses` (`italianate`,
`victorian`, `queenanne`, `edwardian`) when its outline is no more than
`house` across its shorter way and two and a half times that across its
longer; and otherwise `kinds` (`warehouse`, `contemporary`, `georgian`),
whose walls repeat along any length. Which of a list, and the
building's own seed, are settled by `seed` and by the middle of the
outline, so a building stays the same one when outlines are added or
taken away; an outline's `seed` fixes its building whatever the node's.
`fronts`, `params`, `parts`, `colors` and `paint` are given to every
building as `geo:building` takes them; `fronts` is `all` as it comes,
every wall a front.

`detail` is `panels` as it comes: a town is many buildings, and flat
panels keep each to a few thousand triangles, with its glass. `full` is
every part and `mass` plain boxes. With `auto` each building is made at
the one level its distance from `eye` asks for (a place, a setting or
an input): full nearer than `near`, panels nearer than `far`, a box
beyond. With `lod` each carries all three for a renderer to change
between, which is three times the work. `geometry` and `glass` are each
a merge of one value for each outline, in the order of `lots`. An
outline that is not a footprint, or a setting out of range, is an
`invalid-geometry` error that names the outline, `lots[3]`.

**Lit windows.** `geo:lit` takes glass and gives it back as windows
that are lit and windows that are dark:

    node /geo/houses geo:row
    node /geo/lit geo:lit
    set share 0.45
    connect /geo/houses/glass /geo/lit/glass
    add geo
    name windows-warm
    emission 1.7 0.95 0.35 1
    connect /geo/lit/warm /obj/windows-warm/geometry
    add geo
    name windows-dark
    roughness 0.08
    connect /geo/lit/dark /obj/windows-dark/geometry

Its `glass` input is the `glass` of a building, a row, a window or any
part that gives one: a mesh, or meshes merged and drawn at many places,
each taken where it stands at its nearest level of detail. Triangles
that share corners are a pane; panes whose middles are within `reach`
of each other and that face the same way are one window (0: each pane
by itself). `share` of the windows are lit, `cool` of those with
`coolColor`, the white of a screen, and the rest with `warmColor`, the
light of a lamp; some are dimmer than others, by as much as `dim`.
`lit` is the lit glass in the colours of its light, `warm` and `cool`
the same in two parts, since an object has one `emission`, and `dark`
is the rest, its colours as they were. Every triangle of the glass is
in `lit` or in `dark`. Which windows are lit is settled by `seed` and by
where each window is, so the same windows are lit when more buildings
are added, and at every frame. The objects that draw them take the
position of the object that draws the building. Glass that is not
geometry of meshes, or a number out of range, is an `invalid-geometry`
error.

**Rows.** `geo:row` stands a building on every lot. Its lots are
`points`: each a place, or an object with a `position` (the middle of
the lot), `side` (the way its front looks along the ground; +z, left
out) and `lot` (its width and depth; `lot` wide and as deep as the
building and its setback, left out). Without `points` it is `count` lots
side by side along x about the origin, their fronts on the x axis,
looking toward +z.

It makes `variety` different buildings, the first of the first kind in
`kinds`, the next of the next, each with a seed of its own, and gives
each lot one of them so that no two neighbours are the same. A building
is as wide as its lot less `gap` and `depth` deep, or as deep as its lot
leaves. Its front wall stands `setback` behind the front of the lot;
with −1 that is as far as the longest steps among the row's buildings
reach, so the walls are in one line and no step is on the sidewalk.
`params`, `parts`, `colors`, `paint` and `floors` are given to every
building as `geo:building` takes them: `kinds ["edwardian"]` with
`params {"shop": 1, "awning": 1.1}` is a street of shops, a shop front
and an awning under every bay and the flats over it.

Each different building is one `instances` value in `geometry` and one
in `glass`, drawn at every lot it was given. With `detail lod` each has
its three levels (`full`, `panels` from `near`, `mass` from `far`, and
no glass beyond `far`), grouped by squares of ground `cell` wide; with
another `detail` each is that one level. A row makes no more than 96
different buildings: lots of many sizes each need their own.

**One part, many places.** `instances "on"` (on `geo:grammar` and
`geo:building`) makes each part once and lists where it goes: a part of
one size put in three places or more is an `instances` value inside the
merged `geometry`. What is drawn is the same; what is stored and sent
to the graphics card is less, by a tenth for a house whose parts are
all different sizes and by three quarters for a warehouse of one window
repeated. Each such part is a draw of its own, so it suits a few large
buildings better than a street of small ones.

**Walls as images.** `geo:grammar` and `geo:building` take `surfaces`.
With `mesh` a boarded or brick wall is a strip of mesh for every board
or course. With `image` every `geo:siding` piece is one flat piece
drawn with a small image that repeats, and brick has its upright
joints. `geometry` is then a merge: the building's mesh, and one more
mesh for each image, with `uvs` and an `image`
(`{ width, height, pixels, repeat }`, as the plant nodes make). The
pieces and `points` are the same. A brick house is a third of the
triangles. `@vim3d/threejs` draws the images; a renderer that does not
shows those walls white, which is why `mesh` is the default.

A solid pushed out of a wall by `extrude` leaves out the face against
the wall, and parts leave out the faces nothing can see.

**Lots of any shape.** `footprint` on `geo:grammar` and `geo:building`
is the lot's outline: `[x, z]` corners on the ground, 3 to 200 of them,
in either order round. It must not cross itself. The lot is then where
its corners are (a plain lot is centred on the node), and its front is
its edge at the greatest z.

A lot with courtyards is a list of outlines: the lot first, then up to
16 courtyards, each inside the lot and clear of its edge and of the
others: `[[[0,0],[20,0],[20,20],[0,20]], [[6,6],[14,6],[14,14],[6,14]]]`.
A courtyard's walls face into it. In a rule's `comp` each is a `court`,
or with no entry for that a `side`. The top of the mass and every roof
leave the courtyard open, and `inset` widens it as it narrows the lot.
See [the courtyards example](examples/courtyards.vim3d).

```vim3d
node /geo/lot geo:footprint
set plan L
set width 30
set depth 24
node /geo/b geo:building
set kind warehouse
set fronts all
connect /geo/lot/footprint /geo/b/footprint
```

`extrude` stands the outline up as a solid. `comp` then gives a wall
for each edge, each a flat face as wide as its edge that splits as any
wall does, and a `top` and a `bottom` with the outline's shape. A wall
is `front`, `back`, `left` or `right` by the way it faces, so an L has
two fronts: its front and the wall in its corner. `fronts all` calls
every wall a front, for a building that stands free; `fronts one` only
the wall that faces forward most, for one door. A solid with an outline
is split along `y` only (into floors), `size` stretches the outline
with the box, and `inset` draws it in. `slope` and `bay` need a box.
`detail mass` is the outline standing, not the box round it.

A `geo:roof` on a top with an outline is made to the outline, and the
node takes one itself: `footprint`, a list of `[x, y]` corners, as a
prop or an input.

The roof is the outline's straight skeleton (Aichholzer et al. 1995).
Every edge moves inward at the same speed, staying parallel to itself.
The strip an edge sweeps is one face of the roof, and a point's height
is `distance the edge has moved * tan(pitch)`: with `d` the distance
from a point to the line of the edge that reached it first,
`height = d * tan(pitch)`. Where two strips meet is a hip, a valley
or a ridge. The outline changes at two kinds of moment: an edge
shrinks to nothing, or a corner runs into another edge and cuts the
outline in two, each half then shrinking by itself.

| Roof | How it is made |
| --- | --- |
| `hip` | The skeleton as it is. `overhang` starts the edges that far outside the walls, and so below their tops. |
| `gable` | The same with some edges standing still: such an edge's face is an upright wall (Held and Palfrader 2016). They are the short ends of the outline's wings: an edge shorter than both its neighbours with a square corner or sharper at each end. With none (a square), or with `ridge` given, the edges that run across the ridge. |
| `mansard` | The skeleton at 70 degrees, stopped at `rise`, with what is left of the outline as a flat top. |
| `flat` | The outline, with the `parapet` round its edge: a wall 0.22 thick whose top is the strip the outline sweeps in moving in that far. |
| `shed` | One plane over the whole outline, climbing from its furthest point forward, with each wall carried up to meet it. `overhang` carries the plane on that far past every wall, and into a courtyard; its low edge is level with the wall top. |

Round a courtyard every roof does the same from both sides: a hip or a
gable slopes down to eaves round the court as well, a mansard is steep
to both, a flat roof has its low wall round the court, and a shed's one
plane is cut through.

Over an outline, `dormers` is how many stand on each slope that looks
out of the building, where the slope has the room for them at the depth
they reach: a short slope gets fewer or none, a hip's ends get them when
they are wide enough, a gable end that stands gets none, and no dormer
looks into a courtyard.

The package exports the skeleton
as `skeleton(loops, { weights, from, until })`, with `tidy` and
`triangulate(outline, holes)`. A hole is a loop that runs clockwise.
Two courtyards whose roofs meet each other and the outer roof at the
very same moment are not dependable: give one a slightly different
size.

See [the lots example](examples/lots.vim3d).

**A kind on a lot it was not written for** still builds. A shape
squeezed to nothing, or given a size below zero by a rule's arithmetic,
is dropped with everything it would have made. A piece too small for
its part (under 0.3 either way) is a plain panel. Fixed parts of a
split that do not fit shrink alike. So a tower on a 4 m lot loses its
setbacks, and a row house too narrow for its steps has a blank wall
there, and neither fails. What a kind stands on its roof (a chimney, a
glass room, a smaller box, a tower's crown and mast) is put there with
`place`, so on a lot with a notch or a courtyard it is still on the
roof. A tower's setbacks are the lot drawn in with `inset`, so they
follow its shape, and stop where the lot is too narrow to draw in.

#### Heightfields and draping

`geo:heightfield` takes a grid as JSON (by prop or input) and emits that
same serializable grid as `heightfield` plus an indexed `geo:mesh` descriptor
as `geometry`. The grid contains:

- `columns` and `rows` (integers ≥ 2), and `heights` (one finite scene Y per
  sample, row-major, with X changing fastest).
- Either `origin: [x, z]` and `spacing: [dx, dz]` (positive), or
  `extent: [minX, minZ, maxX, maxZ]` at the first and last sample centres.
  Columns advance toward +X and rows toward +Z. All coordinates are in
  the same projected scene frame, in metres. The host fetches, decodes,
  reprojects, and converts heights to the scene's vertical datum as needed;
  the node never fetches data or interprets geographic degrees.
- Optional `noData` (one boolean per sample; `true` marks a missing sample
  even though its stored height is finite). Any triangle touching a masked
  sample is omitted, as are samples not used by any rendered triangle.
  `nodata` is also accepted; if both masks are present, either can mark a sample missing.
- Optional `window: [firstColumn, firstRow, lastColumn, lastRow]` (inclusive
  zero-based indices). Only cells between these samples are rendered and
  queryable. Any samples outside the window are available as a normal halo.

Use local scene coordinates for projected grids. Three.js stores mesh
positions as 32-bit floats, so nearby samples can collapse if you pass
large absolute eastings or northings directly. Before building the graph,
choose one nearby projected origin `[easting0, northing0]` and use
`x = easting − easting0`, `z = northing0 − northing`. For example, with
origin `[500000, 5000000]`, the projected point `[500000.25, 4999999.75]`
becomes scene XZ `[0.25, 0.25]`. Use this same frame for every tile
origin or extent, draped feature, height query, and camera.

Each cell's diagonal runs from its low-X, low-Z corner to its high-X,
high-Z corner. Triangles face +Y, normals are normalized area-weighted
sums of incident valid faces, and UVs use `u = x / 4`, `v = −z / 4`.
Adjacent tiles must have matching samples (positions, heights and masks)
along the shared edge. Give both tiles a one-sample halo across that edge
to make their normals match as well; tiles at different resolutions are
not stitched. A tiled renderer can drape a feature spanning tiles against
the corresponding unwindowed grid.

`geo:height-sample` takes scene-space XZ and returns a scalar Y on the
rendered triangle, not a bilinear grid sample. On an edge shared with a
hole, any incident rendered triangle supplies the height. A query outside
the window or without an incident triangle fails with `missing-height`.
Connect its `height` to `geo:extrude.base` for a building at a sampled scalar
base, still with vertical walls and a flat roof.

`geo:drape` takes either a single `feature` or a list of `points`, by
prop or input. A single feature has one of these forms:

| `kind` | Required field |
| --- | --- |
| `point` | `position`: one XYZ vertex |
| `curve` | `vertices`: two or more ordered XYZ vertices (repeat the first to close) |
| `ribbon` | `sections`: two or more ordered pairs of XYZ vertices, one pair of corresponding edge points per section |

The output `feature` preserves IDs, other metadata and ordering, with
each Y replaced by the terrain height plus `offset`. Curves and ribbon
edges insert samples at grid edges and triangle diagonals as well as
subdividing to the maximum horizontal `spacing` (positive metres).
Ribbons share corresponding sample parameters on both edges; their mesh
interior spans between those edges and does not conform to the terrain.
Polygon interior draping is not supported. `geometry` can drive an
`add geo` object as a point marker (`points` descriptor), line (`curve`),
or strip (`mesh`). A missing sample along a point, curve or ribbon edge
fails with `missing-height`; paths are never bridged over holes.

For `points`, supply an array of XYZ tuples or point objects with a
`position` XYZ tuple. A wrapper with a `points` or `samples` array is
also accepted. The `points` output is an array in input order; each
element keeps its shape and metadata (such as frame axes, scale and
attributes), with only its Y coordinate replaced. `geometry` contains
the projected positions as a `points` descriptor, and `feature` is
`{ kind: 'points', points }`. An empty list is valid; in single-feature
mode the `points` output is empty.

By default each point uses the rendered terrain height at its XZ
position. A positive `footprintRadius` (metres) instead uses the lowest
rendered height within the horizontal disk of that radius, including
interpolated positions on triangles. The center must still lie on a
rendered triangle; otherwise the node reports `missing-height` with the
point's index. Terrain outside the grid window or inside NoData holes
does not contribute to the minimum. `offset` is added after sampling.
`spacing` is only used for curves and ribbons.

In `@vim3d/core`, `new Heightfield(grid)` exposes `mesh()` and
`sampleHeight(x, z)` (returns `null` on a miss). The host helper
`drapeFeature(field, feature, { spacing, offset, onMissing })` shares the
same sampling; `onMissing: 'omit'` returns `null` for the affected feature
instead of throwing. See [terrain.vim3d](examples/terrain.vim3d) for the
scene wiring.

#### Projection maps

Use `geo:projection-map` when drawing in two dimensions rather than
specifying scene XYZ vertices. Set `drawing` to a `point`, `curve` or
`ribbon` in the same format as `geo:drape`, but write each vertex as a
finite pair `[a, b]` instead of a triple. Repeat the first vertex to close
a curve. The drawing can also come from the `drawing` input.

A drawing vertex is placed at `origin + a * u + b * v`, where the plane's
axes `u` and `v` must be independent. With no plane, pairs are scene
`[x, z]) and the direction is −Y. A plane with three XZ pairs can shift,
rotate, or scale the drawing in XZ. Connect one surface:

- **`heightfield`** — wire the numeric grid from `geo:heightfield.heightfield`.
  It uses the default or XZ-pair plane and queries Y on the rendered
  triangle, as in `geo:drape`. Default `spacing` is the smaller grid step.
- **`target`** — wire a procedural `geometry` output. Indexed and
  non-indexed meshes, solid geometry primitives, transforms and merges
  are supported. Lines and points do not contribute triangles. With
  no plane or an XZ-pair plane, rays start on the near side of the entire
  target, in the direction of `u × v`. For a plane placed in 3D use XYZ
  triples for `origin`, `u` and `v`, e.g.
  `set plane {"origin":[0,10,0],"u":[1,0,0],"v":[0,0,1]}`.
  Rays start at the placed vertices and travel along the normalized
  `u × v`. The nearest forward triangle wins, regardless of winding;
  surfaces parallel to the ray and hits behind the plane are ignored.
  A planar triangle index is reused for an unchanged target and plane.
  Paths split at projected triangle boundaries and nearest-surface
  switches. A jump in depth inserts coincident planar vertices at the two
  depths instead of a ramp. A nearer hit at an isolated contact, such as
  a triangle tip, is kept whether or not the contact is a drawing vertex.
  When both edges of a ribbon jump at the same section, the projected
  feature keeps the nearest hit on each edge as a pair. For opposing
  jumps, the step faces and adjoining strip faces share a vertex at the
  crossing, so the step does not overlap or open a seam when deformed.
  Set `spacing` to also subdivide paths by a maximum distance on the
  drawing plane.

Any missed point or uncovered part of a curve or ribbon edge fails
with `missing-height`; paths do not bridge holes. `offset` is measured
toward the ray origin (+Y for heightfields). Both `offset` and `spacing`
are in scene units. The XYZ `feature` preserves metadata and `geometry`
can drive an `add geo` object. The node projects line and ribbon edges,
not filled polygon interiors. See
[projection-map.vim3d](examples/projection-map.vim3d) for shared terrain
and mesh target wiring.

#### Facade projection

`geo:project` uses the same mesh projection as `geo:projection-map`
with an explicit 3D plane and a curve drawing. Connect the massing's
`geometry` to `target`. Set `plane` to finite XYZ triples `origin`, `u`
and `v`; the axes must be independent. Place the origin in front of
the facade and orient `u × v` toward it. The drawing is a
`{"kind":"curve","vertices":[[a,b],…]}` object with at least two finite
pairs, supplied via `drawing` or its input. Repeat the first vertex to
close a polyline; use one node per separate polyline.

The nearest forward surface wins. The output follows facade facets,
including changes in depth, and reports `missing-height` instead of
bridging a hole. Optional `spacing` subdivides the line in the drawing
plane; a positive `offset` displaces it toward the ray origin so it can
be drawn over the surface. Both are in scene units. The resulting XYZ
`feature` preserves drawing metadata and `geometry` is a `curve`
descriptor. See [facade-projection.vim3d](examples/facade-projection.vim3d)
for a line wrapping a bay.

#### Profile sweep

`geo:sweep` places the same 2D profile at each sample of a 3D polyline,
then joins corresponding edges into triangles. Supply `path` and `profile`
as JSON props or connect them as inputs. The path may be an array of
`[x, y, z]` points, a `{kind: "curve", vertices: [...]}` feature, or a
`{primitive: "curve", vertices: [...]}` geometry descriptor (both curve
forms are available from `geo:drape`). The profile is an array of `[u, v]`
points. Both use scene metres. For example:

```vim3d
add geo
name rail
node /geo/rail geo:sweep
set path [[0,1,0],[0,1,4],[2,2,7]]
set profile [[-0.15,-0.1],[0.15,-0.1],[0.15,0.1],[-0.15,0.1]]
connect /geo/rail/geometry /obj/rail/geometry
```

Consecutive duplicates are ignored. A path sample is also treated as a
duplicate if its distance to the preceding retained sample is at most
10⁻¹² times the longest input segment. An open path needs at least two
points; a closed one needs at least three. By default, repeating the first
point at the end closes the path; `set closed true` joins the last point to
the first without requiring a repeat. A closed profile (the default) needs
at least three points and must enclose an area. Either winding works; a
repeated first point at the end is optional and does not add an edge.
Use `set profileClosed false` for an open strip with at least two points.
Angles that reverse the path direction at a vertex are rejected with
`invalid-geometry`, as are malformed points and insufficient point counts.

The endpoint frames follow the first and last segments; interior frames
follow the angle bisectors. At the first point, the profile's v-axis is
scene +Y projected onto the section plane (or +Z for nearly vertical
paths), and u × v points along the path. Rotation-minimizing frames
transport the section with double reflection; on a closed path the
remaining twist is distributed by distance along the loop. The mesh is
uncapped and does not resolve intersections at tight corners.

The output is an indexed `mesh` descriptor with shared smooth normals.
UVs follow distance along the profile and the path respectively, at one
tile per 4 metres, with matching normals on both sides of each UV seam.
See [sweep.vim3d](examples/sweep.vim3d).

#### Terraforming

`geo:terraform` applies an ordered array of edits to a height grid and
outputs a new `grid` without changing the source. Wire that output to
`geo:heightfield.grid` for rendering and wire the resulting `heightfield`
output to `geo:height-sample` or `geo:drape`. The same grid can also feed
another `geo:terraform` node. See [terraform.vim3d](examples/terraform.vim3d)
for a terrain with a draped trail.

Each edit has `op`, `x`, `z`, and `radius` (the brush center and radius
in scene metres), plus optional `strength`, `targetHeight` (scene Y in metres),
`shape`, and `falloff`. For example:

```text
node /geo/sculpt geo:terraform
set edits [{"op":"raise","x":10,"z":20,"radius":8,"strength":2},{"op":"level","x":12,"z":20,"radius":3,"targetHeight":5,"falloff":"flat"}]
```

| Operation | Effect at a valid sample |
| --- | --- |
| `raise`, `lower` | Add or subtract `strength × weight`; the default strength is 1 metre. |
| `level` | Blend toward `targetHeight`, or the nearest valid sample in the footprint (ties go to the first sample in row-major order). Default strength is 1. |
| `flatten` | Blend toward `targetHeight`, or the unweighted mean of valid samples in the footprint. Default strength is 0.5. |
| `smooth` | Blend toward the mean of each sample's valid 3×3 neighborhood, including itself, using heights from before the edit. Default strength is 0.5. |

Blend operations clamp strength to [0, 1] before multiplying by the weight.
The default `circle` shape uses Euclidean distance; `square` uses the larger
of the absolute X and Z offsets. For normalized distance `t = distance / radius`
within the brush, falloff is `smooth` (default, `(1 − t)²(1 + 2t)`), `linear`
(`1 − t`), `flat` (1), or `gaussian` (`exp(−4.5t²)`). Samples outside the
brush or marked NoData never change. Nonpositive radii and footprints with
no valid samples are no-ops. Edits can affect halo samples; the window,
placement, and masks are preserved.

In `@vim3d/core`, `applyTerrainEdit` and `applyTerrainEdits` return the
transformed grid. Their `WithBounds` variants also return the inclusive grid
indices changed by any edit, or `null` if none changed. The host helpers
leave non-finite source elevations untouched; use finite masked samples in
scene JSON. `applyTerrainEditInPlace` updates a host-owned elevation buffer
for interactive previews and returns just the changed bounds.

#### Curve offset

`geo:offset` takes a curve feature, `{"kind":"curve","vertices":[[x,y,z],…]}`,
as a prop or input. `distance` is signed scene metres in the XZ plane:
positive goes to the left looking along the path with +Y up (travel along
+X offsets toward −Z); negative goes to the right. Each vertex keeps its Y.
Use two nodes with opposite distances for both sides.

Consecutive vertices with equal XZ are collapsed, keeping the first Y.
To close a curve, repeat the first vertex at the end; closure is detected
in XZ and the output repeats its first XYZ vertex. Open curves need at
least two vertices after collapsing duplicates, and closed curves need
at least three before the closing repeat. Invalid curves report
`invalid-geometry`.

Open endpoints move by the normal of their adjacent segment. Corners
are mitered unless the miter length divided by the absolute distance
exceeds `miterLimit` (finite and at least 1); those corners and exact
reversals bevel by emitting the two adjacent segment offsets in order.
Zero distance only normalizes duplicates and closure. This is a local,
linear-time polyline offset; it does not trim self-intersections or
remove loops in a large inset.

The immutable `curve` output retains feature metadata and can drive
`geo:drape.feature` or another `geo:offset.curve`. The `geometry` output
is a renderable curve descriptor. See [curve-offset.vim3d](examples/curve-offset.vim3d).

#### Curve resampling

`geo:resample` samples a polyline at equal intervals of 3D arc length.
Supply the curve by prop or input as `{ kind: 'curve', vertices }` or
`{ primitive: 'curve', vertices }`, so either `geo:drape` curve output
can drive it. The curve needs at least two finite XYZ vertices and
nonzero total length. Consecutive duplicate vertices are skipped.

Set exactly one of `count` (a positive integer number of intervals) or
`length` (a positive maximum interval length in metres). The length mode
uses at least one interval, rounding the total length divided by `length`
up (within floating-point precision), then spaces the samples evenly
rather than leaving a short last interval. Both endpoints are included,
so `count` intervals yield `count + 1` samples. Requests for more than
100,000 samples fail with `invalid-geometry`. A curve closed by repeating
its first vertex therefore includes that position twice.

With `loop true`, the sampler closes the polyline back to its first
vertex and emits one sample per interval without duplicating the seam.
`phase` offsets the samples by a fraction of the total length before
wrapping (default 0, one complete revolution per unit). Drive it as a
numeric input to move the samples along the curve. In loop mode samples
remain in index order across the seam; their distances wrap and all
segment junctions use the outgoing tangent. A nonzero phase requires
loop mode.

The immutable `geometry` output is `{ primitive: 'points', vertices, tangents, sides }`.
The two vector arrays align with the vertices. The unit tangent follows
the sampled segment in the direction of the curve; at a bend it uses the
outgoing segment, except at the last point, which uses the incoming one.
The unit side is horizontal and points to the right (tangent × scene +Y,
normalized); a vertical segment uses +X.

The immutable `points` output is an array of
`{ position, tangent, side, up, distance, index }` samples in curve order.
`position`, `tangent`, and `side` match the geometry arrays. The unit
`up` is the normalized cross product of side × tangent, so tangent,
up, and side form a right-handed frame for local +X, +Y, and +Z.
`distance` is the 3D arc length in metres from the first vertex;
`index` is the zero-based sample index. This array can be wired directly
to `geo:copy.points`. Use `geometry` to render the sampled points:

```vim3d
node /geo/sample geo:resample
set curve {"kind":"curve","vertices":[[0,0,0],[2,0,0],[2,0,6]]}
set count 4
add geo
name markers
connect /geo/sample/geometry /obj/markers/geometry
```

#### Point jitter

`geo:jitter` moves and rescales points by seeded random amounts, for
example to vary spacing and size along a street before `geo:copy`. It
accepts `points` in three shapes and returns the same shape on its
`points` output:

- a JSON array of `[x, y, z]` tuples or samples with `position`, the
  same items `geo:copy` reads;
- an object with a `points` or `samples` array of those items, whose
  other fields are kept;
- points geometry `{ primitive: 'points', vertices }` with optional
  `tangents`, `sides` and `scales` arrays aligned with the vertices,
  such as the `geo:resample` output.

All amounts are finite and non-negative. `x`, `y` and `z` bound the
world-axis offset; `along` and `side` bound the offset along the
point's normalized `tangent` and `side` vectors, which must be present
and nonzero on every point when that amount is nonzero. `scale` (less
than 1) bounds the relative scale change: each point's scale is
multiplied by a factor in `[1 - scale, 1 + scale)`. A sample's numeric
or XYZ `scale` keeps its type, and a sample without one gets the factor
as a number. A tuple stays a tuple unless `scale` is nonzero, when it
becomes `{ position, scale }`. Points geometry gets a `scales` array
when `scale` is nonzero. Other sample fields, such as `attributes` or
frames, are kept unchanged.

Each point's jitter depends only on `seed` and its zero-based index.
Let `h` be the `core:forEach` item seed for `seed` and that index:
with `low = seed >>> 0` and `high = floor(seed / 2³²) >>> 0`,
`h = mix32((low ^ imul(high, 0x9e3779b1)) + imul(index, 0x9e3779b1))`,
where `imul` is 32-bit integer multiplication and `mix32` is the integer
mix used by `rand` before normalization. For
channel `c` (`x` = 1, `y` = 2, `z` = 3, `along` = 4, `side` = 5,
`scale` = 6) let `r(c) = 2 * mix32(h + imul(c, 0x85ebca6b)) / 2³² - 1`,
a value in `[-1, 1)`. The new position is
`position + (r(1)·x, r(2)·y, r(3)·z) + r(4)·along·tangent + r(5)·side·side`
and the scale factor is `1 + r(6)·scale`. The `geometry` output is
`{ primitive: 'points', vertices }` of the jittered positions, so the
result can be rendered directly. Invalid points or amounts fail with
`invalid-jitter`, naming the point index where one applies. See
[jitter.vim3d](examples/jitter.vim3d).

#### Point attributes

`geo:attribute-random` and `geo:attribute-set` write named attributes on
each point of a point set, so later nodes such as `geo:copy` can read
them. Supply the points by prop or input as an array of XYZ positions
or `{ position, ... }` samples (such as the `geo:resample` or
`geo:jitter` `points` output), as `{ points }` or `{ samples }` wrapping
that array, or as points geometry
`{ primitive: 'points', vertices, tangents?, sides?, normals?, scales? }`,
whose aligned arrays become the `tangent`, `side`, `normal` and `scale`
fields of the samples.

Both nodes return `points`, an immutable array of samples in input order
that keeps every input field and writes into each sample's `attributes`
object, and `geometry`, `{ primitive: 'points', vertices }` for display.
Each entry of `attributes` names an attribute matching
`[A-Za-z_][A-Za-z0-9_]*`. The names `position`, `attributes`, `index`
and `total` are reserved, and a name that is also a top-level sample
field (for example `tangent`) fails, because readers check top-level
fields first. Entries run in order; a later entry overwrites an existing
attribute of the same name. Invalid props or points fail with
`invalid-attribute`. An empty point set returns empty outputs.

`geo:attribute-random` entries are one of:

| Entry | Value |
| ----- | ----- |
| `{"name","type":"number","min","max"}` | `min + u × (max - min)`, with finite `min <= max` |
| `{"name","type":"integer","min","max"}` | `min + floor(u × (max - min + 1))`, with safe integers `min <= max` |
| `{"name","type":"choice","choices","weights"?}` | The first choice whose cumulative weight exceeds `u × sum`; any finite JSON values |

`weights` defaults to 1 per choice; weights are finite and nonnegative
with a positive sum, and a zero-weight choice is never picked. The draw
`u` in [0, 1) depends only on `seed`, the point index and the attribute
name, so reordering entries or adding another attribute leaves existing
draws unchanged. The point key `p` is the `core:forEach` item seed for
`seed` and the point index, the name hash `h` is 32-bit FNV-1a over the name's
UTF-16 code units, and `u = mix32(p ^ h) / 2³²`.

`geo:attribute-set` entries are `{"name","value"}`, which writes the same
JSON value on every point, or `{"name","expression"}`, which evaluates a
point expression for each point. Point expressions use the expression
language with `@name` reading a number attribute (top-level field first,
then `attributes`) and `@name.x`, `.y` or `.z` reading a component of an
XYZ vector such as `@position.x` or `@tangent.z`. `@index` is the
zero-based point index and `@total` the number of points. Attributes
written by earlier entries are visible to later ones. The constants
`$PI`, `$TAU` and `$E` are available; time variables (`$F`, `$T`, `$FPS`,
`$NFRAMES`) and channel references are not, because geometry nodes are
evaluated from their props and inputs alone. Reading a missing or
non-numeric attribute fails. `@` references are a syntax
error in other expressions.

```vim3d
node /geo/sample geo:resample
set curve {"kind":"curve","vertices":[[0,0,0],[40,0,0]]}
set count 8
node /geo/lots geo:attribute-random
set seed 7
set attributes [{"name":"floors","type":"integer","min":2,"max":6},{"name":"roof","type":"choice","choices":["flat","gable"],"weights":[3,1]}]
connect /geo/sample/points /geo/lots/points
node /geo/heights geo:attribute-set
set attributes [{"name":"height","expression":"@floors * 3 + @distance / 10"}]
connect /geo/lots/points /geo/heights/points
```

#### Point filtering

`geo:point-filter` accepts a point array (or an object with a `points` or
`samples` array), with each point either an XYZ triple or a sample with an
XYZ `position`. It returns an array of surviving points without changing
their order or sample fields.

The optional `obstacle` is a curve (either `kind: 'curve'` or
`primitive: 'curve'` with `vertices`) or a ribbon (`kind: 'ribbon'` with
paired `sections`, as in `geo:drape`). All tests use XZ distance, ignoring
height. Points on or inside the ribbon's projected strip are dropped even
at zero clearance. Otherwise a point is dropped if its distance from the
obstacle is less than `clearance`. Without an obstacle no clearance test runs.

After clearance, points are considered in input order. With positive
`overlapRadius`, each point is treated as a disk of that radius and dropped
if it overlaps a disk already kept. Rejected points do not block later
points, and disks that just touch are kept. Zero radius disables overlap
filtering. Both distances must be finite and nonnegative.

#### Procedural noise

`geo:noise` samples a deterministic, continuous two-dimensional gradient
field at `x`, `z` in scene metres. `algorithm` chooses `perlin` (square
lattice) or `simplex` (triangular lattice). The safe integer `seed` is
reduced modulo 2³². `frequency` is the base lattice frequency in cycles
per metre; `amplitude` is a nonnegative bound in metres. There are 1–32
`octaves`: each successive octave multiplies the frequency by
`lacunarity` and the weight by `persistence`. Frequency and lacunarity
must be positive, and persistence must be in [0, 1]. The weighted sum
is divided by the sum of weights, then scaled by amplitude, so `value`
lies in [−amplitude, +amplitude]. Zero amplitude gives zero everywhere.
Driven inputs override the corresponding props.

With a `geo:mesh` descriptor connected to `geometry`, the node also
returns a new mesh with the field value at each original vertex's XZ
coordinates added to its `axis` (`x`, `y`, or `z`; default `y`).
Coordinates are sampled before any receiving object transforms.
Indices, UVs, and smoothing are preserved; any supplied normals are
discarded so the renderer computes them from the displaced mesh.
The scalar `value` is independent of the mesh. With no connected mesh,
the `geometry` output is an empty merge.
