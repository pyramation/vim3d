import type { Feature, FeatureCollection, Geometry } from '@vim3d/geojson';

import { parseTilesetManifest, type TileNode, type TileOrigin, type TilesetManifest } from './manifest.js';
import { defaultFetch, featureKey, type SourceQuery, type TileSourceReader, validateQuery } from './source.js';
import { planView, type TilePlan, type TileView } from './view.js';

export interface TileDecodeContext {
  readonly tile: TileNode;
  readonly manifest: TilesetManifest;
  readonly signal: AbortSignal;
}

export type TileDecoder<T> = (response: Response, context: TileDecodeContext) => T | Promise<T>;

export interface LoadedTile<T> {
  readonly tile: TileNode;
  readonly data: T;
  readonly query?: SourceQuery;
}

export interface LoaderOptions<T> {
  readonly fetch?: typeof globalThis.fetch;
  readonly maxConcurrent?: number;
  readonly cacheSize?: number;
  readonly onChange?: (visible: readonly LoadedTile<T>[]) => void;
  readonly onEvict?: (entry: LoadedTile<T>) => void;
  readonly onDispose?: () => void;
  readonly onError?: (error: unknown, tile: TileNode) => void;
}

export interface TileLoaderOptions<T> extends LoaderOptions<T> {
  readonly decode: TileDecoder<T>;
}

export type SourceTileLoaderOptions = LoaderOptions<FeatureCollection>;

export const sourceMode = Symbol('source mode');

interface SourceMode<T> extends LoaderOptions<T> {
  readonly origin: TileOrigin;
  readonly root?: TileNode;
  readonly plan?: (view: TileView) => readonly { tile: TileNode; query: SourceQuery }[];
  readonly read: (query: SourceQuery, options: { signal: AbortSignal; fetch: typeof globalThis.fetch }) => Promise<T>;
}

function isFeatureCollection(data: unknown): data is FeatureCollection {
  return !!data && typeof data === 'object' && 'type' in data && data.type === 'FeatureCollection' &&
    'features' in data && Array.isArray(data.features);
}

function geometryParts(geometry: Geometry | null): unknown {
  if (!geometry) return null;
  return [geometry.type, geometry.type === 'GeometryCollection'
    ? geometry.geometries.map(geometryParts)
    : geometry.coordinates];
}

function manifestFeatureKey(feature: Feature): string {
  return JSON.stringify([featureKey(feature), geometryParts(feature.geometry)]);
}

