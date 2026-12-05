# Vim3D 2.0 Frame Evaluation, Channels, and Node Graph Specification

This page defines the scene state that a Vim3D 2.0 evaluator produces at each
frame. [The scene grammar](grammar.md) defines how to read a file. The renderer
uses the evaluated state; it does not decide how the scene moves.

## 1. Versions and authority

**Vim3D 1.0** is the legacy C++ compatibility language. A root file with no
header, or with `vim3d 1`, selects legacy evaluation. **Vim3D 2.0** selects
the rules on this page with `vim3d 2` at the root. These rules take precedence
over native exports and over conflicting behavior in [SPEC.md](SPEC.md).
`@vim3d/core` is the intended evaluator; `@vim3d/threejs` will consume its results.
Neither package is required to implement the legacy evaluator.

The same header also selects the **expansion** rules of its own file. A v1
file included by a v2 root still expands as v1, but its emitted commands run
under v2 semantics. It does not start a second evaluation or create a scope.
The native engine already accepts `vim3d 2` for expansion; that does not
make it a v2 evaluator. Existing native scenes and exports remain compatibility
evidence, not expected outputs for this specification.

| Legacy implementation behavior | Vim3D 2.0 |
| --- | --- |
| Interactive playback can advance past `at 0` before applying it. | The first snapshot includes the frame-zero events. |
| A light's registered `specb` can write red. | It writes blue. |
| Signed samples can pass through unsigned modulo; previous-frame sampling can underflow at zero. | Sampling uses signed arithmetic; the first active rotation frame has zero delta. |
| A `ref` chain only propagates in one frame if registered in the right order; scalar source reads effectively support only `tx`, `ty`, `tz`. | Named scalar parameter reads are typed dependencies, regardless of declaration order. |
| `path` reads raw curve points; `lookat` ignores parent transforms and can discard scale. | Constraints use world positions and preserve authored local scale. |
| `at` joins words into text and tokenizes them again. | The scheduled command retains its parsed tokens and source location. |

## 2. Contexts and names

**`/obj`** is a single-level network of scene objects: geometry, cameras,
lights, nulls (empty transforms), and curves. Adding a camera after a sphere
does not attach it to the sphere. Selection and source order are conveniences
for authoring, not graph edges. Parenting, constraints, and parameter reads
are explicit relationships. In text, `parent CHILD PARENT` sets a transform
parent; `parent CHILD /obj` removes it. An empty `add geo` may be used as a
null; `add null` creates one explicitly.

