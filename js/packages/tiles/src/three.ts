import {
  type BufferGeometry, type Camera, Frustum, Group, type Material, Matrix4,
  type Object3D, type Scene, type Texture, Vector2, Vector3,
} from 'three';

import { type LoadedTile, TileLoader, type TileLoaderOptions } from './loader.js';
import type { TileOrigin } from './manifest.js';
import type { FrustumPlane } from './view.js';

export interface ThreeTilePlayer {
  readonly adapter: {
    readonly scene: Scene;
    addBoundsObject(object: Group): () => void;
    refitShadows(): void;
  };
  readonly renderer: { getSize?: (target: Vector2) => Vector2 };
  getRenderCamera(): Camera | undefined;
  addRenderHook(hook: { beforeRender(): void; dispose(): void }): () => void;
  redraw(): void;
}

export interface ThreeTilesOptions<T> extends Omit<TileLoaderOptions<T>, 'onChange' | 'onEvict' | 'onDispose'> {
  /** The attachment owns the returned group's geometry and materials. */
  readonly createGroup: (entry: LoadedTile<T>, origin: TileOrigin) => Group;
  readonly maxScreenSpaceError?: number;
  readonly getViewportHeight?: () => number;
  readonly signal?: AbortSignal;
}

export interface ThreeTilesAttachment<T> {
  readonly loader: TileLoader<T>;
  dispose(): void;
}

type TileObject = Object3D & {
  geometry?: BufferGeometry;
  material?: Material | Material[];
  isSprite?: boolean;
  isBatchedMesh?: boolean;
  isInstancedMesh?: boolean;
  dispose?(): void;
};

type TileResource = BufferGeometry | Material | Texture;

function visitResources(object: TileObject, visit: (resource: TileResource) => void): void {
  // Sprites share a Three.js-owned quad.
  if (object.geometry && !object.isSprite) visit(object.geometry);
  if (!object.material) return;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
    visit(material);
    for (const value of Object.values(material)) {
      if (value?.isTexture === true) visit(value);
    }
  }
}

function disposeGroup(group: Group, remaining: Iterable<Group>, pending: Set<TileObject>): void {
  group.removeFromParent();
  const liveResources = new Set<TileResource>();
  for (const live of remaining) live.traverse(object => visitResources(object, resource => liveResources.add(resource)));
  const resources = new Set<TileResource>();
  group.traverse(object => {
    const tileObject = object as TileObject;
    if (typeof tileObject.dispose === 'function') pending.add(tileObject);
    visitResources(tileObject, resource => resources.add(resource));
  });
  const ready: TileObject[] = [];
  const retained = new Set(liveResources);
  for (const object of pending) {
    const references: TileResource[] = [];
    visitResources(object, resource => references.push(resource));
    // Object-specific disposers (e.g. HTMLMesh) may release their own resources.
    if (references.some(resource => liveResources.has(resource) &&
        !(object.isInstancedMesh || (object.isBatchedMesh && resource !== object.geometry)))) {
      for (const resource of references) retained.add(resource);
    } else {
      pending.delete(object);
      ready.push(object);
      for (const resource of references) resources.add(resource);
    }
  }
  const released = new Set<TileResource>();
  const listeners = new Map<TileResource, () => void>();
  for (const resource of resources) {
    const listener = () => { released.add(resource); };
    resource.addEventListener('dispose', listener);
    listeners.set(resource, listener);
  }
  try {
    for (const object of ready) object.dispose!();
    for (const resource of resources) {
      if (!('isTexture' in resource) && !retained.has(resource) && !released.has(resource)) resource.dispose();
    }
  } finally {
    for (const [resource, listener] of listeners) resource.removeEventListener('dispose', listener);
  }
}

