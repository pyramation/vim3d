import { ogcApiFeatures, socrataGeoJSON } from './feature-api.js';
import { flatGeobuf } from './flatgeobuf.js';
import type { TileOrigin } from './manifest.js';
import { pmTiles } from './pmtiles.js';
import type { SourceBBox, SourceOptions, TileSourceReader } from './source.js';

interface SourceConfigBase extends SourceOptions {
  readonly url: string;
  readonly bounds?: SourceBBox;
  readonly origin?: TileOrigin;
}

interface PagedConfig {
  readonly pageSize?: number;
  readonly maxFeatures?: number;
  readonly properties?: readonly string[];
}

export type TileSourceConfig = SourceConfigBase & (
  | { readonly kind: 'flatgeobuf' }
  | { readonly kind: 'pmtiles'; readonly maxTiles?: number; readonly layers?: readonly string[] }
  | ({ readonly kind: 'ogc-features' } & PagedConfig)
  | ({ readonly kind: 'socrata'; readonly geomField?: string } & PagedConfig)
);

export function createReader(config: TileSourceConfig): TileSourceReader {
  switch (config.kind) {
  case 'flatgeobuf': return flatGeobuf(config.url, config);
  case 'pmtiles': return pmTiles(config.url, config);
  case 'ogc-features': return ogcApiFeatures(config.url, config);
  case 'socrata': return socrataGeoJSON(config.url, config);
  default: throw new TypeError('Unknown tile source kind');
  }
}
