# @vim3d/structures

Structures for Vim3D scenes. A bridge or a viaduct is one node, built from a kind and a few numbers when the scene is
read: nothing is a stored model.

    node /geo/bridge geo:bridge
    set kind suspension
    add geo
    name bridge
    connect /geo/bridge/geometry /obj/bridge/geometry

| Node | Kinds | What it takes |
| --- | --- | --- |
| `geo:bridge` | `suspension`, `grand`, `footbridge` | The main span and the side spans, the width and height of the deck, the towers (height, tiers, crossbars), the cables and hangers, lanes and walkways, a deck of `girder` or `truss`, and seven colours. It gives `lamps`: a place at the top of each tower leg. |
| `geo:viaduct` | `road`, `rail`, `arches` | Its length, width and height, how far apart its piers are, a deck on `beams` or `arches`, lanes or tracks, a parapet, and eight colours. |

Both take `far`: from further off than that, what is too fine to see is not drawn. Both take a `definition`, a kind
written in the scene. Every kind and every setting, with pictures, is in
[the catalogue](../../docs/structures/README.md).

## In a program

```ts
import { compileScene } from '@vim3d/core';
import { structures } from '@vim3d/structures';

const scene = compileScene(source, { contexts: structures() });
```

`structures(base)` adds the nodes to contexts another package made, so packages are stacked. The Vim3D command-line
tool has it built in. A setting a structure cannot take is an `invalid-structure` error that names the node.

`structureParts` is the same as data (kinds, numbers, choices, colours, and the function that makes each), and
`bridgeBuilt` and `viaductBuilt` give a structure whole and as it is seen from far off.

## Where they came from

The suspension bridge was first written for [vim3d-sf-starter](https://github.com/san-francisco-data/vim3d-sf-starter),
where two real bridges were two settings of one generator. Here it has kinds of its own and none of the real ones.

## License

BSD-3-Clause
