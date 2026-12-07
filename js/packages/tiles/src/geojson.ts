import { type Feature, type FeatureCollection, type Geometry, resampleGeoJSON, type ResampleOptions } from '@vim3d/geojson';

import type { TileDecoder } from './loader.js';
import { featureKey } from './source.js';

const sourceFingerprint = Symbol('source geometry fingerprint');
type ManifestFeature = Feature & { [sourceFingerprint]?: string };
const fingerprints = new WeakMap<Feature, string>();

function geometryParts(geometry: Geometry | null): unknown {
  if (!geometry) return null;
  return [geometry.type, geometry.type === 'GeometryCollection'
    ? geometry.geometries.map(geometryParts)
    : geometry.coordinates];
}

function geometryFingerprint(feature: Feature): string {
  return JSON.stringify(geometryParts(feature.geometry));
}

export function manifestFeatureKey(feature: Feature): string {
  return JSON.stringify([featureKey(feature), fingerprints.get(feature) ?? geometryFingerprint(feature)]);
}

export function geoJSONDecoder(options: ResampleOptions = {}): TileDecoder<FeatureCollection | null> {
  return async (response, { tile }) => {
    const data = await response.json() as FeatureCollection;
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
      throw new Error(`Not a GeoJSON FeatureCollection: ${tile.url}`);
    }
    // Resampling copies feature fields and may drop features, so carry the fingerprint on each feature.
    for (const feature of data.features as ManifestFeature[]) {
      if (feature.id !== undefined) feature[sourceFingerprint] = geometryFingerprint(feature);
    }
    const sampled = resampleGeoJSON(data, options);
    for (const feature of (sampled?.features ?? []) as ManifestFeature[]) {
      const fingerprint = feature[sourceFingerprint];
      if (fingerprint !== undefined) {
        fingerprints.set(feature, fingerprint);
        delete feature[sourceFingerprint];
      }
    }
    return sampled;
  };
}
