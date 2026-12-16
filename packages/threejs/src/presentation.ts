import type { FrameSnapshot } from '@vim3d/core';
import {
  type Camera, DepthTexture, FloatType, HalfFloatType, Mesh, OrthographicCamera, PCFShadowMap, PlaneGeometry,
  Scene, ShaderMaterial, type Texture, type TextureDataType, type ToneMapping, UnsignedByteType, type Vector2,
  Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';

import {
  type AmbientOcclusionOptions, createGtaoPlugin, type GtaoPlugin, mergePluginOverrides, pluginsNeedPipeline,
  pluginsSampleCount, type RenderPassContext, type RenderPassStage, type RenderPluginOverrides,
  type RenderPluginPass, type RenderSceneContext, resolveAmbientOcclusion, type SceneAmbientOcclusion,
  type Vim3DRenderPlugin,
} from './plugins.js';
import type { Vim3DThreeScene } from './scene.js';

export type { AmbientOcclusionOptions, SceneAmbientOcclusion } from './plugins.js';

export type FrameRenderer = Pick<WebGLRenderer, 'render'> & Partial<Pick<WebGLRenderer, 'getSize' | 'toneMapping'>>;

export interface PresentationOptions {
  readonly ambientOcclusion?: AmbientOcclusionOptions;
  readonly shadows?: boolean;
  readonly shadowMapSize?: number;
  readonly plugins?: readonly Vim3DRenderPlugin[];
}

export interface FrameRendererOptions {
  readonly plugins?: readonly Vim3DRenderPlugin[];
}

export interface ComposedFrameRenderer extends FrameRenderer {
  readonly renderer: WebGLRenderer;
  readonly plugins: readonly Vim3DRenderPlugin[];
  getSize(target: Vector2): Vector2;
  toneMapping: ToneMapping;
  addPlugin(plugin: Vim3DRenderPlugin): () => void;
  dispose(): void;
}

const COMPOSED_FRAME_RENDERER = Symbol('vim3d.composedFrameRenderer');

interface InternalComposedFrameRenderer extends ComposedFrameRenderer {
  readonly [COMPOSED_FRAME_RENDERER]: true;
  readonly currentWidth: number;
  readonly currentHeight: number;
  renderScene(
    scene: Scene,
    camera: Camera,
    snapshot?: FrameSnapshot,
    extraPlugins?: readonly Vim3DRenderPlugin[],
    beforeAll?: (context: RenderSceneContext) => void,
  ): void;
  onPluginsChange(listener: () => void): () => void;
}

function isComposedFrameRenderer(renderer: FrameRenderer): renderer is InternalComposedFrameRenderer {
  return COMPOSED_FRAME_RENDERER in renderer;
}

const blitVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const blitFragment = /* glsl */ `
uniform sampler2D tDiffuse;
uniform bool applyToneMapping;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tDiffuse, vUv);
  if (applyToneMapping) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

class RenderPipeline {
  private readonly viewport = new Vector4();
  private width = 0;
  private height = 0;
  private sceneTarget?: WebGLRenderTarget;
  private hdrA?: WebGLRenderTarget;
  private hdrB?: WebGLRenderTarget;
  private targetSamples = -1;
  private targetType: TextureDataType = HalfFloatType;
  private blitScene?: Scene;
  private blitCamera?: OrthographicCamera;
  private blitMaterial?: ShaderMaterial;
  private blitGeometry?: PlaneGeometry;

  get currentWidth(): number { return this.width; }
  get currentHeight(): number { return this.height; }

  render(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    plugins: readonly Vim3DRenderPlugin[],
    snapshot?: FrameSnapshot,
    beforeAll?: (context: RenderSceneContext) => void,
  ): void {
    const viewport = renderer.getCurrentViewport(this.viewport);
    const width = Math.max(1, Math.round(viewport.z));
    const height = Math.max(1, Math.round(viewport.w));
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.disposeTargets();
      for (const plugin of plugins) plugin.resize?.(width, height);
    }

    const reversedDepth = Boolean(renderer.capabilities?.reversedDepthBuffer);
    const sceneContext: RenderSceneContext = {
      renderer, scene, camera, world: snapshot?.world, snapshot, width, height, reversedDepth,
    };

    beforeAll?.(sceneContext);

    let ranBefore = 0;
    try {
      for (const plugin of plugins) {
        plugin.beforeScene?.(sceneContext);
        ranBefore++;
      }

      if (!pluginsNeedPipeline(plugins)) {
        this.disposeTargets();
        renderer.render(scene, camera);
        return;
      }

      const samples = pluginsSampleCount(plugins);
      const { sceneTarget, hdrA, hdrB } = this.ensureTargets(renderer, width, height, samples);
      const outputTarget = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace();
      const mipLevel = renderer.getActiveMipmapLevel();
      const overrides = mergePluginOverrides(plugins);
      try {
        renderer.setRenderTarget(sceneTarget);
        renderer.render(scene, camera);

        let hdrIn: WebGLRenderTarget = sceneTarget;
        let hdrOut: WebGLRenderTarget = hdrA;
        const color: Texture = sceneTarget.texture;
        const depth = sceneTarget.depthTexture!;
        const makeContext = (): RenderPassContext => ({
          ...sceneContext, color, depth, sceneTarget, hdrIn, hdrOut, outputTarget,
        });

        for (const pass of this.passesFor(plugins, 'pre-composite')) {
          pass.render(makeContext());
        }
        for (const pass of this.passesFor(plugins, 'hdr')) {
          pass.render(makeContext());
          if (pass.writesHdr) {
            const previous = hdrIn;
            hdrIn = hdrOut;
            hdrOut = previous === sceneTarget ? hdrB : previous;
          }
        }
        const toneMapPasses = this.passesFor(plugins, 'tone-map');
        if (toneMapPasses.length > 0) {
          for (const pass of toneMapPasses) pass.render(makeContext());
        } else {
          this.blitToOutput(renderer, hdrIn.texture, outputTarget, !overrides.toneMapping);
        }
      } finally {
        renderer.setRenderTarget(outputTarget, cubeFace, mipLevel);
      }
    } finally {
      for (let i = ranBefore - 1; i >= 0; i--) {
        plugins[i].afterScene?.(sceneContext);
      }
    }
  }

  dispose(): void {
    this.disposeTargets();
    this.disposeBlit();
  }

  private passesFor(plugins: readonly Vim3DRenderPlugin[], stage: RenderPassStage): RenderPluginPass[] {
    const result: RenderPluginPass[] = [];
    for (const plugin of plugins) {
      if (!plugin.passes) continue;
      for (const pass of plugin.passes) {
        if (pass.stage === stage) result.push(pass);
      }
    }
    return result;
  }

  private supportsHalfFloatRender(renderer: WebGLRenderer): boolean {
    const extensions = renderer.extensions as { has?: (name: string) => boolean } | undefined;
    if (!extensions?.has) return true;
    return Boolean(extensions.has('EXT_color_buffer_half_float') || extensions.has('EXT_color_buffer_float'));
  }

  private ensureTargets(renderer: WebGLRenderer, width: number, height: number, samples: number): {
    sceneTarget: WebGLRenderTarget; hdrA: WebGLRenderTarget; hdrB: WebGLRenderTarget;
  } {
    const type = this.supportsHalfFloatRender(renderer) ? HalfFloatType : UnsignedByteType;
    if (this.sceneTarget && this.hdrA && this.hdrB &&
        this.sceneTarget.width === width && this.sceneTarget.height === height &&
        this.targetSamples === samples && this.targetType === type) {
      return { sceneTarget: this.sceneTarget, hdrA: this.hdrA, hdrB: this.hdrB };
    }
    this.disposeTargets();
    const depth = new DepthTexture(width, height);
    depth.type = FloatType;
    this.sceneTarget = new WebGLRenderTarget(width, height, { type, samples, depthTexture: depth });
    this.hdrA = new WebGLRenderTarget(width, height, { type, depthBuffer: false });
    this.hdrB = new WebGLRenderTarget(width, height, { type, depthBuffer: false });
    this.targetSamples = samples;
    this.targetType = type;
    return { sceneTarget: this.sceneTarget, hdrA: this.hdrA, hdrB: this.hdrB };
  }

  private disposeTargets(): void {
    this.sceneTarget?.depthTexture?.dispose();
    this.sceneTarget?.dispose();
    this.hdrA?.dispose();
    this.hdrB?.dispose();
    this.sceneTarget = undefined;
    this.hdrA = undefined;
    this.hdrB = undefined;
    this.targetSamples = -1;
  }

  private blitToOutput(renderer: WebGLRenderer, texture: Texture, outputTarget: WebGLRenderTarget | null,
    applyToneMapping: boolean): void {
    if (!this.blitScene || !this.blitCamera || !this.blitMaterial) {
      this.blitGeometry = new PlaneGeometry(2, 2);
      this.blitMaterial = new ShaderMaterial({
        vertexShader: blitVertex,
        fragmentShader: blitFragment,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tDiffuse: { value: null },
          applyToneMapping: { value: applyToneMapping },
        },
      });
      this.blitScene = new Scene();
      this.blitScene.add(new Mesh(this.blitGeometry, this.blitMaterial));
      this.blitCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
    this.blitMaterial.uniforms.tDiffuse.value = texture;
    this.blitMaterial.uniforms.applyToneMapping.value = applyToneMapping;
    renderer.setRenderTarget(outputTarget);
    renderer.render(this.blitScene, this.blitCamera);
  }

  private disposeBlit(): void {
    this.blitGeometry?.dispose();
    this.blitMaterial?.dispose();
    this.blitGeometry = undefined;
    this.blitMaterial = undefined;
    this.blitScene = undefined;
    this.blitCamera = undefined;
  }
}

/**
 * Wraps a `WebGLRenderer` and an ordered list of `Vim3DRenderPlugin`s into a reusable `FrameRenderer`.
 * Works both standalone (`frameRenderer.render(scene, camera)`) and when passed to `Vim3DPlayer` or
 * `Vim3DPresentation` via `{ renderer }`, where its plugins' `overrides` and `onMaterial` hooks
 * integrate automatically with `Vim3DThreeScene`.
 */
export function createFrameRenderer(
  renderer: WebGLRenderer,
  options: FrameRendererOptions = {},
): ComposedFrameRenderer {
  const plugins = [...(options.plugins ?? [])];
  pluginsSampleCount(plugins);
  const pipeline = new RenderPipeline();
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };

  const composed: InternalComposedFrameRenderer = {
    [COMPOSED_FRAME_RENDERER]: true,
    renderer,
    get currentWidth(): number {
      return pipeline.currentWidth;
    },
    get currentHeight(): number {
      return pipeline.currentHeight;
    },
    get plugins(): readonly Vim3DRenderPlugin[] {
      return plugins;
    },
    get toneMapping(): ToneMapping {
      return renderer.toneMapping;
    },
    set toneMapping(value: ToneMapping) {
      renderer.toneMapping = value;
    },
    getSize(target: Vector2): Vector2 {
      return renderer.getSize(target);
    },
    render(scene: Scene, camera: Camera): void {
      pipeline.render(renderer, scene, camera, plugins);
    },
    renderScene(
      scene: Scene,
      camera: Camera,
      snapshot?: FrameSnapshot,
      extraPlugins?: readonly Vim3DRenderPlugin[],
      beforeAll?: (context: RenderSceneContext) => void,
    ): void {
      const combined = extraPlugins && extraPlugins.length > 0 ? [...plugins, ...extraPlugins] : plugins;
      pipeline.render(renderer, scene, camera, combined, snapshot, beforeAll);
    },
    addPlugin(plugin: Vim3DRenderPlugin): () => void {
      pluginsSampleCount([...plugins, plugin]);
      plugins.push(plugin);
      if (pipeline.currentWidth > 0 && pipeline.currentHeight > 0) {
        plugin.resize?.(pipeline.currentWidth, pipeline.currentHeight);
      }
      notify();
      return () => {
        const index = plugins.indexOf(plugin);
        if (index !== -1) {
          plugins.splice(index, 1);
          notify();
        }
      };
    },
    onPluginsChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose(): void {
      for (let i = plugins.length - 1; i >= 0; i--) plugins[i].dispose?.();
      plugins.length = 0;
      listeners.clear();
      pipeline.dispose();
    },
  };
  return composed;
}

export class Vim3DPresentation {
  private readonly gtao: GtaoPlugin;
  private readonly plugins: Vim3DRenderPlugin[];
  private readonly pipeline = new RenderPipeline();
  private readonly unbindComposed?: () => void;

  constructor(private readonly adapter: Vim3DThreeScene, private readonly renderer: FrameRenderer,
    private readonly options: PresentationOptions = {}) {
    const { shadows, shadowMapSize } = options;
    if (shadowMapSize !== undefined && (!Number.isInteger(shadowMapSize) || shadowMapSize < 256 ||
        shadowMapSize > 8192 || (shadowMapSize & (shadowMapSize - 1)) !== 0)) {
      throw new RangeError('Shadow map size must be a power of two from 256 to 8192');
    }
    resolveAmbientOcclusion(options.ambientOcclusion);
    this.plugins = [...(options.plugins ?? [])];
    pluginsSampleCount(this.allPlugins());
    this.gtao = createGtaoPlugin(options.ambientOcclusion);
    this.syncAdapterPlugins();
    if (isComposedFrameRenderer(renderer)) {
      this.unbindComposed = renderer.onPluginsChange(() => this.syncAdapterPlugins());
    }

    adapter.configureBeamShadows(shadows !== false, shadowMapSize);
    const { sun } = adapter.world;
    sun.castShadow = shadows !== false;
    const targetRenderer = isComposedFrameRenderer(renderer) ? renderer.renderer : renderer;
    const { shadowMap } = targetRenderer as { shadowMap?: WebGLRenderer['shadowMap'] };
    const { shadow } = sun;
    if (shadowMapSize !== undefined && (shadow.mapSize.x !== shadowMapSize || shadow.mapSize.y !== shadowMapSize)) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.setScalar(shadowMapSize);
      shadow.needsUpdate = true;
      if (shadowMap) shadowMap.needsUpdate = true;
    }
    if (shadowMap && shadows !== false) {
      shadowMap.enabled = true;
      shadowMap.type = PCFShadowMap;
    }
    adapter.configureAuthoredShadows(shadows !== false, shadowMapSize);
  }

  /** Merged override flags declared by active render plugins (empty when the renderer does not support plugins). */
  get overrides(): RenderPluginOverrides {
    if (this.renderer instanceof WebGLRenderer || isComposedFrameRenderer(this.renderer)) {
      return mergePluginOverrides(this.allPlugins());
    }
    return {};
  }

  /** Registers an additional render plugin. Returns an unsubscribe function. */
  addPlugin(plugin: Vim3DRenderPlugin): () => void {
    pluginsSampleCount([...this.allPlugins(), plugin]);
    this.plugins.push(plugin);
    this.syncAdapterPlugins();
    const dims = isComposedFrameRenderer(this.renderer) ? this.renderer : this.pipeline;
    if (dims.currentWidth > 0 && dims.currentHeight > 0) {
      plugin.resize?.(dims.currentWidth, dims.currentHeight);
    }
    return () => {
      const index = this.plugins.indexOf(plugin);
      if (index !== -1) {
        this.plugins.splice(index, 1);
        this.syncAdapterPlugins();
      }
    };
  }

  render(camera: Camera, sceneAO?: SceneAmbientOcclusion, snapshot?: FrameSnapshot): void {
    const { adapter: { toneMapping }, renderer } = this;
    const { toneMapping: overrideToneMapping } = this.overrides;
    const previous = renderer.toneMapping;
    if (!overrideToneMapping && toneMapping !== undefined && previous !== undefined) renderer.toneMapping = toneMapping;
    try {
      this.renderFrame(camera, sceneAO, snapshot);
    } finally {
      if (!overrideToneMapping && toneMapping !== undefined && previous !== undefined) renderer.toneMapping = previous;
    }
  }

  private renderFrame(camera: Camera, sceneAO?: SceneAmbientOcclusion, snapshot?: FrameSnapshot): void {
    const { adapter: { scene }, renderer } = this;
    this.gtao.setSceneAO(sceneAO);
    if (isComposedFrameRenderer(renderer)) {
      renderer.renderScene(scene, camera, snapshot, this.plugins, context => this.gtao.beforeScene?.(context));
      return;
    }
    if (!(renderer instanceof WebGLRenderer)) {
      this.gtao.dispose?.();
      renderer.render(scene, camera);
      return;
    }
    this.pipeline.render(renderer, scene, camera, this.plugins, snapshot, context => this.gtao.beforeScene?.(context));
  }

  dispose(): void {
    this.unbindComposed?.();
    this.gtao.dispose?.();
    for (let i = this.plugins.length - 1; i >= 0; i--) this.plugins[i].dispose?.();
    this.plugins.length = 0;
    this.adapter.setPluginOverrides({});
    this.adapter.setMaterialHooks([]);
    this.pipeline.dispose();
  }

  private allPlugins(): readonly Vim3DRenderPlugin[] {
    return isComposedFrameRenderer(this.renderer)
      ? [...this.renderer.plugins, ...this.plugins]
      : this.plugins;
  }

  private syncAdapterPlugins(): void {
    this.adapter.setPluginOverrides(this.overrides);
    this.adapter.setMaterialHooks(this.allPlugins());
  }
}
