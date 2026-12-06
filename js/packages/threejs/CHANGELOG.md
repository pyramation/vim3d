# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.14.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.13.0...@vim3d/threejs@0.14.0) (2026-12-06)

### Dependencies

* Update the published dependency to `@vim3d/core@^0.13.0` ([#126](https://github.com/pyramation/vim3d/pull/126)).

# [0.13.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.12.0...@vim3d/threejs@0.13.0) (2026-12-06)


### Features

* Add opt-in ambient occlusion for ambient fill lighting and configurable shadow map size ([#109](https://github.com/pyramation/vim3d/pull/109)).
* Expose the render camera and redraw hooks for the Three.js tile streaming adapter ([#119](https://github.com/pyramation/vim3d/pull/119)).





# [0.12.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.11.0...@vim3d/threejs@0.12.0) (2026-12-06)


### Features

* Share architectural mesh vertices with `geo:projection-map` so the projected target matches the rendered geometry ([#96](https://github.com/pyramation/vim3d/pull/96)).
* Add isometric terrain editing and preview support ([#97](https://github.com/pyramation/vim3d/pull/97)).
* Render `geo:difference` boolean subtraction and closed `geo:extrude` solids ([#98](https://github.com/pyramation/vim3d/pull/98)).
* Verify rendering of geometry placed along `geo:resample` curves ([#100](https://github.com/pyramation/vim3d/pull/100)).
* Verify rendering of indexed `geo:sweep` meshes ([#102](https://github.com/pyramation/vim3d/pull/102)).
* Render `geo:stack` storey meshes ([#104](https://github.com/pyramation/vim3d/pull/104)).
* Verify rendering of merged geometry from seeded `geo:copy` placements ([#105](https://github.com/pyramation/vim3d/pull/105)).
* Render cut and inset windows from `geo:openings` ([#106](https://github.com/pyramation/vim3d/pull/106)).





# [0.11.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.10.0...@vim3d/threejs@0.11.0) (2026-12-06)


### Features

* **threejs:** render indexed terrain and draped points, curves, and ribbons ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))
* **threejs:** verify rendering and normal recomputation for noise-displaced meshes ([#94](https://github.com/pyramation/vim3d/issues/94)) ([853f006](https://github.com/pyramation/vim3d/commit/853f00673d97f9e34a23e453c1ad9a9ae21306c8))





# [0.10.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.9.0...@vim3d/threejs@0.10.0) (2026-12-06)


### Features

* honor the authored view camera and expose the selected scene camera for navigation ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))





# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.8.0...@vim3d/threejs@0.9.0) (2026-12-06)


### Features

* **spec2:** gable, hip and baywindow architectural primitives ([#86](https://github.com/pyramation/vim3d/issues/86)) ([f8711b3](https://github.com/pyramation/vim3d/commit/f8711b3f61dcd7d4dc56163a619ae596b14f35ab))





# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.7.0...@vim3d/threejs@0.8.0) (2026-12-06)


### Features

* beam object kind (simulation-only laser/searchlight beams) ([#83](https://github.com/pyramation/vim3d/issues/83)) ([867c68e](https://github.com/pyramation/vim3d/commit/867c68e0f05b5e79e926f49e07ef1cfece3f59d5))





# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.1.0...@vim3d/threejs@0.7.0) (2026-12-06)


### Features

* **core,threejs:** add live Web Audio channel source ([#47](https://github.com/pyramation/vim3d/issues/47)) ([8423a47](https://github.com/pyramation/vim3d/commit/8423a4796c9d3ce68cf6598389d438552d5c5e0f))
* **threejs:** camera navigation controls; on by default in @vim3d/react and vim3d-cli view ([#77](https://github.com/pyramation/vim3d/issues/77)) ([f0bcd86](https://github.com/pyramation/vim3d/commit/f0bcd868b084c133c8703076fd344bdbf7bdfa79))
* **threejs:** implement @vim3d/threejs snapshot renderer and playback ([#41](https://github.com/pyramation/vim3d/issues/41)) ([24f00d3](https://github.com/pyramation/vim3d/commit/24f00d3ff33cd44e6d2cc65787024fc4469f9bda))
* **threejs:** normal maps, wall-aligned UVs, roof textures and sun shadows ([#75](https://github.com/pyramation/vim3d/issues/75)) ([6af74a8](https://github.com/pyramation/vim3d/commit/6af74a85607a41648480d3fa4d788b086f414ca8))
* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.5.0...@vim3d/threejs@0.6.0) (2026-12-06)


### Features

* **threejs:** camera navigation controls; on by default in @vim3d/react and vim3d-cli view ([#77](https://github.com/pyramation/vim3d/issues/77)) ([f0bcd86](https://github.com/pyramation/vim3d/commit/f0bcd868b084c133c8703076fd344bdbf7bdfa79))





# [0.5.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.3.0...@vim3d/threejs@0.5.0) (2026-12-06)


### Features

* **threejs:** normal maps, wall-aligned UVs, roof textures and sun shadows ([#75](https://github.com/pyramation/vim3d/issues/75)) ([6af74a8](https://github.com/pyramation/vim3d/commit/6af74a85607a41648480d3fa4d788b086f414ca8))
* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.4.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.3.0...@vim3d/threejs@0.4.0) (2026-12-06)


### Features

* world model (lat/lon origin, sun, sky, night/day), textures and extrude/mesh geometry ([#72](https://github.com/pyramation/vim3d/issues/72)) ([72c6730](https://github.com/pyramation/vim3d/commit/72c67302a66195a1614a3ddfc1484191187c8b77))





# [0.3.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.1.0...@vim3d/threejs@0.3.0) (2026-12-05)


### Features

* **core,threejs:** add live Web Audio channel source ([#47](https://github.com/pyramation/vim3d/issues/47)) ([8423a47](https://github.com/pyramation/vim3d/commit/8423a4796c9d3ce68cf6598389d438552d5c5e0f))
* **threejs:** implement @vim3d/threejs snapshot renderer and playback ([#41](https://github.com/pyramation/vim3d/issues/41)) ([24f00d3](https://github.com/pyramation/vim3d/commit/24f00d3ff33cd44e6d2cc65787024fc4469f9bda))





## [0.2.5](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.2.4...@vim3d/threejs@0.2.5) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.5`





## [0.2.4](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.2.3...@vim3d/threejs@0.2.4) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.4`





## [0.2.3](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.2.2...@vim3d/threejs@0.2.3) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.3`





## [0.2.2](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.2.1...@vim3d/threejs@0.2.2) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.2`





## [0.2.1](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.2.0...@vim3d/threejs@0.2.1) (2026-12-05)


### Features

* **threejs:** render procedural geometry snapshots in Three.js ([#49](https://github.com/pyramation/vim3d/issues/49))





# [0.2.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.1.0...@vim3d/threejs@0.2.0) (2026-12-05)


### Features

* **threejs:** implement @vim3d/threejs snapshot renderer and playback ([#41](https://github.com/pyramation/vim3d/issues/41)) ([24f00d3](https://github.com/pyramation/vim3d/commit/24f00d3ff33cd44e6d2cc65787024fc4469f9bda))
* **threejs:** make three a peerDependency supporting >=0.170.0 ([4585e2c](https://github.com/pyramation/vim3d/commit/4585e2c08dbe8f3cae0dfd65ad1990e5be62b031))





# 0.1.0 (2026-12-04)


### Features

* **js:** add scoped Vim3D workspace packages ([04b033c](https://github.com/pyramation/vim3d/commit/04b033c65114301015b51892534d18ce9931589c))
