import {
  BoxGeometry, BufferGeometry, CircleGeometry, Color, DataTexture, DoubleSide, Group, InstancedMesh, Line, LineBasicMaterial, LinearFilter,
  LinearMipmapLinearFilter, LineSegments, LOD, type Material, Matrix4, Mesh,
  type MeshPhongMaterial, type MeshPhysicalMaterial, Object3D,
  PlaneGeometry, Points, PointsMaterial, ShaderMaterial,
  Float32BufferAttribute, RingGeometry, ShapeUtils, SphereGeometry, RepeatWrapping, SRGBColorSpace, Vector2, Vector3, Vector4,
} from 'three';

import { architecturalPositions, type GeometrySnapshot } from '@vim3d/core';
import { subtractMeshes } from './difference.js';
import { type OpeningLayout, planOpenings } from './openings.js';

export function isLine(primitive: string): boolean {
  return primitive === 'curve' || primitive === 'ellipse' || primitive === 'circle';
}

const segments = (value: number, minimum: number) => Math.min(256, Math.max(minimum, Math.floor(value)));

function grid(args: readonly number[]): PlaneGeometry {
  const [a, b, spacing = 10, x = 0, z = 0] = args;
  if (!args.length) return new PlaneGeometry(200, 200);
  if (args.length === 2) return new PlaneGeometry(a, b);
  const cellsX = Math.max(0, Math.trunc(a) - 1);
  const cellsZ = Math.max(0, Math.trunc(b ?? a) - 1);
  const width = cellsX * spacing, depth = cellsZ * spacing;
  return new PlaneGeometry(width, depth, segments(cellsX, 1), segments(cellsZ, 1))
    .rotateX(-Math.PI / 2).translate(x + width / 2, 0, z + depth / 2);
}

function ellipse(primitive: string, args: readonly number[]): BufferGeometry {
  const face = primitive.endsWith('Face');
  const circle = primitive.startsWith('circle');
  const defaultRadii = circle ? [10, 10] : face ? [20, 10] : [10, 15];
  const countOnly = args.length === 1 && primitive === 'ellipseFace';
  const x = countOnly ? defaultRadii[0] : args[0] ?? defaultRadii[0];
  const y = countOnly || !args.length ? defaultRadii[1]
    : primitive === 'circle' && args.length === 2 ? x : args[1] ?? x;
  const count = segments(countOnly ? args[0]
    : primitive === 'circle' && args.length === 2 ? args[1] : args[2] ?? 32, 3);
  if (face) return new CircleGeometry(1, count).scale(x, y, 1);
  return new BufferGeometry().setFromPoints(Array.from({ length: count + 1 }, (_, i) => {
    const angle = i / count * Math.PI * 2;
    return new Vector3(x * Math.cos(angle), y * Math.sin(angle), 0);
  }));
}

export function createGeometry({ primitive, args, vertices }: GeometrySnapshot): BufferGeometry {
  switch (primitive) {
    case 'gable': case 'hip': case 'baywindow': return architecture(primitive, args);
    case 'curve': return new BufferGeometry().setFromPoints((vertices ?? []).map(point => new Vector3(...point)));
    case 'cube': return new BoxGeometry(10, 10, 10).translate(5, 5, 5);
    case 'grid': return grid(args);
    case 'sphere': {
      const [width = 10, height = width, detail = 32] = args;
      return new SphereGeometry(1, segments(detail, 3), segments(detail / 2, 2)).scale(width, height, width);
    }
    case 'ellipse': case 'ellipseFace': case 'circle': case 'circleFace': return ellipse(primitive, args);
    case 'ring': {
      const [x = 10, b, detail = 32, width] = args;
      const y = args.length >= 3 ? b : x;
      const halfWidth = width === undefined ? 0.5 : width / 0.5;
      const geometry = new RingGeometry(1, 2, segments(args.length === 2 ? b : detail, 3));
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i), py = positions.getY(i);
        const radius = Math.hypot(px, py);
        const side = radius < 1.5 ? -1 : 1;
        positions.setXY(i, px / radius * (x + side * halfWidth), py / radius * (y + side * halfWidth));
      }
      return geometry;
    }
    default: throw new Error('Unsupported Vim3D geometry: ' + primitive);
  }
}

