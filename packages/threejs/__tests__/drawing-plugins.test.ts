import { type CompiledScene, compileScene } from '@vim3d/core';
import {
  BoxGeometry, Color, DoubleSide, FrontSide, Line, LineBasicMaterial, type Material, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, NearestFilter, NoToneMapping, PerspectiveCamera,
  Plane, Scene, type ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4,
  type WebGLProgramParametersWithUniforms, WebGLRenderer, type WebGLRenderTarget,
} from 'three';

import {
  composeRenderPlugins, createFrameRenderer, createOutlinePlugin, createSectionCutPlugin,
  createStudioLightingPlugin, patchMaterialShader, Vim3DDisplay, Vim3DPlayer, type Vim3DRenderPlugin,
} from '../dist/index.js';

function compiled(text: string): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 24, frameCount: 4 });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function mockShader(): WebGLProgramParametersWithUniforms {
  return {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <clipping_planes_fragment>\n#include <opaque_fragment>\n#include <dithering_fragment>\n}',
  } as unknown as WebGLProgramParametersWithUniforms;
}

interface RenderCall {
  readonly scene: Scene;
  readonly target: WebGLRenderTarget | null;
  readonly localClippingEnabled: boolean;
  readonly background: Scene['background'];
  readonly meshMaterials: Map<string, Material | Material[]>;
  readonly hiddenNames: string[];
  readonly firstMaterial?: ShaderMaterial;
}

function mockRenderer(width = 800, height = 600) {
  const viewport = new Vector4(0, 0, width, height);
  let activeTarget: WebGLRenderTarget | null = null;
  let clearColor = new Color(0);
  let clearAlpha = 1;
  const calls: RenderCall[] = [];

  const renderer = Object.assign(Object.create(WebGLRenderer.prototype) as WebGLRenderer, {
    capabilities: { reversedDepthBuffer: false },
    toneMapping: NoToneMapping,
    localClippingEnabled: false,
    autoClear: true,
    getSize: (target: Vector2) => target.set(width, height),
    getCurrentViewport: (target: Vector4) => target.copy(viewport),
    getRenderTarget: () => activeTarget,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (target: Color) => target.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: jest.fn((color: Color | number, alpha = 1) => {
      clearColor = color instanceof Color ? color.clone() : new Color(color);
      clearAlpha = alpha;
    }),
    setRenderTarget: jest.fn((target: WebGLRenderTarget | null) => { activeTarget = target; }),
    shadowMap: { enabled: false, autoUpdate: true, needsUpdate: true, type: 0 },
    render: jest.fn((scene: Scene) => {
      const meshMaterials = new Map<string, Material | Material[]>();
      const hiddenNames: string[] = [];
      scene.traverse(obj => {
        if (obj instanceof Mesh && obj.name) meshMaterials.set(obj.name, obj.material);
        if (!obj.visible && obj.name) hiddenNames.push(obj.name);
      });
      calls.push({
        scene,
        target: activeTarget,
        localClippingEnabled: renderer.localClippingEnabled,
        background: scene.background,
        meshMaterials,
        hiddenNames,
        firstMaterial: (scene.children[0] as Mesh | undefined)?.material as ShaderMaterial | undefined,
      });
    }),
    viewport,
    calls,
  });
  return renderer;
}

const architecturalScene = [
  'vim3d 2',
  'world origin 37.7749 -122.4194 0',
  'world datetime 2026-06-21T12:00:00-07:00',
  'world sky on',
  'world sun on',
  'world haze density 0.002',
  'add light', 'name keyLight', 'light point', 'light intensity 4',
  'add cube', 'name wallNorth', 'diffuse 0.85 0.85 0.82 1',
  'add cube', 'name roomVolume', 'diffuse 0.92 0.9 0.86 1',
  'add cube', 'name overheadBeam', 'diffuse 0.6 0.6 0.6 1',
  'add cube', 'name glassPane', 'diffuse 0.7 0.85 0.95 0.1',
].join('\n');

