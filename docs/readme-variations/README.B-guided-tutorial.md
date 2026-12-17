# Vim3D 2: Build your first block

Take a row of seven houses, turn it into nine, and save a picture of the
result. This tutorial uses Vim3D's plain-text scene language, the built-in
procedural buildings, and the Three.js viewer.

## Contents

1. [Build the toolkit](#build-the-toolkit)
2. [Open seven houses](#open-seven-houses)
3. [Change the row to nine](#change-the-row-to-nine)
4. [Save your render](#save-your-render)
5. [Build something different](#build-something-different)
6. [Explore the repository](#explore-the-repository)

## Build the toolkit

You need Node.js 22+ and pnpm. The last step uses Chrome or Chromium
(`CHROME` can point at its executable).

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
```

## Open seven houses

At the repository root, check and preview the existing scene:

```sh
node starter/vim3d.mjs check houses
node starter/vim3d.mjs view houses
```

![Vim3D render of the original seven-house row](../../assets/readme/houses-seven.webp)

Open [`starter/scenes/houses.vim3d`](../../starter/scenes/houses.vim3d) in your
editor. Find this part of the file:

```text
node /geo/houses geo:row
set count 7
set seed 4
```

`geo:row` generates the houses. `count` controls how many it makes; `seed`
lets you get the same variation again. Farther down, a `connect` line sends
the generated geometry to the object that draws it. The ground, sky, and
camera are set elsewhere in the same file.

## Change the row to nine

Change `set count 7` to `set count 9` in that block. Save the file and leave
the seed alone so you can see the effect of changing one setting at a time.
The viewer updates automatically. Drag in the viewer to inspect the new row.

![Vim3D render after changing the starter scene to a nine-house row](../../assets/readme/houses-nine.webp)

## Save your render

Stop the viewer with Ctrl+C, or run this in a second terminal at the repository
root. The render uses the camera in the scene file, not your last orbit in the
viewer.

```sh
node starter/vim3d.mjs render houses --size 960x480
```

Open `starter/out/houses.png`. The two pictures above were rendered from the
same starter file at this size, before and after the count edit, then saved as
WebP for the README.

## Build something different

- Try another setting from the [building catalog](../buildings/README.md),
  or try a different scene from the [starter guide](../../starter/README.md).
- Use the [asset guide](../assets.md) to add plants, streets, cars, or people.
- Read the [language specification](../SPEC.md) when you're ready to write
  your own nodes and connections.

## Explore the repository

| Where | What you'll find |
| --- | --- |
| [`starter/`](../../starter/README.md) | Small, editable projects like the row you just changed |
| [`docs/`](../) | Language reference, asset guides, and [example scenes](../examples/) |
| [`packages/`](../../packages/) | The modern CLI, language implementation, and viewer and asset libraries |
| [`examples/`](../../examples/) | App integrations such as the [interactive paper](../../examples/interactive-paper/README.md) |
| [`cpp/`](../../cpp/README.md) | The original native modeler and its older scene format |
