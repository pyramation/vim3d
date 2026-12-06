import { Color, DoubleSide, Mesh, MeshPhongMaterial, OrthographicCamera, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three';
import { GTAOPass } from '../dist/gtao.js';
import { Vim3DPresentation, Vim3DThreeScene } from '../dist/index.js';

function renderer() {
  const viewport = new Vector4(0, 0, 900, 540);
  return Object.assign(Object.create(WebGLRenderer.prototype) as WebGLRenderer, {
    getCurrentViewport: (target: Vector4) => target.copy(viewport),
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (target: Color) => target.set(0),
    getClearAlpha: () => 1,
    setClearColor: jest.fn(),
    setRenderTarget: jest.fn(),
    shadowMap: { enabled: false, autoUpdate: true, needsUpdate: true, type: 0 },
    render: jest.fn(),
    viewport,
  });
}

afterEach(() => jest.restoreAllMocks());

test('includes a visible backface of a double-sided plane in the GTAO normal pass', () => {
  const adapter = new Vim3DThreeScene();
  const output = Object.assign(renderer(), { clear: jest.fn(), setClearAlpha: jest.fn() });
  const camera = new PerspectiveCamera();
  camera.position.z = -2;
  camera.lookAt(0, 0, 0);
  const plane = new Mesh(new PlaneGeometry(), new MeshPhongMaterial({ side: DoubleSide }));
  adapter.scene.add(plane);
  const normalPassSides: number[] = [];
  output.render.mockImplementation(scene => {
    if (scene === adapter.scene && scene.overrideMaterial) normalPassSides.push(scene.overrideMaterial.side);
  });
  const presenter = new Vim3DPresentation(adapter, output, { ambientOcclusion: true });
  presenter.render(camera);
  expect(normalPassSides).toEqual([DoubleSide]);
  presenter.dispose();
  adapter.dispose();
});

test('defaults to a direct render and lets a host turn scene AO off', () => {
  const aoRender = jest.spyOn(GTAOPass.prototype, 'render');
  const adapter = new Vim3DThreeScene();
  const output = renderer();
  const camera = new PerspectiveCamera();
  const direct = new Vim3DPresentation(adapter, output);
  direct.render(camera);
  direct.dispose();
  const disabled = new Vim3DPresentation(adapter, output, { ambientOcclusion: false, shadowMapSize: 1024 });
  disabled.render(camera, { enabled: true });
  expect(aoRender).not.toHaveBeenCalled();
  expect(output.render.mock.calls).toEqual([[adapter.scene, camera], [adapter.scene, camera]]);
  expect(output.shadowMap.type).toBe(PCFShadowMap);
  expect(adapter.world.sun.shadow.mapSize.toArray()).toEqual([1024, 1024]);
  disabled.dispose();
  adapter.dispose();
});

test('reuses a matching sun shadow target and releases it when presentation changes size', () => {
  const adapter = new Vim3DThreeScene();
  const output = renderer();
  const shadow = adapter.world.sun.shadow;
  new Vim3DPresentation(adapter, output, { shadowMapSize: 1024 }).dispose();
  const map = new WebGLRenderTarget(1024, 1024);
  const disposed = jest.fn();
  map.addEventListener('dispose', disposed);
  shadow.map = map;
  shadow.autoUpdate = output.shadowMap.autoUpdate = false;
  shadow.needsUpdate = output.shadowMap.needsUpdate = false;
  new Vim3DPresentation(adapter, output, { shadowMapSize: 1024 }).dispose();
  expect(shadow.map).toBe(map);
  expect(disposed).not.toHaveBeenCalled();
  new Vim3DPresentation(adapter, output, { shadowMapSize: 512 }).dispose();
  expect(shadow.map?.width ?? null).toBeNull();
  expect(shadow.mapSize.toArray()).toEqual([512, 512]);
  expect(disposed).toHaveBeenCalledTimes(1);
  expect(shadow.needsUpdate).toBe(true);
  expect(output.shadowMap.needsUpdate).toBe(true);
  adapter.dispose();
});

test('computes AO for opaque surfaces only, resizes for the viewport, and releases replaced passes', () => {
  const adapter = new Vim3DThreeScene();
  const output = renderer();
  const camera = new PerspectiveCamera();
  const sky = adapter.world.sky;
  const opaque = new Mesh(undefined, new MeshPhongMaterial());
  const transparent = new Mesh(undefined, new MeshPhongMaterial({ transparent: true }));
  adapter.scene.add(adapter.world.group, opaque, transparent);
  const originalCompile = opaque.material.onBeforeCompile;
  const transparentCompile = transparent.material.onBeforeCompile;
  const passes: GTAOPass[] = [];
  const aoRender = jest.spyOn(GTAOPass.prototype, 'render').mockImplementation(function (this: GTAOPass) {
    passes.push(this);
    expect(this.output).toBe(GTAOPass.OUTPUT.Off);
    expect(opaque.visible).toBe(true);
    expect(transparent.visible).toBe(false);
    expect(sky.visible).toBe(false);
    expect(output.shadowMap.autoUpdate).toBe(false);
  });
  const setSize = jest.spyOn(GTAOPass.prototype, 'setSize');
  const dispose = jest.spyOn(GTAOPass.prototype, 'dispose');
  const denoise = jest.spyOn(GTAOPass.prototype, 'updatePdMaterial');
  const update = jest.spyOn(GTAOPass.prototype, 'updateGtaoMaterial');
  output.render.mockImplementation(() => {
    expect(transparent.visible).toBe(true);
    expect(sky.visible).toBe(true);
    expect(output.shadowMap.autoUpdate).toBe(true);
  });
  const presenter = new Vim3DPresentation(adapter, output, {
    ambientOcclusion: { radius: 0.5, samples: 12, resolutionScale: 0.25 },
  });
  presenter.render(camera, { enabled: false, radius: 4, strength: 0.7 });
  expect(update).toHaveBeenLastCalledWith({ radius: 0.5, thickness: 0.5, distanceFallOff: 0.5, samples: 12 });
  expect(denoise).toHaveBeenLastCalledWith({ samples: 64, rings: 6, radius: 10, radiusExponent: 1 });
  expect([passes[0].width, passes[0].height]).toEqual([225, 135]);
  const materialDispose = jest.spyOn(passes[0].gtaoMaterial, 'dispose');
  expect(opaque.material.onBeforeCompile).not.toBe(originalCompile);
  expect(transparent.material.onBeforeCompile).toBe(transparentCompile);
  output.viewport.set(0, 0, 800, 400);
  presenter.render(camera);
  expect(setSize).toHaveBeenLastCalledWith(200, 100);
  expect(passes[1]).toBe(passes[0]);
  const orthographic = new OrthographicCamera();
  presenter.render(orthographic);
  expect(passes[2].camera).toBe(orthographic);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(materialDispose).toHaveBeenCalledTimes(1);
  expect(aoRender).toHaveBeenCalledTimes(3);
  expect(output.render).toHaveBeenLastCalledWith(adapter.scene, orthographic);
  presenter.dispose();
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(opaque.material.onBeforeCompile).toBe(originalCompile);
  adapter.dispose();
});