test('createSectionCutPlugin applies per-object planes, back-face fill, optional dash, and restores state cleanly', () => {
  const mainPlane = new Plane(new Vector3(0, -1, 0), 1.2);
  const overheadPlane = new Plane(new Vector3(0, -1, 0), 3.5);
  const section = createSectionCutPlugin({
    planes: [mainPlane],
    capColor: [0.18, 0.19, 0.21],
    resolvePlanes: ({ path }) => (path === '/obj/overheadBeam' ? [overheadPlane] : path === '/obj/glassPane' ? [] : undefined),
    resolveCapColor: ({ path }) => (path === '/obj/roomVolume' ? [0.85, 0.82, 0.76] : path === '/obj/glassPane' ? null : undefined),
    resolveDash: ({ path }) => (path === '/obj/overheadBeam' ? { frequency: 2.2, duty: 0.55 } : false),
  });

  const output = mockRenderer();
  expect(output.localClippingEnabled).toBe(false);
  const player = new Vim3DPlayer(compiled(architecturalScene), { renderer: output, plugins: [section] });
  const display = new Vim3DDisplay(player);
  display.set({ grid: true });
  player.seek(0);

  // localClippingEnabled was true during the render call and restored afterward.
  expect(output.calls[0].localClippingEnabled).toBe(true);
  expect(output.localClippingEnabled).toBe(false);

  const wall = player.adapter.getObject('/obj/wallNorth') as Mesh;
  const room = player.adapter.getObject('/obj/roomVolume') as Mesh;
  const beam = player.adapter.getObject('/obj/overheadBeam') as Mesh;
  const glass = player.adapter.getObject('/obj/glassPane') as Mesh;
  const wallMat = wall.material as MeshPhongMaterial;
  const roomMat = room.material as MeshPhongMaterial;
  const beamMat = beam.material as MeshPhongMaterial;
  const glassMat = glass.material as MeshPhongMaterial;

  expect(wallMat.clippingPlanes).toEqual([mainPlane]);
  expect(roomMat.clippingPlanes).toEqual([mainPlane]);
  expect(beamMat.clippingPlanes).toEqual([overheadPlane]);
  expect(glassMat.clippingPlanes).toBeNull();
  expect(wallMat.side).toBe(DoubleSide);

  // Verify shader patch compiles cleanly and sets cap + dash uniforms.
  const wallShader = mockShader();
  wallMat.onBeforeCompile(wallShader, output);
  expect(wallShader.fragmentShader).toContain('!gl_FrontFacing');
  expect(wallShader.fragmentShader).toContain('vim3dSectionDash');
  expect((wallShader.uniforms.vim3dSectionCap.value as Vector4).w).toBe(1);
  expect((wallShader.uniforms.vim3dSectionDash.value as Vector2).x).toBe(0);

  const beamShader = mockShader();
  beamMat.onBeforeCompile(beamShader, output);
  expect((beamShader.uniforms.vim3dSectionDash.value as Vector2).x).toBeCloseTo(2.2);
  expect((beamShader.uniforms.vim3dSectionDash.value as Vector2).y).toBeCloseTo(0.55);

  const roomShader = mockShader();
  roomMat.onBeforeCompile(roomShader, output);
  const roomCap = roomShader.uniforms.vim3dSectionCap.value as Vector4;
  expect(roomCap.x).toBeCloseTo(0.85);
  expect(roomCap.w).toBe(1);

  // @world sky and Vim3DDisplay grid helper were not clipped.
  expect(player.adapter.world.sky.material.clippingPlanes).toBeNull();

  // Live setters update planes and disabling restores all materials.
  const newPlane = new Plane(new Vector3(0, -1, 0), 2.4);
  section.setPlanes([newPlane]);
  expect(section.getPlanes()).toEqual([newPlane]);
  player.redraw();
  expect(wallMat.clippingPlanes).toEqual([newPlane]);

  section.setEnabled(false);
  expect(section.isEnabled()).toBe(false);
  player.redraw();
  expect(wallMat.clippingPlanes).toBeNull();
  expect(beamMat.clippingPlanes).toBeNull();
  expect(output.calls[output.calls.length - 1].localClippingEnabled).toBe(false);

  display.dispose();
  player.dispose();
});

