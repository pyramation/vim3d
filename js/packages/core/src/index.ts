export const name = '@vim3d/core';
export { arithmetic, type Formula, formula } from './arithmetic.js';
export { architecturalPositions } from './architectural-geometry.js';
export { aimForClearance, type AimForClearanceOptions, type AimForClearanceResult, type BeamFootprint, beamHeight,
  inspectBeam, type InspectBeamOptions, type InspectBeamResult, minimumTerrainClearance, targetBeamAngle } from './beam-queries.js';
export { compileScene } from './compile.js';
export { isRecord } from './contexts.js';
export { type DrapeFeature, drapeFeature, type DrapeOptions, ribbonMesh, type RibbonSection } from './drape.js';
export { applySceneCommand, type SceneEdit } from './edit.js';
export { evaluateFrame } from './evaluate.js';
export type { BinaryOperator, Expression, MathFunction, ReferenceFunction, UnaryOperator, Variable } from './expression.js';
export { Heightfield, type HeightGrid } from './heightfield.js';
export { lsystem, seededRandom } from './lsystem.js';
export * as vector from './math.js';
export type { DisplacedNoiseMesh, NoiseAlgorithm, NoiseDisplacementAxis, NoiseDisplacementOptions, NoiseMesh, NoiseOptions } from './noise.js';
export { displaceMeshWithNoise, perlin2D, sampleNoise2D, simplex2D } from './noise.js';
export { isOrient, type Orient, placement } from './place.js';
export type { ContextDefinition, ContextRegistry, ContextStage } from './registry.js';
export { BUILTIN_CONTEXTS, createContextRegistry } from './registry.js';
export { type SceneMediaAsset, sceneMediaAssets, sceneTextureAssets } from './scene-assets.js';
export { frameProjectors, inspectProjector, projectorRay, type InspectProjectorOptions, type MediaSample,
  type ProjectorMesh, type ProjectorRayHit, type ProjectorSnapshot } from './projector.js';
export type { StorageGraph } from './storage.js';
export { fromStorageGraph, hashStorageGraph, serializeStorageGraph, toStorageGraph } from './storage.js';
export {
  applyTerrainEdit, applyTerrainEditInPlace, applyTerrainEdits, applyTerrainEditsWithBounds, applyTerrainEditWithBounds,
  type TerrainBrushFalloff, type TerrainBrushShape, type TerrainDirtyBounds, type TerrainEdit, type TerrainEditOp,
  type TerrainEditResult, type TerrainGridMeta,
} from './terraform.js';
export type {
  AmbientOcclusionSettings,   AudioFrameData, BeamSnapshot, CameraSnapshot, ChannelSnapshot, CompiledScene, CompileOptions, ContextNodeSnapshot, ContextValue,
  ContextValues, Diagnostic, DisplayTransform, EvaluateFrameOptions, EvaluateOptions, EvaluationGraph, ExtensionContextDefinition,
  ExtensionContextStage, ExtensionNodeEvalContext, ExtensionNodeType, ExtensionPropDefinition, FrameSnapshot,
  GeometrySnapshot,   GeoOrigin, GraphEdge, GraphEndpoint, GraphNode, GraphPort, GraphPortType, GraphProp, HazeSettings, LightKind,
  LightShadowSnapshot, LightSnapshot, LiveChannelInput, LiveChannelSample, MaterialSnapshot, Matrix4, ObjectKind, ObjectSnapshot,
  EnvironmentSettings, ParameterRange, PathTracingSettings, Result, SceneSource, SourceLocation, SunSnapshot, TextureSnapshot, Vec3,
  WorldSettings, WorldSnapshot,
} from './types.js';
export { fail, freeze } from './types.js';
export { daylight, geodeticToScene, sceneToGeodetic, solarPosition } from './world.js';