**`/ch`** is the network of time-varying numeric channels. A channel node may
provide one or more named scalar output ports: file samples, procedural
signals, math or filter results, or audio features. Loading a legacy
`load channel FILE` reads a `.chan` file with one port, `value`, or a
`.json` file with the named ports defined in §6. It makes the channel
node current for `name`; its values are not object parameters. **`/sim`**
is reserved for future dynamic, potentially stateful systems; it does not
define a simulator or an implicit feedback mechanism.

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
occupied names: `geo1`, `cam1`, `light1`, `null1`, `curve1`, `ch1`.
Setup starts with the default camera `Cam0` current. It does not consume a
counter. Setup selection and renaming work as in
[SPEC.md](SPEC.md#3-the-current-object); dependency references bind to the
final names at compilation.

## 3. Storing the graph

The portable graph follows the JSON concepts in
[`@fbp/types` and `@fbp/spec`](https://github.com/constructive-io/fbp).
A node instance has a name and a task type, such as `parameter:scalar`.
Its definition has `{context, category, name}`; a node type resolves to
`category:name` in its context (`obj` or `ch`). Definitions declare named,
typed ports and props. Props hold configuration; edges carry computed data.
An edge is `{src: {node, port}, dst: {node, port}}`; endpoints must belong
to the same graph scope. The FBP edge field `channel`, if present, is a
routing namespace and does not store samples.

The example below shows a scalar expression lowered to an explicit edge,
in the typed execution graph form. The minimal `@fbp/spec` storage form
derives port declarations from definitions and omits types on instance props.
The two nodes are in one evaluation scope even though their contexts differ.
The AST prop is data; it does not contain executable host code.

```json
{
  "name": "scene",
  "nodes": [
    {"name": "music", "context": "ch", "type": "source:table", "props": [
      {"name": "asset", "type": "string", "value": "music.json"}
    ]},
    {"name": "hero_ty", "context": "obj", "type": "parameter:scalar", "props": [
      {"name": "target", "type": "string", "value": "/obj/hero/ty"},
      {"name": "ast", "type": "object", "value": {
        "op": "*", "left": {"number": 8}, "right": {"input": "bass"}
      }}
    ]}
  ],
  "edges": [
    {"src": {"node": "music", "port": "bass"}, "dst": {"node": "hero_ty", "port": "bass"}}
  ]
}
```

Reusable rigs and channel networks may be stored as FBP subnets with
`graphInput`, `graphOutput`, and `graphProp` boundary nodes. Derive runtime
ports from those boundaries when adapting to `@fbp/types` or presenting
the graph in `@fbp/graph-editor`. This is an interchange and editor model,
not additional scene text syntax. Transform parenting is a separate
`parent` reference on a scene object, **not** subnet containment. Constraints
and expressions can read across transform parents without crossing an FBP
scope. Connections across actual subnet boundaries must use its ports.

`@fbp/evaluator` may execute a prevalidated, pure per-frame subgraph with
explicit `frame`, `time`, and `fps` inputs. Its pull evaluation is not
the frame contract. `@vim3d/core` owns timeline state and replay, type and
cycle validation, cache lifetime across frames, transform and constraint
math, and snapshot emission. A conforming implementation need not depend
on any FBP runtime package.

## 4. Expressions

`expr TARGET "EXPRESSION"` drives a writable scalar port or object
parameter. The second argument is **one scene word**; the grammar below
consumes its contents. To put a path literal inside that word, use single
quotes in scene text, e.g.:

```text
vim3d 2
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
| `smoothstep(a,b,x)` | `u² × (3-2u)`, where `u = clamp((x-a)/(b-a),0,1)` and `a < b`. |
| `pow(x,y)`, `sqrt(x)`, `exp(x)`, `log(x)` | Real power, nonnegative square root, base-e exponent and natural log (positive argument). |
| `noise(x[,seed])` | Deterministic one-dimensional value noise, defined below. |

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
the queried time. A channel may depend on other channels, never on objects;
live sources have no off-time reads. Within a sampled channel expression,
`$F`, `$T`, and implicit `ch()` use the queried sample time. In object
expressions they use the current scene time.

An implementation must parse to an AST, check operator/function arities and
literal reference paths, and extract a dependency edge for every reference,
including those in the time arguments. Edges used by range-limited bindings also
count when checking cycles. A change of sample time does not remove a
dependency or permit self-reference. No dynamic paths, mutable variables,
assignment, host JavaScript evaluation, or other side effects are allowed.

## 5. Evaluating a frame

A scene has integer frames `f = 0,1,2,…` at `t = f / fps`. The configured
finite positive FPS defaults to 30; display refresh, wall-clock time, and
audio buffer callbacks do not advance the evaluator. Compile once, then
run **six phases** for each frame. Replay from setup or from a matching
checkpoint must produce the same result as sequential evaluation for
deterministic sources. A failed frame emits a diagnostic, not a partial
snapshot or a committed checkpoint.

### Compilation

Expand and parse setup and timed commands, preserving source locations and
token boundaries. Build object/channel tables and lower `register`, `ref`,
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
scalar parameter. On object reads legacy `FREQ` and `SHIFT` positions are
accepted but do not retime the source. For `register`, omitted frequency,
scale, offset, and shift are 1, 1, 0, 0. Constraint and driver ranges are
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

### Phase 2: Channel context

Resolve demanded channel samples in dependency order. A legacy `.chan`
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

This phase establishes channel outputs as functions of sample time. If an
object's `chf` or `cht` time argument depends on another object parameter,
the sampler is called on demand once that argument is known in phase 3.
The channel subgraph still has no object inputs.

### Phase 3: Object parameters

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
`fovy`, `znear`, and `zfar`. Reading or writing an unsupported parameter
is an error. A stored node definition may expose more scalar ports with
explicit types; names are not inferred from an expression.

A rotation driven by `register` instead writes the authored axis angle
plus an accumulated delta. The delta is zero at its first active frame
and then adds `scale × (sample(f-1) - sample(f))` at each active frame,
using the same frequency and shift for both samples. Offset cancels.
This is equivalent to `scale × (sample(START) - sample(f))` for
deterministic inputs. It gives no unsigned wrap or hidden mutable Euler
state, and a timed edit to the authored rotation still takes effect.

### Phase 4: Unconstrained transforms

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

- **Path.** For curve vertices `P`, select
  `i = wrap(floor(freq × f + shift), P.length)`, with the phase-2
  integer wrapping rule (defaults: frequency 1 and shift 0). Take
  `goalWorld = M_curveWorld × [P[i],1] + [DX,DY,DZ,0]`; the optional
  offsets default to zero and are world-space. The follower local
  translation is the XYZ of `inverse(M_parentWorld) × goalWorld`.
  Use authored vertex order, not arc length. Empty paths or a singular
  parent inverse are errors.
- **Look-at.** Let `d = normalize(targetWorld - subjectWorld)` where
  the two positions are the corresponding origins. Coincident origins
  leave the subject's unconstrained orientation unchanged. The up hint
  is world +Y unless supplied by the camera's authored `up` or by a
  stored constraint's world-space up prop. A zero hint, or a normalized
  hint with `abs(dot(hint,d)) >= 1 - 10⁻⁸`, uses the world axis least
  aligned with `d` (ties X, Y, Z). Set `z = d` for geometry and nulls;
  set `z = -d` for cameras and spotlights. Then `x = normalize(up × z)`,
  `y = z × x`, and `R_lookat = [x y z]` in world space. Geometry faces
  along +Z in v2; the native compatibility basis uses +Y. Point and
  directional lights are not valid look-at subjects.

For a positive uniform-scale parent, the orientation conversion is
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
same parent rotation is a cycle. Path reads curve world matrix and
parent inverse; parenting reads the parent's final world matrix. These
dependencies ensure a chain resolves within one frame. `children lookat`
expands to one constraint per direct transform child at compilation.

### Phase 6: Snapshot

Produce an immutable, renderer-independent snapshot. It contains frame
and time, visible scene data, authored/evaluated scalar outputs, and final
local and world transforms. Camera and light pose must reflect final
constraints. An exporter or `@vim3d/threejs` must consume these results,
not run a second animation or constraint pass.

## 6. Audio and spectral channels

| Tier | Source and contract |
| --- | --- |
| **1 — deterministic tables** | `@vim3d/core` accepts legacy `.chan` files and JSON multi-channel tracks. Example: `{"sampleRate":30,"boundary":"clamp","interpolation":"linear","channels":{"bass":[0,1],"onset":[0,0]}}`. Rate is finite and positive, channels are nonempty equal-length finite arrays, and omitted sampling options use phase-2 defaults. Authors can supply `loudness`, `bass`, `mid`, `treble`, `onset`, `travel`, or any valid port names. |
| **2 — offline audio assets (reserved)** | `ch:audio_file` supplies decoded samples; `ch:fft` exposes spectra; `ch:band`, `ch:rms`, `ch:onset`, and `ch:lag` expose derived tracks. A later spec must fix decoded sample alignment, window size and shape, hop size, normalization, initial conditions, and algorithm versions before these produce portable results. |
| **3 — live browser audio (reserved)** | A host may capture Web Audio `AudioContext`/`AnalyserNode` measurements and supply timestamped numeric values through the same `/ch` interface. Live evaluation is not seekable or reproducible unless the inputs are recorded; a conforming deterministic export must use recorded inputs or reject the live graph. |

These tiers do not make video frames an audio playback clock. Input
resolution and audio I/O belong to the host; playback, mixing, device
permissions, and media container output are outside this contract.

## 7. Core contract and conformance

These TypeScript shapes describe the API boundary; they are not an
implementation or a published package API yet.

```ts
interface Diagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: { readonly file: string; readonly line: number };
  readonly dependencyPath?: readonly string[];
}
interface EvaluationGraph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}
interface CompiledScene {
  readonly fps: number;
  readonly frameCount?: number;
  readonly graph: EvaluationGraph;
}
interface FrameSnapshot {
  readonly frame: number;
  readonly time: number;
  readonly objects: readonly ObjectSnapshot[];
  readonly channels: Readonly<Record<string, number>>;
}
type Result<T> = { readonly value: T } |
  { readonly diagnostics: readonly Diagnostic[] };
