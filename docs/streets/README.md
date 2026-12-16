# Streets

Everything here is made by `@vim3d/streets`: the ground between buildings. A whole street is one node; so is each
thing that stands in it. Nothing is a stored model: each is built from a few numbers when the scene is read, and a
street makes each of its parts once and draws it at every place it stands.

This page is written by `js/packages/streets/scripts/catalog.mjs` from the package's own data. Lengths are in
scene units, which are metres.

- [A street in three lines](#a-street-in-three-lines): [`residential`](#residential), [`main`](#main), [`avenue`](#avenue), [`alley`](#alley), [`path`](#path)
- [Changing a street](#changing-a-street), [lit lanterns](#lit-lanterns), [trees](#trees)
- [The ground](#the-ground): [`geo:road`](#georoad), [`geo:curb`](#geocurb), [`geo:sidewalk`](#geosidewalk)
- [What stands in a street](#what-stands-in-a-street): [`geo:bench`](#geobench), [`geo:lamp`](#geolamp), [`geo:signal`](#geosignal), [`geo:bollard`](#geobollard), [`geo:bin`](#geobin), [`geo:hydrant`](#geohydrant), [`geo:bike-rack`](#geobike-rack), [`geo:planter`](#geoplanter), [`geo:meter`](#geometer), [`geo:sign`](#geosign), [`geo:mailbox`](#geomailbox), [`geo:tree-grate`](#geotree-grate)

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
| `kind` | `residential` | `residential`, `main`, `avenue`, `alley`, `path`, or `definition` for a street of your own. |
| `length` | 60 | How long it is. |
| `trees` | the kind's own | How far apart its tree pits are. 0: none. |
| `road`, `walk` | | Settings for its [`geo:road`](#georoad) and for the [`geo:sidewalk`](#geosidewalk) each side, laid over the kind's own. |
| `furniture` | | A list to stand along it in place of the kind's own. |
| `far` | 0 | From further off than this, only the ground, lamps, signals and signs are drawn. 0: everything, always. |
| `seed` | 0 | Another shading of the paving. |

It gives `geometry`, and three more things: `lanterns`, the lit part of every lamp and signal; `trees`, a place
for a tree in every pit; and `lamps`, where every light is.

### `residential`

![residential](images/street-residential.jpg)

A street of houses: two lanes with cars parked each side, a sidewalk with a tree every few houses, and an old lamp now and then.

Road: `width` 11, `lanes` 2, `parking` 2.2, `centre` none. Sidewalk: `width` 3, `pits` 9. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | lantern | 27 | 4.5 | alternate | 0.55 | road |
| `geo:hydrant` |  | 90 | 22 | right | 0.6 | road |
| `geo:sign` | stop | once | 1.3 | right | 0.5 | along |
| `geo:sign` | name | once | 0.8 | left | 0.5 | road |

At 90 long it stands 7 things. It is made as 1,596 triangles, which draw as 2,340.

### `main`

![main](images/street-main.jpg)

A shopping street: wide sidewalks with a tree in a grate every few steps, lamps, benches, bins, meters and racks for bicycles, and a crossing at each end.

Road: `width` 14, `lanes` 2, `parking` 2.4, `centre` double, `crosswalks` both. Sidewalk: `width` 4.5, `pits` 8, `slab` 0.9. A grate in every tree pit.

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | twin | 16 | 8 | both | 0.5 | along |
| `geo:meter` | double | 12 | 13 | both | 0.45 | walk |
| `geo:bench` | park | 24 | 14.6 | both | 0.95 | walk |
| `geo:bin` | drum | 32 | 17 | both | 0.6 | walk |
| `geo:bike-rack` | hoop | 40 | 26 | both | 1.2 | along |
| `geo:mailbox` |  | 120 | 30.5 | right | 0.7 | walk |
| `geo:hydrant` |  | 90 | 21.5 | left | 0.6 | road |
| `geo:sign` | panel | 36 | 10 | both | 0.45 | along |
| `geo:signal` | mast | once | 0.9 | both | 0.6 | road |
| `geo:signal` | walk | once | 2.2 | both | 0.5 | along |

At 90 long it stands 78 things. It is made as 5,776 triangles, which draw as 28,678.

### `avenue`

![avenue](images/street-avenue.jpg)

An avenue: two lanes each way and parking, with a planted island down the middle and tall lights reaching over the road.

Road: `width` 21, `lanes` 4, `parking` 2.4, `centre` none. Sidewalk: `width` 4, `pits` 10. An island 2.6 wide down the middle. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:lamp` | cobra | 30 | 14 | middle |  | road |
| `geo:lamp` | acorn | 20 | 5 | both | 0.55 | road |
| `geo:bench` | modern | 40 | 16 | both | 0.9 | walk |
| `geo:bin` | box | 40 | 18.5 | both | 0.6 | walk |
| `geo:hydrant` |  | 100 | 33 | right | 0.6 | road |

At 90 long it stands 22 things. It is made as 2,534 triangles, which draw as 7,100.

### `alley`

![alley](images/street-alley.jpg)

An alley behind the houses: one narrow lane with no sidewalk, a bollard each side of its mouth and bins along one wall.

Road: `width` 5, `lanes` 1, `parking` 0, `line` 0, `color` #34363a. No sidewalk. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:bollard` | post | once | 0.6 | both | -0.35 | road |
| `geo:bin` | box | 14 | 7 | left | -0.4 | road |
| `geo:lamp` | modern | 30 | 12 | right | -0.15 | road |

At 90 long it stands 11 things. It is made as 246 triangles, which draw as 796.

### `path`

![path](images/street-path.jpg)

A path through a park: gravel, with a bench every so often on one side and the other, round lamps and a bin.

Road: `width` 2.4, `lanes` 1, `parking` 0, `line` 0, `color` #b3a384. No sidewalk. 

| Along it | Kind | Every | From | Side | Behind the curb | Facing |
| --- | --- | ---: | ---: | --- | ---: | --- |
| `geo:bench` | park | 18 | 6 | alternate | 0.5 | road |
| `geo:lamp` | globe | 22 | 11 | alternate | 0.35 | road |
| `geo:lamp` | path | 22 | 0.5 | alternate | 0.3 | road |
| `geo:bin` | slatted | 54 | 8 | right | 0.5 | road |

At 90 long it stands 16 things. It is made as 796 triangles, which draw as 3,178.

## Changing a street

A setting of the road or the sidewalk is laid over the kind's own:

    node /geo/street geo:street
    set kind residential
    set road {"width": 9, "parking": 0, "centre": "dashed"}
    set walk {"width": 4, "strip": 1.2, "drives": [-12, 4, 20]}

A street of your own is a `definition`: a `road`, a `walk` (left out: no sidewalk), a `median`, `grates`, and
`furniture`, a list. Each thing in the list is a part and where it stands: `type`, its `props`, how far apart
(`every`), how far along the first is (`start`), which `sides` (`both`, `left`, `right`, `alternate`, `middle`),
how far `back` from the face of the curb, and which way it faces (`road`, `walk`, `along`).

    node /geo/street geo:street
    set length 40
    set definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}, {"type": "geo:bollard", "every": 2, "back": 0.3}]}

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

![main, after dark](images/street-main-at-night.jpg)

`lamps` are the places of the lights themselves, for a scene that wants a light at each.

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

## The ground

### `geo:road`

![geo:road](images/road.jpg)

A road along x: asphalt from curb to curb about z = 0, with its paint: the middle line, lanes, parking, crossings.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `width` | 11 | From curb to curb. |
| `lanes` | 2 | How many lanes of traffic, shared between the two ways. An odd count is one-way and has no middle line. |
| `parking` | 2.2 | The width of the lane for standing cars along each curb. 0: none. |
| `line` | 0.12 | How wide a painted line is. 0: no paint. |
| `dash` | 3 | How long each dash of a dashed line is. |
| `gap` | 6 | The gap between dashes. |
| `stall` | 6 | How long each parking space is, from tick to tick. |
| `crosswalk` | 3 | How wide a crossing is, along the road. |
| `centre` | `double` | One of `double`, `solid`, `dashed`, `none`. |
| `crosswalks` | `none` | One of `none`, `start`, `end`, `both`. |

Colours: `color` #3b3d40, `lineColor` #e4e2d8, `centreColor` #d6ad36.

### `geo:curb`

![geo:curb](images/curb.jpg)

A curb along x, its face to the road at z = 0, with a gutter at its foot.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `height` | 0.15 | How high its top is above the road. |
| `width` | 0.15 | How wide its top is. |
| `gutter` | 0.45 | The width of the gutter at its foot. 0: none. |

Colours: `color` #b3b0a8, `gutterColor` #9a9892.

### `geo:sidewalk`

![geo:sidewalk](images/sidewalk.jpg)

A sidewalk along x: a curb with its face at z = 0 and paving in slabs behind it, with a planted strip, tree pits and driveways as asked.

| Setting | As it comes | Meaning |
| --- | ---: | --- |
| `length` | 40 | How long it is, along x. |
| `width` | 3 | From the face of the curb to the back of the paving. |
| `curb` | 0.15 | How high the curb is. |
| `curbWidth` | 0.15 | How wide the top of the curb is. |
| `gutter` | 0.45 | The width of the gutter. 0: none. |
| `slab` | 1.2 | How large each slab of paving is. |
| `joint` | 0.015 | The width of the joints between slabs. |
| `strip` | 0 | The width of a planted strip between the curb and the paving. 0: none. |
| `pits` | 0 | How far apart tree pits are. 0: none. |
| `pit` | 1.2 | How large each tree pit is. |
| `drive` | 3 | How wide each driveway is. |
| `ramp` | 0.9 | How far back a driveway slopes up to the paving. |
| `seed` | 0 | Another shading of the slabs. |
| `drives` | | Where along it each driveway crosses: numbers, each a place along x. Each is `drive` wide. |

Colours: `color` #bcb9b0, `jointColor` #86837c, `curbColor` #b3b0a8, `gutterColor` #9a9892, `stripColor` #4f6f37, `pitColor` #3f3024, `edgeColor` #8f8c85.

Besides `geometry` it gives `trees`: A place for a tree in each pit, or along the planted strip.

## What stands in a street

Each stands at the origin on the ground at y = 0. A kind is the numbers it comes with; set any of them and yours is used.

    node /geo/seat geo:bench
    set kind park
    set length 2.4
    add geo
    name seat
    connect /geo/seat/geometry /obj/seat/geometry

### `geo:bench`

![geo:bench](images/bench.jpg)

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

![geo:lamp](images/lamp.jpg)

A street lamp. An arm, where it has one, reaches toward +z; `arms` sets more of them round the post.

| Kind | What it is | `height` | `arm` | `arms` | `base` |
| --- | --- | ---: | ---: | ---: | ---: |
| `acorn` | An old street lamp: a fluted iron post with an acorn-shaped lantern on top. | 4.2 | 0 | 1 | 0.2 |
| `lantern` | A gas lamp: a four-sided glass lantern with a little roof, on an iron post. | 3.4 | 0 | 1 | 0.18 |
| `globe` | A post with a round white globe: a park or a promenade. | 3.6 | 0 | 1 | 0.16 |
| `twin` | An iron post with globes on curved brackets: two as it comes, or three or four round it. | 4.4 | 0.5 | 2 | 0.22 |
| `crook` | A post that bends over at the top like a shepherd's crook, with a lantern hanging from the end. | 5 | 1.1 | 1 | 0.18 |
| `cobra` | A highway light: a tall steel pole with an arm reaching over the road and a flat head. With two arms it stands in the middle of a road. | 9 | 2.2 | 1 | 0.16 |
| `modern` | A square post with a flat head cantilevered from its top. | 6 | 0.9 | 1 | 0.14 |
| `path` | A low light beside a path: a short post with a lit band under its cap. | 1 | 0 | 1 | 0.07 |

`height`: How tall it is, to its top. `arm`: How far an arm reaches from the post. `arms`: How many arms or lanterns it has, from 1 to 4, set evenly round the post. `base`: The radius of its foot.

Colours: `color` #1f2b27, `lightColor` #fff1c8. `cobra` comes with `color` #8c9196. `modern` comes with `color` #3a3f44. `path` comes with `color` #3a3f44.

Besides `geometry` it gives `lantern`: The part of it that is lit, as a mesh of its own, for a scene to make glow. `points`: Where its lights are: places for lights of the scene.

### `geo:signal`

![geo:signal](images/signal.jpg)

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

![geo:bollard](images/bollard.jpg)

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

![geo:bin](images/bin.jpg)

A litter bin for a sidewalk or a park.

| Kind | What it is | `height` | `radius` |
| --- | --- | ---: | ---: |
| `drum` | A round litter bin with a hooded top and an opening all the way round. | 0.95 | 0.28 |
| `slatted` | A bin in a ring of wooden slats. | 0.9 | 0.3 |
| `box` | A square bin with a flat roof on four posts. | 1.05 | 0.28 |

`height`: How tall it is. `radius`: Its radius, or half its width.

Colours: `color` #2f4a3a, `slatColor` #7b5433, `topColor` #1d2023.

### `geo:hydrant`

![geo:hydrant](images/hydrant.jpg)

A fire hydrant. Its large outlet faces +z.

| Kind | What it is | `height` | `radius` |
| --- | --- | ---: | ---: |
| `pillar` | A fire hydrant: a barrel with a domed top, a hose outlet each side and a larger one in front. | 0.75 | 0.11 |

`height`: How tall it is. `radius`: The radius of its barrel.

Colours: `color` #c63a2e, `capColor` #d8d6cf.

### `geo:bike-rack`

![geo:bike-rack](images/bike-rack.jpg)

A bike rack across x, to lock a frame to.

| Kind | What it is | `width` | `height` | `tube` | `count` | `spacing` |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `hoop` | A bike rack: a steel hoop, an upside-down U, to lean a bicycle on and lock it to. | 0.6 | 0.85 | 0.025 | 1 | 0.9 |
| `wave` | A rack in one bent tube that goes up and over and under, with room for a bicycle in each bend. | 0.4 | 0.85 | 0.03 | 3 | 0.9 |
| `ring` | A post with a ring through it. | 0.45 | 0.9 | 0.02 | 1 | 0.9 |

`width`: How wide one hoop, bend or ring is. `height`: How tall it is. `tube`: The radius of its tube. `count`: How many hoops or rings stand one behind another, or how many bends a wave has. `spacing`: How far apart the hoops or rings stand.

Colours: `color` #8e9499.

### `geo:planter`

![geo:planter](images/planter.jpg)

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

![geo:meter](images/meter.jpg)

A parking meter. Its face is toward +z.

| Kind | What it is | `height` | `heads` |
| --- | --- | ---: | ---: |
| `single` | A parking meter: a post with one head. | 1.25 | 1 |
| `double` | A post with two heads, for the two spaces it stands between. | 1.25 | 2 |

`height`: How tall it is. `heads`: One head or two.

Colours: `color` #70757a, `headColor` #3d4347.

### `geo:sign`

![geo:sign](images/sign.jpg)

A sign on a post, facing +z. It has no lettering.

| Kind | What it is | `height` | `size` |
| --- | --- | ---: | ---: |
| `stop` | A stop sign: a red octagon with a white edge. | 2.1 | 0.75 |
| `yield` | A give-way sign: a white triangle, point down, with a red edge. | 2.1 | 0.9 |
| `round` | A round sign with a red ring: a limit or a ban. | 2.1 | 0.6 |
| `panel` | An upright panel: parking rules, a notice. | 2.1 | 0.45 |
| `name` | Street names: two green blades crossed at the top of a post, one for each street. | 2.7 | 0.9 |

`height`: How high its lower edge is above the ground. `size`: How wide it is.

Colours: `color` #b3261e, `borderColor` #f2f0ea, `poleColor` #8a8f94. `stop` comes with `color` #b3261e and `borderColor` #f2f0ea. `yield` comes with `color` #f2f0ea and `borderColor` #b3261e. `round` comes with `color` #f2f0ea and `borderColor` #b3261e. `panel` comes with `color` #f2f0ea and `borderColor` #2c6e3f. `name` comes with `color` #2c6e3f and `borderColor` #f2f0ea.

### `geo:mailbox`

![geo:mailbox](images/mailbox.jpg)

A post box. Its flap is toward +z.

| Kind | What it is | `height` | `width` | `depth` |
| --- | --- | ---: | ---: | ---: |
| `box` | A post box on four legs with a rounded top and a flap to pull down. | 1.25 | 0.5 | 0.5 |

`height`: How tall it is. `width`: How wide it is. `depth`: From front to back.

Colours: `color` #1e4f8f.

### `geo:tree-grate`

![geo:tree-grate](images/tree-grate.jpg)

A grate that lies round the foot of a street tree.

| Kind | What it is | `size` | `hole` | `bars` |
| --- | --- | ---: | ---: | ---: |
| `square` | An iron grate round the foot of a street tree: bars with slots between, and a hole for the trunk. | 1.2 | 0.4 | 11 |

`size`: How large it is, each way. `hole`: The width of the hole for the trunk. `bars`: How many bars it has.

Colours: `color` #35373a.
