import type { Vec3 } from '@vim3d/core';
import {
  Color, type ColorRepresentation, DirectionalLight, DoubleSide, Group, HemisphereLight, type IUniform,
  Line, type Material, Mesh, MeshBasicMaterial, NearestFilter, type Object3D, OrthographicCamera, type Plane,
  PlaneGeometry, Points, Scene, ShaderMaterial, type Side, Sprite, UnsignedByteType, Vector2, Vector4,
  type WebGLRenderer, WebGLRenderTarget,
} from 'three';

import { isDisplayHelper } from './display.js';
import { copyMaterialShaderPatches, patchMaterialShader } from './material-shader.js';
import type { Vim3DRenderPlugin } from './plugins.js';

function check(name: string, value: number, min: number, max = Infinity): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(
      max === Infinity ? `${name} must be finite and at least ${min}` : `${name} must be between ${min} and ${max}`,
    );
  }
  return value;
}

function resolveColor(input: ColorRepresentation | Vec3, target = new Color()): Color {
  if (Array.isArray(input)) {
    const [r, g, b] = input;
    return target.setRGB(r, g, b);
  }
  return target.set(input as ColorRepresentation);
}

/** True for viewer helpers (`Vim3DDisplay`) and `@world` sky/sun/ambient furniture. */
function isSceneFurniture(object: Object3D): boolean {
  if (isDisplayHelper(object)) return true;
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (node.userData.vim3dWorld) return true;
  }
  return false;
}

/** Finds the canonical Vim3D object path (e.g. `'/obj/walls'`) for a mesh or its parent group. */
function objectPath(object: Object3D): string | undefined {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (node.name.startsWith('/')) return node.name;
  }
  return undefined;
}

const fullscreenVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

