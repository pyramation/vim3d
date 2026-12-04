# vim3d.js

[Vim3D](https://github.com/pyramation/vim3d), the vi-style 3D modeler and scene viewer, built for the browser with Emscripten. It mounts on a `<canvas>` and runs the same scenes and commands as the desktop app.

```sh
npm install vim3d.js
```

```js
import { mount } from 'vim3d.js';

const vim3d = await mount(document.querySelector('canvas'), { scene: 'scenes/tutorial' });

vim3d.command('add sphere');            // any line you would type after ':'
vim3d.load('scenes/space');             // a scene that ships in the package
vim3d.loadScene('add cube\nname box');  // a scene written in JavaScript
```

Give the canvas a size with CSS; it follows that size as it changes. Clicking the canvas gives it the keyboard, so keys reach Vim3D only while it has focus.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `scene` | `'scenes/tutorial'` | Scene to load at start; `null` starts empty |
| `print` / `printErr` | none / `console.warn` | Where Vim3D's output and errors go |
| `locateFile` | beside `index.js` | Where to fetch `vim3d-wasm.wasm` and `vim3d-wasm.data` from |
| `keyboardTarget` | canvas has focus | `(event) => boolean`, whether a key goes to Vim3D |
| `autoResize` | `true` | Follow the canvas size |

`mount` returns `{ command, load, loadScene, resize, unmount, module }`. `module` is the Emscripten module, with its file system on `module.FS`.

Bundlers must serve `vim3d-wasm.wasm` and `vim3d-wasm.data` as files. If they end up somewhere else, point `locateFile` at them.

## Scenes in the package

The scenes, objects, textures and channels from the Vim3D repository ship in the package's file system under `/scenes`, `/objects`, `/textures` and `/Channels`.

## Build

The build needs Emscripten (`em++` on the path) or Docker, which runs `emscripten/emsdk`.

```sh
cd js
pnpm install
pnpm build
pnpm --filter vim3d.js demo   # then open http://localhost:8765/demo/
```

The C++ sources compile unchanged. `native/` holds what WebGL and Emscripten's legacy GL emulation leave out: display lists, `glBegin`/`glEnd` on client arrays, polygon modes, bitmap fonts and the GLUT solids.

## License

BSD-3-Clause. `native/font8x13.h` holds glyphs from freeglut under the XFree86 license, kept in that file's header.
