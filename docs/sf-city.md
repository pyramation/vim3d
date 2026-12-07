# Build a live San Francisco scene

Start with terrain and building massing for one view, then add parks, street
trees, and analysis neighborhoods as separate layers. The same local geometry
can be previewed in Three.js and baked into a scene for Blender Cycles. The
data comes from the public sources at runtime; no city dump is needed.

For an agent, use the [`vim3d-city-gis` skill](../.agents/skills/vim3d-city-gis/SKILL.md).
This workflow uses the JavaScript [Spec 2 toolchain](SPEC-2.md), not the native
Vim3D executable.

## Start with one view

Use Node.js 22+, pnpm 10.12.2, and, for the final render, Blender 4.2 LTS or
newer. Build from the checkout so the CLI and data plugins match this guide.

~~~sh
git clone git@github.com:pyramation/vim3d.git
cd vim3d/js
pnpm install --frozen-lockfile
pnpm --filter @vim3d/cli... --filter @vim3d/blender... -r build
cd packages/cli
export SF_OUT="$(mktemp -d)"
~~~

Run this from `js/packages/cli`. It fetches one Civic Center / Market Street
view, uses one terrain grid for the ground and building bases, and writes a
disposable local Spec 2 file. The small building budget and simple-ring filter
make this a massing preview, not a complete building survey.

~~~sh
node --input-type=commonjs <<'JS'
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { geodeticToScene } = require('@vim3d/core');
const { readTerrarium, socrataGeoJSON } = require('@vim3d/tiles');

