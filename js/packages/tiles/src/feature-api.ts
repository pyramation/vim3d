import type { FeatureCollection } from '@vim3d/geojson';

import {
  collection, defaultFetch, type FeaturePageOptions, type FeatureSource, positiveInteger, type SourceBBox,
  type SourceReadOptions, sourceURL, validateQuery, withId,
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

export function ogcApiFeatures(input: string | URL, options: FeaturePageOptions = {}): FeatureSource {
  const endpoint = sourceURL(input);
  return async (query, context) => {
    validateQuery(query);
    const { bbox, zoom } = query;
    const { pageSize, max } = pageLimits(options, zoom);
    const properties = options.properties?.(zoom);
    const features: FeatureCollection['features'] = [];
    const seen = new Set<string>();
    let next = new URL(endpoint);
    while (next && features.length < max) {
      if (next.origin !== endpoint.origin || next.pathname !== endpoint.pathname) {
        throw new Error('OGC pagination must stay on the same collection items endpoint');
      }
      for (const [name, value] of endpoint.searchParams) {
        if (!next.searchParams.has(name)) next.searchParams.set(name, value);
      }
      next.searchParams.set('bbox', bbox.join(','));
      next.searchParams.set('limit', String(Math.min(pageSize, max - features.length)));
      if (properties) {
        next.searchParams.set('properties', [...new Set([...properties, ...(options.idProperty ? [options.idProperty] : [])])].join(','));
      }
      const key = next.href;
      if (seen.has(key)) throw new Error('Repeated OGC pagination link');
      seen.add(key);
      const page = await readPage(next, context);
      features.push(...page.features.slice(0, max - features.length).map(feature => withId(feature, options.idProperty)));
      const link = page.links?.find(({ rel }) => rel === 'next');
      next = features.length < max && link ? new URL(link.href, next) : undefined;
    }
    return collection(features);
  };
}

export interface SocrataOptions extends FeaturePageOptions {
  readonly geometryField?: string;
}

function polygon([west, south, east, north]: SourceBBox): string {
  return `POLYGON ((${west} ${south},${east} ${south},${east} ${north},${west} ${north},${west} ${south}))`;
}

/** SoQL spatial binding for Socrata .geojson endpoints, including DataSF. */
export function socrataGeoJSON(input: string | URL, options: SocrataOptions = {}): FeatureSource {
  const endpoint = sourceURL(input);
  const geometry = options.geometryField ?? 'the_geom';
  if (!/^[a-z_][a-z_\d]*$/i.test(geometry)) throw new TypeError('Invalid Socrata geometry field');
  if (endpoint.searchParams.has('$query') || endpoint.searchParams.has('$$query')) {
    throw new TypeError('Socrata spatial reads do not accept a full query override');
  }
  const where = endpoint.searchParams.get('$where');
  const order = endpoint.searchParams.get('$order');
  return async (query, context) => {
    validateQuery(query);
    const { bbox, zoom } = query;
    const { pageSize, max } = pageLimits(options, zoom);
    const request = new URL(endpoint);
    const intersects = `intersects(${geometry}, '${polygon(bbox)}')`;
    request.searchParams.set('$where', where ? `(${where}) AND ${intersects}` : intersects);
    request.searchParams.set('$order', order ? `${order}, :id` : ':id');
    const properties = options.properties?.(zoom);
    if (properties) {
      request.searchParams.set('$select', [...new Set([geometry, ...properties, ...(options.idProperty ? [options.idProperty] : [])])].join(','));
    }
    const features: FeatureCollection['features'] = [];
    while (features.length < max) {
      const limit = Math.min(pageSize, max - features.length);
      request.searchParams.set('$limit', String(limit));
      request.searchParams.set('$offset', String(features.length));
      const page = await readPage(new URL(request), context);
      features.push(...page.features.slice(0, limit).map(feature => withId(feature, options.idProperty)));
      if (page.features.length < limit) break;
    }
    return collection(features);
  };
}
