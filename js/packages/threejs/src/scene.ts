import type { CameraSnapshot, FrameSnapshot, GeometrySnapshot, LightSnapshot, MaterialSnapshot, ObjectSnapshot } from '@vim3d/core';
import {
  AgXToneMapping, AmbientLight, Box3, BufferGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Line, LineBasicMaterial,
  type Material, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, NoToneMapping, Object3D, PerspectiveCamera, PointLight, PointsMaterial,
  Scene, Sphere, SpotLight, type ToneMapping, Vector3,
} from 'three';

import { applyBeam, type BeamMesh, configureBeamLightShadow, createBeam } from './beam.js';
import { createGeometry, disposeProceduralGeometry, isLine, type SurfaceMaterial, updateProceduralGeometry } from './geometry.js';
import { Vim3DHaze } from './haze.js';
import { applyLight, applyLightShadow, AreaLight, type AuthoredLight, isAuthoredLight } from './lights.js';
import type { RenderPluginOverrides, Vim3DRenderPlugin } from './plugins.js';
import { ProjectorPreviews } from './projector.js';
import { TextureCache, type TextureLoaderFunction } from './textures.js';
import { type EnvironmentLoader, Vim3DWorld } from './world.js';

type Surface = Mesh<BufferGeometry, SurfaceMaterial> | Line<BufferGeometry, LineBasicMaterial>;
type RenderObject = Surface | AuthoredLight | Group | PerspectiveCamera | BeamMesh;
interface Entry {
  object: RenderObject;
  type: string;
  geometry?: GeometrySnapshot;
  ownedMaterial?: SurfaceMaterial | LineBasicMaterial;
  proceduralMaterial?: SurfaceMaterial;
  proceduralColor?: SurfaceMaterial;
  proceduralLine?: LineBasicMaterial;
  proceduralPoints?: PointsMaterial;
  roofMaterials?: Map<string, SurfaceMaterial>;
}

function isPbrMaterial(sample?: MaterialSnapshot): boolean {
  return sample !== undefined && (
    sample.roughness !== undefined || sample.metalness !== undefined ||
    sample.transmission !== undefined || sample.ior !== undefined || sample.roughnessMap !== undefined
  );
}

function renderType(snapshot: ObjectSnapshot): string {
  if (snapshot.camera) return 'camera';
  if (snapshot.beam) return 'beam';
  if (snapshot.lightInstances) return 'light-instances';
  if (snapshot.light) return snapshot.light.kind;
  if (snapshot.proceduralGeometry !== undefined) return 'procedural';
  if (!snapshot.geometry) return 'group';
  return isLine(snapshot.geometry.primitive) ? 'line' : 'mesh';
}

function surfaceMaterial(physical: boolean): SurfaceMaterial {
  return physical ? new MeshPhysicalMaterial({ side: DoubleSide }) : new MeshPhongMaterial({ side: DoubleSide });
}

