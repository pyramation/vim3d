# @vim3d/buildings

Buildings for [Vim3D](https://github.com/pyramation/vim3d) scenes, made by rules that cut a shape into parts.

Install the nodes by passing `buildings()` as the `contexts` of whatever compiles the scene:

```ts
import { compileScene } from '@vim3d/core';
import { buildings } from '@vim3d/buildings';

const scene = compileScene({ path: 'street.vim3d', text }, { contexts: buildings() });
```

The Vim3D command line installs them for every scene. The nodes and the rule language are described under
"Buildings" in the [specification](https://github.com/pyramation/vim3d/blob/master/docs/SPEC-2.md).
