# @vim3d/streets

The ground between buildings for [Vim3D](https://github.com/pyramation/vim3d) scenes: roads, curbs and sidewalks, lamp posts, signals, benches and the rest of a street's furniture, and whole streets by kind.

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

The kinds are `residential`, `main`, `avenue`, `alley` and `path`. A street runs along x with the middle of its road at z = 0. `road` and `walk` change its road and its sidewalks, `trees` how far apart its tree pits are, and `furniture` what stands along it; `definition` is a street written out whole. Each kind is pictured, with what it sets, in [the catalogue](https://github.com/pyramation/vim3d/blob/master/docs/streets/README.md).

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

## The parts

Each is a node of its own, standing at the origin on the ground:

| Node | Kinds |
| --- | --- |
| `geo:road`, `geo:curb`, `geo:sidewalk` | The ground: paint, gutters, slabs, a planted strip, tree pits, driveways. |
| `geo:lamp` | `acorn`, `lantern`, `globe`, `twin`, `crook`, `cobra`, `modern`, `path` |
| `geo:signal` | `post`, `mast`, `walk` |
| `geo:bench` | `park`, `backless`, `modern`, `slab` |
| `geo:bollard` | `post`, `dome`, `bell`, `stone` |
| `geo:bin` | `drum`, `slatted`, `box` |
| `geo:bike-rack` | `hoop`, `wave`, `ring` |
| `geo:planter` | `box`, `trough`, `round`, `timber` |
| `geo:sign` | `stop`, `yield`, `round`, `panel`, `name` |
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

## Installing the nodes

```ts
import { streets } from '@vim3d/streets';

compileScene(source, { contexts: streets() });
```

`streets(base, { kinds })` adds to contexts a host already has, and takes streets of its own by name. The `vim3d` and `vim3d-blender` commands have them installed. `streetParts` is the table the nodes are made from, and `streetCatalog()` describes everything as data.
