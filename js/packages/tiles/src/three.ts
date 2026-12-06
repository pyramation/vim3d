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
  /** Return a fresh group with stable resource references; the attachment owns its geometry and materials. */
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
  morphTexture?: Texture | null;
  dispose?(): void;
};

type TileResource = BufferGeometry | Material | Texture;

function visitResources(object: TileObject, visit: (resource: TileResource) => void): void {
  // Sprites share a Three.js-owned quad.
  if (object.geometry && !object.isSprite) visit(object.geometry);
  if (object.morphTexture) visit(object.morphTexture);
  const visitTextures = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item?.isTexture === true) visit(item);
      }
    } else if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture === true) {
      visit(value as Texture);
    }
  };
  if (!object.material) return;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
    visit(material);
    for (const value of Object.values(material)) visitTextures(value);
    if ('uniforms' in material) {
      for (const uniform of Object.values(material.uniforms as Record<string, { value: unknown }>)) {
        visitTextures(uniform.value);
      }
    }
  }
}

type TileDisposer = { resources: Set<TileResource>; dispose(): void };

class TileResources {
  private readonly references = new Map<TileResource, number>();
  private readonly pending = new Set<TileDisposer>();
  private readonly unused = new Set<TileResource>();

  track(group: Group) {
    const resources = new Set<TileResource>();
    const disposers: { object: TileObject; disposer: TileDisposer }[] = [];
    group.traverse(node => {
      const object = node as TileObject;
      const owned = new Set<TileResource>();
      visitResources(object, resource => {
        resources.add(resource);
        // Three.js batches and instances don't dispose their external materials.
        if (object.isBatchedMesh ? resource === object.geometry
          : object.isInstancedMesh ? resource === object.morphTexture : true) owned.add(resource);
      });
      if (typeof object.dispose === 'function') {
        disposers.push({ object, disposer: { resources: owned, dispose: object.dispose.bind(object) } });
      }
    });
    for (const resource of resources) {
      this.references.set(resource, (this.references.get(resource) ?? 0) + 1);
      this.unused.delete(resource);
    }
    return () => {
      for (const resource of resources) {
        const count = this.references.get(resource)!;
        if (count > 1) this.references.set(resource, count - 1);
        else {
          this.references.delete(resource);
          if (!('isTexture' in resource)) this.unused.add(resource);
        }
      }
      for (const { object, disposer } of disposers) {
        if ([...disposer.resources].some(resource => this.references.has(resource))) object.removeFromParent();
        this.pending.add(disposer);
      }
      this.flush();
    };
  }

  private flush(): void {
    const ready: TileDisposer[] = [];
    const held = new Set<TileResource>();
    for (const disposer of this.pending) {
      if ([...disposer.resources].some(resource => this.references.has(resource))) {
        for (const resource of disposer.resources) held.add(resource);
      } else {
        ready.push(disposer);
      }
    }
    for (const disposer of ready) {
      this.pending.delete(disposer);
      const listeners = [...disposer.resources].map(resource => {
        const onDispose = () => { this.unused.delete(resource); };
        resource.addEventListener('dispose', onDispose);
        return () => resource.removeEventListener('dispose', onDispose);
      });
      try {
        disposer.dispose();
      } finally {
        for (const remove of listeners) remove();
      }
    }
    for (const resource of this.unused) {
      if (!held.has(resource)) {
        this.unused.delete(resource);
        resource.dispose();
      }
    }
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
  const groups = new Map<LoadedTile<T>, { group: Group; release(): void }>();
  const resources = new TileResources();
  let disposed = false;
  let redrawQueued = false;
  const loader: TileLoader<T> = await TileLoader.open(manifestUrl, {
    ...options,
    onChange: entries => {
      const visible = new Set<Group>();
      for (const entry of entries) {
        let tracked = groups.get(entry);
        if (!tracked) {
          try {
            const group = options.createGroup(entry, loader.manifest.origin);
            tracked = { group, release: resources.track(group) };
            groups.set(entry, tracked);
          } catch (error) {
            options.onError?.(error, entry.tile);
            continue;
          }
        }
        const { group } = tracked;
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
      const tracked = groups.get(entry);
      if (!tracked) return;
      groups.delete(entry);
      tracked.group.removeFromParent();
      tracked.release();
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
