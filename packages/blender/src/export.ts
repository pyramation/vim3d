import { isAbsolute, resolve } from 'node:path';

import { type AmbientOcclusionSettings, type CompiledScene, type DisplayTransform, type EnvironmentSettings,
  frameProjectors,   type FrameSnapshot, type HazeSettings, type LightSnapshot, type ObjectSnapshot, type PathTracingSettings,
  type ProjectorSnapshot, type TextureSnapshot, type Vec3, type WorldSnapshot } from '@vim3d/core';
import { Vim3DThreeScene } from '@vim3d/threejs';
import { Box3, type BufferGeometry, Color, type InstancedMesh, type Line, type LineLoop, type LineSegments, type LOD, type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three';

/** Renderer-neutral frame description a path tracer reads; Y-up scene axes, metres, linear RGB. */
export interface RenderScene {
  readonly version: 1;
  readonly frame: number;
  readonly camera?: RenderCamera;
  readonly meshes: readonly RenderMesh[];
  /** Images the scene made itself and its meshes carry: a texture whose asset is `image:N` is the one at N. */
  readonly images?: readonly RenderImage[];
  readonly curves?: readonly RenderCurve[];
  /** Direct lights with shadows; units follow SPEC.md Lighting. */
  readonly lights: readonly RenderLight[];
  /** Environment fill irradiance for a normal n: `c0 + t × c1`, `t = (n.y + 1) / 2`. */
  readonly fill: { readonly c0: Vec3; readonly c1: Vec3 };
  readonly ambientOcclusion?: AmbientOcclusionSettings;
  /** What camera rays see behind the scene. */
  readonly background: { readonly zenith: Vec3; readonly horizon: Vec3 };
  readonly skyLighting?: boolean;
  readonly skyLightingIntensity?: number;
  readonly environment?: EnvironmentSettings & {
    readonly visible: boolean; readonly sunElevation?: number; readonly sunAzimuth?: number;
    readonly sunIntensity?: number; readonly daylight?: number;
  };
  readonly pathTracing?: PathTracingSettings;
  readonly displayTransform?: DisplayTransform;
  /** Visible light shafts (SPEC.md Beams), world space. */
  readonly beams: readonly RenderBeam[];
  readonly projectors?: readonly ProjectorSnapshot[];
  readonly haze?: HazeSettings;
}
export interface RenderBeam {
  readonly name: string;
  readonly origin: Vec3;
  readonly direction: Vec3;
  readonly length: number;
  readonly width: number;
  /** Half-angle divergence in degrees. */
  readonly spread: number;
  readonly color: Vec3;
  readonly intensity: number;
  /** Fade along the beam, used when the scene has no haze. */
  readonly haze: number;
  /** Also lights and shadows what it hits. */
  readonly light: boolean;
}
export interface RenderCamera {
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly up: Vec3;
  readonly fovy: number;
  readonly znear: number;
  readonly zfar: number;
}
export interface RenderTexture {
  /** `builtin:NAME`, a file, or `image:N` for one of the scene's own `images`. */
  readonly asset: string;
  readonly repeat: readonly [number, number];
  /** The image is see-through where its alpha is under a half. */
  readonly cutout?: true;
}
export interface RenderImage {
  readonly width: number;
  readonly height: number;
  /** RGBA bytes, row by row from the bottom, in base64. */
  readonly data: string;
}
export interface ExportRenderSceneOptions {
  /** Base directory for resolving relative external texture asset paths. */
  readonly baseDir?: string;
}
interface RenderMaterial {
  readonly color: Vec3;
  readonly opacity: number;
  readonly specular: Vec3;
  readonly shininess: number;
  readonly emission?: Vec3;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly transmission?: number;
  readonly ior?: number;
  readonly texture?: RenderTexture;
  readonly normalMap?: RenderTexture;
  readonly roughnessMap?: RenderTexture;
}
export interface RenderMaterialGroup {
  readonly start: number;
  readonly count: number;
  readonly materialIndex: number;
}
export interface RenderMesh extends RenderMaterial {
  readonly name: string;
  /** World-space xyz triples. */
  readonly positions: readonly number[];
  readonly normals?: readonly number[];
  /** Vertex UV pairs `[u0, v0, u1, v1, ...]`. */
  readonly uvs?: readonly number[];
  /** Per-vertex linear RGB triples. */
  readonly colors?: readonly number[];
  readonly indices: readonly number[];
  /** Per-group materials when a mesh uses multiple material slots (e.g. extruded walls + roof). */
  readonly materials?: readonly RenderMaterial[];
  readonly groups?: readonly RenderMaterialGroup[];
  /**
   * It is drawn in the sky (cloud): by its image alone, times `light`, as solid as the image's alpha times `opacity`,
   * thinning toward the horizon to nothing or to `horizon` (a colour and how solid), seen by the camera only. Its positions have been brought inside the camera's reach,
   * each along its own line of sight.
   */
  readonly sky?: { readonly light: Vec3; readonly opacity: number; readonly horizon?: readonly [number, number, number, number] };
  /**
   * It is drawn once at each of these places and nowhere else: 16 numbers a place, a matrix a column at a time,
   * that takes the mesh's positions to where that one stands.
   */
  readonly instances?: readonly number[];
}
export interface RenderCurve extends RenderMaterial {
  readonly name: string;
  /** Bevel radius in metres. */
  readonly radius: number;
  /** World-space polylines. The closing segment of a cyclic spline is implicit. */
  readonly splines: readonly { readonly points: readonly Vec3[]; readonly cyclic: boolean }[];
}
export interface RenderLight {
  readonly name: string;
  readonly kind: 'point' | 'spot' | 'directional' | 'area';
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly color: Vec3;
  readonly intensity: number;
  readonly coneAngle?: number;
  readonly penumbra?: number;
  readonly size?: readonly [number, number];
  /** Local +Y of an area light, which orients its rectangle. */
  readonly up?: Vec3;
  readonly shadow: { readonly enabled: boolean; readonly softness: number };
}

const rgb = (c: Color): Vec3 => [c.r, c.g, c.b];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t) as unknown as Vec3;
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const zero: Vec3 = [0, 0, 0];

