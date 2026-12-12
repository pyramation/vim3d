import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CompiledScene, compileScene } from '@vim3d/core';
import {
  Color, type Mesh, MeshPhongMaterial, MeshPhysicalMaterial, NoToneMapping, type ShaderMaterial, type Vector3, Vector4,
  type WebGLProgramParametersWithUniforms, WebGLRenderer, type WebGLRenderTarget,
} from 'three';

import {
  createBloomPlugin, createDepthFogPlugin, createPhysicalSkyPlugin, createWaterPlugin, patchMaterialShader,
  type RenderMaterialContext, Vim3DPlayer, type Vim3DRenderPlugin,
} from '../dist/index.js';

function compiled(text: string): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 24, frameCount: 4 });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function mockRenderer(width = 800, height = 600, reversedDepthBuffer = false) {
  const viewport = new Vector4(0, 0, width, height);
  let activeTarget: WebGLRenderTarget | null = null;
  const targets: (WebGLRenderTarget | null)[] = [];
  const materials: ShaderMaterial[] = [];
  return Object.assign(Object.create(WebGLRenderer.prototype) as WebGLRenderer, {
    capabilities: { reversedDepthBuffer },
    toneMapping: NoToneMapping,
    getCurrentViewport: (target: Vector4) => target.copy(viewport),
    getRenderTarget: () => activeTarget,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (target: Color) => target.set(0),
    getClearAlpha: () => 1,
    setClearColor: jest.fn(),
    setRenderTarget: jest.fn((target: WebGLRenderTarget | null) => { activeTarget = target; }),
    shadowMap: { enabled: false, autoUpdate: true, needsUpdate: true, type: 0 },
    render: jest.fn((scene: { children: { material?: ShaderMaterial }[] }) => {
      targets.push(activeTarget);
      materials.push(scene.children[0]?.material as ShaderMaterial);
    }),
    viewport,
    /** Render targets drawn into, in order. */
    targets,
    /** Material of the first child of each rendered scene, in order: the full-screen material for post passes. */
    materials,
  });
}

// The parts of Three's lit shaders that the built-in material patches hook into.
function litShader(): WebGLProgramParametersWithUniforms {
  return {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n}',
  } as unknown as WebGLProgramParametersWithUniforms;
}

const waterfront = [
  'vim3d 2',
  'world origin 37.7749 -122.4194 0',
  'world datetime 2026-06-21T19:35:00-07:00',
  'world sky on',
  'world sun on',
  'world haze density 0.004',
  'world haze color 0.85 0.72 0.6',
  'world haze height 60',
  'view transform agx',
  'add cube', 'name bay', 'diffuse 0.03 0.13 0.2 1', 'roughness 0.4', 'tag water',
  'add cube', 'name pond', 'diffuse 0.1 0.2 0.3 1', 'tag water pond',
  'add cube', 'name water', 'diffuse 0.5 0.5 0.5 1', 'roughness 0.9',
].join('\n');

test('onMaterial receives authored tags so plugins match on meaning instead of names', () => {
  const seen = new Map<string, readonly string[]>();
  const plugin: Vim3DRenderPlugin = {
    onMaterial: (_material, { path, tags, snapshot }: RenderMaterialContext) => {
      seen.set(path!, tags);
      expect(snapshot?.tags ?? []).toEqual(tags);
    },
  };
  const player = new Vim3DPlayer(compiled(waterfront), { renderer: mockRenderer(), plugins: [plugin] });
  player.seek(0);
  expect(Object.fromEntries(seen)).toEqual({ '/obj/bay': ['water'], '/obj/pond': ['pond', 'water'], '/obj/water': [] });
  player.dispose();
});

test('patchMaterialShader composes patches, is idempotent per key and restores cleanly in any order', () => {
  const material = new MeshPhongMaterial();
  const baseKey = material.customProgramCacheKey();
  const order: string[] = [];
  const removeA = patchMaterialShader(material, 'a', () => order.push('a'));
  expect(patchMaterialShader(material, 'a', () => order.push('a-again'))).toBe(removeA);
  const removeB = patchMaterialShader(material, 'b', () => order.push('b'));
  material.onBeforeCompile(litShader(), {} as WebGLRenderer);
  expect(order).toEqual(['a', 'b']);
  expect(material.customProgramCacheKey()).toMatch(/\}:a:b$/);

  // Removing the inner patch first leaves the outer one working.
  removeA();
  order.length = 0;
  material.onBeforeCompile(litShader(), {} as WebGLRenderer);
  expect(order).toEqual(['b']);
  expect(material.customProgramCacheKey()).toMatch(/\}:b$/);
  removeB();
  order.length = 0;
  material.onBeforeCompile(litShader(), {} as WebGLRenderer);
  expect(order).toEqual([]);
  expect(material.customProgramCacheKey()).toBe(baseKey);
  material.dispose();
});

