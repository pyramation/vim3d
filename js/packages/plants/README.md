# @vim3d/plants

Plants for [Vim3D](https://github.com/pyramation/vim3d) scenes: trees, leaves, bark, flowers and fruit, grown from a few numbers.

The package installs nine geometry nodes:

| Node | Makes |
| --- | --- |
| `geo:plant` | A whole plant from a kind (`tree`, `oak`, `conifer`, `palm`, `shrub`, `willow`, `blossom`, `citrus`, `flower`, `grass`, `tropical`, `bamboo`, and the bushes `boxwood`, `lavender`, `hydrangea`, `fern`, `agave`, `rose`, `fountain`) or from a definition written in the scene. |
| `geo:tube` | A tube round each curve, at the curve's own radii, with bark. |
| `geo:leaf`, `geo:flower`, `geo:fruit` | One leaf, flower or fruit. |
| `geo:stamp` | A copy of a node type at every point, each copy taking its numbers from its point. |
| `geo:lawn` | Ground under grass: `lawn`, `rough`, `meadow`, `dry`, `clover`. A few tufts, each drawn at thousands of places. |
| `geo:hedge` | A hedge along a path: `box`, `low`, `round`, `tall`, `loose`. |
| `geo:bed` | A planted bed with soil and an edging: `border`, `roses`, `shade`, `dry`, `flowers`, or your own list of plants. |

Every kind and part is pictured, with its numbers and choices, in [the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/plants/README.md).
`plantsCatalog()` gives the same as data, for a host that lists them.

```
node /geo/tree geo:plant
set kind oak
set height 8
set detail image
add geo
name tree
connect /geo/tree/geometry /obj/tree/geometry
```

## Installing the nodes

Pass `plants()` as the `contexts` of whatever compiles the scene:

```ts
import { compileScene } from '@vim3d/core';
import { plants } from '@vim3d/plants';

const scene = compileScene({ path: 'garden.vim3d', text }, { contexts: plants() });
```

A host with extension contexts of its own passes them in, and gets them back with the plant nodes added to the
geometry context: `plants(otherContexts)`. The Vim3D command line installs the plant nodes for every scene.

A host can add plants of its own by name:

```ts
plants([], { kinds: { reed: { params: { ... }, skeleton: { ... }, stems: { ... }, leaves: { ... } } } })
```

A definition is described under "Plants" in the [specification](https://github.com/pyramation/vim3d/blob/master/docs/SPEC-2.md).

## What the nodes need from a renderer

The nodes make ordinary meshes with a colour at every corner, which every Vim3D renderer draws. With `detail image`
a mesh also carries `image: { width, height, pixels, repeat? }`: RGBA bytes in sRGB, to be multiplied by the mesh's
colours and cut out where the alpha is 0. `@vim3d/threejs` draws these; a renderer that does not shows the plain mesh.