function createObject(type: string, physical: boolean, geometry?: GeometrySnapshot): RenderObject {
  switch (type) {
  case 'camera': return new PerspectiveCamera();
  case 'beam': return createBeam();
  case 'point': return new PointLight();
  case 'spot': return new SpotLight();
  case 'directional': return new DirectionalLight();
  case 'ambient': return new AmbientLight();
  case 'hemisphere': return new HemisphereLight();
  case 'area': return new AreaLight();
  case 'line': return new Line(createGeometry(geometry), new LineBasicMaterial());
  case 'mesh': {
    const mesh = new Mesh(createGeometry(geometry), surfaceMaterial(physical));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  default: return new Group();
  }
}

function applyCamera(camera: PerspectiveCamera, sample: CameraSnapshot): void {
  const { position, direction, up, fovy, znear, zfar } = sample;
  camera.position.fromArray(position);
  camera.up.fromArray(up);
  const z = new Vector3(...direction).negate().normalize();
  if (z.lengthSq() === 0) z.set(0, 0, 1);
  const x = new Vector3().crossVectors(camera.up, z);
  if (x.lengthSq() < Number.EPSILON) {
    if (Math.abs(z.x) < 0.9) x.set(1, 0, 0);
    else x.set(0, 1, 0);
    x.cross(z);
  }
  x.normalize();
  const y = new Vector3().crossVectors(z, x);
  camera.matrix.makeBasis(x, y, z).setPosition(camera.position);
  camera.quaternion.setFromRotationMatrix(camera.matrix);
  camera.scale.setScalar(1);
  camera.fov = fovy;
  camera.near = znear;
  camera.far = zfar;
  camera.updateProjectionMatrix();
}

function applyMaterial(material: SurfaceMaterial | LineBasicMaterial | PointsMaterial, sample?: MaterialSnapshot,
  textures?: TextureCache): void {
  const [red, green, blue, alpha] = sample?.diffuse ?? [1, 1, 1, 1];
  const [er, eg, eb] = sample?.emission ?? [0, 0, 0];
  material.color.setRGB(red, green, blue);
  material.opacity = alpha;
  material.transparent = alpha < 1;
  material.depthWrite = !material.transparent;
  if (material instanceof MeshPhysicalMaterial) {
    const [ar, ag, ab] = sample?.ambient ?? [0, 0, 0];
    const [sr, sg, sb] = sample?.specular ?? [0, 0, 0];
    material.emissive.setRGB(ar + er, ag + eg, ab + eb);
    if (sr > 0 || sg > 0 || sb > 0 || !isPbrMaterial(sample)) material.specularColor.setRGB(sr, sg, sb);
    else material.specularColor.setRGB(1, 1, 1);
    material.roughness = sample?.roughness ?? (sample?.roughnessMap ? 1 : Math.min(1, Math.sqrt(2 / (Math.max(0, sample?.shininess ?? 0) + 2))));
    material.metalness = sample?.metalness ?? 0;
    material.transmission = sample?.transmission ?? 0;
    material.ior = sample?.ior ?? 1.5;
    const texture = sample?.texture;
    const map = texture && textures ? textures.get(texture.asset, texture.repeat) ?? null : null;
    const normalMap = sample?.normalMap && textures
      ? textures.getDataMap(sample.normalMap.asset, sample.normalMap.repeat, true) ?? null
      : texture && textures ? textures.getNormalMap(texture.asset, texture.repeat) ?? null : null;
    const roughnessMap = sample?.roughnessMap && textures
      ? textures.getDataMap(sample.roughnessMap.asset, sample.roughnessMap.repeat) ?? null : null;
    if (material.map !== map || material.normalMap !== normalMap || material.roughnessMap !== roughnessMap) {
      material.map = map;
      material.normalMap = normalMap;
      material.roughnessMap = roughnessMap;
      material.needsUpdate = true;
    }
    material.userData.vim3dTexture = texture;
  } else if (material instanceof MeshPhongMaterial) {
    const [ar, ag, ab] = sample?.ambient ?? [0, 0, 0];
    const [sr, sg, sb] = sample?.specular ?? [0, 0, 0];
    material.emissive.setRGB(ar + er, ag + eg, ab + eb);
    material.specular.setRGB(sr, sg, sb);
    material.shininess = sample?.shininess ?? 0;
    const texture = sample?.texture;
    const map = texture && textures ? textures.get(texture.asset, texture.repeat) ?? null : null;
    const normalMap = sample?.normalMap && textures
      ? textures.getDataMap(sample.normalMap.asset, sample.normalMap.repeat, true) ?? null
      : texture && textures ? textures.getNormalMap(texture.asset, texture.repeat) ?? null : null;
    if (material.map !== map || material.normalMap !== normalMap) {
      material.map = map;
      material.normalMap = normalMap;
      material.needsUpdate = true;
    }
    material.userData.vim3dTexture = texture;
  } else {
    material.color.setRGB(red + er, green + eg, blue + eb);
  }
}

function roofSample(sample: MaterialSnapshot | undefined, asset: string): MaterialSnapshot | undefined {
  return sample && asset ? { ...sample, texture: { asset, repeat: [1, 1] } } : sample;
}

function disposeEntry({ object, type, ownedMaterial, proceduralMaterial, proceduralColor, proceduralLine, proceduralPoints, roofMaterials }: Entry): void {
  object.removeFromParent();
  if (type === 'beam') (object as BeamMesh).spotlight?.dispose();
  if (type === 'light-instances') {
    for (const light of object.children as PointLight[]) light.dispose();
    object.clear();
  }
  if (proceduralMaterial) {
    disposeProceduralGeometry(object);
    proceduralMaterial.dispose();
    proceduralColor?.dispose();
    proceduralLine?.dispose();
    proceduralPoints?.dispose();
    for (const material of roofMaterials?.values() ?? []) material.dispose();
  } else if (object instanceof Mesh || object instanceof Line) {
    object.geometry.dispose();
    (ownedMaterial ?? object.material).dispose();
  } else if (isAuthoredLight(object)) {
    if (object instanceof SpotLight || object instanceof DirectionalLight) object.target.removeFromParent();
    object.dispose();
  }
}

/** Tags whose objects a host shows or hides, whatever the scene authored for them. */
export interface TagVisibility {
  readonly show?: readonly string[];
  readonly hide?: readonly string[];
}

export class Vim3DThreeScene {
  readonly scene: Scene = new Scene();
  readonly world: Vim3DWorld;
  readonly textures = new TextureCache();
  private transform?: ToneMapping;
  get toneMapping(): ToneMapping | undefined { return this.transform; }
  private readonly haze = new Vim3DHaze();
  private readonly entries = new Map<string, Entry>();
  private cameraPaths: string[] = [];
  private readonly boundsObjects = new Set<Object3D>();
  private beamShadows = true;
  private beamShadowMapSize?: number;
  private lights: [AuthoredLight, LightSnapshot, boolean][] = [];
  private shadows = true;
  private shadowMapSize?: number;
  private readonly projectors?: ProjectorPreviews;
  private pluginOverrides: RenderPluginOverrides = {};
  private materialHooks: readonly Vim3DRenderPlugin[] = [];
  private shownTags: ReadonlySet<string> = new Set();
  private hiddenTags: ReadonlySet<string> = new Set();

  /**
   * Shows or hides objects by their authored tags, over what the scene says (`hide`, `show`). An object with a
   * tag in `hide` is hidden; otherwise one with a tag in `show` is shown; otherwise the scene decides. Takes effect
   * at the next `applyFrameSnapshot`.
   */
  setTagVisibility(visibility: TagVisibility): void {
    this.shownTags = new Set(visibility.show ?? []);
    this.hiddenTags = new Set(visibility.hide ?? []);
  }

  private visibleByTags(authored: boolean, tags: readonly string[] | undefined): boolean {
    if (!tags || (!this.shownTags.size && !this.hiddenTags.size)) return authored;
    if (tags.some(tag => this.hiddenTags.has(tag))) return false;
    return authored || tags.some(tag => this.shownTags.has(tag));
  }

  constructor(options: { readonly loadTexture?: TextureLoaderFunction; readonly loadEnvironment?: EnvironmentLoader;
    readonly onEnvironmentChange?: () => void; readonly onMediaChange?: () => void; readonly previewProjectors?: boolean;
    readonly tagVisibility?: TagVisibility } = {}) {
    if (options.tagVisibility) this.setTagVisibility(options.tagVisibility);
    this.world = new Vim3DWorld(options.loadEnvironment, options.onEnvironmentChange);
    if (options.loadTexture) this.textures.load = options.loadTexture;
    if (options.previewProjectors !== false) this.projectors = new ProjectorPreviews(options.loadTexture, options.onMediaChange);
  }

  getObject(path: string): Object3D | undefined {
    return this.entries.get(path)?.object ?? this.projectors?.get(path);
  }

  whenProjectorMediaReady(): Promise<void> | undefined {
    return this.projectors?.whenMediaReady();
  }

  getCamera(path?: string): PerspectiveCamera | undefined {
    if (path !== undefined) {
      const object = this.getObject(path);
      return object instanceof PerspectiveCamera ? object : undefined;
    }
    for (const path of this.cameraPaths) {
      const camera = this.getCamera(path);
      if (camera?.visible) return camera;
    }
  }

  configureBeamShadows(enabled: boolean, mapSize?: number): void {
    if (this.beamShadows === enabled && this.beamShadowMapSize === mapSize) return;
    this.beamShadows = enabled;
    this.beamShadowMapSize = mapSize;
    for (const { object, type } of this.entries.values()) {
      if (type !== 'beam') continue;
      const spot = (object as BeamMesh).spotlight;
      if (spot) configureBeamLightShadow(spot, enabled, mapSize);
    }
  }

  configureAuthoredShadows(enabled: boolean, mapSize?: number): void {
    this.shadows = enabled;
    this.shadowMapSize = mapSize;
  }

  /** Applies render-plugin override flags so overridden world/haze defaults are skipped cleanly. */
  setPluginOverrides(overrides: RenderPluginOverrides): void {
    const hadLightsOverride = Boolean(this.pluginOverrides.lights);
    const hadAuthoredLightsOverride = Boolean(this.pluginOverrides.authoredLights);
    this.pluginOverrides = overrides;
    if (overrides.sky) {
      this.world.sky.visible = false;
      this.world.clearEnvironment(this.scene);
    }
    if (overrides.lights) {
      this.world.sun.visible = false;
      this.world.ambient.visible = false;
    } else if (hadLightsOverride) {
      this.world.ambient.visible = true;
    }
    if (overrides.authoredLights) {
      for (const [light] of this.lights) light.visible = false;
      if (!hadAuthoredLightsOverride) this.refitShadows();
    } else if (hadAuthoredLightsOverride) {
      for (const [light, , visible] of this.lights) light.visible = visible;
      this.refitShadows();
    }
    if (overrides.sky && overrides.lights) {
      this.world.group.visible = false;
    }
    if (overrides.haze) {
      this.haze.apply(this.scene);
    }
  }

  /** Registers render plugins whose `onMaterial` hooks run when scene materials are created or updated. */
  setMaterialHooks(plugins: readonly Vim3DRenderPlugin[]): void {
    this.materialHooks = plugins.filter(plugin => plugin.onMaterial);
  }

  private prepareMaterial<T extends Material>(material: T): T {
    return this.pluginOverrides.haze ? material : this.haze.use(material);
  }

  private resolveMaterial(material: Material, object: Object3D, path: string, snapshot?: MaterialSnapshot): Material {
    let current = material;
    const tags = snapshot?.tags ?? [];
    for (const plugin of this.materialHooks) {
      const replaced = plugin.onMaterial?.(current, { object, path, snapshot, tags });
      if (replaced) current = replaced;
    }
    return current;
  }

  applyFrameSnapshot(snapshot: FrameSnapshot): void {
    this.cameraPaths = snapshot.cameras.map(camera => camera.path);
    const { sky: overrideSky, lights: overrideLights, haze: overrideHaze } = this.pluginOverrides;
    if (snapshot.world && !(overrideSky && overrideLights) && !this.world.group.parent) this.scene.add(this.world.group);
    this.world.apply(snapshot.world);
    if (overrideSky) {
      this.world.sky.visible = false;
      this.world.clearEnvironment(this.scene);
    } else {
      this.world.applyEnvironment(this.scene, snapshot.world);
    }
    if (overrideLights) {
      this.world.sun.visible = false;
      this.world.ambient.visible = false;
    }
    if (overrideSky && overrideLights) this.world.group.visible = false;
    this.transform = snapshot.displayTransform === 'agx' ? AgXToneMapping
      : snapshot.displayTransform === 'standard' ? NoToneMapping : undefined;
    this.world.sky.material.uniforms.transformSky.value = this.transform === AgXToneMapping;
    this.haze.apply(this.scene, overrideHaze ? undefined : snapshot.world);
    const seen = new Set<string>();
    const lights: [AuthoredLight, LightSnapshot, boolean][] = [];
    for (const sample of snapshot.objects) {
      const { path, geometry } = sample;
      seen.add(path);
      const type = renderType(sample);
      const physical = ((snapshot.world?.skyLighting === true || Boolean(snapshot.world?.environment))
        && (type === 'mesh' || type === 'procedural')) || isPbrMaterial(sample.material);
      let entry = this.entries.get(path);
      if (!entry || entry.type !== type) {
        const object = createObject(type, physical, geometry);
        if (entry) disposeEntry(entry);
        object.name = path;
        object.matrixAutoUpdate = false;
        object.matrixWorldAutoUpdate = false;
        this.scene.add(object);
        if (object instanceof SpotLight || object instanceof DirectionalLight) this.scene.add(object.target);
        if (type !== 'beam' && (object instanceof Mesh || object instanceof Line)) this.prepareMaterial(object.material);
        entry = { object, type, geometry,
          ...(type !== 'beam' && (object instanceof Mesh || object instanceof Line) && {
            ownedMaterial: object.material as SurfaceMaterial | LineBasicMaterial,
          }),
          ...(type === 'procedural' && {
            proceduralMaterial: this.prepareMaterial(surfaceMaterial(physical)), roofMaterials: new Map(),
          }) };
        this.entries.set(path, entry);
      }
      const { object } = entry;
      if (object instanceof PerspectiveCamera && sample.camera) {
        applyCamera(object, sample.camera);
      } else if (entry.type === 'beam' && sample.beam) {
        applyBeam(object as BeamMesh, sample.beam, sample.visible, snapshot.world?.haze, this.beamShadows, this.beamShadowMapSize);
        continue;
      } else {
        object.matrix.fromArray(sample.worldMatrix);
      }
      object.matrixWorld.copy(object.matrix);
      object.matrixWorldNeedsUpdate = true;
      object.visible = this.visibleByTags(sample.visible, sample.material?.tags);
      if (entry.proceduralMaterial && object instanceof Group) {
        if ((entry.proceduralMaterial instanceof MeshPhysicalMaterial) !== physical) {
          entry.proceduralMaterial.dispose();
          entry.proceduralMaterial = this.prepareMaterial(surfaceMaterial(physical));
          entry.proceduralColor?.dispose();
          entry.proceduralColor = undefined;
          for (const material of entry.roofMaterials?.values() ?? []) material.dispose();
          entry.roofMaterials?.clear();
          disposeProceduralGeometry(object);
        }
        applyMaterial(entry.proceduralMaterial, sample.material, this.textures);
        const resolvedProcedural = this.resolveMaterial(entry.proceduralMaterial, object, path, sample.material) as SurfaceMaterial;
        const roofs = entry.roofMaterials ??= new Map();
        updateProceduralGeometry(object, sample.proceduralGeometry, resolvedProcedural, asset => {
          const key = asset ?? '';
          let material = roofs.get(key);
          if (!material) roofs.set(key, material = this.prepareMaterial(surfaceMaterial(physical)));
          const roofMat = roofSample(sample.material, asset);
          applyMaterial(material, roofMat, this.textures);
          return this.resolveMaterial(material, object, path, roofMat) as SurfaceMaterial;
        }, {
          line: () => {
            const material = entry.proceduralLine ??= this.prepareMaterial(new LineBasicMaterial());
            applyMaterial(material, sample.material);
            return this.resolveMaterial(material, object, path, sample.material) as LineBasicMaterial;
          },
          points: () => {
            const material = entry.proceduralPoints ??= this.prepareMaterial(new PointsMaterial({ size: 4, sizeAttenuation: false }));
            applyMaterial(material, sample.material);
            return this.resolveMaterial(material, object, path, sample.material) as PointsMaterial;
          },
          color: () => {
            if (!entry.proceduralColor) {
              entry.proceduralColor = this.prepareMaterial(surfaceMaterial(physical));
              entry.proceduralColor.vertexColors = true;
            }
            applyMaterial(entry.proceduralColor, sample.material, this.textures);
            return this.resolveMaterial(entry.proceduralColor, object, path, sample.material) as SurfaceMaterial;
          },
        });
      } else if (object instanceof Mesh || object instanceof Line) {
        if (geometry !== entry.geometry) {
          const next = createGeometry(geometry);
          object.geometry.dispose();
          object.geometry = next;
          entry.geometry = geometry;
        }
        let owned = entry.ownedMaterial ?? (object.material as SurfaceMaterial | LineBasicMaterial);
        if (object instanceof Mesh && (owned instanceof MeshPhysicalMaterial) !== physical) {
          owned.dispose();
          owned = this.prepareMaterial(surfaceMaterial(physical));
          entry.ownedMaterial = owned;
        }
        applyMaterial(owned, sample.material, this.textures);
        object.material = this.resolveMaterial(owned, object, path, sample.material) as SurfaceMaterial & LineBasicMaterial;
      } else if (object instanceof PerspectiveCamera) {
        object.updateMatrixWorld();
      } else if (sample.lightInstances) {
        const children = object.children as PointLight[];
        while (children.length > sample.lightInstances.length) {
          const light = children[children.length - 1];
          light.removeFromParent();
          light.dispose();
        }
        for (const [index, instance] of sample.lightInstances.entries()) {
          let light = children[index];
          if (!light) {
            light = new PointLight();
            light.name = path + '/@points/' + index;
            light.matrixAutoUpdate = false;
            light.matrixWorldAutoUpdate = false;
            object.add(light);
          }
          light.matrixWorld.makeTranslation(...instance.position);
          light.visible = sample.visible;
          applyLight(light, instance, light.matrixWorld);
          const authoredVisible = light.visible;
          if (this.pluginOverrides.authoredLights) light.visible = false;
          lights.push([light, instance, authoredVisible]);
        }
      } else if (sample.light && isAuthoredLight(object)) {
        applyLight(object, sample.light, object.matrix);
        const authoredVisible = object.visible;
        if (this.pluginOverrides.authoredLights) object.visible = false;
        lights.push([object, sample.light, authoredVisible]);
      }
    }
    for (const [path, entry] of this.entries) {
      if (!seen.has(path)) {
        disposeEntry(entry);
        this.entries.delete(path);
      }
    }
    this.lights = lights;
    if (this.projectors) {
      const roots = snapshot.objects.flatMap(sample => sample.kind === 'geo' ? [this.entries.get(sample.path).object] : []);
      this.projectors.apply(snapshot, this.scene, roots);
    }
    this.refitShadows();
  }

  /** Includes an externally managed scene object in scene and shadow bounds. */
  addBoundsObject(object: Object3D): () => void {
    this.boundsObjects.add(object);
    return () => { this.boundsObjects.delete(object); };
  }

  refitShadows(): void {
    const sunShadow = this.shadows && this.world.group.visible && this.world.sun.visible;
    const bounds = sunShadow || (this.shadows && this.lights.some(([light, sample]) => light.visible && sample.shadow?.enabled))
      ? this.bounds() : undefined;
    if (sunShadow && bounds) this.world.fitShadow(bounds);
    const sphere = bounds && !bounds.isEmpty() ? bounds.getBoundingSphere(new Sphere()) : undefined;
    for (const [light, sample] of this.lights) applyLightShadow(light, sample, sphere, this.shadows, this.shadowMapSize);
  }

  /** World-space bounds of the visible meshes, which the sun's shadow camera covers. */
  bounds(): Box3 {
    const box = new Box3();
    for (const { object, type } of this.entries.values()) {
      if (type !== 'beam' && object.visible && (object instanceof Mesh || object instanceof Group)) box.expandByObject(object);
    }
    for (const object of this.boundsObjects) {
      if (object.visible && object.parent) box.expandByObject(object);
    }
    return box;
  }

  dispose(): void {
    this.projectors?.dispose();
    for (const entry of this.entries.values()) disposeEntry(entry);
    this.entries.clear();
    this.cameraPaths = [];
    this.haze.apply(this.scene);
    this.boundsObjects.clear();
    this.lights = [];
    this.world.clearEnvironment(this.scene);
    this.world.dispose();
    this.textures.dispose();
  }
}
