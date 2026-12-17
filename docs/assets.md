# Digital assets

A digital asset is a node that builds something whole (a street, a car, a person, a house, a tree, a sky) from a few
settings, when the scene is read. Nothing is a stored model. What a node builds is written down as data, a
**definition**, and the definitions a package comes with are its **kinds**.

This page says how that works for every asset, and how to add your own. Each package has a page of its own that
pictures every kind it has:

| Package | What it holds | Its page |
| --- | --- | --- |
| `@vim3d/streets` | Streets, junctions and grids of blocks, and everything that lies or stands in a street. | [streets](streets/README.md) |
| `@vim3d/vehicles` | Cars, vans, a bus, motorcycles and trams. | [vehicles](vehicles/README.md) |
| `@vim3d/people` | People by kind, with builds, clothes, hair, hats, bags and poses. | [people](people/README.md) |
| `@vim3d/buildings` | Buildings, rows of houses, and their windows, doors, roofs and ornament. | [buildings](buildings/README.md) |
| `@vim3d/structures` | Suspension bridges and viaducts. | [structures](structures/README.md) |
| `@vim3d/parks` | Playgrounds and what is in them, fountains, monuments, steps and paved squares. | [parks](parks/README.md) |
| `@vim3d/plants` | Trees, palms, shrubs, flowers, lawns, hedges and beds. | [plants](plants/README.md) |
| `@vim3d/patterns` | Skies, clouds, water and surfaces. | [patterns](patterns/README.md) |

`@vim3d/assets` is all of them in one call, and the `vim3d-cli` commands have it built in: a scene uses any of these
nodes with nothing to import. The [starter](../starter/README.md) is ten scenes that do.

## Four ways to say what you want

Each is a step further from what the package comes with. All four give the same thing for the same words, and the
same `seed` always gives the same result.

### 1. A kind

    node /geo/cab geo:car
    set kind taxi

A kind is a whole thing: every number, choice and colour it needs. A node with no `kind` set is its first kind, so
a node with nothing set still builds.

### 2. A kind, with settings changed

    node /geo/cab geo:car
    set kind taxi
    set length 5.2
    set wheels wire
    set color "#2c4a78"

Every number, choice and colour of a kind is a setting of the node, by the same name. One that is set is used in
place of the kind's. Each package's page lists them, with what each means and the range it may be in.

### 3. A definition, written in the scene

    node /geo/cab geo:car
    set definition {"from": "sedan", "numbers": {"length": 5.2, "ride": 0.1}, "choices": {"top": "sign", "livery": "checker"}, "colors": {"color": "#e3ad1f"}}

