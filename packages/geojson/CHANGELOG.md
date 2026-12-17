# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.11.6](https://github.com/vim3d/vim3d/compare/@vim3d/geojson@0.11.4...@vim3d/geojson@0.11.6) (2026-12-17)

**Note:** Version bump only for package @vim3d/geojson





## [0.11.5](https://github.com/vim3d/vim3d/compare/@vim3d/geojson@0.11.4...@vim3d/geojson@0.11.5) (2026-12-17)

**Note:** Version bump only for package @vim3d/geojson





## [0.11.4](https://github.com/vim3d/vim3d/compare/@vim3d/geojson@0.11.3...@vim3d/geojson@0.11.4) (2026-12-17)

**Note:** Version bump only for package @vim3d/geojson





## [0.11.3](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.8.0...@vim3d/geojson@0.11.3) (2026-12-16)

**Note:** Version bump only for package @vim3d/geojson





## [0.11.2](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.11.1...@vim3d/geojson@0.11.2) (2026-12-16)

* Follow `@vim3d/core` 0.22.0.

## [0.11.1](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.11.0...@vim3d/geojson@0.11.1) (2026-12-12)

* Update the core dependency to `^0.21.0` ([#178](https://github.com/pyramation/vim3d/pull/178), [#179](https://github.com/pyramation/vim3d/pull/179)).

# [0.11.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.10.1...@vim3d/geojson@0.11.0) (2026-12-07)

* Update the core dependency to `^0.20.0` ([#172](https://github.com/pyramation/vim3d/pull/172)).

## [0.10.1](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.10.0...@vim3d/geojson@0.10.1) (2026-12-07)

* Update the core dependency to `^0.19.0` ([#167](https://github.com/pyramation/vim3d/pull/167)).

# [0.10.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.9.0...@vim3d/geojson@0.10.0) (2026-12-06)

**Note:** Version bump only for package @vim3d/geojson




# [0.9.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.8.0...@vim3d/geojson@0.9.0) (2026-12-06)

**Note:** Minor bump for package @vim3d/geojson: it now depends on @vim3d/core 0.15, whose `geo:copy` drops the `graph` and `seed` props.





# [0.8.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.2.0...@vim3d/geojson@0.8.0) (2026-12-06)


### Features

* **core:** Spec 2 terrain heightfields and draping ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))
* **geojson:** fetch GeoJSON at load time, resample it, map it to scene curves ([#80](https://github.com/pyramation/vim3d/issues/80)) ([fecd431](https://github.com/pyramation/vim3d/commit/fecd4318ac8534648472f2c6370c6cc0d8e894e6))
* **geojson:** scene points, polygon fills and street ribbons, release 0.5.0 ([#84](https://github.com/pyramation/vim3d/issues/84)) ([8834948](https://github.com/pyramation/vim3d/commit/8834948ce55c6ec2700aa46668463ae0b5ae6b2c))
* **geojson:** topology-aware resampling and borders(), release 0.4.0 ([#82](https://github.com/pyramation/vim3d/issues/82)) ([192a813](https://github.com/pyramation/vim3d/commit/192a813e416e03375c765f822d00b0aa40ea8df2))





# [0.7.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.6.0...@vim3d/geojson@0.7.0) (2026-12-06)

### Features

* Use `@vim3d/core@^0.11.0` for Spec 2 geometry evaluation.





# [0.6.0](https://github.com/pyramation/vim3d/compare/@vim3d/geojson@0.5.0...@vim3d/geojson@0.6.0) (2026-12-06)


### Features

* **geojson:** optionally drape GeoJSON points, curves, and ribbons over terrain ([#93](https://github.com/pyramation/vim3d/issues/93)) ([8140ea9](https://github.com/pyramation/vim3d/commit/8140ea9aa684a348fcdd65b9c78e4158915a99a1))





# 0.5.0 (2026-12-06)


### Features

* **geojson:** `toScenePoints`, `toSceneFills` and `toSceneRibbons` for labels, trees, filled polygons and street ribbons ([#84](https://github.com/pyramation/vim3d/issues/84))

# 0.4.0 (2026-12-06)


### Features

* **geojson:** topology-aware resampling (`topology: true`) and `borders()`, so shared borders are simplified and drawn once ([#82](https://github.com/pyramation/vim3d/issues/82))

# 0.3.0 (2026-12-06)


### Features

* **geojson:** fetch GeoJSON at load time, resample it, map it to scene curves ([#80](https://github.com/pyramation/vim3d/issues/80)) ([fecd431](https://github.com/pyramation/vim3d/commit/fecd431))



# 0.2.0 (2026-12-06)


### Features

* **geojson:** scaffold @vim3d/geojson with Douglas-Peucker simplifyLine ([d572b73](https://github.com/pyramation/vim3d/commit/d572b73a77946d7543bf83b63daca5c26c75f94a))
