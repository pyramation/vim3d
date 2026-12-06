# @vim3d/threejs

Draws the immutable frame snapshots produced by `@vim3d/core`. Core owns
channels, expressions, timed edits, and transforms. This package uses the
snapshot's world matrices directly for non-camera objects.

```ts
import { compileScene } from '@vim3d/core';
import { Vim3DPlayer } from '@vim3d/threejs';

const compiled = compileScene({ path: 'scene.vim3d', text }, { readFile, frameCount: 120 });
if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));

const player = new Vim3DPlayer(compiled.value, { canvas, loop: true });
player.play();
// Later: player.pause(), player.seek(60), player.step(-1), or player.stop().
// On teardown:
player.dispose();
```

Pass a canvas (including an `OffscreenCanvas`), or supply a Three.js renderer
or any compatible `render(scene, camera)` implementation. The player disposes
only a renderer it created. Choose a snapshot camera by canonical path or
pass a host camera for an editor view. By default it renders with the first
visible snapshot camera. A supplied scheduler can drive playback without
browser animation frames.

`Vim3DViewControls` adds mouse, trackpad and keyboard navigation to a player:

```ts
const controls = new Vim3DViewControls(player, canvas, { fly: false });
// Later: controls.frameScene(), controls.reset(), controls.dispose().
```

By default (`DEFAULT_VIEW_BINDINGS`): drag or Option/Alt-drag orbits;
Shift-drag, Option-Shift-drag, right-drag, middle-drag or a two-finger drag
pans; Option-Cmd-drag (Alt-Ctrl elsewhere), the wheel or a pinch zooms;
W/A/S/D fly and Q/E go down and up; F frames the visible scene; R resets.
Turn a group off with `orbit`, `pan`, `zoom`, `fly`, `frame` or
`reset: false`, or rebind it with `bindings`, which replaces the defaults of
each action or drag mode it lists (`[]` unbinds):

```ts
new Vim3DViewControls(player, canvas, { bindings: {
  keys: { forward: ['ArrowUp'], reset: [] },
  drag: { orbit: [{ button: 2 }], pan: [{ button: 0, shift: true }] },
} });
```

Keys go to the canvas, which becomes focusable,
unless you pass `keyTarget` (e.g. `window`). The first gesture copies the
scene camera into `controls.camera` and renders through it with
`player.setViewCamera`, so playback keeps animating the scene without moving
the view; `reset()` returns to the scene camera. `getView()` and `setView()`
carry the view across a replaced player.

`renderFrame` and `seek` return core's result; a diagnostic leaves the last
drawn frame unchanged. Playback stops at the final frame unless looping is
enabled. Loops require a configured frame count. `setFps` changes playback
speed only, not the scene's evaluation clock. Use `onFrame` and
`onDiagnostics` to observe playback.

For live Web Audio channels, create a `WebAudioChannelSource` from an audio
file (`fromFile`, `fromAudioBuffer`, `fromMediaElement`) or microphone
(`fromMicrophone`, `fromMediaStream`), declare its `ports` in
`compileScene(..., { liveChannels: { music: audio.ports } })`, and pass
`liveChannels: { music: audio }` to `Vim3DPlayer` (or `setLiveChannel`).
It feeds `loudness`, `bass`, `mid`, `treble`, `onset`, and `travel` (plus
optional custom frequency bands) into `/ch/<name>/*`, and can record them
to a Spec 2 Tier-1 JSON channel table with `toChannelTable()`.

If you already have a snapshot, use `Vim3DThreeScene.applyFrameSnapshot` and
render its `scene` yourself. Cameras use the snapshot's evaluated position,
direction, and up to form a rigid view without rig scale or shear.
Authored lights use linear RGB, intensity, and kind-specific snapshot fields.
Rectangular emitters use four one-sided light samples on Phong surfaces without
shadows, or one centered, full-intensity sample with shadows to limit shadow
sampler use. Shadow softness maps to an approximate PCF filter width around the
scene bounds, not a physically traced penumbra.
Surface diffuse alpha controls opacity; Phong specular RGB and shininess are
mapped directly. Authored emission adds to the legacy ambient-as-emissive RGB;
it does not illuminate other surfaces. Nulls and empty geometry do not draw.

With positive `world haze density`, the renderer blends surfaces toward the
haze color by optical depth and approximates beam scattering inside each cone.
Scattering uses the authored color, anisotropy and height falloff instead of the
per-beam fade; zero density uses the original fade. It does not simulate
multiple scattering or cast volumetric shadows. `beam light on` also adds a
shadow-casting spot at the beam origin, with the beam's color, spread and length
controlling the spot. See `docs/examples/haze-beam.vim3d`.

`Vim3DPlayer` accepts `ambientOcclusion: true` for optional GTAO on a
`WebGLRenderer`, or `ambientOcclusion: { radius, strength, samples, resolutionScale }`.
Defaults are 1 scene unit, strength 1, 32 samples, and full resolution.
Set `resolutionScale: 0.5` to reduce GPU work at the cost of sharper contact edges.
Without a host override, the player and CLI use the frame's authored `ao`
settings. AO shades only ambient, hemisphere, and sky fill on opaque Phong
surfaces, not direct light, emission, the sky dome, or transparent objects.
Sun and authored shadows can be disabled with `shadows: false`, and hosts can
set `shadowMapSize` to a power of two from 256 to 8192.
Snapshot-based hosts can use `Vim3DPresentation` for the
same options and call `dispose()` when done.
