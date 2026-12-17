# Streets

Everything here is made by `@vim3d/streets`: the ground between buildings. A whole street is one node; so is each
thing that stands in it. Nothing is a stored model: each is built from a few numbers when the scene is read, and a
street makes each of its parts once and draws it at every place it stands.

This page is written by `packages/streets/scripts/catalog.mjs` from the package's own data. Lengths are in
scene units, which are metres.

- [A street in three lines](#a-street-in-three-lines): [`residential`](#residential), [`main`](#main), [`avenue`](#avenue), [`bikeway`](#bikeway), [`transit`](#transit), [`cable`](#cable), [`streetcar`](#streetcar), [`alley`](#alley), [`path`](#path)
- [Changing a street](#changing-a-street), [a road by its lanes](#a-road-by-its-lanes), [lit lanterns](#lit-lanterns), [trees](#trees)
- [Where streets meet](#where-streets-meet): [`geo:junction`](#geojunction), [`geo:grid`](#geogrid)
- [The ground](#the-ground): [`geo:road`](#georoad), [`geo:curb`](#geocurb), [`geo:sidewalk`](#geosidewalk)
- [Paint, covers and wear](#paint-covers-and-wear): [`geo:line`](#geoline), [`geo:marking`](#geomarking), [`geo:cover`](#geocover), [`geo:patch`](#geopatch)
- [What stands in a street](#what-stands-in-a-street): [`geo:bench`](#geobench), [`geo:lamp`](#geolamp), [`geo:signal`](#geosignal), [`geo:bollard`](#geobollard), [`geo:bin`](#geobin), [`geo:hydrant`](#geohydrant), [`geo:bike-rack`](#geobike-rack), [`geo:planter`](#geoplanter), [`geo:meter`](#geometer), [`geo:sign`](#geosign), [`geo:mailbox`](#geomailbox), [`geo:tree-grate`](#geotree-grate), [`geo:shelter`](#geoshelter), [`geo:pole`](#geopole), [`geo:cone`](#geocone), [`geo:barrier`](#geobarrier), [`geo:newsbox`](#geonewsbox)
- [A kind of your own](#a-kind-of-your-own), [cars, motorcycles and trams](#cars-motorcycles-and-trams), [people](#people)

## A street in three lines

    node /geo/street geo:street
    set kind main
    set length 90
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry

The street runs along x with the middle of its road at z = 0.

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `kind` | `residential` | `residential`, `main`, `avenue`, `bikeway`, `transit`, `cable`, `streetcar`, `alley`, `path`, or `definition` for a street of your own. |
| `length` | 60 | How long it is. |
| `trees` | the kind's own | How far apart its tree pits are. 0: none. |
| `road`, `walk` | | Settings for its [`geo:road`](#georoad) and for the [`geo:sidewalk`](#geosidewalk) each side, laid over the kind's own. |
| `furniture` | | A list to stand along it in place of the kind's own. |
| `far` | 0 | From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always. |
| `cars`, `traffic`, `people` | the kind's own | From 0 to 1: how many of the spaces along its curbs have a car in them, how busy its lanes are, and how many people are on its sidewalks. |
| `time` | 0 | How many seconds have gone by. Those who walk have walked on, in step, and what drives has driven on, each along the street and round again from its other end. An expression drives it: `expr /geo/street/time "$T"`. The street itself is built once; only its people and cars are placed again at each frame. |
| `seed` | 0 | Another shading of the paving, and other cars and people. |

It gives `geometry`, and three more things: `lanterns`, the lit part of every lamp and signal; `trees`, a place
for a tree in every pit; and `lamps`, where every light is.

### `residential`

![residential](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-residential.jpg)

A street of houses: two lanes with cars parked each side, a sidewalk with a tree every few houses, an old lamp now and then, and poles along one side with their wires overhead.

Road: `width` 11, `lanes` 2, `parking` 2.2, `centre` none, `covers` 45, `drains` 45, `wear` 0.35. Sidewalk: `width` 3, `pits` 9, `paving` scored. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | lantern | 27 | 4.5 | alternate | 0.55 | road |
| `geo:hydrant` |  | 90 | 22 | right | 0.6 | road |
| `geo:sign` | stop | once | 1.3 | right | 0.5 | traffic |
| `geo:pole` | wood | 30 | 15 | left | 0.45 | road |
| `geo:sign` | name | once | 0.8 | left | 0.5 | road |

At 90 long it stands 40 things. It is made as 27,794 triangles, which draw as 48,710.

### `main`

![main](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-main.jpg)

A shopping street: wide sidewalks with a tree in a grate every few steps, lamps, benches, bins, meters and racks for bicycles, and a crossing at each end.

Road: `width` 14, `lanes` 2, `parking` 2.4, `centre` double, `crosswalks` both, `crossing` ladder, `stops` both, `covers` 35, `drains` 30, `wear` 0.2. Sidewalk: `width` 4.5, `pits` 8, `paving` scored. A grate in every tree pit.

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | twin | 16 | 8 | both | 0.5 | along |
| `geo:meter` | double | 12 | 13 | both | 0.45 | walk |
| `geo:bench` | park | 24 | 14.6 | both | 0.95 | walk |
| `geo:bin` | drum | 32 | 17 | both | 0.6 | walk |
| `geo:bike-rack` | hoop | 40 | 26 | both | 1.2 | along |
| `geo:mailbox` |  | 120 | 30.5 | right | 0.7 | walk |
| `geo:hydrant` |  | 90 | 21.5 | left | 0.6 | road |
| `geo:sign` | panel | 36 | 10 | both | 0.45 | traffic |
| `geo:newsbox` | rack | 70 | 19.5 | both | 0.75 | walk |
| `geo:signal` | mast | once | 0.9 | both | 0.6 | road |
| `geo:signal` | walk | once | 2.2 | both | 0.5 | along |

At 90 long it stands 123 things. It is made as 37,624 triangles, which draw as 90,644.

### `avenue`

![avenue](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-avenue.jpg)

An avenue: two lanes each way and parking, with a planted island down the middle and tall lights reaching over the road.

Road: `width` 21, `lanes` 4, `parking` 2.4, `centre` none, `covers` 40, `drains` 40, `wear` 0.15. Sidewalk: `width` 4, `pits` 10. An island 2.6 wide down the middle. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | cobra | 30 | 14 | middle |  | road |
| `geo:lamp` | acorn | 20 | 5 | both | 0.55 | road |
| `geo:bench` | modern | 40 | 16 | both | 0.9 | walk |
| `geo:bin` | box | 40 | 18.5 | both | 0.6 | walk |
| `geo:hydrant` |  | 100 | 33 | right | 0.6 | road |
| `geo:sign` | speed | 120 | 24 | both | 0.5 | traffic |

At 90 long it stands 67 things. It is made as 36,548 triangles, which draw as 69,674.

### `bikeway`

![bikeway](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-bikeway.jpg)

A street made over for bicycles: a green lane along each curb, kept from the traffic by a low curb and a row of parked cars, with racks to lock up at and a crossing at each end.

Road: `kind` protected, `crosswalks` both, `stops` both, `covers` 40, `drains` 30, `wear` 0.15. Sidewalk: `width` 3.5, `pits` 9, `paving` scored. A grate in every tree pit.

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | modern | 24 | 9 | both | 0.5 | road |
| `geo:bike-rack` | hoop | 27 | 14 | both | 1.1 | along |
| `geo:bin` | slatted | 36 | 20.5 | both | 0.6 | walk |
| `geo:bench` | modern | 36 | 23.5 | both | 0.9 | walk |
| `geo:sign` | panel | 45 | 5 | both | 0.45 | traffic |
| `geo:signal` | post | once | 0.9 | both | 0.6 | road |

At 90 long it stands 84 things. It is made as 35,298 triangles, which draw as 67,172.

### `transit`

![transit](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-transit.jpg)

A street that buses run down: a red lane for them each way beside the traffic, dark paving, tall lights, and a shelter and a sign at each stop.

Road: `kind` transit, `crosswalks` both, `crossing` ladder, `stops` both, `covers` 35, `drains` 30, `wear` 0.25. Sidewalk: `width` 4, `pits` 10, `paving` tinted. A grate in every tree pit.

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | cobra | 30 | 12 | both | 0.5 | road |
| `geo:shelter` | glass | 60 | 26 | both | 2.6 | road |
| `geo:sign` | bus | 60 | 29.5 | both | 0.45 | traffic |
| `geo:bin` | box | 60 | 24 | both | 0.6 | walk |
| `geo:hydrant` |  | 90 | 37 | right | 0.6 | road |
| `geo:signal` | mast | once | 0.9 | both | 0.6 | road |
| `geo:signal` | walk | once | 2.2 | both | 0.5 | along |

At 90 long it stands 78 things. It is made as 35,580 triangles, which draw as 65,452.

### `cable`

![cable](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-cable.jpg)

A street a cable car climbs: its rails and slot in the two lanes, cars parked each side, old lamps, and a stop marked by a sign.

Road: `kind` cable, `covers` 40, `drains` 40, `wear` 0.3. Sidewalk: `width` 3.2, `pits` 12, `paving` scored. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | acorn | 24 | 6 | alternate | 0.55 | road |
| `geo:sign` | bus | 80 | 9 | both | 0.45 | traffic |
| `geo:hydrant` |  | 90 | 26 | right | 0.6 | road |
| `geo:sign` | stop | once | 1.3 | right | 0.5 | traffic |

At 90 long it stands 49 things. It is made as 33,680 triangles, which draw as 58,518.

### `streetcar`

![streetcar](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-streetcar.jpg)

A wide street with streetcar tracks down its middle lanes, a lane of traffic and parked cars outside them, and a shelter at each stop.

Road: `kind` streetcar, `crosswalks` both, `crossing` ladder, `stops` both, `covers` 35, `drains` 30, `wear` 0.2. Sidewalk: `width` 4, `pits` 10, `paving` scored. A grate in every tree pit.

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | twin | 24 | 10 | both | 0.5 | along |
| `geo:shelter` | classic | 70 | 30 | both | 2.4 | road |
| `geo:bin` | drum | 35 | 20 | both | 0.6 | walk |
| `geo:newsbox` | box | 70 | 34.5 | both | 0.75 | walk |
| `geo:signal` | mast | once | 0.9 | both | 0.6 | road |

At 90 long it stands 76 things. It is made as 36,062 triangles, which draw as 73,568.

### `alley`

![alley](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-alley.jpg)

An alley behind the houses: one narrow lane with no sidewalk, a bollard each side of its mouth, bins along one wall, and poles that carry cables and a light.

Road: `width` 5, `lanes` 1, `parking` 0, `line` 0, `color` #34363a, `covers` 25, `wear` 0.8. No sidewalk. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:bollard` | post | once | 0.6 | both | -0.35 | road |
| `geo:bin` | box | 14 | 7 | left | -0.4 | road |
| `geo:pole` | service | 30 | 15 | right | -0.2 | road |

At 90 long it stands 13 things. It is made as 3,268 triangles, which draw as 5,862.

### `path`

![path](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-path.jpg)

A path through a park: gravel, with a bench every so often on one side and the other, round lamps and a bin.

Road: `width` 2.4, `lanes` 1, `parking` 0, `line` 0, `color` #b3a384. No sidewalk. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:bench` | park | 18 | 6 | alternate | 0.5 | road |
| `geo:lamp` | globe | 22 | 11 | alternate | 0.35 | road |
| `geo:lamp` | path | 22 | 0.5 | alternate | 0.3 | road |
| `geo:bin` | slatted | 54 | 8 | right | 0.5 | road |

At 90 long it stands 23 things. It is made as 4,788 triangles, which draw as 12,626.

## Changing a street

A setting of the road or the sidewalk is laid over the kind's own:

    node /geo/street geo:street
    set kind residential
    set road {"width": 9, "parking": 0, "centre": "dashed"}
    set walk {"width": 4, "strip": 1.2, "drives": [-12, 4, 20]}

A street of your own is a `definition`: a `road`, a `walk` (left out: no sidewalk), a `median`, `grates`, and
`furniture`, a list. Each thing in the list is a part and where it stands: `type`, its `props`, how far apart
(`every`), how far along the first is (`start`), which `sides` (`both`, `left`, `right`, `alternate`, `middle`),
how far `back` from the face of the curb, and which way it faces (`road`, `walk`, `along`, or `traffic`: toward
those who drive on its side). `from end` measures `start` from the end traffic on its side leaves by: a stop sign.

    node /geo/street geo:street
    set length 40
    set definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}, {"type": "geo:bollard", "every": 2, "back": 0.3}]}

## A road by its lanes

A road is a `kind`, or a `section` of your own: its lanes from the left curb to the right, each a few words. The
first word is what the lane is; after it, as wanted, come its width, its direction (`forward` is along +x) and its
kind. The lines between lanes follow from the lanes: yellow between opposite ways, white dashes between lanes that
go the same way, an unbroken white line beside a bike lane or a bus lane. Where another line is wanted, name it
between the two lanes: its paint, then [its kind](#geoline).

    node /geo/street geo:street
    set kind main
    set road {"section": ["parking", "bike green", "buffer posts", "drive", "yellow solid-dashed", "drive", "bike", "parking angle 5"]}

The same goes for a road on its own, and `covers`, `drains` and `wear` put iron and age into it:

    node /geo/road geo:road
    set section ["white solid", "shoulder", "drive back", "yellow double", "drive", "drive", "white solid"]
    set length 60
    set covers 25
    set wear 0.6

## Lit lanterns

A lamp's post and its lantern come out apart, so that a scene can make the lantern glow. On a street, every
lantern is in `lanterns`:

    node /geo/street geo:street
    set kind main
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry
    add geo
    name lanterns
    emission 5 4.2 2.6 1
    connect /geo/street/lanterns /obj/lanterns/geometry

![main, after dark](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/street-main-at-night.jpg)

`lamps` are the places of the lights themselves, each with the colour of its lantern. One light of the scene,
given them as its `points`, shines at every one:

    node /geo/street geo:street
    set kind main
    add geo
    name street
    connect /geo/street/geometry /obj/street/geometry
    add light
    name lights
    light point
    light intensity 60
    connect /geo/street/lamps /obj/lights/points

## Trees

`trees` is a place for a tree in every pit. With `@vim3d/plants`, one tree drawn at each:

    node /geo/street geo:street
    set kind residential
    node /geo/tree geo:plant
    set kind tree
    set height 7
    node /geo/trees geo:copy
    set orient none
    set instances on
    connect /geo/street/trees /geo/trees/points
    connect /geo/tree/geometry /geo/trees/geometry
    add geo
    name trees
    connect /geo/trees/geometry /obj/trees/geometry

## Where streets meet

### `geo:junction`

![a main street crossed by a residential one, with signals](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/junction.jpg)

![a streetcar street crossed by a cable car line: the rails of each run on across](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/junction-rails.jpg)

![cross, tee, bend](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/junction-kinds.jpg)

Where streets meet, about the origin: the asphalt where the roads cross, a sidewalk corner with a rounded curb between each two ways in, a crossing over each, and a pad of studs where a crossing meets a corner. With `length`, a street stands on each way in: `street` along x, `cross` along z.

    node /geo/corner geo:junction
    set street main
    set cross residential
    set length 30
    set control signals
    add geo
    name corner
    connect /geo/corner/geometry /obj/corner/geometry
    add geo
    name corner-lit
    emission 1.6 1.5 1.2 1
    connect /geo/corner/lanterns /obj/corner-lit/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `kind` | `cross` | `cross`, `tee`, `bend`. |
| `arms` |  | Its ways in, in place of the kind's: a list of `east` (toward +x), `west`, `south` (toward +z), `north`. |
| `street` | `residential` | The kind of street that runs along x: `residential`, `main`, `avenue`, `bikeway`, `transit`, `cable`, `streetcar`, `alley`, `path`. |
| `cross` | as `street` | The kind of street that runs along z. |
| `length` | 0 | How long the street on each way in along x is. 0: the junction alone, for streets of the scene to meet at. |
| `crossLength` | -1 | How long the street on each way in along z is. -1: as long as `length`. |
| `corner` | 1.5 | The radius of the curb at each corner. It is never more than the sidewalks leave room for. |
| `crosswalk` | 3 | How long each crossing is, along the street it crosses. A narrow sidewalk leaves less. |
| `trees` | -1 | How far apart the tree pits of its streets are. 0: none. -1: as the kinds have them. |
| `cars` | -1 | The share of the spaces along the curbs of its streets that have a car in them. 0: none. -1: as the kinds have them. |
| `traffic` | -1 | How busy the lanes of its streets are, from 0 to 1. -1: as the kinds have them. |
| `people` | -1 | How many people are on the sidewalks of its streets, from 0, none, to 1, crowded. -1: as the kinds have them. |
| `far` | 0 | From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always. |
| `seed` | 0 | Another shading of the paving and scattering of wear. |
| `time` | 0 | How many seconds have gone by: those who walk have walked on and what drives has driven on, each along its own stretch of street and round again. An expression drives it: `expr /geo/town/time "$T"`. |
| `crossing` | `zebra` | The crossings over each way in. One of `zebra`, `ladder`, `lines`, `none`. |
| `control` | `none` | What stops traffic: a stop sign on each way in, or signals, green along x and red along z. One of `none`, `stop`, `signals`. |

| Kind | What it is | Its ways in |
| --- | --- | --- |
| `cross` | Two streets cross: four ways in, a rounded corner between each two. | `east`, `west`, `south`, `north` |
| `tee` | A street ends at another: three ways in, and an unbroken sidewalk across from the one that ends. | `east`, `west`, `south` |
| `bend` | A street turns a corner: two ways in, with the sidewalk carried round the outside. | `east`, `south` |

Besides `geometry` it gives `lanterns`: The lit part of every lamp and signal. `trees`: A place for a tree in every pit of its streets. `lamps`: Where every light is, with its colour.

The one pictured first stands 113 things. It is made as 47,272 triangles, which draw as 93,222.

### `geo:grid`

![three blocks by two, with a row of houses on its lots](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/grid.jpg)

![the same grid from one of its streets](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/grid-street.jpg)

Blocks of streets, about the origin: streets of one kind along x and of another along z, a junction wherever two meet, and the ground of each block between. Every street along x is one street drawn at all its places, and so is every junction of one shape, so a large grid is made as little as a small one.

    node /geo/town geo:grid
    set columns 3
    set rows 2
    set width 96
    set depth 60
    set control stop
    add geo
    name town
    connect /geo/town/geometry /obj/town/geometry
    add geo
    name town-lit
    emission 1.6 1.5 1.2 1
    connect /geo/town/lanterns /obj/town-lit/geometry
    node /geo/houses geo:row
    connect /geo/town/lots /geo/houses/points
    add geo
    name houses
    connect /geo/houses/geometry /obj/houses/geometry
    add geo
    name glass
    roughness 0.08
    connect /geo/houses/glass /obj/glass/geometry
    node /geo/tree geo:plant
    set kind tree
    set height 7
    set spread 5
    node /geo/trees geo:copy
    set orient none
    set instances on
    connect /geo/town/trees /geo/trees/points
    connect /geo/tree/geometry /geo/trees/geometry
    add geo
    name trees
    connect /geo/trees/geometry /obj/trees/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `street` | `residential` | The kind of street that runs along x: `residential`, `main`, `avenue`, `bikeway`, `transit`, `cable`, `streetcar`, `alley`, `path`. |
| `cross` | as `street` | The kind of street that runs along z. |
| `columns` | 2 | How many blocks there are along x. |
| `rows` | 2 | How many blocks there are along z. |
| `width` | 100 | From the middle of one junction to the middle of the next, along x. |
| `depth` | 60 | The same along z. |
| `lot` | 8 | About how wide each lot is, along its street. The lots of a block are all one width, which fills it. |
| `lotDepth` | 20 | How deep each lot is, back from the sidewalk. Never more than half the block. |
| `corner` | 1.5 | The radius of the curb at each corner. It is never more than the sidewalks leave room for. |
| `crosswalk` | 3 | How long each crossing is, along the street it crosses. A narrow sidewalk leaves less. |
| `trees` | -1 | How far apart the tree pits of its streets are. 0: none. -1: as the kinds have them. |
| `cars` | -1 | The share of the spaces along the curbs of its streets that have a car in them. 0: none. -1: as the kinds have them. |
| `traffic` | -1 | How busy the lanes of its streets are, from 0 to 1. -1: as the kinds have them. |
| `people` | -1 | How many people are on the sidewalks of its streets, from 0, none, to 1, crowded. -1: as the kinds have them. |
| `far` | 0 | From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always. |
| `seed` | 0 | Another shading of the paving and scattering of wear. |
| `time` | 0 | How many seconds have gone by: those who walk have walked on and what drives has driven on, each along its own stretch of street and round again. An expression drives it: `expr /geo/town/time "$T"`. |
| `crossing` | `zebra` | The crossings over each way in. One of `zebra`, `ladder`, `lines`, `none`. |
| `control` | `none` | What stops traffic: a stop sign on each way in, or signals, green along x and red along z. One of `none`, `stop`, `signals`. |
| `edges` | `open` | Whether the streets run on past the outermost junctions, or stop at them. One of `open`, `closed`. |
| `ground` | `paved` | Whether the ground of each block is drawn, level with the sidewalks. One of `paved`, `none`. |
| `fronts` | `all` | Which streets the lots of a block face: `all`, with the lots at its two ends turned to the cross streets, or only those `along` x. One of `all`, `along`. |

Besides `geometry` it gives `lots`: Places to build: the middle of each lot, with `side`, the way its front looks, and `lot`, its width and depth. `geo:row` of `@vim3d/buildings` stands a different house on each, its front to its street; `geo:copy` with `orient horizontal` stands any one thing on each. `blocks`: The middle of each block. `lanterns`: The lit part of every lamp and signal. `trees`: A place for a tree in every pit. `lamps`: Where every light is, with its colour.

The one pictured first stands 603 things. It is made as 56,200 triangles, which draw as 587,200.

## The ground

### `geo:road`

![two-way, one-way, four-lane, turn-lane, country](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/road.jpg)

![bike-lanes, green-lanes, protected, transit, boulevard](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/road-2.jpg)

![cable, streetcar](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/road-3.jpg)

A road along x: asphalt from curb to curb about z = 0, with its paint. It is a `kind`, or a `section` of your own: its lanes from the left curb to the right.

| Kind | What it is | Its lanes |
| --- | --- | --- |
| `two-way` | One lane each way, with cars parked along both curbs. `lanes`, `parking`, `width` and `centre` change it. |  |
| `one-way` | Two lanes the same way, between parked cars. | `parking` `drive` `drive` `parking` |
| `four-lane` | Two lanes each way, with a double yellow line down the middle and dashes between lanes that go the same way. | `drive` `drive` `drive` `drive` |
| `turn-lane` | One lane each way and a middle lane for turning left, its yellow lines dashed on the inside. | `parking` `drive` `turn` `drive` `parking` |
| `country` | A road out of town: a dashed yellow middle, and a white line along each edge with a shoulder behind it. | `shoulder 1.2` `drive 3.5` `yellow dashed` `drive 3.5` `shoulder 1.2` |
| `bike-lanes` | A painted lane for bicycles each way, between the traffic and the parked cars. | `parking` `bike` `drive` `drive` `bike` `parking` |
| `green-lanes` | Green lanes for bicycles along each curb, with hatched paint and posts between them and the traffic. | `bike green` `buffer posts` `drive` `drive` `buffer posts` `bike green` |
| `protected` | Green lanes for bicycles along each curb, kept from the traffic by a low curb and a row of parked cars. | `bike green 1.8` `buffer curb` `parking` `drive` `drive` `parking` `buffer curb` `bike green 1.8` |
| `transit` | A red lane for buses each way, beside a lane of traffic. | `parking` `bus red` `drive` `drive` `bus red` `parking` |
| `boulevard` | Two lanes each way, either side of a planted island. | `parking` `drive` `drive` `median planted 3` `drive` `drive` `parking` |
| `cable` | A cable car line each way, its rails and slot in the lanes the traffic shares, between parked cars. | `parking` `drive cable` `drive cable` `parking` |
| `streetcar` | Streetcar tracks down the two middle lanes, with a lane of traffic outside each. | `parking` `drive` `drive tracks` `drive tracks` `drive` `parking` |

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `width` | 11 | From curb to curb. With a section, the lanes of traffic are widened or narrowed to make it up. |
| `lanes` | 2 | With no section: how many lanes of traffic, shared between the two ways. An odd count is one-way and has no middle line. |
| `parking` | 2.2 | With no section: the width of the lane for standing cars along each curb. 0: none. |
| `line` | 0.12 | How wide a painted line is. 0: no paint. |
| `dash` | 3 | How long each dash of a dashed line is. |
| `gap` | 6 | The gap between dashes. |
| `stall` | 6 | How long each parking space is, from tick to tick. |
| `crosswalk` | 3 | How wide a crossing is, along the road. |
| `symbols` | 30 | How far apart the bicycles of a bike lane are painted, and the arrows of a turning lane; a bus lane is lettered two thirds as often. 0: none. |
| `covers` | 0 | How far apart manholes are, each in a lane of traffic, some with a valve cap or a lid beside them. 0: none. |
| `drains` | 0 | How far apart the storm drains in each gutter are. 0: none. |
| `wear` | 0 | From 0, a new road, to 1, an old one: mends, sealed cracks, stains and potholes. |
| `seed` | 0 | Another scattering of covers and wear. |
| `centre` | `double` | One of `double`, `solid`, `dashed`, `solid-dashed`, `dashed-solid`, `none`. |
| `crosswalks` | `none` | One of `none`, `start`, `end`, `both`. |
| `crossing` | `zebra` | One of `zebra`, `ladder`, `lines`. |
| `stops` | `none` | One of `none`, `start`, `end`, `both`. |
| `ways` | `two` | One of `two`, `one`. |
| `traffic` | `right` | One of `right`, `left`. |
| `section` | | Its lanes from the left curb (z below 0) to the right, each a few words: what it is, then its width, its direction (`forward` along +x, `back`, `both`) or its kind, as wanted. A line can be named between two lanes: its paint, then its kind. |

What a lane of a `section` can be. The words after its name can be a width, a direction, and one of its kinds.

| Lane | What it is |
| --- | --- |
| `drive` | A lane of traffic. `left`, `right`, `straight`, `left-straight` and `straight-right` paint an arrow where it ends; `sharrow` marks it as shared with bicycles; `tracks` lays rails in it for a streetcar, and `cable` rails with the slot of a cable between them. 3.3 wide unless told. |
| `parking` | Standing cars: `parallel` to the curb with a tick at each space, at an `angle`, or `unmarked`. 2.4 wide unless told. |
| `bike` | A lane for bicycles, with a bicycle and an arrow painted along it: `painted` between white lines, or `green` all over. 1.6 wide unless told. |
| `bus` | A lane for buses, lettered BUS ONLY: `red` all over, or `painted` with the words alone. 3.5 wide unless told. |
| `turn` | A middle lane for turning left out of either direction, between yellow lines that are dashed on its own side. 3.3 wide unless told. |
| `buffer` | Room kept clear between two lanes: `hatched` paint, the same with `posts`, a low `curb`, or a `planted` island. 0.9 wide unless told. |
| `median` | An island down the road: `planted`, `paved`, or only `painted`. 2 wide unless told. |
| `shoulder` | Bare road outside the lanes, behind a white line. 1.5 wide unless told. |

Colours: `color` #3b3d40, `lineColor` #e4e2d8, `centreColor` #d6ad36, `crossingColor` #e4e2d8, `bikeColor` #4f9a4c, `busColor` #a53a2d, `curbColor` #b3b0a8, `plantedColor` #4f6f37, `coverColor` #4d4a46, `railColor` #8e9398, `bedColor` #4a4c4f.

### `geo:curb`

![curb](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/curb.jpg)

![none, red, yellow, white, green, blue](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/curb-paint.jpg)

A curb along x, its face to the road at z = 0, with a gutter at its foot.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `height` | 0.15 | How high its top is above the road. |
| `width` | 0.15 | How wide its top is. |
| `gutter` | 0.45 | The width of the gutter at its foot. 0: none. |
| `paint` | `none` | One of `none`, `red`, `yellow`, `white`, `green`, `blue`. |

Colours: `color` #b3b0a8, `gutterColor` #9a9892.

### `geo:sidewalk`

![sidewalk](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/sidewalk.jpg)

![slabs, scored, plain, tinted, brick](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/sidewalk-paving.jpg)

![herringbone, basket, flags, setts, checker](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/sidewalk-paving-2.jpg)

A sidewalk along x: a curb with its face at z = 0 and paving behind it, with a planted strip, tree pits, driveways and painted curbs as asked.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `width` | 3 | From the face of the curb to the back of the paving. |
| `curb` | 0.15 | How high the curb is. |
| `curbWidth` | 0.15 | How wide the top of the curb is. |
| `gutter` | 0.45 | The width of the gutter. 0: none. |
| `slab` | 0 | How large each piece of paving is, along the walk. 0: the size the paving comes in. |
| `joint` | -1 | The width of the joints between pieces. -1: the width the paving comes with. |
| `strip` | 0 | The width of a planted strip between the curb and the paving. 0: none. |
| `pits` | 0 | How far apart tree pits are. 0: none. |
| `pit` | 1.2 | How large each tree pit is. |
| `drive` | 3 | How wide each driveway is. |
| `ramp` | 0.9 | How far back a driveway slopes up to the paving. |
| `seed` | 0 | Another shading of the slabs. |
| `paving` | `slabs` | One of `slabs`, `scored`, `plain`, `tinted`, `brick`, `herringbone`, `basket`, `flags`, `setts`, `checker`. |
| `drives` | | Where along it each driveway crosses: numbers, each a place along x. Each is `drive` wide. |
| `zones` | | Lengths of curb that are painted, each `[from, to, paint]`: the paint is one of white, yellow, green, red, blue, black, or any colour. |

What `paving` can be. A paving that has colours of its own keeps them unless `color` or `jointColor` is set.

| Paving | What it is |
| --- | --- |
| `slabs` | Square slabs of concrete, each a little lighter or darker than the next. |
| `scored` | Concrete poured in place and scored into squares, with a wider joint every few squares where one pour ends. |
| `plain` | Brushed concrete in long pours, jointed only where one ends. |
| `tinted` | Scored concrete darkened with lampblack, as in the middle of a city. |
| `brick` | Brick laid in rows along the walk, each row half a brick along from the last. |
| `herringbone` | Brick laid in a zigzag. |
| `basket` | Brick laid in pairs, each pair turned against the next. |
| `flags` | Stone flags in rows, of whatever lengths came from the quarry. |
| `setts` | Small blocks of granite. |
| `checker` | Square pavers of two colours by turns. |

Colours: `color` #bcb9b0, `jointColor` #77746d, `curbColor` #b3b0a8, `gutterColor` #9a9892, `stripColor` #4f6f37, `pitColor` #3f3024, `edgeColor` #8f8c85.

Besides `geometry` it gives `trees`: A place for a tree in each pit, or along the planted strip.

## Paint, covers and wear

What lies on a road. A road paints its own lines and signs, and scatters its own covers and wear; these are the same things one at a time, to put where you want them. Each lies at the origin, just above y = 0.

    node /geo/words geo:marking
    set kind word
    set text "SLOW SCHOOL"
    set color yellow
    add geo
    name words
    connect /geo/words/geometry /obj/words/geometry

A paint is one of `white`, `yellow`, `green`, `red`, `blue`, `black`, or any colour.

### `geo:line`

![solid, dashed, dotted, double, solid-dashed, dashed-solid, double-dashed, wide](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/line.jpg)

A painted line along x, or along a `path` of places, in any paint.

| Kind | What it is | `length` | `width` | `dash` | `gap` |
| --- | --- | ---: | ---: | ---: | ---: |
| `solid` | One unbroken line: not to be crossed. | 24 | 0.12 | 3 | 6 |
| `dashed` | Dashes: lanes that may be changed, or a middle that may be passed over. | 24 | 0.12 | 3 | 6 |
| `dotted` | Short dashes close together: a lane carried on across a junction or into a turn. | 24 | 0.12 | 0.6 | 1.2 |
| `double` | Two unbroken lines: no passing either way. | 24 | 0.12 | 3 | 6 |
| `solid-dashed` | An unbroken line with dashes beside it on the right: only traffic on the dashed side may cross. | 24 | 0.12 | 3 | 6 |
| `dashed-solid` | The same the other way about: the dashes on the left. | 24 | 0.12 | 3 | 6 |
| `double-dashed` | Two lines of dashes: the edge of a lane whose direction changes through the day. | 24 | 0.12 | 3 | 6 |
| `wide` | One broad unbroken line: the edge of a bus lane or a bike lane. | 24 | 0.24 | 3 | 6 |

`length`: How long it is, along x, where it has no `path`. `width`: How wide one stripe of it is. `dash`: How long each dash is. `gap`: The gap between dashes.

`path`: Places for it to run through in place of a straight length, each `[x, z]`. It keeps its width round corners; a path that ends where it began goes all the way round.

Colours: `color` white.

### `geo:marking`

![arrow, left, right, left-straight, straight-right, bike, bike-lane, sharrow, diamond](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/marking.jpg)

![stop-bar, yield, zebra, ladder, lines, hatch, word](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/marking-2.jpg)

A sign painted on a road, its middle at the origin, drawn to be read by traffic that travels along +x.

| Kind | What it is | `length` | `width` |
| --- | --- | ---: | ---: |
| `arrow` | An arrow: straight on. | 2.6 | 0.8 |
| `left` | An arrow that turns left. | 2.6 | 1.3 |
| `right` | An arrow that turns right. | 2.6 | 1.3 |
| `left-straight` | An arrow for a lane that goes straight on or turns left. | 2.8 | 1.5 |
| `straight-right` | An arrow for a lane that goes straight on or turns right. | 2.8 | 1.5 |
| `bike` | A bicycle, drawn long so that it looks right from the saddle. | 1.8 | 1 |
| `bike-lane` | A bicycle and an arrow ahead of it: a lane for bicycles. | 4.4 | 1 |
| `sharrow` | A bicycle under two chevrons: a lane shared by bicycles and cars. | 2.8 | 1 |
| `diamond` | A diamond: a lane kept for buses or shared cars. | 3.6 | 0.9 |
| `stop-bar` | The line to stop behind. | 0.4 | 3.3 |
| `yield` | A row of teeth pointing at traffic that must give way. | 0.75 | 3.3 |
| `zebra` | A crossing of bars that lie along the road. | 3 | 9 |
| `ladder` | A crossing of bars between two lines. | 3 | 9 |
| `lines` | A crossing marked by two lines only. | 3 | 9 |
| `hatch` | Slanting bars between two lines: ground not to be driven on. | 12 | 1.2 |
| `word` | A word or two in tall letters: `text`. Each word has a row of its own, the first nearest the reader. | 2.4 | 2.2 |

`length`: From its foot to its head, the way traffic travels. `width`: How wide it is, across the lane.

`text` is written as it is to be painted: `STOP` unless told.

Colours: `color` white.

### `geo:cover`

![manhole, drain, utility, valve, vault](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/cover.jpg)

An iron cover lying in a road or a sidewalk, its length along x.

| Kind | What it is | `length` | `width` | `bars` |
| --- | --- | ---: | ---: | ---: |
| `manhole` | A round iron cover in its frame, over a sewer or a vault. | 0.68 | 0.68 | 3 |
| `drain` | A storm drain: a grate of bars for the gutter. | 0.75 | 0.45 | 8 |
| `utility` | A small lid of chequered plate over a valve box or a meter. | 0.6 | 0.4 | 4 |
| `valve` | A hand-sized round cap over a water or gas valve. | 0.2 | 0.2 | 1 |
| `vault` | Two steel doors over a vault under the pavement. | 1.5 | 0.8 | 6 |

`length`: How long it is. `width`: How wide it is. A round one is this across. `bars`: How many bars a grate has, rings a manhole has, or squares a lid has along it.

Colours: `color` #4d4a46, `frameColor` #3a3836, `holeColor` #0e0e10.

### `geo:patch`

![patch, trench, crack, pothole, stain](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/patch.jpg)

Wear on a road, lying at the origin with its length along x.

| Kind | What it is | `length` | `width` | `seed` |
| --- | --- | ---: | ---: | ---: |
| `patch` | A square of newer, darker asphalt where the road was dug up and mended, sealed round its edge. | 2.4 | 1.6 | 0 |
| `trench` | A long narrow mend where a pipe or a cable was laid. | 8 | 0.7 | 0 |
| `crack` | Cracks sealed with tar: dark lines that wander and fork. | 5 | 1.4 | 0 |
| `pothole` | A pothole: broken asphalt round a dark hollow. It is drawn on the road, not sunk into it. | 0.9 | 0.7 | 0 |
| `stain` | A dark stain that fades at its edge: oil where cars stand. | 1.3 | 0.9 | 0 |

`length`: How long it is, along x. `width`: How wide it is. `seed`: Another shape of it.

Colours: `color` #2b2c2f, `sealColor` #141415, `rubbleColor` #6d6a64, `roadColor` #3b3d40.

## What stands in a street

Each stands at the origin on the ground at y = 0. A kind is the numbers it comes with; set any of them and yours is used.

    node /geo/seat geo:bench
    set kind park
    set length 2.4
    add geo
    name seat
    connect /geo/seat/geometry /obj/seat/geometry

### `geo:bench`

![park, backless, modern, slab](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/bench.jpg)

A bench along x, its front toward +z.

| Kind | What it is | `length` | `height` | `depth` | `back` | `slats` |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `park` | A park bench: wooden slats for a seat and a back, on iron ends with arms. | 1.8 | 0.45 | 0.55 | 0.42 | 5 |
| `backless` | A bench with no back: slats on iron legs, to sit on from either side. | 1.8 | 0.45 | 0.45 | 0 | 5 |
| `modern` | A plain modern bench: planks on two flat legs, with one board for a back. | 2 | 0.45 | 0.5 | 0.36 | 6 |
| `slab` | A block of stone to sit on, on a recessed foot. | 2 | 0.45 | 0.5 | 0 | 0 |

`length`: How long it is. `height`: How high the seat is. `depth`: From front to back. `back`: How high the back rises above the seat. 0: no back. `slats`: How many boards make the seat.

Colours: `color` #7b5433, `frameColor` #23272b, `stoneColor` #b5b2aa.

### `geo:lamp`

![acorn, lantern, globe, twin, triple, crook, cobra, modern, path](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/lamp.jpg)

A street lamp. An arm, where it has one, reaches toward +z; `arms` sets more of them round the post.

| Kind | What it is | `height` | `arm` | `arms` | `base` |
| --- | --- | ---: | ---: | ---: | ---: |
| `acorn` | An old street lamp: a fluted iron post with an acorn-shaped lantern on top. | 4.2 | 0 | 1 | 0.2 |
| `lantern` | A gas lamp: a four-sided glass lantern with a little roof, on an iron post. | 3.4 | 0 | 1 | 0.18 |
| `globe` | A post with a round white globe: a park or a promenade. | 3.6 | 0 | 1 | 0.16 |
| `twin` | An iron post with globes on curved brackets: two as it comes, or three or four round it. | 4.4 | 0.5 | 2 | 0.22 |
| `triple` | A tall ornate standard for a grand street: a lantern at its top and one on a bracket each side, or three or four round it. | 7.6 | 0.6 | 2 | 0.26 |
| `crook` | A post that bends over at the top like a shepherd's crook, with a lantern hanging from the end. | 5 | 1.1 | 1 | 0.18 |
| `cobra` | A highway light: a tall steel pole with an arm reaching over the road and a flat head. With two arms it stands in the middle of a road. | 9 | 2.2 | 1 | 0.16 |
| `modern` | A square post with a flat head cantilevered from its top. | 6 | 0.9 | 1 | 0.14 |
| `path` | A low light beside a path: a short post with a lit band under its cap. | 1 | 0 | 1 | 0.07 |

`height`: How tall it is, to its top. `arm`: How far an arm reaches from the post. `arms`: How many arms or lanterns it has, from 1 to 4, set evenly round the post. `base`: The radius of its foot.

Colours: `color` #1f2b27, `lightColor` #fff1c8. `triple` comes with `color` #5c5935 and `lightColor` #f1dda9. `cobra` comes with `color` #8c9196. `modern` comes with `color` #3a3f44. `path` comes with `color` #3a3f44.

Besides `geometry` it gives `lantern`: The part of it that is lit, as a mesh of its own, for a scene to make glow. `points`: Where its lights are: places for lights of the scene.

### `geo:signal`

![post, mast, walk](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/signal.jpg)

A traffic signal. Its lights face +x; the arm of a mast reaches toward +z, over the road.

| Kind | What it is | `height` | `arm` | `heads` |
| --- | --- | ---: | ---: | ---: |
| `post` | A traffic light on a post at the side of the road. | 3.2 | 0 | 1 |
| `mast` | A tall pole with an arm over the road that carries the lights above the lanes, and one more on the pole. | 6 | 6 | 2 |
| `walk` | A signal for people on foot: one box on a short post. | 2.6 | 0 | 1 |

`height`: How tall its post is. `arm`: How far the arm of a mast reaches over the road. `heads`: How many sets of lights it carries.

`lit` is one of `green`, `amber`, `red`, `none`.

Colours: `color` #2b2f33, `housingColor` #c9a21c, `redColor` #e03a2a, `amberColor` #f0b428, `greenColor` #2fc46a, `walkColor` #f2f0e6.

Besides `geometry` it gives `lantern`: The light that is on, as a mesh of its own, for a scene to make glow. `points`: Where the lit lights are.

### `geo:bollard`

![post, dome, bell, stone](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/bollard.jpg)

A bollard: a post that keeps wheels off a pavement.

| Kind | What it is | `height` | `radius` |
| --- | --- | ---: | ---: |
| `post` | A plain steel post with a pale band near its top. | 0.95 | 0.08 |
| `dome` | A thick round-topped post. | 0.9 | 0.11 |
| `bell` | A low, wide cast iron bell that turns a wheel aside. | 0.45 | 0.28 |
| `stone` | A square block of granite. | 0.7 | 0.18 |

`height`: How tall it is. `radius`: How thick it is: its radius, or half its width.

Colours: `color` #2a2e32, `bandColor` #d9d7cc. `stone` comes with `color` #a9a69f.

### `geo:bin`

![drum, slatted, box](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/bin.jpg)

A litter bin for a sidewalk or a park.

| Kind | What it is | `height` | `radius` |
| --- | --- | ---: | ---: |
| `drum` | A round litter bin with a hooded top and an opening all the way round. | 0.95 | 0.28 |
| `slatted` | A bin in a ring of wooden slats. | 0.9 | 0.3 |
| `box` | A square bin with a flat roof on four posts. | 1.05 | 0.28 |

`height`: How tall it is. `radius`: Its radius, or half its width.

Colours: `color` #2f4a3a, `slatColor` #7b5433, `topColor` #1d2023.

### `geo:hydrant`

![pillar](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/hydrant.jpg)

A fire hydrant. Its large outlet faces +z.

| Kind | What it is | `height` | `radius` |
| --- | --- | ---: | ---: |
| `pillar` | A fire hydrant: a barrel with a domed top, a hose outlet each side and a larger one in front. | 0.75 | 0.11 |

`height`: How tall it is. `radius`: The radius of its barrel.

Colours: `color` #c63a2e, `capColor` #d8d6cf.

### `geo:bike-rack`

![hoop, wave, ring](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/bike-rack.jpg)

A bike rack across x, to lock a frame to.

| Kind | What it is | `width` | `height` | `tube` | `count` | `spacing` |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `hoop` | A bike rack: a steel hoop, an upside-down U, to lean a bicycle on and lock it to. | 0.6 | 0.85 | 0.025 | 1 | 0.9 |
| `wave` | A rack in one bent tube that goes up and over and under, with room for a bicycle in each bend. | 0.4 | 0.85 | 0.03 | 3 | 0.9 |
| `ring` | A post with a ring through it. | 0.45 | 0.9 | 0.02 | 1 | 0.9 |

`width`: How wide one hoop, bend or ring is. `height`: How tall it is. `tube`: The radius of its tube. `count`: How many hoops or rings stand one behind another, or how many bends a wave has. `spacing`: How far apart the hoops or rings stand.

Colours: `color` #8e9499.

### `geo:planter`

![box, trough, round, timber](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/planter.jpg)

A planter with soil in it, and places for what grows there.

| Kind | What it is | `length` | `width` | `height` |
| --- | --- | ---: | ---: | ---: |
| `box` | A long box of concrete filled with soil. | 1.2 | 0.5 | 0.5 |
| `trough` | A tall planter that parts a pavement from a road or a terrace from a walk. | 2 | 0.6 | 0.75 |
| `round` | A round bowl, wider at the rim. | 0.9 | 0.9 | 0.55 |
| `timber` | A raised bed in a frame of timber. | 1.8 | 0.9 | 0.4 |

`length`: How long it is, or its width across if it is round. `width`: From front to back. `height`: How tall it is.

Colours: `color` #8c8f92, `soilColor` #3b2d21. `timber` comes with `color` #7b5433.

Besides `geometry` it gives `points`: Places on its soil for plants.

### `geo:meter`

![single, double](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/meter.jpg)

A parking meter. Its face is toward +z.

| Kind | What it is | `height` | `heads` |
| --- | --- | ---: | ---: |
| `single` | A parking meter: a post with one head. | 1.25 | 1 |
| `double` | A post with two heads, for the two spaces it stands between. | 1.25 | 2 |

`height`: How tall it is. `heads`: One head or two.

Colours: `color` #70757a, `headColor` #3d4347.

### `geo:sign`

![stop, yield, round, panel, name](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/sign.jpg)

![speed, oneway, warning, bus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/sign-2.jpg)

A sign on a post, facing +z, with what it says written on it.

| Kind | What it is | `height` | `size` |
| --- | --- | ---: | ---: |
| `stop` | A stop sign: a red octagon with a white edge. | 2.1 | 0.75 |
| `yield` | A give-way sign: a white triangle, point down, with a red edge. | 2.1 | 0.9 |
| `round` | A round sign with a red ring: a limit or a ban. | 2.1 | 0.6 |
| `panel` | An upright panel: parking rules, a notice. | 2.1 | 0.45 |
| `name` | Street names: two green blades crossed at the top of a post, one for each street. | 2.7 | 0.9 |
| `speed` | A speed limit: a white panel with a black edge, the number large under the words. | 2.1 | 0.6 |
| `oneway` | One way: a white arrow on a black board, pointing toward +x. | 2.3 | 0.9 |
| `warning` | A warning: a yellow diamond with a black edge. | 2.1 | 0.85 |
| `bus` | A bus stop: a blue flag with the stop's name or the lines that call. | 2.3 | 0.5 |

`height`: How high its lower edge is above the ground. `size`: How wide it is.

`text`, `cross` are what is written on it, in capital letters, figures and hyphens; a `/` starts a new line. As they come: `stop` `STOP`; `round` `30`; `panel` `2 HOUR/PARKING/9AM-6PM`; `name` text `MAIN ST`, cross `OAK AVE`; `speed` `SPEED/LIMIT/25`; `oneway` `ONE WAY`; `warning` `SLOW`; `bus` `BUS/STOP`.

Colours: `color` #b3261e, `borderColor` #f2f0ea, `poleColor` #8a8f94, `textColor` #17181a. `stop` comes with `color` #b3261e and `borderColor` #f2f0ea and `textColor` #f2f0ea. `yield` comes with `color` #f2f0ea and `borderColor` #b3261e and `textColor` #b3261e. `round` comes with `color` #f2f0ea and `borderColor` #b3261e. `panel` comes with `color` #f2f0ea and `borderColor` #2c6e3f and `textColor` #2c6e3f. `name` comes with `color` #2c6e3f and `borderColor` #f2f0ea and `textColor` #f2f0ea. `speed` comes with `color` #f2f0ea and `borderColor` #17181a. `oneway` comes with `color` #17181a and `borderColor` #f2f0ea. `warning` comes with `color` #f0c419 and `borderColor` #17181a. `bus` comes with `color` #1f5aa8 and `borderColor` #f2f0ea and `textColor` #f2f0ea.

### `geo:mailbox`

![box](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/mailbox.jpg)

A post box. Its flap is toward +z.

| Kind | What it is | `height` | `width` | `depth` |
| --- | --- | ---: | ---: | ---: |
| `box` | A post box on four legs with a rounded top and a flap to pull down. | 1.25 | 0.5 | 0.5 |

`height`: How tall it is. `width`: How wide it is. `depth`: From front to back.

Colours: `color` #1e4f8f.

### `geo:tree-grate`

![square](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/tree-grate.jpg)

A grate that lies round the foot of a street tree.

| Kind | What it is | `size` | `hole` | `bars` |
| --- | --- | ---: | ---: | ---: |
| `square` | An iron grate round the foot of a street tree: bars with slots between, and a hole for the trunk. | 1.2 | 0.4 | 11 |

`size`: How large it is, each way. `hole`: The width of the hole for the trunk. `bars`: How many bars it has.

Colours: `color` #35373a.

### `geo:shelter`

![glass, canopy, classic](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/shelter.jpg)

A bus shelter. Its back wall is along x at z = 0 and it is open toward +z.

| Kind | What it is | `length` | `depth` | `height` | `bench` | `panel` | `back` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `glass` | A bus shelter of glass on a steel frame: a back wall, one end closed by a lit panel, a bench inside. | 3.8 | 1.5 | 2.5 | 1 | 1 | 1 |
| `canopy` | A roof on two posts with a bench under it, and no walls. | 3.4 | 1.6 | 2.6 | 1 | 0 | 0 |
| `classic` | An older shelter: a solid back, a roof that slopes to the back, a bench along the wall. | 3.2 | 1.4 | 2.4 | 1 | 0 | 2 |

`length`: How long it is, along x. `depth`: From its back wall to the front of its roof. `height`: To the underside of its roof. `bench`: From 0.5, a bench inside. `panel`: From 0.5, one end is closed by a lit panel for a poster. `back`: Its back and ends: 0 open, 1 glass, 2 solid.

Colours: `color` #3a3f44, `roofColor` #c9ced2, `glassColor` #8fa6b0, `seatColor` #7b5433, `panelColor` #f1ead2. `classic` comes with `color` #2f4a3a and `roofColor` #3a3f44.

### `geo:pole`

![wood, double, service](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/pole.jpg)

A utility pole. Its wires run along x, half a `span` each way, so that poles a `span` apart are joined by them.

| Kind | What it is | `height` | `arms` | `arm` | `wires` | `lines` | `transformer` | `span` | `ahead` | `back` | `sag` | `light` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `wood` | A timber pole with a cross arm of three wires, a transformer, and lower cables for telephones. | 10.5 | 1 | 2.4 | 3 | 2 | 1 | 30 | -1 | -1 | 0.7 | 0 |
| `double` | A taller pole with two cross arms, as on a street that carries a feeder. | 12.5 | 2 | 2.6 | 3 | 3 | 0 | 30 | -1 | -1 | 0.8 | 0 |
| `service` | A short pole with no cross arm: cables for telephones only, and a street light on an arm. | 8 | 0 | 0 | 0 | 3 | 0 | 30 | -1 | -1 | 0.6 | 1 |

`height`: How tall it is. `arms`: How many cross arms it has, one under another. `arm`: The length of a cross arm. `wires`: How many wires each arm carries. `lines`: How many thicker cables hang lower down. `transformer`: From 0.5, a transformer hangs under its arms. `span`: How far it is to the next pole: its wires reach half that far each way. 0: no wires. `ahead`: The span toward +x, where it is not `span`. -1: as `span`. `back`: The span toward -x. -1: as `span`. `sag`: How far a wire hangs at the middle between two poles. `light`: From 0.5, a street light on an arm toward +z.

Colours: `color` #5b4635, `armColor` #6a5440, `wireColor` #141414, `ironColor` #70757a, `insulatorColor` #b9c0c4.

Besides `geometry` it gives `lantern`: The lit part of its street light, where it has one. `points`: Where its light is: a place for a light of the scene.

### `geo:cone`

![cone, tall, drum, post](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/cone.jpg)

A cone, a barrel or a post stood in a road to keep traffic off part of it.

| Kind | What it is | `height` | `radius` | `bands` |
| --- | --- | ---: | ---: | ---: |
| `cone` | A traffic cone on a square foot, with a white band. | 0.7 | 0.14 | 1 |
| `tall` | A tall thin cone with two bands, for a lane closed a long way. | 1.05 | 0.1 | 2 |
| `drum` | A traffic barrel: a broad drum with stripes round it. | 1 | 0.28 | 2 |
| `post` | A thin post that bends when it is hit, on a round foot: the edge of a lane. | 0.9 | 0.04 | 2 |

`height`: How tall it is. `radius`: Its radius at its foot. `bands`: How many bands go round it.

Colours: `color` #e8641b, `bandColor` #f2f0ea, `footColor` #1d1e20. `post` comes with `color` #f0efe9 and `bandColor` #d7dbe0.

### `geo:barrier`

![sawhorse, jersey, water, rail, fence](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/barrier.jpg)

A barrier, its length along x.

| Kind | What it is | `length` | `height` | `depth` |
| --- | --- | ---: | ---: | ---: |
| `sawhorse` | A striped board on two A-frames: a street closed for a day. | 2.4 | 1.05 | 0.55 |
| `jersey` | A concrete barrier, broad at its foot: the edge of road works, or a median. | 3 | 0.81 | 0.6 |
| `water` | A plastic barrier filled with water, in the shape of a concrete one. | 2 | 0.9 | 0.5 |
| `rail` | A steel crowd barrier: a frame of upright bars on two flat feet. | 2.3 | 1.1 | 0.5 |
| `fence` | A panel of temporary fence round a building site, standing in two blocks. | 3.4 | 2 | 0.5 |

`length`: How long it is. `height`: How tall it is. `depth`: How far its feet reach, front to back.

Colours: `color` #f2f0ea, `stripeColor` #e8641b, `footColor` #4a4d50. `jersey` comes with `color` #a9a69d. `water` comes with `color` #e8641b and `stripeColor` #f2f0ea. `rail` comes with `color` #9aa0a5. `fence` comes with `color` #9aa0a5.

### `geo:newsbox`

![box, rack, cabinet](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/streets/newsbox.jpg)

Newspaper boxes, their doors toward +z.

| Kind | What it is | `height` | `width` | `depth` | `count` |
| --- | --- | ---: | ---: | ---: | ---: |
| `box` | A newspaper box on a post: a window in its door, and the paper's name over it. | 1.2 | 0.5 | 0.42 | 1 |
| `rack` | Three boxes side by side on one base, each a paper of its own. | 1.25 | 0.46 | 0.42 | 3 |
| `cabinet` | A low cabinet for a free paper, its door a slope of clear plastic. | 0.95 | 0.55 | 0.45 | 1 |

`height`: How tall it is. `width`: How wide one box is. `depth`: From front to back. `count`: How many boxes stand side by side.

`text` is what is written on it, in capital letters, figures and hyphens; a `/` starts a new line. As it comes: `NEWS`.

Colours: `color` #2a5d9f, `color2` #c63a2e, `color3` #e0a62b, `glassColor` #b8c4c9, `paperColor` #e9e6dc, `textColor` #f2f0ea, `footColor` #2a2d30. `cabinet` comes with `color` #c63a2e.

## A kind of your own

Each thing that stands in a street, and each cover and patch, takes a `definition`: a kind written in the scene. Laid over the kind it is `from`, it says only what differs, as `numbers`, `choices`, `colors` and `words`. A setting of the node is laid over it in turn.

    node /geo/seat geo:bench
    set definition {"from": "park", "numbers": {"length": 4}, "colors": {"color": "#2f5d3a"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page, for a street to stand along itself. A whole street has a `definition` of its own shape: see [changing a street](#changing-a-street). [Digital assets](../assets.md) says how all of it works.

## Cars, motorcycles and trams

A street parks cars and motorcycles along its curbs and drives cars in its lanes: `cars` and `traffic`, each from 0, none, to 1, every space full. In a lane with `tracks` or a `cable` it runs trams. The vehicles are nodes of their own, `geo:car`, `geo:motorcycle` and `geo:tram`, from `@vim3d/vehicles`: every kind of each is on [the vehicles page](../vehicles/README.md).

## People

A street has people on its sidewalks: `people`, from 0, none, to 1, crowded. A street with no sidewalk and no cars, a path or a quiet alley, has them on the road itself. Some walk one way or the other along the street and some stand. Each is a `geo:person` from `@vim3d/people`; a few different ones are made and each is drawn wherever one stands. Every kind is on [the people page](../people/README.md).
