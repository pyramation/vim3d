# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.4.6](https://github.com/vim3d/vim3d/compare/vim3d.js@0.4.4...vim3d.js@0.4.6) (2026-12-17)

**Note:** Version bump only for package vim3d.js





## [0.4.5](https://github.com/vim3d/vim3d/compare/vim3d.js@0.4.4...vim3d.js@0.4.5) (2026-12-17)

**Note:** Version bump only for package vim3d.js





## [0.4.4](https://github.com/vim3d/vim3d/compare/vim3d.js@0.4.3...vim3d.js@0.4.4) (2026-12-17)

**Note:** Version bump only for package vim3d.js





## [0.4.3](https://github.com/pyramation/vim3d/compare/vim3d.js@0.4.1...vim3d.js@0.4.3) (2026-12-06)

**Note:** Version bump only for package vim3d.js





## [0.4.2](https://github.com/pyramation/vim3d/compare/vim3d.js@0.4.1...vim3d.js@0.4.2) (2026-12-06)

### Bug Fixes

* **spec1:** reject gable, hip and baywindow scene commands instead of silently ignoring them ([#86](https://github.com/pyramation/vim3d/issues/86)) ([f8711b3](https://github.com/pyramation/vim3d/commit/f8711b3f61dcd7d4dc56163a619ae596b14f35ab))





## [0.4.1](https://github.com/pyramation/vim3d/compare/vim3d.js@0.3.0...vim3d.js@0.4.1) (2026-12-06)

**Note:** Version bump only for package vim3d.js





# [0.4.0](https://github.com/pyramation/vim3d/compare/vim3d.js@0.3.0...vim3d.js@0.4.0) (2026-12-05)

**Note:** Version bump only for package vim3d.js





## [0.3.2](https://github.com/pyramation/vim3d/compare/vim3d.js@0.3.1...vim3d.js@0.3.2) (2026-12-05)


### Bug Fixes

* Keep slash-prefixed selection names literal in the WASM Spec 1 scene reader ([#64](https://github.com/pyramation/vim3d/pull/64)).





## [0.3.1](https://github.com/pyramation/vim3d/compare/vim3d.js@0.3.0...vim3d.js@0.3.1) (2026-12-05)


### Bug Fixes

* Save procedural channels inline so reloading a saved scene does not crash ([#59](https://github.com/pyramation/vim3d/pull/59)).
* Keep unquoted `name` and `s` operands such as `ch(1)` literal in the WASM scene reader ([#61](https://github.com/pyramation/vim3d/pull/61)).





# 0.3.0 (2026-12-04)


### Bug Fixes

* **js:** a define call reads every body its name has had ([422d88b](https://github.com/pyramation/vim3d/commit/422d88b4ec44aa7ca34fd028cacf97a4150ac656))
* **js:** Backspace and Delete reach the command line as 8 and 127 ([099042d](https://github.com/pyramation/vim3d/commit/099042db4b474db582d1575cfbacf50b01f0f46a))
* **js:** find a scene's files by expanding include, repeat and define as vim3d does ([42bb570](https://github.com/pyramation/vim3d/commit/42bb570b67b70a7064d53ccd0b9fa5b248a49d15))
* **js:** give the wasm build an 8 MB stack so quitting with q no longer corrupts the heap ([3fccad9](https://github.com/pyramation/vim3d/commit/3fccad9b9999d20fd8f454c8ad900786e75cfbd6))
* **js:** ignore spot and attenuation values GL rejects ([1d7d808](https://github.com/pyramation/vim3d/commit/1d7d8089349c54f0f3ab37280ffbdb5ce368615c))
* **js:** light spotlights and point lights the way GL does, with attenuation and cones ([825ce39](https://github.com/pyramation/vim3d/commit/825ce3932d30544fc2b47068057b2541d5d5f10d))
* **js:** loadScene makes its folder, so it works after an empty mount ([ca79b3a](https://github.com/pyramation/vim3d/commit/ca79b3ae9b82e268551fe788d7fe39e9a6b5d541))
* **js:** polygon mode getter, power-of-two textures, RGB screen reads, and exit and unmount stop the viewer ([06a4ad3](https://github.com/pyramation/vim3d/commit/06a4ad3df0f6082c6fd9fa8cfdf5b4912695a74d))
* **js:** read a scene again when defines are added; tell same define bodies apart by folder ([22f5afa](https://github.com/pyramation/vim3d/commit/22f5afae1f90f44a8cc72c401459b7631e21a522))
* **js:** read a scene at most 8 times per load, so scenes loading each other end ([da6cd53](https://github.com/pyramation/vim3d/commit/da6cd5386cf428639cc1eaa990fc07f572a587a4))
* **js:** read each loaded scene with the defines the scenes loaded before it left ([57bb969](https://github.com/pyramation/vim3d/commit/57bb9690e461e426ad973b3ac99bcebd08db38f3))
* **js:** work out ./ and ../ in paths; keep each scene's defines to the scenes it loads, in order ([d407566](https://github.com/pyramation/vim3d/commit/d407566002d711b058eb23ede70788d1211ea256))


### Features

* **js:** fetch only the scene files a page loads, not a 5 MB data bundle ([b5f4358](https://github.com/pyramation/vim3d/commit/b5f4358dc1e650a00f5778a13af7cfe3f77816e3))
* **js:** vim3d.js, the Emscripten build of Vim3D for the browser, and the vim3d package ([b9f83b0](https://github.com/pyramation/vim3d/commit/b9f83b0471a98ec5286028a6bcb4f4a6e63e513f))
