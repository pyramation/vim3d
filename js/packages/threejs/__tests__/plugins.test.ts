import { type CompiledScene,compileScene } from '@vim3d/core';
import {
  AgXToneMapping, Color, DepthTexture, FloatType, Group, HalfFloatType, Line, LineBasicMaterial, Mesh,
  MeshStandardMaterial, NoToneMapping, PerspectiveCamera, Points, PointsMaterial, Texture, UnsignedByteType,
  Vector4, WebGLRenderer, type WebGLRenderTarget,
} from 'three';

import {
  mergePluginOverrides, pluginsNeedPipeline, pluginsNeedReversedDepth, pluginsSampleCount,
  type RenderPassContext, Vim3DPlayer, Vim3DPresentation, type Vim3DRenderPlugin, Vim3DThreeScene,
} from '../dist/index.js';

function compiled(text: string): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 24, frameCount: 4 });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function mockRenderer(width = 800, height = 600, reversedDepthBuffer = false) {
  const viewport = new Vector4(0, 0, width, height);
  let activeTarget: WebGLRenderTarget | null = null;
  let activeCubeFace = 0;
  let activeMipLevel = 0;
  const setRenderTarget = jest.fn((target: WebGLRenderTarget | null, cubeFace = 0, mipLevel = 0) => {
    activeTarget = target;
    activeCubeFace = cubeFace;
    activeMipLevel = mipLevel;
  });
  return Object.assign(Object.create(WebGLRenderer.prototype) as WebGLRenderer, {
    capabilities: { reversedDepthBuffer },
    toneMapping: NoToneMapping,
    getCurrentViewport: (target: Vector4) => target.copy(viewport),
    getRenderTarget: () => activeTarget,
    getActiveCubeFace: () => activeCubeFace,
    getActiveMipmapLevel: () => activeMipLevel,
    getClearColor: (target: Color) => target.set(0),
    getClearAlpha: () => 1,
    setClearColor: jest.fn(),
    setRenderTarget,
    shadowMap: { enabled: false, autoUpdate: true, needsUpdate: true, type: 0 },
    render: jest.fn(),
    viewport,
  });
}

test('plugin helpers merge overrides, detect pipeline/reversedDepth, and validate samples', () => {
  const a: Vim3DRenderPlugin = { overrides: { sky: true }, samples: 2 };
  const b: Vim3DRenderPlugin = { overrides: { lights: true, haze: true }, reversedDepth: true, samples: 4, needsDepth: true };
  expect(mergePluginOverrides([a, b])).toEqual({ sky: true, lights: true, authoredLights: false, haze: true, toneMapping: false });
  expect(pluginsNeedPipeline([a])).toBe(false);
  expect(pluginsNeedPipeline([a, b])).toBe(true);
  expect(pluginsNeedReversedDepth([a])).toBe(false);
  expect(pluginsNeedReversedDepth([a, b])).toBe(true);
  expect(pluginsSampleCount([])).toBe(4);
  expect(pluginsSampleCount([a, b])).toBe(4);
  expect(() => pluginsSampleCount([{ samples: -1 }])).toThrow(RangeError);
  expect(() => pluginsSampleCount([{ samples: 1.5 }])).toThrow(RangeError);
});

test('plugin overrides suppress default @world sky, lights, haze, and tone mapping without clobbering plugin environment', () => {
  const scene = compiled([
    'vim3d 2',
    'world origin 37.7749 -122.4194 0',
    'world datetime 2026-07-25T18:00:00-07:00',
    'world sky on',
    'world sun on',
    'world haze density 0.002',
    'view transform agx',
    'add cube',
  ].join('\n'));
  const output = mockRenderer();
  const pluginEnv = new Texture();
  const plugin: Vim3DRenderPlugin = {
    name: 'override-all',
    overrides: { sky: true, lights: true, haze: true, toneMapping: true },
    beforeScene: ({ scene: threeScene }) => {
      threeScene.environment = pluginEnv;
    },
  };
  const player = new Vim3DPlayer(scene, { renderer: output, plugins: [plugin] });
  player.seek(0);

  expect(player.adapter.world.group.parent).toBeNull();
  expect(player.adapter.world.group.visible).toBe(false);
  expect(player.adapter.world.sky.visible).toBe(false);
  expect(player.adapter.world.sun.visible).toBe(false);
  expect(player.adapter.world.ambient.visible).toBe(false);
  expect(player.adapter.scene.fog).toBeNull();
  expect(player.adapter.scene.environment).toBe(pluginEnv);
  expect(output.toneMapping).toBe(NoToneMapping);

  // Re-applying a frame preserves the plugin environment and keeps overrides active.
  player.seek(1);
  expect(player.adapter.scene.environment).toBe(pluginEnv);
  expect(player.adapter.world.sky.visible).toBe(false);
  expect(player.adapter.scene.fog).toBeNull();

  player.dispose();
  pluginEnv.dispose();
});