test('createSectionCutPlugin composes with other patchMaterialShader patches and restores FrontSide on dispose', () => {
  const mat = new MeshLambertMaterial({ side: FrontSide });
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), mat);
  mesh.name = '/obj/solid';
  const scene = new Scene().add(mesh);
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  const removeOther = patchMaterialShader(mat, 'custom-tint', shader => {
    shader.uniforms.uCustom = { value: 42 };
  });

  const section = createSectionCutPlugin({ planes: [new Plane(new Vector3(0, -1, 0), 0.5)] });
  const output = mockRenderer();
  const frameRenderer = createFrameRenderer(output, { plugins: [section] });
  frameRenderer.render(scene, camera);

  expect(mat.side).toBe(DoubleSide);
  const shader = mockShader();
  mat.onBeforeCompile(shader, output);
  expect(shader.uniforms.uCustom.value).toBe(42);
  expect(shader.uniforms.vim3dSectionCap).toBeDefined();

  frameRenderer.dispose();
  expect(mat.side).toBe(FrontSide);
  expect(mat.clippingPlanes).toBeNull();

  // Other shader patch still works after section plugin disposed.
  const afterShader = mockShader();
  mat.onBeforeCompile(afterShader, output);
  expect(afterShader.uniforms.uCustom.value).toBe(42);
  expect(afterShader.uniforms.vim3dSectionCap).toBeUndefined();

  removeOther();
  mat.dispose();
  mesh.geometry.dispose();
});

test('createOutlinePlugin renders clipped object-ID buffer, respects grouping/filters, skips helpers, and restores scene', () => {
  const cutPlane = new Plane(new Vector3(0, -1, 0), 1.5);
  const section = createSectionCutPlugin({ planes: [cutPlane] });
  const outline = createOutlinePlugin({
    color: [0.1, 0.11, 0.12],
    opacity: 0.85,
    lineWidth: (_w, h) => Math.max(1, h / 600),
    resolveId: (_mesh, { path }) => (path === '/obj/roomVolume' || path === '/obj/wallNorth' ? 'shell' : undefined),
  });

  const output = mockRenderer(1200, 900);
  const player = new Vim3DPlayer(compiled(architecturalScene), {
    renderer: output,
    plugins: [section, outline],
  });
  const extraLine = new Line(new BoxGeometry(1, 1, 1), new LineBasicMaterial());
  extraLine.name = '/obj/guideLine';
  player.adapter.scene.add(extraLine);

  const originalBg = new Color(0xeeeeee);
  player.adapter.scene.background = originalBg;
  player.seek(0);

  const wall = player.adapter.getObject('/obj/wallNorth') as Mesh;
  const room = player.adapter.getObject('/obj/roomVolume') as Mesh;
  const beam = player.adapter.getObject('/obj/overheadBeam') as Mesh;
  const glass = player.adapter.getObject('/obj/glassPane') as Mesh;

  // Calls: 0 = beauty pass, 1 = ID pass, 2 = outline composite pass, 3 = final blit to output.
  expect(output.calls).toHaveLength(4);
  const idCall = output.calls[1];
  expect(idCall.target).not.toBeNull();
  expect(idCall.target!.texture.minFilter).toBe(NearestFilter);
  expect(idCall.target!.texture.magFilter).toBe(NearestFilter);
  expect(idCall.target!.texture.type).toBe(UnsignedByteType);
  expect(idCall.target!.samples).toBe(0);
  expect(idCall.localClippingEnabled).toBe(true);
  expect(idCall.background).toBeNull();

  // Grouped meshes share the same ID color; ungrouped mesh gets a distinct ID color; clipping planes carried over.
  const wallIdMat = idCall.meshMaterials.get('/obj/wallNorth') as MeshBasicMaterial;
  const roomIdMat = idCall.meshMaterials.get('/obj/roomVolume') as MeshBasicMaterial;
  const beamIdMat = idCall.meshMaterials.get('/obj/overheadBeam') as MeshBasicMaterial;
  expect(wallIdMat).toBeInstanceOf(MeshBasicMaterial);
  expect(wallIdMat.color.equals(roomIdMat.color)).toBe(true);
  expect(wallIdMat.color.equals(beamIdMat.color)).toBe(false);
  expect(wallIdMat.clippingPlanes).toEqual([cutPlane]);

  // Low-opacity glass pane, guide line, and @world sky were hidden during the ID pass and restored afterward.
  expect(idCall.hiddenNames).toContain('/obj/glassPane');
  expect(idCall.hiddenNames).toContain('/obj/guideLine');
  expect(idCall.hiddenNames).toContain('@world/sky');
  expect(glass.visible).toBe(true);
  expect(extraLine.visible).toBe(true);

  // Original materials and scene background were restored after the ID pass.
  expect(wall.material).not.toBe(wallIdMat);
  expect(room.material).not.toBe(roomIdMat);
  expect(beam.material).not.toBe(beamIdMat);
  expect(player.adapter.scene.background).toBe(originalBg);

  // Composite pass received height-scaled line width (900 / 600 = 1.5) and opacity 0.85.
  const compositeMat = output.calls[2].firstMaterial!;
  expect(compositeMat.uniforms.uWeight.value).toBeCloseTo(1.5);
  expect(compositeMat.uniforms.uOpacity.value).toBeCloseTo(0.85);
  expect((compositeMat.uniforms.uTexel.value as Vector2).x).toBeCloseTo(1 / 1200);

  // Disabling outline skips the ID pass entirely (only beauty + passthrough composite + blit = 3 calls).
  output.calls.length = 0;
  outline.setEnabled(false);
  player.redraw();
  expect(output.calls).toHaveLength(3);
  expect(output.calls[1].firstMaterial!.uniforms.uOpacity.value).toBe(0);

  extraLine.geometry.dispose();
  (extraLine.material as Material).dispose();
  player.dispose();
});

