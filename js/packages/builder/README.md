# @vim3d/builder

Write Vim3D scene files from code.

A program that works out a scene from a survey, a plan or a dataset should hand Vim3D boxes and extrusions, not
triangles. This package writes the compact Spec 2 commands for them and checks names and tags as it goes. It has no
dependencies and does not render anything: the result is scene text for `vim3d-cli`, `@vim3d/core` or any Vim3D
player.

```ts
import { writeFileSync } from 'node:fs';
import { SceneBuilder } from '@vim3d/builder';

const scene = new SceneBuilder()
  .raw('world sky on\nworld sun on')
  .box({ name: 'post', size: [0.3, 2.4, 0.3], at: [1, 1.2, 4], material: { diffuse: [0.6, 0.6, 0.6], roughness: 0.85 } })
  .extrude({ name: 'slab', footprint: [[0, 0], [8, 0], [8, 5], [0, 5]], height: 0.3, base: 2.7, tags: ['floor'] })
  .extrude({ name: 'wall-fill', footprint: [[0, 0], [8, 0], [8, 0.2], [0, 0.2]], height: 2.7, tags: ['section'], hidden: true })
  .camera({ name: 'Front', position: [4, 2, 14], lookat: [4, 1.5, 0], fovy: 40 });

writeFileSync('house.vim3d', scene.text());
```

## Calls

| Call | Writes |
| --- | --- |
| `box({ name, size: [w, h, d], ... })` | a `geo:box`, centred on its origin |
| `extrude({ name, footprint: [[x, z], ...], height, base?, ... })` | a `geo:extrude` |
| `mesh({ name, positions, indices?, colors?, ... })` | a `geo:mesh`, for shapes that are neither |
| `camera({ name, position, lookat, fovy?, znear?, zfar? })` | a camera |
| `instance({ path, name, at?, rotate?, scale? })` | `import PATH as NAME`: an independent copy of another scene file |
| `include(path)` | a textual `include` |
| `raw(text)` | scene text as it is: world settings, lights, anything else |
| `comment(text)` | `#` lines |
| `text()` | the scene file |

Every solid also takes `at`, `rotate` (`[degrees, x, y, z]`), `scale`, `material` (`diffuse`, `roughness`,
`metalness`, `emission`, `transmission`, `ior`, `texture`), `tags` and `hidden`.

`hidden: true` writes `hide`: the object is in the scene but not drawn until a viewer shows it, for example by tag
with `tagVisibility` in `@vim3d/threejs`. That is how a drawing view can carry solids the ordinary views leave out.

Use a box or an extrusion wherever the shape is one. A box is nine short lines; the same box as a mesh is 24 numbers
and 36 indices, and a scene of thousands of them is megabytes of points nobody can read or diff.

## The Python twin

`python/vim3d_builder` in the Vim3D repository has the same calls with the same names and writes the same text, digit
for digit. `conformance/builder/` holds the cases both are tested against.

## Numbers

Numbers keep three decimal places by default (`new SceneBuilder({ precision: 4 })` to change it), lose trailing
zeros, and round halves away from zero. `formatNumber(value, precision)` is exported.