/** Streams tiles into a Vim3DPlayer without adding Three.js to the main tiles entry. */
export async function attachThreeTiles<T>(
  player: ThreeTilePlayer, manifestUrl: string | URL, options: ThreeTilesOptions<T>,
): Promise<ThreeTilesAttachment<T>> {
  const maxScreenSpaceError = options.maxScreenSpaceError ?? 16;
  if (!Number.isFinite(maxScreenSpaceError) || maxScreenSpaceError < 0) {
    throw new RangeError('maxScreenSpaceError must be finite and nonnegative');
  }
  const root = new Group();
  root.name = '@tiles';
  const groups = new Map<LoadedTile<T>, Group>();
  const pendingDisposal = new Set<TileObject>();
  let disposed = false;
  let redrawQueued = false;
  const loader: TileLoader<T> = await TileLoader.open(manifestUrl, {
    ...options,
    onChange: entries => {
      const visible = new Set<Group>();
      for (const entry of entries) {
        let group = groups.get(entry);
        if (!group) {
          try {
            group = options.createGroup(entry, loader.manifest.origin);
            groups.set(entry, group);
          } catch (error) {
            options.onError?.(error, entry.tile);
            continue;
          }
        }
        visible.add(group);
        if (group.parent !== root) root.add(group);
      }
      for (const child of [...root.children]) {
        if (!visible.has(child as Group)) root.remove(child);
      }
      player.adapter.refitShadows();
      if (!redrawQueued) {
        redrawQueued = true;
        queueMicrotask(() => {
          redrawQueued = false;
          if (!disposed) player.redraw();
        });
      }
    },
    onEvict: entry => {
      const group = groups.get(entry);
      if (!group) return;
      groups.delete(entry);
      disposeGroup(group, groups.values(), pendingDisposal);
    },
    onDispose: () => detach(true),
  });

  const size = new Vector2();
  const viewProjection = new Matrix4();
  const lastProjection = new Matrix4();
  const lastWorld = new Matrix4();
  const frustum = new Frustum();
  let lastCamera: Camera | undefined;
  let lastHeight: number;
  const beforeRender = () => {
    const camera = player.getRenderCamera();
    const height = options.getViewportHeight?.() ?? player.renderer.getSize?.(size).y;
    const perspective = camera && 'isPerspectiveCamera' in camera && camera.isPerspectiveCamera === true;
    const orthographic = camera && 'isOrthographicCamera' in camera && camera.isOrthographicCamera === true;
    if (!camera?.isCamera || !(perspective || orthographic) ||
        !Number.isFinite(height) || height <= 0) {
      if (lastCamera) loader.updateView(undefined);
      lastCamera = undefined;
      return;
    }
    camera.updateWorldMatrix(true, false);
    if (camera === lastCamera && height === lastHeight && lastProjection.equals(camera.projectionMatrix)
        && lastWorld.equals(camera.matrixWorld)) return;
    lastCamera = camera;
    lastHeight = height;
    lastProjection.copy(camera.projectionMatrix);
    lastWorld.copy(camera.matrixWorld);
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem, camera.reversedDepth);
    const pixels = height * Math.abs(camera.projectionMatrix.elements[5]) * 0.5;
    loader.updateView({
      frustum: frustum.planes.map(({ normal: { x, y, z }, constant }): FrustumPlane => [x, y, z, constant]),
      projection: perspective
        ? { type: 'perspective', position: new Vector3().setFromMatrixPosition(camera.matrixWorld).toArray(), pixelsPerMetreAtUnitDistance: pixels }
        : { type: 'orthographic', pixelsPerMetre: pixels },
      maxScreenSpaceError,
    });
  };

  let removeHook: (() => void) | undefined;
  let removeBounds: (() => void) | undefined;
  const detach = (redraw: boolean) => {
    if (disposed) return;
    disposed = true;
    removeHook?.();
    removeBounds?.();
    root.removeFromParent();
    loader.dispose();
    if (redraw) {
      player.adapter.refitShadows();
      player.redraw();
    }
  };
  try {
    removeHook = player.addRenderHook({ beforeRender, dispose: () => detach(false) });
    player.adapter.scene.add(root);
    removeBounds = player.adapter.addBoundsObject(root);
    player.redraw();
  } catch (error) {
    detach(false);
    throw error;
  }
  return { loader, dispose: () => detach(true) };
}
