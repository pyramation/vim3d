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

// The emulation lights everything as if each light were directional and
// infinitely far away; add GL's positional lights, attenuation and spot cones
// to its shader so spotlights fall off as they do natively
var vim3dLights = [];
for (var i = 0; i < 8; i++) {
  vim3dLights.push({ atten: new Float32Array([1, 0, 0]), spot: new Float32Array([0, 0, -1, 180]), exponent: 0 });
}
var vim3dLight = (id, pname, v) => {
  var light = vim3dLights[id];
  if (!light) return;
  if (pname == 0x1204) { // GL_SPOT_DIRECTION, kept in eye space like GL_POSITION
    var m = GLImmediate.matrix[0];
    for (var i = 0; i < 3; i++) light.spot[i] = m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2];
  } else if (pname == 0x1205) { // GL_SPOT_EXPONENT; GL ignores values outside 0-128
    if (v[0] >= 0 && v[0] <= 128) light.exponent = v[0];
  } else if (pname == 0x1206) { // GL_SPOT_CUTOFF; GL ignores values other than 0-90 and 180
    if ((v[0] >= 0 && v[0] <= 90) || v[0] == 180) light.spot[3] = v[0];
  } else if (pname >= 0x1207 && pname <= 0x1209) { // constant, linear, quadratic; GL ignores negatives
    if (v[0] >= 0) light.atten[pname - 0x1207] = v[0];
  }
};
var vim3dLitShader = (source) => source
  .replace(/uniform vec4 u_lightPosition(\d);/g,
    'uniform vec4 u_lightPosition$1;uniform vec3 u_vim3dAtten$1;uniform vec4 u_vim3dSpot$1;uniform float u_vim3dSpotExp$1;')
  .replace(/vec3 lightDirection = normalize\(u_lightPosition(\d)\)\.xyz;/g, (_, i) => [
    `vec3 lightDirection = u_lightPosition${i}.xyz - ecPosition.xyz * u_lightPosition${i}.w;`,
    'float dist = length(lightDirection);',
    'lightDirection = normalize(lightDirection);',
    `float att = u_lightPosition${i}.w == 0.0 ? 1.0 : 1.0 / dot(u_vim3dAtten${i}, vec3(1.0, dist, dist * dist));`,
    `if (u_vim3dSpot${i}.w < 180.0) {`,
    `  float s = dot(-lightDirection, normalize(u_vim3dSpot${i}.xyz));`,
    `  att *= s < cos(radians(u_vim3dSpot${i}.w)) ? 0.0 : (u_vim3dSpotExp${i} > 0.0 ? pow(s, u_vim3dSpotExp${i}) : 1.0);`,
    '}'
  ].join(' '))
  .replace(/v_color\.xyz \+= ambient \+ diffuse \+ specular;/g, 'v_color.xyz += att * (ambient + diffuse + specular);');
var vim3dCreateRenderer = GLImmediate.createRenderer;
GLImmediate.createRenderer = function () {
  var shaderSource = GLctx.shaderSource;
  GLctx.shaderSource = (shader, source) => shaderSource.call(GLctx, shader, vim3dLitShader(source));
  try {
    var renderer = vim3dCreateRenderer.apply(this, arguments);
  } finally {
    delete GLctx.shaderSource;
  }
  if (renderer && renderer.program) {
    var names = ['u_vim3dAtten', 'u_vim3dSpot', 'u_vim3dSpotExp'];
    var locations = vim3dLights.map((_, i) => names.map((name) => GLctx.getUniformLocation(renderer.program, name + i)));
    var prepare = renderer.prepare;
    renderer.prepare = function () {
      prepare.apply(this, arguments);
      locations.forEach(([atten, spot, exponent], i) => {
        if (atten) GLctx.uniform3fv(atten, vim3dLights[i].atten);
        if (spot) GLctx.uniform4fv(spot, vim3dLights[i].spot);
        if (exponent) GLctx.uniform1f(exponent, vim3dLights[i].exponent);
      });
    };
  }
  return renderer;
};
