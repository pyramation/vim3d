import {
  BufferGeometry, DirectionalLight, DoubleSide, Group, Line, LineBasicMaterial,
  Mesh, MeshPhongMaterial, Object3D, PerspectiveCamera, PointLight, Scene, SpotLight,
} from 'three';
import type { FrameSnapshot, GeometrySnapshot, MaterialSnapshot, ObjectSnapshot } from '@vim3d/core';
import { createGeometry, isLine } from './geometry.js';

type Surface = Mesh<BufferGeometry, MeshPhongMaterial> | Line<BufferGeometry, LineBasicMaterial>;
type Light = PointLight | SpotLight | DirectionalLight;
type RenderObject = Surface | Light | Group | PerspectiveCamera;
interface Entry {
  object: RenderObject;
  type: string;
  geometry?: GeometrySnapshot;
}

class SnapshotCamera extends PerspectiveCamera {
  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  override updateWorldMatrix(updateParents: boolean, updateChildren: boolean, force?: boolean): void {
    super.updateWorldMatrix(updateParents, updateChildren, force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
}

function renderType(snapshot: ObjectSnapshot): string {
  if (snapshot.camera) return 'camera';
  if (snapshot.light) return snapshot.light.kind;
  if (!snapshot.geometry) return 'group';
  return isLine(snapshot.geometry.primitive) ? 'line' : 'mesh';
}

function createObject(type: string, geometry?: GeometrySnapshot): RenderObject {
  switch (type) {
    case 'camera': return new SnapshotCamera();
    case 'point': return new PointLight();
    case 'spot': return new SpotLight();
    case 'directional': return new DirectionalLight();
    case 'line': return new Line(createGeometry(geometry), new LineBasicMaterial());
    case 'mesh': return new Mesh(createGeometry(geometry), new MeshPhongMaterial({ side: DoubleSide }));
    default: return new Group();
  }
}

function applyMaterial(material: MeshPhongMaterial | LineBasicMaterial, sample?: MaterialSnapshot): void {
  const [red, green, blue, alpha] = sample?.diffuse ?? [1, 1, 1, 1];
  material.color.setRGB(red, green, blue);
  material.opacity = alpha;
  material.transparent = alpha < 1;
  material.depthWrite = !material.transparent;
  if (material instanceof MeshPhongMaterial) {
    const [ar, ag, ab] = sample?.ambient ?? [0, 0, 0];
    const [sr, sg, sb] = sample?.specular ?? [0, 0, 0];
    material.emissive.setRGB(ar, ag, ab);
    material.specular.setRGB(sr, sg, sb);
    material.shininess = sample?.shininess ?? 0;
  }
}

function disposeEntry(object: RenderObject): void {
  object.removeFromParent();
  if (object instanceof Mesh || object instanceof Line) {
    object.geometry.dispose();
    object.material.dispose();
  } else if (object instanceof PointLight || object instanceof SpotLight || object instanceof DirectionalLight) {
    if (!(object instanceof PointLight)) object.target.removeFromParent();
    object.dispose();
  }
}

export class Vim3DThreeScene {
  readonly scene = new Scene();
  private readonly entries = new Map<string, Entry>();

  getObject(path: string): Object3D | undefined {
    return this.entries.get(path)?.object;
  }

  getCamera(path?: string): PerspectiveCamera | undefined {
    if (path !== undefined) {
      const object = this.getObject(path);
      return object instanceof PerspectiveCamera ? object : undefined;
    }
    for (const { object } of this.entries.values()) {
      if (object instanceof PerspectiveCamera && object.visible) return object;
    }
  }

  applyFrameSnapshot(snapshot: FrameSnapshot): void {
    const seen = new Set<string>();
    for (const sample of snapshot.objects) {
      const { path, geometry } = sample;
      seen.add(path);
      const type = renderType(sample);
      let entry = this.entries.get(path);
      if (!entry || entry.type !== type) {
        const object = createObject(type, geometry);
        if (entry) disposeEntry(entry.object);
        object.name = path;
        object.matrixAutoUpdate = false;
        object.matrixWorldAutoUpdate = false;
        this.scene.add(object);
        if (object instanceof SpotLight || object instanceof DirectionalLight) this.scene.add(object.target);
        entry = { object, type, geometry };
        this.entries.set(path, entry);
      }
      const { object } = entry;
      object.matrix.fromArray(sample.worldMatrix);
      object.matrixWorld.copy(object.matrix);
      object.matrixWorldNeedsUpdate = true;
      object.visible = sample.visible;
      if (object instanceof Mesh || object instanceof Line) {
        if (geometry !== entry.geometry) {
          const next = createGeometry(geometry);
          object.geometry.dispose();
          object.geometry = next;
          entry.geometry = geometry;
        }
        applyMaterial(object.material, sample.material);
      } else if (object instanceof PerspectiveCamera && sample.camera) {
        const { position, up, fovy, znear, zfar } = sample.camera;
        object.position.fromArray(position);
        object.up.fromArray(up);
        object.fov = fovy;
        object.near = znear;
        object.far = zfar;
        object.updateProjectionMatrix();
        object.matrixWorldInverse.copy(object.matrixWorld).invert();
      } else if (sample.light && (object instanceof PointLight ||
          object instanceof SpotLight || object instanceof DirectionalLight)) {
        const { position, direction, enabled } = sample.light;
        object.position.fromArray(position);
        object.visible = sample.visible && enabled;
        const [r, g, b] = sample.material?.diffuse ?? [1, 1, 1];
        object.color.setRGB(r, g, b);
        if (object instanceof SpotLight || object instanceof DirectionalLight) {
          object.target.position.fromArray(direction).add(object.position);
          object.target.updateMatrixWorld();
        }
      }
    }
    for (const [path, { object }] of this.entries) {
      if (!seen.has(path)) {
        disposeEntry(object);
        this.entries.delete(path);
      }
    }
  }

  dispose(): void {
    for (const { object } of this.entries.values()) disposeEntry(object);
    this.entries.clear();
  }
}
