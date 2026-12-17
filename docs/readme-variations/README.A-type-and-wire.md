<img align="right" width="128" src="../../assets/readme/type-and-wire.svg" alt="">

# Vim3D 2

**Write the scene. See it change.**

Vim3D is a JavaScript and TypeScript toolkit for building and animating 3D
scenes from plain text. Describe a street, a garden, or a moving camera in a
`.vim3d` file, then watch it update in your browser as you edit.

[Try the starter](../../starter/README.md) · [Read the specification](../SPEC.md) · [Get the agent skills](../../.agents/skills/README.md)

## A row of houses, in six lines

```text
node /geo/houses geo:row
set count 7
set seed 4
add geo
name houses
connect /geo/houses/geometry /obj/houses/geometry
```

This excerpt from the [houses scene](../../starter/scenes/houses.vim3d) creates a
procedural row and connects its geometry to a drawable object. Change the seed
for a different row. The full scene adds the ground and camera.

## Try a live edit

Use Node.js 22+ and pnpm:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
node starter/vim3d.mjs view street
```

Open [`starter/scenes/street.vim3d`](../../starter/scenes/street.vim3d), change
`set kind main` to `set kind avenue`, and save. The Three.js preview updates.

## Go further

- **Build** with [procedural assets](../assets.md) for buildings, plants, streets,
  vehicles, people, and skies.
- **Map** real terrain and city data with the [San Francisco guide](../sf-city.md).
- **Render** with [Blender Cycles](../blender.md) or embed a player with
  [`@vim3d/react`](../../packages/react).

The modern toolkit lives in the [root pnpm workspace](../../pnpm-workspace.yaml).
The original vi-style OpenGL modeler lives in [`cpp/`](../../cpp/README.md).