test('createOutlinePlugin validates options and rejects out-of-range values', () => {
  expect(() => createOutlinePlugin({ opacity: -0.1 })).toThrow(RangeError);
  expect(() => createOutlinePlugin({ opacity: 1.5 })).toThrow(RangeError);
  expect(() => createOutlinePlugin({ lineWidth: -1 })).toThrow(RangeError);
  expect(() => createOutlinePlugin({ opacityThreshold: 2 })).toThrow(RangeError);
  const plugin = createOutlinePlugin();
  expect(() => plugin.setOpacity(2)).toThrow(RangeError);
  expect(() => plugin.setLineWidth(-2)).toThrow(RangeError);
  plugin.dispose();
});

test('createStudioLightingPlugin suppresses @world and authored lights, applies fixed rig, and restores scene cleanly', () => {
  const studio = createStudioLightingPlugin({ background: 0xf7f5f0 });
  const output = mockRenderer();
  const player = new Vim3DPlayer(compiled(architecturalScene), { renderer: output, plugins: [studio] });
  player.seek(0);

  const keyLight = player.adapter.getObject('/obj/keyLight')!;
  expect(keyLight.visible).toBe(false);
  expect(player.adapter.world.sky.visible).toBe(false);
  expect(player.adapter.world.sun.visible).toBe(false);
  expect(player.adapter.world.ambient.visible).toBe(false);
  expect(player.adapter.scene.fog).toBeNull();

  // During render, background was set to studio paper color; afterward it is restored and rig is detached.
  const renderedBg = output.calls[0].background as Color;
  expect(renderedBg).toBeInstanceOf(Color);
  expect(renderedBg.getHex()).toBe(0xf7f5f0);
  expect(player.adapter.scene.background).toBeNull();
  expect(player.adapter.scene.getObjectByName('@vim3d/studio-lighting')).toBeUndefined();

  player.dispose();
});

