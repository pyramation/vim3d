# Structures

Everything here is made by `@vim3d/structures`: a bridge or a viaduct is one node. Nothing is a stored model: each is
built from a kind and a few numbers when the scene is read, and any number, choice or colour can be set.

This page is written by `packages/structures/scripts/catalog.mjs` from the package's own data. Lengths are in scene
units, which are metres. A structure lies along x, centred on the origin, with the water or the ground at y = 0.

- [A bridge in three lines](#a-bridge-in-three-lines)
- [`geo:bridge`](#geobridge)
- [`geo:viaduct`](#geoviaduct)
- [Something on the deck](#something-on-the-deck), [from far off](#from-far-off), [a kind of your own](#a-kind-of-your-own)

## A bridge in three lines

    node /geo/bridge geo:bridge
    set kind suspension
    add geo
    name bridge
    connect /geo/bridge/geometry /obj/bridge/geometry

Change `set kind` for another bridge, or set any number below: `set span 900` is the same bridge over wider water,
with as many more hangers as it needs.

## `geo:bridge`

![suspension](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/bridge-suspension.jpg)

![grand](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/bridge-grand.jpg)

![footbridge](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/bridge-footbridge.jpg)

![a deck of truss, from beside a tower](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/bridge-deck.jpg)

A suspension bridge along x, the middle of its main span at the origin, the water at y = 0 and the top of its deck at `height`.

| Kind | What it is | `span` | `side` | `width` | `height` | `tower` | `clear` | `lanes` | `lane` | `walk` | `depth` | `leg` | `tiers` | `crossbars` | `cable` | `hanger` | `hangers` | `far` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `suspension` | A steel suspension bridge over a strait: a road of two lanes each way, a walkway each side. | 420 | 130 | 21 | 34 | 62 | 3 | 2 | 3.5 | 2.2 | 3.2 | 4.6 | 3 | 3 | 0.42 | 0.09 | 12 | 0 |
| `grand` | A great bridge at a harbour mouth: tall stepped towers, three lanes each way, painted red. | 760 | 210 | 27 | 60 | 132 | 4 | 3 | 3.5 | 3 | 7 | 7.5 | 4 | 4 | 0.9 | 0.14 | 15 | 0 |
| `footbridge` | A light bridge for people over a river or a road: no cars, a deck of boards. | 64 | 16 | 3.4 | 7 | 11 | 1.3 | 0 | 3.5 | 1.7 | 0.5 | 0.6 | 1 | 1 | 0.07 | 0.025 | 2.5 | 0 |

`span`: The main span, from tower to tower. `side`: Each side span, from a tower to the end of the bridge. 0: none. `width`: The deck from edge to edge: its lanes and its walkways. `height`: From the water, at y = 0, to the top of the deck. `tower`: How far the towers rise above the deck. `clear`: How far above the deck the cables hang at the middle of the main span. `lanes`: Lanes of road each way. 0: no road, and the whole deck is walkway. `lane`: How wide a lane is. `walk`: How wide each walkway is, at the least: the walkways take what the road leaves. `depth`: How deep the deck is, or its truss. `leg`: How wide a leg of a tower is at its foot. `tiers`: How many tiers a leg rises in, each a little narrower. `crossbars`: How many bars join the two legs of a tower above the deck. `cable`: How thick a main cable is. `hanger`: How thick a hanger is. `hangers`: How far apart the hangers are along the deck. `far`: From further off than this, the hangers, the posts of the railings and the lines on the road are not drawn. 0: everything, always.

`deck` is one of `girder`, `truss`. `ends` is one of `blocks`, `open`. `railing` is one of `bars`, `none`.

Each is the first of these unless the kind has its own: `grand` deck `truss`; `footbridge` ends `open`.

Colours: `color` #8f979c, `slab` #5b5f63, `road` #464344, `line` #e6dfcc, `center` #e0b34b, `paving` #a79587, `pier` #a8a39a. `grand` comes with `color` #b3452c and `pier` #8d8377. `footbridge` comes with `color` #e9e6df and `paving` #9a7b55 and `slab` #6f6a63.

Besides `geometry` it gives `lamps`: A place at the top of each leg of each tower, for a light.

## `geo:viaduct`

![road](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/viaduct-road.jpg)

![rail](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/viaduct-rail.jpg)

![arches](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/viaduct-arches.jpg)

![the tracks of a rail viaduct](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/structures/viaduct-top.jpg)

A viaduct along x, centred on the origin, the ground at y = 0 and the top of its deck at `height`.

| Kind | What it is | `length` | `width` | `height` | `piers` | `pier` | `depth` | `lanes` | `lane` | `tracks` | `far` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `road` | A concrete road viaduct on piers: a lane each way between low walls. | 120 | 10.5 | 9 | 24 | 1.6 | 1.3 | 1 | 3.5 | 0 | 0 |
| `rail` | A railway viaduct on piers: two tracks on a bed of stone. | 120 | 9.6 | 10.5 | 24 | 1.8 | 1.35 | 0 | 3.5 | 2 | 0 |
| `arches` | A viaduct of stone arches, a path along its top. | 120 | 6 | 14 | 15 | 2.4 | 1 | 0 | 3.5 | 0 | 0 |

`length`: From end to end. `width`: The deck from edge to edge. `height`: From the ground, at y = 0, to the top of the deck. `piers`: How far apart its piers are, about: they are set evenly along it. `pier`: How thick a pier is along the viaduct. `depth`: How deep the deck is. `lanes`: Lanes of road each way. 0: none. `lane`: How wide a lane is. `tracks`: Railway tracks. 0: none. With no lanes and no tracks it carries a path. `far`: From further off than this, sleepers, posts, lines and footings are not drawn. 0: everything, always.

`form` is one of `beams`, `arches`. `parapet` is one of `wall`, `bars`, `none`.

Each is the first of these unless the kind has its own: `rail` parapet `bars`; `arches` form `arches`.

Colours: `color` #b4b0a8, `road` #464344, `line` #e6dfcc, `center` #e0b34b, `paving` #9c958a, `ballast` #6e675f, `rail` #5a5550, `sleeper` #4a3f36. `arches` comes with `color` #a59a88 and `paving` #8f8676.

## Something on the deck

The top of a deck is at `height`, flat from end to end, so anything that stands on the ground stands on a deck when it
is moved up by that much. A car on the `suspension` bridge, in its right-hand lane:

    node /geo/car geo:car
    add geo
    name car
    position 40 34 3.6
    connect /geo/car/geometry /obj/car/geometry

With `lanes 0` and `walk 0` a bridge has a bare deck, to lay a `geo:road` of your own on.

## From far off

`far` is a distance. From further off than that, what is too fine to see is not drawn: hangers, the posts of
railings, lines on the road, sleepers. A `grand` bridge is about 17,000 triangles whole and 2,500 from far off.

    set far 1500

## A kind of your own

A `definition` is a kind written in the scene: laid over the kind it is `from`, it says only what differs, as `numbers`, `choices` and `colors`. A setting of the node is laid over that in turn.

    node /geo/mine geo:bridge
    set definition {"from": "suspension", "numbers": {"span": 240, "tower": 40, "crossbars": 2}, "choices": {"deck": "truss"}, "colors": {"color": "#2f5d50"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.
