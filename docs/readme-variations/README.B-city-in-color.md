<p align="center">
  <img width="960" src="../../assets/readme/city-in-color.svg" alt="">
</p>

<h1 align="center">Vim3D 2</h1>

<p align="center">
  <strong>Build a world from plain text.</strong><br>
  A JavaScript and TypeScript toolkit for building and animating 3D scenes.
</p>

<p align="center">
  <a href="../../starter/README.md">Open the starter</a> ·
  <a href="../assets.md">Browse the assets</a> ·
  <a href="../SPEC.md">Read the spec</a>
</p>

## Pick a scene

Select a render to see the `.vim3d` file behind it.

| Neighbourhood | Cable car | Night street |
| :---: | :---: | :---: |
| [![A neighbourhood of painted houses](../../assets/neighbourhood.webp)](../../starter/scenes/neighbourhood.vim3d) | [![A cable car on a city street](../../assets/cable-car.webp)](../../starter/scenes/cable-car.vim3d) | [![A street lit by lamps after dark](../../assets/night.webp)](../../starter/scenes/night.vim3d) |

## Make it yours

| **Compose a world** | **Build on a real map** | **Choose a renderer** |
| --- | --- | --- |
| Combine [buildings](../buildings/README.md), [plants](../plants/README.md), and [streets](../streets/README.md). Change a kind or seed to give a familiar scene a different look. | Follow the [San Francisco guide](../sf-city.md) to bring public terrain and city data into a scene. | Preview with [Three.js](../../packages/threejs), or render stills and animation frames with [Blender Cycles](../blender.md). |

## Open the street in your browser

With Node.js 22+ and pnpm:

```sh
git clone https://github.com/vim3d/vim3d.git
cd vim3d
pnpm install --frozen-lockfile
pnpm --filter "@vim3d/cli..." -r build
node starter/vim3d.mjs view street
```

In [`street.vim3d`](../../starter/scenes/street.vim3d), change `set kind main`
to `set kind avenue` and save to see the live preview update. The
[starter guide](../../starter/README.md) covers all nine scenes.

[Agent skills](../../.agents/skills/README.md) · [TypeScript packages](../../packages/) · [Original C++ modeler](../../cpp/README.md)
