import { createFetch } from '@constructive-io/fetch';

import { resampleGeoJSON, type ResampleOptions } from './resample.js';
import type { GeoJSON } from './types.js';

export interface LoadGeoJSONOptions extends ResampleOptions {
  /** Defaults to `createFetch()` from @constructive-io/fetch. */
  fetch?: typeof globalThis.fetch;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

const TYPES = new Set([
  'FeatureCollection', 'Feature', 'Point', 'MultiPoint', 'LineString', 'MultiLineString',
  'Polygon', 'MultiPolygon', 'GeometryCollection',
]);

/**
 * Fetches GeoJSON when a scene loads and resamples it. Nothing is cached or
 * stored; the host decides whether to keep the result. Returns null when the
 * whole input collapses at the chosen tolerance.
 */
export async function loadGeoJSON<T extends GeoJSON = GeoJSON>(url: string | URL, options: LoadGeoJSONOptions = {}): Promise<T | null> {
  const fetch = options.fetch ?? createFetch();
  const response = await fetch(url, {
    signal: options.signal,
    headers: { accept: 'application/geo+json, application/json', ...options.headers },
  });
  if (!response.ok) throw new Error(`GeoJSON request failed: ${response.status} ${response.statusText} (${url})`);
  const data = await response.json() as T;
  if (!data || typeof data !== 'object' || !TYPES.has((data as { type?: string }).type ?? '')) {
    throw new Error(`Not GeoJSON: ${url}`);
  }
  return resampleGeoJSON(data, options);
}
