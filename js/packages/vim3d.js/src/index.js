import createVim3dModule from './vim3d-wasm.js';

/**
 * Starts vim3d on a canvas: the scene runs live, keys reach it while the
 * canvas has focus, and the drawing follows the canvas's CSS size.
 */
export async function mount(canvas, options = {}) {
  const {
    scene = 'scenes/tutorial',
    print = () => {},
    printErr = (text) => console.warn(text),
    locateFile,
    keyboardTarget,
    autoResize = true
  } = options;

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
    arguments: scene ? [scene] : [],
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

  return {
    module,
    resize,
    command: (line) => module.ccall('vim3d_command', null, ['string'], [line]),
    load: (path) => module.ccall('vim3d_load', null, ['string'], [path]),
    loadScene(text, path = '/scenes/inline') {
      module.FS.writeFile(path, text);
      module.ccall('vim3d_load', null, ['string'], [path]);
    },
    unmount
  };
}

export { createVim3dModule };
export default mount;
