# vim3d

[Vim3D](https://github.com/pyramation/vim3d) is a vi-style 3D modeling, animation and scene viewer written in C++ and OpenGL.

This package re-exports [`vim3d.js`](https://www.npmjs.com/package/vim3d.js), the Emscripten build that runs Vim3D on a canvas in the browser.

```js
import { mount } from 'vim3d';

const vim3d = await mount(document.querySelector('canvas'));
```

See the [vim3d.js README](https://github.com/pyramation/vim3d/tree/master/js/packages/vim3d.js) for the options and the API.
