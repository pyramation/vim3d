import { geodeticToScene } from '@vim3d/core';
import type { Feature, FeatureCollection } from '@vim3d/geojson';

import { sourceMode, TileLoader, type LoaderOptions } from './loader.js';
import type { TileBounds, TileNode, TileOrigin } from './manifest.js';
import type { TileSourceConfig } from './source-config.js';
import { featureKey, withId, type SourceBBox, type SourceReadOptions, type TileSourceReader } from './source.js';
import { intersects, screenSpaceError, type TileView } from './view.js';

export type QueryTileSourceConfig = TileSourceConfig & {
  readonly bounds: SourceBBox;
  readonly origin: TileOrigin;
  readonly elevationBounds?: readonly [number, number];
  readonly marginMeters?: number;
};

export type CreateTileSourceReader = (config: QueryTileSourceConfig) => TileSourceReader | Promise<TileSourceReader>;
export interface QueryTile extends FeatureCollection {
  readonly sourceId: string;
  readonly attribution?: string;
  readonly bbox: SourceBBox;
  readonly zoom: number;
  readonly sources?: Readonly<Record<string, readonly Feature[]>>;
}

export interface NamedQueryTileSource {
  readonly name: string;
  readonly config: QueryTileSourceConfig;
  readonly reader: TileSourceReader;
}

export interface QueryLoaderOptions extends LoaderOptions<QueryTile> {
  readonly maxVisibleTiles?: number;
  readonly maxFeaturesPerTile?: number;
}

const radians = Math.PI / 180;
const wgs84Radius = 6_378_137;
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
  const { bounds, origin, elevationBounds, marginMeters } = candidate;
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
  if (marginMeters !== undefined && (!Number.isFinite(marginMeters) || marginMeters < 0)) {
    throw new RangeError('Invalid tile source marginMeters');
  }
}

function overlapsDetailCell([w, s, e, n]: SourceBBox, [sw, ss, se, sn]: SourceBBox): boolean {
  return w < se && s < sn && e > sw && n > ss && !(w <= sw && s <= ss && e >= se && n >= sn);
}

function secondaryBBox(bbox: SourceBBox, { bounds, marginMeters = 0 }: QueryTileSourceConfig): SourceBBox | undefined {
  if (marginMeters === 0) return overlapsDetailCell(bbox, bounds) ? bbox : undefined;
  const [w, s, e, n] = bbox;
  const latMargin = marginMeters / (wgs84Radius * radians);
  const south = s - latMargin, north = n + latMargin;
  const latitude = Math.max(Math.abs(south), Math.abs(north));
  const lonMargin = latitude >= 90 ? 360 : Math.min(360, latMargin / Math.cos(latitude * radians));
  const expanded: SourceBBox = [w - lonMargin, south, e + lonMargin, north];
  if (!overlapsDetailCell(expanded, bounds)) return undefined;
  return [
    Math.max(expanded[0], bounds[0]), Math.max(expanded[1], bounds[1]),
    Math.min(expanded[2], bounds[2]), Math.min(expanded[3], bounds[3]),
  ];
}

async function readFeatures(
  reader: TileSourceReader, config: QueryTileSourceConfig, bbox: SourceBBox, context: SourceReadOptions, limit: number,
): Promise<Feature[]> {
  const features: Feature[] = [];
  const seen = new Set<string>();
  let count = 0;
  context.signal.throwIfAborted();
  for await (const page of reader.query(bbox, context)) {
    context.signal.throwIfAborted();
    for (const feature of page) {
      count++;
      const propertyId = config.idField ? feature.properties?.[config.idField] : undefined;
      const identified = feature.id === undefined
        && ((typeof propertyId === 'string' && propertyId.trim()) || Number.isFinite(propertyId))
        ? withId(feature, config.idField) : feature;
      if (identified.id !== undefined) {
        const key = featureKey(identified);
        if (!seen.has(key)) {
          seen.add(key);
          features.push(identified);
        }
      } else features.push(identified);
      if (count === limit) break;
    }
    if (count === limit) break;
  }
  context.signal.throwIfAborted();
  return features;
}