/** Sun, sky fill and sky colours `@vim3d/threejs` derives from `world`, so offline renders match the viewer. */
export function worldLighting(world: WorldSnapshot): {
  sun?: RenderLight; sky: { readonly color: Vec3; readonly groundColor: Vec3; readonly intensity: number };
  background?: { readonly zenith: Vec3; readonly horizon: Vec3 };
} {
  const { daylight, sun } = world;
  const sky = {
    color: mix([0.16, 0.2, 0.34], [0.62, 0.74, 0.95], daylight),
    groundColor: mix([0.05, 0.05, 0.07], [0.35, 0.32, 0.28], daylight),
    intensity: (0.6 + 0.25 * daylight) * world.skyLightIntensity,
  };
  const background = world.sky ? {
    zenith: mix([0.004, 0.008, 0.03], [0.18, 0.42, 0.85], daylight),
    horizon: mix([0.02, 0.035, 0.08], [0.70, 0.82, 0.95], daylight),
  } : undefined;
  if (!world.sunLight || !sun) return { sky, ...(background && { background }) };
  const toward = new Vector3(...sun.direction).normalize();
  const above = Math.max(0, Math.min(1, (sun.elevation + 1) / 10));
  const day = sun.elevation > -2;
  if (!day) toward.set(-toward.x, Math.abs(toward.y), -toward.z);
  const color = day ? rgb(new Color(1, 0.62, 0.36).lerp(new Color(1, 0.97, 0.92), above)) : [0.55, 0.62, 0.85] as Vec3;
  const light: RenderLight = {
    name: '@world/sun', kind: 'directional', position: zero, direction: [-toward.x, -toward.y, -toward.z], color,
    intensity: (day ? 1.8 * above : 0.45) * world.sunIntensity, shadow: { enabled: true, softness: 0.53 },
  };
  return { sun: light, sky, ...(background && { background }) };
}

function axisY(object: ObjectSnapshot): Vec3 {
  const m = object.worldMatrix, y: Vec3 = [m[4], m[5], m[6]];
  const length = Math.hypot(...y) || 1;
  return [y[0] / length, y[1] / length, y[2] / length];
}