class FullscreenQuad {
  private readonly geometry = new PlaneGeometry(2, 2);
  private readonly mesh = new Mesh<PlaneGeometry, Material>(this.geometry);
  private readonly scene = new Scene().add(this.mesh);
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.mesh.frustumCulled = false;
  }

  material(fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: fullscreenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    });
  }

  render(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget | null): void {
    this.mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Section cut (clipping planes + back-face section fill + optional world-space dash)

export interface SectionDashOptions {
  /** World-space cycles per scene unit along `(x + y + z)`. Default `2.2`. */
  readonly frequency?: number;
  /** Visible fraction of each cycle in `(0, 1]`; fragments above this threshold are discarded. Default `0.55`. */
  readonly duty?: number;
}

export interface SectionCutContext {
  readonly mesh: Mesh;
  readonly material: Material;
  /** Canonical Vim3D path (e.g. `'/obj/walls'`) when available. */
  readonly path?: string;
}

export interface SectionCutPluginOptions {
  /** Default clipping planes applied to scene meshes. */
  readonly planes?: readonly Plane[];
  /**
   * Per-mesh clipping plane resolver (e.g. for multi-height plan cuts or per-layer planes).
   * Return `undefined` to fall back to the default `planes`, or `null` / `[]` to leave the mesh unclipped.
   */
  readonly resolvePlanes?: (context: SectionCutContext) => readonly Plane[] | null | undefined;
  /**
   * Default back-face section fill color (`null` disables section fill).
   * Default `[0.18, 0.19, 0.21]`.
   */
  readonly capColor?: ColorRepresentation | Vec3 | null;
  /**
   * Per-mesh section fill color resolver.
   * Return `undefined` to use the default `capColor`, or `null` to disable section fill for that mesh.
   */
  readonly resolveCapColor?: (context: SectionCutContext) => ColorRepresentation | Vec3 | null | undefined;
  /**
   * Optional per-mesh world-space dash pattern (e.g. for overhead or inferred geometry).
   * Return `true` for default dash settings, a `SectionDashOptions` object, or `false`/`undefined` for solid.
   */
  readonly resolveDash?: (context: SectionCutContext) => boolean | SectionDashOptions | undefined;
  /** Custom predicate returning `false` to exclude a mesh from section cutting. */
  readonly filter?: (mesh: Mesh, material: Material) => boolean;
  /** Whether the section cut is initially active. Default `true`. */
  readonly enabled?: boolean;
}

export interface SectionCutPlugin extends Vim3DRenderPlugin {
  getPlanes(): readonly Plane[];
  setPlanes(planes: readonly Plane[]): void;
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  setCapColor(color: ColorRepresentation | Vec3 | null): void;
}

interface TrackedSectionMaterial {
  readonly originalSide: Side;
  readonly originalClippingPlanes: Plane[] | null;
  readonly capUniform: { value: Vector4 };
  readonly dashUniform: { value: Vector2 };
  removePatch?: () => void;
}

const DEFAULT_CAP_COLOR: Vec3 = [0.18, 0.19, 0.21];
const DEFAULT_DASH_FREQUENCY = 2.2;
const DEFAULT_DASH_DUTY = 0.55;

function installSectionPatch(
  material: Material,
  capUniform: { value: Vector4 },
  dashUniform: { value: Vector2 },
): () => void {
  return patchMaterialShader(material, 'vim3d-section-cut', shader => {
    shader.uniforms.vim3dSectionCap = capUniform;
    shader.uniforms.vim3dSectionDash = dashUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vim3dSectionWorldPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 vim3dSectionWp = vec4( transformed, 1.0 );
        #ifdef USE_BATCHING
          vim3dSectionWp = batchingMatrix * vim3dSectionWp;
        #endif
        #ifdef USE_INSTANCING
          vim3dSectionWp = instanceMatrix * vim3dSectionWp;
        #endif
        vim3dSectionWorldPos = ( modelMatrix * vim3dSectionWp ).xyz;
      `);
    let frag = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec4 vim3dSectionCap;
      uniform vec2 vim3dSectionDash;
      varying vec3 vim3dSectionWorldPos;
    `);
    const dashCode = `
      if (vim3dSectionDash.x > 0.0 && fract((vim3dSectionWorldPos.x + vim3dSectionWorldPos.y + vim3dSectionWorldPos.z) * vim3dSectionDash.x) > vim3dSectionDash.y) discard;
    `;
    const capCode = `
      if (vim3dSectionCap.a > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(vim3dSectionCap.rgb, 1.0);
    `;
    if (frag.includes('#include <clipping_planes_fragment>')) {
      frag = frag.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${dashCode}`);
    } else if (frag.includes('#include <opaque_fragment>')) {
      frag = frag.replace('#include <opaque_fragment>', `${dashCode}#include <opaque_fragment>`);
    }
    if (frag.includes('#include <opaque_fragment>')) {
      frag = frag.replace('#include <opaque_fragment>', `#include <opaque_fragment>${capCode}`);
    } else if (frag.includes('#include <dithering_fragment>')) {
      frag = frag.replace('#include <dithering_fragment>', `#include <dithering_fragment>${capCode}`);
    }
    shader.fragmentShader = frag;
  });
}

