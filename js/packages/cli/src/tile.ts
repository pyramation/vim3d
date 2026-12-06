import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { geodeticToScene } from '@vim3d/core';
import { type Feature, type FeatureCollection, eachPosition } from '@vim3d/geojson';

type Origin = Parameters<typeof geodeticToScene>[0];
type Bounds = [number, number, number, number, number, number];
type Item = { feature: Feature; bounds: Bounds; positions: number };
type Tile = { id: string; bounds: Bounds; geometricError: number; url?: string; children?: Tile[] };
type Limits = { maxFeatures: number; maxPositions: number; maxDepth: number };

const emptyBounds = (): Bounds => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];

function include(bounds: Bounds, lower: readonly number[], upper: readonly number[], offset = 0): void {
  for (let axis = 0; axis < 3; axis++) {
    bounds[axis] = Math.min(bounds[axis], lower[axis]);
    bounds[axis + 3] = Math.max(bounds[axis + 3], upper[axis + offset]);
  }
}

export function tileGeoJSON(input: string, out: string, origin: Origin, limits: Limits): void {
  const collection: FeatureCollection & { attribution?: unknown } = JSON.parse(readFileSync(input, 'utf8'));
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features) || !collection.features.length) {
    throw new Error('Expected a nonempty GeoJSON FeatureCollection');
  }
  let skipped = 0;
  const items = collection.features.flatMap((feature, index): Item[] => {
    if (feature?.type !== 'Feature' || feature.geometry === undefined) throw new Error(`Feature ${index} needs a geometry`);
    if (feature.geometry === null) {
      skipped++;
      return [];
    }
    const bounds = emptyBounds();
    let positions = 0;
    eachPosition(feature, position => {
      if (!Array.isArray(position) || position.length < 2 || position.length > 3 ||
          !position.every(Number.isFinite) || Math.abs(position[0]) > 180 || Math.abs(position[1]) > 90) {
        throw new Error(`Feature ${index} has an invalid WGS84 position`);
      }
      const [lon, lat, height = origin.elevation] = position;
      const scene = geodeticToScene(origin, lat, lon, height);
      if (!scene.every(Number.isFinite)) throw new Error(`Feature ${index} has an invalid projected position`);
      positions++;
      include(bounds, scene, scene);
    });
    if (!positions || positions > limits.maxPositions) throw new Error(`Feature ${index} is empty or exceeds --max-positions`);
    return [{ feature, bounds, positions }];
  });
  if (skipped) console.error(`Skipped ${skipped} feature(s) with null geometry`);
  if (!items.length) throw new Error('No located features to tile');
  const payloads = new Map<string, Item[]>();
  const center = (bounds: Bounds, axis: number) => bounds[axis] * 0.5 + bounds[axis + 3] * 0.5;
  function split(items: Item[], id: string, depth: number): Tile {
    const bounds = emptyBounds();
    let positions = 0;
    for (const item of items) {
      include(bounds, item.bounds, item.bounds, 3);
      positions += item.positions;
    }
    if (items.length <= limits.maxFeatures && positions <= limits.maxPositions) {
      const url = `tiles/${id}.geojson`;
      payloads.set(url, items);
      return { id, bounds, geometricError: 0, url };
    }
    const centers = emptyBounds();
    for (const item of items) {
      const point = [center(item.bounds, 0), 0, center(item.bounds, 2)];
      include(centers, point, point);
    }
    if (depth === limits.maxDepth || (centers[0] === centers[3] && centers[2] === centers[5])) {
      throw new Error(`Tile ${id} cannot fit the limits; increase the tile limits or split the source`);
    }
    const buckets: Item[][] = [[], [], [], []];
    for (const item of items) {
      const east = center(item.bounds, 0) >= center(centers, 0);
      const south = center(item.bounds, 2) >= center(centers, 2);
      buckets[Number(east) + 2 * Number(south)].push(item);
    }
    const children = buckets.flatMap((bucket, quadrant) => bucket.length ? [split(bucket, id + quadrant, depth + 1)] : []);
    const geometricError = Math.max(
      Math.hypot(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2]),
      ...children.map(child => child.geometricError),
    );
    const url = `tiles/${id}.geojson`;
    const sample: Item[] = [];
    let samplePositions = 0;
    for (const bucket of buckets) {
      const representative = bucket[0];
      if (!representative || sample.length >= Math.min(limits.maxFeatures, items.length - 1) ||
          samplePositions + representative.positions > limits.maxPositions) continue;
      sample.push(representative);
      samplePositions += representative.positions;
    }
    payloads.set(url, sample);
    return { id, bounds, geometricError, url, children };
  }
  const root = split(items, 'r', 0);
  mkdirSync(out);
  mkdirSync(join(out, 'tiles'));
  for (const [url, items] of payloads) {
    writeFileSync(join(out, url), JSON.stringify({
      type: 'FeatureCollection', attribution: collection.attribution, features: items.map(item => item.feature),
    }));
  }
  writeFileSync(join(out, 'tileset.json'), JSON.stringify({ version: 1, origin, root }, null, 2) + '\n');
}
