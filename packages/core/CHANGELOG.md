# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.23.3](https://github.com/vim3d/vim3d/compare/@vim3d/core@0.23.1...@vim3d/core@0.23.3) (2026-12-17)

**Note:** Version bump only for package @vim3d/core





## [0.23.2](https://github.com/vim3d/vim3d/compare/@vim3d/core@0.23.1...@vim3d/core@0.23.2) (2026-12-17)

**Note:** Version bump only for package @vim3d/core





## [0.23.1](https://github.com/vim3d/vim3d/compare/@vim3d/core@0.23.0...@vim3d/core@0.23.1) (2026-12-17)

**Note:** Version bump only for package @vim3d/core





# [0.23.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.14.0...@vim3d/core@0.23.0) (2026-12-16)


### Bug Fixes

* **core:** preserve authored view camera through storage and edits ([#148](https://github.com/pyramation/vim3d/issues/148)) ([9d8177c](https://github.com/pyramation/vim3d/commit/9d8177c800698e08ecd1bf712f49074fbcc7c436))


### Features

* /img media sources and obj:projector node (Spec 2) ([#172](https://github.com/pyramation/vim3d/issues/172)) ([5a1764e](https://github.com/pyramation/vim3d/commit/5a1764ea25da4fa7a6d33071d5e86514b3971b4d))
* add namespaced import PATH as NAME command to Spec 2 ([#167](https://github.com/pyramation/vim3d/issues/167)) ([1bd3ad9](https://github.com/pyramation/vim3d/commit/1bd3ad97570a770018eca26bbdbf0f2831f659f5))
* below-horizon ground color for Nishita environments ([#166](https://github.com/pyramation/vim3d/issues/166)) ([c4e95b0](https://github.com/pyramation/vim3d/commit/c4e95b0c04f368f9021ab9cce15f58d41e85e0fb))
* **core:** accept geometry lists in geo:merge ([#132](https://github.com/pyramation/vim3d/issues/132)) ([c07811a](https://github.com/pyramation/vim3d/commit/c07811a41c88918feff8eddade0f8b3974d1edcc))
* **core:** add geo:attribute-random and geo:attribute-set point nodes ([#137](https://github.com/pyramation/vim3d/issues/137)) ([3225c24](https://github.com/pyramation/vim3d/commit/3225c24c1551edfb2b32641a45e28975cda18f53))
* **core:** add geo:jitter seeded point jitter node ([#133](https://github.com/pyramation/vim3d/issues/133)) ([11a7bc8](https://github.com/pyramation/vim3d/commit/11a7bc8fbc20cb84c116e91e10aaf04916222a55))
* **core:** add geo:place node for placing geometry at a point frame ([#131](https://github.com/pyramation/vim3d/issues/131)) ([e5f2120](https://github.com/pyramation/vim3d/commit/e5f2120f2017ad0963f023fd9c01bb562036d7d1))
* **core:** add geo:point-filter node ([#135](https://github.com/pyramation/vim3d/issues/135)) ([5e545a4](https://github.com/pyramation/vim3d/commit/5e545a4f5448efcdc847f7b198ee8c853937bd5b))
* **core:** add parameterized footprint geometry node ([#130](https://github.com/pyramation/vim3d/issues/130)) ([5208573](https://github.com/pyramation/vim3d/commit/5208573b03428115b2a383b5b1daa9d50ccf0fb0))
* **core:** applySceneCommand for immutable StorageGraph edits ([#142](https://github.com/pyramation/vim3d/issues/142)) ([cafadc5](https://github.com/pyramation/vim3d/commit/cafadc5754d657913114673c333985a8c7c9fabf))
* **core:** drape point lists onto heightfields ([#136](https://github.com/pyramation/vim3d/issues/136)) ([20f977c](https://github.com/pyramation/vim3d/commit/20f977cf1be72f2a6054b32b4069ef7cbad59c7b))
* **core:** expose placement samples from geo:resample ([#134](https://github.com/pyramation/vim3d/issues/134)) ([e7b9bdb](https://github.com/pyramation/vim3d/commit/e7b9bdbd31857b3c599b835ba265e462f93fe489))
* **core:** make geo:copy a core:forEach + geo:place + geo:merge shortcut ([#139](https://github.com/pyramation/vim3d/issues/139)) ([ecdac5c](https://github.com/pyramation/vim3d/commit/ecdac5c3850c99c6b67eab0879721c4000cffea9))
* HDRI/Nishita world environment and Cycles path-tracing settings ([#158](https://github.com/pyramation/vim3d/issues/158)) ([52ba278](https://github.com/pyramation/vim3d/commit/52ba278752d00130c47bcfed742613cabd1b7710))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))
* **tiles:** bind multiple source:tiles inputs to one builder ([#155](https://github.com/pyramation/vim3d/issues/155)) ([cc96743](https://github.com/pyramation/vim3d/commit/cc967437876c793fed990c5fe97fd8cc84d96694))


### BREAKING CHANGES

* **core:** geo:copy no longer accepts graph or seed.





# [0.22.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.21.0...@vim3d/core@0.22.0) (2026-12-16)

### Features

* Add expressions for patterns, with a period each way for the pattern noises, and scenes that show a row of things for catalogues.
* Add L-systems with several parameters a rule, arithmetic and conditions; plant geometry (`geo:tube`, `geo:leaf`, `geo:stamp`); and instances with levels of detail.
* The asset nodes now come from packages a host installs: `@vim3d/assets` installs every one.

# [0.21.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.20.0...@vim3d/core@0.21.0) (2026-12-12)

### Features

* Add Spec 2 semantic material tags (`tag NAME ...`, `tag none`), carried on `MaterialSnapshot.tags` and editable in timed events ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

# [0.20.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.19.0...@vim3d/core@0.20.0) (2026-12-07)

### Features

* Add Spec 2 `/img` media sources, the independent `obj:projector` asset, and ray-grid hit and overspray inspection ([#172](https://github.com/pyramation/vim3d/pull/172)).

# [0.19.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.18.0...@vim3d/core@0.19.0) (2026-12-07)

### Features

* Mount namespaced scene imports under `/obj/NAME`, preserve nested StorageGraph subnets, and rebase relative texture paths ([#167](https://github.com/pyramation/vim3d/pull/167)).

# [0.18.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.17.0...@vim3d/core@0.18.0) (2026-12-07)

### Features

* Parse, validate, and preserve an optional linear RGB Nishita ground color in scenes and frame snapshots ([#166](https://github.com/pyramation/vim3d/pull/166)).

# [0.17.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.16.2...@vim3d/core@0.17.0) (2026-12-07)

### Features

* Parse, persist, and evaluate HDRI and Nishita world environments and scene-authored path-tracing bounce and clamp settings ([#158](https://github.com/pyramation/vim3d/pull/158)).

## [0.16.2](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.16.1...@vim3d/core@0.16.2) (2026-12-07)

### Bug Fixes

* Use declared tile-source ports to skip static evaluation of streamed builders, even when their props have defaults ([#155](https://github.com/pyramation/vim3d/pull/155)).

## [0.16.1](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.16.0...@vim3d/core@0.16.1) (2026-12-07)

### Bug Fixes

* **core:** preserve authored view camera through storage and edits ([#148](https://github.com/pyramation/vim3d/issues/148)) ([9d8177c](https://github.com/pyramation/vim3d/commit/9d8177c800698e08ecd1bf712f49074fbcc7c436))

# [0.16.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.15.0...@vim3d/core@0.16.0) (2026-12-06)


### Features

* **core:** applySceneCommand for immutable StorageGraph edits ([#142](https://github.com/pyramation/vim3d/issues/142)) ([cafadc5](https://github.com/pyramation/vim3d/commit/cafadc5754d657913114673c333985a8c7c9fabf))
* opt-in sky environment lighting and view transform (AgX) ([#143](https://github.com/pyramation/vim3d/issues/143)) ([9e4585d](https://github.com/pyramation/vim3d/commit/9e4585d4544f219a7152b5d4f9c374c44be44585))




# [0.15.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.14.0...@vim3d/core@0.15.0) (2026-12-06)


### Features

* **core:** accept geometry lists in geo:merge ([#132](https://github.com/pyramation/vim3d/issues/132)) ([c07811a](https://github.com/pyramation/vim3d/commit/c07811a41c88918feff8eddade0f8b3974d1edcc))
* **core:** add geo:attribute-random and geo:attribute-set point nodes ([#137](https://github.com/pyramation/vim3d/issues/137)) ([3225c24](https://github.com/pyramation/vim3d/commit/3225c24c1551edfb2b32641a45e28975cda18f53))
* **core:** add geo:jitter seeded point jitter node ([#133](https://github.com/pyramation/vim3d/issues/133)) ([11a7bc8](https://github.com/pyramation/vim3d/commit/11a7bc8fbc20cb84c116e91e10aaf04916222a55))
* **core:** add geo:place node for placing geometry at a point frame ([#131](https://github.com/pyramation/vim3d/issues/131)) ([e5f2120](https://github.com/pyramation/vim3d/commit/e5f2120f2017ad0963f023fd9c01bb562036d7d1))
* **core:** add geo:point-filter node ([#135](https://github.com/pyramation/vim3d/issues/135)) ([5e545a4](https://github.com/pyramation/vim3d/commit/5e545a4f5448efcdc847f7b198ee8c853937bd5b))
* **core:** add parameterized footprint geometry node ([#130](https://github.com/pyramation/vim3d/issues/130)) ([5208573](https://github.com/pyramation/vim3d/commit/5208573b03428115b2a383b5b1daa9d50ccf0fb0))
* **core:** drape point lists onto heightfields ([#136](https://github.com/pyramation/vim3d/issues/136)) ([20f977c](https://github.com/pyramation/vim3d/commit/20f977cf1be72f2a6054b32b4069ef7cbad59c7b))
* **core:** expose placement samples from geo:resample ([#134](https://github.com/pyramation/vim3d/issues/134)) ([e7b9bdb](https://github.com/pyramation/vim3d/commit/e7b9bdbd31857b3c599b835ba265e462f93fe489))
* **core:** make geo:copy a core:forEach + geo:place + geo:merge shortcut ([#139](https://github.com/pyramation/vim3d/issues/139)) ([ecdac5c](https://github.com/pyramation/vim3d/commit/ecdac5c3850c99c6b67eab0879721c4000cffea9))


### BREAKING CHANGES

* **core:** `geo:copy` no longer accepts `graph` or `seed`; write per-point templates as `core:forEach` + `geo:place` + `geo:merge`.



# [0.14.0](https://github.com/pyramation/vim3d/compare/@vim3d/core@0.6.0...@vim3d/core@0.14.0) (2026-12-06)


### Bug Fixes

* **core:** correct inspectBeam terrain sampling ([#129](https://github.com/pyramation/vim3d/issues/129)) ([4749a04](https://github.com/pyramation/vim3d/commit/4749a04db11be2cd0a2593b5d8e55ab1d87de85e))


### Features

* add geo:stack storey stacks ([#104](https://github.com/pyramation/vim3d/issues/104)) ([a300dec](https://github.com/pyramation/vim3d/commit/a300decb04756e1567b50f837cb0c6c39d430c24))
* add simple isometric terraforming to @vim3d/core and @vim3d/threejs ([#97](https://github.com/pyramation/vim3d/issues/97)) ([47d9459](https://github.com/pyramation/vim3d/commit/47d9459554be48d19608432f33ebf68f9d0faa44))
* beam object kind (simulation-only laser/searchlight beams) ([#83](https://github.com/pyramation/vim3d/issues/83)) ([867c68e](https://github.com/pyramation/vim3d/commit/867c68e0f05b5e79e926f49e07ef1cfece3f59d5))
* **cli:** terrain, laser-free plate and simulated beams for `vim3d-cli photo` ([#126](https://github.com/pyramation/vim3d/issues/126)) ([3581466](https://github.com/pyramation/vim3d/commit/3581466a99133925369a409d9277ce18ed321d92))
* **core:** add geo:lsystem node ([#103](https://github.com/pyramation/vim3d/issues/103)) ([f16b276](https://github.com/pyramation/vim3d/commit/f16b276f151b09167379fd2cbd2d50644a6b0010))
* **core:** add geo:offset for parallel curves ([#101](https://github.com/pyramation/vim3d/issues/101)) ([8b2db1a](https://github.com/pyramation/vim3d/commit/8b2db1ad73b09ce02d941cb302f9c1b92e90e199))
* **core:** add geo:resample curve node ([#100](https://github.com/pyramation/vim3d/issues/100)) ([d8913df](https://github.com/pyramation/vim3d/commit/d8913dfdcd5d48a6b3044f4c2f872574006feecf))
* **core:** add geo:sweep profile sweep node ([#102](https://github.com/pyramation/vim3d/issues/102)) ([4650983](https://github.com/pyramation/vim3d/commit/46509830671cf9495904e4edbacfa1e60c856c96))
* **core:** add seeded geo:noise node and 2D noise helpers ([#94](https://github.com/pyramation/vim3d/issues/94)) ([853f006](https://github.com/pyramation/vim3d/commit/853f00673d97f9e34a23e453c1ad9a9ae21306c8))
* **core:** project facade drawings onto massing ([#99](https://github.com/pyramation/vim3d/issues/99)) ([93fd379](https://github.com/pyramation/vim3d/commit/93fd379d17b345347bd3e01120e3cd5a2d38fe7f))
* **core:** resolve host-registered geometry nodes in geo:copy ([#111](https://github.com/pyramation/vim3d/issues/111)) ([090f6ef](https://github.com/pyramation/vim3d/commit/090f6ef745b10c95ec707e3df97d22bbbaf8e35e))
* **core:** Spec 2 projection maps (geo:projection-map) ([#96](https://github.com/pyramation/vim3d/issues/96)) ([4fd34b3](https://github.com/pyramation/vim3d/commit/4fd34b39ab908b7ed422900bc6e3b164803ce32c))
* **core:** Spec 2 terrain heightfields and draping ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))
* **core:** stamp custom point attributes in geo:copy ([#117](https://github.com/pyramation/vim3d/issues/117)) ([fab10d5](https://github.com/pyramation/vim3d/commit/fab10d5b867e992a344d8dce5d5ef6a17aaee743))
* path-following camera (`camera follow`) and `vim3d render` snapshots ([#88](https://github.com/pyramation/vim3d/issues/88)) ([445b5ac](https://github.com/pyramation/vim3d/commit/445b5ac85777629bc6d76c64260d907677641b54))
* **spec2:** add seeded geo:copy to points ([#105](https://github.com/pyramation/vim3d/issues/105)) ([df5a12f](https://github.com/pyramation/vim3d/commit/df5a12f24ca1a6222691fde6d291e5c9f6cf07e3))
* **spec2:** gable, hip and baywindow architectural primitives ([#86](https://github.com/pyramation/vim3d/issues/86)) ([f8711b3](https://github.com/pyramation/vim3d/commit/f8711b3f61dcd7d4dc56163a619ae596b14f35ab))
* **spec2:** geo:difference boolean subtract and closed geo:extrude ([#98](https://github.com/pyramation/vim3d/issues/98)) ([792af8a](https://github.com/pyramation/vim3d/commit/792af8aeb097a58665d62ccf6e47de97e451f87b))
* **spec2:** geo:openings windows per wall facet (cut or inset) ([#106](https://github.com/pyramation/vim3d/issues/106)) ([dd5ac40](https://github.com/pyramation/vim3d/commit/dd5ac40b4d060a8474cdc45afad89e15e5cd962f))
* **tiles:** add source:tiles node and bbox query driver ([#123](https://github.com/pyramation/vim3d/issues/123)) ([f536d04](https://github.com/pyramation/vim3d/commit/f536d043c2de06094a98c66796e043366582f36b))
* **tiles:** stream source:tiles into registered builders from the CLI viewer ([#125](https://github.com/pyramation/vim3d/issues/125)) ([9f26a14](https://github.com/pyramation/vim3d/commit/9f26a140ef868baa949b3c1ce4323b974dedcc3e))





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
