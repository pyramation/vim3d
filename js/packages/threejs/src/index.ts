export const name = '@vim3d/threejs';
export type {
  AnalyserLike, RecordedChannelTable, WebAudioConnectOptions, WebAudioMicrophoneOptions, WebAudioSourceOptions,
} from './audio.js';
export {
  DEFAULT_AUDIO_BANDS, DEFAULT_AUDIO_FEATURE_PORTS, WebAudioChannelSource,
} from './audio.js';
export type { BeamMesh } from './beam.js';
export { applyBeam, createBeam } from './beam.js';
export type {
  BloomPluginOptions, DepthFogPluginOptions, PhysicalSkyPlugin, PhysicalSkyPluginOptions, WaterPluginOptions,
} from './builtin-plugins.js';
export { createBloomPlugin, createDepthFogPlugin, createPhysicalSkyPlugin, createWaterPlugin } from './builtin-plugins.js';
export { VIM3D_COMMANDS } from './command-table.js';
export type {
  DragBinding, DragMode, ViewAction, ViewBindings, ViewControlsOptions, ViewState, Vim3DControlsEvents, Vim3DEditHandler,
  Vim3DEditRequest, Vim3DEditResult, Vim3DMenuItem, Vim3DMenuRequest, Vim3DViewerState,
} from './controls.js';
export { DEFAULT_VIEW_BINDINGS, Vim3DViewControls } from './controls.js';
export { DEFAULT_DISPLAY, Vim3DDisplay, type Vim3DDisplayState, type Vim3DDisplayToggle } from './display.js';
export type {
  OutlineMeshContext, OutlinePlugin, OutlinePluginOptions, SectionCutContext, SectionCutPlugin,
  SectionCutPluginOptions, SectionDashOptions, StudioLightingPlugin, StudioLightingPluginOptions, StudioLightSpec,
} from './drawing-plugins.js';
export {
  createOutlinePlugin, createSectionCutPlugin, createStudioLightingPlugin,
} from './drawing-plugins.js';
export { createExtrudeGeometry, createMeshGeometry, EXTRUDE_TILE } from './geometry.js';
export { createIsometricCamera, type IsometricCameraOptions,updateIsometricCameraAspect } from './isometric.js';
export { GAME_KEYMAP, rebindKeymap, VI_KEYMAP, type Vim3DKeyBinding, type Vim3DKeymapPreset, type Vim3DMode } from './keymap.js';
export { type MaterialShaderPatch, patchMaterialShader } from './material-shader.js';
export { mountVim3DOverlay, type Vim3DOverlay, type Vim3DOverlayOptions } from './overlay.js';
export {
  Vim3DCommandPalette,   type Vim3DCommandPaletteOptions, type Vim3DCommandRow, type Vim3DPaletteEdit, type Vim3DPaletteEntry,
  type Vim3DPaletteResult,
} from './palette.js';
export type { FrameRenderer, FrameScheduler, LiveChannelProvider, PlayerOptions, PlayerRenderHook } from './player.js';
export { Vim3DPlayer } from './player.js';
export type {
  GtaoPlugin, RenderMaterialContext, RenderPassContext, RenderPassStage, RenderPluginOverrides,
  RenderPluginPass, RenderSceneContext, Vim3DRenderPlugin,
} from './plugins.js';
export {
  composeRenderPlugins, createGtaoPlugin, mergePluginOverrides, pluginsNeedPipeline, pluginsNeedReversedDepth,
  pluginsSampleCount,
} from './plugins.js';
export {
  type AmbientOcclusionOptions, type ComposedFrameRenderer, createFrameRenderer, type FrameRendererOptions,
  type PresentationOptions, type SceneAmbientOcclusion, Vim3DPresentation,
} from './presentation.js';
export { type TagVisibility, Vim3DThreeScene } from './scene.js';
export { type TerraformBrush, TerraformBrushController, type TerraformBrushOptions,TerraformHeightfieldSurface } from './terraform.js';
export type { BuiltinTexture, TextureLoaderFunction } from './textures.js';
export { BUILTIN_TEXTURES, createBuiltinTexture, TextureCache } from './textures.js';
export { type EnvironmentLoader, Vim3DWorld } from './world.js';
