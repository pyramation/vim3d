import { geodeticToScene } from '@vim3d/core';
import type { Feature, FeatureCollection } from '@vim3d/geojson';

import { sourceMode, TileLoader, type LoaderOptions } from './loader.js';
import type { TileBounds, TileNode, TileOrigin } from './manifest.js';
import type { TileSourceConfig } from './source-config.js';
import type { SourceBBox, TileSourceReader } from './source.js';
import { intersects, screenSpaceError, type TileView } from './view.js';

export type QueryTileSourceConfig = TileSourceConfig & {
  readonly bounds: SourceBBox;
  readonly origin: TileOrigin;
  readonly elevationBounds?: readonly [number, number];
};

export type CreateTileSourceReader = (config: QueryTileSourceConfig) => TileSourceReader | Promise<TileSourceReader>;
export interface QueryTile extends FeatureCollection {
  readonly sourceId: string;
  readonly attribution?: string;
  readonly bbox: SourceBBox;
  readonly zoom: number;
}

export interface QueryLoaderOptions extends LoaderOptions<QueryTile> {
  readonly maxVisibleTiles?: number;
  readonly maxFeaturesPerTile?: number;
  readonly maxPagesPerTile?: number;
}

const radians = Math.PI / 180;
type Cell = TileNode & { readonly bbox: SourceBBox; readonly zoom: number };

function boundedInteger(value: number, name: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(`Invalid ${name}`);
  return value;
}

export function validateTileSource(config: unknown): asserts config is QueryTileSourceConfig {
  const candidate = config as QueryTileSourceConfig;
  if (!candidate || !['flatgeobuf', 'pmtiles', 'ogc-features', 'socrata'].includes(candidate.kind)) {
    throw new TypeError('Invalid tile source kind');
  }
  if (typeof candidate.url !== 'string' || !['http:', 'https:'].includes(new URL(candidate.url).protocol)) {
    throw new TypeError('Expected an HTTP(S) tile source URL');
  }
  const { bounds, origin, elevationBounds } = candidate;
  const minZoom = boundedInteger(candidate.minZoom ?? 1, 'minZoom', 1, 24);
  boundedInteger(candidate.maxZoom ?? 16, 'maxZoom', minZoom, 24);
  const [w, s, e, n] = Array.isArray(bounds) ? bounds : [];
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
      w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) throw new RangeError('Invalid tile source bounds');
  if (!origin || ![origin.lat, origin.lon, origin.elevation].every(Number.isFinite) ||
      Math.abs(origin.lat) > 90 || Math.abs(origin.lon) > 180) throw new RangeError('Invalid tile source origin');
  if (elevationBounds !== undefined && (!Array.isArray(elevationBounds) || elevationBounds.length !== 2 ||
      !elevationBounds.every(Number.isFinite) || elevationBounds[0] > elevationBounds[1])) {
    throw new RangeError('Invalid tile source elevationBounds');
  }
}

