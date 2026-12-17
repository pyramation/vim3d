# @vim3d/parks

Parks for Vim3D scenes. A playground, a fountain, a monument, steps or a paved square is one node, built from a kind
and a few numbers when the scene is read: nothing is a stored model.

    node /geo/play geo:playground
    set kind neighbourhood
    add geo
    name play
    connect /geo/play/geometry /obj/play/geometry

| Node | Kinds | What it is |
| --- | --- | --- |
| `geo:playground` | `neighbourhood`, `pocket`, `adventure` | A fenced playground with a gate: swings, slides, things to climb and stepping pods set out on a soft floor. `seed` sets them out another way. |
| `geo:swings` | `pair`, `row`, `tot` | Swings on a frame. `swing`, in degrees, can be driven through time. |
| `geo:slide` | `straight`, `wave`, `tot` | A platform, a ladder and a chute. |
| `geo:climber` | `dome`, `net`, `helix` | A dome of bars, a mast with a net of rope, a winding ramp of rungs. |
| `geo:fountain` | `basin`, `tiered`, `square` | A pool with a rim, bowls on a stem, jets. Gives its `stone` and its `water` apart. |
| `geo:monument` | `statue`, `column`, `obelisk` | A stepped base with a bronze figure, a column or a needle of stone. The figure is a `geo:person` of `@vim3d/people`, in any of four poses. |
| `geo:steps` | `flight`, `terrace`, `ramp` | Steps with walls, open, or with rails; one long tread is a ramp. |
| `geo:plaza` | `square`, `court`, `terrace` | Paving in panels or in two stones; raised, it has steps across its front. |

Every kind and every setting, with pictures, is in [the catalogue](../../docs/parks/README.md).

## In a program

```ts
import { compileScene } from '@vim3d/core';
import { parks } from '@vim3d/parks';

const scene = compileScene(source, { contexts: parks() });
```

`parks(base)` adds the nodes to contexts another package made, so packages are stacked. The Vim3D command-line tool
has it built in. A setting a part cannot take is an `invalid-park` error that names the node.

`parkParts` is the same as data (kinds, numbers, choices, colours, and the function that makes each).

## Where they came from

The playground, the monuments and the fountains were first written for
[vim3d-sf-starter](https://github.com/san-francisco-data/vim3d-sf-starter) as fixed things in one square. Here each is
rewritten on the kit as a node with kinds, and none is a real place.

## License

BSD-3-Clause
