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
  coverage. Obsolete work is aborted; custom decoders should honor
  `context.signal`. Failed tiles are retried on leaving and re-entering
  selection, not on every frame.
- The cache keeps the least recently used inactive tiles up to `cacheSize`
  entries total. Visible tiles and detail tiles waiting for sibling coverage are
  pinned and may exceed that limit. Pass `updateView(undefined)` to clear the
  view, or `dispose()` to abort outstanding work and release the cache. The host
  owns any geometry or other renderer resources it creates.

## Three.js player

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
references stable. The attachment
mounts visible groups, keeps cached groups detached, and disposes geometry and
materials after no mounted or cached tile group uses them. Material textures
stay host-owned unless released by an object's own disposer. Custom object
disposers wait until no live tile group references their geometry, materials,
or textures. Visible tile groups participate in player
bounds and shadow fitting. If a custom renderer does not implement
`getSize`, pass `getViewportHeight` in pixels. Call `attachment.dispose()`
to detach early; disposing the player also cleans it up.
