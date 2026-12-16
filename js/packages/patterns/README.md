# @vim3d/patterns

Textures, clouds, water and skies for [Vim3D](https://github.com/pyramation/vim3d) scenes, written as expressions: brick, stone, wood, marble, a sky of cumulus, a harbour, and your own.

A pattern is a few expressions over a place on a surface that give its colour there, its height (for relief) and
its roughness. The package bakes one to images, the same on every machine and in every renderer, and puts it on a
mesh.

```
node /geo/wall geo:box
set width 6
set height 3
set depth 0.3
node /geo/brick geo:pattern
set kind brick
connect /geo/wall/geometry /geo/brick/geometry
add geo
name wall
connect /geo/brick/geometry /obj/wall/geometry
```

The kinds are `brick`, `stone`, `concrete`, `plaster`, `wood`, `marble`, `tiles`, `shingles`, `asphalt`, `sand`,
`grass`, `rust`, `fabric` and `checker`. Each is pictured, with its numbers and colours, in
[the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/patterns/README.md); `patternsCatalog()`
gives the same as data.

A kind's numbers and colours are changed by name, and `seed` gives another of the same:

```
set kind brick
set params {"across": 4, "mortar": 0.02}
set colors {"brick": "#8a7a5c", "mortar": "#e6e0d2"}
set seed 7
```

## Writing a pattern

A scene can write its own, as a definition:

```
node /geo/veined geo:pattern
set definition {"size": 2, "let": {"w": "fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)", "vein": "pow(abs(sin((@u * 2 + @v + @w) * $PI)), 0.35)"}, "color": {"ramp": "@vein", "stops": [[0, "#4c4b55"], [0.55, "#cdc8c0"], [1, "#f1eee7"]]}, "roughness": "0.12 + 0.25 * (1 - @vein)"}
```

An expression is Vim3D's own, with the functions for patterns (`noise2`, `fbm`, `ridged`, `billow`, `worley`,
`worley2`, `cell`, `checker`, `brick`, `brickid`, `fract`, `step`, `mix`, `bias`, `gain`). It reads `@u`, `@v`
(0 to 1 across a tile), `@x`, `@y` (the same in scene units), `@size`, `@seed`, `@t`, each of the pattern's
`params` and each value named in `let`. A colour is `"#rrggbb"`, `"@name"` for one of the pattern's `colors`, a
`ramp` over an expression, a `mix` of two colours by an expression, or `r`, `g` and `b`. A definition is described
in full under "Patterns" in the [specification](https://github.com/pyramation/vim3d/blob/master/docs/SPEC-2.md).

For the image to repeat with no seam, give each noise the number of units a tile holds as its period:
`fbm(@u * 8, @v * 8, 5, 0.5, 0, 8)`.

## Clouds

`geo:clouds` is a layer of cloud. A kind of cloud is a pattern too: its `alpha` is where there is cloud.

```
node /geo/sky geo:clouds
set kind cumulus
set coverage 0.5
add geo
name clouds
connect /geo/sky/geometry /obj/clouds/geometry
```

The kinds are `cumulus`, `stratocumulus`, `altocumulus`, `cirrus`, `stratus` and `overcast`. `coverage`, `softness`,
`height`, `scale`, `seed` and `opacity` change one; `wind` and `speed` make it drift with the node's `time` input;
`horizon` says how much of it holds to the horizon (all of it, for `stratus` and `overcast`).
The layer is drawn in the sky: behind everything, lit by the time of day (white at noon, pink at dusk, dark at
night), casting no shadow. Each kind is pictured in
[the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/patterns/README.md#clouds).

## Water

`geo:water` is a surface of water. A kind of water is its waves, as numbers, and a pattern for its colour and ripples.

```
node /geo/bay geo:water
set kind harbour
set width 200
set depth 120
add geo
name bay
connect /geo/bay/geometry /obj/bay/geometry
```

The kinds are `pond`, `pool`, `lake`, `river`, `harbour` and `sea`. `calm` scales the waves, `wind` turns them,
`level` is where the surface lies, and `colors` changes `deep` and `shallow`. The waves run with the node's `time`
input. The water mirrors the sky; Cycles mirrors everything else in it too. Each kind is pictured in
[the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/patterns/README.md#water).

## Skies

A sky by name is the weather in one line: the strength of the sun, the haze, and the cloud overhead.

```
vim3d 2
world origin 37.7749 -122.4194 10
world datetime 2026-06-18T16:30:00-07:00
include skies/overcast.vim3d
```

There are eight: `clear`, `fair`, `hazy`, `mackerel`, `broken`, `overcast`, `mist` and `storm`. The time of day
stays the scene's own. Each is a small scene file of `world` lines and `geo:clouds` nodes, pictured and listed in
[the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/patterns/README.md#skies); lines after the
include change it, and a copy beside the scene (`skies/overcast.vim3d`) is used in place of the built-in one.

The `vim3d` and `vim3d-blender` commands know the skies. A host of its own lets a scene include them by reading
the scene's files through `withSkies`:

```ts
import { patterns, withSkies } from '@vim3d/patterns';

compileScene({ path, text }, { contexts: patterns(), readFile: withSkies(readMyFile) });
```

## Installing the nodes

Pass `patterns()` as the `contexts` of whatever compiles the scene:

```ts
import { compileScene } from '@vim3d/core';
import { patterns } from '@vim3d/patterns';

const scene = compileScene({ path: 'wall.vim3d', text }, { contexts: patterns() });
```

A host with extension contexts of its own passes them in: `patterns(otherContexts)`. The Vim3D command line
installs the nodes for every scene. A host can add patterns and clouds of its own by name:
`patterns([], { kinds: { slate: { color: ..., height: ... } }, clouds: { smoke: { color: ..., alpha: ... } }, waters: { mud: { surface: { color: ... } } } })`. `bakePattern(definition, options)` makes the
images with no scene at all.

## What the nodes need from a renderer

`geo:pattern` makes ordinary meshes that carry their images (`image`, and where the pattern has them `normalImage` and
`roughnessImage`: each `{ width, height, pixels }`, RGBA bytes row by row from the bottom, repeating). `@vim3d/threejs`
draws all three; the roughness shows on an object drawn with the physical material (one that sets `roughness`, or
any geometry under sky lighting). `@vim3d/blender` sends the same images to Cycles, so both draw the same pixels.

`geo:clouds` makes a mesh marked `sky: true`, which `@vim3d/threejs` and `@vim3d/blender` draw in the sky. A renderer
that does not know the mark draws it as a mesh with an image, high overhead.

`geo:water` makes a mesh with its colour and ripples as images and one `roughness` for the whole of it, which
`@vim3d/threejs` and `@vim3d/blender` use in place of the object's own.
