// glutInit listens for keys on the whole window; only pass them on while the
// canvas has focus (or a keyboardTarget says so), so the page keeps its keys
var vim3dListeners = {
  keydown: GLUT.onKeydown,
  keyup: GLUT.onKeyup,
  mousemove: GLUT.onMousemove,
  mousedown: GLUT.onMouseButtonDown,
  mouseup: GLUT.onMouseButtonUp,
  mousewheel: GLUT.onMouseWheel,
  DOMMouseScroll: GLUT.onMouseWheel,
  resize: GLUT.onResize
};
var vim3dKeys = {};
['keydown', 'keyup'].forEach((type) => {
  var handler = vim3dListeners[type];
  vim3dKeys[type] = (event) => {
    var target = Module['keyboardTarget'];
    if (!(target ? target(event) : document.activeElement === Module['canvas'])) return;
    // GLUT calls the key callback directly, so a quit (exit) unwinds through here
    try { handler(event); } catch (e) { if (!(e instanceof ExitStatus)) throw e; }
  };
  window.removeEventListener(type, handler, true);
  window.addEventListener(type, vim3dKeys[type], true);
});
Module['detach'] = () => {
  ABORT = true;
  Object.keys(vim3dListeners).forEach((type) => {
    window.removeEventListener(type, vim3dKeys[type] || vim3dListeners[type], true);
  });
};

// GLUT maps keyCodes as on a US keyboard, drops shifted digits, and sends
// Backspace and Delete as special keys; native GLUT sends them as 8 and 127
var vim3dNamedKeys = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Delete: 127 };
var vim3dASCIIKey = GLUT.getASCIIKey;
GLUT.getASCIIKey = (event) => {
  if (event['ctrlKey'] || event['altKey'] || event['metaKey']) return null;
  var key = event['key'];
  if (key && key.length === 1 && key.charCodeAt(0) < 128) return key.charCodeAt(0);
  if (key in vim3dNamedKeys) return vim3dNamedKeys[key];
  return vim3dASCIIKey(event);
};
var vim3dSpecialKey = GLUT.getSpecialKey;
GLUT.getSpecialKey = (keycode) => (keycode === 8 || keycode === 46 ? null : vim3dSpecialKey(keycode));
