---
name: vim3d-city-gis
description: Build view-scoped Vim3D Spec 2 city apps using live public GIS data, especially San Francisco. Use for AWS Terrarium elevation, DataSF footprints, street trees, parks and neighborhood GeoJSON, reusable FBP scene nodes, Three.js previews, or Blender Cycles city renders.
---

# Build a Vim3D city view

1. **Start with one view.** Run the [San Francisco quickstart](../../../docs/sf-city.md#start-with-one-view) using the JavaScript workspace, not the native scene runner. Prove a small view works before adding city-wide navigation or more layers.
2. **Keep one coordinate frame.** Queries use WGS84 `[west, south, east, north]`; GeoJSON positions are `[lon, lat]`. Project geometry, terrain, and camera into the same local frame: +X east, +Y up, −Z north, metres. Terrarium heights from `readTerrarium` are relative to the sampled DEM height at the origin, not ellipsoid heights. Use that grid to place feature bases; don't mix absolute elevations into it without conversion.
3. **Fetch only what's visible.** Follow the [verified source table](../../../docs/sf-city.md#public-sf-sources). Use spatial Socrata queries for buildings, parks, and neighborhoods. The tree inventory's `point` column is text; query its numeric longitude and latitude instead and construct GeoJSON points. Cap pages, features and DEM tiles, abort obsolete views, deduplicate stable IDs per dataset, show source attribution, and never commit the fetched data.
4. **Separate data from geometry.** Keep readers in the host and connect typed ports in Spec 2. Use `geo:heightfield`, `geo:height-sample`, `geo:drape`, `geo:extrude`, and `geo:mesh` as appropriate. Keep projection, styling, and geometry conversion reusable between the live preview and the bake. Treat missing data and estimated heights explicitly.
5. **Preview live, then bake the shot.** Use `vim3d-cli view` or `Vim3DPlayer` with `Vim3DViewControls`, and wire `source:tiles` to host-provided tile builders for streamed vectors. The Terrarium scene binding loads its declared bbox once; it doesn't follow the camera. Bake the chosen view into ordinary Spec 2 geometry for `vim3d-blender`; a Three.js tile group won't be exported to Cycles.
6. **Check the result.** Inspect the requests while panning, compare a terrain point against its marker or building base, and open a small Cycles frame before spending time on a final render. Report the bbox, source coverage and caps, any fallback heights or omitted features, and what was or wasn't verified.

See the [full guide](../../../docs/sf-city.md) for the build and render commands,
the live wiring, and a ready-to-paste brief. Use
[`vim3d-scenes`](../vim3d-scenes/SKILL.md) for general scene authoring.
