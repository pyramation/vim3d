# Parks

Everything here is made by `@vim3d/parks`: a playground and each thing in it, a fountain, a monument, steps and a paved
square, each one node. Nothing is a stored model: each is built from a kind and a few numbers when the scene is read, and
any number, choice or colour can be set.

This page is written by `packages/parks/scripts/catalog.mjs` from the package's own data. Lengths are in scene units,
which are metres. Everything stands on the ground, at y = 0.

- [A playground in three lines](#a-playground-in-three-lines)
- [Play](#play): [`geo:playground`](#geoplayground), [`geo:swings`](#geoswings), [`geo:slide`](#geoslide), [`geo:climber`](#geoclimber)
- [Squares](#squares): [`geo:fountain`](#geofountain), [`geo:monument`](#geomonument), [`geo:steps`](#geosteps), [`geo:plaza`](#geoplaza)
- [Swinging](#swinging), [water with a look of its own](#water-with-a-look-of-its-own), [a kind of your own](#a-kind-of-your-own)

## A playground in three lines

    node /geo/play geo:playground
    set kind neighbourhood
    add geo
    name play
    connect /geo/play/geometry /obj/play/geometry

`set seed 3` sets the same things out another way; `set climbers 2` adds another thing to climb. Everything a
playground stands in itself is a node of its own below, to put where you want it.

## Play

### `geo:playground`

![neighbourhood](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/playground-neighbourhood.jpg)

![pocket](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/playground-pocket.jpg)

![adventure](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/playground-adventure.jpg)

A playground on the ground about the origin, its gate in the middle of its front, toward +z. What stands in it is each one of the nodes below.

| Kind | What it is | `width` | `depth` | `swings` | `slides` | `climbers` | `pods` | `fence` | `gate` | `seed` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `neighbourhood` | A playground for a block: swings, a slide, something to climb and a few stepping pods. | 22 | 15 | 1 | 1 | 1 | 5 | 1 | 1.6 | 0 |
| `pocket` | A small playground in a corner of a park: swings and a slide. | 12 | 9 | 1 | 1 | 0 | 3 | 1 | 1.4 | 0 |
| `adventure` | A large playground with two of everything and room to run. | 34 | 22 | 2 | 2 | 3 | 9 | 1.1 | 2.4 | 0 |

`width`: From side to side, along x. `depth`: From back to front, along z. The gate is in the front. `swings`: How many sets of swings. `slides`: How many slides. `climbers`: How many things to climb. `pods`: How many stepping pods are scattered along the front. `fence`: How high the fence round it is. 0: none. `gate`: How wide the gate is. `seed`: Another order and another setting out of what is in it.

`surface` is one of `rubber`, `sand`, `bark`.

Each is the first of these unless the kind has its own: `adventure` surface `bark`.

Colours: `floor` #758660, `track` #728f9e, `podColor` #c7b996, `color` #bac2bf, `fenceColor` #626763.

### `geo:swings`

![pair, row, tot](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/swings.jpg)

Swings, the beam along x and the seats swinging toward +z.

| Kind | What it is | `seats` | `height` | `bay` | `swing` |
| --- | --- | ---: | ---: | ---: | ---: |
| `pair` | Two swings on a steel frame, as in most playgrounds. | 2 | 2.4 | 1.5 | 0 |
| `row` | A long frame of four swings, with a frame in the middle too. | 4 | 2.5 | 1.5 | 0 |
| `tot` | A low frame of two bucket seats for small children. | 2 | 1.9 | 1.3 | 0 |

`seats`: How many swings hang from it. `height`: How high the beam is. `bay`: How much of the beam each swing has. `swing`: How far the seats have swung, in degrees forward of straight down. An expression drives it: `expr /geo/swings/swing "sin($T * 2.4) * 30"`.

`seat` is one of `belt`, `bucket`.

Each is the first of these unless the kind has its own: `tot` seat `bucket`.

Colours: `color` #bac2bf, `seatColor` #2f3a44, `chain` #6d7478.

### `geo:slide`

![straight, wave, tot](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/slide.jpg)

A slide: its platform at the origin and its chute down toward +x.

| Kind | What it is | `height` | `length` | `width` | `bumps` |
| --- | --- | ---: | ---: | ---: | ---: |
| `straight` | A straight slide from a platform, with a ladder behind. | 1.8 | 3.4 | 0.6 | 0 |
| `wave` | A long slide with a bump halfway down. | 2.2 | 4.6 | 0.6 | 1 |
| `tot` | A low, wide slide for small children. | 0.9 | 1.8 | 0.8 | 0 |

`height`: How high its platform is. `length`: How far the chute reaches from the platform, toward +x. `width`: How wide the chute is. `bumps`: How many rises the chute has on the way down.

Colours: `color` #bac2bf, `chute` #d8a03a, `deck` #aaa999.

### `geo:climber`

![dome, net, helix](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/climber.jpg)

Something to climb, standing about the origin.

| Kind | What it is | `radius` | `height` | `bars` | `rings` |
| --- | --- | ---: | ---: | ---: | ---: |
| `dome` | A dome of steel bars to climb over, open underneath. | 2 | 1.8 | 10 | 3 |
| `net` | A mast with a net of rope from its top to the ground all round. | 2.6 | 4.2 | 8 | 4 |
| `helix` | Two rails that wind upward round an open middle, with rungs between them. | 2.2 | 2.2 | 24 | 1 |

`radius`: How far it reaches from its middle. `height`: How high it is. `bars`: How many bars, ropes or rungs go round it. `rings`: How many rings of bars or rope it has between the ground and the top.

`form` is one of `dome`, `net`, `helix`.

Each is the first of these unless the kind has its own: `net` form `net`; `helix` form `helix`.

Colours: `color` #bac2bf, `net` #417185. `net` comes with `net` #c2452f.

## Squares

### `geo:fountain`

![basin, tiered, square](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/fountain.jpg)

A fountain about the origin.

| Kind | What it is | `radius` | `rim` | `wall` | `tiers` | `jets` | `spray` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `basin` | A round pool with a low rim to sit on and one jet in the middle. | 3.2 | 0.45 | 0.4 | 0 | 1 | 2.4 |
| `tiered` | A pool with a stem that carries two bowls, water falling from each to the next. | 2.6 | 0.5 | 0.35 | 2 | 1 | 0.6 |
| `square` | A square pool in a plaza, a row of jets along it. | 4 | 0.4 | 0.5 | 0 | 5 | 1.5 |

`radius`: From the middle to the outside of the rim; for a square pool, half its side. `rim`: How high the rim is. `wall`: How thick the rim is. `tiers`: How many bowls stand on a stem in the middle. 0: none. `jets`: How many jets of water rise from it. `spray`: How high the jets rise. 0: still water.

`plan` is one of `round`, `square`.

Each is the first of these unless the kind has its own: `square` plan `square`.

Colours: `color` #a8a195, `water` #3f7f95, `sprayColor` #dfeef2.

Besides `geometry` it gives `stone`: Its stone alone. `water`: Its water alone: the pool, what lies in the bowls and what rises and falls. Draw `stone` and `water` as two objects to give the water a look of its own.

### `geo:monument`

![statue, column, obelisk](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/monument.jpg)

A monument about the origin. Its figure faces +z.

| Kind | What it is | `height` | `base` | `width` | `steps` | `figure` |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `statue` | A bronze figure, larger than life, on a block of stone with steps round it. | 6 | 2.6 | 2.2 | 2 | 3 |
| `column` | A tall column on a stepped base, a figure at its top. | 24 | 3.4 | 4.2 | 3 | 3.4 |
| `obelisk` | A four-sided needle of stone that comes to a point, on a square base. | 16 | 2.2 | 2.6 | 2 | 0 |

`height`: From the ground to its top. `base`: How high the block it stands on is. `width`: How wide the base is. `steps`: How many steps go round the base. `figure`: How tall the figure is. 0: none.

`form` is one of `block`, `column`, `obelisk`. `pose` is one of `idle`, `wave`, `look-up`, `stroll`.

Each is the first of these unless the kind has its own: `column` form `column`; `obelisk` form `obelisk`.

Colours: `color` #aaa39b, `bronze` #343e35.

### `geo:steps`

![flight, terrace, ramp](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/steps.jpg)

Steps, their foot along x at the origin, climbing toward -z.

| Kind | What it is | `width` | `rise` | `steps` | `tread` |
| --- | --- | ---: | ---: | ---: | ---: |
| `flight` | A flight of steps up to a door or a terrace, a low wall each side. | 3 | 1.2 | 7 | 0.32 |
| `terrace` | Wide, shallow steps across the front of a plaza, to sit on as much as to climb. | 16 | 0.9 | 5 | 0.6 |
| `ramp` | A ramp beside steps, for wheels. | 1.6 | 0.9 | 1 | 10 |

`width`: From side to side. `rise`: How far up they go. `steps`: How many there are. 1: a ramp. `tread`: How deep each is, from front to back; for a ramp, its length.

`sides` is one of `walls`, `open`, `rails`.

Each is the first of these unless the kind has its own: `terrace` sides `open`; `ramp` sides `rails`.

Colours: `color` #b0a99c, `rail` #3b4144.

### `geo:plaza`

![square](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/plaza-square.jpg)

![court](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/plaza-court.jpg)

![terrace](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks/plaza-terrace.jpg)

A paved place on the ground about the origin.

| Kind | What it is | `width` | `depth` | `panel` | `band` | `border` | `raised` | `seed` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `square` | A paved square: panels of stone between darker bands, a border all round. | 30 | 24 | 3 | 0.25 | 0.6 | 0 | 0 |
| `court` | A court paved in two stones, like a chessboard. | 18 | 18 | 1.5 | 0 | 0.5 | 0 | 0 |
| `terrace` | A terrace raised above the ground, steps down across its whole front. | 30 | 16 | 2.4 | 0.2 | 0.5 | 0.9 | 0 |

`width`: From side to side, along x. `depth`: From back to front, along z. `panel`: How large a panel of its paving is, about: they are fitted evenly. `band`: How wide the band between panels is. `border`: How wide the border round it is. `raised`: How far above the ground it is. Raised, it has steps down across its front. `seed`: Another shading of its panels.

`paving` is one of `panels`, `checker`, `plain`.

Each is the first of these unless the kind has its own: `court` paving `checker`.

Colours: `color` #b9b2a4, `bandColor` #7d776c, `borderColor` #8f897d.

## Swinging

`swing` is how far the seats of a `geo:swings` have swung, in degrees. It is an input as well as a setting, so an
expression drives it through time:

    node /geo/swings geo:swings
    expr /geo/swings/swing "sin($T * 2.4) * 30"
    add geo
    name swings
    connect /geo/swings/geometry /obj/swings/geometry

## Water with a look of its own

A fountain gives its `stone` and its `water` apart as well as together, so a scene can draw them as two objects
and make the water shine:

    node /geo/fountain geo:fountain
    add geo
    name stone
    connect /geo/fountain/stone /obj/stone/geometry
    add geo
    name water
    roughness 0.08
    connect /geo/fountain/water /obj/water/geometry

## A kind of your own

A `definition` is a kind written in the scene: laid over the kind it is `from`, it says only what differs, as `numbers`, `choices` and `colors`. A setting of the node is laid over that in turn.

    node /geo/mine geo:monument
    set definition {"from": "column", "numbers": {"height": 40, "figure": 5}, "choices": {"pose": "wave"}, "colors": {"bronze": "#6b5a2e"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.