test('water plugin restyles only water-tagged surfaces, on physical and Phong materials, and composes with other patches', () => {
  const output = mockRenderer();
  const other: Vim3DRenderPlugin = {
    onMaterial: material => { patchMaterialShader(material, 'tint', shader => { shader.uniforms.tint = { value: 1 }; }); },
  };
  const water = createWaterPlugin({ waveLength: 8, waveStrength: 0.2, waveSpeed: 2, roughness: 0.05, reflectivity: 0.5 });
  const player = new Vim3DPlayer(compiled(waterfront), { renderer: output, plugins: [other, water] });
  player.seek(0);
  player.seek(2);

  const material = (name: string) => (player.adapter.getObject('/obj/' + name) as Mesh).material as MeshPhysicalMaterial & MeshPhongMaterial;
  const bay = material('bay'), pond = material('pond'), named = material('water');
  expect(bay).toBeInstanceOf(MeshPhysicalMaterial);
  expect(bay.roughness).toBe(0.05);
  expect(pond).toBeInstanceOf(MeshPhongMaterial);
  expect(pond.shininess).toBeGreaterThan(700);
  // An object merely named "water" is left alone.
  expect(named.roughness).toBeCloseTo(0.9);
  expect(named.customProgramCacheKey()).not.toContain('vim3d-water');

  for (const tagged of [bay, pond]) {
    expect(tagged.customProgramCacheKey()).toContain(':tint:vim3d-water');
    const shader = litShader();
    tagged.onBeforeCompile(shader, output);
    expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(['tint', 'vim3dWaterTime', 'vim3dWaterWave', 'vim3dWaterReflection']));
    expect(shader.vertexShader).toContain('vim3dWaterPosition = ');
    expect(shader.fragmentShader).toContain('vim3dWaterSlope(vim3dWaterPosition.xz, vim3dWaterTime)');
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += vim3dWaterReflection.rgb');
    expect(shader.uniforms.vim3dWaterTime.value).toBeCloseTo(2 / 24);
    expect((shader.uniforms.vim3dWaterWave.value as Vector3).toArray()).toEqual([8, 0.2, 2]);
    // Reflection strength follows the world's daylight.
    expect(shader.uniforms.vim3dWaterReflection.value[3]).toBeGreaterThan(0);
    expect(shader.uniforms.vim3dWaterReflection.value[3]).toBeLessThanOrEqual(0.5);
  }

  const key = bay.customProgramCacheKey();
  player.seek(3);
  expect(material('bay')).toBe(bay);
  expect(bay.customProgramCacheKey()).toBe(key);

  water.dispose!();
  expect(bay.customProgramCacheKey()).not.toContain('vim3d-water');
  const shader = litShader();
  bay.onBeforeCompile(shader, output);
  expect(shader.uniforms.vim3dWaterTime).toBeUndefined();
  expect(shader.uniforms.tint).toBeDefined();
  player.dispose();
});

test('water plugin drops its patch when a timed edit removes the tag, and honours a custom tag, colour and clock', () => {
  const scene = compiled(['add cube', 'name pool', 'roughness 0.5', 'tag lagoon', 'at 2 tag none'].join('\n'));
  const plugin = createWaterPlugin({ tag: 'lagoon', color: [0, 0.5, 1], time: () => 42 });
  const output = mockRenderer();
  const player = new Vim3DPlayer(scene, { renderer: output, plugins: [plugin] });
  player.seek(0);
  const pool = (player.adapter.getObject('/obj/pool') as Mesh).material as MeshPhysicalMaterial;
  expect(pool.color.toArray()).toEqual([0, 0.5, 1]);
  const shader = litShader();
  pool.onBeforeCompile(shader, output);
  expect(shader.uniforms.vim3dWaterTime.value).toBe(42);
  player.seek(2);
  expect(pool.customProgramCacheKey()).not.toContain('vim3d-water');
  expect(pool.roughness).toBeCloseTo(0.5);
  player.dispose();
});

