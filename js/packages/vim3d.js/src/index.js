import { createLoader, normalize, references, sceneReferences } from './files.js';
import createVim3dModule from './vim3d-wasm.js';

/**
 * Starts vim3d on a canvas: the scene runs live, keys reach it while the
 * canvas has focus, and the drawing follows the canvas's CSS size. Only the
 * scene and the files it refers to are fetched, from `files`.
 */
export async function mount(canvas, options = {}) {
  const {
    scene = 'scenes/tutorial',
    files = new URL('./files/', import.meta.url).href,
    preload = [],
    fetch: fetchFn,
    print = () => {},
    printErr = (text) => console.warn(text),
    locateFile,
    keyboardTarget,
    autoResize = true
  } = options;

  const base = new URL(files.endsWith('/') ? files : files + '/', globalThis.location?.href);
  const loader = createLoader(base, fetchFn || globalThis.fetch.bind(globalThis));
  // defines stay in the engine from one loaded scene to the next, so later scenes are read with them
  let defines = new Map();
  const scan = async (fetchFiles) => {
    const next = new Map(defines);
    await fetchFiles(next);
    defines = next;
  };
  await Promise.all([scan((d) => loader.preload(scene ? [scene] : [], d)), loader.preload(preload)]);

  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  // GLUT stops the default of mousedown, which is what would focus the canvas
  const focus = () => canvas.focus();
  canvas.addEventListener('pointerdown', focus);

  let observer = null;
  let module = null;
  const unmount = () => {
    if (observer) observer.disconnect();
    canvas.removeEventListener('pointerdown', focus);
    if (module) module.detach();
  };

  module = await createVim3dModule({
    canvas,
    arguments: scene ? [normalize(scene)] : [],
    preRun: [(m) => loader.attach(m.FS)],
    print,
    printErr,
    keyboardTarget,
    onExit: unmount,
    locateFile: locateFile || ((path) => new URL(path, import.meta.url).href)
  });

  const resize = (width = canvas.clientWidth, height = canvas.clientHeight) => {
    if (width > 0 && height > 0) module._vim3d_resize(Math.round(width), Math.round(height));
  };
  observer = autoResize && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (observer) observer.observe(canvas);

  const run = (path) => module.ccall('vim3d_load', null, ['string'], [path]);

  return {
    module,
    resize,
    command: (line) => module.ccall('vim3d_command', null, ['string'], [line]),
    preload: (paths) => loader.preload(paths),
    async load(path) {
      await scan((d) => loader.preload([path], d));
      run(normalize(path));
    },
    async loadScene(text, path = '/scenes/inline') {
      await scan((d) => loader.preloadScene(text, path, d));
      const dir = path.slice(0, path.lastIndexOf('/'));
      if (dir) module.FS.mkdirTree(dir);
      module.FS.writeFile(path, text);
      run(path);
    },
    unmount
  };
}

export { createLoader, createVim3dModule, references, sceneReferences };
export default mount;