declare function compileScene(source: SceneSource, options?: CompileOptions): Result<CompiledScene>;
declare function evaluateFrame(scene: CompiledScene, frame: number): Result<FrameSnapshot>;
```

`GraphNode` and `GraphEdge` follow §3. `SceneSource` carries root path
and text; compile options supply asset lookup, FPS and optional frame count.
The compiled scene also owns its immutable assets, setup, and event plan.
`ObjectSnapshot` carries canonical path, kind, optional parent path, final
local and world matrices, scalar parameters, and the applicable geometry,
visibility, camera, light, and material data. A frame number must be a
nonnegative safe integer and, if length is supplied, less than that length.

V2 fixtures belong in a separate `conformance/v2/` tree. Use
`cases/<case>.vim3d` and adjacent input assets; put expected snapshots or
diagnostics in `expected/<case>.json`. A fixture specifies its FPS and
requested frames or relies on defaults documented with the case.
`conformance/run.sh --update` must not generate v2 expectations. The
legacy runner writes to `conformance/expected/` only; future core Jest
tests should read the v2 fixtures and compare identifiers and diagnostics
exactly, with an absolute numeric tolerance of `1e-6` for snapshots.

Coverage should include frame-zero events and quoted tokens; signed,
fractional and wrapped/clamped samples; rotation start and bounded
drivers; expression precedence and forbidden syntax; independent objects
and reversed-order reference chains; ambiguous writes and cycle paths;
curve and follower parents; explicit look-at up, degenerate directions
and scaled parents; replay versus sequential stepping; and a multi-output
recorded audio-feature table. The spec examples and fixtures, not native
exports, are the reference for these v2 cases.

For example, with the following scene and a `ramp.chan` containing the two
rows `0 0.25` and `1 0.75`, the camera remains independent of the sphere.

```text
vim3d 2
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
