import { type FeatureCollection, resampleGeoJSON, type ResampleOptions } from '@vim3d/geojson';

import type { TileDecoder } from './loader.js';

export function geoJSONDecoder(options: ResampleOptions = {}): TileDecoder<FeatureCollection | null> {
  return async (response, { tile }) => {
    const data = await response.json() as FeatureCollection;
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
      throw new Error(`Not a GeoJSON FeatureCollection: ${tile.url}`);
    }
    return resampleGeoJSON(data, options);
  };
}
