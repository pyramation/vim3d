# @vim3d/geojson

Fetch GeoJSON when a scene loads and resample it so heavy city and
neighborhood boundaries stay light enough to render. The data is never bundled
or committed: the host fetches it at load time and decides whether to keep it.

```ts
import { loadGeoJSON, toSceneCurves } from '@vim3d/geojson';
import { createGeometry } from '@vim3d/threejs';

const neighborhoods = await loadGeoJSON('https://example.com/neighborhoods.geojson', {
  maxPositions: 5000,
});

const origin = { lat: 37.7749, lon: -122.4194, elevation: 0 };
for (const curve of toSceneCurves(neighborhoods, origin)) {
  const line = createGeometry(curve.geometry); // a three.js line in Vim3D world space
}
```

A public neighborhoods file of about 1.7 MB (41 polygons, 42,667 positions)
comes out of `maxPositions: 5000` with all 41 polygons kept.

## API

- `loadGeoJSON(url, options)`: fetches with `createFetch()` from
  [@constructive-io/fetch](https://www.npmjs.com/package/@constructive-io/fetch)
  (pass `fetch` to use another), checks the response is GeoJSON, then
  resamples it. Takes `signal` and `headers` too.
- `resampleGeoJSON(input, { tolerance, maxPositions })`: Douglas-Peucker
  simplification of every line and ring, with no dependencies. `tolerance` is
  in coordinate units (degrees for WGS84). `maxPositions` finds the smallest
  tolerance that fits the budget. Points are kept; polygons, holes and
  features that collapse below four positions are dropped.
- `toSceneCurves(input, origin, { elevation })`: lines and polygon rings as
  `curve` geometries in the Vim3D `world` frame around `origin` (x east, y up,
  -z north), with each feature's `properties` and `id`.
- `simplifyLine`, `simplifyRing`, `countPositions`, `bbox`, `eachPosition`.
