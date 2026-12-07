# @vim3d/tiles

An opt-in loader for streaming spatial data. It walks a [v1 tileset](TILESET.md)
and requests only tiles needed for the current view, plus available coarser
levels as fallbacks. It does not depend on a renderer.

```ts
import { geoJSONDecoder, TileLoader, type TileView } from '@vim3d/tiles';

const loader = await TileLoader.open('https://example.com/acme/map/v1/tileset.json', {
  decode: geoJSONDecoder(),
  maxConcurrent: 4,
  cacheSize: 64,
  onChange: tiles => {
    // Replace the rendered tile set. Use tile.data and loader.manifest.origin
    // with @vim3d/geojson's toScenePoints, toSceneCurves or toSceneFills.
  },
  onError: (error, tile) => console.error(tile.id, error),
});

function renderView(view: TileView) {
  loader.updateView(view); // Call when the camera or viewport changes.
}
```

- Pass the camera's inward-facing frustum planes in tileset scene coordinates,
  and a `maxScreenSpaceError` in pixels. A perspective view takes
  `pixelsPerMetreAtUnitDistance = viewportHeight / (2 * tan(verticalFov / 2))`
  and the camera position; an orthographic view takes
  `pixelsPerMetre = viewportHeight / visibleWorldHeight`. Use the effective
  field of view or visible height after zoom. An empty plane list disables
  frustum culling.
- `TileLoader.open` fetches and validates a manifest; pass an absolute HTTP(S)
  URL and optionally a `signal` for that request. If you already have the
  manifest JSON, use `new TileLoader(json, manifestUrl, options)`.
  Pass `fetch` to override the transport, or `decode(response, context)` to
  interpret other payload formats. The default GeoJSON decoder uses
  `@vim3d/geojson`; pass resampling options to `geoJSONDecoder(options)`.
- `loader.visible` and `onChange` give the complete renderable set, not a
  partial update. A parent stays visible until its visible child branches have
  coverage. For GeoJSON manifest tiles, the first visible copy of a feature
  with the same stable ID and pre-resampling geometry wins; distinct clipped pieces of the
  same feature are kept. If the owning tile leaves view, another visible tile
  can take over from its cached data. Features without IDs are not deduplicated.
  Obsolete work is aborted; custom decoders should honor
  `context.signal`. Failed tiles are retried on leaving and re-entering
  selection, not on every frame.
- The cache keeps the least recently used inactive tiles up to `cacheSize`
  entries total. Visible tiles and detail tiles waiting for sibling coverage are
  pinned and may exceed that limit. Pass `updateView(undefined)` to clear the
  view, or `dispose()` to abort outstanding work and release the cache. The host
  owns any geometry or other renderer resources it creates.

## Standard sources without a tileset manifest

```ts
import { socrataGeoJSON, TileLoader } from '@vim3d/tiles';

const reader = socrataGeoJSON('https://example.com/resource/abcd-1234.geojson', {
  geomField: 'the_geom',
  idField: 'objectid',
  attribution: 'Example dataset',
  properties: zoom => zoom < 14 ? ['name'] : ['name', 'height'],
  maxFeatures: zoom => zoom < 14 ? 500 : 2500,
});
const loader = TileLoader.fromSource(reader, { lon: -122.42, lat: 37.78, elevation: 0 }, {
  onChange: tiles => { /* Render each tile.data FeatureCollection. */ },
});
loader.updateSourceView([{ bbox: [-122.43, 37.77, -122.41, 37.79], zoom: 13 }]);
```

Pass the current WGS84 `[west, south, east, north]` bbox and optional zoom, or multiple
tile bboxes (split views crossing the antimeridian). Each loaded result has its
`query`; the manifest origin is available for projection, but source views
don't use the v1 manifest tree or scene-space tile bounds. The loader aborts
obsolete queries and deduplicates stable IDs across visible results, keeping
the first copy. Pass `[]` to clear the view. Each reader exposes its
`attribution` and a `query(bbox, { signal, zoom, fetch })` async iterable.
Iterate with `for await` to get one batch at a time without buffering a full
query. Use `idField` for IDs stored in properties; use sources with IDs stable
across views. Built-in readers reject features without a usable ID.

For serialized bindings, `createReader(config)` uses the same options with
`kind` (`flatgeobuf`, `pmtiles`, `ogc-features`, or `socrata`) and a `url` string.
It accepts numeric limits and arrays of properties or layers, but not
functions. The caller uses `bounds` and `origin` for view planning and passes
only selected bboxes to the reader. Optional `minZoom` and `maxZoom` constrain
the reader's level of detail.

- `flatGeobuf(url)` uses the file's spatial index and HTTP byte ranges. Use an
  indexed WGS84 file.
- `pmTiles(url)` decodes MVT from the overlapping XYZ tiles, at the requested
  zoom clamped to the archive. If zoom is omitted, it chooses a zoom based on
  the bbox's Web Mercator extent. Tune `maxTiles` (default 64) and optionally
  select MVT layers for decoding. MVT is tile-granular, so a fetched tile can
  contain features outside the view. Use IDs stable across tiles within each
  layer; MVT IDs are namespaced by layer, and duplicate clipped pieces are not
  merged.
