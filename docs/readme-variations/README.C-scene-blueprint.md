# Vim3D 2 / Scene Blueprint

Vim3D is a JavaScript and TypeScript toolkit that compiles plain-text
`.vim3d` files into scene graphs for 3D scenes and animation. Evaluate a
frame for a Three.js preview or export it for Blender Cycles.

**Reference:** [Language specification](../SPEC.md) · [Conformance fixtures](../../conformance/) · [Starter scenes](../../starter/README.md)

![Scene evaluation pipeline: .vim3d source feeds the scene graph, which feeds the Three.js preview or Blender render](../../assets/readme/scene-blueprint.svg)

## Package map

| I want to… | Start with |
| --- | --- |
| Check, preview, or render a scene from the command line | [`@vim3d/cli`](../../packages/cli) and the [starter guide](../../starter/README.md) |
| Parse a scene file and evaluate its graph | [`@vim3d/parser`](../../packages/vim3d-parser), [`@vim3d/core`](../../packages/core), and the [specification](../SPEC.md) |
| Embed a scene viewer on the web | [`@vim3d/threejs`](../../packages/threejs) or [`@vim3d/react`](../../packages/react) |
| Export frames for Blender Cycles | [`@vim3d/blender`](../../packages/blender) and the [Blender guide](../blender.md) |
| Use or define procedural assets | [`@vim3d/assets`](../../packages/assets), [`@vim3d/kit`](../../packages/kit), and the [asset guide](../assets.md) |
| Project GeoJSON or stream map tiles and terrain | [`@vim3d/geojson`](../../packages/geojson), [`@vim3d/tiles`](../../packages/tiles), and the [San Francisco guide](../sf-city.md) |

## Check a scene from source

The [pnpm workspace](../../pnpm-workspace.yaml) is at the repository root. Use
Node.js 22+ and pnpm:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
node starter/vim3d.mjs check street
node starter/vim3d.mjs view street
```

In [the street scene](../../starter/scenes/street.vim3d), `geo:street` generates
geometry and supplies points for the trees. Change `set kind main` to
`set kind avenue` and save to see the graph update in the browser.

## More references

- [Coordinate system and units](../SPEC.md#coordinate-system-and-units)
- [Agent skills and installation](../../.agents/skills/README.md)
- [Original C++/OpenGL modeler](../../cpp/README.md), [native build instructions](../build.md), and the [legacy scene format](../LEGACY-SPEC.md)