test('physical sky replaces the default dome, follows the world sun and cleans up', () => {
  const plugin = createPhysicalSkyPlugin({ environment: false, turbidity: 4 });
  expect(plugin.overrides).toEqual({ sky: true });
  const output = mockRenderer();
  const player = new Vim3DPlayer(compiled(waterfront), { renderer: output, plugins: [plugin] });
  player.seek(0);

  const { scene, world } = player.adapter;
  expect(world.sky.visible).toBe(false);
  expect(world.sun.visible).toBe(true);
  expect(plugin.sky.parent).toBe(scene);
  const uniforms = plugin.sky.material.uniforms;
  expect(uniforms.turbidity.value).toBe(4);
  const sun = uniforms.sunDirection.value as Vector3;
  // Late June evening in San Francisco: the sun is low in the west-north-west (-X is west, -Z is north).
  expect(sun.length()).toBeCloseTo(1);
  expect(sun.x).toBeLessThan(-0.8);
  expect(sun.y).toBeGreaterThan(0.1);
  expect(sun.y).toBeLessThan(0.3);
  expect(sun.z).toBeLessThan(0);
  expect(scene.environment).toBeNull();
  // No post passes: the sky draws inside the normal scene render.
  expect(output.render).toHaveBeenCalledTimes(1);

  player.dispose();
  expect(plugin.sky.parent).toBeNull();
});

test('physical sky falls back to its own sun direction without a world', () => {
  const plugin = createPhysicalSkyPlugin({ environment: false, sunDirection: [0, 3, 4] });
  const player = new Vim3DPlayer(compiled('add cube'), { renderer: mockRenderer(), plugins: [plugin] });
  player.seek(0);
  const sun = plugin.sky.material.uniforms.sunDirection.value as Vector3;
  expect(sun.x).toBe(0);
  expect(sun.y).toBeCloseTo(0.6);
  expect(sun.z).toBeCloseTo(0.8);
  player.dispose();
});

test('depth fog replaces material haze with one depth pass driven by the world haze', () => {
  const plugin = createDepthFogPlugin({ sky: 0.25 });
  expect(plugin.overrides).toEqual({ haze: true });
  expect(plugin.needsDepth).toBe(true);
  const output = mockRenderer(800, 600, true);
  const player = new Vim3DPlayer(compiled(waterfront), { renderer: output, plugins: [plugin] });
  player.seek(0);

  expect(player.adapter.scene.fog).toBeNull();
  // Scene render, the fog pass into an HDR buffer, then the tone-mapping blit to the canvas.
  expect(output.render).toHaveBeenCalledTimes(3);
  expect(output.targets[1]).not.toBeNull();
  expect(output.targets[1]).not.toBe(output.targets[0]);
  expect(output.targets[2]).toBeNull();
  const { uniforms } = output.materials[1];
  expect(uniforms.tColor.value).toBe(output.targets[0]!.texture);
  expect(uniforms.tDepth.value).toBe(output.targets[0]!.depthTexture);
  expect(uniforms.fogDensity.value).toBe(0.004);
  expect(uniforms.fogHeight.value).toBe(60);
  expect((uniforms.fogColor.value as Color).toArray().map(v => +v.toFixed(2))).toEqual([0.85, 0.72, 0.6]);
  expect(uniforms.fogSky.value).toBe(0.25);
  expect(uniforms.reversedDepth.value).toBe(true);
  const camera = player.adapter.getCamera()!;
  expect(uniforms.cameraWorld.value.equals(camera.matrixWorld)).toBe(true);
  expect(uniforms.inverseProjection.value.equals(camera.projectionMatrixInverse)).toBe(true);
  // The blit reads what the fog pass wrote.
  expect(output.materials[2].uniforms.tDiffuse.value).toBe(output.targets[1]!.texture);
  player.dispose();
});