test('composeRenderPlugins and createFrameRenderer integrate natively with Vim3DPlayer without workarounds', () => {
  const lifecycle: string[] = [];
  const p1: Vim3DRenderPlugin = {
    name: 'p1',
    overrides: { sky: true, authoredLights: true },
    beforeScene: () => lifecycle.push('before:1'),
    afterScene: () => lifecycle.push('after:1'),
    dispose: () => lifecycle.push('dispose:1'),
  };
  const p2: Vim3DRenderPlugin = {
    name: 'p2',
    overrides: { lights: true, haze: true },
    beforeScene: () => lifecycle.push('before:2'),
    afterScene: () => lifecycle.push('after:2'),
    dispose: () => lifecycle.push('dispose:2'),
  };

  const drawingStyle = composeRenderPlugins(
    p1,
    false,
    null,
    p2,
    createSectionCutPlugin({ planes: [new Plane(new Vector3(0, -1, 0), 1.0)] }),
    createOutlinePlugin({ color: 0x1e2024, lineWidth: 1.2 }),
  );
  expect(drawingStyle.name).toBe('p1+p2+vim3d-section-cut+vim3d-outline');
  expect(drawingStyle.overrides).toEqual({
    sky: true, lights: true, authoredLights: true, haze: true, toneMapping: false,
  });

  const webgl = mockRenderer(640, 480);
  const frameRenderer = createFrameRenderer(webgl, { plugins: [drawingStyle] });
  const player = new Vim3DPlayer(compiled(architecturalScene), {
    renderer: frameRenderer,
    shadows: false,
    ambientOcclusion: false,
  });

  expect(player.getViewportAspect()).toBeCloseTo(640 / 480);
  player.seek(0);

  // beforeScene ran in order; afterScene ran in reverse (LIFO) order.
  expect(lifecycle).toEqual(['before:1', 'before:2', 'after:2', 'after:1']);
  // Overrides from the ComposedFrameRenderer synced to Vim3DThreeScene automatically.
  expect(player.adapter.world.group.visible).toBe(false);
  expect(player.adapter.getObject('/obj/keyLight')!.visible).toBe(false);
  // Multi-pass pipeline ran (beauty + ID + composite + blit).
  expect(webgl.calls).toHaveLength(4);

  player.dispose();
  frameRenderer.dispose();
  expect(lifecycle).toEqual(['before:1', 'before:2', 'after:2', 'after:1', 'dispose:2', 'dispose:1']);
});

test('createSectionCutPlugin isolates shared materials per mesh and keeps filtered meshes untouched', () => {
  const shared = new MeshStandardMaterial({ color: 0xffffff });
  const meshA = new Mesh(new BoxGeometry(1, 1, 1), shared);
  meshA.name = 'meshA';
  const meshB = new Mesh(new BoxGeometry(1, 1, 1), shared);
  meshB.name = 'meshB';
  const meshExcluded = new Mesh(new BoxGeometry(1, 1, 1), shared);
  meshExcluded.name = 'meshExcluded';

  const scene = new Scene();
  scene.add(meshA, meshB, meshExcluded);
  const camera = new PerspectiveCamera();

  const planeA = new Plane(new Vector3(0, -1, 0), 1.0);
  const planeB = new Plane(new Vector3(0, -1, 0), 2.5);

  const section = createSectionCutPlugin({
    planes: [planeA],
    capColor: 0x222222,
    filter: mesh => mesh.name !== 'meshExcluded',
    resolvePlanes: ({ mesh }) => (mesh.name === 'meshB' ? [planeB] : undefined),
  });

  const webgl = mockRenderer();
  let duringA: Material | undefined;
  let duringB: Material | undefined;
  let duringExcluded: Material | undefined;
  const spy: Vim3DRenderPlugin = {
    name: 'spy',
    beforeScene() {
      duringA = meshA.material as Material;
      duringB = meshB.material as Material;
      duringExcluded = meshExcluded.material as Material;
    },
  };
  const frameRenderer = createFrameRenderer(webgl, { plugins: [section, spy] });
  frameRenderer.render(scene, camera);

  // During render, each included mesh gets its own clone with its own plane; excluded mesh keeps untouched shared material.
  expect(duringA).not.toBe(shared);
  expect(duringB).not.toBe(shared);
  expect(duringA).not.toBe(duringB);
  expect((duringA as MeshStandardMaterial).clippingPlanes).toEqual([planeA]);
  expect((duringB as MeshStandardMaterial).clippingPlanes).toEqual([planeB]);
  expect(duringExcluded).toBe(shared);
  expect(shared.clippingPlanes).toBeNull();
  expect(shared.side).toBe(FrontSide);

  // Immediately after render (afterScene), every mesh is back on the original shared material.
  expect(meshA.material).toBe(shared);
  expect(meshB.material).toBe(shared);
  expect(meshExcluded.material).toBe(shared);
  frameRenderer.dispose();
});

test('composeRenderPlugins unwinds earlier plugins if a later beforeScene throws', () => {
  const studio = createStudioLightingPlugin({ background: 0xf7f5f0 });
  const failingSection = createSectionCutPlugin({
    resolveDash: () => ({ frequency: -1 }),
  });
  const style = composeRenderPlugins(studio, failingSection);
  const scene = new Scene();
  const originalBg = new Color(0x112233);
  scene.background = originalBg;
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  scene.add(mesh);
  const camera = new PerspectiveCamera();

  const frameRenderer = createFrameRenderer(mockRenderer(), { plugins: [style] });
  expect(() => frameRenderer.render(scene, camera)).toThrow(RangeError);
  expect(scene.background).toBe(originalBg);
  expect(scene.children.filter(c => c.name === 'vim3d-studio-lighting')).toHaveLength(0);
  frameRenderer.dispose();
});

