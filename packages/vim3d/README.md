# vim3d

## Command line

With Node.js 24 or newer:

```sh
npm install -g vim3d
vim3d check path/to/scene.vim3d
vim3d view path/to/scene.vim3d
```

See the [CLI reference](https://github.com/vim3d/vim3d/tree/master/packages/cli#readme)
for render, eval, photo, and tile commands. Use `vim3d` in place of `vim3d-cli`.

## Browser API

This package re-exports [`vim3d.js`](https://www.npmjs.com/package/vim3d.js), the Emscripten build that runs Vim3D on a canvas in the browser.

```js
import { mount } from 'vim3d';

const vim3d = await mount(document.querySelector('canvas'));
```

See the [vim3d.js README](https://github.com/vim3d/vim3d/tree/master/packages/vim3d.js) for the options and the API.
