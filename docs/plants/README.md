# Plants: the catalogue

Everything `@vim3d/plants` grows by name: 19 kinds of plant, and the parts they are made of. Each is a node in a
scene.

This page is written by the package from its own data (`plantCatalog()`), so it lists what the code holds:
`node packages/plants/scripts/catalog.mjs` writes it again, and `--render` makes the pictures. How a plant
is grown, and how to write one of your own, is in the specification under [Plants](../SPEC.md#plants).

- [Kinds](#kinds): [`tree`](#tree), [`oak`](#oak), [`conifer`](#conifer), [`palm`](#palm), [`shrub`](#shrub), [`willow`](#willow), [`blossom`](#blossom), [`citrus`](#citrus), [`flower`](#flower), [`grass`](#grass), [`tropical`](#tropical), [`bamboo`](#bamboo), [`boxwood`](#boxwood), [`lavender`](#lavender), [`hydrangea`](#hydrangea), [`fern`](#fern), [`agave`](#agave), [`rose`](#rose), [`fountain`](#fountain)
- [Parts](#parts): [`geo:leaf`](#geoleaf), [`geo:flower`](#geoflower), [`geo:fruit`](#geofruit)
- [Planting that covers ground](#planting-that-covers-ground): [`geo:lawn`](#geolawn), [`geo:hedge`](#geohedge), [`geo:bed`](#geobed)
- [A plant of your own](#a-plant-of-your-own): a `definition`, `geo:tube` and `geo:stamp`
- [How heavy each kind is](#how-heavy-each-kind-is)

## Kinds

A kind is a skeleton, stems and leaves over a few numbers. The seed varies it: no two seeds grow the same plant.

    node /geo/tree geo:plant
    set kind oak
    set seed 7
    set height 10
    set detail image

### `tree`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-tree.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 3.6`
5. wider: `seed 1`, `spread 6.75`
6. younger: `seed 1`, `age 4`

A branching tree: a leader that carries on up, throwing a pair of forking boughs at each step, in leaf to the tips.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 6 | 0.5 | 40 | How tall it stands. |
| `spread` | 4.5 | 0.3 | 30 | How wide it reaches. |
| `age` | 6 | 2 | 7 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.2 | 0.01 | 2 | The radius of its trunk or stem at the ground. |

### `oak`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-oak.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 4.8`
5. wider: `seed 1`, `spread 13.5`
6. younger: `seed 1`, `age 4`

An oak: a broad crown on a short thick trunk. The crown is grown by its twigs competing for space, so no two are alike and none is even.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 8 | 1 | 40 | How tall it stands. |
| `spread` | 9 | 1 | 40 | How wide it reaches. |
| `age` | 6 | 2 | 8 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.38 | 0.02 | 3 | The radius of its trunk or stem at the ground. |

### `conifer`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-conifer.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 4.8`
5. wider: `seed 1`, `spread 4.5`
6. younger: `seed 1`, `age 5`

A conifer: one straight leader with whorls of drooping boughs, shorter toward the top, in needles.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 8 | 0.5 | 50 | How tall it stands. |
| `spread` | 3 | 0.2 | 20 | How wide it reaches. |
| `age` | 9 | 3 | 10 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.16 | 0.01 | 2 | The radius of its trunk or stem at the ground. |

### `palm`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-palm.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 4.2`
5. wider: `seed 1`, `spread 6.75`
6. younger: `seed 1`, `age 8`

A palm: a bare trunk with a crown of fronds, each a rib that arches over with leaflets down both sides.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 7 | 0.4 | 30 | How tall it stands. |
| `spread` | 4.5 | 0.3 | 16 | How wide it reaches. |
| `age` | 14 | 4 | 16 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.16 | 0.01 | 1 | The radius of its trunk or stem at the ground. |

### `shrub`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-shrub.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.84`
5. wider: `seed 1`, `spread 2.4`
6. younger: `seed 1`, `age 2`

A shrub: several stems from the ground, forking low, leafy all the way up.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 1.4 | 0.1 | 6 | How tall it stands. |
| `spread` | 1.6 | 0.1 | 8 | How wide it reaches. |
| `age` | 4 | 1 | 6 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.03 | 0.003 | 0.4 | The radius of its trunk or stem at the ground. |

### `willow`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-willow.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 4.8`
5. wider: `seed 1`, `spread 12`
6. younger: `seed 1`, `age 3`

A weeping tree: boughs that reach out, then long thin withes that hang under their own weight.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 8 | 1 | 30 | How tall it stands. |
| `spread` | 8 | 0.5 | 30 | How wide it reaches. |
| `age` | 5 | 3 | 6 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.3 | 0.02 | 2 | The radius of its trunk or stem at the ground. |

### `blossom`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-blossom.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 3`
5. wider: `seed 1`, `spread 7.5`
6. younger: `seed 1`, `age 4`

A tree in flower: the branching tree, with blossom at every shoot and only a few young leaves.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 5 | 0.5 | 20 | How tall it stands. |
| `spread` | 5 | 0.3 | 20 | How wide it reaches. |
| `age` | 6 | 2 | 7 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.16 | 0.01 | 1.5 | The radius of its trunk or stem at the ground. |

### `citrus`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-citrus.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 1.8`
5. wider: `seed 1`, `spread 3.9`
6. younger: `seed 1`, `age 3`

A fruit tree: a short trunk, a round leafy head, and fruit hanging in it.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 3 | 0.3 | 10 | How tall it stands. |
| `spread` | 2.6 | 0.2 | 10 | How wide it reaches. |
| `age` | 5 | 2 | 6 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.09 | 0.008 | 0.8 | The radius of its trunk or stem at the ground. |

### `flower`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-flower.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.42`
5. wider: `seed 1`, `spread 0.75`
6. younger: `seed 1`, `age 2`

A flowering herb: a few leafy stalks from the ground that reach for the light, each ending in a flower.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.7 | 0.05 | 3 | How tall it stands. |
| `spread` | 0.5 | 0.04 | 2 | How wide it reaches. |
| `age` | 4 | 1 | 9 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.008 | 0.001 | 0.06 | The radius of its trunk or stem at the ground. |

### `grass`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-grass.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.27`
5. wider: `seed 1`, `spread 0.75`
6. younger: `seed 1`, `age 18`

Grass: a tuft of blades from one point, each arching over.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.45 | 0.03 | 3 | How tall it stands. |
| `spread` | 0.5 | 0.03 | 3 | How wide it reaches. |
| `age` | 30 | 6 | 45 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.012 | 0.002 | 0.08 | The radius of its trunk or stem at the ground. |

### `tropical`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-tropical.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.84`
5. wider: `seed 1`, `spread 2.4`
6. younger: `seed 1`, `age 5`

A tropical foliage plant: long stalks from the ground, each holding one big split leaf.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 1.4 | 0.1 | 5 | How tall it stands. |
| `spread` | 1.6 | 0.1 | 6 | How wide it reaches. |
| `age` | 8 | 3 | 12 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.014 | 0.002 | 0.1 | The radius of its trunk or stem at the ground. |

### `bamboo`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-bamboo.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 3`
5. wider: `seed 1`, `spread 2.7`
6. younger: `seed 1`, `age 3`

Bamboo: a clump of jointed canes, bare below and leafy above, that lean a little under their own weight.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 5 | 0.3 | 20 | How tall it stands. |
| `spread` | 1.8 | 0.1 | 8 | How wide it reaches. |
| `age` | 5 | 1 | 6 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.035 | 0.003 | 0.15 | The radius of its trunk or stem at the ground. |

### `boxwood`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-boxwood.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.54`
5. wider: `seed 1`, `spread 1.5`
6. younger: `seed 1`, `age 2`

Boxwood: a small-leaved evergreen kept as a tight ball, dense to the ground. The bush of formal gardens and doorsteps.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.9 | 0.1 | 4 | How tall it stands. |
| `spread` | 1 | 0.1 | 5 | How wide it reaches. |
| `age` | 4 | 2 | 5 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.02 | 0.003 | 0.2 | The radius of its trunk or stem at the ground. |

### `lavender`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-lavender.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.36`
5. wider: `seed 1`, `spread 1.05`
6. younger: `seed 1`, `age 13`

Lavender: a grey-green mound of narrow leaves, with a violet flower spike held above it on every stalk.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.6 | 0.08 | 1.5 | How tall it stands. |
| `spread` | 0.7 | 0.08 | 2 | How wide it reaches. |
| `age` | 21 | 6 | 40 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.005 | 0.001 | 0.03 | The radius of its trunk or stem at the ground. |

### `hydrangea`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-hydrangea.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.72`
5. wider: `seed 1`, `spread 2.25`
6. younger: `seed 1`, `age 2`

Hydrangea: a rounded shrub of big toothed leaves, with a ball of small flowers at the end of every stem.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 1.2 | 0.15 | 3 | How tall it stands. |
| `spread` | 1.5 | 0.15 | 4 | How wide it reaches. |
| `age` | 3 | 1 | 4 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.016 | 0.003 | 0.1 | The radius of its trunk or stem at the ground. |

### `fern`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-fern.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.42`
5. wider: `seed 1`, `spread 1.95`
6. younger: `seed 1`, `age 7`

A fern: fronds from one crown that arch over, each a rib with leaflets down both sides, shortening to its tip.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.7 | 0.08 | 3 | How tall it stands. |
| `spread` | 1.3 | 0.1 | 5 | How wide it reaches. |
| `age` | 11 | 4 | 16 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.006 | 0.001 | 0.04 | The radius of its trunk or stem at the ground. |

### `agave`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-agave.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.48`
5. wider: `seed 1`, `spread 1.95`
6. younger: `seed 1`, `age 16`

An agave: a rosette of thick, stiff, blue-grey blades from the ground, the outer ones lying low and the inner ones upright.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 0.8 | 0.08 | 3 | How tall it stands. |
| `spread` | 1.3 | 0.1 | 5 | How wide it reaches. |
| `age` | 26 | 8 | 40 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.14 | 0.01 | 0.6 | The radius of its trunk or stem at the ground. |

### `rose`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-rose.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.66`
5. wider: `seed 1`, `spread 1.65`
6. younger: `seed 1`, `age 2`

A rose bush: arching canes in leaf from the ground, forking as they go, with a full flower at the end of each.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 1.1 | 0.15 | 3 | How tall it stands. |
| `spread` | 1.1 | 0.15 | 4 | How wide it reaches. |
| `age` | 3 | 1 | 5 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.012 | 0.002 | 0.08 | The radius of its trunk or stem at the ground. |

### `fountain`

![seed 1, seed 2, seed 3, shorter, wider, younger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/plant-fountain.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. shorter: `seed 1`, `height 0.66`
5. wider: `seed 1`, `spread 1.8`
6. younger: `seed 1`, `age 22`

Fountain grass: a tall tuft of fine blades that arch over like a fountain, with soft buff plumes held on stalks above it.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `height` | 1.1 | 0.1 | 3 | How tall it stands. |
| `spread` | 1.2 | 0.1 | 4 | How wide it reaches. |
| `age` | 36 | 9 | 45 | How far it has grown: more steps of growth, and so more boughs, fronds, canes or blades. |
| `thickness` | 0.009 | 0.002 | 0.05 | The radius of its trunk or stem at the ground. |

## Parts

Each part is a node of its own, and a plant puts one at every mark of its skeleton. Sizes are in scene units.

### `geo:leaf`

![strap, sword, lance, ovate, heart, round](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/part-leaf-1.jpg)

Left to right:

1. strap: `shape "strap"`, `width 0.14`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
2. sword: `shape "sword"`, `width 0.14`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
3. lance: `shape "lance"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
4. ovate: `shape "ovate"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
5. heart: `shape "heart"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
6. round: `shape "round"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`

![needle, spoon, lobed, with veins from one point, toothed, with veins off the midrib, with holes between the veins](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/part-leaf-2.jpg)

Left to right:

1. needle: `shape "needle"`, `width 0.14`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
2. spoon: `shape "spoon"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
3. lobed, with veins from one point: `shape "round"`, `width 0.9`, `lobes 5`, `lobeDepth 0.5`, `veins 5`, `venation "palmate"`, `arch 8`, `detail "image"`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
4. toothed, with veins off the midrib: `shape "ovate"`, `width 0.5`, `teeth 14`, `veins 7`, `arch 8`, `detail "image"`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
5. with holes between the veins: `shape "heart"`, `width 0.8`, `holes 0.7`, `veins 6`, `arch 8`, `detail "image"`, `color "#2f6b3a"`, `tipColor "#3f7a34"`

One leaf: a blade of a given shape along a midrib, arched, folded and twisted, with lobes, teeth, a wavy edge, veins and holes. As a mesh the blade is built; as an image it is a short strip with the leaf drawn on it.

| Numbers | |
| --- | --- |
| As it comes | `length` 1, `width` 0.25, `arch` 30, `fold` 0.2, `twist` 0, `segments` 5, `stalk` 0, `shade` 1, `lobes` 0, `lobeDepth` 0.5, `wave` 0, `veins` 0, `teeth` 0, `toothDepth` 0.15, `holes` 0, `resolution` 128, `baseTaper` 0.6, `tipTaper` 1 |
| `shape` | `strap`, `sword`, `lance`, `ovate`, `heart`, `round`, `needle`, `spoon` |
| `venation` | `pinnate`, `palmate`, `parallel`, `open`, `none` |
| `detail` | `mesh`, `image` |
| Colours | `color`, `tipColor`, `ribColor`, `edgeColor`, `veinColor` |

### `geo:flower`

![as it comes, tipped with pink, eight narrow petals in two rings, a cup, hardly open, wide open and curled back](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/part-flower.jpg)

Left to right:

1. as it comes, tipped with pink: `tipColor "#e6a8bf"`, `centerColor "#d9a441"`
2. eight narrow petals in two rings: `petals 8`, `layers 2`, `width 0.03`, `color "#e9c9d8"`, `tipColor "#c9698a"`, `centerColor "#d9a441"`
3. a cup, hardly open: `petals 6`, `open 25`, `curl 5`, `width 0.07`, `shape "ovate"`, `color "#d94f3a"`, `tipColor "#e9a23a"`, `centerColor "#3a2c20"`
4. wide open and curled back: `petals 5`, `open 95`, `curl 60`, `shape "heart"`, `width 0.08`, `color "#f2e9a0"`, `tipColor "#e9c23a"`, `centerColor "#8a5a2a"`

One flower at the end of a stem: petals in one or more rings round a centre, opened and curled by so much.

| Numbers | |
| --- | --- |
| As it comes | `petals` 5, `length` 0.1, `width` 0.05, `open` 65, `curl` 25, `layers` 1, `center` 0.02, `fold` 0.15, `shade` 1 |
| `shape` | `strap`, `sword`, `lance`, `ovate`, `heart`, `round`, `needle`, `spoon` |
| Colours | `color`, `tipColor`, `edgeColor`, `centerColor` |

### `geo:fruit`

![as it comes, long, flat](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/part-fruit.jpg)

Left to right:

1. as it comes: `color "#e08a2a"`
2. long: `length 1.7`, `color "#e9d23a"`, `tipColor "#9aa83a"`
3. flat: `length 0.7`, `size 0.1`, `color "#b5332a"`

One fruit hanging from a stalk: round, or longer than it is wide.

| Numbers | |
| --- | --- |
| As it comes | `size` 0.08, `length` 1, `stalk` 0.02, `shade` 1, `sides` 8 |
| Colours | `color`, `tipColor` |

**Bark** (`pattern` of `geo:tube`, and `stems.pattern` of a plant's definition): `furrowed`, `plates`, `bands`, `smooth`.

**Crown shapes** (`skeleton.crown.shape` of a plant's definition, for a crown grown by competing for space): `round`, `dome`, `cone`, `column`, `vase`, `weeping`.

## A plant of your own

A kind is a **definition**: the numbers that can be set, a skeleton of stems that branch, and what grows at its marks. `definition` on `geo:plant` gives one in the scene in place of a `kind`, and `params` sets any of its numbers that are not `height`, `spread`, `age` or `thickness`:

    node /geo/reed geo:plant
    set definition {"params": {"height": {"default": 1.2, "min": 0.2, "max": 4}, "lean": 12}, "derive": {"leaf": "height*0.5"}, "skeleton": {"axiom": "^(90)[&(${lean})S]/(120)[&(${lean})S]/(120)[&(${lean})S]", "rules": ["S = !(0.012)F(${height})L"], "generations": 1, "angle": 25, "step": 1}, "stems": {"radius": 1, "sides": 5, "color": "#6a7a3a"}, "leaves": {"L": {"length": "leaf", "width": "leaf*0.08", "shape": "lance", "color": "#5d8a34"}}, "fit": false}
    set params {"lean": 20}
    set seed 3

[The specification](../SPEC.md#plants) says what each part of a definition means. A program that reads scenes adds definitions by name, and they are then kinds like the ones above: `plants(contexts, { kinds: { reed: { ... } } })`. [Digital assets](../assets.md) says how kinds and definitions work across every package.

Two more nodes are what a plant is made with, for a plant put together by hand. `geo:tube` wraps a tube round each curve of its `paths`, at `radius`, with `sides` sides; `bark` (0 to 1) cuts furrows that deep and `ridges` is how many run round the stem, in `barkColor`. `geo:stamp` makes a node of `type` at every point: `props` are the settings every copy shares, `bind` takes a setting from each point, and `orient` is how each copy is turned.

    node /geo/shoots geo:lsystem
    set axiom "^(90)!(0.06)A(6)"
    set rules ["A(n) ? n > 0 = F(0.45)!(n*0.008)[+(48)F(0.3)K(n)]/(137.5)A(n-1)"]
    set generations 7
    set marks K
    set seed 1
    node /geo/wood geo:tube
    connect /geo/shoots/polylines /geo/wood/paths
    node /geo/foliage geo:stamp
    set type geo:leaf
    set bind {"length": {"from": "value", "scale": 0.16, "offset": 0.3}}
    connect /geo/shoots/points /geo/foliage/points

## Planting that covers ground

A lawn, a hedge and a bed are each one node. What repeats in them (a tuft of grass, a spray of leaves, a plant) is
made a few times and drawn at every place it stands, so a lawn of a hundred thousand triangles is stored as a
few hundred; and from further off than `far` only the ground or the body under it is drawn.

![a garden](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/planting-garden.jpg)

That garden is a lawn, a hedge round three sides of it, two beds and a tree:

    node /geo/lawn geo:lawn
    set kind lawn
    set width 12
    set depth 8
    add geo
    name lawn
    connect /geo/lawn/geometry /obj/lawn/geometry

    node /geo/hedge geo:hedge
    set kind box
    set path [[-6.4, 4.2], [-6.4, -4.4], [6.4, -4.4], [6.4, 4.2]]
    add geo
    name hedge
    connect /geo/hedge/geometry /obj/hedge/geometry

    node /geo/roses geo:bed
    set kind roses
    set outline [[3.2, 0.2], [5.6, 0.2], [5.6, 3.4], [4.4, 3.8], [3.2, 3]]
    add geo
    name roses
    connect /geo/roses/geometry /obj/roses/geometry

A bush on its own is a plant (`boxwood`, `lavender`, `hydrangea`, `rose`, `fern`, `agave`, `fountain`, `shrub`),
and many of one are `geo:copy` with `instances "on"`: the plant once, drawn at every point.

### `geo:lawn`

![lawn, rough, meadow, dry, clover](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/planting-lawn.jpg)

Left to right:

1. lawn: `kind "lawn"`, `width 3`, `depth 3`
2. rough: `kind "rough"`, `width 3`, `depth 3`
3. meadow: `kind "meadow"`, `width 3`, `depth 3`
4. dry: `kind "dry"`, `width 3`, `depth 3`
5. clover: `kind "clover"`, `width 3`, `depth 3`

Ground under grass. The ground is one sheet; the grass is four tufts, each drawn at thousands of places. A lawn that would be more than 60,000 tufts is thinned to that many.

| Kind | What it is | It sets | Stored | Drawn |
| --- | --- | --- | ---: | ---: |
| `lawn` | A mown lawn: short, even grass, cut in stripes that lie one way and then the other. | `height` 0.06, `density` 36, `blades` 5, `stripes` 0.9, `flowers` 0, `color` #3f7f2e, `tipColor` #74a640, `ground` #3d7230, `flowerColor` #f4f0e0 | 128 | 9,728 |
| `rough` | Rough grass: left to grow a hand high, uneven, a little paler at the tips. | `height` 0.16, `density` 26, `blades` 7, `stripes` 0, `flowers` 0, `color` #427a2e, `tipColor` #8fa848, `ground` #3f6a2e, `flowerColor` #f4f0e0 | 170 | 9,536 |
| `meadow` | A meadow: long grass that leans, with flowers standing in it. | `height` 0.42, `density` 14, `blades` 9, `stripes` 0, `flowers` 1.6, `color` #4f8232, `tipColor` #a8b050, `ground` #46682e, `flowerColor` #f2d640 | 246 | 6,894 |
| `dry` | Dry grass: the gold of a hillside late in summer, thin and tall over pale ground. | `height` 0.3, `density` 12, `blades` 7, `stripes` 0, `flowers` 0, `color` #a8964e, `tipColor` #dcc888, `ground` #8f7d4c, `flowerColor` #f4f0e0 | 170 | 4,622 |
| `clover` | A clover lawn: low and dense, a deeper green, dotted with white flowers. | `height` 0.05, `density` 40, `blades` 6, `stripes` 0, `flowers` 5, `color` #2f7234, `tipColor` #4f9440, `ground` #2f6630, `flowerColor` #f6f4ea | 174 | 13,656 |

Stored and drawn are triangles, for the one pictured.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `kind` | `lawn` | `lawn`, `rough`, `meadow`, `dry`, `clover`. |
| `width` | 10 | How wide the ground is, along x, about the origin. |
| `depth` | 10 | How deep, along z. |
| `height` | the kind's | How tall the grass stands. |
| `density` | the kind's | Tufts to a square unit of ground. 0: bare ground. |
| `blades` | the kind's | Blades in a tuft. |
| `stripes` | the kind's | The width of each mown stripe, on a rectangle. 0: none. |
| `flowers` | the kind's | Flowers to a square unit. 0: none. |
| `far` | 60 | From further off than this only the ground is drawn. 0: the grass always. |
| `seed` | 0 | Another scattering. |
| `outline` | | A list of corners, each `[x, z]`: ground of any shape, in place of `width` and `depth`. |
| `color`, `tipColor`, `ground`, `flowerColor` | the kind's | Colours, such as `"#3f7a2c"`. |

### `geo:hedge`

![box, low, round, tall, loose](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/planting-hedge.jpg)

Left to right:

1. box: `kind "box"`, `length 3`
2. low: `kind "low"`, `length 3`
3. round: `kind "round"`, `length 3`
4. tall: `kind "tall"`, `length 3`
5. loose: `kind "loose"`, `length 3`

A hedge along a path. Its body is one mesh that swells and dips; its leaves are three sprays, each drawn all over it.

| Kind | What it is | It sets | Stored | Drawn |
| --- | --- | --- | ---: | ---: |
| `box` | A clipped box hedge: square shoulders and a flat top, dense and dark. | `height` 1.1, `width` 0.6, `round` 0.15, `bumps` 0.03, `leaf` 0.045, `leaves` 90, `color` #27552a, `tipColor` #4f8a38 | 302 | 12,206 |
| `low` | A low edging hedge, knee high, to run round a bed or along a path. | `height` 0.4, `width` 0.35, `round` 0.4, `bumps` 0.04, `leaf` 0.035, `leaves` 110, `color` #2a5a2a, `tipColor` #5a9438 | 380 | 6,108 |
| `round` | A hedge clipped to a rounded top, a little wider at its foot. | `height` 1.3, `width` 0.9, `round` 1, `bumps` 0.05, `leaf` 0.05, `leaves` 80, `color` #2c5f2c, `tipColor` #5f9a3c | 218 | 12,218 |
| `tall` | A tall screen hedge, above head height, to close a garden from the street. | `height` 2.2, `width` 0.8, `round` 0.25, `bumps` 0.05, `leaf` 0.06, `leaves` 60, `color` #2a5a30, `tipColor` #5a9040 | 330 | 15,178 |
| `loose` | An unclipped hedge: shrubs grown into each other, swelling and dipping along its length. | `height` 1.5, `width` 1.2, `round` 0.8, `bumps` 0.22, `leaf` 0.07, `leaves` 55, `color` #336a2c, `tipColor` #74a644 | 206 | 10,894 |

Stored and drawn are triangles, for the one pictured.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `kind` | `box` | `box`, `low`, `round`, `tall`, `loose`. |
| `length` | 6 | How long it is, along x, about the origin. |
| `height` | the kind's | How tall. |
| `width` | the kind's | How wide. |
| `round` | the kind's | How far its top edges are rounded off, from 0 (square) to 1. |
| `bumps` | the kind's | How far its surface swells and dips, as a share of its width. |
| `leaf` | the kind's | How long each leaf is. |
| `leaves` | the kind's | Sprays of leaves to a square unit of its surface. 0: none. |
| `far` | 40 | From further off than this only its body is drawn. 0: its leaves always. |
| `seed` | 0 | Another shape and scattering. |
| `path` | | A list of places, each `[x, z]`, in place of `length`: the hedge runs through them, keeping its width round corners. A path that ends where it began is a ring. |
| `color`, `tipColor` | the kind's | Colours, such as `"#3f7a2c"`. |

### `geo:bed`

![border, roses, shade, dry, flowers](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/plants/planting-bed.jpg)

Left to right:

1. border: `kind "border"`, `width 3`, `depth 2`
2. roses: `kind "roses"`, `width 3`, `depth 2`
3. shade: `kind "shade"`, `width 3`, `depth 2`
4. dry: `kind "dry"`, `width 3`, `depth 2`
5. flowers: `kind "flowers"`, `width 3`, `depth 2`

A planted bed: soil, an edging, and plants. Each kind of plant is grown a few times over and each is drawn wherever one stands. It also gives `points`: where each plant is, and its kind.

| Kind | What it is | It sets | Stored | Drawn |
| --- | --- | --- | ---: | ---: |
| `border` | A garden border: lavender with balls of boxwood among it, in dark mulch behind a stone edge. | plants `lavender` ×3, `boxwood`, `spacing` 0.75, `edge` 0.1, `soil` #3a2c20, `edgeColor` #a8a398 | 58,154 | 118,244 |
| `roses` | A rose bed: bushes in rows of bare soil, edged in brick. | plants `rose`, `spacing` 1, `edge` 0.1, `soil` #4a3626, `edgeColor` #8f4a38 | 25,506 | 63,726 |
| `shade` | A shady bed: ferns under hydrangeas, in leaf mould. | plants `fern` ×2, `hydrangea`, `spacing` 1, `edge` 0, `soil` #33281c, `edgeColor` #6a5a48 | 9,010 | 22,522 |
| `dry` | A dry garden: agaves and fountain grass standing apart in gravel, behind a steel edge. | plants `agave`, `fountain`, `spacing` 1.2, `edge` 0.06, `soil` #b0a48a, `edgeColor` #5a4a3c | 5,174 | 5,174 |
| `flowers` | A flower bed: flowers close together with tufts of grass between, in dark soil. | plants `flower` ×3, `grass`, `spacing` 0.5, `edge` 0.08, `soil` #3a2a1e, `edgeColor` #a8a398 | 11,978 | 85,994 |

Stored and drawn are triangles, for the one pictured.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `kind` | `border` | `border`, `roses`, `shade`, `dry`, `flowers`. |
| `width` | 4 | How wide the bed is, along x, about the origin. |
| `depth` | 1.5 | How deep, along z. |
| `spacing` | the kind's | How far apart its plants stand. |
| `edge` | the kind's | How high the edging round it stands. 0: none. |
| `sorts` | 2 | How many different plants of each kind are grown, from 1 to 8. Each is drawn at every place one of it stands. |
| `far` | 0 | From further off than this only the soil and edging are drawn. 0: the plants always. |
| `seed` | 0 | Another planting. |
| `outline` | | A list of corners, each `[x, z]`: a bed of any shape, in place of `width` and `depth`. |
| `plants` | | A list, in place of the kind's own: each a kind of plant, or `{ "kind", "share", "props" }` with how much of the bed is its and settings for its `geo:plant`. |
| `detail` | | `mesh` or `image`, for every plant in it. |
| `soil`, `edgeColor` | the kind's | Colours, such as `"#3f7a2c"`. |

## How heavy each kind is

Triangles for seed 1. With `detail "image"` each leaf is a short strip with the leaf drawn on it, and bark is
drawn on the stem.

| Kind | `detail "mesh"` | `detail "image"` |
| --- | ---: | ---: |
| `tree` | 91,360 | 17,850 |
| `oak` | 90,237 | 59,839 |
| `conifer` | 25,592 | 16,768 |
| `palm` | 11,548 | 6,908 |
| `shrub` | 10,175 | 5,575 |
| `willow` | 38,756 | 25,788 |
| `blossom` | 111,181 | 105,223 |
| `citrus` | 36,878 | 20,510 |
| `flower` | 4,536 | 4,136 |
| `grass` | 1,440 | 720 |
| `tropical` | 3,392 | 480 |
| `bamboo` | 10,670 | 6,710 |
| `boxwood` | 17,046 | 9,198 |
| `lavender` | 12,018 | 7,098 |
| `hydrangea` | 19,428 | 10,884 |
| `fern` | 4,504 | 2,816 |
| `agave` | 1,728 | 432 |
| `rose` | 12,740 | 11,660 |
| `fountain` | 1,692 | 924 |
