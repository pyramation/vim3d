---
name: vim3d-public-data
description: Reference public geometry, GeoJSON, elevation tiles, and other public datasets in Vim3D apps without vendoring downloads. Use to choose a spatial reader, design a source catalog, or fetch only the data a view needs.
---

# Use public data by reference

Commit source references, attribution, schema mappings, and code. Fetch data
at runtime; don't commit downloaded datasets, caches, derived tiles, or baked
scenes containing those datasets. Public access is not a license to reuse:
check the provider's terms and show the required attribution.

Use the [Vim3D specification](https://github.com/pyramation/vim3d/blob/master/docs/SPEC.md)
for the scene's coordinate conventions and geometry graph.

## Describe and verify sources

For each layer, put these facts in a small source catalog maintained by the
app. This is documentation, not a Vim3D config format.

| Record | What to include |
| --- | --- |
| Source | Canonical public endpoint or tile template, provider metadata link, license and attribution |
| Query | Reader or adapter, spatial filter or tile scheme, supported zooms, paging and caps |
| Coverage | Geographic bounds, CRS and axis order, units and vertical datum where relevant |
| Schema | Geometry type and field, stable ID or join key, fields used for styling, nulls and fallbacks |
| Operations | CORS, range or redirect requirements, rate limits, expected freshness and failure behavior |

Try one small bounded request before wiring the app. Check that the server
actually applies the filter or range, and that the response has the geometry,
IDs, coordinates and properties you expect. Use canonical endpoints rather
than URLs that only work via redirects or a provider's download UI.

## Pick the reader that matches the endpoint

| Published data | Runtime path |
| --- | --- |
| GeoJSON API | In [`@vim3d/tiles`](https://github.com/pyramation/vim3d/blob/master/js/packages/tiles/README.md#standard-sources-without-a-tileset-manifest), use `ogcApiFeatures(itemsUrl)` for OGC API Features or `socrataGeoJSON(resourceUrl)` for a supported spatial Socrata `.geojson` resource. Set `idField` if IDs are stored in properties, and `geomField` for Socrata if needed. For another API, implement its server-side bbox or equivalent filter in the host. |
| GeoJSON file or tile | Use [`loadGeoJSON`](https://github.com/pyramation/vim3d/blob/master/js/packages/geojson/README.md) for a small asset or already scoped response; simplification is after download, not a network filter. For large data prefer the publisher's spatial API, tiles, or indexed archive over a bulk file. |
| Indexed vectors | Use `flatGeobuf(url)` for indexed WGS84 FlatGeobuf or `pmTiles(url)` for an archive of MVT vector tiles. Use only overlapping ranges or tiles. The readers require HTTP 206 and `Content-Range`, including CORS exposure in the browser; they don't fall back to a whole-file download. |
| Vim3D v1 tileset | Use `TileLoader.open(manifestUrl, options)` for the [Vim3D v1 manifest](https://github.com/pyramation/vim3d/blob/master/js/packages/tiles/TILESET.md). Supply a host decoder for custom payloads. A Cesium 3D Tiles tileset is not this format and needs a separate compatible loader. |
| Terrain | Use [`readTerrarium(config, { signal })`](https://github.com/pyramation/vim3d/blob/master/js/packages/tiles/README.md#terrarium-elevation) for an HTTPS Terrarium XYZ PNG template, bounded bbox or metric extent, zoom, origin, and tile budget. Do not assume another DEM encoding or tile scheme is interchangeable. |
| Other public data | Use a host adapter for the provider's format (for example, a bounded table query joined by ID or a small referenced model needed by the view). Don't assume a generic importer or download a large unfiltered dataset just to clip it locally. |

## Bound work to the view

- Obtain the current ground footprint from the view, clamp it to the source
  coverage, and query WGS84 `[west, south, east, north]` where a reader
  expects a bbox. Split antimeridian crossings. Check units and axis order
  when adapting another service.
- Pass the bbox to `reader.query(bbox, { signal, zoom })` or use
  `TileLoader.fromSource` and `updateSourceView([{ bbox, zoom }])`. For a
  Vim3D v1 tileset supply the frustum-based `updateView(view)` instead.
- Coarsen broad views and cap tiles, pages, features, vertices, and concurrent
  requests. Debounce or quantize camera motion; abort obsolete work and
  ignore stale results. Deduplicate stable feature IDs within a dataset
  without collapsing distinct clipped pieces that the renderer needs.
- Keep only a bounded runtime cache. Report missing layers or caps instead of
  presenting partial data as complete. If cross-origin access requires a
  same-origin adapter, only proxy permitted sources and enforce the same
  bbox, range and budget limits there.

To project and render city layers, use the
[`vim3d-city-gis` skill](https://github.com/pyramation/vim3d/blob/master/.agents/skills/vim3d-city-gis/SKILL.md).
