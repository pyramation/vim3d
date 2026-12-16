# @vim3d/blender

Render Vim3D scenes headless with Blender Cycles. Vim3D compiles and evaluates the
scene; this package tessellates it exactly as `@vim3d/threejs` does, resolves the
[specification lighting fields](../../../docs/SPEC.md#lighting) (light kinds and units, shadows and softness, sky and sun,
environment fill, ambient occlusion) and hands Blender a small JSON scene that
`python/vim3d_cycles.py` builds and renders.

```sh
vim3d-blender scene.vim3d -o frame.png --frame 0 --samples 128
```

Options: `--width`, `--height`, `--samples`, `--no-denoise`, `--gpu`, `--blender PATH`
(default `$BLENDER` or `blender` on `PATH`), `--scene FILE` to keep the exported
JSON, and for beams `--beam-power N` (spot W/sr per unit `beam intensity`, default
1000), `--beam-glow N` (shaft radiance per unit intensity, default 1),
`--lens-glow N` (lens emission per unit intensity, default 20, 0 = off) and
`--bloom 0..1` (fog-glow around bright pixels). Blender 4.2 LTS or newer.

```ts
import { compileScene, evaluateFrame } from '@vim3d/core';
import { renderWithBlender, toRenderScene } from '@vim3d/blender';

await renderWithBlender(toRenderScene(scene, snapshot), 'frame.png', { samples: 64 });
```

Light units match the Three.js viewer: a surface of albedo `a` lit by irradiance `E`
reflects `a × E / π`. Environment fill (ambient, hemisphere and sky lights) is added
per material and darkened only by the scene's `ao` settings; direct lights cast
traced shadows and bounce light.

`world haze` becomes a Principled Volume box around the scene (density per metre,
falling off with height). Beams are additive shafts the camera sees; in haze each
also casts a narrow spot light that only the haze sees, so the air glows along it,
and `beam light on` lets that spot light and shadow the surfaces it hits. Without
haze, shafts fade by their own `beam haze`. A beam that starts inside a solid (a
fixture head) starts where it leaves it, and its lens there glows in the beam colour.

Curves and line geometry render as beveled polylines with unlit color and
opacity, matching the viewer, and a fixed world-space diameter of 0.1 m
(Vim3D lines have no authored width).
Textures are not rendered yet.
