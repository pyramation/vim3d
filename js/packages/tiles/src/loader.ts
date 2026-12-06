import { parseTilesetManifest, type TileNode, type TilesetManifest } from './manifest.js';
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
}

export interface TileLoaderOptions<T> {
  readonly decode: TileDecoder<T>;
  readonly fetch?: typeof globalThis.fetch;
  readonly maxConcurrent?: number;
  readonly cacheSize?: number;
  readonly onChange?: (visible: readonly LoadedTile<T>[]) => void;
  readonly onEvict?: (entry: LoadedTile<T>) => void;
  readonly onDispose?: () => void;
  readonly onError?: (error: unknown, tile: TileNode) => void;
}

function count(value: number, name: string, minimum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum) throw new RangeError(`${name} must be an integer >= ${minimum}`);
  return value;
}

export class TileLoader<T> {
  readonly manifest: TilesetManifest;
  private readonly cache = new Map<string, LoadedTile<T>>();
  private readonly active = new Map<string, AbortController>();
  private readonly failed = new Set<string>();
  private readonly maxConcurrent: number;
  private readonly cacheSize: number;
  private readonly fetch: typeof globalThis.fetch;
  private plan?: TilePlan;
  private current: readonly LoadedTile<T>[] = [];
  private disposed = false;

  constructor(input: unknown, url: string | URL, private readonly options: TileLoaderOptions<T>) {
    this.manifest = parseTilesetManifest(input, url);
    this.maxConcurrent = count(options.maxConcurrent ?? 4, 'maxConcurrent', 1);
    this.cacheSize = count(options.cacheSize ?? 64, 'cacheSize', 0);
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  static async open<T>(url: string | URL, options: TileLoaderOptions<T> & { readonly signal?: AbortSignal }): Promise<TileLoader<T>> {
    const fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetch(url, { signal: options.signal, headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Tileset request failed: ${response.status} (${url})`);
    return new TileLoader(await response.json(), response.url || url, options);
  }

  get visible(): readonly LoadedTile<T>[] {
    return this.current;
  }

  updateView(view: TileView | undefined): void {
    if (this.disposed) throw new Error('Tile loader has been disposed');
    this.plan = view && planView(this.manifest.root, view);
    this.refresh();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.plan = undefined;
    for (const controller of this.active.values()) controller.abort();
    this.active.clear();
    this.failed.clear();
    const entries = [...this.cache.values()];
    this.cache.clear();
    this.current = [];
    for (const entry of entries) this.options.onEvict?.(entry);
    this.options.onDispose?.();
  }

  private refresh(): void {
    const wanted = new Map<string, TilePlan>();
    const visible: LoadedTile<T>[] = [];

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
      const loaded = this.cache.get(tile.id);
      if (!loaded) return false;
      this.cache.delete(tile.id);
      this.cache.set(tile.id, loaded);
      visible.length = start;
      visible.push(loaded);
      return true;
    };
    if (this.plan) resolve(this.plan);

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
      for (const { tile } of queue) {
        if (this.active.size >= this.maxConcurrent) break;
        const controller = new AbortController();
        this.active.set(tile.id, controller);
        void this.request(tile, controller.signal);
      }
    }

    if (visible.length !== this.current.length || visible.some((entry, i) => entry !== this.current[i])) {
      this.current = visible;
      this.options.onChange?.(visible);
    }
    for (const entry of evicted) this.options.onEvict?.(entry);
  }

  private async request(tile: TileNode, signal: AbortSignal): Promise<void> {
    let failure: { error: unknown } | undefined;
    try {
      await Promise.resolve();
      signal.throwIfAborted();
      const response = await this.fetch(tile.url!, { signal });
      signal.throwIfAborted();
      if (!response.ok) throw new Error(`Tile request failed: ${response.status} (${tile.url})`);
      const data = await this.options.decode(response, { tile, manifest: this.manifest, signal });
      signal.throwIfAborted();
      this.cache.set(tile.id, { tile, data });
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
