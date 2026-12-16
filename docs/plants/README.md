# Plants: the catalogue

Everything `@vim3d/plants` grows by name: 12 kinds of plant, and the parts they are made of. Each is a node in a
scene.

This page is written by the package from its own data (`plantCatalog()`), so it lists what the code holds:
`node js/packages/plants/scripts/catalog.mjs` writes it again, and `--render` makes the pictures. How a plant
is grown, and how to write one of your own, is in the specification under [Plants](../SPEC-2.md#plants).

- [Kinds](#kinds): [`tree`](#tree), [`oak`](#oak), [`conifer`](#conifer), [`palm`](#palm), [`shrub`](#shrub), [`willow`](#willow), [`blossom`](#blossom), [`citrus`](#citrus), [`flower`](#flower), [`grass`](#grass), [`tropical`](#tropical), [`bamboo`](#bamboo)
- [Parts](#parts): [`geo:leaf`](#geoleaf), [`geo:flower`](#geoflower), [`geo:fruit`](#geofruit)
- [How heavy each kind is](#how-heavy-each-kind-is)

## Kinds

A kind is a skeleton, stems and leaves over a few numbers. The seed varies it: no two seeds grow the same plant.

    node /geo/tree geo:plant
    set kind oak
    set seed 7
    set height 10
    set detail image

### `tree`

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-tree.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-oak.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-conifer.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-palm.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-shrub.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-willow.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-blossom.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-citrus.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-flower.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-grass.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-tropical.jpg)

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

![seed 1, seed 2, seed 3, shorter, wider, younger](images/plant-bamboo.jpg)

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

## Parts

Each part is a node of its own, and a plant puts one at every mark of its skeleton. Sizes are in scene units.

### `geo:leaf`

![strap, sword, lance, ovate, heart, round](images/part-leaf-1.jpg)

Left to right:

1. strap: `shape "strap"`, `width 0.14`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
2. sword: `shape "sword"`, `width 0.14`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
3. lance: `shape "lance"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
4. ovate: `shape "ovate"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
5. heart: `shape "heart"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`
6. round: `shape "round"`, `width 0.5`, `arch 8`, `color "#3f7a34"`, `tipColor "#6f9a3c"`

![needle, spoon, lobed, with veins from one point, toothed, with veins off the midrib, with holes between the veins](images/part-leaf-2.jpg)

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

![as it comes, tipped with pink, eight narrow petals in two rings, a cup, hardly open, wide open and curled back](images/part-flower.jpg)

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

![as it comes, long, flat](images/part-fruit.jpg)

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
