import {
  type BufferGeometry, type Camera, EventDispatcher, Frustum, Group, type Material, Matrix4,
  type Object3D, type Scene, type Texture, Vector2, Vector3,
} from 'three';

import type { CompiledScene } from '@vim3d/core';

import type { TileBuilders } from './builders.js';
import { type LoadedTile, TileLoader, type TileLoaderOptions } from './loader.js';
import type { TileOrigin } from './manifest.js';
import {
  type NamedQueryTileSource, openQueryTiles, type QueryLoaderOptions, type QueryTile, type QueryTileSourceConfig, validateTileSource,
} from './query-tiles.js';
import { createReader } from './source-config.js';
import type { TileSourceReader } from './source.js';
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

interface GroupOptions<T> {
  /** Return a fresh group with stable resource references; the attachment owns its geometry, materials and textures. */
  readonly createGroup: (entry: LoadedTile<T>, origin: TileOrigin) => Group | Promise<Group>;
  readonly maxScreenSpaceError?: number;
  readonly getViewportHeight?: () => number;
  readonly signal?: AbortSignal;
}

export interface ThreeTilesOptions<T> extends Omit<TileLoaderOptions<T>, 'onChange' | 'onEvict' | 'onDispose'>, GroupOptions<T> {}
export interface ThreeQueryTilesOptions extends Omit<QueryLoaderOptions, 'onChange' | 'onEvict' | 'onDispose'>, GroupOptions<QueryTile> {}

export interface ThreeTilesAttachment<T> {
  readonly loader: TileLoader<T>;
  dispose(): void;
}