- `ogcApiFeatures(itemsUrl)` sends `bbox` on the first request and follows
  same-collection `next` links as provided by the service. An unsuccessful page
  fails the query. Use `properties` only if the service supports that parameter.
- `socrataGeoJSON(resourceUrl)` supports DataSF's spatial `.geojson` datasets.
  It combines the bbox intersection with any existing `$where` and pages with
  `$limit` and `$offset`. Set `geomField` if the geometry column isn't
  `the_geom`.

The two API readers default to 1,000 features per page and at most 10,000 per
query; set a smaller `maxFeatures` or attribute selection for overview zooms.
They use zoom 0 for level-of-detail options when no zoom is supplied, unless
the reader is configured with a higher `minZoom`.
The binary readers require HTTP 206 and `Content-Range` (expose it via CORS
on cross-origin hosts); they never fall back to downloading the full file.

## Terrarium elevation

`readTerrarium(config, { signal, fetch? })` reads the Terrarium XYZ PNG
tiles needed by a bounded elevation grid:

```ts
import { readTerrarium } from '@vim3d/tiles';

const dem = await readTerrarium({
  url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  bbox: [-122.43, 37.77, -122.39, 37.80],
  zoom: 12,
  origin: { lat: 37.79, lon: -122.41, elevation: 0 },
}, { signal: AbortSignal.timeout(30_000) });
const ground = dem.height(100, -50);
```

`bbox` is a local WGS84 rectangle `[west, south, east, north]`, projected into
its enclosing metric scene rectangle. Split requests crossing the antimeridian.
For an existing metric view, supply `sceneBounds` instead. Returned `bounds`
and input `sceneBounds` use `[minX, minZ, maxX, maxZ]` in metres (+X east,
−Z north). Grid spacing defaults to at most 40 m, and adjacent pixels are
bilinearly sampled across tile seams. `height(x, z)` samples the same
triangles as the returned Vim3D `grid`. It returns `null` outside coverage;
tile request or decoding failures reject the read rather than inventing heights.

The returned `datum` is the source DEM height sampled at the scene origin.
Grid and sampler heights are metres **relative to that sample** (+Y up), not
WGS84 ellipsoid elevations. No vertical datum conversion is performed. The
origin's ellipsoid elevation is used only in the horizontal coordinate transform.

The reader deduplicates tile requests and rejects a grid that needs more than
24 tiles (including the datum and interpolation neighbors); use `maxTiles`
to lower the budget. The grid is limited to 1,000,000 samples. Tile URLs must use
HTTPS and contain all three XYZ tokens. Redirects are disabled, and responses
are capped at 1 MiB and checked for a non-interlaced 256×256 PNG header and
valid chunk framing before decoding.

### Bind elevation in a scene

Declare a `source:tiles` and wire its `source` port as with other tile sources:

```vim3d
node /geo/dem source:tiles
set config {"kind":"terrarium","url":"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png","bbox":[-122.43,37.77,-122.39,37.80],"zoom":12,"origin":{"lat":37.79,"lon":-122.41,"elevation":0}}
node /geo/elevation geo:terrarium
node /geo/ground geo:heightfield
add geo
name terrain
connect /geo/dem/source /geo/elevation/source
connect /geo/elevation/grid /geo/ground/grid
connect /geo/ground/geometry /obj/terrain/geometry
```

For a custom host, create an `ElevationSources` per scene. Pass
`{ contexts: elevation.contexts(existingContexts) }` to `compileScene` or
`fromStorageGraph`, and then await `elevation.load(compiledScene, { signal })`
before evaluating or starting a player. To combine with feature tile builders,
pass `builders.contexts(existingContexts)` into `elevation.contexts`.
The DEM is fetched once per bound source for the declared bbox, not recomputed
per frame or expanded with camera movement. Its grid also works with
`geo:height-sample` and `geo:drape`. The CLI supports the binding in
`eval`, `render`, and the default Three.js `view` (not `view --blocks`).

## Camera-driven query tiles

`openQueryTiles(config, reader, options)` takes a standard reader and a
serializable `QueryTileSourceConfig` with WGS84 bounds and an origin. Call
`loader.updateView(view)` to query only visible cells in an implicit quadtree.
The loader aborts obsolete queries, deduplicates stable feature IDs within
and across visible tiles, and stops reading at the feature limit. A view
that frames the entire extent or is too coarse for detail queries uses the
first bounded query level at or above `minZoom`. The loader never queries
the unsplit root extent. If finer cells exceed the visible-tile budget,
the loader tries coarser cells within the configured zoom range.
`elevationBounds` gives the min/max WGS84 ellipsoid heights in metres for culling.

## Three.js player

For a scene with `source:tiles`, register tile builders with
`new TileBuilders()` from `@vim3d/tiles/builders.js` and call
`builders.register('geo:buildings', build, props)`. Pass
`{ contexts: builders.contexts(existingContexts) }` to both `compileScene`
and `fromStorageGraph`. Built-in geo registration supplies `source:tiles`;
the registry adds the builder's object input `source` without replacing an
existing static evaluator or its other inputs. A node wired only for streaming
skips static evaluation unless another node uses its outputs; its tiles are
built by the registered builder. Wire the two ports in the scene:

