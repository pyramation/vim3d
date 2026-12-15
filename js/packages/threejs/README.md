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

## Render plugins

`plugins` on `Vim3DPlayer` or `Vim3DPresentation` takes `Vim3DRenderPlugin`s.
A plugin can restyle materials (`onMaterial`), prepare the scene
(`beforeScene`), replace the default sky, lights, haze or tone mapping
(`overrides`), and add post passes that share one HDR colour and depth target.
Four are built in:

```ts
import {
  createBloomPlugin, createDepthFogPlugin, createPhysicalSkyPlugin, createWaterPlugin, Vim3DPlayer,
} from '@vim3d/threejs';

const player = new Vim3DPlayer(compiled.value, { canvas, plugins: [
  createWaterPlugin(),        // animated ripples and reflection on every surface tagged `water`
  createPhysicalSkyPlugin(),  // scattering sky that follows the scene's `world` sun
  createDepthFogPlugin(),     // distance and height fog from the depth buffer, using `world haze`
  createBloomPlugin(),        // glow around pixels brighter than the threshold
] });
```

Post passes run in plugin order, so list fog before bloom to let lights glow
through the fog. Each factory takes options (`WaterPluginOptions`,
`PhysicalSkyPluginOptions`, `DepthFogPluginOptions`, `BloomPluginOptions`) and
rejects out-of-range values with a `RangeError`.

- **Water** matches the scene's `tag water` (or the `tag` option) rather than
  object names, and patches the surface's own Phong or physical material, so
  authored colour, textures and other plugins' patches keep working. Its clock
  is the snapshot's scene time unless you pass `time`.
- **Physical sky** replaces the default sky dome and its environment light and
  keeps the world's sun and fill lights. It lights the scene with a baked
  environment when `world sky lighting` is on, re-baked only when the sun moves.
- **Depth fog** replaces the per-material haze with one pass, so it also fogs
  materials supplied by a host or another plugin. It mixes in scene-linear
  light before tone mapping; set `sky` to fog the background too.
- **Bloom** thresholds in scene-linear light, so emissive surfaces and sun
  glints above `threshold` glow.
- **Section cut** (`createSectionCutPlugin`) applies per-material clipping
  planes (with optional `resolvePlanes` for multiple cut heights), fills
  exposed back faces of closed solids with a flat cap colour (`capColor` /
  `resolveCapColor`), and supports an optional world-space dash pattern
  (`resolveDash`), enabling and restoring `localClippingEnabled` automatically.
- **Outline** (`createOutlinePlugin`) renders eligible meshes into a
  nearest-filtered object-ID target (respecting clipping planes and skipping
  helpers, `@world` furniture, and faint transparent meshes) and composites
  crisp edges over the HDR beauty buffer. Use `resolveId` to group sub-meshes
  under one ID or return `null` to omit a mesh.
- **Studio lighting** (`createStudioLightingPlugin`) supplies a fixed
  hemisphere + directional rig and optional solid background while overriding
  `@world` sky/lights, authored scene lights (`overrides.authoredLights`), and
  haze.

Bundle plugins into a single reusable style with `composeRenderPlugins(...)`,
or wrap a `WebGLRenderer` and plugins into a standalone `FrameRenderer` with
`createFrameRenderer(webglRenderer, { plugins })` — pass it directly to
`Vim3DPlayer({ renderer })` or call `render(scene, camera)` on any Three.js
scene:

```ts
import {
  composeRenderPlugins, createFrameRenderer, createOutlinePlugin,
  createSectionCutPlugin, createStudioLightingPlugin, Vim3DPlayer,
} from '@vim3d/threejs';
import { Plane, Vector3, WebGLRenderer } from 'three';

const drawingStyle = composeRenderPlugins(
  createStudioLightingPlugin({ background: 0xf7f5f0 }),
  createSectionCutPlugin({ planes: [new Plane(new Vector3(0, -1, 0), 1.4)], capColor: 0x2b2e33 }),
  createOutlinePlugin({ color: 0x1b1d20, opacity: 0.85, lineWidth: 1.3 }),
);

const renderer = createFrameRenderer(new WebGLRenderer({ canvas }), { plugins: [drawingStyle] });
const player = new Vim3DPlayer(compiled.value, { renderer, shadows: false, ambientOcclusion: false });
```

A scene can hide objects (Spec 2 `hide`) that only some views want, such as
the solid wall fill of an architectural drawing. Show or hide them by tag
with `tagVisibility` on the player (or `Vim3DThreeScene`), or change it later
with `player.adapter.setTagVisibility(...)` and a `player.seek` to the
current frame:

```ts
new Vim3DPlayer(scene, { canvas, tagVisibility: { show: ['section'], hide: ['roof'] } });
```

`onMaterial` receives `tags`, the surface's authored semantic tags (Spec 2
`tag NAME ...`). Custom plugins should match on tags and add shader code with
`patchMaterialShader(material, key, patch)`, which chains `onBeforeCompile`
and the program cache key so several plugins can patch one material and be
removed in any order:

```ts
const tint: Vim3DRenderPlugin = {
  onMaterial(material, { tags }) {
    if (!tags.includes('foliage')) return;
    patchMaterialShader(material, 'wind', shader => { /* edit shader.vertexShader */ });
  },
};
```

See `docs/examples/tagged-water.vim3d`. When you drive `Vim3DPresentation`
yourself, pass the frame as the third argument of `render(camera, ao, frame)`
so plugins can read its world and time.