export function attachTileBuilders(
  player: ThreeTilePlayer, scene: CompiledScene, builders: TileBuilders,
  options: Omit<ThreeQueryTilesOptions, 'createGroup'> = {},
): () => void {
  const attachments: ThreeTilesAttachment<QueryTile>[] = [];
  const dispose = () => {
    for (const attachment of attachments.splice(0)) attachment.dispose();
  };
  try {
    for (const { config, props, build, sources, budget } of builders.bindings(scene)) {
      validateTileSource(config);
      const reader = createReader(config);
      const secondary = Object.entries(sources ?? {}).map(([name, config]) => {
        validateTileSource(config);
        return { name, config, reader: createReader(config) };
      });
      attachments.push(attachThreeQueryTiles(player, config, reader, {
        ...options,
        createGroup({ tile, data }, origin) {
          const result = build({
            id: tile.id, source: data.sourceId, features: data.features,
            ...(data.sources && { sources: { ...data.sources, source: data.features } }),
          }, { origin, props, ...(budget && { budget }) });
          const wrap = (object: Object3D): Group => {
            const group = new Group();
            group.name = tile.id;
            group.add(object);
            return group;
          };
          return 'then' in result ? Promise.resolve(result).then(wrap) : wrap(result);
        },
      }, secondary));
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}

type TileObject = Object3D & {
  geometry?: BufferGeometry;
  material?: Material | Material[];
  isSprite?: boolean;
  isBatchedMesh?: boolean;
  isInstancedMesh?: boolean;
  morphTexture?: Texture | null;
  _matricesTexture?: Texture | null;
  _indirectTexture?: Texture | null;
  _colorsTexture?: Texture | null;
};

type TileResource = BufferGeometry | Material | Texture;

function visitResources(object: TileObject, visit: (resource: TileResource) => void): void {
  // Sprites share a Three.js-owned quad.
  if (object.geometry && !object.isSprite) visit(object.geometry);
  if (object.isInstancedMesh && object.morphTexture) visit(object.morphTexture);
  if (object.isBatchedMesh) {
    for (const texture of [object._matricesTexture, object._indirectTexture, object._colorsTexture]) {
      if (texture) visit(texture);
    }
  }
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

class TileResources {
  private readonly references = new Map<TileResource, number>();

  track(group: Group) {
    const resources = new Set<TileResource>();
    const instances: TileObject[] = [];
    group.traverse(node => {
      const object = node as TileObject;
      visitResources(object, resource => resources.add(resource));
      if (object.isInstancedMesh) instances.push(object);
    });
    for (const resource of resources) {
      this.references.set(resource, (this.references.get(resource) ?? 0) + 1);
    }
    return () => {
      // The renderer frees per-instance attributes in response to this event.
      for (const instance of instances) EventDispatcher.prototype.dispatchEvent.call(instance, { type: 'dispose' });
      for (const resource of resources) {
        const count = this.references.get(resource)!;
        if (count > 1) this.references.set(resource, count - 1);
        else {
          this.references.delete(resource);
          resource.dispose();
        }
      }
    };
  }
}

/** Streams tiles into a Vim3DPlayer without adding Three.js to the main tiles entry. */
export async function attachThreeTiles<T>(
  player: ThreeTilePlayer, manifestUrl: string | URL, options: ThreeTilesOptions<T>,
): Promise<ThreeTilesAttachment<T>> {
  const start = prepareAttachment(player, options, options.onError);
  return start(await TileLoader.open(manifestUrl, { ...options, ...start.callbacks }));
}

export function attachThreeQueryTiles(
  player: ThreeTilePlayer, config: QueryTileSourceConfig, reader: TileSourceReader, options: ThreeQueryTilesOptions,
  secondarySources: readonly NamedQueryTileSource[] = [],
): ThreeTilesAttachment<QueryTile> {
  const start = prepareAttachment(player, options, options.onError);
  return start(openQueryTiles(config, reader, { ...options, ...start.callbacks }, secondarySources));
}

function prepareAttachment<T>(
  player: ThreeTilePlayer, options: GroupOptions<T>, onError: TileLoaderOptions<T>['onError'],
) {
  const maxScreenSpaceError = options.maxScreenSpaceError ?? 16;
  if (!Number.isFinite(maxScreenSpaceError) || maxScreenSpaceError < 0) {
    throw new RangeError('maxScreenSpaceError must be finite and nonnegative');
  }
  const root = new Group();
  root.name = '@tiles';
  type TileGroup = { entry: LoadedTile<T>; group?: Group; release?: () => void };
  const groups = new Map<string, TileGroup>();
  let visible = new Map<string, LoadedTile<T>>();
  const resources = new TileResources();
  let disposed = false;
  let redrawQueued = false;
  let loader: TileLoader<T>;
  const requestRedraw = () => {
    player.adapter.refitShadows();
    if (!redrawQueued) {
      redrawQueued = true;
      queueMicrotask(() => {
        redrawQueued = false;
        if (!disposed) player.redraw();
      });
    }
  };
  const callbacks: Pick<TileLoaderOptions<T>, 'onChange' | 'onEvict' | 'onDispose'> = {
    onChange: entries => {
      const next = new Map(entries.map(entry => [entry.tile.id, entry]));
      for (const [id, entry] of visible) {
        if (next.get(id) !== entry) groups.get(id)?.group?.removeFromParent();
      }
      visible = next;
      const replaced: TileGroup[] = [];
      for (const entry of entries) {
        const { id } = entry.tile;
        const tracked = groups.get(id);
        if (tracked?.entry !== entry) {
          if (tracked) replaced.push(tracked);
          const pending: TileGroup = { entry };
          groups.set(id, pending);
          const accept = (group: Group): void => {
            const release = resources.track(group);
            if (disposed || groups.get(id) !== pending) {
              release();
              return;
            }
            pending.group = group;
            pending.release = release;
            if (visible.get(id) === entry) root.add(group);
          };
          const fail = (error: unknown) => {
            if (disposed || groups.get(id) !== pending) return;
            groups.delete(id);
            onError?.(error, entry.tile);
          };
          try {
            const result = options.createGroup(entry, loader.manifest.origin);
            if ('then' in result) void Promise.resolve(result).then(group => {
              accept(group);
              if (!disposed && visible.get(id) === entry) requestRedraw();
            }).catch(fail);
            else accept(result);
          } catch (error) {
            fail(error);
          }
        } else if (tracked.group && tracked.group.parent !== root) root.add(tracked.group);
      }
      for (const tracked of replaced) tracked.release?.();
      requestRedraw();
    },
    onEvict: ({ tile: { id } }) => {
      const tracked = groups.get(id);
      if (!tracked) return;
      groups.delete(id);
      tracked.group?.removeFromParent();
      tracked.release?.();
    },
    onDispose: () => detach(true),
  };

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
    options.signal?.removeEventListener('abort', abort);
    removeHook?.();
    removeBounds?.();
    root.removeFromParent();
    visible.clear();
    loader.dispose();
    if (redraw) {
      player.adapter.refitShadows();
      player.redraw();
    }
  };
  const abort = () => detach(true);
  return Object.assign((value: TileLoader<T>): ThreeTilesAttachment<T> => {
    loader = value;
    try {
      options.signal?.throwIfAborted();
      options.signal?.addEventListener('abort', abort, { once: true });
      removeHook = player.addRenderHook({ beforeRender, dispose: () => detach(false) });
      player.adapter.scene.add(root);
      removeBounds = player.adapter.addBoundsObject(root);
      player.redraw();
    } catch (error) {
      detach(false);
      throw error;
    }
    return { loader, dispose: () => detach(true) };
  }, { callbacks });
}