```
connect /geo/parcels/source /geo/buildings/source
```

After the player starts, call `attachTileBuilders(player, scene, builders)`
from the Three.js entry. It resolves the reader for each wired source and
passes `build({ id, source, features }, { origin, props })` the tile ID,
source URL, tile features and builder node props. Return a fresh Three.js
object or a promise for one. The adapter owns the returned render resources.
It exposes a detach function and also detaches when the player is disposed
or the optional `signal` aborts.

To use more than one dataset in a builder, declare named secondary object
inputs with `builders.register('geo:buildings', build, props, ['streets'])`.
For `vim3d-cli view --builders`, the equivalent registration is
`{ type: 'geo:buildings', build, props, sourcePorts: ['streets'] }`. Use
ordinary Spec 2 connections (and ordinary storage-graph connect edges):

```vim3d
connect /geo/footprints/source /geo/buildings/source
connect /geo/streets/source /geo/buildings/streets
```

With both inputs wired, the builder receives
`{ id, source, features, sources: { source: features, streets } }`.
`source` and `features` still describe the primary dataset. Unwired secondary
ports are omitted. With no secondary connection, the tile object is unchanged.

The primary source sets the grid, scene origin, cell bbox and requested zoom.
By default, secondary readers receive that exact bbox. Set `"marginMeters": 250`
in a secondary source's `config` to also fetch context near the cell edges.
The finite, nonnegative margin is an approximate WGS84 distance in metres;
a positive margin expands the bbox without wrapping and clips it to the
secondary bounds. It never changes the primary bbox or requested zoom.
Skip secondary requests with no overlap or that would query the entire
secondary extent. Reads share the cell's abort signal and run in sequence
within the existing concurrent-cell budget. Each input has its own feature
budget and ID deduplication within a cell. Primary features are also deduplicated
across visible cells; secondary features remain available in every cell that
needs them for context. A cell waits for all its reads. Secondary query
failures or skipped reads supply an empty array; a primary failure still fails
the cell.

### Detail budget across tiles

A per-build cap ("detail the first 200 buildings") resets in every cell, so
the same feature can be detailed in one tile and plain in another. Declare
`detailBudget` on a registration instead, either fixed or derived from the
builder node's props:

```ts
const builders = new TileBuilders([{
  type: 'geo:buildings', build, props: [{ name: 'detailShare', type: 'number' }],
  detailBudget: props => ({ share: props.detailShare as number }),
}]);
```

`attachTileBuilders` then creates one `DetailBudget` per binding and passes it
to every build of that binding as `ctx.budget`, for as long as the attachment
lives (all cells, tile evictions and camera moves). Call
`budget.allows(feature)` (or pass the stable ID) to decide whether a feature
gets detail:

- `share` (0–1, default 1) admits a feature when `detailRank(id) < share`.
  `detailRank` is a stable hash of the ID in [0, 1), so the answer is the same
  in every cell, view and load order, and in a static build that uses
  `new DetailBudget({ share })` over the whole district. No unseen features
  are fetched or counted.
- `rank` (default `detailRank`) replaces the hash with your own stable rank
  in [0, 1], called as `rank(id, feature)` (`feature` is undefined when you
  pass an ID). A rank of 1 never gets detail. To match a static build that
  details the first N eligible features in district order, rank by that
  order and set `share` to N over the eligible count:

  ```ts
  const order = new Map(districtOrder.map((id, i) => [id, i]));
  const detailBudget = {
    share: 200 / order.size,
    rank: (id: string | number) => order.has(String(id)) ? order.get(String(id))! / order.size : 1,
  };
  ```

- `limit` (default unlimited) caps the distinct IDs granted over the budget's
  lifetime. The first answer for each ID stands, so a feature never changes
  detail between cells, but which features fill the limit depends on the
  order cells load. Choose detailed features with `share` and `rank`, which
  never depend on load order, and use `limit` only as a ceiling.

Import `attachThreeTiles` from `@vim3d/tiles/three` (native ESM:
`@vim3d/tiles/esm/three.js`). This optional entry uses the player's render
camera and viewport, including camera-only redraws. Install `three` when
using this entry; the main entry does not import it.

```ts
const attachment = await attachThreeTiles(player, manifestUrl, {
  decode: geoJSONDecoder(),
  createGroup: ({ data }, origin) => buildTileGroup(data, origin),
});
```

Return a fresh Three.js group per tile from `createGroup` and keep its resource
references stable. The attachment mounts visible groups, keeps cached groups
detached, rebuilds a group when its owned features change, and disposes its
geometry, materials and textures after no mounted
or cached tile group uses them. It does not invoke custom object disposers.
Visible tile groups participate in player
bounds and shadow fitting. If a custom renderer does not implement
`getSize`, pass `getViewportHeight` in pixels. Call `attachment.dispose()`
to detach early; disposing the player also cleans it up.
