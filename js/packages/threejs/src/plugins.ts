import type { FrameSnapshot, MaterialSnapshot, WorldSnapshot } from '@vim3d/core';
import {
  type Camera, Color, type DepthTexture, DoubleSide, type Material, Mesh, MeshPhongMaterial, MeshPhysicalMaterial,
  Object3D, OrthographicCamera, PerspectiveCamera, type Scene, type Texture, Vector4, type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

import type { SurfaceMaterial } from './geometry.js';
import { GTAOPass } from './gtao.js';

export interface RenderPluginOverrides {
  /** Skip Vim3D's default `@world` sky dome and environment lighting. */
  readonly sky?: boolean;
  /** Skip Vim3D's default `@world` sun and hemisphere fill lights. */
  readonly lights?: boolean;
  /** Skip authored scene lights (`/obj/...` point, spot, directional, ambient, hemisphere, area, and light-instances). */
  readonly authoredLights?: boolean;
  /** Skip Vim3D's default `Vim3DHaze` fog and shader injection. */
  readonly haze?: boolean;
  /** Skip applying `adapter.toneMapping` on the renderer (plugin grades/tone-maps its own output). */
  readonly toneMapping?: boolean;
}

export interface RenderMaterialContext {
  readonly object: Object3D;
  readonly path?: string;
  readonly snapshot?: MaterialSnapshot;
  /** The material's authored semantic tags (`tag water`), empty when it has none. Match on these, not on names. */
  readonly tags: readonly string[];
}

export type RenderPassStage = 'pre-composite' | 'hdr' | 'tone-map';

export interface RenderSceneContext {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera;
  readonly world?: WorldSnapshot;
  readonly snapshot?: FrameSnapshot;
  readonly width: number;
  readonly height: number;
  readonly reversedDepth: boolean;
}

export interface RenderPassContext extends RenderSceneContext {
  readonly color: Texture;
  readonly depth: DepthTexture;
  readonly sceneTarget: WebGLRenderTarget;
  /** Current HDR input buffer; starts as `sceneTarget` and swaps after each `hdr` pass with `writesHdr: true`. */
  readonly hdrIn: WebGLRenderTarget;
  /** Alternate HDR buffer for ping-pong `hdr` passes. */
  readonly hdrOut: WebGLRenderTarget;
  /** Target that was bound before `Vim3DPresentation.render()` (typically `null` for the canvas). */
  readonly outputTarget: WebGLRenderTarget | null;
}

export interface RenderPluginPass {
  readonly name?: string;
  readonly stage: RenderPassStage;
  /** For `hdr` passes: set `true` when the pass writes its result into `hdrOut` so subsequent passes read it as `hdrIn`. */
  readonly writesHdr?: boolean;
  readonly render: (context: RenderPassContext) => void;
}

export interface Vim3DRenderPlugin {
  readonly name?: string;
  readonly overrides?: RenderPluginOverrides;
  /** Request the shared offscreen HDR + float depth scene target even without custom passes. */
  readonly needsDepth?: boolean;
  /** Request the shared offscreen HDR scene target. */
  readonly needsHdr?: boolean;
  /** Hint to `Vim3DPlayer` to enable `reversedDepthBuffer: true` when creating its own `WebGLRenderer`. */
  readonly reversedDepth?: boolean;
  /** MSAA sample count for the shared offscreen scene target (default 4 when pipeline is active). */
  readonly samples?: number;
  /** Called when `Vim3DThreeScene` creates or updates a material; return a Material to replace it. */
  readonly onMaterial?: (material: Material, context: RenderMaterialContext) => Material | void;
  /** Runs after camera setup and before the scene beauty render. */
  readonly beforeScene?: (context: RenderSceneContext) => void;
  /** Runs in a `finally` block after the scene beauty render and all post-processing passes finish. */
  readonly afterScene?: (context: RenderSceneContext) => void;
  /** Ordered post-processing passes executed after the scene renders into the shared HDR/depth target. */
  readonly passes?: readonly RenderPluginPass[];
  /** Called whenever the drawing viewport dimensions change. */
  readonly resize?: (width: number, height: number) => void;
  readonly dispose?: () => void;
}

export interface SceneAmbientOcclusion {
  readonly enabled: boolean;
  readonly radius?: number;
  readonly strength?: number;
}

export type AmbientOcclusionOptions = boolean | {
  readonly radius?: number;
  readonly strength?: number;
  readonly samples?: number;
  readonly resolutionScale?: number;
};

export function mergePluginOverrides(plugins: readonly Vim3DRenderPlugin[]): RenderPluginOverrides {
  let sky = false, lights = false, authoredLights = false, haze = false, toneMapping = false;
  for (const plugin of plugins) {
    if (plugin.overrides?.sky) sky = true;
    if (plugin.overrides?.lights) lights = true;
    if (plugin.overrides?.authoredLights) authoredLights = true;
    if (plugin.overrides?.haze) haze = true;
    if (plugin.overrides?.toneMapping) toneMapping = true;
  }
  return { sky, lights, authoredLights, haze, toneMapping };
}

/**
 * Composes multiple render plugins into one reusable `Vim3DRenderPlugin` (e.g. a named visual style).
 * Falsy entries are ignored. `afterScene` and `dispose` run in reverse order so state restores LIFO.
 */
export function composeRenderPlugins(
  ...plugins: readonly (Vim3DRenderPlugin | false | null | undefined)[]
): Vim3DRenderPlugin {
  const active = plugins.filter((plugin): plugin is Vim3DRenderPlugin => Boolean(plugin));
  const overrides = mergePluginOverrides(active);
  const hasMaterial = active.some(plugin => plugin.onMaterial);
  const hasBefore = active.some(plugin => plugin.beforeScene);
  const hasAfter = active.some(plugin => plugin.afterScene);
  const hasResize = active.some(plugin => plugin.resize);
  const hasDispose = active.some(plugin => plugin.dispose);
  const passes = active.flatMap(plugin => plugin.passes ?? []);
  const explicitSamples = active.filter(plugin => plugin.samples !== undefined);
  const samples = explicitSamples.length > 0 ? pluginsSampleCount(explicitSamples) : undefined;
  const names = active.map(plugin => plugin.name).filter(Boolean);
  return {
    ...(names.length > 0 && { name: names.join('+') }),
    overrides,
    needsDepth: active.some(plugin => Boolean(plugin.needsDepth)),
    needsHdr: active.some(plugin => Boolean(plugin.needsHdr)),
    reversedDepth: pluginsNeedReversedDepth(active),
    ...(samples !== undefined && { samples }),
    ...(hasMaterial && {
      onMaterial(material, context) {
        let current = material;
        for (const plugin of active) {
          const replaced = plugin.onMaterial?.(current, context);
          if (replaced) current = replaced;
        }
        return current === material ? undefined : current;
      },
    }),
    ...(hasBefore && {
      beforeScene(context) {
        let ran = 0;
        try {
          for (const plugin of active) {
            plugin.beforeScene?.(context);
            ran++;
          }
        } catch (error) {
          for (let i = ran - 1; i >= 0; i--) active[i].afterScene?.(context);
          throw error;
        }
      },
    }),
    ...(hasAfter && {
      afterScene(context) {
        for (let i = active.length - 1; i >= 0; i--) active[i].afterScene?.(context);
      },
    }),
    ...(passes.length > 0 && { passes }),
    ...(hasResize && {
      resize(width, height) {
        for (const plugin of active) plugin.resize?.(width, height);
      },
    }),
    ...(hasDispose && {
      dispose() {
        for (let i = active.length - 1; i >= 0; i--) active[i].dispose?.();
      },
    }),
  };
}

export function pluginsNeedPipeline(plugins: readonly Vim3DRenderPlugin[]): boolean {
  return plugins.some(plugin => Boolean(plugin.needsDepth || plugin.needsHdr || plugin.passes?.length));
}

export function pluginsNeedReversedDepth(plugins: readonly Vim3DRenderPlugin[]): boolean {
  return plugins.some(plugin => Boolean(plugin.reversedDepth));
}

export function pluginsSampleCount(plugins: readonly Vim3DRenderPlugin[]): number {
  let samples: number | undefined;
  for (const plugin of plugins) {
    if (plugin.samples !== undefined) {
      if (!Number.isInteger(plugin.samples) || plugin.samples < 0) {
        throw new RangeError('Plugin sample count must be a non-negative integer');
      }
      samples = samples === undefined ? plugin.samples : Math.max(samples, plugin.samples);
    }
  }
  return samples ?? 4;
}

export function resolveAmbientOcclusion(host?: AmbientOcclusionOptions, scene?: SceneAmbientOcclusion) {
  if (host === false || (host === undefined && !scene?.enabled)) return;
  const options = typeof host === 'object' ? host : {};
  const { radius = scene?.radius ?? 1, strength = scene?.strength ?? 1, samples = 32, resolutionScale = 1 } = options;
  if (!Number.isFinite(radius) || radius <= 0) throw new RangeError('AO radius must be finite and positive');
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new RangeError('AO strength must be between 0 and 1');
  if (!Number.isInteger(samples) || samples < 1 || samples > 64) throw new RangeError('AO samples must be an integer from 1 to 64');
  if (!Number.isFinite(resolutionScale) || resolutionScale <= 0 || resolutionScale > 1) {
    throw new RangeError('AO resolution scale must be greater than 0 and at most 1');
  }
  return { radius, strength, samples, resolutionScale };
}

export interface GtaoPlugin extends Vim3DRenderPlugin {
  /** Updates the scene-authored AO settings for the next frame. */
  setSceneAO(sceneAO?: SceneAmbientOcclusion): void;
}

/** Built-in Ground Truth Ambient Occlusion plugin backed by Three's `GTAOPass`. */
export function createGtaoPlugin(hostOptions?: AmbientOcclusionOptions): GtaoPlugin {
  resolveAmbientOcclusion(hostOptions);
  let pass: GTAOPass | undefined;
  let radius: number | undefined;
  let samples: number | undefined;
  let sceneAO: SceneAmbientOcclusion | undefined;
  const viewport = { value: new Vector4() };
  const strength = { value: 0 };
  const map = { value: null as Texture | null };
  const materials = new Map<SurfaceMaterial, () => void>();

  const disposePass = () => {
    if (!pass) return;
    pass.gtaoMaterial.dispose();
    pass.dispose();
    pass = undefined;
  };

  const release = () => {
    disposePass();
    map.value = null;
    for (const restore of materials.values()) restore();
    materials.clear();
  };

  const applyAO = (material: SurfaceMaterial) => {
    if (materials.has(material)) return;
    const { onBeforeCompile, customProgramCacheKey } = material;
    const cacheKey = customProgramCacheKey.call(material);
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, {
        vim3dAOMap: map, vim3dAOViewport: viewport, vim3dAOStrength: strength,
      });
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D vim3dAOMap;
        uniform vec4 vim3dAOViewport;
        uniform float vim3dAOStrength;
      `).replace('#include <aomap_fragment>', `#include <aomap_fragment>
        vec2 vim3dAOUv = (gl_FragCoord.xy - vim3dAOViewport.xy) / vim3dAOViewport.zw;
        reflectedLight.indirectDiffuse *= mix(1.0, texture2D(vim3dAOMap, vim3dAOUv).r, vim3dAOStrength);
      `);
    };
    material.customProgramCacheKey = () => cacheKey + ':vim3d-gtao';
    material.needsUpdate = true;
    materials.set(material, () => {
      material.onBeforeCompile = onBeforeCompile;
      material.customProgramCacheKey = customProgramCacheKey;
      material.needsUpdate = true;
    });
  };

  return {
    name: 'vim3d-gtao',
    setSceneAO(next) {
      sceneAO = next;
    },
    beforeScene({ renderer, scene, camera }) {
      const ao = resolveAmbientOcclusion(hostOptions, sceneAO);
      if (!ao?.strength || !(camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera)) {
        release();
        return;
      }
      const currentViewport = renderer.getCurrentViewport(viewport.value);
      const width = Math.max(1, Math.round(currentViewport.z * ao.resolutionScale));
      const height = Math.max(1, Math.round(currentViewport.w * ao.resolutionScale));
      if (pass?.camera !== camera) {
        disposePass();
        pass = new GTAOPass(scene, camera, width, height);
        pass.normalMaterial.side = DoubleSide;
        pass.output = GTAOPass.OUTPUT.Off;
        pass.updatePdMaterial({ samples: 64, rings: 6, radius: 10, radiusExponent: 1 });
        radius = samples = undefined;
      }
      if (pass.width !== width || pass.height !== height) pass.setSize(width, height);
      if (radius !== ao.radius || samples !== ao.samples) {
        pass.updateGtaoMaterial({ radius: ao.radius, thickness: ao.radius, distanceFallOff: 0.5, samples: ao.samples });
        radius = ao.radius;
        samples = ao.samples;
      }
      map.value = pass.gtaoMap;
      strength.value = ao.strength;

      const excluded: Mesh[] = [];
      const active = new Set<SurfaceMaterial>();
      scene.traverseVisible(object => {
        if (!(object instanceof Mesh)) return;
        const list = Array.isArray(object.material) ? object.material : [object.material];
        if (list.some(material => !(material instanceof MeshPhongMaterial || material instanceof MeshPhysicalMaterial) ||
          material.transparent || !material.depthWrite || material.alphaTest > 0 ||
          (material instanceof MeshPhysicalMaterial && material.transmission > 0))) {
          excluded.push(object);
        } else {
          for (const material of list as SurfaceMaterial[]) active.add(material);
        }
      });
      for (const material of active) applyAO(material);
      for (const [material, restore] of materials) {
        if (!active.has(material)) {
          restore();
          materials.delete(material);
        }
      }

      const target = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace();
      const mipLevel = renderer.getActiveMipmapLevel();
      const { overrideMaterial } = scene;
      const { autoClear } = renderer;
      const clearColor = renderer.getClearColor(new Color());
      const clearAlpha = renderer.getClearAlpha();
      const { autoUpdate, needsUpdate } = renderer.shadowMap;
      try {
        for (const mesh of excluded) mesh.visible = false;
        renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
        camera.updateMatrixWorld();
        // OUTPUT.Off computes the denoised AO texture without compositing the beauty buffer.
        pass.render(renderer, null, null, 0, false);
      } finally {
        for (const mesh of excluded) mesh.visible = true;
        scene.overrideMaterial = overrideMaterial;
        renderer.shadowMap.autoUpdate = autoUpdate;
        renderer.shadowMap.needsUpdate = needsUpdate;
        renderer.autoClear = autoClear;
        renderer.setClearColor(clearColor, clearAlpha);
        renderer.setRenderTarget(target, cubeFace, mipLevel);
      }
    },
    dispose: release,
  };
}