function directLight(object: ObjectSnapshot, light: LightSnapshot, name = object.path): RenderLight | undefined {
  if (light.kind === 'ambient' || light.kind === 'hemisphere') return undefined;
  return {
    name, kind: light.kind, position: light.position, direction: light.direction, color: light.color,
    intensity: light.intensity, shadow: light.shadow ?? { enabled: false, softness: 0 },
    ...(light.kind === 'spot' && { coneAngle: light.coneAngle ?? 60, penumbra: light.penumbra ?? 0 }),
    ...(light.kind === 'area' && { size: light.size ?? [1, 1], up: axisY(object) }),
  };
}

function visible(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

function resolveAsset(asset: string, baseDir?: string): string {
  if (!baseDir || asset.startsWith('builtin:') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(asset) || isAbsolute(asset)) {
    return asset;
  }
  return resolve(baseDir, asset);
}

function resolveTexture(texture: TextureSnapshot | undefined, baseDir?: string): RenderTexture | undefined {
  return texture ? { asset: resolveAsset(texture.asset, baseDir), repeat: [texture.repeat[0], texture.repeat[1]] } : undefined;
}

/** The images met so far, each once however many meshes carry it. */
interface Images { readonly list: RenderImage[]; readonly known: Map<unknown, { at: number; cutout: boolean }> }

/** An image a mesh carries, which the viewer draws from memory: named by its place in the scene's list. */
function carried(texture: unknown, images?: Images): RenderTexture | undefined {
  const { userData, image } = (texture ?? {}) as { userData?: { vim3dImage?: unknown }; image?: { data?: unknown; width?: number; height?: number } };
  if (!images || userData?.vim3dImage !== true || !image || !(image.data instanceof Uint8Array)) return undefined;
  const { data, width, height } = image;
  if (typeof width !== 'number' || typeof height !== 'number' || data.length !== width * height * 4) return undefined;
  let found = images.known.get(data);
  if (!found) {
    let cutout = false;
    for (let i = 3; i < data.length && !cutout; i += 4) cutout = data[i] < 128;
    found = { at: images.list.length, cutout };
    images.known.set(data, found);
    images.list.push({ width, height, data: Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64') });
  }
  return { asset: 'image:' + found.at, repeat: [1, 1], ...(found.cutout && { cutout: true as const }) };
}

function materialData(input: Material | Material[], snapshot: ObjectSnapshot, line = false, baseDir?: string, images?: Images): RenderMaterial {
  const material = (Array.isArray(input) ? input[0] : input) as (Material & {
    color?: Color; map?: unknown; normalMap?: unknown; roughnessMap?: unknown; roughness?: unknown; userData?: { vim3dTexture?: TextureSnapshot; vim3dRoughness?: unknown };
  }) | undefined;
  const sample = snapshot.material;
  const color = material?.color && !(line && sample) ? rgb(material.color)
    : sample ? [sample.diffuse[0], sample.diffuse[1], sample.diffuse[2]] as Vec3 : [1, 1, 1] as Vec3;
  const emission = sample?.emission;
  // A mesh that carries its own images is drawn with those, as the viewer draws it.
  const own = !line ? { texture: carried(material?.map, images), normalMap: carried(material?.normalMap, images), roughnessMap: carried(material?.roughnessMap, images) } : undefined;
  const texture = !line ? own?.texture ?? resolveTexture(material?.userData?.vim3dTexture ?? sample?.texture, baseDir) : undefined;
  const normalMap = !line ? own?.normalMap ?? (own?.texture ? undefined : resolveTexture(sample?.normalMap, baseDir)) : undefined;
  const roughnessMap = !line ? own?.roughnessMap ?? (own?.texture ? undefined : resolveTexture(sample?.roughnessMap, baseDir)) : undefined;
  return {
    color, opacity: material?.opacity ?? 1,
    specular: sample ? [sample.specular[0], sample.specular[1], sample.specular[2]] : zero,
    shininess: sample?.shininess ?? 0,
    ...(emission && { emission: [emission[0], emission[1], emission[2]] as Vec3 }),
    // A roughness image a mesh carries is the roughness, not a share of the object's own.
    ...(own?.roughnessMap ? { roughness: 1 } : material?.userData?.vim3dRoughness === true && typeof material.roughness === 'number' ? { roughness: material.roughness }
      : sample?.roughness !== undefined && { roughness: sample.roughness }),
    ...(sample?.metalness !== undefined && { metalness: sample.metalness }),
    ...(sample?.transmission !== undefined && { transmission: sample.transmission }),
    ...(sample?.ior !== undefined && { ior: sample.ior }),
    ...(texture && { texture }),
    ...(normalMap && { normalMap }),
    ...(roughnessMap && { roughnessMap }),
  };
}

function meshData(mesh: Mesh, snapshot: ObjectSnapshot, baseDir?: string, images?: Images): RenderMesh | undefined {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  if (!position || position.count < 3) return undefined;
  mesh.updateWorldMatrix(true, false);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [];
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const color = geometry.getAttribute('color');
  const v = new Vector3();
  const nm = new Vector3();
  const normalTransform = mesh.matrixWorld.clone().invert().transpose();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    positions.push(v.x, v.y, v.z);
    if (normal) {
      nm.fromBufferAttribute(normal, i).transformDirection(normalTransform);
      normals.push(nm.x, nm.y, nm.z);
    }
    if (uv) uvs.push(uv.getX(i), uv.getY(i));
    if (color) colors.push(color.getX(i), color.getY(i), color.getZ(i));
  }
  const index = geometry.getIndex();
  const indices = index ? Array.from(index.array as ArrayLike<number>) : Array.from({ length: position.count }, (_, i) => i);
  if (mesh.matrixWorld.determinant() < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  const baseName = mesh.name || snapshot.path;
  const inSky = (mesh.material as Material | undefined)?.userData?.vim3dSky === true;
  const data = { name: baseName, ...(inSky && { sky: { light: [1, 1, 1] as Vec3, opacity: typeof mesh.userData.skyOpacity === 'number' ? mesh.userData.skyOpacity : 1, ...(Array.isArray(mesh.userData.skyHorizon) && mesh.userData.skyHorizon[3] > 0 && { horizon: mesh.userData.skyHorizon as [number, number, number, number] }) } }), positions, ...(normal && { normals }), ...(uv && { uvs }), ...(color && { colors }), indices };
  if (Array.isArray(mesh.material) && geometry.groups.length > 0) {
    const slotMap = new Map<number, number>();
    const materials: RenderMaterial[] = [];
    const groups: RenderMaterialGroup[] = [];
    for (const group of geometry.groups) {
      if (group.count <= 0) continue;
      const rawIndex = group.materialIndex ?? 0;
      let compactIndex = slotMap.get(rawIndex);
      if (compactIndex === undefined) {
        compactIndex = materials.length;
        slotMap.set(rawIndex, compactIndex);
        materials.push(materialData(mesh.material[rawIndex] ?? mesh.material[0], snapshot, false, baseDir, images));
      }
      groups.push({ start: group.start, count: group.count, materialIndex: compactIndex });
    }
    if (materials.length === 1) {
      return {
        ...data,
        ...materials[0]!,
      };
    }
    if (materials.length > 1) {
      return {
        ...data,
        ...materials[0]!, materials, groups,
      };
    }
  }
  return {
    ...data,
    ...materialData(mesh.material, snapshot, false, baseDir, images),
  };
}

function curveData(line: Line, snapshot: ObjectSnapshot): RenderCurve | undefined {
  const position = line.geometry.getAttribute('position');
  if (!position) return undefined;
  line.updateWorldMatrix(true, false);
  const index = line.geometry.getIndex();
  const count = index?.count ?? position.count;
  const v = new Vector3();
  const pointAt = (i: number): Vec3 => v.fromBufferAttribute(position, index ? index.getX(i) : i)
    .applyMatrix4(line.matrixWorld).toArray();
  const samePoint = (a: Vec3, b: Vec3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const splines: { points: Vec3[]; cyclic: boolean }[] = [];
  if ((line as LineSegments).isLineSegments) {
    for (let i = 0; i + 1 < count; i += 2) {
      const a = pointAt(i), b = pointAt(i + 1);
      if (!samePoint(a, b)) splines.push({ points: [a, b], cyclic: false });
    }
  } else {
    const points: Vec3[] = [];
    const bounds = new Box3();
    for (let i = 0; i < count; i++) {
      const point = pointAt(i);
      if (points.length === 0 || !samePoint(points[points.length - 1], point)) points.push(point);
      bounds.expandByPoint(v);
    }
    const closed = points.length > 2 && v.distanceTo(new Vector3(...points[0])) <= bounds.getSize(new Vector3()).length() * 1e-7;
    if (closed) points.pop();
    if (points.length > 1) splines.push({ points, cyclic: points.length > 2 && (closed || !!(line as LineLoop).isLineLoop) });
  }
  if (!splines.length) return undefined;
  return { name: line.name || snapshot.path, radius: 0.05, splines, ...materialData(line.material, snapshot, true) };
}

function cameraOf(scene: CompiledScene, snapshot: FrameSnapshot): RenderCamera | undefined {
  const wanted = scene.view?.camera;
  const object = snapshot.cameras.find(o => o.path === wanted)
    ?? (wanted && !wanted.startsWith('/') ? snapshot.cameras.find(o => o.path.endsWith('/' + wanted)) : undefined)
    ?? snapshot.cameras[0];
  return object?.camera && { ...object.camera };
}

/** Evaluated frame to a `RenderScene`: geometry tessellated exactly as the Three.js viewer does, lights resolved per SPEC.md. */
export function toRenderScene(scene: CompiledScene, snapshot: FrameSnapshot, options: ExportRenderSceneOptions = {}): RenderScene {
  const three = new Vim3DThreeScene({ previewProjectors: false });
  try {
    three.applyFrameSnapshot(snapshot);
    three.scene.updateMatrixWorld(true);
    const seen = new Set<Object3D>();
    const meshes: RenderMesh[] = [];
    const images: Images = { list: [], known: new Map() };
    const curves: RenderCurve[] = [];
    const eye = cameraOf(scene, snapshot)?.position;
    const placed = new Map<string, { instances: number[]; back: Matrix4 }>();
    for (const object of snapshot.objects) {
      if ((object.kind !== 'geo' && object.kind !== 'curve') || !object.visible) continue;
      const root = three.getObject(object.path);
      // Of a thing with levels of detail, the one level the camera is at the distance for; the nearest with no camera.
      root?.traverse(node => {
        const { isLOD, levels } = node as LOD;
        if (!isLOD || !levels.length) return;
        node.updateWorldMatrix(true, false);
        const away = eye ? new Vector3().setFromMatrixPosition(node.matrixWorld).distanceTo(new Vector3(...eye)) : 0;
        const shown = levels.reduce((best, level, index) => (level.distance <= away && level.distance >= levels[best].distance ? index : best), 0);
        levels.forEach((level, index) => { level.object.visible = index === shown; });
      });
      root?.traverse(node => {
        if (seen.has(node) || !visible(node)) return;
        seen.add(node);
        if ((node as InstancedMesh).isInstancedMesh) {
          // One mesh drawn at many places is sent once, with where each stands.
          // The same mesh drawn by several groups (the places of one thing, grouped by distance) is still sent once.
          const many = node as InstancedMesh, key = object.path + ' ' + many.geometry.uuid + ' ' + [many.material].flat().map(one => one.uuid).join(' ');
          let sent = placed.get(key);
          if (!sent) {
            const data = meshData(many, object, options.baseDir, images);
            if (!data || many.count < 1) return;
            placed.set(key, sent = { instances: [], back: many.matrixWorld.clone().invert() });
            meshes.push({ ...data, instances: sent.instances });
          }
          many.updateWorldMatrix(true, false);
          const place = new Matrix4();
          for (let i = 0; i < many.count; i++) {
            many.getMatrixAt(i, place);
            sent.instances.push(...place.premultiply(many.matrixWorld).multiply(sent.back).elements);
          }
        } else if ((node as Mesh).isMesh) {
          const data = meshData(node as Mesh, object, options.baseDir, images);
          if (data) meshes.push(data);
        } else if ((node as Line).isLine) {
          const data = curveData(node as Line, object);
          if (data) curves.push(data);
        }
      });
    }
    let c0 = zero, c1 = zero;
    const lights: RenderLight[] = [];
    for (const object of snapshot.lights) {
      if (object.lightInstances) {
        if (!object.visible) continue;
        for (const [index, instance] of object.lightInstances.entries()) {
          if (!instance.enabled) continue;
          const direct = directLight(object, instance, object.path + '/@points/' + index);
          if (direct) lights.push(direct);
        }
        continue;
      }
      const light = object.light;
      if (!light?.enabled) continue;
      if (light.kind === 'ambient') c0 = add(c0, light.color, light.intensity);
      else if (light.kind === 'hemisphere') {
        const ground = light.groundColor ?? zero;
        c0 = add(c0, ground, light.intensity);
        c1 = add(c1, add(light.color, ground, -1), light.intensity);
      } else {
        const direct = directLight(object, light);
        if (direct) lights.push(direct);
      }
    }
    const background = scene.view?.backgroundColor ?? zero;
    let sky = { zenith: background, horizon: background };
    const worldSnapshot = snapshot.world;
    const authoredEnvironment = worldSnapshot?.environment;
    const environment = authoredEnvironment && worldSnapshot && {
      ...(authoredEnvironment.kind === 'hdr' ? {
        ...authoredEnvironment, asset: resolveAsset(authoredEnvironment.asset, options.baseDir),
      } : {
        ...authoredEnvironment, sunElevation: worldSnapshot.sun?.elevation, sunAzimuth: worldSnapshot.sun?.azimuth,
        sunIntensity: worldSnapshot.sunLight ? worldSnapshot.sunIntensity : 0, daylight: worldSnapshot.daylight,
      }),
      visible: worldSnapshot.sky,
    };
    const skyLighting = worldSnapshot?.skyLighting === true && worldSnapshot.sky;
    const skyLightingIntensity = skyLighting ? worldSnapshot.skyLightIntensity : 0;
    if (worldSnapshot) {
      const world = worldLighting(worldSnapshot);
      if (!worldSnapshot.skyLighting && !environment) {
        c0 = add(c0, world.sky.groundColor, world.sky.intensity);
        c1 = add(c1, add(world.sky.color, world.sky.groundColor, -1), world.sky.intensity);
      }
      if (world.sun && environment?.kind !== 'nishita') lights.push(world.sun);
      if (world.background) sky = world.background;
    }
    const beams: RenderBeam[] = [];
    for (const object of snapshot.objects) {
      const beam = object.beam;
      if (object.kind !== 'beam' || !beam?.enabled || !object.visible || beam.intensity <= 0 || beam.length <= 0) continue;
      beams.push({ name: object.path, origin: beam.origin, direction: beam.direction, length: beam.length, width: beam.width,
        spread: beam.spread, color: beam.color, intensity: beam.intensity, haze: beam.haze, light: beam.light });
    }
    const projectors = frameProjectors(snapshot).filter(projector => projector.brightness > 0).map(projector => ({
      ...projector, source: { ...projector.source, asset: resolveAsset(projector.source.asset, options.baseDir) },
    }));
    const camera = cameraOf(scene, snapshot);
    // What is drawn in the sky is as far away as can be: each corner is brought along its line of sight to just
    // inside the camera's reach, which leaves it where it was in the picture. With no camera there is no sky.
    const skyLight = three.scene.userData.vim3dSky as { light?: Color } | undefined;
    for (let i = meshes.length - 1; i >= 0; i--) {
      const mesh = meshes[i];
      if (!mesh.sky) continue;
      if (!camera) { meshes.splice(i, 1); continue; }
      const far = camera.zfar * 0.9, eye = camera.position, positions = [...mesh.positions];
      for (let p = 0; p < positions.length; p += 3) {
        const d = [positions[p] - eye[0], positions[p + 1] - eye[1], positions[p + 2] - eye[2]], length = Math.hypot(d[0], d[1], d[2]) || 1;
        for (let axis = 0; axis < 3; axis++) positions[p + axis] = eye[axis] + d[axis] / length * far;
      }
      meshes[i] = { ...mesh, positions, sky: { ...mesh.sky, light: skyLight?.light ? rgb(skyLight.light) : [1, 1, 1] } };
    }
    const haze = snapshot.world?.haze;
    return {
      version: 1, frame: snapshot.frame, ...(camera && { camera }), meshes, lights, fill: { c0, c1 }, beams,
      ...(projectors.length && { projectors }),
      ...(images.list.length && { images: images.list }),
      ...(curves.length && { curves }),
      ...(haze && haze.density > 0 && { haze }),
      ...(environment && { environment }),
      ...(snapshot.pathTracing && { pathTracing: snapshot.pathTracing }),
      ...(skyLighting && { skyLighting }),
      ...(skyLightingIntensity > 0 && { skyLightingIntensity }),
      ...(snapshot.displayTransform && { displayTransform: snapshot.displayTransform }),
      ...(snapshot.ambientOcclusion?.enabled && { ambientOcclusion: snapshot.ambientOcclusion }), background: sky,
    };
  } finally {
    three.dispose();
  }
}
