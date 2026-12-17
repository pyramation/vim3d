# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.9.3](https://github.com/vim3d/vim3d/compare/@vim3d/blender@0.9.1...@vim3d/blender@0.9.3) (2026-12-17)

**Note:** Version bump only for package @vim3d/blender





## [0.9.2](https://github.com/vim3d/vim3d/compare/@vim3d/blender@0.9.1...@vim3d/blender@0.9.2) (2026-12-17)

**Note:** Version bump only for package @vim3d/blender





## [0.9.1](https://github.com/vim3d/vim3d/compare/@vim3d/blender@0.9.0...@vim3d/blender@0.9.1) (2026-12-17)

**Note:** Version bump only for package @vim3d/blender





# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.1.1...@vim3d/blender@0.9.0) (2026-12-16)


### Bug Fixes

* **blender:** authored AO applies under physical sky lighting ([#149](https://github.com/pyramation/vim3d/issues/149)) ([ab976f2](https://github.com/pyramation/vim3d/commit/ab976f2e26c4dfcaa5f14fb0c0ab7264d5cbbbdb))


### Features

* /img media sources and obj:projector node (Spec 2) ([#172](https://github.com/pyramation/vim3d/issues/172)) ([5a1764e](https://github.com/pyramation/vim3d/commit/5a1764ea25da4fa7a6d33071d5e86514b3971b4d))
* add namespaced import PATH as NAME command to Spec 2 ([#167](https://github.com/pyramation/vim3d/issues/167)) ([1bd3ad9](https://github.com/pyramation/vim3d/commit/1bd3ad97570a770018eca26bbdbf0f2831f659f5))
* below-horizon ground color for Nishita environments ([#166](https://github.com/pyramation/vim3d/issues/166)) ([c4e95b0](https://github.com/pyramation/vim3d/commit/c4e95b0c04f368f9021ab9cce15f58d41e85e0fb))
* **blender:** render authored curves as Blender curves ([#138](https://github.com/pyramation/vim3d/issues/138)) ([4d5fd79](https://github.com/pyramation/vim3d/commit/4d5fd7917eb461f67db2392bf562864d962e9af1))
* HDRI/Nishita world environment and Cycles path-tracing settings ([#158](https://github.com/pyramation/vim3d/issues/158)) ([52ba278](https://github.com/pyramation/vim3d/commit/52ba278752d00130c47bcfed742613cabd1b7710))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))





# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.7.3...@vim3d/blender@0.8.0) (2026-12-16)

### Features

* Cycles draws the images a mesh carries, and every asset package is built in through `@vim3d/assets` ([#207](https://github.com/pyramation/vim3d/pull/207)).

## [0.7.3](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.7.2...@vim3d/blender@0.7.3) (2026-12-14)

* Update the Three.js dependency to `^0.25.0` ([#181](https://github.com/pyramation/vim3d/pull/181)).

## [0.7.2](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.7.1...@vim3d/blender@0.7.2) (2026-12-12)

* Update core and Three.js dependencies to `^0.21.0` and `^0.24.0` ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

## [0.7.1](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.7.0...@vim3d/blender@0.7.1) (2026-12-12)

* Update the Three.js dependency to `^0.23.0` ([#175](https://github.com/pyramation/vim3d/pull/175), [#176](https://github.com/pyramation/vim3d/pull/176)).

# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.6.0...@vim3d/blender@0.7.0) (2026-12-07)

### Features

* Render image, MP4 video, and frame sequence projectors in Cycles with scene occlusion and timestamp-accurate video decoding ([#172](https://github.com/pyramation/vim3d/pull/172)).

# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.5.0...@vim3d/blender@0.6.0) (2026-12-07)

### Features

* Render namespaced scenes with core 0.19.0, match qualified camera paths exactly, prefer host cameras by default, and return `null` for missing import files ([#167](https://github.com/pyramation/vim3d/pull/167)).

# [0.5.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.4.0...@vim3d/blender@0.5.0) (2026-12-07)

### Features

* Use the authored Nishita ground color below the horizon for the Cycles backdrop, lighting, and reflections ([#166](https://github.com/pyramation/vim3d/pull/166)).

# [0.4.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.3.2...@vim3d/blender@0.4.0) (2026-12-07)

### Features

* Render HDRI and Nishita environments in Cycles and honor scene-authored path-tracing bounce and clamp settings ([#158](https://github.com/pyramation/vim3d/pull/158)).

## [0.3.2](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.3.1...@vim3d/blender@0.3.2) (2026-12-07)

* Use Three.js 0.18.0 for scene export ([#146](https://github.com/pyramation/vim3d/pull/146)).

## [0.3.1](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.3.0...@vim3d/blender@0.3.1) (2026-12-07)

### Bug Fixes

* **blender:** authored AO applies under physical sky lighting ([#149](https://github.com/pyramation/vim3d/issues/149)) ([ab976f2](https://github.com/pyramation/vim3d/commit/ab976f2e26c4dfcaa5f14fb0c0ab7264d5cbbbdb))

# [0.3.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.2.0...@vim3d/blender@0.3.0) (2026-12-06)


### Features

* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))




# [0.2.0](https://github.com/pyramation/vim3d/compare/@vim3d/blender@0.1.1...@vim3d/blender@0.2.0) (2026-12-06)


### Bug Fixes

* **blender:** render authored curves in Cycles ([f805f33](https://github.com/pyramation/vim3d/commit/f805f33f352655f3b12201d966756fd759c355d2))





## 0.1.1 (2026-12-06)

**Note:** Minor bump for package @vim3d/blender: it now depends on @vim3d/core 0.15, whose `geo:copy` drops the `graph` and `seed` props.





# 0.1.0 (2026-12-06)

### Features

* Add headless rendering of Vim3D scenes with Blender Cycles ([#112](https://github.com/pyramation/vim3d/pull/112)).
* Render world haze, procedural beams, and beam lights in Cycles ([#118](https://github.com/pyramation/vim3d/pull/118)).
