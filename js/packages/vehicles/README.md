# @vim3d/vehicles

Vehicles for Vim3D scenes: cars, vans, a bus, motorcycles and trams. Each is a node with kinds, numbers, choices and
colours, and nothing is a stored model.

    node /geo/cab geo:car
    set kind taxi
    add geo
    name cab
    connect /geo/cab/geometry /obj/cab/geometry

| Node | What it makes |
| --- | --- |
| `geo:car` | A car, a van, a pickup or a bus, by `kind`, with its livery, wheels and what it carries on top as choices. |
| `geo:motorcycle` | A motorcycle, by `kind`. |
| `geo:tram` | A car that runs on rails in the street: a streetcar or a cable car. |

Every kind, with pictures and every setting, is in [the catalogue](../../../docs/vehicles/README.md).

## In a program

```ts
import { compileScene } from '@vim3d/core';
import { vehicles } from '@vim3d/vehicles';

const scene = compileScene(source, { contexts: vehicles() });
```

`vehicles(base)` adds the nodes to contexts another package made, so packages are stacked:
`streets(vehicles())`. The Vim3D command-line tool has them built in. A setting a vehicle cannot take is an
`invalid-vehicle` error that names the node.

`vehicleParts` is the same vehicles as data (kinds, numbers, choices, colours, and the function that makes each), and
`vehicleCatalog()` is that with a scene that pictures each. `@vim3d/streets` uses `vehicleParts` to park and drive
them.

## Where they came from

The cars and the motorcycle were first written for
[vim3d-sf-starter](https://github.com/san-francisco-data/vim3d-sf-starter) and carried over here as nodes by their
author. Like the rest of Vim3D they are BSD-3-Clause.
