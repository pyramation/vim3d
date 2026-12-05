# @vim3d/core

Compile a scene once, then evaluate any frame without a renderer. Frames are
zero-based. Evaluating a frame out of order gives the same result as replaying
from frame zero.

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
