import type { FrameSnapshot } from '@vim3d/core';
import {
  type Camera, DepthTexture, FloatType, HalfFloatType, Mesh, OrthographicCamera, PCFShadowMap, PlaneGeometry,
  Scene, ShaderMaterial, type Texture, type TextureDataType, UnsignedByteType, Vector4, WebGLRenderer,
  WebGLRenderTarget,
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

export class Vim3DPresentation {
  private readonly gtao: GtaoPlugin;
  private readonly plugins: Vim3DRenderPlugin[];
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

  constructor(private readonly adapter: Vim3DThreeScene, private readonly renderer: FrameRenderer,
    private readonly options: PresentationOptions = {}) {
    const { shadows, shadowMapSize } = options;
    if (shadowMapSize !== undefined && (!Number.isInteger(shadowMapSize) || shadowMapSize < 256 ||
        shadowMapSize > 8192 || (shadowMapSize & (shadowMapSize - 1)) !== 0)) {
      throw new RangeError('Shadow map size must be a power of two from 256 to 8192');
    }
    resolveAmbientOcclusion(options.ambientOcclusion);
    this.plugins = [...(options.plugins ?? [])];
    pluginsSampleCount(this.plugins);
    this.gtao = createGtaoPlugin(options.ambientOcclusion);
    this.syncAdapterPlugins();

    adapter.configureBeamShadows(shadows !== false, shadowMapSize);
    const { sun } = adapter.world;
    sun.castShadow = shadows !== false;
    const { shadowMap } = renderer as { shadowMap?: WebGLRenderer['shadowMap'] };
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
    return this.renderer instanceof WebGLRenderer ? mergePluginOverrides(this.plugins) : {};
  }

  /** Registers an additional render plugin. Returns an unsubscribe function. */
  addPlugin(plugin: Vim3DRenderPlugin): () => void {
    pluginsSampleCount([...this.plugins, plugin]);
    this.plugins.push(plugin);
    this.syncAdapterPlugins();
    if (this.width > 0 && this.height > 0) plugin.resize?.(this.width, this.height);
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
    if (!(renderer instanceof WebGLRenderer)) {
      this.gtao.dispose?.();
      renderer.render(scene, camera);
      return;
    }

    const viewport = renderer.getCurrentViewport(this.viewport);
    const width = Math.max(1, Math.round(viewport.z));
    const height = Math.max(1, Math.round(viewport.w));
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.disposeTargets();
      for (const plugin of this.plugins) plugin.resize?.(width, height);
    }

    const reversedDepth = Boolean(renderer.capabilities?.reversedDepthBuffer);
    const sceneContext: RenderSceneContext = {
      renderer, scene, camera, world: snapshot?.world, snapshot, width, height, reversedDepth,
    };

    this.gtao.beforeScene?.(sceneContext);
    for (const plugin of this.plugins) plugin.beforeScene?.(sceneContext);

    if (!pluginsNeedPipeline(this.plugins)) {
      this.disposeTargets();
      renderer.render(scene, camera);
      return;
    }

    const samples = pluginsSampleCount(this.plugins);
    const { sceneTarget, hdrA, hdrB } = this.ensureTargets(renderer, width, height, samples);
    const outputTarget = renderer.getRenderTarget();
    const cubeFace = renderer.getActiveCubeFace();
    const mipLevel = renderer.getActiveMipmapLevel();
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

      for (const pass of this.passesFor('pre-composite')) {
        pass.render(makeContext());
      }
      for (const pass of this.passesFor('hdr')) {
        pass.render(makeContext());
        if (pass.writesHdr) {
          const previous = hdrIn;
          hdrIn = hdrOut;
          hdrOut = previous === sceneTarget ? hdrB : previous;
        }
      }
      const toneMapPasses = this.passesFor('tone-map');
      if (toneMapPasses.length > 0) {
        for (const pass of toneMapPasses) pass.render(makeContext());
      } else {
        this.blitToOutput(renderer, hdrIn.texture, outputTarget, !this.overrides.toneMapping);
      }
    } finally {
      renderer.setRenderTarget(outputTarget, cubeFace, mipLevel);
    }
  }

  dispose(): void {
    this.gtao.dispose?.();
    for (const plugin of this.plugins) plugin.dispose?.();
    this.plugins.length = 0;
    this.adapter.setPluginOverrides({});
    this.adapter.setMaterialHooks([]);
    this.disposeTargets();
    this.disposeBlit();
  }

  private syncAdapterPlugins(): void {
    this.adapter.setPluginOverrides(this.overrides);
    this.adapter.setMaterialHooks(this.plugins);
  }

  private passesFor(stage: RenderPassStage): RenderPluginPass[] {
    const result: RenderPluginPass[] = [];
    for (const plugin of this.plugins) {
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
