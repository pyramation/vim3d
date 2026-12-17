# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.11.3](https://github.com/vim3d/vim3d/compare/@vim3d/tiles@0.11.1...@vim3d/tiles@0.11.3) (2026-12-17)

**Note:** Version bump only for package @vim3d/tiles





## [0.11.2](https://github.com/vim3d/vim3d/compare/@vim3d/tiles@0.11.1...@vim3d/tiles@0.11.2) (2026-12-17)

**Note:** Version bump only for package @vim3d/tiles





## [0.11.1](https://github.com/vim3d/vim3d/compare/@vim3d/tiles@0.11.0...@vim3d/tiles@0.11.1) (2026-12-17)

**Note:** Version bump only for package @vim3d/tiles





# [0.11.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.3.0...@vim3d/tiles@0.11.0) (2026-12-16)


### Bug Fixes

* **tiles:** dedupe features across visible tiles ([#151](https://github.com/pyramation/vim3d/issues/151)) ([acfdac4](https://github.com/pyramation/vim3d/commit/acfdac4d98e9ade79af4d94c627c53f05fef08fb))
* **tiles:** select bounded coarse cells for overview views ([#161](https://github.com/pyramation/vim3d/issues/161)) ([2d4430e](https://github.com/pyramation/vim3d/commit/2d4430e62910461d72e86a6742972c857f92aab0))


### Features

* **tiles:** allow a bounded bbox margin for secondary sources ([#163](https://github.com/pyramation/vim3d/issues/163)) ([b173771](https://github.com/pyramation/vim3d/commit/b17377139953e15bbcba6de0070c57040c1aa375))
* **tiles:** bind multiple source:tiles inputs to one builder ([#155](https://github.com/pyramation/vim3d/issues/155)) ([cc96743](https://github.com/pyramation/vim3d/commit/cc967437876c793fed990c5fe97fd8cc84d96694))
* **tiles:** let a detail budget take its own stable rank ([#169](https://github.com/pyramation/vim3d/issues/169)) ([b80a41d](https://github.com/pyramation/vim3d/commit/b80a41dc2acfe355db4f2f0a7115335949f5ad40))
* **tiles:** share a detail budget across a builder binding's tiles ([#164](https://github.com/pyramation/vim3d/issues/164)) ([13619d5](https://github.com/pyramation/vim3d/commit/13619d5e802ebb7caf9a3b23167fd93e91e4f1ed))





## [0.10.2](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.10.1...@vim3d/tiles@0.10.2) (2026-12-16)

* Follow `@vim3d/core` 0.22.0.

## [0.10.1](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.10.0...@vim3d/tiles@0.10.1) (2026-12-12)

* Update core and GeoJSON dependencies to `^0.21.0` and `^0.11.1` ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

# [0.10.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.9.1...@vim3d/tiles@0.10.0) (2026-12-07)

* Update core and GeoJSON dependencies to `^0.20.0` and `^0.11.0` ([#172](https://github.com/pyramation/vim3d/pull/172)).

## [0.9.1](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.9.0...@vim3d/tiles@0.9.1) (2026-12-07)

* Update the core and geojson dependencies to `^0.19.0` and `^0.10.1` ([#167](https://github.com/pyramation/vim3d/pull/167)).

# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.8.0...@vim3d/tiles@0.9.0) (2026-12-07)

### Features

* Let a detail budget take its own stable `rank`, so detailed features never depend on tile load order ([#169](https://github.com/pyramation/vim3d/pull/169)).

# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.7.0...@vim3d/tiles@0.8.0) (2026-12-07)

### Features

* Support a per-source bounding-box margin for secondary tile queries, clipped to the source bounds ([#163](https://github.com/pyramation/vim3d/pull/163)).
* Share a detail budget across all tiles of a builder binding ([#164](https://github.com/pyramation/vim3d/pull/164)).

# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.6.0...@vim3d/tiles@0.7.0) (2026-12-07)

### Features

* Select bounded coarse query tiles for overview views instead of leaving the view empty when detailed tiles exceed the budget ([#161](https://github.com/pyramation/vim3d/pull/161)).

# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.5.1...@vim3d/tiles@0.6.0) (2026-12-07)

### Features

* Bind multiple named `source:tiles` inputs to one builder ([#155](https://github.com/pyramation/vim3d/pull/155)).

## [0.5.1](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.5.0...@vim3d/tiles@0.5.1) (2026-12-07)

### Bug Fixes

* **tiles:** dedupe features across visible tiles ([#151](https://github.com/pyramation/vim3d/issues/151)) ([acfdac4](https://github.com/pyramation/vim3d/commit/acfdac4d98e9ade79af4d94c627c53f05fef08fb))

# [0.5.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.4.0...@vim3d/tiles@0.5.0) (2026-12-06)

**Note:** Version bump only for package @vim3d/tiles




# [0.4.0](https://github.com/pyramation/vim3d/compare/@vim3d/tiles@0.3.0...@vim3d/tiles@0.4.0) (2026-12-06)

**Note:** Minor bump for package @vim3d/tiles: it now depends on @vim3d/core 0.15, whose `geo:copy` drops the `graph` and `seed` props.





# 0.3.0 (2026-12-06)


### Features

* **cli:** photo-to-scene prototype (`vim3d-cli photo`) ([#124](https://github.com/pyramation/vim3d/issues/124)) ([9fd4c4e](https://github.com/pyramation/vim3d/commit/9fd4c4e24744d5499bda34ba6903f9874fa65a24))
* **tiles:** add @vim3d/tiles on-demand tile streaming plugin ([#115](https://github.com/pyramation/vim3d/issues/115)) ([f0ce41a](https://github.com/pyramation/vim3d/commit/f0ce41a3f3fa0d17ae7b74e79ebc873eaef701ec))
* **tiles:** add @vim3d/tiles/three Three.js streaming adapter ([#119](https://github.com/pyramation/vim3d/issues/119)) ([6e132ec](https://github.com/pyramation/vim3d/commit/6e132ec784a7909ec990b3703264b73cece9014e))
* **tiles:** add source:tiles node and bbox query driver ([#123](https://github.com/pyramation/vim3d/issues/123)) ([f536d04](https://github.com/pyramation/vim3d/commit/f536d043c2de06094a98c66796e043366582f36b))
* **tiles:** stream source:tiles into registered builders from the CLI viewer ([#125](https://github.com/pyramation/vim3d/issues/125)) ([9f26a14](https://github.com/pyramation/vim3d/commit/9f26a140ef868baa949b3c1ce4323b974dedcc3e))
* **tiles:** streamed Terrarium elevation source for any scene ([#128](https://github.com/pyramation/vim3d/issues/128)) ([8c809ea](https://github.com/pyramation/vim3d/commit/8c809eaea3e376617c50b1c7d41cf70f5dfed780))
* **tiles:** view-driven FlatGeobuf, PMTiles, OGC API Features and SoQL source readers ([#120](https://github.com/pyramation/vim3d/issues/120)) ([3c6b32b](https://github.com/pyramation/vim3d/commit/3c6b32babdf39e603e1d223f8e8c764a58fd472a))





# 0.2.0 (2026-12-06)

### Features

* Add bounded Terrarium DEM reads, scene-space height sampling, and declarative elevation source bindings.

# 0.1.0 (2026-12-06)

### Features

* Add on-demand spatial tile streaming for Vim3D scenes ([#115](https://github.com/pyramation/vim3d/pull/115)).
* Add the optional `@vim3d/tiles/three` adapter for the Three.js player ([#119](https://github.com/pyramation/vim3d/pull/119)).
