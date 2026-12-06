# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.13.1](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.13.0...@vim3d/core@0.13.1) (2026-12-06)

### Bug Fixes

* **core:** Sample terrain against the direction-aware beam envelope to avoid false intersections on steep beams.
* **core:** Retain observed station clearances when some terrain probes are missing.

# [0.13.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.12.0...@vim3d/core@0.13.0) (2026-12-06)

### Features

* Export `aimForClearance` and `inspectBeam` for renderer-independent target-clearance aiming and terrain/object intersection queries with missing coverage reporting ([#126](https://github.com/pyramation/vim3d/pull/126)).

# [0.12.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.11.0...@vim3d/core@0.12.0) (2026-12-06)


### Features

* Add shared Spec 2 lighting controls and ambient occlusion settings ([#108](https://github.com/pyramation/vim3d/pull/108)).
* Allow host-registered geometry node types in `geo:copy` inner graphs ([#111](https://github.com/pyramation/vim3d/pull/111)).
* Add Spec 2 world haze and beam light fields ([#114](https://github.com/pyramation/vim3d/pull/114)).
* Stamp custom per-point attributes in `geo:copy` inner graphs ([#117](https://github.com/pyramation/vim3d/pull/117)).





# [0.11.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.10.0...@vim3d/core@0.11.0) (2026-12-06)


### Features

* Add `geo:projection-map` to project 2D points, curves, and ribbons onto terrain or meshes ([#96](https://github.com/pyramation/vim3d/pull/96)).
* Add `geo:terraform` and height-grid editing helpers ([#97](https://github.com/pyramation/vim3d/pull/97)).
* Add `geo:difference` for boolean subtraction and close `geo:extrude` solids ([#98](https://github.com/pyramation/vim3d/pull/98)).
* Add `geo:project` to project facade drawings onto massing geometry ([#99](https://github.com/pyramation/vim3d/pull/99)).
* Add `geo:resample` to place points at regular distances along a curve ([#100](https://github.com/pyramation/vim3d/pull/100)).
* Add `geo:offset` for parallel curves ([#101](https://github.com/pyramation/vim3d/pull/101)).
* Add `geo:sweep` to sweep a 2D profile along a 3D path ([#102](https://github.com/pyramation/vim3d/pull/102)).
* Add `geo:lsystem` for seeded procedural drawings ([#103](https://github.com/pyramation/vim3d/pull/103)).
* Add `geo:stack` for multi-storey extrusions ([#104](https://github.com/pyramation/vim3d/pull/104)).
* Add seeded `geo:copy` to place geometry at points ([#105](https://github.com/pyramation/vim3d/pull/105)).
* Add `geo:openings` to cut or inset windows on individual wall facets ([#106](https://github.com/pyramation/vim3d/pull/106)).





# [0.10.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.9.0...@vim3d/core@0.10.0) (2026-12-06)


### Features

* **core:** add `geo:heightfield` for indexed terrain meshes, `geo:height-sample` for matching mesh-height queries, and `geo:drape` for points, curves, and ribbons ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))
* **core:** add seeded `geo:noise` sampling and mesh displacement with Perlin and simplex noise helpers ([#94](https://github.com/pyramation/vim3d/issues/94)) ([853f006](https://github.com/pyramation/vim3d/commit/853f00673d97f9e34a23e453c1ad9a9ae21306c8))





# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.8.0...@vim3d/core@0.9.0) (2026-12-06)


### Features

* evaluate open-polyline camera paths by world-space distance and align the camera to the path ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))





# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.7.0...@vim3d/core@0.8.0) (2026-12-06)


### Features

* **spec2:** gable, hip and baywindow architectural primitives ([#86](https://github.com/pyramation/vim3d/issues/86)) ([f8711b3](https://github.com/pyramation/vim3d/commit/f8711b3f61dcd7d4dc56163a619ae596b14f35ab))





# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.6.0...@vim3d/core@0.7.0) (2026-12-06)


### Features

* beam object kind (simulation-only laser/searchlight beams) ([#83](https://github.com/pyramation/vim3d/issues/83)) ([867c68e](https://github.com/pyramation/vim3d/commit/867c68e0f05b5e79e926f49e07ef1cfece3f59d5))





# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.1.0...@vim3d/core@0.6.0) (2026-12-06)


### Bug Fixes

* **core:** canonically sort nested storage graphs before hashing ([#62](https://github.com/pyramation/vim3d/issues/62)) ([4d15e38](https://github.com/pyramation/vim3d/commit/4d15e389926c3b45c5f8917e53d766b79d432d5d))
* **core:** read legacy Vim3D storage node types ([#68](https://github.com/pyramation/vim3d/issues/68)) ([6691def](https://github.com/pyramation/vim3d/commit/6691defbb482fe5a86651e02cdd9a38870b430e3))
* explain why timed edits do not take hold ([#56](https://github.com/pyramation/vim3d/issues/56)) ([403e378](https://github.com/pyramation/vim3d/commit/403e3787d496db67ee016cefafbe9d3af096abe5))


### Features

* **core,threejs:** add live Web Audio channel source ([#47](https://github.com/pyramation/vim3d/issues/47)) ([8423a47](https://github.com/pyramation/vim3d/commit/8423a4796c9d3ce68cf6598389d438552d5c5e0f))
* **core:** add /ch limit, lag, spring, filter nodes and cycle/hold extend modes ([#52](https://github.com/pyramation/vim3d/issues/52)) ([c514a92](https://github.com/pyramation/vim3d/commit/c514a924d13b777ab981975ca0ed788bf9d162ab))
* **core:** add declared safe param ranges, fit/math/chramp expressions, and fix test scene clipping ([#51](https://github.com/pyramation/vim3d/issues/51)) ([d8cce35](https://github.com/pyramation/vim3d/commit/d8cce353a5d52045460f2f09b4bb9dc76fd39cb2))
* **core:** implement @vim3d/core Spec 2 evaluator and conformance/v2 fixtures ([#40](https://github.com/pyramation/vim3d/issues/40)) ([ff2ab00](https://github.com/pyramation/vim3d/commit/ff2ab00d08349fe9158385ca9f472d7bd51a5f59))
* **core:** save and load scenes in the @fbp/spec storage schema ([#54](https://github.com/pyramation/vim3d/issues/54)) ([30a2c8d](https://github.com/pyramation/vim3d/commit/30a2c8d456745ff4d3040abecbfbc16e612af8c1))
* **core:** specify and implement unified context registry, /audio, /geo, and plugin extension contexts ([#48](https://github.com/pyramation/vim3d/issues/48)) ([1abc97d](https://github.com/pyramation/vim3d/commit/1abc97d6c2bb45d7ae1b01c9270e189e79047e2b))
* **react:** export vim3d:Scene block definitions and registry layer ([#66](https://github.com/pyramation/vim3d/issues/66)) ([b33a76d](https://github.com/pyramation/vim3d/commit/b33a76de404d6e687b3287d9356a5c5c98c12059))
* **threejs:** normal maps, wall-aligned UVs, roof textures and sun shadows ([#75](https://github.com/pyramation/vim3d/issues/75)) ([6af74a8](https://github.com/pyramation/vim3d/commit/6af74a85607a41648480d3fa4d788b086f414ca8))
* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.5.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.3.0...@vim3d/core@0.5.0) (2026-12-06)


### Features

* **threejs:** normal maps, wall-aligned UVs, roof textures and sun shadows ([#75](https://github.com/pyramation/vim3d/issues/75)) ([6af74a8](https://github.com/pyramation/vim3d/commit/6af74a85607a41648480d3fa4d788b086f414ca8))
* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.4.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.3.0...@vim3d/core@0.4.0) (2026-12-06)


### Features

* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.3.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.1.0...@vim3d/core@0.3.0) (2026-12-05)


### Bug Fixes

* **core:** canonically sort nested storage graphs before hashing ([#62](https://github.com/pyramation/vim3d/issues/62)) ([4d15e38](https://github.com/pyramation/vim3d/commit/4d15e389926c3b45c5f8917e53d766b79d432d5d))
* **core:** read legacy Vim3D storage node types ([#68](https://github.com/pyramation/vim3d/issues/68)) ([6691def](https://github.com/pyramation/vim3d/commit/6691defbb482fe5a86651e02cdd9a38870b430e3))
* explain why timed edits do not take hold ([#56](https://github.com/pyramation/vim3d/issues/56)) ([403e378](https://github.com/pyramation/vim3d/commit/403e3787d496db67ee016cefafbe9d3af096abe5))


### Features

* **core,threejs:** add live Web Audio channel source ([#47](https://github.com/pyramation/vim3d/issues/47)) ([8423a47](https://github.com/pyramation/vim3d/commit/8423a4796c9d3ce68cf6598389d438552d5c5e0f))
* **core:** add /ch limit, lag, spring, filter nodes and cycle/hold extend modes ([#52](https://github.com/pyramation/vim3d/issues/52)) ([c514a92](https://github.com/pyramation/vim3d/commit/c514a924d13b777ab981975ca0ed788bf9d162ab))
* **core:** add declared safe param ranges, fit/math/chramp expressions, and fix test scene clipping ([#51](https://github.com/pyramation/vim3d/issues/51)) ([d8cce35](https://github.com/pyramation/vim3d/commit/d8cce353a5d52045460f2f09b4bb9dc76fd39cb2))
* **core:** implement @vim3d/core Spec 2 evaluator and conformance/v2 fixtures ([#40](https://github.com/pyramation/vim3d/issues/40)) ([ff2ab00](https://github.com/pyramation/vim3d/commit/ff2ab00d08349fe9158385ca9f472d7bd51a5f59))
* **core:** save and load scenes in the @fbp/spec storage schema ([#54](https://github.com/pyramation/vim3d/issues/54)) ([30a2c8d](https://github.com/pyramation/vim3d/commit/30a2c8d456745ff4d3040abecbfbc16e612af8c1))
* **core:** specify and implement unified context registry, /audio, /geo, and plugin extension contexts ([#48](https://github.com/pyramation/vim3d/issues/48)) ([1abc97d](https://github.com/pyramation/vim3d/commit/1abc97d6c2bb45d7ae1b01c9270e189e79047e2b))
* **react:** export vim3d:Scene block definitions and registry layer ([#66](https://github.com/pyramation/vim3d/issues/66)) ([b33a76d](https://github.com/pyramation/vim3d/commit/b33a76de404d6e687b3287d9356a5c5c98c12059))





## [0.2.5](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.2.4...@vim3d/core@0.2.5) (2026-12-05)


### Bug Fixes

* **core:** canonically sort nested storage graphs before hashing ([#62](https://github.com/pyramation/vim3d/issues/62)) ([4d15e38](https://github.com/pyramation/vim3d/commit/4d15e389926c3b45c5f8917e53d766b79d432d5d))





## [0.2.4](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.2.3...@vim3d/core@0.2.4) (2026-12-05)


### Features

* Save and load scenes using the `@fbp/spec` storage schema ([#54](https://github.com/pyramation/vim3d/pull/54)).
* Interpolate path samples between vertices and accept channel-driven path positions ([#57](https://github.com/pyramation/vim3d/pull/57)).

### Bug Fixes

* Includes the parser fix for unquoted literal names such as `ch(1)` ([#61](https://github.com/pyramation/vim3d/pull/61)).





## [0.2.3](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.2.2...@vim3d/core@0.2.3) (2026-12-05)

**Note:** Dependency bump to `@vim3d/parser@^0.2.3`





## [0.2.2](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.2.1...@vim3d/core@0.2.2) (2026-12-05)


### Features

* **core:** add declared safe param ranges, fit/math/chramp expressions, and fix test scene clipping ([#51](https://github.com/pyramation/vim3d/issues/51)) ([d8cce35](https://github.com/pyramation/vim3d/commit/d8cce353a5d52045460f2f09b4bb9dc76fd39cb2))
* **core:** add /ch limit, lag, spring, filter nodes and cycle/hold extend modes ([#52](https://github.com/pyramation/vim3d/issues/52)) ([c514a92](https://github.com/pyramation/vim3d/commit/c514a924d13b777ab981975ca0ed788bf9d162ab))





## [0.2.1](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.2.0...@vim3d/core@0.2.1) (2026-12-05)


### Features

* **core:** unified context registry, `/audio`, `/geo`, and plugin extension contexts ([#48](https://github.com/pyramation/vim3d/issues/48))
* **core:** require `@vim3d/parser@^0.2.1` for Spec 2 string/headerless expansion





# [0.2.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.1.0...@vim3d/core@0.2.0) (2026-12-05)


### Features

* **core:** implement @vim3d/core Spec 2 evaluator and conformance/v2 fixtures ([#40](https://github.com/pyramation/vim3d/issues/40)) ([ff2ab00](https://github.com/pyramation/vim3d/commit/ff2ab00d08349fe9158385ca9f472d7bd51a5f59))





# 0.1.0 (2026-12-04)


### Features

* **js:** add scoped Vim3D workspace packages ([04b033c](https://github.com/pyramation/vim3d/commit/04b033c65114301015b51892534d18ce9931589c))