function architecture(primitive: 'gable' | 'hip' | 'baywindow', args: readonly number[]): BufferGeometry {
  return createMeshGeometry(architecturalPositions(primitive, args));
}

function numbers(value: unknown, count: number): value is number[] {
  return Array.isArray(value) && value.length === count && Array.from(value).every(Number.isFinite);
}

/** Metres per texture tile on extruded walls and roofs. */
export const EXTRUDE_TILE = 4;

const imageTextures = new WeakMap<object, DataTexture>();
const imageMaterials = new WeakMap<object, WeakMap<Material, Material>>();

const isImage = (image: unknown): image is { width: number; height: number; pixels: number[]; repeat?: unknown } => {
  if (image === null || typeof image !== 'object') return false;
  const { width, height, pixels } = image as Record<string, unknown>;
  return typeof width === 'number' && typeof height === 'number' && Array.isArray(pixels) && pixels.length === width * height * 4;
};
/** The texture of an image a mesh carries: colours, or with `data` numbers (relief, roughness) that are not colours. */
function imageTexture(image: { width: number; height: number; pixels: number[]; repeat?: unknown }, data = false): DataTexture {
  let texture = imageTextures.get(image);
  if (!texture) {
    texture = new DataTexture(Uint8Array.from(image.pixels), image.width, image.height);
    if (!data) texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    if (image.repeat === true) texture.wrapS = texture.wrapT = RepeatWrapping;
    // Marked, so that an exporter can tell an image the scene made from a texture loaded by name.
    texture.userData.vim3dImage = true;
    texture.needsUpdate = true;
    imageTextures.set(image, texture);
  }
  return texture;
}

/**
 * A mesh can carry an image made by the scene itself (`{ width, height, pixels }`, RGBA bytes): its colours, and where
 * it is see-through. The image multiplies the mesh's colours; both faces are drawn. With it can come `normalImage`
 * (its relief) and `roughnessImage`, laid the same way, or `roughness`, one number for the whole mesh.
 */
function withImage<T extends Material>(material: T, part: unknown): T {
  const { image, normalImage, roughnessImage, roughness } = (part ?? {}) as Record<string, unknown>;
  if (!isImage(image)) return material;
  let made = imageMaterials.get(image);
  if (!made) imageMaterials.set(image, made = new WeakMap());
  let own = made.get(material);
  if (!own) {
    own = material.clone();
    (own as Material & { map: DataTexture | null }).map = imageTexture(image);
    if (isImage(normalImage) && 'normalMap' in own) (own as Material & { normalMap: DataTexture | null }).normalMap = imageTexture(normalImage, true);
    if (isImage(roughnessImage) && 'roughnessMap' in own) {
      // The image is the roughness: the material's own number only scales it.
      const rough = own as unknown as { roughnessMap: DataTexture | null; roughness: number };
      rough.roughnessMap = imageTexture(roughnessImage, true);
      rough.roughness = 1;
    } else if (typeof roughness === 'number' && 'roughness' in own) {
      // Or one roughness for the whole of it, in place of the object's: water says how sharply it mirrors.
      (own as unknown as { roughness: number }).roughness = Math.min(1, Math.max(0, roughness));
      own.userData.vim3dRoughness = true;
    }
    own.alphaTest = 0.5;
    own.side = DoubleSide;
    made.set(material, own);
  }
  return own as T;
}

