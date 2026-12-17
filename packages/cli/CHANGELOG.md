# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.20.3](https://github.com/vim3d/vim3d/compare/@vim3d/cli@0.20.1...@vim3d/cli@0.20.3) (2026-12-17)

**Note:** Version bump only for package @vim3d/cli





## [0.20.2](https://github.com/vim3d/vim3d/compare/@vim3d/cli@0.20.1...@vim3d/cli@0.20.2) (2026-12-17)

**Note:** Version bump only for package @vim3d/cli





## [0.20.1](https://github.com/vim3d/vim3d/compare/@vim3d/cli@0.20.0...@vim3d/cli@0.20.1) (2026-12-17)

**Note:** Version bump only for package @vim3d/cli





# [0.20.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.12.0...@vim3d/cli@0.20.0) (2026-12-16)


### Features

* /img media sources and obj:projector node (Spec 2) ([#172](https://github.com/pyramation/vim3d/issues/172)) ([5a1764e](https://github.com/pyramation/vim3d/commit/5a1764ea25da4fa7a6d33071d5e86514b3971b4d))
* add namespaced import PATH as NAME command to Spec 2 ([#167](https://github.com/pyramation/vim3d/issues/167)) ([1bd3ad9](https://github.com/pyramation/vim3d/commit/1bd3ad97570a770018eca26bbdbf0f2831f659f5))
* HDRI/Nishita world environment and Cycles path-tracing settings ([#158](https://github.com/pyramation/vim3d/issues/158)) ([52ba278](https://github.com/pyramation/vim3d/commit/52ba278752d00130c47bcfed742613cabd1b7710))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))
* **threejs:** vi keymap, modes, command palette and overlay ([#141](https://github.com/pyramation/vim3d/issues/141)) ([0bf0124](https://github.com/pyramation/vim3d/commit/0bf0124e63b02724c8586fb8ebaf34adbb152ca6))
* **tiles:** bind multiple source:tiles inputs to one builder ([#155](https://github.com/pyramation/vim3d/issues/155)) ([cc96743](https://github.com/pyramation/vim3d/commit/cc967437876c793fed990c5fe97fd8cc84d96694))





# [0.19.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.18.3...@vim3d/cli@0.19.0) (2026-12-16)

### Features

* Build in every asset package through `@vim3d/assets`: streets, vehicles, people, buildings, plants and patterns ([#207](https://github.com/pyramation/vim3d/pull/207)), ([#208](https://github.com/pyramation/vim3d/pull/208)).
* `render` takes `--size`.

## [0.18.3](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.18.2...@vim3d/cli@0.18.3) (2026-12-14)

* Rebuild the bundled viewer with Three.js 0.25.0 for section-cut, outline and studio-lighting render plugins and `createFrameRenderer` ([#181](https://github.com/pyramation/vim3d/pull/181)).

## [0.18.2](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.18.1...@vim3d/cli@0.18.2) (2026-12-12)

* Rebuild the bundled viewer with core 0.21.0 and Three.js 0.24.0 for material tags and the built-in water, sky, fog and bloom plugins ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

## [0.18.1](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.18.0...@vim3d/cli@0.18.1) (2026-12-12)

* Rebuild the bundled viewer with Three.js 0.23.0 for render plugins and the shared HDR/depth pipeline ([#175](https://github.com/pyramation/vim3d/pull/175), [#176](https://github.com/pyramation/vim3d/pull/176)).

# [0.18.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.17.0...@vim3d/cli@0.18.0) (2026-12-07)

### Features

* Serve declared projector media in the viewer and wait for requested video frames before capturing PNGs ([#172](https://github.com/pyramation/vim3d/pull/172)).

# [0.17.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.16.3...@vim3d/cli@0.17.0) (2026-12-07)

### Features

* Use a shared scene reader, watch nested imports, and serve only referenced local viewer assets; rebuild the viewer with core 0.19.0 and Three.js 0.21.0 ([#167](https://github.com/pyramation/vim3d/pull/167)).

## [0.16.3](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.16.2...@vim3d/cli@0.16.3) (2026-12-07)

* Rebuild the bundled viewer with tiles 0.9.0 for rank-based detail budgets ([#169](https://github.com/pyramation/vim3d/pull/169)).

## [0.16.2](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.16.1...@vim3d/cli@0.16.2) (2026-12-07)

* Rebuild the bundled viewer with Three.js 0.20.0 to display authored Nishita ground colors ([#166](https://github.com/pyramation/vim3d/pull/166)).

## [0.16.1](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.16.0...@vim3d/cli@0.16.1) (2026-12-07)

* Rebuild the bundled viewer with tiles 0.8.0 for per-source bounding-box margins and shared builder detail budgets ([#163](https://github.com/pyramation/vim3d/pull/163), [#164](https://github.com/pyramation/vim3d/pull/164)).

# [0.16.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.15.0...@vim3d/cli@0.16.0) (2026-12-07)

### Features

* The bundled viewer supports HDRI and Nishita environments and serves only scene-referenced local environment maps ([#158](https://github.com/pyramation/vim3d/pull/158)).
* The bundled viewer selects bounded coarse query tiles for overview views ([#161](https://github.com/pyramation/vim3d/pull/161)).

# [0.15.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.14.1...@vim3d/cli@0.15.0) (2026-12-07)

### Features

* The bundled viewer and `--builders` support multiple named tile sources per builder ([#155](https://github.com/pyramation/vim3d/pull/155)).

## [0.14.1](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.14.0...@vim3d/cli@0.14.1) (2026-12-07)

* Bundle the updated viewer with mesh vertex colors and point light instances ([#146](https://github.com/pyramation/vim3d/pull/146)).
* Bundle tiles 0.5.1 so features shared by visible tiles mount only once and remain visible when the owning tile leaves view ([#151](https://github.com/pyramation/vim3d/pull/151)).

# [0.14.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.13.0...@vim3d/cli@0.14.0) (2026-12-06)


### Features

* **threejs:** vi keymap, modes, command palette and overlay ([#141](https://github.com/pyramation/vim3d/issues/141)) ([0bf0124](https://github.com/pyramation/vim3d/commit/0bf0124e63b02724c8586fb8ebaf34adbb152ca6))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))




# [0.13.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.12.0...@vim3d/cli@0.13.0) (2026-12-06)

**Note:** Minor bump for package @vim3d/cli: it now depends on @vim3d/core 0.15, whose `geo:copy` drops the `graph` and `seed` props.





# [0.12.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.7.0...@vim3d/cli@0.12.0) (2026-12-06)


### Features

* **cli:** add `vim3d-cli tile` offline GeoJSON tiler ([#122](https://github.com/pyramation/vim3d/issues/122)) ([231abf6](https://github.com/pyramation/vim3d/commit/231abf6c5f075b5da27f36cc193ecf3b9ad9ace6))
* **cli:** photo-to-scene prototype (`vim3d-cli photo`) ([#124](https://github.com/pyramation/vim3d/issues/124)) ([9fd4c4e](https://github.com/pyramation/vim3d/commit/9fd4c4e24744d5499bda34ba6903f9874fa65a24))
* **cli:** render frame sequences with per-frame `$F` ([#91](https://github.com/pyramation/vim3d/issues/91)) ([613e55a](https://github.com/pyramation/vim3d/commit/613e55a8b72b666e1db333f7743c0ca6bdf1ad9c))
* **cli:** terrain, laser-free plate and simulated beams for `vim3d-cli photo` ([#126](https://github.com/pyramation/vim3d/issues/126)) ([3581466](https://github.com/pyramation/vim3d/commit/3581466a99133925369a409d9277ce18ed321d92))
* path-following camera (`camera follow`) and `vim3d render` snapshots ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))
* **threejs:** opt-in ambient occlusion on fill light, shadow quality option ([#109](https://github.com/pyramation/vim3d/issues/109)) ([9ceee86](https://github.com/pyramation/vim3d/commit/9ceee869474c63b99f68d613c180ae664843a8b5))
* **threejs:** render shared Spec 2 lights, shadows, emission and scene AO ([#113](https://github.com/pyramation/vim3d/issues/113)) ([9a61511](https://github.com/pyramation/vim3d/commit/9a615117de52aafe03a0544e1a7144e8b7fa3414))
* **tiles:** stream source:tiles into registered builders from the CLI viewer ([#125](https://github.com/pyramation/vim3d/issues/125)) ([9f26a14](https://github.com/pyramation/vim3d/commit/9f26a140ef868baa949b3c1ce4323b974dedcc3e))
* **tiles:** streamed Terrarium elevation source for any scene ([#128](https://github.com/pyramation/vim3d/issues/128)) ([8c809ea](https://github.com/pyramation/vim3d/commit/8c809eaea3e376617c50b1c7d41cf70f5dfed780))





# [0.11.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.10.0...@vim3d/cli@0.11.0) (2026-12-06)

### Features

* Add ambient occlusion and shadow map size options to `vim3d render` ([#109](https://github.com/pyramation/vim3d/pull/109)).





# [0.10.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.9.0...@vim3d/cli@0.10.0) (2026-12-06)

### Features

* Use `@vim3d/core@^0.11.0` and `@vim3d/threejs@^0.12.0` to render Spec 2 city-builder scenes.





# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.8.0...@vim3d/cli@0.9.0) (2026-12-06)


### Features

* **cli:** render frame sequences with per-frame `$F` ([#91](https://github.com/pyramation/vim3d/issues/91)) ([613e55a](https://github.com/pyramation/vim3d/commit/613e55a8b72b666e1db333f7743c0ca6bdf1ad9c))





# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.7.1...@vim3d/cli@0.8.0) (2026-12-06)


### Features

* render path-camera snapshots at chosen progress values in headless Chrome ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))





## [0.7.1](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.7.0...@vim3d/cli@0.7.1) (2026-12-06)

**Note:** Version bump only for package @vim3d/cli





# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.1.0...@vim3d/cli@0.7.0) (2026-12-06)


### Features

* **cli:** add vim3d-cli view with Three.js and Blocks renderers ([#71](https://github.com/pyramation/vim3d/issues/71)) ([44601be](https://github.com/pyramation/vim3d/commit/44601be4f931fc9b474db253512c0a153d811ee5))
* **cli:** check and eval Spec 2 scenes via @vim3d/core ([#42](https://github.com/pyramation/vim3d/issues/42)) ([79fc346](https://github.com/pyramation/vim3d/commit/79fc3467f8246c4903fe51aeca509d405777c7bb))
* **react:** add camera and background props to vim3d:Scene; pass them from vim3d-cli view --blocks ([#74](https://github.com/pyramation/vim3d/issues/74)) ([0a1d3a5](https://github.com/pyramation/vim3d/commit/0a1d3a58711d8514f24ab42bdbfdd1b41838ab33))
* **threejs:** camera navigation controls; on by default in @vim3d/react and vim3d-cli view ([#77](https://github.com/pyramation/vim3d/issues/77)) ([f0bcd86](https://github.com/pyramation/vim3d/commit/f0bcd868b084c133c8703076fd344bdbf7bdfa79))





# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.5.0...@vim3d/cli@0.6.0) (2026-12-06)


### Features

* **threejs:** camera navigation controls; on by default in @vim3d/react and vim3d-cli view ([#77](https://github.com/pyramation/vim3d/issues/77)) ([f0bcd86](https://github.com/pyramation/vim3d/commit/f0bcd868b084c133c8703076fd344bdbf7bdfa79))





# [0.5.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.3.0...@vim3d/cli@0.5.0) (2026-12-06)


### Features

* **cli:** add vim3d-cli view with Three.js and Blocks renderers ([#71](https://github.com/pyramation/vim3d/issues/71)) ([44601be](https://github.com/pyramation/vim3d/commit/44601be4f931fc9b474db253512c0a153d811ee5))
* **react:** add camera and background props to vim3d:Scene; pass them from vim3d-cli view --blocks ([#74](https://github.com/pyramation/vim3d/issues/74)) ([0a1d3a5](https://github.com/pyramation/vim3d/commit/0a1d3a58711d8514f24ab42bdbfdd1b41838ab33))





# [0.4.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.3.0...@vim3d/cli@0.4.0) (2026-12-06)


### Features

* **cli:** add vim3d-cli view with Three.js and Blocks renderers ([#71](https://github.com/pyramation/vim3d/issues/71)) ([44601be](https://github.com/pyramation/vim3d/commit/44601be4f931fc9b474db253512c0a153d811ee5))





# [0.3.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.1.0...@vim3d/cli@0.3.0) (2026-12-05)


### Features

* **cli:** check and eval Spec 2 scenes via @vim3d/core ([#42](https://github.com/pyramation/vim3d/issues/42)) ([79fc346](https://github.com/pyramation/vim3d/commit/79fc3467f8246c4903fe51aeca509d405777c7bb))





## [0.2.5](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.2.4...@vim3d/cli@0.2.5) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.5`





## [0.2.4](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.2.3...@vim3d/cli@0.2.4) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.4`





## [0.2.3](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.2.2...@vim3d/cli@0.2.3) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.3`





## [0.2.2](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.2.1...@vim3d/cli@0.2.2) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.2`





## [0.2.1](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.2.0...@vim3d/cli@0.2.1) (2026-12-05)

**Note:** Dependency bump to `@vim3d/core@^0.2.1`





# [0.2.0](https://github.com/pyramation/vim3d/compare/@vim3d/cli@0.1.0...@vim3d/cli@0.2.0) (2026-12-05)


### Features

* **cli:** check and eval Spec 2 scenes via @vim3d/core ([#42](https://github.com/pyramation/vim3d/issues/42)) ([79fc346](https://github.com/pyramation/vim3d/commit/79fc3467f8246c4903fe51aeca509d405777c7bb))





# 0.1.0 (2026-12-04)


### Features

* **js:** add scoped Vim3D workspace packages ([04b033c](https://github.com/pyramation/vim3d/commit/04b033c65114301015b51892534d18ce9931589c))