test('partial sky override keeps @world sun and ambient lights while suppressing default sky and environment', () => {
  const scene = compiled([
    'vim3d 2',
    'world origin 37.7749 -122.4194 0',
    'world datetime 2026-07-25T12:00:00-07:00',
    'world sky on',
    'world sun on',
    'view transform agx',
    'add cube',
  ].join('\n'));
  const output = mockRenderer();
  const seenToneMapping: number[] = [];
  output.render.mockImplementation(() => seenToneMapping.push(output.toneMapping));
  const player = new Vim3DPlayer(scene, { renderer: output, plugins: [{ overrides: { sky: true } }] });
  player.seek(0);

  expect(player.adapter.world.group.parent).toBe(player.adapter.scene);
  expect(player.adapter.world.sky.visible).toBe(false);
  expect(player.adapter.world.sun.visible).toBe(true);
  expect(seenToneMapping).toEqual([AgXToneMapping]);
  player.dispose();
});

test('onMaterial hook replaces materials without disposing plugin-owned shared materials', () => {
  const scene = compiled('add cube\nname water\nadd sphere\nname rock');
  const output = mockRenderer();
  const seabed = new MeshStandardMaterial({ color: '#6f6656', roughness: 1 });
  const seabedDisposed = jest.fn();
  seabed.addEventListener('dispose', seabedDisposed);
  const visited: string[] = [];

  const plugin: Vim3DRenderPlugin = {
    name: 'water-swap',
    onMaterial: (material, { path }) => {
      visited.push(path ?? '');
      if (path === '/obj/water') return seabed;
      material.userData.decorated = true;
    },
  };
  const player = new Vim3DPlayer(scene, { renderer: output, plugins: [plugin] });
  player.seek(0);

  const water = player.adapter.getObject('/obj/water') as Mesh;
  const rock = player.adapter.getObject('/obj/rock') as Mesh;
  expect(visited).toEqual(['/obj/rock', '/obj/water']);
  expect(water.material).toBe(seabed);
  expect((rock.material as MeshStandardMaterial).userData.decorated).toBe(true);

  player.dispose();
  expect(seabedDisposed).not.toHaveBeenCalled();
  seabed.dispose();
});