test('createOutlinePlugin leaves scene materials untouched if resolveId throws mid-traversal', () => {
  const matA = new MeshStandardMaterial({ color: 0xaa0000 });
  const matB = new MeshStandardMaterial({ color: 0x00aa00 });
  const meshA = new Mesh(new BoxGeometry(1, 1, 1), matA);
  meshA.name = 'first';
  const meshB = new Mesh(new BoxGeometry(1, 1, 1), matB);
  meshB.name = 'boom';

  const scene = new Scene();
  scene.add(meshA, meshB);
  const camera = new PerspectiveCamera();

  const outline = createOutlinePlugin({
    resolveId: mesh => {
      if (mesh.name === 'boom') throw new Error('bad id');
      return mesh.name;
    },
  });

  const frameRenderer = createFrameRenderer(mockRenderer(), { plugins: [outline] });
  expect(() => frameRenderer.render(scene, camera)).toThrow('bad id');
  expect(meshA.material).toBe(matA);
  expect(meshB.material).toBe(matB);
  frameRenderer.dispose();
});

test('removing authoredLights override keeps light-off objects hidden and refits shadows on paused redraw', () => {
  const sceneText = `vim3d 2
add cube
name block

add light
name enabledLamp
light shadow on
light intensity 5
translate 3 6 3

add light
name disabledLamp
light off
translate -3 6 -3
`;
  const studio = createStudioLightingPlugin();
  const webgl = mockRenderer();
  const player = new Vim3DPlayer(compiled(sceneText), {
    renderer: webgl,
    shadows: true,
    ambientOcclusion: false,
  });
  const removeStudio = player.addPlugin(studio);
  player.seek(0);

  const enabledLamp = player.adapter.getObject('/obj/enabledLamp')!;
  const disabledLamp = player.adapter.getObject('/obj/disabledLamp')!;
  expect(enabledLamp.visible).toBe(false);
  expect(disabledLamp.visible).toBe(false);
  expect(enabledLamp.castShadow).toBe(false);

  // Removing studio without evaluating a new frame restores enabledLamp + shadows, keeping disabledLamp off.
  removeStudio();
  expect(enabledLamp.visible).toBe(true);
  expect(enabledLamp.castShadow).toBe(true);
  expect(disabledLamp.visible).toBe(false);

  player.dispose();
});

test('player.addPlugin delivers current viewport dimensions when wrapping a ComposedFrameRenderer', () => {
  const webgl = mockRenderer(800, 600);
  const frameRenderer = createFrameRenderer(webgl);
  const player = new Vim3DPlayer(compiled(architecturalScene), {
    renderer: frameRenderer,
    shadows: false,
    ambientOcclusion: false,
  });

  player.seek(0);

  const sizes: [number, number][] = [];
  player.addPlugin({
    name: 'late-plugin',
    resize(w, h) {
      sizes.push([w, h]);
    },
  });
  expect(sizes).toEqual([[800, 600]]);

  player.dispose();
  frameRenderer.dispose();
});

test('createSectionCutPlugin keeps cap shader when GTAO detaches on opacity animation', () => {
  const mat = new MeshPhongMaterial({ color: 0xdddddd });
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), mat);
  mesh.name = 'animatedWall';
  const scene = new Scene();
  scene.add(mesh);
  const camera = new PerspectiveCamera();

  // Simulate GTAO attaching via patchMaterialShader first, then section cut attaching second.
  const removeGtao = patchMaterialShader(mat, 'vim3d-gtao', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n// gtao');
  });

  const section = createSectionCutPlugin({
    planes: [new Plane(new Vector3(0, -1, 0), 1.0)],
    capColor: 0x222222,
  });
  const webgl = mockRenderer();
  const frameRenderer = createFrameRenderer(webgl, { plugins: [section] });
  frameRenderer.render(scene, camera);

  // Material turns transparent: GTAO detaches its patch.
  mat.transparent = true;
  mat.opacity = 0.5;
  removeGtao();
  frameRenderer.render(scene, camera);

  // Section-cut patch must still be active on the transparent frame and subsequent opaque frames.
  const shader = mockShader();
  mat.onBeforeCompile(shader, webgl);
  expect(shader.fragmentShader).toContain('vim3dSectionCap');
  expect(mat.customProgramCacheKey()).toContain('vim3d-section-cut');
  expect(mat.customProgramCacheKey()).not.toContain('vim3d-gtao');

  frameRenderer.dispose();
});