test('depth fog options override the world haze and stay clear without any haze', () => {
  const output = mockRenderer();
  const plugin = createDepthFogPlugin({ color: [1, 0, 0], density: 0.02, height: 10 });
  const player = new Vim3DPlayer(compiled(waterfront), { renderer: output, plugins: [plugin] });
  player.seek(0);
  expect(output.materials[1].uniforms).toMatchObject({ fogDensity: { value: 0.02 }, fogHeight: { value: 10 }, fogSky: { value: 0 } });
  expect((output.materials[1].uniforms.fogColor.value as Color).toArray()).toEqual([1, 0, 0]);
  player.dispose();

  const clear = mockRenderer();
  const clearPlayer = new Vim3DPlayer(compiled('add cube'), { renderer: clear, plugins: [createDepthFogPlugin({ sky: 1 })] });
  clearPlayer.seek(0);
  expect(clear.materials[1].uniforms).toMatchObject({ fogDensity: { value: 0 }, fogSky: { value: 0 } });
  clearPlayer.dispose();
});

test('bloom blurs down and back up a mip chain and writes the composite to the HDR buffer', () => {
  const output = mockRenderer(800, 600);
  const plugin = createBloomPlugin({ threshold: 1.5, knee: 0.5, intensity: 0.8, radius: 0.5, levels: 3 });
  expect(plugin.needsHdr).toBe(true);
  const player = new Vim3DPlayer(compiled('add cube\nemission 8 4 1 1'), { renderer: output, plugins: [plugin] });
  player.seek(0);

  // Scene, 3 downsamples, 2 upsamples, composite, blit.
  expect(output.render).toHaveBeenCalledTimes(8);
  const sizes = output.targets.slice(1, 7).map(target => [target!.width, target!.height]);
  expect(sizes).toEqual([[400, 300], [200, 150], [100, 75], [200, 150], [400, 300], [800, 600]]);
  const sceneTarget = output.targets[0]!;
  const composite = output.targets[6]!;
  expect(composite).not.toBe(sceneTarget);
  expect(output.targets[7]).toBeNull();
  expect(output.materials[7].uniforms.tDiffuse.value).toBe(composite.texture);
  const down = output.materials[1].uniforms, up = output.materials[6].uniforms;
  expect((down.curve.value as Vector3).toArray()).toEqual([1.5, 0.75, 0]);
  expect(up.tBase.value).toBe(sceneTarget.texture);
  expect(up.weight.value).toBe(0.8);

  // Mip targets are reused across frames and released on resize and dispose.
  const mip = output.targets[1]!;
  const disposed = jest.fn();
  mip.addEventListener('dispose', disposed);
  player.seek(1);
  expect(output.targets[9]).toBe(mip);
  expect(disposed).not.toHaveBeenCalled();
  player.dispose();
  expect(disposed).toHaveBeenCalledTimes(1);
});

test('fog then bloom chain through the HDR ping-pong in plugin order alongside water and sky', () => {
  const output = mockRenderer();
  const plugins = [
    createWaterPlugin(), createPhysicalSkyPlugin({ environment: false }), createDepthFogPlugin(), createBloomPlugin({ levels: 2 }),
  ];
  const example = readFileSync(join(__dirname, '../../../../docs/examples/tagged-water.vim3d'), 'utf8');
  const player = new Vim3DPlayer(compiled(example), { renderer: output, plugins });
  player.seek(0);
  const bay = (player.adapter.getObject('/obj/bay') as Mesh).material as MeshPhysicalMaterial;
  expect(bay.customProgramCacheKey()).toContain('vim3d-water');
  // Scene, fog, 2 downsamples, 1 upsample, composite, blit.
  expect(output.render).toHaveBeenCalledTimes(7);
  const fogged = output.targets[1]!;
  expect(output.materials[5].uniforms.tBase.value).toBe(fogged.texture);
  expect(output.targets[5]).not.toBe(fogged);
  expect(output.materials[6].uniforms.tDiffuse.value).toBe(output.targets[5]!.texture);
  player.dispose();
});

test('built-in plugins reject invalid options', () => {
  expect(() => createWaterPlugin({ roughness: 2 })).toThrow(RangeError);
  expect(() => createWaterPlugin({ waveLength: 0 })).toThrow(RangeError);
  expect(() => createPhysicalSkyPlugin({ mieDirectionalG: 1 })).toThrow(RangeError);
  expect(() => createPhysicalSkyPlugin({ turbidity: Number.NaN })).toThrow(RangeError);
  expect(() => createDepthFogPlugin({ density: -1 })).toThrow(RangeError);
  expect(() => createDepthFogPlugin({ sky: 2 })).toThrow(RangeError);
  expect(() => createBloomPlugin({ levels: 0 })).toThrow(RangeError);
  expect(() => createBloomPlugin({ knee: 1.5 })).toThrow(RangeError);
});
