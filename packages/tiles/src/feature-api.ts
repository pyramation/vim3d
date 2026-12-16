import type { FeatureCollection } from '@vim3d/geojson';

import {
  defaultFetch, type FeaturePageOptions, positiveInteger, type SourceBBox,
  sourceReader, type SourceReadOptions, sourceURL, type TileSourceReader, withId,
} from './source.js';

interface FeaturePage extends FeatureCollection {
  links?: { rel: string; href: string }[];
}

async function readPage(url: URL, { fetch = defaultFetch, signal }: SourceReadOptions): Promise<FeaturePage> {
  signal.throwIfAborted();
  const response = await fetch(url, {
    headers: { accept: 'application/geo+json, application/json' }, redirect: 'error', signal,
  });
  if (!response.ok) throw new Error(`Feature page request failed: ${response.status} (${url})`);
  signal.throwIfAborted();
  const page = await response.json() as FeaturePage;
  signal.throwIfAborted();
  if (page?.type !== 'FeatureCollection' || !Array.isArray(page.features)) {
    throw new Error(`Not a GeoJSON FeatureCollection: ${url}`);
  }
  return page;
}

function pageLimits(options: FeaturePageOptions, zoom: number): { pageSize: number; max: number } {
  const cap = typeof options.maxFeatures === 'function' ? options.maxFeatures(zoom) : options.maxFeatures;
  return {
    pageSize: positiveInteger(options.pageSize ?? 1000, 'pageSize'),
    max: positiveInteger(cap ?? 10_000, 'maxFeatures'),
  };
}

export function ogcApiFeatures(input: string | URL, options: FeaturePageOptions = {}): TileSourceReader {
  const endpoint = sourceURL(input);
  return sourceReader(options, async function* (bbox, context, zoom) {
    const { pageSize, max } = pageLimits(options, zoom);
    const properties = typeof options.properties === 'function' ? options.properties(zoom) : options.properties;
    let count = 0;
    const seen = new Set<string>();
    let next = new URL(endpoint);
    next.searchParams.delete('bbox-crs');
    next.searchParams.delete('crs');
    next.searchParams.set('bbox', bbox.join(','));
    next.searchParams.set('limit', String(Math.min(pageSize, max)));
    if (properties) {
      next.searchParams.set('properties', [...new Set([...properties, ...(options.idField ? [options.idField] : [])])].join(','));
    }
    while (next && count < max) {
      if (next.origin !== endpoint.origin || next.pathname !== endpoint.pathname) {
        throw new Error('OGC pagination must stay on the same collection items endpoint');
      }
      const key = next.href;
      if (seen.has(key)) throw new Error('Repeated OGC pagination link');
      seen.add(key);
      const page = await readPage(next, context);
      const batch = page.features.slice(0, max - count).map(feature => withId(feature, options.idField));
      count += batch.length;
      yield batch;
      const link = page.links?.find(({ rel }) => rel === 'next');
      next = count < max && link ? new URL(link.href, next) : undefined;
    }
  });
}

export interface SocrataOptions extends FeaturePageOptions {
  readonly geomField?: string;
}

function polygon([west, south, east, north]: SourceBBox): string {
  return `POLYGON ((${west} ${south},${east} ${south},${east} ${north},${west} ${north},${west} ${south}))`;
}

/** SoQL spatial binding for Socrata .geojson endpoints, including DataSF. */
export function socrataGeoJSON(input: string | URL, options: SocrataOptions = {}): TileSourceReader {
  const endpoint = sourceURL(input);
  const geometry = options.geomField ?? 'the_geom';
  if (!/^[a-z_][a-z_\d]*$/i.test(geometry)) throw new TypeError('Invalid Socrata geometry field');
  if (endpoint.searchParams.has('$query') || endpoint.searchParams.has('$$query')) {
    throw new TypeError('Socrata spatial reads do not accept a full query override');
  }
  const where = endpoint.searchParams.get('$where');
  const order = endpoint.searchParams.get('$order');
  return sourceReader(options, async function* (bbox, context, zoom) {
    const { pageSize, max } = pageLimits(options, zoom);
    const request = new URL(endpoint);
    const intersects = `intersects(${geometry}, '${polygon(bbox)}')`;
    request.searchParams.set('$where', where ? `(${where}) AND ${intersects}` : intersects);
    request.searchParams.set('$order', order ? `${order}, :id` : ':id');
    const properties = typeof options.properties === 'function' ? options.properties(zoom) : options.properties;
    if (properties) {
      request.searchParams.set('$select', [...new Set([geometry, ...properties, ...(options.idField ? [options.idField] : [])])].join(','));
    }
    let offset = 0;
    while (offset < max) {
      const limit = Math.min(pageSize, max - offset);
      request.searchParams.set('$limit', String(limit));
      request.searchParams.set('$offset', String(offset));
      const page = await readPage(new URL(request), context);
      const batch = page.features.slice(0, limit).map(feature => withId(feature, options.idField));
      offset += batch.length;
      yield batch;
      if (batch.length < limit) break;
    }
  });
}
