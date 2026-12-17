# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.27.3](https://github.com/vim3d/vim3d/compare/@vim3d/threejs@0.27.1...@vim3d/threejs@0.27.3) (2026-12-17)

**Note:** Version bump only for package @vim3d/threejs





## [0.27.2](https://github.com/vim3d/vim3d/compare/@vim3d/threejs@0.27.1...@vim3d/threejs@0.27.2) (2026-12-17)

**Note:** Version bump only for package @vim3d/threejs





## [0.27.1](https://github.com/vim3d/vim3d/compare/@vim3d/threejs@0.27.0...@vim3d/threejs@0.27.1) (2026-12-17)

**Note:** Version bump only for package @vim3d/threejs





# [0.27.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.15.0...@vim3d/threejs@0.27.0) (2026-12-16)


### Bug Fixes

* **threejs:** handle half-float fallback, custom renderers, ambient restore, and procedural material hooks ([#176](https://github.com/pyramation/vim3d/issues/176)) ([27e9fd9](https://github.com/pyramation/vim3d/commit/27e9fd99a679a46bde79345dbfe2ce2d3e37b882))


### Features

* /img media sources and obj:projector node (Spec 2) ([#172](https://github.com/pyramation/vim3d/issues/172)) ([5a1764e](https://github.com/pyramation/vim3d/commit/5a1764ea25da4fa7a6d33071d5e86514b3971b4d))
* add namespaced import PATH as NAME command to Spec 2 ([#167](https://github.com/pyramation/vim3d/issues/167)) ([1bd3ad9](https://github.com/pyramation/vim3d/commit/1bd3ad97570a770018eca26bbdbf0f2831f659f5))
* below-horizon ground color for Nishita environments ([#166](https://github.com/pyramation/vim3d/issues/166)) ([c4e95b0](https://github.com/pyramation/vim3d/commit/c4e95b0c04f368f9021ab9cce15f58d41e85e0fb))
* **core:** make geo:copy a core:forEach + geo:place + geo:merge shortcut ([#139](https://github.com/pyramation/vim3d/issues/139)) ([ecdac5c](https://github.com/pyramation/vim3d/commit/ecdac5c3850c99c6b67eab0879721c4000cffea9))
* HDRI/Nishita world environment and Cycles path-tracing settings ([#158](https://github.com/pyramation/vim3d/issues/158)) ([52ba278](https://github.com/pyramation/vim3d/commit/52ba278752d00130c47bcfed742613cabd1b7710))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))
* **threejs:** add section-cut, outline, studio-lighting plugins and createFrameRenderer ([#181](https://github.com/pyramation/vim3d/issues/181)) ([916b290](https://github.com/pyramation/vim3d/commit/916b29067b2e317d6f1609025d442e0b808fd4d9))
* **threejs:** add Vim3DRenderPlugin API and shared HDR/depth pipeline ([#175](https://github.com/pyramation/vim3d/issues/175)) ([cbaab31](https://github.com/pyramation/vim3d/commit/cbaab315bad261f4cc20a5359e454103dc85b0f3))
* **threejs:** vi keymap, modes, command palette and overlay ([#141](https://github.com/pyramation/vim3d/issues/141)) ([0bf0124](https://github.com/pyramation/vim3d/commit/0bf0124e63b02724c8586fb8ebaf34adbb152ca6))


### BREAKING CHANGES

* **core:** geo:copy no longer accepts graph or seed.





# [0.26.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.25.0...@vim3d/threejs@0.26.0) (2026-12-16)

### Features

* Draw the images a mesh carries (generated bark, leaves and patterns), water, clouds and skies by name.
* Add detail that follows the camera, and one part drawn in many places as an instanced mesh.

# [0.25.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.24.0...@vim3d/threejs@0.25.0) (2026-12-14)

### Features

* Add native `createSectionCutPlugin`, `createOutlinePlugin` and `createStudioLightingPlugin` render plugins, `composeRenderPlugins`, and `createFrameRenderer` ([#181](https://github.com/pyramation/vim3d/pull/181)).

# [0.24.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.23.0...@vim3d/threejs@0.24.0) (2026-12-12)

### Features

* Add built-in `createWaterPlugin`, `createPhysicalSkyPlugin`, `createDepthFogPlugin` and `createBloomPlugin`, material `tags` on `onMaterial`, and the composable `patchMaterialShader` helper ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

# [0.23.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.22.0...@vim3d/threejs@0.23.0) (2026-12-12)

### Features

* Add the `Vim3DRenderPlugin` API, shared HDR + float-depth render pipeline, scene overrides, material hooks, and built-in `createGtaoPlugin` ([#175](https://github.com/pyramation/vim3d/pull/175), [#176](https://github.com/pyramation/vim3d/pull/176)).

# [0.22.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.21.0...@vim3d/threejs@0.22.0) (2026-12-07)

### Features

* Preview projector frustums and projected stills, frame sequences, and video textures ([#172](https://github.com/pyramation/vim3d/pull/172)).

# [0.21.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.20.0...@vim3d/threejs@0.21.0) (2026-12-07)

### Features

* Render namespaced scenes with core 0.19.0 and prefer host cameras when no camera is selected ([#167](https://github.com/pyramation/vim3d/pull/167)).

# [0.20.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.19.0...@vim3d/threejs@0.20.0) (2026-12-07)

### Features

* Apply authored Nishita ground colors below the horizon in the sky backdrop and environment lighting ([#166](https://github.com/pyramation/vim3d/pull/166)).

# [0.19.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.18.0...@vim3d/threejs@0.19.0) (2026-12-07)

### Features

* Load HDR and EXR environment maps and approximate Nishita skies for interactive viewing of the same scenes used by Blender ([#158](https://github.com/pyramation/vim3d/pull/158)).

## [0.18.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.17.0...@vim3d/threejs@0.18.0) (2026-12-07)

### Features

* Render mesh vertex colors and point light instances ([#146](https://github.com/pyramation/vim3d/pull/146)).

# [0.17.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.16.0...@vim3d/threejs@0.17.0) (2026-12-06)


### Features

* **threejs:** vi keymap, modes, command palette and overlay ([#141](https://github.com/pyramation/vim3d/issues/141)) ([0bf0124](https://github.com/pyramation/vim3d/commit/0bf0124e63b02724c8586fb8ebaf34adbb152ca6))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))




# [0.16.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.15.0...@vim3d/threejs@0.16.0) (2026-12-06)

**Note:** Minor bump for package @vim3d/threejs: it now depends on @vim3d/core 0.15, whose `geo:copy` drops the `graph` and `seed` props.





# [0.15.0](https://github.com/pyramation/vim3d/compare/@vim3d/threejs@0.7.0...@vim3d/threejs@0.15.0) (2026-12-06)


### Features

* add geo:stack storey stacks ([#104](https://github.com/pyramation/vim3d/issues/104)) ([a300dec](https://github.com/pyramation/vim3d/commit/a300decb04756e1567b50f837cb0c6c39d430c24))
* add simple isometric terraforming to @vim3d/core and @vim3d/threejs ([#97](https://github.com/pyramation/vim3d/issues/97)) ([47d9459](https://github.com/pyramation/vim3d/commit/47d9459554be48d19608432f33ebf68f9d0faa44))
* beam object kind (simulation-only laser/searchlight beams) ([#83](https://github.com/pyramation/vim3d/issues/83)) ([867c68e](https://github.com/pyramation/vim3d/commit/867c68e0f05b5e79e926f49e07ef1cfece3f59d5))
* **core:** add geo:resample curve node ([#100](https://github.com/pyramation/vim3d/issues/100)) ([d8913df](https://github.com/pyramation/vim3d/commit/d8913dfdcd5d48a6b3044f4c2f872574006feecf))
* **core:** add geo:sweep profile sweep node ([#102](https://github.com/pyramation/vim3d/issues/102)) ([4650983](https://github.com/pyramation/vim3d/commit/46509830671cf9495904e4edbacfa1e60c856c96))
* **core:** add seeded geo:noise node and 2D noise helpers ([#94](https://github.com/pyramation/vim3d/issues/94)) ([853f006](https://github.com/pyramation/vim3d/commit/853f00673d97f9e34a23e453c1ad9a9ae21306c8))
* **core:** Spec 2 projection maps (geo:projection-map) ([#96](https://github.com/pyramation/vim3d/issues/96)) ([4fd34b3](https://github.com/pyramation/vim3d/commit/4fd34b39ab908b7ed422900bc6e3b164803ce32c))
* **core:** Spec 2 terrain heightfields and draping ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))
* path-following camera (`camera follow`) and `vim3d render` snapshots ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))
* **spec2:** add seeded geo:copy to points ([#105](https://github.com/pyramation/vim3d/issues/105)) ([df5a12f](https://github.com/pyramation/vim3d/commit/df5a12f24ca1a6222691fde6d291e5c9f6cf07e3))
* **spec2:** gable, hip and baywindow architectural primitives ([#86](https://github.com/pyramation/vim3d/issues/86)) ([f8711b3](https://github.com/pyramation/vim3d/commit/f8711b3f61dcd7d4dc56163a619ae596b14f35ab))
* **spec2:** geo:difference boolean subtract and closed geo:extrude ([#98](https://github.com/pyramation/vim3d/issues/98)) ([792af8a](https://github.com/pyramation/vim3d/commit/792af8aeb097a58665d62ccf6e47de97e451f87b))
* **spec2:** geo:openings windows per wall facet (cut or inset) ([#106](https://github.com/pyramation/vim3d/issues/106)) ([dd5ac40](https://github.com/pyramation/vim3d/commit/dd5ac40b4d060a8474cdc45afad89e15e5cd962f))
* **threejs:** opt-in ambient occlusion on fill light, shadow quality option ([#109](https://github.com/pyramation/vim3d/issues/109)) ([9ceee86](https://github.com/pyramation/vim3d/commit/9ceee869474c63b99f68d613c180ae664843a8b5))
* **threejs:** render shared Spec 2 lights, shadows, emission and scene AO ([#113](https://github.com/pyramation/vim3d/issues/113)) ([9a61511](https://github.com/pyramation/vim3d/commit/9a615117de52aafe03a0544e1a7144e8b7fa3414))
* **threejs:** render world haze and shadow-casting beam lights ([#121](https://github.com/pyramation/vim3d/issues/121)) ([5ef3334](https://github.com/pyramation/vim3d/commit/5ef3334362ec8fd8c2230a6aed20475b8d106913))
* **tiles:** add @vim3d/tiles/three Three.js streaming adapter ([#119](https://github.com/pyramation/vim3d/issues/119)) ([6e132ec](https://github.com/pyramation/vim3d/commit/6e132ec784a7909ec990b3703264b73cece9014e))
* **tiles:** stream source:tiles into registered builders from the CLI viewer ([#125](https://github.com/pyramation/vim3d/issues/125)) ([9f26a14](https://github.com/pyramation/vim3d/commit/9f26a140ef868baa949b3c1ce4323b974dedcc3e))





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
