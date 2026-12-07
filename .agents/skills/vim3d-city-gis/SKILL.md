---
name: vim3d-city-gis
description: Build view-scoped Vim3D Spec 2 city apps using live public GIS data. Use for projecting elevation, footprints, trees, parks or boundaries, composing reusable scene nodes, previewing in Three.js, or baking a Blender Cycles view.
---

# Build a Vim3D city view

1. **Start with one view.** Use the JavaScript [Spec 2 toolchain](https://github.com/pyramation/vim3d/blob/master/docs/SPEC-2.md) for GIS graphs, not the native scene runner. Pick a small starting bbox and use the city's local data catalog alongside [`vim3d-public-data`](https://github.com/pyramation/vim3d/blob/master/.agents/skills/vim3d-public-data/SKILL.md). Prove terrain and one vector layer work before adding city-wide navigation.
2. **Keep one coordinate frame.** GeoJSON positions are `[lon, lat]`; project them with `geodeticToScene(origin, lat, lon)` from `@vim3d/core`, or use [`@vim3d/geojson` conversion helpers](https://github.com/pyramation/vim3d/blob/master/js/packages/geojson/README.md). Use the same origin for geometry, terrain and camera: +X east, +Y up, −Z north, metres. Terrarium heights from `readTerrarium` are relative to the sampled DEM height at the origin, not ellipsoid heights. Don't mix absolute heights into that frame without conversion.
3. **Build reusable geometry.** Keep readers in the host and connect typed ports in Spec 2. Feed the grid to `geo:heightfield`; use its `heightfield` output for `geo:height-sample` or `geo:drape`. Use a sampled base for `geo:extrude` on simple footprint rings; use a hole-aware `geo:mesh` for courtyard footprints. Point markers and boundary lines can drape; polygon fill interiors don't drape automatically. Decide how to handle missing terrain and label estimated building heights.
4. **Preview the moving view.** Use [`vim3d-cli view`](https://github.com/pyramation/vim3d/blob/master/js/packages/cli/README.md#view) or [`Vim3DPlayer` with `Vim3DViewControls`](https://github.com/pyramation/vim3d/blob/master/js/packages/threejs/README.md). For streamed vectors, wire `source:tiles` to compatible host-provided tile builders. The `geo:terrarium` scene binding loads its declared bbox once; the host must load a new bounded grid to follow camera motion.
5. **Bake the shot.** Share projection and geometry conversion between preview and export. Bake the chosen view into ordinary Spec 2 geometry and render it with [`vim3d-blender`](https://github.com/pyramation/vim3d/blob/master/js/packages/blender/README.md). Browser-only tile groups and live terrain bindings aren't picked up by that CLI.
6. **Check the result.** Inspect requests while panning, compare a terrain point against its marker or building base, and open a small Cycles frame before a full render. Report the bbox, source coverage and caps, fallback heights or omitted features, and what was or wasn't verified.

## Extend in a city repository

Install this skill unchanged. In the downstream repository, add a separate
`<city>-data` skill beside it with the city's endpoints, field mappings,
default bbox, local quirks and attribution. Point that skill back to this
workflow rather than copying it. Keep project-specific styling and scene code
in the city app.

See the [San Francisco walkthrough](https://github.com/pyramation/vim3d/blob/master/docs/sf-city.md)
for a worked example, not a required dataset. Use
[`vim3d-scenes`](https://github.com/pyramation/vim3d/blob/master/.agents/skills/vim3d-scenes/SKILL.md)
for general scene authoring.