test('shared HDR + float depth pipeline runs passes in stage order with ping-pong HDR buffers and Fly-for-Fog flow', () => {
  const scene = compiled([
    'vim3d 2',
    'world origin 37.7749 -122.4194 0',
    'world datetime 2026-07-25T19:55:00-07:00',
    'add cube',
  ].join('\n'));
  const output = mockRenderer(1280, 720, true);
  const trace: string[] = [];
  let capturedTargets: {
    sceneTarget?: WebGLRenderTarget;
    airOut?: WebGLRenderTarget;
    raysIn?: WebGLRenderTarget;
    bloomIn?: WebGLRenderTarget;
    gradeIn?: WebGLRenderTarget;
  } = {};

  output.render.mockImplementation((renderedScene) => {
    if (renderedScene === player.adapter.scene) trace.push('scene');
  });

  const flyForFog: Vim3DRenderPlugin = {
    name: 'fly-for-fog',
    overrides: { sky: true, lights: true, haze: true, toneMapping: true },
    reversedDepth: true,
    samples: 4,
    beforeScene: ({ world, reversedDepth, width, height }) => {
      expect(world?.sun).toBeDefined();
      expect(reversedDepth).toBe(true);
      expect([width, height]).toEqual([1280, 720]);
      trace.push('beforeScene:sky');
    },
    passes: [
      {
        name: 'fog',
        stage: 'pre-composite',
        render: (frame: RenderPassContext) => {
          expect(frame.sceneTarget.texture.type).toBe(HalfFloatType);
          expect(frame.sceneTarget.samples).toBe(4);
          expect(frame.depth).toBeInstanceOf(DepthTexture);
          expect(frame.depth.type).toBe(FloatType);
          expect(frame.hdrIn).toBe(frame.sceneTarget);
          capturedTargets.sceneTarget = frame.sceneTarget;
          trace.push('pre-composite:fog');
        },
      },
      {
        name: 'air',
        stage: 'hdr',
        writesHdr: true,
        render: (frame: RenderPassContext) => {
          expect(frame.hdrIn).toBe(frame.sceneTarget);
          expect(frame.hdrOut).not.toBe(frame.sceneTarget);
          capturedTargets.airOut = frame.hdrOut;
          trace.push('hdr:air');
        },
      },
      {
        name: 'rays',
        stage: 'hdr',
        writesHdr: false,
        render: (frame: RenderPassContext) => {
          expect(frame.hdrIn).toBe(capturedTargets.airOut);
          expect(frame.color).toBe(frame.sceneTarget.texture);
          expect(frame.depth).toBe(frame.sceneTarget.depthTexture);
          capturedTargets.raysIn = frame.hdrIn;
          trace.push('hdr:rays');
        },
      },
      {
        name: 'bloom',
        stage: 'hdr',
        writesHdr: false,
        render: (frame: RenderPassContext) => {
          expect(frame.hdrIn).toBe(capturedTargets.airOut);
          capturedTargets.bloomIn = frame.hdrIn;
          trace.push('hdr:bloom');
        },
      },
      {
        name: 'meter',
        stage: 'hdr',
        writesHdr: false,
        render: () => {
          trace.push('hdr:meter');
        },
      },
      {
        name: 'grade',
        stage: 'tone-map',
        render: (frame: RenderPassContext) => {
          expect(frame.hdrIn).toBe(capturedTargets.airOut);
          expect(frame.outputTarget).toBeNull();
          capturedTargets.gradeIn = frame.hdrIn;
          frame.renderer.setRenderTarget(frame.outputTarget);
          trace.push('tone-map:grade');
        },
      },
    ],
  };

  const player = new Vim3DPlayer(scene, { renderer: output, plugins: [flyForFog] });
  player.seek(0);

  expect(trace).toEqual([
    'beforeScene:sky',
    'scene',
    'pre-composite:fog',
    'hdr:air',
    'hdr:rays',
    'hdr:bloom',
    'hdr:meter',
    'tone-map:grade',
  ]);
  expect(capturedTargets.raysIn).toBe(capturedTargets.airOut);
  expect(capturedTargets.bloomIn).toBe(capturedTargets.airOut);
  expect(capturedTargets.gradeIn).toBe(capturedTargets.airOut);
  expect(output.getRenderTarget()).toBeNull();

  // Redraws preserve the last snapshot's world for beforeScene / passes.
  trace.length = 0;
  player.redraw();
  expect(trace[0]).toBe('beforeScene:sky');
  expect(trace.at(-1)).toBe('tone-map:grade');

  player.dispose();
});

test('multi-pass hdr ping-pong swaps hdrA and hdrB without clobbering sceneTarget, and blits automatically when no tone-map pass is registered', () => {
  const adapter = new Vim3DThreeScene();
  const output = mockRenderer(640, 480);
  const camera = new PerspectiveCamera();
  const seen: { pass: string; hdrIn: WebGLRenderTarget; hdrOut: WebGLRenderTarget; sceneTarget: WebGLRenderTarget }[] = [];

  const pluginA: Vim3DRenderPlugin = {
    passes: [{
      stage: 'hdr',
      writesHdr: true,
      render: ({ hdrIn, hdrOut, sceneTarget }) => seen.push({ pass: 'A', hdrIn, hdrOut, sceneTarget }),
    }],
  };
  const pluginB: Vim3DRenderPlugin = {
    passes: [{
      stage: 'hdr',
      writesHdr: true,
      render: ({ hdrIn, hdrOut, sceneTarget }) => seen.push({ pass: 'B', hdrIn, hdrOut, sceneTarget }),
    }],
  };

  const presenter = new Vim3DPresentation(adapter, output, { plugins: [pluginA, pluginB] });
  presenter.render(camera);

  expect(seen).toHaveLength(2);
  expect(seen[0].hdrIn).toBe(seen[0].sceneTarget);
  expect(seen[1].hdrIn).toBe(seen[0].hdrOut);
  expect(seen[1].hdrOut).not.toBe(seen[0].sceneTarget);
  expect(seen[1].hdrOut).not.toBe(seen[0].hdrOut);
  // 1 scene render + 1 built-in blit render to outputTarget.
  expect(output.render).toHaveBeenCalledTimes(2);
  expect(output.setRenderTarget).toHaveBeenLastCalledWith(null, 0, 0);

  presenter.dispose();
  adapter.dispose();
});