A `definition` is a kind written where it is used. It is the way to keep one thing's settings together, to copy
from scene to scene, or to make with a program. For the nodes below it is laid over the kind it is `from` (left
out: the node's `kind`, or its first), so it says only what differs:

| In a definition | What it is |
| --- | --- |
| `from` | The kind it starts as. |
| `numbers` | Numbers of that kind, by name. A name the kind does not have is an error. |
| `choices` | Words the node takes from a few (`top`, `hat`, `pose`), by name. |
| `colors` | Colours, by name, as `"#rrggbb"`. |
| `words` | What is written on it (a sign's `text`), by name. |

A setting of the node is still laid over the definition, and what is wrong in one is an error that names the node
and the setting.

These nodes take a definition of this shape: `geo:car`, `geo:motorcycle`, `geo:tram`, `geo:person`, `geo:bridge`, `geo:viaduct`, `geo:playground`, `geo:swings`, `geo:slide`, `geo:climber`, `geo:fountain`, `geo:monument`, `geo:steps`, `geo:plaza`, and the things
that stand in a street: `geo:bench`, `geo:lamp`, `geo:signal`, `geo:bollard`, `geo:bin`, `geo:hydrant`,
`geo:bike-rack`, `geo:planter`, `geo:meter`, `geo:sign`, `geo:mailbox`, `geo:tree-grate`, `geo:shelter`,
`geo:pole`, `geo:cone`, `geo:barrier`, `geo:newsbox`, `geo:cover` and `geo:patch`.

The larger assets have definitions of their own shape, because they are made of more than numbers. Each is
described on its package's page and in [the specification](SPEC.md):

| Node | Its definition is |
| --- | --- |
| `geo:street` | A road, a sidewalk, and a list of what stands along it and how often. |
| `geo:road` | Its `section`: its lanes from curb to curb, each a few words. |
| `geo:building` | Rules that divide a facade into floors and bays, and the parts that go in them. |
| `geo:plant` | A skeleton of stems that branch, and what grows on them. |
| `geo:pattern`, `geo:clouds`, `geo:water` | Expressions for the colour, height and gloss of every point of a surface. |

### 4. Kinds of your own, by name

A program that reads scenes (a host) gives definitions names, and they are then kinds like any other:

```ts
import { assets, withSkies } from '@vim3d/assets';
import { compileScene } from '@vim3d/core';

const contexts = assets([], {
  kinds: {
    'geo:car': { patrol: { from: 'sedan', choices: { top: 'sign' }, colors: { color: '#101820' } } },
    'geo:person': { guard: { from: 'professional', choices: { hat: 'cap' } } },
    'geo:bench': { long: { from: 'park', numbers: { length: 4 } } },
  },
});
const scene = compileScene(source, { contexts, readFile: withSkies() });
```

    node /geo/car geo:car
    set kind patrol

A street can stand a kind of yours along itself (`"props": {"kind": "long"}` in its furniture). The packages for
streets, buildings, plants and patterns take whole definitions of their own the same way: `streets(base, { kinds })`,
`buildings(base, { kinds })`, `plants(base, { kinds })`, `patterns(base, { kinds })`.

## Pictures and example scenes

The pictures on these pages are not in this repository. They are in [the gallery](https://github.com/vim3d/gallery),
each beside the scene that made it, so that the software stays small to clone. A package's page is written, and
its pictures rendered, by its script:

    VIM3D_GALLERY=../gallery node packages/people/scripts/catalog.mjs --render

`VIM3D_GALLERY` is a checkout of the gallery (left out: a folder named `gallery` beside this repository). The script
writes the page here and the pictures and scenes there, so a change to how something looks is a change to both.
Without a checkout the page alone is written. The tests look for every picture a page shows wherever a checkout is
at hand, as it is in CI.

## Many of one thing

An asset is made once and drawn at many places. A street does this for you: it makes each lamp, bench, car and
person once and draws it wherever one stands, so a street of a hundred cars costs little more than a street of
sixteen. To do it yourself, connect an asset and a list of places to `geo:copy` with `set instances on`. A street
gives the places of its trees and its lamps for this.

From far off, less is drawn: `far` on a street, a junction or a grid leaves out what is small, and `detail` on a
row of houses draws them as panels or plain masses.

## A package of your own

A package is a list of parts, each written as data: its kinds, its choices, its colours, and one function that
turns settings into a mesh. [`@vim3d/kit`](../packages/kit/README.md) has what that function is written with
and makes the nodes from the list:

```ts
import { type ExtensionContextDefinition } from '@vim3d/core';
import { type Made, made, type Part, type PartKinds, partNodeTypes, type Props, setUp, withNodes } from '@vim3d/kit';

const crateKinds: PartKinds = {
  small: { about: 'A small crate.', numbers: { size: 0.4 } },
  large: { about: 'A large crate with its lid off.', numbers: { size: 0.9 }, choices: { lid: 'open' } },
};
const crateColors = { color: '#9a7b4f' };

function crate(props: Props, node: string): Made {
  const { read, tone, pick, mesh } = setUp(props, node, crateKinds, crateColors, 'invalid-crate');
  const size = read('size', 0.1, 5), open = pick('lid', ['shut', 'open']) === 'open';
  mesh.box([-size / 2, 0, -size / 2], [size / 2, size, size / 2], tone('color'), false, open ? 't' : '');
  return made(mesh);
}

export const crateParts: readonly Part[] = [{
  type: 'geo:crate', group: 'boxes', about: 'A wooden crate, standing on the ground about the origin.',
  kinds: crateKinds, choices: { lid: ['shut', 'open'] }, colors: crateColors,
  make: (props, node) => ({ geometry: crate(props, node) }),
}];

export const crates = (base: readonly ExtensionContextDefinition[] = []) => withNodes(base, partNodeTypes(crateParts));
```

That is a whole package. `geo:crate` takes `kind`, `size`, `lid`, `color` and a `definition`; a setting out of
range is an `invalid-crate` error that names the node; and `compileScene(source, { contexts: crates(assets()) })`
adds it to the rest. `catalogPart`, `pictureRow` and `partMarkdown` from the kit write its page, the way the
vehicles and people pages are written.

### Using it from the command line

A project does not need to publish a package or change Vim3D to have nodes of its own. Write the package as
one module whose default export takes the contexts and Vim3D's tools, and name it to the tool:

```sh
vim3d check scenes/quay.vim3d --use assets/crates.mjs
vim3d view scenes/quay.vim3d --use assets/crates.mjs
```

```js
// assets/crates.mjs: the same package, with nothing to import
export default function crates(base, { kit }) {
  const { made, partNodeTypes, setUp, withNodes } = kit;
  // ... crateKinds, crateColors, crate and crateParts as above ...
  return withNodes(base, partNodeTypes(crateParts));
}
```

`tools` is `{ core, kit }`. The module is given them, so the one file runs in the tool and in the browser, and
`vim3d view` draws the scene again whenever the module is saved. `--use` may be given more than once.
[`starter/own`](../starter/own) has this package whole, with a scene that uses it.

![Crates from a project's own package](https://raw.githubusercontent.com/vim3d/gallery/main/starter/crates.jpg)

What makes an asset a good one, as the packages here hold to:

- **Kinds are data.** A kind is numbers, choices and colours, never a branch in code that a scene cannot reach.
- **Every number has a name, a meaning and a range**, and the page says all three.
- **The same settings give the same thing**, on any machine: what varies comes from `seed`.
- **It stands on the ground about the origin**, in metres, so that it can be put anywhere.
- **It is light enough to draw by the hundred**, and made once however many are drawn.
- **A test holds its page to its code**, so the page cannot go out of date.