function dedupeVisible<T>(
  visible: readonly LoadedTile<T>[], filtered: WeakMap<LoadedTile<T>, LoadedTile<T>>, keyFor: (feature: Feature) => string,
): readonly LoadedTile<T>[] {
  const seen = new Set<string>();
  return visible.map(entry => {
    const { data } = entry;
    if (!isFeatureCollection(data)) return entry;
    const features = data.features.filter(feature => {
      if (feature.id === undefined) return true;
      const key = keyFor(feature);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (features.length === data.features.length) {
      filtered.delete(entry);
      return entry;
    }
    const previous = filtered.get(entry);
    if (previous && isFeatureCollection(previous.data)) {
      const old = previous.data.features;
      if (features.length === old.length && features.every((feature, i) => feature === old[i])) return previous;
    }
    const selection = { ...entry, data: { ...data, features } };
    filtered.set(entry, selection);
    return selection;
  });
}

function count(value: number, name: string, minimum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum) throw new RangeError(`${name} must be an integer >= ${minimum}`);
  return value;
}

export class TileLoader<T> {
  readonly manifest: TilesetManifest;
  private readonly cache = new Map<string, LoadedTile<T>>();
  private readonly filtered = new WeakMap<LoadedTile<T>, LoadedTile<T>>();
  private readonly active = new Map<string, AbortController>();
  private readonly failed = new Set<string>();
  private readonly maxConcurrent: number;
  private readonly cacheSize: number;
  private readonly fetch: typeof globalThis.fetch;
  private readonly options: LoaderOptions<T>;
  private readonly decode?: TileDecoder<T>;
  private readonly source?: SourceMode<T>;
  private queries = new Map<string, { tile: TileNode; query: SourceQuery }>();
  private plan?: TilePlan;
  private rawVisible: readonly LoadedTile<T>[] = [];
  private current: readonly LoadedTile<T>[] = [];
  private disposed = false;

  constructor(input: unknown, url: string | URL, options: TileLoaderOptions<T>);
  constructor(input: typeof sourceMode, url: undefined, options: SourceMode<T>);
  constructor(input: unknown, url: string | URL | undefined, options: TileLoaderOptions<T> | SourceMode<T>) {
    if (input === sourceMode && 'read' in options) {
      this.manifest = { version: 1, origin: options.origin, root: options.root ?? { id: 'source', bounds: [0, 0, 0, 0, 0, 0], geometricError: 0 } };
      this.source = options;
    } else {
      this.manifest = parseTilesetManifest(input, url!);
      this.decode = (options as TileLoaderOptions<T>).decode;
    }
    this.options = options;
    this.maxConcurrent = count(options.maxConcurrent ?? 4, 'maxConcurrent', 1);
    this.cacheSize = count(options.cacheSize ?? 64, 'cacheSize', 0);
    this.fetch = options.fetch ?? defaultFetch;
  }

  static fromSource(reader: TileSourceReader, origin: TileOrigin, options: SourceTileLoaderOptions = {}): TileLoader<FeatureCollection> {
    return new TileLoader<FeatureCollection>(sourceMode, undefined, {
      ...options, origin,
      async read({ bbox, zoom }, { fetch, signal }) {
        const features: FeatureCollection['features'] = [];
        for await (const batch of reader.query(bbox, { fetch, signal, zoom })) {
          signal.throwIfAborted();
          for (const feature of batch) features.push(feature);
        }
        return { type: 'FeatureCollection', features };
      },
    });
  }

  static async open<T>(url: string | URL, options: TileLoaderOptions<T> & { readonly signal?: AbortSignal }): Promise<TileLoader<T>> {
    const fetch = options.fetch ?? defaultFetch;
    const response = await fetch(url, { signal: options.signal, headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Tileset request failed: ${response.status} (${url})`);
    return new TileLoader(await response.json(), response.url || url, options);
  }

  get visible(): readonly LoadedTile<T>[] {
    return this.current;
  }

  updateView(view: TileView | undefined): void {
    if (this.disposed) throw new Error('Tile loader has been disposed');
    if (this.source) {
      if (!this.source.plan) throw new Error('Use updateSourceView for a standard source');
      this.queries = new Map((view ? this.source.plan(view) : []).map(request => [request.tile.id, request]));
    } else this.plan = view && planView(this.manifest.root, view);
    this.refresh();
  }

  /** Replace the requested WGS84 view or tile bboxes. An empty list clears the view. */
  updateSourceView(queries: readonly SourceQuery[]): void {
    if (this.disposed) throw new Error('Tile loader has been disposed');
    if (!this.source || this.source.plan) throw new Error('updateSourceView requires a standard source');
    const wanted = new Map<string, { tile: TileNode; query: SourceQuery }>();
    for (const query of queries) {
      validateQuery(query?.bbox, query?.zoom);
      const bbox = [...query.bbox] as SourceQuery['bbox'];
      const id = JSON.stringify([bbox, query.zoom]);
      const tile: TileNode = { id, bounds: [0, 0, 0, 0, 0, 0], geometricError: 0 };
      wanted.set(id, { tile, query: { bbox, zoom: query.zoom } });
    }
    this.queries = wanted;
    this.refresh();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.plan = undefined;
    this.queries.clear();
    for (const controller of this.active.values()) controller.abort();
    this.active.clear();
    this.failed.clear();
    const entries = [...this.cache.values()];
    this.cache.clear();
    this.current = [];
    this.rawVisible = [];
    for (const entry of entries) this.options.onEvict?.(entry);
    this.options.onDispose?.();
  }

  private refresh(): void {
    const wanted = new Map<string, { tile: TileNode; depth: number; query?: SourceQuery }>();
    const visible: LoadedTile<T>[] = [];

    const useCached = (id: string): LoadedTile<T> | undefined => {
      const loaded = this.cache.get(id);
      if (loaded) {
        this.cache.delete(id);
        this.cache.set(id, loaded);
      }
      return loaded;
    };

    const resolve = (plan: TilePlan): boolean => {
      const start = visible.length;
      let covered = plan.children.length > 0;
      for (const child of plan.children) {
        if (!resolve(child)) covered = false;
      }
      if (covered) return true;

      const { tile } = plan;
      if (!tile.url) return false;
      wanted.set(tile.id, plan);
      const loaded = useCached(tile.id);
      if (!loaded) return false;
      visible.length = start;
      visible.push(loaded);
      return true;
    };
    if (this.plan) resolve(this.plan);
    for (const [id, request] of this.queries) {
      wanted.set(id, { ...request, depth: 0 });
      const loaded = useCached(id);
      if (loaded) visible.push(loaded);
    }

    for (const [id, controller] of this.active) {
      if (!wanted.has(id)) controller.abort();
    }
    for (const id of this.failed) {
      if (!wanted.has(id)) this.failed.delete(id);
    }
    const evicted: LoadedTile<T>[] = [];
    if (this.cache.size > this.cacheSize) {
      for (const [id, entry] of this.cache) {
        if (!wanted.has(id)) {
          this.cache.delete(id);
          evicted.push(entry);
        }
        if (this.cache.size <= this.cacheSize) break;
      }
    }
    if (this.active.size < this.maxConcurrent) {
      const queue = [...wanted.values()]
        .filter(({ tile }) => !this.cache.has(tile.id) && !this.active.has(tile.id) && !this.failed.has(tile.id))
        .sort((a, b) => a.depth - b.depth);
      for (const { tile, query } of queue) {
        if (this.active.size >= this.maxConcurrent) break;
        const controller = new AbortController();
        this.active.set(tile.id, controller);
        void this.request(tile, controller.signal, query);
      }
    }

    if (visible.length !== this.rawVisible.length || visible.some((entry, i) => entry !== this.rawVisible[i])) {
      this.rawVisible = visible;
      this.current = dedupeVisible(visible, this.filtered, this.source ? featureKey : manifestFeatureKey);
      this.options.onChange?.(this.current);
    }
    for (const entry of evicted) this.options.onEvict?.(entry);
  }

  private async request(tile: TileNode, signal: AbortSignal, query?: SourceQuery): Promise<void> {
    let failure: { error: unknown } | undefined;
    try {
      await Promise.resolve();
      signal.throwIfAborted();
      let data: T;
      if (query) {
        data = await this.source!.read(query, { signal, fetch: this.fetch });
      } else {
        const response = await this.fetch(tile.url!, { signal });
        signal.throwIfAborted();
        if (!response.ok) throw new Error(`Tile request failed: ${response.status} (${tile.url})`);
        data = await this.decode!(response, { tile, manifest: this.manifest, signal });
      }
      signal.throwIfAborted();
      this.cache.set(tile.id, { tile, data, ...(query && { query }) });
    } catch (error) {
      if (!signal.aborted) {
        this.failed.add(tile.id);
        failure = { error };
      }
    }
    if (this.disposed) return;
    this.active.delete(tile.id);
    this.refresh();
    if (failure && !this.disposed) this.options.onError?.(failure.error, tile);
  }
}