test('resize notifies plugins and recreates shared targets, and dispose cleans up targets and plugins', () => {
  const adapter = new Vim3DThreeScene();
  const output = mockRenderer(400, 300);
  const camera = new PerspectiveCamera();
  const resizes: [number, number][] = [];
  const disposed = jest.fn();
  const targets: WebGLRenderTarget[] = [];

  const plugin: Vim3DRenderPlugin = {
    needsDepth: true,
    resize: (w, h) => resizes.push([w, h]),
    dispose: disposed,
    passes: [{ stage: 'pre-composite', render: ({ sceneTarget }) => { targets.push(sceneTarget); } }],
  };

  const presenter = new Vim3DPresentation(adapter, output, { plugins: [plugin] });
  presenter.render(camera);
  expect(resizes).toEqual([[400, 300]]);
  expect([targets[0].width, targets[0].height]).toEqual([400, 300]);

  const targetDisposed = jest.fn();
  targets[0].addEventListener('dispose', targetDisposed);

  output.viewport.set(0, 0, 1024, 768);
  presenter.render(camera);
  expect(resizes).toEqual([[400, 300], [1024, 768]]);
  expect(targetDisposed).toHaveBeenCalledTimes(1);
  expect([targets[1].width, targets[1].height]).toEqual([1024, 768]);

  const secondDisposed = jest.fn();
  targets[1].addEventListener('dispose', secondDisposed);
  presenter.dispose();
  expect(secondDisposed).toHaveBeenCalledTimes(1);
  expect(disposed).toHaveBeenCalledTimes(1);
  adapter.dispose();
});

test('addPlugin registers dynamically, receives current viewport size, and unsubscribes cleanly', () => {
  const scene = compiled('add cube');
  const output = mockRenderer(500, 250);
  const player = new Vim3DPlayer(scene, { renderer: output });
  player.seek(0);

  const resizes: [number, number][] = [];
  const beforeCalls = jest.fn();
  const unsubscribe = player.addPlugin({
    resize: (w, h) => resizes.push([w, h]),
    beforeScene: beforeCalls,
  });
  expect(resizes).toEqual([[500, 250]]);
  player.redraw();
  expect(beforeCalls).toHaveBeenCalledTimes(1);

  unsubscribe();
  player.redraw();
  expect(beforeCalls).toHaveBeenCalledTimes(1);

  player.dispose();
});

test('falls back to UnsignedByteType render targets when half-float color buffers are unsupported', () => {
  const adapter = new Vim3DThreeScene();
  const output = Object.assign(mockRenderer(640, 480), {
    extensions: { has: () => false },
  });
  const camera = new PerspectiveCamera();
  let seenSceneTarget: WebGLRenderTarget | undefined;
  let seenHdrOut: WebGLRenderTarget | undefined;

  const presenter = new Vim3DPresentation(adapter, output, {
    plugins: [{
      passes: [{
        stage: 'hdr',
        render: ({ sceneTarget, hdrOut }) => {
          seenSceneTarget = sceneTarget;
          seenHdrOut = hdrOut;
        },
      }],
    }],
  });
  presenter.render(camera);

  expect(seenSceneTarget?.texture.type).toBe(UnsignedByteType);
  expect(seenHdrOut?.texture.type).toBe(UnsignedByteType);

  presenter.dispose();
  adapter.dispose();
});

test('custom non-WebGL FrameRenderer does not suppress default @world sky/lights via plugin overrides', () => {
  const scene = compiled([
    'vim3d 2',
    'world origin 37.7749 -122.4194 0',
    'world datetime 2026-07-25T12:00:00-07:00',
    'world sky on',
    'world sun on',
    'add cube',
  ].join('\n'));
  const customRenderer = { render: jest.fn() };
  const player = new Vim3DPlayer(scene, {
    renderer: customRenderer,
    plugins: [{ overrides: { sky: true, lights: true, haze: true, toneMapping: true } }],
  });
  player.seek(0);

  expect(player.adapter.world.group.parent).toBe(player.adapter.scene);
  expect(player.adapter.world.sky.visible).toBe(true);
  expect(player.adapter.world.sun.visible).toBe(true);
  expect(player.adapter.world.ambient.visible).toBe(true);
  expect(customRenderer.render).toHaveBeenCalledTimes(1);

  player.dispose();
});

