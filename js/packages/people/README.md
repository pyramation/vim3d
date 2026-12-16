# @vim3d/people

People for Vim3D scenes. A person is one node, `geo:person`, built from a kind and a few numbers when the scene is
read: nothing is a stored model.

    node /geo/someone geo:person
    set kind commuter
    add geo
    name someone
    connect /geo/someone/geometry /obj/someone/geometry

| Setting | What it is |
| --- | --- |
| `kind` | `commuter`, `skater`, `professional`, `tourist`, `shopper`, `courier`, `jogger`, `child`: a build, clothes, a pose and colours. |
| `height`, `shoulders`, `depth`, `limbs`, `head` | The build: how tall, and how the shoulders, chest, limbs and head are scaled. |
| `pose` | `idle`, `sit-ground`, `jog`, `walk`, `swagger`, `wave`, `stroll`, `carry-board`, `ride-board`, `sit`, `look-up`. |
| `outerwear`, `hair`, `hat`, `bag`, `carries`, `glasses` | What is worn and carried, each one of a few. |
| `turns` | Turns of your own at any of thirteen joints, laid over the pose. |
| fifteen colours | `skinColor`, `hairColor`, `color` (the outerwear), `pantsColor`, `shoeColor` and the rest. |

Every kind and every choice, with pictures, is in [the catalogue](../../../docs/people/README.md).

## In a program

```ts
import { compileScene } from '@vim3d/core';
import { people } from '@vim3d/people';

const scene = compileScene(source, { contexts: people() });
```

`people(base)` adds the node to contexts another package made, so packages are stacked. The Vim3D command-line tool
has it built in. A setting a person cannot take is an `invalid-person` error that names the node.

`personParts` is the same as data (kinds, numbers, choices, colours, and the function that makes it), `poses` is the
poses by name, and `figureSolids` gives a figure as solids, each with the slot it is coloured by, for a host that
wants to draw or move the parts itself.

## Where they came from

The figure was first written for [vim3d-sf-starter](https://github.com/san-francisco-data/vim3d-sf-starter) and
carried over here as a node by its author. Like the rest of Vim3D it is BSD-3-Clause.
