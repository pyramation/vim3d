# vim3d.js

[Vim3D](https://github.com/pyramation/vim3d), the vi-style 3D modeler and scene viewer, built for the browser with Emscripten. It mounts on a `<canvas>` and runs the same scenes and commands as the desktop app.

```sh
npm install vim3d.js
```

```js
import { mount } from 'vim3d.js';

const vim3d = await mount(document.querySelector('canvas'), { scene: 'scenes/tutorial' });

vim3d.command('add sphere');                  // any line you would type after ':'
await vim3d.load('scenes/space');             // a scene that ships in the package
await vim3d.loadScene('add cube\nname box');  // a scene written in JavaScript
```

Give the canvas a size with CSS; it follows that size as it changes. Clicking the canvas gives it the keyboard, so keys reach Vim3D only while it has focus.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `scene` | `'scenes/tutorial'` | Scene to load at start; `null` starts empty |
| `files` | `files/` beside `index.js` | URL of the folder scene files are fetched from |
| `preload` | `[]` | More files to fetch at start, for commands you run later |
| `fetch` | `fetch` | How to fetch a scene file |
| `print` / `printErr` | none / `console.warn` | Where Vim3D's output and errors go |
| `locateFile` | beside `index.js` | Where to fetch `vim3d-wasm.wasm` from |
| `keyboardTarget` | canvas has focus | `(event) => boolean`, whether a key goes to Vim3D |
| `autoResize` | `true` | Follow the canvas size |

`mount` returns `{ command, load, loadScene, preload, resize, unmount, module }`. `load` and `loadScene` return promises; they fetch what the scene needs first. `module` is the Emscripten module, with its file system on `module.FS`.

Bundlers must serve `vim3d-wasm.wasm` and the `files/` folder as files. If they end up somewhere else, point `locateFile` and `files` at them.

## Scenes and their files

The scenes, objects, textures and channels from the Vim3D repository ship as plain files under `files/` (`scenes/`, `objects/`, `textures/`, `Channels/`), listed in `files/index.json`. A page fetches only the scene it loads and the files that scene names (`include`, `file`, `texture`, `load channel`, an OBJ's `mtllib`, ...), so the engine costs about 240 kB gzipped plus that scene, not the whole 3.3 MB set.

A file a typed command names later, like `:file objects/sphere.obj`, has to be fetched first with `preload`. To serve your own scenes, put them in a folder with the same layout and pass its URL as `files`; an `index.json` there is optional.

## Build

From the repository root, use Emscripten (`em++` on the path) or Docker, which runs `emscripten/emsdk`.

```sh
pnpm install
pnpm build
pnpm --filter vim3d.js demo   # then open http://localhost:8765/demo/
```

The C++ sources compile unchanged. `native/` holds what WebGL and Emscripten's legacy GL emulation leave out: display lists, `glBegin`/`glEnd` on client arrays, polygon modes, bitmap fonts and the GLUT solids.

## License

BSD-3-Clause. `native/font8x13.h` holds glyphs from freeglut under the XFree86 license, kept in that file's header.
