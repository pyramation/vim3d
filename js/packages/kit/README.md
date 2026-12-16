# @vim3d/kit

What a package of Vim3D assets is made with. `@vim3d/buildings`, `@vim3d/streets` and the packages after them
build their parts with these, so that a part is written the same way whichever package it is in.

| | |
|---|---|
| `Mesh` | A mesh with a colour at every corner, built from flat faces (`face`), boxes (`box`), bars (`beam`), shapes turned about a line (`lathe`) and other parts set in place (`place`, `add`). |
| `tube`, `arc`, `plate` | A round bar along a line of points, points round part of a circle, a flat plate facing out. |
| `made`, `Made`, `Places` | What a node gives: a mesh, or places to put things (`geo:copy` takes them). |
| `setUp`, `PartKind` | A part's kind, and readers of its numbers, colours, words and choices: the kind's own unless the scene sets them. What is wrong with a setting is an error that names the node and the setting. |
| `colorOf`, `reader`, `oneOf`, `shade`, `isOn` | The readers themselves, for a part with no kinds. |
| `loftRings`, `loftPoints`, `facetedBox`, `facetedPrism`, `facetedDome`, `quadSlab`, `strut`, `xDisc`, `transformMesh` | Low-poly solids: closed, flat-shaded and wound outward, lofted from rings or cut as boxes, prisms, slabs and struts. Cars and people are built from them. |
| `PartDefinition`, `withKinds` | A kind written where it is used: a node's `definition`, laid over the kind it is `from`. `withKinds` adds a host's definitions to parts as kinds by name. |
| `Part`, `partNodeTypes`, `withNodes` | A part as data (its kinds, numbers, choices, colours and the function that makes it), a list of them made into node types, and those added to a host's contexts. A package's nodes and its catalogue are both made from its parts. |
| `catalogPart`, `partMarkdown`, `pictureRow`, `pictureRows`, `sceneHeader` | A package's catalogue: a part described as data, its section of the page, and scenes that picture its kinds in rows. |
| `lettering`, `written` | Letters as strokes on a grid, and a line of them written on any flat face. |
| `chance` | A number from 0 to 1 that is always the same for the same whole numbers. |

[Digital assets](../../../docs/assets.md) is the guide: what a kind and a definition are, and a whole package
written out. A part is a function from a scene's settings to a mesh:

```ts
import { type Made, made, type PartKinds, type Props, setUp } from '@vim3d/kit';

const crateKinds: PartKinds = {
  small: { about: 'A small crate.', numbers: { size: 0.4 } },
  large: { about: 'A large crate.', numbers: { size: 0.9 } },
};

export function crateMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, crateKinds, { color: '#9a7b4f' });
  const size = read('size', 0.1, 5);
  mesh.box([-size / 2, 0, -size / 2], [size / 2, size, size / 2], tone('color'));
  return made(mesh);
}
```
