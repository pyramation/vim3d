import { type Camera, Color, DoubleSide, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, OrthographicCamera, PCFShadowMap, PerspectiveCamera,
  type Texture, Vector4, WebGLRenderer } from 'three';

import type { SurfaceMaterial } from './geometry.js';
import { GTAOPass } from './gtao.js';
import type { Vim3DThreeScene } from './scene.js';

export type FrameRenderer = Pick<WebGLRenderer, 'render'> & Partial<Pick<WebGLRenderer, 'getSize' | 'toneMapping'>>;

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

export interface PresentationOptions {
  readonly ambientOcclusion?: AmbientOcclusionOptions;
  readonly shadows?: boolean;
  readonly shadowMapSize?: number;
}

function resolveAO(host?: AmbientOcclusionOptions, scene?: SceneAmbientOcclusion) {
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

export class Vim3DPresentation {
  private pass?: GTAOPass;
  private radius?: number;
  private samples?: number;
  private readonly viewport = { value: new Vector4() };
  private readonly strength = { value: 0 };
  private readonly map = { value: null as Texture | null };
  private readonly materials = new Map<SurfaceMaterial, () => void>();

  constructor(private readonly adapter: Vim3DThreeScene, private readonly renderer: FrameRenderer,
    private readonly options: PresentationOptions = {}) {
    const { shadows, shadowMapSize } = options;
    if (shadowMapSize !== undefined && (!Number.isInteger(shadowMapSize) || shadowMapSize < 256 ||
        shadowMapSize > 8192 || (shadowMapSize & (shadowMapSize - 1)) !== 0)) {
      throw new RangeError('Shadow map size must be a power of two from 256 to 8192');
    }
    resolveAO(options.ambientOcclusion);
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

  render(camera: Camera, sceneAO?: SceneAmbientOcclusion): void {
    const { adapter: { toneMapping }, renderer } = this;
    const previous = renderer.toneMapping;
    if (toneMapping !== undefined && previous !== undefined) renderer.toneMapping = toneMapping;
    try {
      this.renderFrame(camera, sceneAO);
    } finally {
      if (toneMapping !== undefined && previous !== undefined) renderer.toneMapping = previous;
    }
  }

  private renderFrame(camera: Camera, sceneAO?: SceneAmbientOcclusion): void {
    const { adapter: { scene }, renderer } = this;
    const ao = resolveAO(this.options.ambientOcclusion, sceneAO);
    if (!ao?.strength || !(renderer instanceof WebGLRenderer) ||
        !(camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera)) {
      this.releaseAO();
      renderer.render(scene, camera);
      return;
    }

    const viewport = renderer.getCurrentViewport(this.viewport.value);
    const width = Math.max(1, Math.round(viewport.z * ao.resolutionScale));
    const height = Math.max(1, Math.round(viewport.w * ao.resolutionScale));
    if (this.pass?.camera !== camera) {
      this.disposePass();
      this.pass = new GTAOPass(scene, camera, width, height);
      this.pass.normalMaterial.side = DoubleSide;
      this.pass.output = GTAOPass.OUTPUT.Off;
      this.pass.updatePdMaterial({ samples: 64, rings: 6, radius: 10, radiusExponent: 1 });
      this.radius = this.samples = undefined;
    }
    const pass = this.pass;
    if (pass.width !== width || pass.height !== height) pass.setSize(width, height);
    if (this.radius !== ao.radius || this.samples !== ao.samples) {
      pass.updateGtaoMaterial({ radius: ao.radius, thickness: ao.radius, distanceFallOff: 0.5, samples: ao.samples });
      this.radius = ao.radius;
      this.samples = ao.samples;
    }
    this.map.value = pass.gtaoMap;
    this.strength.value = ao.strength;

    const excluded: Mesh[] = [];
    const active = new Set<SurfaceMaterial>();
    scene.traverseVisible(object => {
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.some(material => !(material instanceof MeshPhongMaterial || material instanceof MeshPhysicalMaterial) ||
        material.transparent || !material.depthWrite || material.alphaTest > 0 ||
        (material instanceof MeshPhysicalMaterial && material.transmission > 0))) {
        excluded.push(object);
      } else {
        for (const material of materials as SurfaceMaterial[]) active.add(material);
      }
    });
    for (const material of active) this.applyAO(material);
    for (const [material, restore] of this.materials) {
      if (!active.has(material)) {
        restore();
        this.materials.delete(material);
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
    renderer.render(scene, camera);
  }

  dispose(): void {
    this.releaseAO();
  }

  private releaseAO(): void {
    this.disposePass();
    this.map.value = null;
    for (const restore of this.materials.values()) restore();
    this.materials.clear();
  }

  private disposePass(): void {
    if (!this.pass) return;
    this.pass.gtaoMaterial.dispose();
    this.pass.dispose();
    this.pass = undefined;
  }

  private applyAO(material: SurfaceMaterial): void {
    if (this.materials.has(material)) return;
    const { onBeforeCompile, customProgramCacheKey } = material;
    const cacheKey = customProgramCacheKey.call(material);
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, {
        vim3dAOMap: this.map, vim3dAOViewport: this.viewport, vim3dAOStrength: this.strength,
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
    this.materials.set(material, () => {
      material.onBeforeCompile = onBeforeCompile;
      material.customProgramCacheKey = customProgramCacheKey;
      material.needsUpdate = true;
    });
  }
}