export function openQueryTiles(
  config: QueryTileSourceConfig, reader: TileSourceReader, options: QueryLoaderOptions = {},
  secondarySources: readonly NamedQueryTileSource[] = [],
): TileLoader<QueryTile> {
  validateTileSource(config);
  for (const source of secondarySources) validateTileSource(source.config);
  const minZoom = boundedInteger(config.minZoom ?? 1, 'minZoom', 1, 24);
  const maxZoom = boundedInteger(config.maxZoom ?? 16, 'maxZoom', minZoom, 24);
  const maxTiles = boundedInteger(options.maxVisibleTiles ?? 64, 'maxVisibleTiles', 1);
  const maxFeatures = boundedInteger(options.maxFeaturesPerTile ?? 10_000, 'maxFeaturesPerTile', 1);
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
    return { id, bbox, zoom, bounds, geometricError: span * wgs84Radius / 8 };
  }
  const [west, south, east, north] = config.bounds;
  const baseZoom = Math.max(0, Math.min(maxZoom - 1, Math.floor(Math.log2(360 / Math.max(east - west, north - south)))));
  const root = cell(config.bounds, 'r', baseZoom);

  function plan(view: TileView): readonly Cell[] {
    if (!view.frustum.length || !intersects(root.bounds, view.frustum)) return [];
    const bounds = root.bounds;
    const coversExtent = view.frustum.every(([a, b, c, d]) =>
      a * bounds[a < 0 ? 3 : 0] + b * bounds[b < 0 ? 4 : 1] + c * bounds[c < 0 ? 5 : 2] + d >= 0);
    const firstQueryZoom = Math.max(minZoom, baseZoom + 1);
    function select(zoomLimit: number, coarse = false): Cell[] | undefined {
      const selected: Cell[] = [];
      let visited = 0;
      let overBudget = false;
      function visit(tile: Cell): void {
        if (overBudget || !intersects(tile.bounds, view.frustum)) return;
        if (++visited > maxTiles * (zoomLimit - baseZoom + 1) * 4) {
          overBudget = true;
          return;
        }
        const error = coarse ? 0 : screenSpaceError(tile, view.projection);
        if (!coarse && tile.zoom <= firstQueryZoom && error < view.maxScreenSpaceError) return;
        if (tile.zoom >= firstQueryZoom && (error <= view.maxScreenSpaceError || tile.zoom === zoomLimit)) {
          if (selected.length === maxTiles) overBudget = true;
          else selected.push(tile);
          return;
        }
        const [w, s, e, n] = tile.bbox;
        const x = (w + e) / 2, y = (s + n) / 2;
        if (x === w || x === e || y === s || y === n) return;
        const boxes: SourceBBox[] = [[w, s, x, y], [x, s, e, y], [w, y, x, n], [x, y, e, n]];
        for (const [i, box] of boxes.entries()) visit(cell(box, tile.id + i, tile.zoom + 1));
      }
      visit(root);
      return overBudget ? undefined : selected;
    }
    if (!coversExtent && screenSpaceError(root, view.projection) > view.maxScreenSpaceError) {
      for (let zoomLimit = maxZoom; zoomLimit >= firstQueryZoom; zoomLimit--) {
        const selected = select(zoomLimit);
        if (selected?.length) return selected;
        if (selected) break;
      }
    }
    return select(firstQueryZoom, true) ?? [];
  }

  return new TileLoader<QueryTile>(sourceMode, undefined, {
    ...options, origin, root,
    plan: view => plan(view).map(tile => ({ tile, query: { bbox: tile.bbox, zoom: tile.zoom } })),
    async read({ bbox, zoom = minZoom }, { signal, fetch }) {
      const context = { signal, zoom, fetch };
      const features = await readFeatures(reader, config, bbox, context, maxFeatures);
      const sources: [string, Feature[]][] = [];
      for (const source of secondarySources) {
        let secondary: Feature[] = [];
        const queryBBox = secondaryBBox(bbox, source.config);
        if (queryBBox) {
          try {
            secondary = await readFeatures(source.reader, source.config, queryBBox, context, maxFeatures);
          } catch {
            signal.throwIfAborted();
          }
        }
        sources.push([source.name, secondary]);
      }
      return {
        type: 'FeatureCollection', features, bbox, zoom, sourceId, attribution,
        ...(sources.length && { sources: Object.fromEntries(sources) }),
      };
    },
  });
}