async function main() {
  const bbox = [-122.424, 37.771, -122.415, 37.778];
  const origin = { lat: 37.7745, lon: -122.4195, elevation: 0 };
  const signal = AbortSignal.timeout(30_000);
  const dem = await readTerrarium({
    bbox, origin, zoom: 14, spacing: 20, maxTiles: 8,
    url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  }, { signal });
  const buildings = socrataGeoJSON('https://data.sf.gov/resource/ynuv-fyni.geojson', {
    geomField: 'shape', idField: 'sf16_bldgid', properties: ['hgt_median_m'],
    pageSize: 200, maxFeatures: 400,
  });
  const scene = [
    'vim3d 2',
    `world origin ${origin.lat} ${origin.lon} ${origin.elevation}`,
    'world datetime 2026-06-15T16:00:00-07:00',
    'world sky lighting on',
    'view transform agx',
    'add camera', 'name city_camera', 'position 550 460 650',
    'camera lookat 0 0 0', 'fovy 55', 'zfar 5000', 'view camera city_camera',
    'node /geo/ground geo:heightfield', `set grid ${JSON.stringify(dem.grid)}`,
    'add geo', 'name ground', 'diffuse 0.28 0.35 0.24 1',
    'connect /geo/ground/geometry /obj/ground/geometry',
  ];

  let fetched = 0, drawn = 0, estimated = 0;
  for await (const batch of buildings.query(bbox, { signal })) {
    fetched += batch.length;
    for (const { geometry, properties } of batch) {
      const polygons = geometry?.type === 'MultiPolygon' ? geometry.coordinates
        : geometry?.type === 'Polygon' ? [geometry.coordinates] : [];
      for (const rings of polygons) {
        if (rings.length !== 1 || rings[0].length < 4) continue;
        const footprint = rings[0].slice(0, -1).map(([lon, lat]) => {
          const [x, , z] = geodeticToScene(origin, lat, lon);
          return [x, z];
        });
        const ground = footprint.map(([x, z]) => dem.height(x, z));
        if (ground.some(y => y === null)) continue;
        const height = Number(properties?.hgt_median_m);
        const measured = Number.isFinite(height) && height > 0;
        if (!measured) estimated++;
        const name = `building_${++drawn}`;
        scene.push(
          `node /geo/${name} geo:extrude`, `set footprint ${JSON.stringify(footprint)}`,
          `set height ${measured ? height : 10}`, `set base ${Math.min(...ground)}`,
          'add geo', `name ${name}`, 'diffuse 0.50 0.39 0.29 1',
          `connect /geo/${name}/geometry /obj/${name}/geometry`,
        );
      }
    }
  }
  if (!drawn) throw new Error('No building massing in this view');
  const output = join(process.env.SF_OUT, 'sf.vim3d');
  writeFileSync(output, scene.join('\n') + '\n');
  console.log(`${output}: ${dem.tileCount} DEM tiles; ${fetched} footprint records, ${drawn} polygon parts drawn (${estimated} with estimated height)`);
  if (fetched === 400) console.warn('Building query reached its 400-record cap; coverage may be incomplete.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
JS
~~~

Check the generated scene, then orbit, pan, and zoom it:

~~~sh
node dist/cli.js check "$SF_OUT/sf.vim3d"
node dist/cli.js view "$SF_OUT/sf.vim3d"
~~~

This first preview navigates the baked slice; it does not fetch at new camera
positions. See [live wiring](#load-as-the-camera-moves) for that step.

## Public SF sources

Each DataSF row points to the city dataset for metadata, coverage, and
attribution. Show credit for DataSF / City and County of San Francisco and
for the [AWS Open Data Terrain Tiles and their upstream sources](https://registry.opendata.aws/terrain-tiles/).
Use the canonical `data.sf.gov` API host: the older `data.sfgov.org` host
redirects, and the Socrata reader rejects redirects.

| Layer | Request URL | Geometry / ID | Suggested use |
| --- | --- | --- | --- |
| Elevation | `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` | Terrarium XYZ PNG | `readTerrarium` for a bounded grid and height sampler. |
| [Building Footprints](https://data.sf.gov/d/ynuv-fyni) | `https://data.sf.gov/resource/ynuv-fyni.geojson` | `shape` / `sf16_bldgid` | `hgt_median_m` is text; parse a positive metre value or label an estimate. A footprint is not a scan of the building. |
| [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq) | `https://data.sf.gov/resource/tkzw-k3nq.json` | numeric `longitude`, `latitude` / `treeid` | Query the coordinate columns and make GeoJSON points. Style by `species` if useful. Inventory entries can include planting sites, not just standing trees. |
| [Recreation and Parks Properties](https://data.sf.gov/d/gtr9-ntp6) | `https://data.sf.gov/resource/gtr9-ntp6.geojson` | `shape` / `objectid` | Boundaries or fills keyed by property. `property_name` is a label. |
| [Analysis Neighborhoods](https://data.sf.gov/d/j2bu-swwd) | `https://data.sf.gov/resource/j2bu-swwd.geojson` | `the_geom` / `nhood` | Labeled boundaries for this dataset's statistical areas, not definitive neighborhood borders. |

Use `socrataGeoJSON(url, { geomField, idField, properties, pageSize, maxFeatures })`
for the three polygon datasets. It adds a SoQL spatial intersection and pages
the bounded result. An intersection returns whole features, not geometry cut to
the view. Clip or omit out-of-coverage parts before draping. Use
`resampleGeoJSON(collection, { topology: true, maxPositions })` after fetching
if you need to reduce boundary detail while preserving exactly shared arcs.
`loadGeoJSON` simplifies after downloading; it does not turn a bulk URL into
a bbox endpoint.

For trees, the inventory's `point` column is text, so it cannot be passed as
`geomField` for a SoQL `intersects` query. For a validated numeric WGS84 bbox,
use this host-side reader instead:

~~~js
async function* queryTrees([west, south, east, north], { signal, maxFeatures = 600 }) {
  const url = new URL('https://data.sf.gov/resource/tkzw-k3nq.json');
  url.searchParams.set('$select', 'treeid,latitude,longitude,species,planttype');
  url.searchParams.set('$where',
    `longitude between ${west} and ${east} AND latitude between ${south} and ${north}`);
  url.searchParams.set('$order', 'treeid, :id');
  for (let offset = 0; offset < maxFeatures;) {
    const limit = Math.min(200, maxFeatures - offset);
    url.searchParams.set('$limit', String(limit));
    url.searchParams.set('$offset', String(offset));
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Tree inventory HTTP ${response.status}`);
    const rows = await response.json();
    yield rows.flatMap(({ treeid, longitude, latitude, ...properties }) => {
      const coordinates = [Number(longitude), Number(latitude)];
      if (!treeid || !longitude || !latitude || !coordinates.every(Number.isFinite)) return [];
      return [{ type: 'Feature', id: treeid, properties, geometry: { type: 'Point', coordinates } }];
    });
    if (rows.length < limit) break;
    offset += rows.length;
  }
}
~~~

Pass batches as a GeoJSON `{ type: 'FeatureCollection', features }` to
[`@vim3d/geojson`](../js/packages/geojson/README.md). Use `toScenePoints` to
place tree markers, `toSceneCurves` for boundaries, and `toSceneFills` for
flat park polygons including holes. To drape points or curves, pass
`{ drape: { heightfield: new Heightfield(dem.grid), onMissing: 'omit' } }`
(`Heightfield` is from `@vim3d/core`). For boundaries, clip crossing segments
to the available grid first if you want to retain partial paths. Fill interiors
do not drape; triangulate and conform a mesh explicitly if you need that.
For buildings with interior rings, use a hole-aware mesh rather than feeding
the rings to `geo:extrude` as independent solids.

## Load as the camera moves

- **Derive the next bbox from the rendered view.** For a custom host, take the
  camera's visible footprint on the ground (cap the horizon to a finite range),
  convert its scene XZ extent corners to WGS84 with `sceneToGeodetic`, and
  intersect with your app's area of interest. Debounce or quantize changes,
  cancel obsolete work with an `AbortController`, and discard results from
  old views. For vector data prefer coarser context at wide zooms and enforce
  page, feature, and vertex budgets; deduplicate IDs within each dataset. Log
  when a layer hits a cap. Keep a bounded cache, not a checked-in dump.
- **Use a stable origin and datum.** Bboxes are `[west, south, east, north]`;
  GeoJSON positions are `[lon, lat]`; `world origin` is `LAT LON ELEV` with an
  ellipsoid elevation. Scene coordinates are metres: +X east, +Y up, −Z
  north. `readTerrarium` returns heights relative to the DEM sample at that
  origin, not ellipsoid heights. Use the same origin across all layers and
  views and a consistent DEM reference when switching zooms. The DEM query
  also needs the origin sample and interpolation neighbors; cap tiles and
  coarsen or narrow requests instead of raising the budget. If you use the
  [`geo:terrarium` scene binding](../js/packages/tiles/README.md#bind-elevation-in-a-scene),
  its declared bbox is loaded once; for moving terrain the host must request a
  new bounded grid and update or replace the rendered terrain.
- **Wire a reusable graph, not a downloader in frame evaluation.**
  [Spec 2 geometry nodes](SPEC-2.md#geometry-nodes) and the
  [FBP storage graph](SPEC-2.md#2-storing-the-graph) preserve typed ports and
  connections. Connect `geo:heightfield.heightfield` to `geo:height-sample`
  or `geo:drape`, and a height sample to `geo:extrude.base`. Keep data readers,
  schema mappings and view/cancellation policy in the host. Share the projected
  footprint/mesh conversion separately from the preview renderer.

### Stream vector tiles in the CLI or your own viewer

For the CLI, register a host builder type (here `geo:sf-buildings`, not a
built-in). Wire a bounded descriptor to it in a Spec 2 scene:

~~~vim3d
node /geo/buildings-data source:tiles
set config {"kind":"socrata","url":"https://data.sf.gov/resource/ynuv-fyni.geojson","geomField":"shape","idField":"sf16_bldgid","properties":["hgt_median_m"],"bounds":[-122.53,37.70,-122.35,37.84],"origin":{"lat":37.7745,"lon":-122.4195,"elevation":0},"minZoom":13,"maxZoom":17,"pageSize":200,"maxFeatures":400}
node /geo/buildings geo:sf-buildings
connect /geo/buildings-data/source /geo/buildings/source
~~~

Run `node dist/cli.js view path/to/live.vim3d --builders path/to/builders.mjs`
from `js/packages/cli`. The
[builder module](../js/packages/cli/README.md#streamed-geometry-in-the-threejs-viewer)
must be a self-contained ES module for both Node and the browser. Default-export
an array of registrations like `{ type: 'geo:sf-buildings', build }`.
`build({ features }, { origin, props })` maps a tile's features to a fresh
Three.js object or a promise for one. Use the same footprint projection as in
the quickstart and `createExtrudeGeometry(footprint, height, base)` from
`@vim3d/threejs` to make meshes. The builder context does not supply
terrain. For a fixed DEM in the CLI, register a prop such as
`{ name: 'grid', type: 'object' }`, set it on the builder with the same
grid JSON as the ground, and sample `new Heightfield(props.grid)` for
building bases. In a custom host, the builder can close over the host's
terrain sampler. Keep the builder's geometry work separate from data
fetching; the loader chooses visible cells, aborts obsolete
requests and owns the returned render resources. Named secondary
`sourcePorts` can read parks or neighborhoods at the primary cell's bbox
when the builder needs them. Use the host tree reader for the numeric
coordinate endpoint; it is not a built-in `kind: 'socrata'` spatial binding.

In an embedded viewer, use [`Vim3DPlayer` and `Vim3DViewControls`](../js/packages/threejs/README.md).
Pass `builders.contexts()` to `compileScene` (or `fromStorageGraph`) and call
`attachTileBuilders(player, scene, builders)` from
[`@vim3d/tiles/three`](../js/packages/tiles/README.md#threejs-player).
For host-managed layers, use `TileLoader.fromSource` /
`updateSourceView([{ bbox, zoom }])` or call the readers directly; don't run
both request paths for the same layer. Dispose the controls, player, and
host-owned loads when leaving the view. Serve over HTTP(S); if a data
endpoint doesn't allow your browser origin, use a same-origin server that
enforces the same bbox and budgets.

## Render the chosen view in Cycles

Keep the camera, terrain, building base heights and world time from the chosen
view. Bake its bounded geometry to a local Spec 2 scene (as in the quickstart):
`geo:heightfield` for the grid, `geo:extrude` or `geo:mesh` for buildings,
and ordinary geo objects for the other layers. `vim3d-blender` does not run
the interactive tile host, fetch a `geo:terrarium` binding, or see attached
Three.js objects. It evaluates the baked geometry via core and renders with
Cycles; the sun casts traced shadows and bounce light, and
`world sky lighting on` illuminates the scene from a sampled environment.

From `js/packages/cli`, render a small frame, verify framing, shadows and terrain
contact, and only then increase size and samples:

~~~sh
node ../blender/dist/cli.js "$SF_OUT/sf.vim3d" -o "$SF_OUT/preview.png" \
  --frame 0 --width 640 --height 360 --samples 16
node ../blender/dist/cli.js "$SF_OUT/sf.vim3d" -o "$SF_OUT/final.png" \
  --frame 0 --width 1600 --height 900 --samples 128
~~~

Set `BLENDER` or pass `--blender PATH` if Blender isn't on `PATH`.
Use geometry and solid materials for matching previews:
[`@vim3d/blender`](../js/packages/blender/README.md) does not render textures yet.
Keep the generated scene and fetched data out of git.

## Ready-to-paste agent brief

> Use the [Vim3D city GIS skill](https://github.com/pyramation/vim3d/blob/master/.agents/skills/vim3d-city-gis/SKILL.md)
> and [San Francisco guide](https://github.com/pyramation/vim3d/blob/master/docs/sf-city.md)
> to build me a small interactive 3D San Francisco app. Start at Civic Center
> and fetch only the current view: AWS Terrarium elevation and DataSF building
> footprints, street trees, parks, and analysis neighborhoods. Use one local
> metre frame, drape markers and boundaries where terrain is available, and
> label estimated building heights and incomplete coverage. Make the readers,
> geometry conversions, and Vim3D/FBP nodes reusable; cancel stale requests and
> don't commit downloaded data. Give me an interactive Three.js preview and
> a Blender Cycles still of the same camera view, with the commands to
> reproduce both, source credits, and a note on what you verified.
