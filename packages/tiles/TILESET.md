# Publishing a v1 tileset

Publish a small JSON manifest and a separate file per tile. Example:

```json
{
  "version": 1,
  "origin": { "lat": 40, "lon": -75, "elevation": 0 },
  "root": {
    "id": "0",
    "bounds": [-512, -15, -512, 512, 180, 512],
    "geometricError": 32,
    "url": "tiles/0.geojson",
    "children": [
      {
        "id": "0/nw",
        "bounds": [-512, -15, -512, 0, 180, 0],
        "geometricError": 0,
        "url": "tiles/0/nw.geojson"
      },
      {
        "id": "0/ne",
        "bounds": [0, -15, -512, 512, 180, 0],
        "geometricError": 0,
        "url": "tiles/0/ne.geojson"
      }
    ]
  }
}
```

- **Coordinates:** The origin is WGS84 in degrees, with ellipsoid elevation
  in metres. All bounds are `[minX,minY,minZ,maxX,maxY,maxZ]` in the same local
  frame (+X east, +Y up, −Z north, metres). Include the full rendered extent
  (e.g. extruded height and road width), and enclose all child bounds.
- **Hierarchy:** IDs are unique and stable. A node has at most four children.
  Leaves need a URL; internal nodes can omit it to serve only as an index.
  Error is nonnegative in metres, never increases toward the leaves, and
  represents the approximation error of that LOD. A parent's payload is the
  coarse representation of the same content as its children combined. Omit
  empty quadrants. Assign or clip features crossing tile boundaries so that
  overlapping tiles do not draw duplicate geometry.
- **Payloads:** For the built-in decoder, serve WGS84 GeoJSON FeatureCollections
  with longitude first. Preserve feature IDs, source properties needed to build
  geometry, and attribution. Keep payloads small and independently usable.
- **Hosting:** Use HTTPS, e.g. `https://example.com/acme/map/v1/tileset.json`.
  Tile URLs are HTTP(S), resolved against the manifest's final URL after
  redirects. Serve the manifest as `application/json` and GeoJSON tiles as
  `application/geo+json`. Both need CORS headers for cross-origin viewers.
  Compress responses and publish tiles before exposing the manifest. Use
  versioned or content-addressed URLs for immutable, long-cache tile responses.