export function openQueryTiles(config: QueryTileSourceConfig, reader: TileSourceReader, options: QueryLoaderOptions = {}): TileLoader<QueryTile> {
  validateTileSource(config);
  const minZoom = boundedInteger(config.minZoom ?? 1, 'minZoom', 1, 24);
  const maxZoom = boundedInteger(config.maxZoom ?? 16, 'maxZoom', minZoom, 24);
  const maxTiles = boundedInteger(options.maxVisibleTiles ?? 64, 'maxVisibleTiles', 1);
  const maxFeatures = boundedInteger(options.maxFeaturesPerTile ?? 10_000, 'maxFeaturesPerTile', 1);
  const maxPages = boundedInteger(options.maxPagesPerTile ?? 32, 'maxPagesPerTile', 1);
  const { origin } = config;
  const [minElevation, maxElevation] = config.elevationBounds ?? [origin.elevation - 100, origin.elevation + 1000];
  const sourceId = config.url;
  const attribution = config.attribution ?? reader.attribution;

  function cell(bbox: SourceBBox, id: string, zoom: number): Cell {
    const [w, s, e, n] = bbox;
    const lonMid = (w + e) / 2, latMid = (s + n) / 2;
    const samples = [[w, s], [w, n], [e, s], [e, n],
      [lonMid, s], [lonMid, n], [w, latMid], [e, latMid]];
    const points = samples.flatMap(([lon, lat]) => [
      geodeticToScene(origin, lat, lon, minElevation),
      geodeticToScene(origin, lat, lon, maxElevation),
    ]);
    // Bound curvature between projected samples.
    const span = radians * Math.hypot(e - w, n - s);
    const padding = (7_000_000 + Math.max(Math.abs(minElevation), Math.abs(maxElevation))) * span * span / 4;
    const [xs, ys, zs] = [0, 1, 2].map(axis => points.map(point => point[axis]));
    const bounds: TileBounds = [Math.min(...xs) - padding, Math.min(...ys) - padding, Math.min(...zs) - padding,
      Math.max(...xs) + padding, Math.max(...ys) + padding, Math.max(...zs) + padding];
    return { id, bbox, zoom, bounds, geometricError: span * 6_378_137 / 8 };
  }
  const [west, south, east, north] = config.bounds;
  const baseZoom = Math.max(0, Math.min(maxZoom - 1, Math.floor(Math.log2(360 / Math.max(east - west, north - south)))));
  const root = cell(config.bounds, 'r', baseZoom);

  function plan(view: TileView): readonly Cell[] {
    const bounds = root.bounds;
    const coversExtent = view.frustum.every(([a, b, c, d]) =>
      a * bounds[a < 0 ? 3 : 0] + b * bounds[b < 0 ? 4 : 1] + c * bounds[c < 0 ? 5 : 2] + d >= 0);
    if (coversExtent || screenSpaceError(root, view.projection) <= view.maxScreenSpaceError) return [];
    const firstQueryZoom = Math.max(minZoom, baseZoom + 1);
    for (let zoomLimit = maxZoom; zoomLimit >= firstQueryZoom; zoomLimit--) {
      const selected: Cell[] = [];
      let visited = 0;
      let overBudget = false;
      let belowDetail = false;
      function visit(tile: Cell): boolean {
        if (overBudget || !intersects(tile.bounds, view.frustum)) return false;
        if (++visited > maxTiles * (zoomLimit - baseZoom + 1) * 4) {
          overBudget = true;
          return false;
        }
        const error = screenSpaceError(tile, view.projection);
        const refine = error > view.maxScreenSpaceError;
        if (tile.zoom === firstQueryZoom && error < view.maxScreenSpaceError) belowDetail = true;
        if (tile.zoom < minZoom && !refine) return false;
        if (tile.zoom >= firstQueryZoom && (!refine || tile.zoom === zoomLimit)) {
          if (selected.length === maxTiles) overBudget = true;
          else selected.push(tile);
          return true;
        }
        const [w, s, e, n] = tile.bbox;
        const x = (w + e) / 2, y = (s + n) / 2;
        if (x === w || x === e || y === s || y === n) return false;
        const boxes: SourceBBox[] = [[w, s, x, y], [x, s, e, y], [w, y, x, n], [x, y, e, n]];
        let fullCoverage = true;
        for (const [i, box] of boxes.entries()) {
          if (!visit(cell(box, tile.id + i, tile.zoom + 1))) fullCoverage = false;
        }
        return fullCoverage;
      }
      const fullCoverage = visit(root);
      if (!overBudget) return fullCoverage && belowDetail ? [] : selected;
    }
    return [];
  }

  return new TileLoader<QueryTile>(sourceMode, undefined, {
    ...options, origin, root,
    plan: view => plan(view).map(tile => ({ tile, query: { bbox: tile.bbox, zoom: tile.zoom } })),
    selectVisible: visible => visible,
    async read({ bbox, zoom = minZoom }, { signal, fetch }) {
      const features: Feature[] = [];
      const seen = new Set<string | number>();
      let pages = 0, count = 0;
      for await (const page of reader.query(bbox, { signal, zoom, fetch })) {
        signal.throwIfAborted();
        if (++pages > maxPages || (count += page.length) > maxFeatures) throw new RangeError('Tile query exceeded its budget');
        for (const feature of page) {
          const id = feature.id ?? (config.idField ? feature.properties?.[config.idField] : undefined);
          if (typeof id === 'string' || typeof id === 'number') {
            if (seen.has(id)) continue;
            seen.add(id);
            features.push(feature.id === undefined ? { ...feature, id } : feature);
          } else features.push(feature);
        }
      }
      return { type: 'FeatureCollection', features, bbox, zoom, sourceId, attribution };
    },
  });
}