function samePlanes(a: Plane[] | null, b: readonly Plane[]): boolean {
  if (!a) return b.length === 0;
  if (a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Native section-cut render plugin: applies per-material clipping planes, fills exposed back faces
 * of closed solids with a flat section cap color (no stencil buffer or extra geometry), and
 * optionally discards fragments along a world-space dash pattern.
 */
export function createSectionCutPlugin(options: SectionCutPluginOptions = {}): SectionCutPlugin {
  let defaultPlanes: readonly Plane[] = [...(options.planes ?? [])];
  let defaultCapColor: ColorRepresentation | Vec3 | null =
    options.capColor === undefined ? DEFAULT_CAP_COLOR : options.capColor;
  let enabled = options.enabled ?? true;
  const { resolvePlanes, resolveCapColor, resolveDash, filter } = options;

  interface SharedMeshClones {
    originalArray?: Material[];
    clonedArray?: Material[];
    readonly slots: Map<number, { original: Material; clone: Material }>;
  }

  const tracked = new Map<Material, TrackedSectionMaterial>();
  const sharedClones = new Map<Mesh, SharedMeshClones>();
  const scratchColor = new Color();
  let previousLocalClipping: boolean | undefined;

  const restoreMaterial = (material: Material, entry: TrackedSectionMaterial) => {
    entry.removePatch?.();
    material.side = entry.originalSide;
    const prevCount = material.clippingPlanes?.length ?? 0;
    const origCount = entry.originalClippingPlanes?.length ?? 0;
    material.clippingPlanes = entry.originalClippingPlanes;
    if (prevCount !== origCount) material.needsUpdate = true;
  };

  const disposeCloneRecord = (mesh: Mesh, slot: number, record: { original: Material; clone: Material }) => {
    if (Array.isArray(mesh.material)) {
      if (mesh.material[slot] === record.clone) mesh.material[slot] = record.original;
    } else if (slot === 0 && mesh.material === record.clone) {
      mesh.material = record.original;
    }
    const trackedClone = tracked.get(record.clone);
    if (trackedClone) {
      trackedClone.removePatch?.();
      tracked.delete(record.clone);
    }
    record.clone.dispose();
  };

  const canRestoreOriginalArray = (mesh: Mesh, meshEntry: SharedMeshClones): boolean => {
    const { originalArray, clonedArray } = meshEntry;
    if (!originalArray || !clonedArray || mesh.material !== clonedArray) return false;
    if (clonedArray.length !== originalArray.length) return false;
    return clonedArray.every((mat, i) => mat === originalArray[i]);
  };

  const finalizeMeshClones = (mesh: Mesh, meshEntry: SharedMeshClones) => {
    if (meshEntry.slots.size > 0) return;
    if (canRestoreOriginalArray(mesh, meshEntry)) {
      mesh.material = meshEntry.originalArray!;
    }
    sharedClones.delete(mesh);
  };

  const restoreAll = () => {
    for (const [mesh, meshEntry] of sharedClones) {
      for (const [slot, record] of meshEntry.slots) disposeCloneRecord(mesh, slot, record);
      meshEntry.slots.clear();
      if (canRestoreOriginalArray(mesh, meshEntry)) {
        mesh.material = meshEntry.originalArray!;
      }
    }
    sharedClones.clear();
    for (const [material, entry] of tracked) restoreMaterial(material, entry);
    tracked.clear();
  };

  const syncCloneFromOriginal = (clone: Material, original: Material) => {
    const prevSide = clone.side;
    const prevPlanes = clone.clippingPlanes;
    clone.copy(original);
    clone.side = prevSide;
    clone.clippingPlanes = prevPlanes;
  };

  return {
    name: 'vim3d-section-cut',
    getPlanes() {
      return defaultPlanes;
    },
    setPlanes(next) {
      defaultPlanes = [...next];
    },
    isEnabled() {
      return enabled;
    },
    setEnabled(next) {
      enabled = next;
    },
    setCapColor(next) {
      defaultCapColor = next;
    },
    beforeScene({ renderer, scene }) {
      previousLocalClipping = renderer.localClippingEnabled;
      if (!enabled) {
        restoreAll();
        return;
      }

      const active = new Set<Material>();
      const activeClones = new Map<Mesh, Set<number>>();
      const materialUseCount = new Map<Material, number>();
      const visibleMeshes: { mesh: Mesh; baseMaterials: (Material | undefined)[] }[] = [];
      let anyClipping = false;

      scene.traverseVisible(object => {
        if (!(object instanceof Mesh) || isSceneFurniture(object)) return;
        const list = Array.isArray(object.material) ? object.material : [object.material];
        const meshEntry = sharedClones.get(object);
        const baseMaterials: (Material | undefined)[] = list.map((mat, index) => {
          const rec = meshEntry?.slots.get(index);
          if (rec) {
            if (mat === rec.clone) return rec.original;
            // Caller replaced this mesh's material externally; drop the stale clone.
            disposeCloneRecord(object, index, rec);
            meshEntry!.slots.delete(index);
            finalizeMeshClones(object, meshEntry!);
          }
          return mat;
        });
        for (const base of baseMaterials) {
          if (base) materialUseCount.set(base, (materialUseCount.get(base) ?? 0) + 1);
        }
        visibleMeshes.push({ mesh: object, baseMaterials });
      });

      for (const { mesh: object, baseMaterials } of visibleMeshes) {
        const path = objectPath(object);
        for (let index = 0; index < baseMaterials.length; index++) {
          const baseMaterial = baseMaterials[index];
          if (!baseMaterial || (filter && !filter(object, baseMaterial))) continue;
          const ctx: SectionCutContext = { mesh: object, material: baseMaterial, path };
          const resolvedPlanes = resolvePlanes?.(ctx);
          const planes = resolvedPlanes === undefined ? defaultPlanes : (resolvedPlanes ?? []);
          const resolvedCap = resolveCapColor?.(ctx);
          const cap = resolvedCap === undefined ? defaultCapColor : resolvedCap;
          const dashSpec = resolveDash?.(ctx);
          const dashFreq = dashSpec === true ? DEFAULT_DASH_FREQUENCY
            : dashSpec ? check('Section dash frequency', dashSpec.frequency ?? DEFAULT_DASH_FREQUENCY, 0) : 0;
          const dashDuty = dashSpec === true ? DEFAULT_DASH_DUTY
            : dashSpec ? check('Section dash duty', dashSpec.duty ?? DEFAULT_DASH_DUTY, 0, 1) : 1;

          if (planes.length === 0 && cap === null && dashFreq === 0) continue;

          let material = baseMaterial;
          if ((materialUseCount.get(baseMaterial) ?? 0) > 1) {
            let meshEntry = sharedClones.get(object);
            if (!meshEntry) {
              meshEntry = { slots: new Map() };
              sharedClones.set(object, meshEntry);
            }
            let rec = meshEntry.slots.get(index);
            if (!rec || rec.original !== baseMaterial) {
              if (rec) disposeCloneRecord(object, index, rec);
              const clone = baseMaterial.clone();
              copyMaterialShaderPatches(baseMaterial, clone);
              rec = { original: baseMaterial, clone };
              meshEntry.slots.set(index, rec);
              if (Array.isArray(object.material)) {
                if (!meshEntry.clonedArray || object.material !== meshEntry.clonedArray) {
                  meshEntry.originalArray = object.material;
                  meshEntry.clonedArray = [...object.material];
                  object.material = meshEntry.clonedArray;
                }
                meshEntry.clonedArray[index] = clone;
              } else {
                object.material = clone;
              }
            } else {
              syncCloneFromOriginal(rec.clone, baseMaterial);
            }
            material = rec.clone;
            let activeSlots = activeClones.get(object);
            if (!activeSlots) {
              activeSlots = new Set();
              activeClones.set(object, activeSlots);
            }
            activeSlots.add(index);
          } else {
            const meshEntry = sharedClones.get(object);
            const existing = meshEntry?.slots.get(index);
            if (meshEntry && existing) {
              disposeCloneRecord(object, index, existing);
              meshEntry.slots.delete(index);
              finalizeMeshClones(object, meshEntry);
            }
          }

          active.add(material);
          if (planes.length > 0) anyClipping = true;

          let entry = tracked.get(material);
          if (!entry) {
            entry = {
              originalSide: material.side,
              originalClippingPlanes: material.clippingPlanes ? [...material.clippingPlanes] : null,
              capUniform: { value: new Vector4(0, 0, 0, 0) },
              dashUniform: { value: new Vector2(0, 1) },
            };
            tracked.set(material, entry);
          }

          if (cap !== null) {
            resolveColor(cap, scratchColor);
            entry.capUniform.value.set(scratchColor.r, scratchColor.g, scratchColor.b, 1);
            if (material.side !== DoubleSide) {
              material.side = DoubleSide;
              material.needsUpdate = true;
            }
          } else {
            entry.capUniform.value.set(0, 0, 0, 0);
          }
          entry.dashUniform.value.set(dashFreq, dashDuty);

          if ((cap !== null || dashFreq > 0) && !entry.removePatch) {
            entry.removePatch = installSectionPatch(material, entry.capUniform, entry.dashUniform);
          }

          const prevCount = material.clippingPlanes?.length ?? 0;
          if (!samePlanes(material.clippingPlanes, planes)) {
            material.clippingPlanes = planes.length > 0 ? [...planes] : null;
            if (prevCount !== planes.length) material.needsUpdate = true;
          }
        }
      }

      for (const [mesh, meshEntry] of sharedClones) {
        const keep = activeClones.get(mesh);
        for (const [slot, record] of meshEntry.slots) {
          if (!keep?.has(slot)) {
            disposeCloneRecord(mesh, slot, record);
            meshEntry.slots.delete(slot);
          }
        }
        finalizeMeshClones(mesh, meshEntry);
      }

      for (const [material, entry] of tracked) {
        if (!active.has(material)) {
          restoreMaterial(material, entry);
          tracked.delete(material);
        }
      }

      if (anyClipping) renderer.localClippingEnabled = true;
    },
    afterScene({ renderer }) {
      if (previousLocalClipping !== undefined) {
        renderer.localClippingEnabled = previousLocalClipping;
        previousLocalClipping = undefined;
      }
    },
    dispose() {
      restoreAll();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Object-ID outline post-processing pass

export interface OutlineMeshContext {
  readonly mesh: Mesh;
  /** Canonical Vim3D path (e.g. `'/obj/walls'`) when available. */
  readonly path?: string;
}

export interface OutlinePluginOptions {
  /** Ink color for detected edges. Default `[0.12, 0.13, 0.14]`. */
  readonly color?: ColorRepresentation | Vec3;
  /** Edge blend opacity in `[0, 1]`. Default `0.82`. */
  readonly opacity?: number;
  /**
   * Outline width in pixels, or a function of `(width, height)` for resolution-proportional strokes.
   * Default `1`.
   */
  readonly lineWidth?: number | ((width: number, height: number) => number);
  /**
   * Minimum material opacity required for a mesh to enter the object-ID pass under the default filter.
   * Default `0.2`.
   */
  readonly opacityThreshold?: number;
  /** Custom predicate returning `false` to omit a mesh from the object-ID pass. */
  readonly filter?: (mesh: Mesh, context: OutlineMeshContext) => boolean;
  /**
   * Optional grouping key for object IDs: meshes returning the same key share an ID and do not draw
   * an outline between them. Returning `null` omits the mesh from the ID pass.
   */
  readonly resolveId?: (mesh: Mesh, context: OutlineMeshContext) => string | number | null | undefined;
  /** Whether the outline pass is initially active. Default `true`. */
  readonly enabled?: boolean;
}

export interface OutlinePlugin extends Vim3DRenderPlugin {
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  setColor(color: ColorRepresentation | Vec3): void;
  setOpacity(opacity: number): void;
  setLineWidth(lineWidth: number | ((width: number, height: number) => number)): void;
}

const DEFAULT_OUTLINE_COLOR: Vec3 = [0.12, 0.13, 0.14];

const outlineCompositeFragment = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tId;
uniform vec2 uTexel;
uniform float uWeight;
uniform vec3 uInk;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec4 base = texture2D(tColor, vUv);
  if (uOpacity <= 0.0 || uWeight <= 0.0) {
    gl_FragColor = base;
    return;
  }
  vec3 here = texture2D(tId, vUv).rgb;
  vec2 stepUv = uTexel * uWeight;
  float edge = 0.0;
  edge = max(edge, step(0.002, distance(here, texture2D(tId, vUv + vec2( stepUv.x, 0.0)).rgb)));
  edge = max(edge, step(0.002, distance(here, texture2D(tId, vUv + vec2(-stepUv.x, 0.0)).rgb)));
  edge = max(edge, step(0.002, distance(here, texture2D(tId, vUv + vec2(0.0,  stepUv.y)).rgb)));
  edge = max(edge, step(0.002, distance(here, texture2D(tId, vUv + vec2(0.0, -stepUv.y)).rgb)));
  gl_FragColor = vec4(mix(base.rgb, uInk, edge * uOpacity), base.a);
}`;

function encodeIdColor(id: number, target: Color): void {
  target.setRGB(((id >> 16) & 0xff) / 255, ((id >> 8) & 0xff) / 255, (id & 0xff) / 255);
}

function primaryMaterial(material: Material | Material[]): Material | undefined {
  return Array.isArray(material) ? material[0] : material;
}

/**
 * Object-ID outline post-processing plugin. Renders eligible visible meshes into a nearest-filtered
 * ID buffer (respecting each mesh's clipping planes and skipping display helpers / `@world` furniture
 * / faint transparent meshes), then composites crisp edges over the HDR beauty buffer.
 */
export function createOutlinePlugin(options: OutlinePluginOptions = {}): OutlinePlugin {
  const ink = resolveColor(options.color ?? DEFAULT_OUTLINE_COLOR);
  let opacity = check('Outline opacity', options.opacity ?? 0.82, 0, 1);
  let lineWidth = options.lineWidth ?? 1;
  if (typeof lineWidth === 'number') check('Outline lineWidth', lineWidth, 0);
  const opacityThreshold = check('Outline opacityThreshold', options.opacityThreshold ?? 0.2, 0, 1);
  let enabled = options.enabled ?? true;
  const { filter, resolveId } = options;

  const quad = new FullscreenQuad();
  const composite = quad.material(outlineCompositeFragment, {
    tColor: { value: null },
    tId: { value: null },
    uTexel: { value: new Vector2() },
    uWeight: { value: 1 },
    uInk: { value: ink },
    uOpacity: { value: opacity },
  });

  let idTarget: WebGLRenderTarget | undefined;
  const idPool: MeshBasicMaterial[] = [];
  const savedClearColor = new Color();

  const releaseTarget = () => {
    idTarget?.dispose();
    idTarget = undefined;
  };

  const ensureTarget = (width: number, height: number): WebGLRenderTarget => {
    if (idTarget && idTarget.width === width && idTarget.height === height) return idTarget;
    releaseTarget();
    idTarget = new WebGLRenderTarget(width, height, {
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      type: UnsignedByteType,
      samples: 0,
      depthBuffer: true,
    });
    return idTarget;
  };

  const acquireIdMaterial = (index: number, id: number, source?: Material): MeshBasicMaterial => {
    let material = idPool[index];
    if (!material) {
      material = new MeshBasicMaterial({ toneMapped: false, fog: false });
      idPool[index] = material;
    }
    encodeIdColor(id, material.color);
    const nextSide = source?.side ?? DoubleSide;
    const nextPlanes = source?.clippingPlanes ?? null;
    const prevCount = material.clippingPlanes?.length ?? 0;
    const nextCount = nextPlanes?.length ?? 0;
    if (material.side !== nextSide) {
      material.side = nextSide;
      material.needsUpdate = true;
    }
    material.clippingPlanes = nextPlanes;
    material.clipIntersection = source?.clipIntersection ?? false;
    if (prevCount !== nextCount) material.needsUpdate = true;
    return material;
  };

  return {
    name: 'vim3d-outline',
    needsHdr: true,
    isEnabled() {
      return enabled;
    },
    setEnabled(next) {
      enabled = next;
    },
    setColor(next) {
      resolveColor(next, ink);
    },
    setOpacity(next) {
      opacity = check('Outline opacity', next, 0, 1);
      composite.uniforms.uOpacity.value = opacity;
    },
    setLineWidth(next) {
      if (typeof next === 'number') check('Outline lineWidth', next, 0);
      lineWidth = next;
    },
    passes: [{
      name: 'vim3d-outline',
      stage: 'hdr',
      writesHdr: true,
      render({ renderer, scene, camera, hdrIn, hdrOut, width, height }) {
        if (!enabled || opacity <= 0) {
          composite.uniforms.tColor.value = hdrIn.texture;
          composite.uniforms.uOpacity.value = 0;
          quad.render(renderer, composite, hdrOut);
          return;
        }

        const weight = typeof lineWidth === 'function' ? check('Outline lineWidth', lineWidth(width, height), 0) : lineWidth;
        if (weight <= 0) {
          composite.uniforms.tColor.value = hdrIn.texture;
          composite.uniforms.uOpacity.value = 0;
          quad.render(renderer, composite, hdrOut);
          return;
        }

        const target = ensureTarget(width, height);
        const swapped: [Mesh, Material | Material[], MeshBasicMaterial][] = [];
        const hidden: Object3D[] = [];
        const keyToId = new Map<string | number, number>();
        let nextId = 1;

        scene.traverseVisible(object => {
          if (isSceneFurniture(object)) {
            if (object instanceof Mesh || object instanceof Line || object instanceof Points || object instanceof Sprite) {
              hidden.push(object);
            }
            return;
          }
          if (object instanceof Line || object instanceof Points || object instanceof Sprite) {
            hidden.push(object);
            return;
          }
          if (!(object instanceof Mesh)) return;

          const primary = primaryMaterial(object.material);
          if (!primary || !primary.visible || (primary.transparent && primary.opacity < opacityThreshold)) {
            hidden.push(object);
            return;
          }

          const ctx: OutlineMeshContext = { mesh: object, path: objectPath(object) };
          if (filter && !filter(object, ctx)) {
            hidden.push(object);
            return;
          }

          let id: number;
          if (resolveId) {
            const key = resolveId(object, ctx);
            if (key === null) {
              hidden.push(object);
              return;
            }
            if (key !== undefined) {
              const existing = keyToId.get(key);
              if (existing !== undefined) {
                id = existing;
              } else {
                id = nextId++;
                keyToId.set(key, id);
              }
            } else {
              id = nextId++;
            }
          } else {
            id = nextId++;
          }

          const idMat = acquireIdMaterial(swapped.length, id, primary);
          swapped.push([object, object.material, idMat]);
        });

        const prevBackground = scene.background;
        const prevFog = scene.fog;
        const prevAutoClear = renderer.autoClear;
        renderer.getClearColor(savedClearColor);
        const prevClearAlpha = renderer.getClearAlpha();
        const prevShadowAuto = renderer.shadowMap.autoUpdate;
        const prevShadowNeeds = renderer.shadowMap.needsUpdate;

        try {
          for (const [mesh, , idMat] of swapped) mesh.material = idMat;
          for (const object of hidden) object.visible = false;
          scene.background = null;
          scene.fog = null;
          renderer.autoClear = true;
          renderer.shadowMap.autoUpdate = false;
          renderer.shadowMap.needsUpdate = false;
          renderer.setClearColor(0x000000, 1);
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        } finally {
          for (const [mesh, original] of swapped) mesh.material = original;
          for (const object of hidden) object.visible = true;
          scene.background = prevBackground;
          scene.fog = prevFog;
          renderer.autoClear = prevAutoClear;
          renderer.setClearColor(savedClearColor, prevClearAlpha);
          renderer.shadowMap.autoUpdate = prevShadowAuto;
          renderer.shadowMap.needsUpdate = prevShadowNeeds;
        }

        composite.uniforms.tColor.value = hdrIn.texture;
        composite.uniforms.tId.value = target.texture;
        composite.uniforms.uTexel.value.set(1 / width, 1 / height);
        composite.uniforms.uWeight.value = weight;
        composite.uniforms.uOpacity.value = opacity;
        quad.render(renderer, composite, hdrOut);
      },
    }],
    resize: releaseTarget,
    dispose() {
      releaseTarget();
      for (const material of idPool) material.dispose();
      idPool.length = 0;
      composite.dispose();
      quad.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixed studio / drafting lighting plugin

export interface StudioLightSpec {
  readonly color?: ColorRepresentation | Vec3;
  readonly intensity?: number;
  readonly position: readonly [number, number, number];
}

export interface StudioLightingPluginOptions {
  /** Solid background color during rendering (`null` leaves scene background untouched/cleared). Default `[0.97, 0.96, 0.94]`. */
  readonly background?: ColorRepresentation | Vec3 | null;
  /** Hemisphere sky color. Default `[0.96, 0.97, 1.0]`. */
  readonly skyColor?: ColorRepresentation | Vec3;
  /** Hemisphere ground color. Default `[0.76, 0.74, 0.70]`. */
  readonly groundColor?: ColorRepresentation | Vec3;
  /** Hemisphere intensity. Default `0.95`. */
  readonly hemisphereIntensity?: number;
  /** Fixed directional lights. Defaults to a primary key light and soft fill light. */
  readonly directionalLights?: readonly StudioLightSpec[];
  /** Override `@world` sky, `@world` lights, authored scene lights, and haze. Default `true`. */
  readonly overrideSceneLighting?: boolean;
}

export interface StudioLightingPlugin extends Vim3DRenderPlugin {
  setBackground(color: ColorRepresentation | Vec3 | null): void;
}

const DEFAULT_STUDIO_LIGHTS: readonly StudioLightSpec[] = [
  { color: [1.0, 0.99, 0.96], intensity: 0.85, position: [12, 24, 16] },
  { color: [0.85, 0.9, 0.98], intensity: 0.35, position: [-16, 14, -12] },
];

/**
 * Fixed, time-of-day-independent hemisphere + directional lighting rig and paper/studio background.
 * Cleanly suppresses `@world` sky/lights, authored scene lights, and haze via plugin overrides without
 * mutating authored scene objects or leaving helper lights behind after rendering.
 */
export function createStudioLightingPlugin(options: StudioLightingPluginOptions = {}): StudioLightingPlugin {
  const hemisphereIntensity = check('Studio hemisphereIntensity', options.hemisphereIntensity ?? 0.95, 0);
  let background: Color | null =
    options.background === null ? null : resolveColor(options.background ?? [0.97, 0.96, 0.94]);

  const rig = new Group();
  rig.name = '@vim3d/studio-lighting';
  rig.userData.vim3dHelper = true;

  const hemi = new HemisphereLight(
    resolveColor(options.skyColor ?? [0.96, 0.97, 1.0]),
    resolveColor(options.groundColor ?? [0.76, 0.74, 0.70]),
    hemisphereIntensity,
  );
  rig.add(hemi);

  const dirLights: DirectionalLight[] = [];
  for (const spec of options.directionalLights ?? DEFAULT_STUDIO_LIGHTS) {
    const intensity = check('Studio directional light intensity', spec.intensity ?? 0.7, 0);
    const light = new DirectionalLight(resolveColor(spec.color ?? [1, 1, 1]), intensity);
    light.position.set(spec.position[0], spec.position[1], spec.position[2]);
    rig.add(light);
    dirLights.push(light);
  }

  let savedBackground: Scene['background'] = null;
  let savedEnvironment: Scene['environment'] = null;
  let attached = false;

  const overrideScene = options.overrideSceneLighting ?? true;

  return {
    name: 'vim3d-studio-lighting',
    ...(overrideScene && {
      overrides: { sky: true, lights: true, authoredLights: true, haze: true },
    }),
    setBackground(next) {
      background = next === null ? null : resolveColor(next);
    },
    beforeScene({ scene }) {
      savedBackground = scene.background;
      savedEnvironment = scene.environment;
      if (background !== null) scene.background = background;
      if (overrideScene) scene.environment = null;
      if (!rig.parent) {
        scene.add(rig);
        attached = true;
      }
    },
    afterScene({ scene }) {
      if (attached) {
        rig.removeFromParent();
        attached = false;
      }
      scene.background = savedBackground;
      scene.environment = savedEnvironment;
    },
    dispose() {
      rig.removeFromParent();
      hemi.dispose();
      for (const light of dirLights) light.dispose();
    },
  };
}