test('createSectionCutPlugin preserves shared arrays, shader hooks, and live edits on shared materials', () => {
  const shared = new MeshStandardMaterial({ color: 0xff0000, opacity: 1 });
  shared.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n// host-haze');
  };
  shared.customProgramCacheKey = () => 'host-haze';

  const sharedArray = [shared];
  const meshCut = new Mesh(new BoxGeometry(1, 1, 1), sharedArray);
  meshCut.name = 'cutMesh';
  const meshExcluded = new Mesh(new BoxGeometry(1, 1, 1), sharedArray);
  meshExcluded.name = 'excludedMesh';

  const scene = new Scene();
  scene.add(meshCut, meshExcluded);
  const camera = new PerspectiveCamera();

  const plane = new Plane(new Vector3(0, -1, 0), 1.0);
  const section = createSectionCutPlugin({
    planes: [plane],
    capColor: 0x222222,
    filter: mesh => mesh.name !== 'excludedMesh',
  });

  const webgl = mockRenderer();
  let duringCutMat: MeshStandardMaterial | undefined;
  let duringCutArr: Material[] | undefined;
  let duringExcludedArr: Material[] | undefined;
  const spy: Vim3DRenderPlugin = {
    name: 'spy',
    beforeScene() {
      duringCutArr = meshCut.material as Material[];
      duringCutMat = duringCutArr[0] as MeshStandardMaterial;
      duringExcludedArr = meshExcluded.material as Material[];
    },
  };
  const frameRenderer = createFrameRenderer(webgl, { plugins: [section, spy] });
  frameRenderer.render(scene, camera);

  // Shared array is never mutated; excludedMesh keeps the original array; afterScene restores meshCut to sharedArray.
  expect(sharedArray[0]).toBe(shared);
  expect(duringExcludedArr).toBe(sharedArray);
  expect(duringCutArr).not.toBe(sharedArray);
  expect(duringCutMat).not.toBe(shared);
  expect(meshCut.material).toBe(sharedArray);

  // Cloned material preserves the original onBeforeCompile and customProgramCacheKey alongside section cut.
  const shader = mockShader();
  duringCutMat!.onBeforeCompile(shader, webgl);
  expect(shader.fragmentShader).toContain('// host-haze');
  expect(shader.fragmentShader).toContain('vim3dSectionCap');
  expect(duringCutMat!.customProgramCacheKey()).toContain('host-haze');
  expect(duringCutMat!.customProgramCacheKey()).toContain('vim3d-section-cut');

  // Host edits to the shared material propagate to the cloned cut material on the next render.
  shared.color.setHex(0x00ff00);
  shared.opacity = 0.6;
  frameRenderer.render(scene, camera);
  expect(duringCutMat!.color.getHex()).toBe(0x00ff00);
  expect(duringCutMat!.opacity).toBeCloseTo(0.6);
  expect(duringCutMat!.clippingPlanes).toEqual([plane]);

  frameRenderer.dispose();
  expect(meshCut.material).toBe(sharedArray);
});

test('patchMaterialShader preserves distinct default program cache keys for different onBeforeCompile hooks', () => {
  const matA = new MeshStandardMaterial();
  matA.onBeforeCompile = shader => {
    shader.fragmentShader += '\n// hook-a';
  };
  const matB = new MeshStandardMaterial();
  matB.onBeforeCompile = shader => {
    shader.fragmentShader += '\n// hook-b';
  };

  const removeA = patchMaterialShader(matA, 'vim3d-gtao', () => {});
  const removeB = patchMaterialShader(matB, 'vim3d-gtao', () => {});

  expect(matA.customProgramCacheKey()).not.toBe(matB.customProgramCacheKey());
  expect(matA.customProgramCacheKey()).toContain('hook-a');
  expect(matB.customProgramCacheKey()).toContain('hook-b');

  removeA();
  removeB();
});