const skyVertex = /* glsl */`
varying vec2 vUv;
varying vec3 vDirection;
void main() {
  vUv = uv;
  vDirection = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
  if (isOrthographic) {
    // A plan or an elevation has no sky.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Where it is from the camera, and as far back as anything can be: whatever else is drawn is in front of it.
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * vDirection, 1.0);
  gl_Position = vec4(clip.xy, clip.w * 0.99998, clip.w);
}`;
const skyFragment = /* glsl */`
uniform sampler2D map;
uniform vec3 light;
uniform float opacity;
uniform vec4 horizon;
uniform bool transformSky;
varying vec2 vUv;
varying vec3 vDirection;
void main() {
  vec4 cloud = texture2D(map, vUv);
  // It thins away toward the horizon, as cloud seen through more and more air does.
  float fade = smoothstep(0.015, 0.16, abs(normalize(vDirection).y));
  // To nothing, or to what the mesh says it is at the horizon: one colour, as solid as its fourth number.
  float near = cloud.a * fade, far = horizon.a * (1.0 - fade), solid = near + far;
  gl_FragColor = vec4((cloud.rgb * near + horizon.rgb * far) / max(solid, 1e-5) * light, solid * opacity);
  if (transformSky) {
    gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(2.2));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;
const skyMaterials = new WeakMap<object, ShaderMaterial>();
/** What a mesh in the sky is at the horizon: a colour and how solid, each from 0 to 1. Nothing where it does not say. */
const skyHorizon = (value: Record<string, unknown>): [number, number, number, number] => {
  const { horizon } = value;
  return Array.isArray(horizon) && horizon.length === 4 && horizon.every(part => typeof part === 'number' && part >= 0 && part <= 1)
    ? horizon as [number, number, number, number] : [0, 0, 0, 0];
};
/** What the sky is lit by, which the scene keeps up to date for whatever is drawn in it. */
export interface SkyLight { readonly light: Color; transform: boolean }

/**
 * A mesh marked `sky` is drawn in the sky: where it is from the camera but behind everything else, by its image
 * alone (its colours, and its alpha as how much of it is there), lit by the time of day, casting no shadow. Toward
 * the horizon its image thins away: to nothing, or to its `horizon`, a colour and how solid.
 */
function skyMesh(value: Record<string, unknown>, geometry: BufferGeometry): Mesh {
  const image = value.image as { width: number; height: number; pixels: number[]; repeat?: unknown };
  let material = skyMaterials.get(image);
  if (!material) {
    // Its bytes are drawn as they are: the sky's own colours are written the same way.
    const map = new DataTexture(Uint8Array.from(image.pixels), image.width, image.height);
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    if (image.repeat === true) map.wrapS = map.wrapT = RepeatWrapping;
    map.userData.vim3dImage = true;
    map.needsUpdate = true;
    material = new ShaderMaterial({
      vertexShader: skyVertex, fragmentShader: skyFragment, transparent: true, depthWrite: false, side: DoubleSide, fog: false,
      uniforms: { map: { value: map }, light: { value: new Color(1, 1, 1) }, opacity: { value: 1 }, horizon: { value: new Vector4() }, transformSky: { value: false } },
    });
    (material as ShaderMaterial & { map: DataTexture }).map = map;
    material.userData.vim3dSky = true;
    skyMaterials.set(image, material);
  }
  const mesh = new Mesh(geometry, material);
  const opacity = typeof value.opacity === 'number' ? value.opacity : 1, horizon = skyHorizon(value);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1e9;
  mesh.onBeforeRender = (_renderer, scene) => {
    const sky = scene.userData.vim3dSky as SkyLight | undefined, uniforms = (mesh.material as ShaderMaterial).uniforms;
    uniforms.opacity.value = opacity;
    uniforms.horizon.value.set(...horizon);
    uniforms.transformSky.value = sky?.transform === true;
    if (sky) uniforms.light.value.copy(sky.light);
    else uniforms.light.value.setRGB(1, 1, 1);
  };
  return mesh;
}

const sameNumbers = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((value, i) => Array.isArray(value) ? sameNumbers(value, b[i]) : value === b[i]);
};

function addWalls(positions: number[], uvs: number[], points: Vector2[], base: number, top: number): void {
  const v0 = base / EXTRUDE_TILE, v1 = top / EXTRUDE_TILE;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const u1 = Math.max(1, Math.round(a.distanceTo(b) / EXTRUDE_TILE));
    positions.push(a.x, base, a.y, b.x, top, b.y, b.x, base, b.y, a.x, base, a.y, a.x, top, a.y, b.x, top, b.y);
    uvs.push(0, v0, u1, v1, u1, v0, 0, v0, 0, v1, u1, v1);
  }
}

function addHorizontal(positions: number[], uvs: number[], y: number, ...points: Vector2[]): void {
  for (const p of points) {
    positions.push(p.x, y, p.y);
    uvs.push(p.x / EXTRUDE_TILE, -p.y / EXTRUDE_TILE);
  }
}

function addCap(positions: number[], uvs: number[], points: Vector2[], triangles: number[][], y: number, bottom = false): void {
  for (const [i, j, k] of triangles) {
    addHorizontal(positions, uvs, y, points[i], points[bottom ? j : k], points[bottom ? k : j]);
  }
}

function extrusionBuffer(positions: number[], uvs: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** A closed extrusion of [x, z] points. Material 0 is the walls and bottom, material 1 the roof. */
export function createExtrudeGeometry(footprint: readonly (readonly number[])[], height: number, base = 0): BufferGeometry {
  const points = footprint.map(([x, z]) => new Vector2(x, z));
  if (points.length > 3 && points[0].equals(points[points.length - 1])) points.pop();
  if (ShapeUtils.isClockWise(points)) points.reverse();
  const positions: number[] = [], uvs: number[] = [];
  const top = base + height;
  addWalls(positions, uvs, points, base, top);
  const walls = positions.length / 3;
  const triangles = ShapeUtils.triangulateShape(points, []);
  addCap(positions, uvs, points, triangles, top);
  const roof = positions.length / 3 - walls;
  addCap(positions, uvs, points, triangles, base, true);
  const geometry = extrusionBuffer(positions, uvs);
  geometry.addGroup(0, walls, 0);
  geometry.addGroup(walls, roof, 1);
  geometry.addGroup(walls + roof, roof, 0);
  return geometry;
}

interface StackFloor {
  footprint: readonly (readonly number[])[];
  base: number;
  height: number;
  material?: string;
}

export type SurfaceMaterial = MeshPhongMaterial | MeshPhysicalMaterial;

function createStack(storeys: StackFloor[], roof: string | undefined, material: SurfaceMaterial,
  texture: RoofMaterial, line: LineBasicMaterial, closeBottom: boolean): Group {
  const positions: number[] = [], uvs: number[] = [], lines: number[] = [];
  const groups: { start: number; count: number; materialIndex: number }[] = [];
  const materials = [material], indices = new Map<string, number>();
  const addGroup = (start: number, asset: string | undefined) => {
    let materialIndex = asset ? indices.get(asset) : 0;
    if (asset && materialIndex === undefined) {
      materialIndex = materials.length;
      indices.set(asset, materialIndex);
      materials.push(texture(asset));
    }
    groups.push({ start, count: positions.length / 3 - start, materialIndex: materialIndex ?? 0 });
  };
  const rings = storeys.map(floor => floor.footprint.map(([x, z]) => new Vector2(x, z)));
  if (closeBottom) {
    const ring = rings[0];
    addCap(positions, uvs, ring, ShapeUtils.triangulateShape(ring, []), storeys[0].base, true);
    addGroup(0, storeys[0].material);
  }
  for (let i = 0; i < storeys.length; i++) {
    const { base, height, material: asset } = storeys[i];
    const top = base + height, ring = rings[i], next = rings[i + 1];
    const start = positions.length / 3;
    addWalls(positions, uvs, ring, base, top);
    if (next) {
      for (let j = 0; j < ring.length; j++) {
        const k = (j + 1) % ring.length;
        const a = ring[j], b = ring[k];
        if (!a.equals(next[j])) {
          addHorizontal(positions, uvs, top, a, next[k], b, a, next[j], next[k]);
        }
        lines.push(a.x, top, a.y, b.x, top, b.y);
      }
    }
    addGroup(start, asset);
    if (!next) {
      const cap = positions.length / 3;
      addCap(positions, uvs, ring, ShapeUtils.triangulateShape(ring, []), top);
      addGroup(cap, roof);
    }
  }
  const geometry = extrusionBuffer(positions, uvs);
  groups.forEach(({ start, count, materialIndex }) => geometry.addGroup(start, count, materialIndex));
  const group = new Group();
  group.add(shadowed(new Mesh(geometry, materials)));
  if (lines.length) group.add(new LineSegments(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lines, 3)), line));
  group.userData.stackAssets = [...indices.keys()];
  return group;
}

/** Planar UVs in metres (one tile per `EXTRUDE_TILE`), projected along each triangle's dominant normal axis. */
function projectUvs(positions: ArrayLike<number>): number[] {
  const uvs: number[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (let i = 0; i + 8 < positions.length; i += 9) {
    a.fromArray(positions, i); b.fromArray(positions, i + 3); c.fromArray(positions, i + 6);
    n.subVectors(b, a).cross(c.clone().sub(b));
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    for (const p of [a, b, c]) {
      if (y >= x && y >= z) uvs.push(p.x / EXTRUDE_TILE, -p.z / EXTRUDE_TILE);
      else if (x >= z) uvs.push(-Math.sign(n.x) * p.z / EXTRUDE_TILE, p.y / EXTRUDE_TILE);
      else uvs.push(Math.sign(n.z) * p.x / EXTRUDE_TILE, p.y / EXTRUDE_TILE);
    }
  }
  return uvs;
}

/**
 * An indexed or triangle-soup mesh from flat position, index, UV and normal arrays. Without `normals`, faces are
 * flat-shaded unless `smooth` (shared indexed vertices average their faces); without `uvs`, each face gets planar
 * UVs in metres, so such meshes are de-indexed to keep faces on different planes from sharing UVs.
 */
export function createMeshGeometry(positions: readonly number[], indices?: readonly number[], uvs?: readonly number[],
  normals?: readonly number[], smooth = false, colors?: readonly number[]): BufferGeometry {
  let geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (uvs) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (normals) geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  if (colors) geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  if (indices) geometry.setIndex([...indices]);
  if (indices && smooth && !normals) geometry.computeVertexNormals();
  if (indices && (!uvs || !geometry.getAttribute('normal'))) {
    const soup = geometry.toNonIndexed();
    geometry.dispose();
    geometry = soup;
  }
  if (!uvs) geometry.setAttribute('uv', new Float32BufferAttribute(projectUvs(geometry.getAttribute('position').array), 2));
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  return geometry;
}

export function disposeProceduralGeometry(root: Object3D): void {
  root.traverse(object => {
    if (object instanceof Mesh || object instanceof Line || object instanceof Points) object.geometry.dispose();
  });
  root.clear();
}

/** Roof material for an extrusion: `asset` is its `roof` texture, or undefined for an untextured roof. */
export type RoofMaterial = (asset: string | undefined) => SurfaceMaterial;

function shadowed<T extends Mesh>(mesh: T): T {
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function updateProceduralGeometry(root: Group, descriptor: unknown, material: SurfaceMaterial,
  roofMaterial: RoofMaterial, materials: { line: () => LineBasicMaterial; points: () => PointsMaterial; color: () => SurfaceMaterial }): void {
  const ancestors = new Set<object>();

  function updateChildren(group: Group, descriptors: readonly unknown[], closeStack = false): void {
    const previous = [...group.children];
    const next: Object3D[] = [];
    for (const child of descriptors) {
      const object = update(previous[next.length], child, closeStack);
      if (object) next.push(object);
    }
    if (previous.length === next.length && previous.every((object, i) => object === next[i])) return;
    group.clear();
    for (let i = 0; i < previous.length; i++) {
      if (previous[i] !== next[i]) disposeProceduralGeometry(previous[i]);
    }
    for (const object of next) group.add(object);
  }

  function update(previous: Object3D | undefined, value: unknown, closeStack = false): Object3D | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value) || ancestors.has(value)) return;
    const { kind, primitive, args, geometry, geometries, translate, rotate, scale, base, cutters, matrices, levels } = value as Record<string, unknown>;
    if (kind === 'instances') {
      // One mesh drawn at many places: `matrices` holds sixteen numbers for each place, a column at a time.
      if (!Array.isArray(matrices) || !matrices.length || matrices.length % 16 || !matrices.every(Number.isFinite)) return;
      if (Array.isArray(levels)) {
        // With levels of its own: the places are grouped by squares of ground, and each group shows the level for
        // its distance from the camera. Each level's mesh is one geometry, however many groups draw it.
        const steps = (levels as unknown[]).filter((level): level is { distance: number; geometry?: unknown } =>
          level !== null && typeof level === 'object' && Number.isFinite((level as { distance?: unknown }).distance));
        if (!steps.length) return;
        const size = (value as { cell?: unknown }).cell, cell = typeof size === 'number' && size > 0 ? size : 64;
        if (previous instanceof Group && previous.userData.primitive === 'instances-lod' && previous.userData.cell === cell
          && sameNumbers(previous.userData.key, matrices) && sameNumbers(previous.userData.distances, steps.map(step => step.distance))
          && steps.every((step, i) => previous.userData.levelsOf[i] === step.geometry)) return previous;
        ancestors.add(value);
        const meshes = steps.map(step => {
          const one = step.geometry === null || step.geometry === undefined ? undefined : update(undefined, step.geometry, closeStack);
          if (one && (!(one instanceof Mesh) || one instanceof InstancedMesh)) disposeProceduralGeometry(one);
          return one instanceof Mesh && !(one instanceof InstancedMesh) ? one : undefined;
        });
        ancestors.delete(value);
        const cells = new Map<string, number[]>(), places = matrices as number[];
        for (let i = 0; i < places.length; i += 16) {
          const key = Math.floor(places[i + 12] / cell) + ' ' + Math.floor(places[i + 14] / cell);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key)!.push(i);
        }
        const all = new Group(), matrix = new Matrix4();
        for (const members of cells.values()) {
          // A group is as far off as the middle of its places.
          const middle = [0, 0, 0];
          for (const i of members) for (let k = 0; k < 3; k++) middle[k] += places[i + 12 + k] / members.length;
          const lod = new LOD();
          lod.position.fromArray(middle);
          steps.forEach((step, level) => {
            const one = meshes[level];
            if (!one) return void lod.addLevel(new Group(), step.distance);
            const mesh = shadowed(new InstancedMesh(one.geometry as BufferGeometry, one.material as Material, members.length));
            members.forEach((i, n) => {
              matrix.fromArray(places, i);
              matrix.elements[12] -= middle[0];
              matrix.elements[13] -= middle[1];
              matrix.elements[14] -= middle[2];
              mesh.setMatrixAt(n, matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
            mesh.userData = { primitive: 'instances' };
            lod.addLevel(mesh, step.distance);
          });
          all.add(lod);
        }
        all.userData = { primitive: 'instances-lod', key: matrices, cell, distances: steps.map(step => step.distance), levelsOf: steps.map(step => step.geometry) };
        return all;
      }
      if (previous instanceof InstancedMesh && previous.userData.instancesOf === geometry && sameNumbers(previous.userData.key, matrices)) {
        // The same part at the same places: only its material is brought up to date, as a mesh's is.
        const part = geometry as { primitive?: unknown; colors?: unknown; image?: unknown } | null;
        previous.material = part?.primitive === 'mesh' && Array.isArray(part.colors) ? withImage(materials.color(), part) : material;
        return previous;
      }
      ancestors.add(value);
      const one = update(undefined, geometry, closeStack);
      ancestors.delete(value);
      if (!(one instanceof Mesh) || one instanceof InstancedMesh) {
        if (one) disposeProceduralGeometry(one);
        return;
      }
      const mesh = shadowed(new InstancedMesh(one.geometry as BufferGeometry, one.material as Material, matrices.length / 16));
      const matrix = new Matrix4();
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, matrix.fromArray(matrices as number[], i * 16));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData = { primitive: 'instances', instancesOf: geometry, key: matrices };
      return mesh;
    }
    if (kind === 'lod') {
      // The same thing at several levels of detail: each is shown from its `distance` from the camera outward.
      if (!Array.isArray(levels) || !levels.length) return;
      const steps = (levels as unknown[]).filter((level): level is { distance: number; geometry?: unknown } =>
        level !== null && typeof level === 'object' && Number.isFinite((level as { distance?: unknown }).distance));
      if (!steps.length) return;
      const lod = previous instanceof LOD ? previous : new LOD();
      const before = lod.levels.map(level => level.object);
      ancestors.add(value);
      // A level with nothing in it is an empty group, so the thing is not drawn from that distance.
      const next = steps.map((step, i) => update(before[i], step.geometry, closeStack) ?? (before[i] instanceof Group && !before[i].children.length ? before[i] : new Group()));
      ancestors.delete(value);
      if (before.length !== next.length || next.some((object, i) => object !== before[i] || lod.levels[i].distance !== steps[i].distance)) {
        for (const object of before) {
          lod.remove(object);
          if (!next.includes(object)) disposeProceduralGeometry(object);
        }
        lod.levels.length = 0;
        next.forEach((object, i) => lod.addLevel(object, steps[i].distance));
      }
      return lod;
    }
    if (primitive === 'box' && numbers(args, 3)) {
      const [width, height, depth] = args;
      if (previous instanceof Mesh && previous.geometry instanceof BoxGeometry) {
        const p = previous.geometry.parameters;
        if (p.width === width && p.height === height && p.depth === depth) {
          previous.material = material;
          return previous;
        }
      }
      return shadowed(new Mesh(new BoxGeometry(width, height, depth), material));
    }
    if (primitive === 'sphere' && numbers(args, 3)) {
      const [radius, , detail] = args;
      const widthSegments = segments(detail, 3), heightSegments = segments(detail / 2, 2);
      if (previous instanceof Mesh && previous.geometry instanceof SphereGeometry) {
        const p = previous.geometry.parameters;
        if (p.radius === radius && p.widthSegments === widthSegments && p.heightSegments === heightSegments) {
          previous.material = material;
          return previous;
        }
      }
      return shadowed(new Mesh(new SphereGeometry(radius, widthSegments, heightSegments), material));
    }
    if ((primitive === 'gable' || primitive === 'hip' || primitive === 'baywindow') && numbers(args, 4)) {
      if (previous instanceof Mesh && previous.userData.primitive === primitive
          && sameNumbers(previous.userData.key, args)) {
        previous.material = material;
        return previous;
      }
      const mesh = shadowed(new Mesh(architecture(primitive, args), material));
      mesh.userData = { primitive, key: [...args] };
      return mesh;
    }
    if (primitive === 'curve' || primitive === 'points') {
      const { vertices } = value as Record<string, unknown>;
      if (!Array.isArray(vertices) || !vertices.length || !vertices.every(vertex => numbers(vertex, 3))) return;
      if ((previous instanceof Line || previous instanceof Points) && previous.userData.primitive === primitive &&
          sameNumbers(previous.userData.key, vertices)) {
        previous.material = primitive === 'curve' ? materials.line() : materials.points();
        return previous;
      }
      const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices.flat(), 3));
      const object = primitive === 'curve' ? new Line(geometry, materials.line()) : new Points(geometry, materials.points());
      object.userData = { primitive, key: vertices };
      return object;
    }
    if (primitive === 'stack') {
      const { storeys, roof } = value as { storeys?: StackFloor[]; roof?: string };
      if (!Array.isArray(storeys) || !storeys.length || !storeys.every(floor => floor && Array.isArray(floor.footprint)
          && floor.footprint.length >= 3 && floor.footprint.length === storeys[0].footprint.length &&
          floor.footprint.every(point => numbers(point, 2)) && Number.isFinite(floor.base) && Number.isFinite(floor.height))) return;
      const key = [roof, ...storeys.map(floor => [floor.footprint, floor.base, floor.height, floor.material])];
      if (previous instanceof Group && previous.userData.primitive === primitive &&
          sameNumbers(previous.userData.key, key)) {
        const lineMaterial = materials.line();
        const assets = (previous.userData.stackAssets as string[] | undefined) ?? [];
        const stackMaterials = [material, ...assets.map(asset => roofMaterial(asset))];
        for (const child of previous.children) {
          if (child instanceof Mesh) child.material = stackMaterials;
          else if (child instanceof LineSegments) child.material = lineMaterial;
        }
        return previous;
      }
      const group = createStack(storeys, roof, material, roofMaterial, materials.line(), closeStack);
      group.userData = { ...group.userData, primitive, key };
      return group;
    }
    if (primitive === 'extrude' || primitive === 'mesh') {
      const { footprint, height, positions, indices, uvs, normals, smooth, roof, colors, image } = value as Record<string, unknown>;
      const key = primitive === 'extrude' ? [footprint, height, base] : [positions, indices, uvs, normals, colors, image];
      const inSky = primitive === 'mesh' && (value as Record<string, unknown>).sky === true && isImage(image);
      const flags = primitive === 'extrude' ? (typeof roof === 'string' ? roof : '') : inSky ? 'sky ' + (value as Record<string, unknown>).opacity + ' ' + skyHorizon(value as Record<string, unknown>) : smooth === true;
      if (previous instanceof Mesh && previous.userData.primitive === primitive && previous.userData.flags === flags
          && sameNumbers(previous.userData.key, key)) {
        if (inSky) return previous;
        previous.material = primitive === 'extrude'
          ? [material, roofMaterial(typeof roof === 'string' ? roof : undefined)]
          : (Array.isArray(colors) ? withImage(materials.color(), value) : material);
        return previous;
      }
      if (primitive === 'extrude' && Array.isArray(footprint) && typeof height === 'number') {
        const mesh = shadowed(new Mesh(createExtrudeGeometry(footprint, height, typeof base === 'number' ? base : 0),
          [material, roofMaterial(typeof roof === 'string' ? roof : undefined)]));
        mesh.userData = { primitive, key, flags };
        return mesh;
      }
      if (inSky && Array.isArray(positions)) {
        const mesh = skyMesh(value as Record<string, unknown>, createMeshGeometry(positions, Array.isArray(indices) ? indices : undefined, Array.isArray(uvs) ? uvs : undefined));
        mesh.userData = { primitive, key, flags, skyOpacity: typeof (value as Record<string, unknown>).opacity === 'number' ? (value as Record<string, unknown>).opacity : 1, skyHorizon: skyHorizon(value as Record<string, unknown>) };
        return mesh;
      }
      if (primitive === 'mesh' && Array.isArray(positions)) {
        const vertexColors = Array.isArray(colors) ? colors : undefined;
        const mesh = shadowed(new Mesh(createMeshGeometry(positions, Array.isArray(indices) ? indices : undefined,
          Array.isArray(uvs) ? uvs : undefined, Array.isArray(normals) ? normals : undefined, smooth === true, vertexColors),
        vertexColors ? withImage(materials.color(), value) : material));
        mesh.userData = { primitive, key, flags };
        return mesh;
      }
      return;
    }
    if (kind === 'difference' || kind === 'openings') {
      const key = Object.isFrozen(value) ? JSON.stringify(value) : undefined;
      if (key !== undefined && previous instanceof Mesh && previous.userData.booleanKey === key) {
        previous.material = material;
        return previous;
      }
      const operands = new Group();
      ancestors.add(value);
      try {
        const baseObject = update(undefined, base, kind === 'openings');
        if (!baseObject) return;
        operands.add(baseObject);
        const cutterObject = update(undefined, cutters);
        if (cutterObject) operands.add(cutterObject);
        if (kind === 'difference' && !cutterObject) return;
        operands.updateMatrixWorld(true);
        const collect = (object: Object3D) => {
          const meshes: Mesh[] = [];
          object.traverse(child => { if (child instanceof Mesh) meshes.push(child); });
          return meshes;
        };
        const bases = collect(baseObject), cuts = cutterObject ? collect(cutterObject) : [];
        if (bases.length !== 1 || (kind === 'difference' && !cuts.length) ||
            [bases[0], ...cuts].some(mesh => mesh.matrixWorld.determinant() === 0)) return;
        if (kind === 'openings') {
          const layout = value as OpeningLayout;
          for (const { position, normal, depth } of planOpenings(bases[0], layout)) {
            const cutter = new Mesh(new BoxGeometry(layout.width, layout.height, depth), material);
            cutter.position.copy(position);
            cutter.rotation.y = Math.atan2(normal.x, normal.z);
            cutter.updateMatrixWorld();
            operands.add(cutter);
            cuts.push(cutter);
          }
        }
        const mesh = shadowed(new Mesh(subtractMeshes(bases[0], cuts, material), material));
        mesh.userData.booleanKey = key;
        return mesh;
      } finally {
        ancestors.delete(value);
        disposeProceduralGeometry(operands);
      }
    }
    const transform = kind === 'transform' && numbers(translate, 3) && numbers(scale, 3)
      && (rotate === undefined || numbers(rotate, 3));
    const merge = kind === 'merge' && Array.isArray(geometries);
    if (!transform && !merge) return;
    const group = previous instanceof Group && previous.userData.primitive !== 'stack' ? previous : new Group();
    if (transform) {
      group.position.fromArray(translate);
      const [rx, ry, rz] = (rotate ?? [0, 0, 0]) as number[];
      group.rotation.set(rx * Math.PI / 180, ry * Math.PI / 180, rz * Math.PI / 180, 'XYZ');
      group.scale.fromArray(scale);
    } else {
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      group.scale.setScalar(1);
    }
    ancestors.add(value);
    updateChildren(group, transform ? [geometry] : geometries as unknown[], closeStack);
    ancestors.delete(value);
    return group;
  }

  updateChildren(root, [descriptor]);
}
