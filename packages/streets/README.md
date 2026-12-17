# @vim3d/streets

The ground between buildings for [Vim3D](https://github.com/vim3d/vim3d) scenes: roads, curbs and sidewalks, lamp posts, signals, benches and the rest of a street's furniture, whole streets by kind, the junctions where they meet, and grids of blocks.

Nothing here is a stored model. Each thing is a node that builds itself from a few numbers when the scene is read, and a street makes each of its parts once and draws it at every place it stands.

## A street

```
node /geo/street geo:street
set kind main
set length 90
add geo
name street
connect /geo/street/geometry /obj/street/geometry
```

The kinds are `residential`, `main`, `avenue`, `bikeway`, `transit`, `cable`, `streetcar`, `alley` and `path`. A street runs along x with the middle of its road at z = 0. `road` and `walk` change its road and its sidewalks, `trees` how far apart its tree pits are, `cars` how many of its parking spaces are taken and `traffic` how busy its lanes are (each from 0 to 1), and `furniture` what stands along it; `definition` is a street written out whole. Each kind is pictured, with what it sets, in [the catalogue](https://github.com/vim3d/vim3d/blob/master/docs/streets/README.md).

Besides `geometry` a street gives `lanterns` (the lit part of every lamp and signal, to make glow), `trees` (a place for a tree in every pit) and `lamps` (where every light is).

```
node /geo/street geo:street
set kind residential
add geo
name street
connect /geo/street/geometry /obj/street/geometry
add geo
name lanterns
emission 5 4.2 2.6 1
connect /geo/street/lanterns /obj/lanterns/geometry
```

## Where streets meet

`geo:junction` is a crossroads (`cross`), a `tee` or a `bend`, with rounded curbs at its corners, a crossing over each way in, and stop signs or signals. With a `length` it has a street on each way in: `street` along x, `cross` along z.

```
node /geo/corner geo:junction
set street main
set cross residential
set length 30
set control signals
add geo
name corner
connect /geo/corner/geometry /obj/corner/geometry
```

`geo:grid` is blocks of streets with a junction wherever two meet. Its `lots` are places to build, each facing its street, and it gives `trees`, `lamps` and `lanterns` for all its streets together. Every junction of one shape and every street of one direction is made once and drawn at all its places, so a large grid is made as little as a small one.

```
node /geo/town geo:grid
set columns 3
set rows 2
set control stop
add geo
name town
connect /geo/town/geometry /obj/town/geometry
node /geo/houses geo:row
connect /geo/town/lots /geo/houses/points
add geo
name houses
connect /geo/houses/geometry /obj/houses/geometry
add geo
name glass
roughness 0.08
connect /geo/houses/glass /obj/glass/geometry
```

`geo:row` is `@vim3d/buildings`': a different house on every lot, its front to its street. `geo:copy` with `orient horizontal` stands any one thing on each lot instead.

## A road by its lanes

A road is a kind, or a `section`: its lanes from the left curb to the right, each a few words. The lines between them follow from the lanes (yellow between opposite ways, white dashes between lanes that go the same way, an unbroken line beside a bike or bus lane), and a line named between two lanes is painted in place of the one they call for.

```
node /geo/road geo:road
set section ["parking", "bike green", "buffer posts", "drive", "yellow solid-dashed", "drive", "bike", "parking angle 5"]
set length 60
set crosswalks both
set stops both
set covers 25
set wear 0.4
add geo
name road
connect /geo/road/geometry /obj/road/geometry
```

`covers` and `drains` put manholes and storm drains in it, and `wear` mends, cracks and potholes. A street takes the same through its `road`: `set road {"kind": "protected"}`.

A light at every lamp of a street is one light of the scene, given the street's `lamps`:

```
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
```

## The parts

Each is a node of its own, standing at the origin on the ground:

| Node | Kinds |
| --- | --- |
| `geo:road` | `two-way`, `one-way`, `four-lane`, `turn-lane`, `country`, `bike-lanes`, `green-lanes`, `protected`, `transit`, `boulevard`, `cable`, `streetcar`, or a `section` of your own |
| `geo:curb`, `geo:sidewalk` | Gutters, painted curbs, a planted strip, tree pits, driveways, and ten pavings: `slabs`, `scored`, `plain`, `tinted`, `brick`, `herringbone`, `basket`, `flags`, `setts`, `checker` |
| `geo:line` | `solid`, `dashed`, `dotted`, `double`, `solid-dashed`, `dashed-solid`, `double-dashed`, `wide`, in any paint, straight or along a path |
| `geo:marking` | `arrow`, `left`, `right`, `left-straight`, `straight-right`, `bike`, `bike-lane`, `sharrow`, `diamond`, `stop-bar`, `yield`, `zebra`, `ladder`, `lines`, `hatch`, `word` |
| `geo:cover` | `manhole`, `drain`, `utility`, `valve`, `vault` |
| `geo:patch` | `patch`, `trench`, `crack`, `pothole`, `stain` |
| `geo:lamp` | `acorn`, `lantern`, `globe`, `twin`, `triple`, `crook`, `cobra`, `modern`, `path` |
| `geo:signal` | `post`, `mast`, `walk` |
| `geo:bench` | `park`, `backless`, `modern`, `slab` |
| `geo:bollard` | `post`, `dome`, `bell`, `stone` |
| `geo:bin` | `drum`, `slatted`, `box` |
| `geo:bike-rack` | `hoop`, `wave`, `ring` |
| `geo:planter` | `box`, `trough`, `round`, `timber` |
| `geo:sign` | `stop`, `yield`, `round`, `panel`, `name`, `speed`, `oneway`, `warning`, `bus` |
| `geo:shelter` | `glass`, `canopy`, `classic` |
| `geo:pole` | `wood`, `double`, `service` |
| `geo:cone` | `cone`, `tall`, `drum`, `post` |
| `geo:barrier` | `sawhorse`, `jersey`, `water`, `rail`, `fence` |
| `geo:newsbox` | `box`, `rack`, `cabinet` |
| `geo:meter`, `geo:hydrant`, `geo:mailbox`, `geo:tree-grate` | |

A kind is the numbers it comes with. Set any of them, or a colour, and yours is used:

```
node /geo/light geo:lamp
set kind twin
set arms 3
set height 5
set color "#20303a"
add geo
name light
connect /geo/light/geometry /obj/light/geometry
add geo
name glow
emission 4 3.5 2.2 1
connect /geo/light/lantern /obj/glow/geometry
```

A sign says what you write on it (capital letters, figures and hyphens; a `/` starts a new line):

```
node /geo/limit geo:sign
set kind speed
set text "SPEED/LIMIT/15"
node /geo/corner geo:sign
set kind name
set text "HAIGHT ST"
set cross "ASHBURY ST"
```

Utility poles are joined by their wires. A street stands them evenly along its length, so the wires run the whole of it; in a `geo:junction` or a `geo:grid` they keep to one side of each street and cross every junction:

```
node /geo/street geo:street
set furniture [{"type": "geo:pole", "props": {"kind": "wood"}, "every": 30, "sides": "left"}]
```

## Cars, motorcycles and trams

A street parks cars along its curbs and drives them in its lanes (`cars` and `traffic`, each from 0 to 1), and runs
trams in the lanes that have `tracks` or a `cable`. The vehicles themselves are
[`@vim3d/vehicles`](../vehicles/README.md): `geo:car`, `geo:motorcycle` and `geo:tram`, each a node to stand where
you like. A street makes each kind once and draws it at every place one stands.

## People

A street has people on its sidewalks (`people`, from 0 to 1): some walking one way or the other, some standing. With `time`, which an expression can drive (`expr /geo/street/time "$T"`), those who walk go along it in step and its traffic drives. With
no sidewalk and no cars, a path, they walk on the road itself. Each is a `geo:person` from [`@vim3d/people`](../people/README.md); a few are made and each is drawn
wherever one stands.

## Installing the nodes

```ts
import { streets } from '@vim3d/streets';

compileScene(source, { contexts: streets() });
```

`streets()` adds the street's own nodes. For `geo:car`, `geo:motorcycle` and `geo:tram` as nodes of a scene, add
`vehicles()` from `@vim3d/vehicles` too: `streets(vehicles())`. A street parks and drives them either way, and has
people on its sidewalks whether or not `people()` from `@vim3d/people` is added.

`streets(base, { kinds })` adds to contexts a host already has, and takes streets of its own by name. The `vim3d-cli` and `vim3d-blender` commands have them installed. `streetParts` is the table the nodes are made from, and `streetCatalog()` describes everything as data.