test('createSectionCutPlugin deduplicates patchMaterialShader hooks like GTAO on cloned shared materials', () => {
  const shared = new MeshPhongMaterial({ color: 0xdddddd });
  const meshCut = new Mesh(new BoxGeometry(1, 1, 1), shared);
  meshCut.name = 'cut';
  const meshExcluded = new Mesh(new BoxGeometry(1, 1, 1), shared);
  meshExcluded.name = 'excluded';

  const scene = new Scene();
  scene.add(meshCut, meshExcluded);
  const camera = new PerspectiveCamera();

  // Frame 0: GTAO patches shared material first, then section cut clones it.
  const gtaoPatch = (shader: WebGLProgramParametersWithUniforms) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D vim3dAOMap;');
  };
  const removeGtao = patchMaterialShader(shared, 'vim3d-gtao', gtaoPatch);

  const section = createSectionCutPlugin({
    planes: [new Plane(new Vector3(0, -1, 0), 1.0)],
    capColor: 0x222222,
    filter: mesh => mesh.name !== 'excluded',
  });
  const webgl = mockRenderer();
  let cutMat: Material | undefined;
  const spy: Vim3DRenderPlugin = {
    name: 'spy',
    beforeScene() {
      cutMat = meshCut.material as Material;
    },
  };
  const frameRenderer = createFrameRenderer(webgl, { plugins: [section, spy] });
  frameRenderer.render(scene, camera);

  expect(cutMat).not.toBe(shared);
  expect(meshCut.material).toBe(shared);

  // Frame 1: GTAO sees shared (not clone) and re-sync keeps exactly one vim3dAOMap declaration.
  patchMaterialShader(cutMat!, 'vim3d-gtao', gtaoPatch);
  const shader1 = mockShader();
  cutMat!.onBeforeCompile(shader1, webgl);
  expect((shader1.fragmentShader.match(/uniform sampler2D vim3dAOMap;/g) ?? []).length).toBe(1);
  expect(shader1.fragmentShader).toContain('vim3dSectionCap');

  // Frame 2: Removing GTAO from shared removes it from the clone too while keeping section cut.
  removeGtao();
  frameRenderer.render(scene, camera);
  const shader2 = mockShader();
  cutMat!.onBeforeCompile(shader2, webgl);
  expect(shader2.fragmentShader).not.toContain('vim3dAOMap');
  expect(shader2.fragmentShader).toContain('vim3dSectionCap');

  frameRenderer.dispose();
});

test('createSectionCutPlugin preserves host edits to retained material arrays between frames', () => {
  const shared = new MeshStandardMaterial({ color: 0xcccccc });
  const sideMat = new MeshStandardMaterial({ color: 0x888888 });
  const replacement = new MeshStandardMaterial({ color: 0x0000ff });

  const arrA = [shared, sideMat];
  const arrB = [shared, sideMat];
  const meshA = new Mesh(new BoxGeometry(1, 1, 1), arrA);
  meshA.name = 'meshA';
  const meshB = new Mesh(new BoxGeometry(1, 1, 1), arrB);
  meshB.name = 'meshB';

  const scene = new Scene();
  scene.add(meshA, meshB);
  const camera = new PerspectiveCamera();

  const section = createSectionCutPlugin({
    planes: [new Plane(new Vector3(0, -1, 0), 1.0)],
    capColor: 0x222222,
    filter: (_mesh, mat) => mat === shared,
  });

  const frameRenderer = createFrameRenderer(mockRenderer(), { plugins: [section] });
  frameRenderer.render(scene, camera);

  // Between frames, meshes hold their original arrays directly, so host edits apply immediately.
  expect(meshA.material).toBe(arrA);
  expect(meshB.material).toBe(arrB);
  arrA[1] = replacement;
  meshB.material = [shared, replacement];

  section.setEnabled(false);
  frameRenderer.render(scene, camera);

  expect((meshA.material as Material[])[0]).toBe(shared);
  expect((meshA.material as Material[])[1]).toBe(replacement);
  expect((meshB.material as Material[])[0]).toBe(shared);
  expect((meshB.material as Material[])[1]).toBe(replacement);

  frameRenderer.dispose();
});
