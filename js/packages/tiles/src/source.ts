import { createFetch, isLocalhostSubdomain } from '@constructive-io/fetch';
import type { Feature, FeatureCollection } from '@vim3d/geojson';

/** WGS84 [west, south, east, north]. Split antimeridian-crossing views into two queries. */
export type SourceBBox = readonly [number, number, number, number];

export interface SourceQuery {
  readonly bbox: SourceBBox;
  readonly zoom: number;
}

export interface SourceReadOptions {
  readonly signal: AbortSignal;
  readonly fetch?: typeof globalThis.fetch;
}

export type FeatureSource = (query: SourceQuery, options: SourceReadOptions) => Promise<FeatureCollection>;

export interface FeatureIdOptions {
  /** Stable source property when the source does not supply globally stable GeoJSON IDs. */
  readonly idProperty?: string;
}

export interface FeaturePageOptions extends FeatureIdOptions {
  readonly pageSize?: number;
  /** Maximum features returned per bbox/zoom query, across all pages. */
  readonly maxFeatures?: number | ((zoom: number) => number);
  /** Request only these attributes at this zoom, where supported by the service. */
  readonly properties?: (zoom: number) => readonly string[] | undefined;
}

export const defaultFetch: typeof globalThis.fetch = (input, init) => {
  // The Node localhost shim buffers the body before exposing the status.
  if (input instanceof URL && isLocalhostSubdomain(input.hostname) && new Headers(init?.headers).has('range')) {
    return globalThis.fetch(input, init);
  }
  return createFetch()(input, init);
};

export function sourceURL(input: string | URL): URL {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol)) throw new TypeError('Expected an HTTP(S) source URL');
  return url;
}

export function validateQuery(query: SourceQuery): void {
  const bbox = query?.bbox;
  if (!Array.isArray(bbox) || bbox.length !== 4 || !Array.from(bbox).every(Number.isFinite)
      || bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -90 || bbox[3] > 90
      || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) {
    throw new RangeError('Expected a nonempty WGS84 bbox');
  }
  if (!Number.isFinite(query.zoom)) throw new RangeError('Expected a finite source zoom');
}

export function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive integer`);
  return value;
}

export function withId(feature: Feature, property?: string): Feature {
  const id = property === undefined ? undefined : feature.properties?.[property];
  return typeof id === 'string' || typeof id === 'number' ? { ...feature, id } : feature;
}

export function collection(features: Feature[]): FeatureCollection {
  return { type: 'FeatureCollection', features };
}

export async function readRange(
  url: URL, offset: number, length: number, { fetch = defaultFetch, signal }: SourceReadOptions,
): Promise<{ data: ArrayBuffer; etag?: string }> {
  const end = offset + length - 1;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(end) || length < 1) {
    throw new RangeError('Invalid source byte range');
  }
  signal.throwIfAborted();
  const response = await fetch(url, {
    headers: { range: `bytes=${offset}-${end}` }, redirect: 'error', signal,
  });
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.headers.get('content-range') ?? '');
  if (response.status !== 206 || !range || Number(range[1]) !== offset || Number(range[2]) !== end
      || !Number.isSafeInteger(Number(range[3])) || end >= Number(range[3]) || (offset === 0 && end + 1 === Number(range[3]))) {
    void response.body?.cancel().catch(() => {});
    throw new Error(`Source requires a partial HTTP byte range: ${url} (${response.status})`);
  }
  signal.throwIfAborted();
  const data = await response.arrayBuffer();
  signal.throwIfAborted();
  if (data.byteLength !== length) throw new Error('Source byte range has the wrong length');
  return { data, etag: response.headers.get('etag') ?? undefined };
}
