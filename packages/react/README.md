# @vim3d/react

`blockDefinitions` describes the web block `vim3d:Scene`. Its required
`scene` prop is the result of `toStorageGraph` from `@vim3d/core`.
For a named scene (`scene:<name>`), store that same payload as the
definition's `graph` and pass the resolved definition as `props.definition`
to the renderer, not as an instance prop in the stored graph. Its optional
`camera` (an authored camera path) and `backgroundColor` (a CSS color or a
linear `[r, g, b]` triple, as in `CompiledScene.view`) props carry a scene's
`view camera` and `view bgcolor`. Compose
`blockRegistry` into your Blocks renderer to support both forms.
For scenes that use host plugins, compose `createBlockRegistry({ contexts })`
instead, passing the extension context definitions used to compile the scene.

Render a Vim3D scene in React. The viewer compiles with `@vim3d/core` and
uses `@vim3d/threejs` for drawing and playback.

```tsx
import { useRef } from 'react';
import { Vim3DViewer, type Vim3DViewerHandle } from '@vim3d/react';

function ScenePreview({ source }: { source: string }) {
  const viewer = useRef<Vim3DViewerHandle>(null);
  return (
    <>
      <Vim3DViewer ref={viewer} source={source} width="100%" height={360}
        onDiagnostics={console.error} onError={console.error} />
      <button onClick={() => viewer.current?.pause()}>Pause</button>
      <button onClick={() => viewer.current?.play()}>Play</button>
    </>
  );
}
```

- `source` accepts scene text or a `SceneSource` with a path. Pass
  `compileOptions` for scene FPS, frame count, or asset loading. Keep
  object-valued inputs and `createRenderer` stable across unrelated renders
  to avoid creating a new player.
- Playback starts automatically unless `autoPlay={false}`. `playing`
  overrides automatic playback; changes to it play or pause the viewer.
  Changing `frame` seeks to that frame, and does not disable playback.
  `fps` sets playback speed, and `loop` wraps a scene with a frame count.
  The ref also exposes `play`, `pause`, `stop`, `seek`, `step`,
  `getFrame`, `getPlayer`, and `getScene`.
- Set `width`, `height`, `pixelRatio`, and `backgroundColor` to control
  the canvas. `camera` renders through the camera at that scene path
  instead of the default camera; changing it creates a new player.
  Camera navigation from `@vim3d/threejs` (`Vim3DViewControls`) is on by
  default: drag orbits, Shift-drag pans, the wheel, a pinch or Option-Cmd-drag
  zooms, W/A/S/D and Q/E fly, F frames the scene and R resets, once the canvas
  has focus. `controls={false}` turns it off; `controls={{ fly: false }}`
  turns off one group (`orbit`, `pan`, `zoom`, `fly`, `frame`, `reset`), and
  `controls={{ bindings }}` rebinds keys and drags. The ref's `getControls`
  returns it. The `vim3d:Scene` block takes the same `controls` prop. `className` and `style` apply to its container. The viewer
  creates a WebGL renderer by default, or uses `createRenderer(canvas)`
  and disposes the returned renderer when the player is replaced or unmounted.
- `onCompile` receives core's compile result. `onDiagnostics` receives
  compile and frame diagnostics; `onError` receives exceptions during
  setup, prop updates, or imperative viewer actions. `onFrame` receives
  the immutable snapshot after each successful render, and `onReady`
  receives the player after initialization.
