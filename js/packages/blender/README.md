# @vim3d/blender

Render Vim3D scenes headless with Blender Cycles. Vim3D compiles and evaluates the
scene; this package tessellates it exactly as `@vim3d/threejs` does, resolves the
SPEC-2 lighting fields (light kinds and units, shadows and softness, sky and sun,
environment fill, ambient occlusion) and hands Blender a small JSON scene that
`python/vim3d_cycles.py` builds and renders.

```sh
vim3d-blender scene.vim3d -o frame.png --frame 0 --samples 128
```

Options: `--width`, `--height`, `--samples`, `--no-denoise`, `--blender PATH`
(default `$BLENDER` or `blender` on `PATH`), `--scene FILE` to keep the exported
JSON. Blender 4.2 LTS or newer.

```ts
import { compileScene, evaluateFrame } from '@vim3d/core';
import { renderWithBlender, toRenderScene } from '@vim3d/blender';

await renderWithBlender(toRenderScene(scene, snapshot), 'frame.png', { samples: 64 });
```

Light units match the Three.js viewer: a surface of albedo `a` lit by irradiance `E`
reflects `a × E / π`. Environment fill (ambient, hemisphere and sky lights) is added
per material and darkened only by the scene's `ao` settings; direct lights cast
traced shadows and bounce light. Textures and curves are not rendered yet.
