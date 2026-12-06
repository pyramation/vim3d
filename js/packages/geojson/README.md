# @vim3d/geojson

Fetch GeoJSON when a scene loads and resample it so heavy city and
neighborhood boundaries stay light enough to render. The data is never bundled
or committed: the host fetches it at load time and decides whether to keep it.

```ts
import * as THREE from 'three';
import { loadGeoJSON, toSceneCurves } from '@vim3d/geojson';

const neighborhoods = await loadGeoJSON('https://example.com/neighborhoods.geojson', {
  maxPositions: 5000,
});

const origin = { lat: 37.7749, lon: -122.4194, elevation: 0 };
const material = new THREE.LineBasicMaterial();
for (const curve of neighborhoods ? toSceneCurves(neighborhoods, origin) : []) {
  const points = curve.geometry.vertices!.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  scene.add(curve.closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material));
}
```

In a browser the URL must send CORS headers for your origin, or be proxied
through it.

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
- `resampleGeoJSON(input, { topology: true })` (also on `loadGeoJSON`): cuts
  lines and rings into arcs where they meet and simplifies each arc once, so
  a border two neighborhoods share stays identical in both. Only positions
  that match exactly count as shared.
- `borders(input)`: every line and ring edge once, as a `MultiLineString`, so
  shared borders draw once:
  `toSceneCurves(borders(neighborhoods), origin)`.
- `toSceneCurves(input, origin, { elevation })`: lines and polygon rings as
  `curve` geometries in the Vim3D `world` frame around `origin` (x east, y up,
  -z north), with each feature's `properties` and `id`.
- `toScenePoints(input, origin, { elevation })`: every `Point` and
  `MultiPoint` position in the same frame, with its feature's `properties`
  and `id`, for labels, trees and other markers.
- `toSceneFills(input, origin, { elevation })`: each polygon (each
  `MultiPolygon` part on its own) as a flat, upward-facing `mesh` geometry
  with its holes cut out, triangulated with
  [earcut](https://www.npmjs.com/package/earcut). It has the same
  `positions`/`indices` shape the `geo:mesh` node outputs.
- `toSceneRibbons(input, origin, { width, widthProperty, elevation })`: each
  line as a flat, upward-facing strip around its centerline, for streets.
  The width is in metres: `properties[widthProperty]` when it is a positive
  number, else `width` (default 1). Corners are mitered up to twice the half
  width and beveled past that, or when a short segment would make the strip
  fold. A line that ends where it starts joins up.
- `simplifyLine`, `simplifyRing`, `countPositions`, `bbox`, `eachPosition`.

### Drape points, curves, and ribbons

Pass `{ drape: { heightfield, spacing, offset, onMissing } }` to
`toScenePoints`, `toSceneCurves`, or `toSceneRibbons`. Build
`heightfield` with `new Heightfield(grid)` from `@vim3d/core`; the grid
must already be in the projected scene frame used by the GeoJSON
conversion. Draping replaces projected Y (including input altitudes)
with the sampled Y plus `offset` (default 0). `spacing` is the maximum
horizontal step in metres and defaults to the smaller grid spacing.
It inserts additional samples at terrain triangle boundaries and keeps
the feature's properties and ID. Missing terrain throws by default; use
`onMissing: 'omit'` to omit the affected point, curve or ribbon without
bridging holes. Only ribbon edges conform; `toSceneFills` does not drape.
