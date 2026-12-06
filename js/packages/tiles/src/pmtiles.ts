import type { Feature } from '@vim3d/geojson';
import { bytesToHeader, EtagMismatch, PMTiles, type Source, TileType } from 'pmtiles';

import {
  featureKey, positiveInteger, readRange, type SourceBBox, type SourceOptions, sourceReader, sourceURL, type TileSourceReader, withId,
} from './source.js';

export interface PMTilesOptions extends SourceOptions {
  readonly layers?: readonly string[] | ((zoom: number) => readonly string[] | undefined);
  /** Keep features from different tiles even when they have the same ID. */
  readonly keepTileFragments?: boolean;
  /** Reject zoom/bbox combinations that would request more than this many tiles. */
  readonly maxTiles?: number;
}

export class PMTilesTileBudgetError extends RangeError {
  constructor() {
    super('PMTiles query exceeds maxTiles');
  }
}

function tileY(lat: number, size: number): number {
  const clamped = Math.max(-85.0511287798066, Math.min(85.0511287798066, lat));
  return size * (1 - Math.asinh(Math.tan(clamped * Math.PI / 180)) / Math.PI) / 2;
}

function bboxZoom([west, south, east, north]: SourceBBox): number {
  return Math.floor(-Math.log2(Math.max((east - west) / 360, tileY(south, 1) - tileY(north, 1))));
}

/** Read the MVT tiles overlapping a WGS84 bbox in a PMTiles v3 archive. */
export function pmTiles(input: string | URL, options: PMTilesOptions = {}): TileSourceReader {
  const url = sourceURL(input);
  const maxTiles = positiveInteger(options.maxTiles ?? 64, 'maxTiles');
  return sourceReader(options, async function* (bbox, context, requestedZoom) {
    const source: Source = {
      getKey: () => url.href,
      getBytes: async (offset, length, _signal, etag) => {
        // The library asks for a 16 KiB bootstrap, which can include tile payloads.
        // Supply just the header and root directory within that bootstrap instead.
        if (offset === 0 && length === 16_384) {
          const header = await readRange(url, 0, 127, context);
          const {
            specVersion, rootDirectoryOffset: start, rootDirectoryLength: size,
          } = bytesToHeader(header.data, header.etag);
          if (specVersion !== 3) throw new Error('Expected a PMTiles v3 archive');
          if (start < 127 || size < 1 || start + size > length) throw new Error('Invalid PMTiles root directory span');
          const root = await readRange(url, start, size, context);
          if (root.etag !== header.etag) throw new EtagMismatch();
          const bytes = new Uint8Array(start + size);
          bytes.set(new Uint8Array(header.data));
          bytes.set(new Uint8Array(root.data), start);
          return { data: bytes.buffer, etag: header.etag };
        }
        const range = await readRange(url, offset, length, context);
        if (etag !== undefined && range.etag !== etag) throw new EtagMismatch();
        return range;
      },
    };
    const archive = new PMTiles(source);
    const header = await archive.getHeader();
    if (header.tileType !== TileType.Mvt) throw new Error('PMTiles source must contain MVT vector tiles');
    if (header.minZoom > header.maxZoom || header.maxZoom > 26) throw new Error('Invalid PMTiles zoom range');
    const zoom = Math.max(header.minZoom, Math.min(header.maxZoom, Math.floor(requestedZoom)));
    const size = 2 ** zoom;
    const [west, south, east, north] = bbox;
    const clip = (i: number) => Math.max(0, Math.min(size - 1, i));
    if (south >= 85.0511287798066 || north <= -85.0511287798066) return;
    const x0 = clip(Math.floor((west + 180) / 360 * size));
    const x1 = clip(Math.ceil((east + 180) / 360 * size) - 1);
    const y0 = clip(Math.floor(tileY(north, size)));
    const y1 = clip(Math.ceil(tileY(south, size)) - 1);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > maxTiles) throw new PMTilesTileBudgetError();
    const layers = typeof options.layers === 'function' ? options.layers(zoom) : options.layers;
    const [{ VectorTile }, { default: Pbf }] = await Promise.all([import('@mapbox/vector-tile'), import('pbf')]);
    const seen = new Set<string>();
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const response = await archive.getZxy(zoom, x, y, context.signal);
        context.signal.throwIfAborted();
        if (!response) continue;
        const tile = new VectorTile(new Pbf(response.data));
        const features: Feature[] = [];
        for (const [name, layer] of Object.entries(tile.layers)) {
          if (layers && !layers.includes(name)) continue;
          for (let i = 0; i < layer.length; i++) {
            const feature = withId(layer.feature(i).toGeoJSON(x, y, zoom) as Feature, options.idField);
            feature.id = JSON.stringify([name, feature.id]);
            if (!options.keepTileFragments) {
              const key = featureKey(feature);
              if (seen.has(key)) continue;
              seen.add(key);
            }
            features.push(feature);
          }
        }
        yield features;
      }
    }
  }, bboxZoom);
}