test('unsubscribing a lights override restores both @world sun and hemisphere ambient fill', () => {
  const scene = compiled([
    'vim3d 2',
    'world origin 37.7749 -122.4194 0',
    'world datetime 2026-07-25T12:00:00-07:00',
    'world sun on',
    'add cube',
  ].join('\n'));
  const output = mockRenderer();
  const player = new Vim3DPlayer(scene, { renderer: output });
  const unsubscribe = player.addPlugin({ overrides: { lights: true } });
  player.seek(0);
  expect(player.adapter.world.sun.visible).toBe(false);
  expect(player.adapter.world.ambient.visible).toBe(false);

  unsubscribe();
  player.seek(1);
  expect(player.adapter.world.sun.visible).toBe(true);
  expect(player.adapter.world.ambient.visible).toBe(true);

  player.dispose();
});

test('onMaterial rebinds cached procedural meshes and runs on procedural roof, line, and points materials', () => {
  const scene = compiled([
    'node /geo/box geo:box', 'set width 2', 'set height 2', 'set depth 2',
    'node /geo/extrude geo:extrude', 'set footprint [[0,0],[2,0],[2,2],[0,2]]', 'set height 3',
    'node /geo/hill geo:heightfield',
    'set grid {"columns":3,"rows":3,"origin":[0,0],"spacing":[1,1],"heights":[0,0,0,0,1,0,0,0,0]}',
    'node /geo/trail geo:drape', 'set feature {"kind":"curve","vertices":[[0,0,1],[2,0,1]]}',
    'connect /geo/hill/heightfield /geo/trail/heightfield',
    'node /geo/marker geo:drape', 'set feature {"kind":"point","position":[1,0,1]}',
    'connect /geo/hill/heightfield /geo/marker/heightfield',
    'add geo', 'name box', 'connect /geo/box/geometry /obj/box/geometry',
    'add geo', 'name ext', 'connect /geo/extrude/geometry /obj/ext/geometry',
    'add geo', 'name crv', 'connect /geo/trail/geometry /obj/crv/geometry',
    'add geo', 'name pts', 'connect /geo/marker/geometry /obj/pts/geometry',
  ].join('\n'));
  const output = mockRenderer();
  const player = new Vim3DPlayer(scene, { renderer: output });
  player.seek(0);

  const boxGroup = player.adapter.getObject('/obj/box') as Group;
  const extGroup = player.adapter.getObject('/obj/ext') as Group;
  const crvGroup = player.adapter.getObject('/obj/crv') as Group;
  const ptsGroup = player.adapter.getObject('/obj/pts') as Group;
  const cachedBoxMesh = boxGroup.children[0] as Mesh;
  const originalBoxMat = cachedBoxMesh.material;

  const customSurface = new MeshStandardMaterial({ color: '#ff0000' });
  const customRoof = new MeshStandardMaterial({ color: '#00ff00' });
  const customLine = new LineBasicMaterial({ color: '#0000ff' });
  const customPoints = new PointsMaterial({ color: '#ffff00' });
  let extCalls = 0;

  const unsubscribe = player.addPlugin({
    onMaterial: (_mat, { path }) => {
      if (path === '/obj/box') return customSurface;
      if (path === '/obj/ext') return extCalls++ % 2 === 0 ? customSurface : customRoof;
      if (path === '/obj/crv') return customLine;
      if (path === '/obj/pts') return customPoints;
    },
  });

  // Seeking with unchanged procedural geometry must still rebind cached meshes/lines/points.
  player.seek(1);
  expect(boxGroup.children[0]).toBe(cachedBoxMesh);
  expect(cachedBoxMesh.material).toBe(customSurface);
  expect(cachedBoxMesh.material).not.toBe(originalBoxMat);
  expect((extGroup.children[0] as Mesh).material).toEqual([customSurface, customRoof]);
  expect((crvGroup.children[0] as Line).material).toBe(customLine);
  expect((ptsGroup.children[0] as Points).material).toBe(customPoints);

  unsubscribe();
  player.dispose();
  customSurface.dispose();
  customRoof.dispose();
  customLine.dispose();
  customPoints.dispose();
});
