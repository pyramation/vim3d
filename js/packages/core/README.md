# @vim3d/core

Compile a scene once, then evaluate any frame without a renderer. Frames are
zero-based. Evaluating a frame out of order gives the same result as replaying
from frame zero.

### Beam aiming and inspection

`aimForClearance({ origin, target, targetClearanceM, height, obstacle?, stepM? })` points a
straight ray at the sampled terrain height plus the requested vertical gap
at the target. It reports the first sampled obstruction (terrain or optional
building top) without changing the requested aim. `target` can be `{x, z}` or
a vector: the terrain sampler supplies the target elevation in both cases.
The profile and distances use horizontal metres. `minimumTerrainClearance`
is a separate utility for finding the minimum angle for uniform sampled
terrain clearance; it reports whether the launch position can meet that gap.

`inspectBeam({ origin, direction, lengthM, envelope?, height, objects?, stepM?, includeSamples? })`
checks a fixed beam. Use the evaluated world-space origin and direction, not
a fixture's local transform; direction is normalized for the query. Each
object is a vertical extrusion with an `objectId`, polygon `rings` of `[x,z]`
(outer ring followed by any holes), and `minY` and `maxY`. Multiple footprints
may share an ID for multipart objects. Intersections report the beam-axis
sample on entry, with distance in metres **along the beam**, not the exact
contact point. Negative clearance means penetration in the modeled scene.
`includeSamples: true` also returns per-station clearance for near-miss
thresholds chosen by the caller. A station reports the minimum observed
clearance even when some terrain probes are missing, or `NaN` if there is
no clearance measurement.

Use local metric world coordinates: +X east, +Y up, −Z north. Bearings are
degrees clockwise from north. Terrain and all object/emitter heights must
already use the **same vertical datum** and local Y offset; these functions
apply no geoid, Earth-curvature, or refraction correction. A `null` terrain
sample means unknown, not zero or clear. Both queries return inclusive
ranges of unknown sample stations (including singleton ranges), and a
corridor-wide minimum of `NaN` if any terrain sample is unknown. If the
target's terrain is missing, aiming also returns `NaN` for elevation,
direction components, achieved gap, and heights along the beam.

The optional inspection envelope has radius
`radiusM + distanceM × tan(spreadDeg)` at each station, with `spreadDeg`
the authored half-angle in degrees. Object checks use a sphere against
the footprint volume; terrain uses the axis and eight rim probes in the
cross-section perpendicular to the beam. This is an illustrated envelope,
not a model of physical divergence, optics, or airspace. Default axial
sampling is at most 10 m apart; narrower features and unsupplied geometry can
be missed. These queries provide scene evidence, not safety certification.

```ts
import { compileScene, evaluateFrame } from '@vim3d/core';

const scene = compileScene({
  path: 'demo.vim3d',
  text: 'add sphere 4\nname hero\nexpr /obj/hero/ty "sin($T)"',
});

if ('value' in scene) {
  const frame = evaluateFrame(scene.value, 30);
  if ('value' in frame) console.log(frame.value.objects);
  else console.error(frame.diagnostics);
} else {
  console.error(scene.diagnostics);
}
```

Pass `{ readFile, fps, frameCount }` as compile options as needed. Core has
no filesystem or browser dependency: the host resolves included scenes and
channel assets. Includes are resolved relative to the including scene; paths
in `load channel` are passed to the host as written. The compiled graph
exposes scalar, position, and transform dependencies. Frame snapshots hold
evaluated scalar values and final local and world transforms; a renderer
does not run expressions or constraints again.

Use `serializeStorageGraph(toStorageGraph(scene.value))` after successful
compilation to store the scene in the [`@fbp/spec` format](../../../docs/SPEC-2.md#2-storing-the-graph).
Use `fromStorageGraph(JSON.parse(text))` to load it back into a compiled scene
without rereading source or assets. The saved graph routes cross-context
data through subnet boundary ports and excludes view settings.
`hashStorageGraph` computes the SHA-256 digest of the canonical storage JSON.

For a procedural channel, use `add channel` and drive its `value` port
with `expr`. For live browser sources (such as Web Audio), declare
`liveChannels` in `compileScene` options and supply per-frame samples in
`evaluateFrame(scene, frame, { liveChannels })`; off-time reads (`chf`,
`cht`, or non-unit `register`) and `{ deterministic: true }` reject live
graphs. For authored path vertices, use `begin draw`, one XYZ triplet per
line, and `end`.
