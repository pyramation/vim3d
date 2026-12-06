import type { Feature } from '@vim3d/geojson';
import { ByteBuffer } from 'flatbuffers';
import type { CrsMeta } from 'flatgeobuf/lib/mjs/crs-meta.js';

import { collection, type FeatureIdOptions, type FeatureSource, readRange, sourceURL, validateQuery, withId } from './source.js';

async function loadCodec() {
  const { HEADER_MAX_BUFFER_SIZE, magicbytes } = await import('flatgeobuf/lib/mjs/constants.js');
  const { fromByteBuffer } = await import('flatgeobuf/lib/mjs/header-meta.js');
  const { calcTreeSize, streamSearch } = await import('flatgeobuf/lib/mjs/packedrtree.js');
  const { Feature: BinaryFeature } = await import('flatgeobuf/lib/mjs/flat-geobuf/feature.js');
  const { fromFeature } = await import('flatgeobuf/lib/mjs/geojson/feature.js');
  return { HEADER_MAX_BUFFER_SIZE, magicbytes, fromByteBuffer, calcTreeSize, streamSearch, BinaryFeature, fromFeature };
}

let codec: ReturnType<typeof loadCodec> | undefined;

function isWGS84(crs: CrsMeta | null): boolean {
  if (!crs || !Object.values(crs).some(Boolean) || crs.code === 4326) return true;
  if (crs.org?.toUpperCase() === 'OGC' && crs.code_string?.toUpperCase() === 'CRS84') return true;
  const wkt = crs.wkt?.trim() ?? '';
  return /^(?:GEOGCS|GEOGCRS|GEODCRS)\s*\[/i.test(wkt)
    && /,\s*(?:AUTHORITY|ID)\s*\[\s*"OGC"\s*,\s*"CRS84"\s*\]\s*\]$/i.test(wkt);
}

/** Read an indexed FlatGeobuf file in WGS84. */
export function flatGeobuf(input: string | URL, options: FeatureIdOptions = {}): FeatureSource {
  const url = sourceURL(input);
  return async (query, context) => {
    validateQuery(query);
    context.signal.throwIfAborted();
    const {
      HEADER_MAX_BUFFER_SIZE, magicbytes, fromByteBuffer, calcTreeSize, streamSearch, BinaryFeature, fromFeature,
    } = await (codec ??= loadCodec());
    const bytes = async (offset: number, length: number) => (await readRange(url, offset, length, context)).data;
    const prefixSize = magicbytes.length + 4;
    const prefix = await bytes(0, prefixSize);
    const magic = new Uint8Array(prefix, 0, magicbytes.length);
    if (!magic.subarray(0, -1).every((byte, i) => byte === magicbytes[i])) throw new Error('Not a FlatGeobuf file');
    const headerLength = new DataView(prefix).getUint32(magicbytes.length, true);
    if (headerLength < 8 || headerLength > HEADER_MAX_BUFFER_SIZE) throw new Error('Invalid FlatGeobuf header size');
    const headerBytes = new Uint8Array(4 + headerLength);
    headerBytes.set(new Uint8Array(prefix, magicbytes.length));
    headerBytes.set(new Uint8Array(await bytes(prefixSize, headerLength)), 4);
    const header = fromByteBuffer(new ByteBuffer(headerBytes));
    if (header.featuresCount === 0) return collection([]);
    if (!header.indexNodeSize) throw new Error('FlatGeobuf bbox queries require a spatial index');
    if (!isWGS84(header.crs)) throw new Error('FlatGeobuf bbox queries require WGS84 coordinates');
    const treeOffset = prefixSize + headerLength;
    const featureOffset = treeOffset + calcTreeSize(header.featuresCount, header.indexNodeSize);
    const [minX, minY, maxX, maxY] = query.bbox;
    const features: Feature[] = [];
    for await (const [offset, id] of streamSearch(header.featuresCount, header.indexNodeSize, { minX, minY, maxX, maxY },
      (start, size) => bytes(treeOffset + start, size))) {
      const start = featureOffset + offset;
      const prefix = await bytes(start, 4);
      const length = new DataView(prefix).getUint32(0, true);
      const featureBytes = new Uint8Array(4 + length);
      featureBytes.set(new Uint8Array(prefix));
      featureBytes.set(new Uint8Array(await bytes(start + 4, length)), 4);
      const binary = BinaryFeature.getSizePrefixedRootAsFeature(new ByteBuffer(featureBytes));
      features.push(withId(fromFeature(id, binary, header) as Feature, options.idProperty));
    }
    return collection(features);
  };
}
