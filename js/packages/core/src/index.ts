export const name = '@vim3d/core';
export { architecturalPositions } from './architectural-geometry.js';
export { compileScene } from './compile.js';
export { type DrapeFeature, drapeFeature, type DrapeOptions, ribbonMesh, type RibbonSection } from './drape.js';
export { evaluateFrame } from './evaluate.js';
export { Heightfield, type HeightGrid } from './heightfield.js';
export {
  applyTerrainEdit, applyTerrainEditInPlace, applyTerrainEdits, applyTerrainEditsWithBounds, applyTerrainEditWithBounds,
  type TerrainBrushFalloff, type TerrainBrushShape, type TerrainDirtyBounds, type TerrainEdit, type TerrainEditOp,
  type TerrainEditResult, type TerrainGridMeta,
} from './terraform.js';
export { fromStorageGraph, hashStorageGraph, serializeStorageGraph, toStorageGraph } from './storage.js';
export type { StorageGraph } from './storage.js';
export { BUILTIN_CONTEXTS, createContextRegistry } from './registry.js';
export type { ContextDefinition, ContextRegistry, ContextStage } from './registry.js';
export type { BinaryOperator, Expression, MathFunction, ReferenceFunction, UnaryOperator, Variable } from './expression.js';
export type {
  AudioFrameData, BeamSnapshot, CameraSnapshot, ChannelSnapshot, CompiledScene, CompileOptions, ContextNodeSnapshot, ContextValue,
  ContextValues, Diagnostic, EvaluateFrameOptions, EvaluateOptions, EvaluationGraph, ExtensionContextDefinition,
  ExtensionContextStage, ExtensionNodeEvalContext, ExtensionNodeType, ExtensionPropDefinition, FrameSnapshot,
  AmbientOcclusionSettings, GeometrySnapshot, HazeSettings, GraphEdge, GraphEndpoint, GraphNode, GraphPort, GraphPortType, GraphProp, LightKind,
  LightShadowSnapshot, LightSnapshot, LiveChannelInput, LiveChannelSample, MaterialSnapshot, Matrix4, ObjectKind, ObjectSnapshot,
  ParameterRange, Result, SceneSource, SourceLocation, Vec3,
  GeoOrigin, SunSnapshot, TextureSnapshot, WorldSettings, WorldSnapshot,
} from './types.js';
export { daylight, geodeticToScene, sceneToGeodetic, solarPosition } from './world.js';
export { displaceMeshWithNoise, perlin2D, sampleNoise2D, simplex2D } from './noise.js';
export type { DisplacedNoiseMesh, NoiseAlgorithm, NoiseDisplacementAxis, NoiseDisplacementOptions, NoiseMesh, NoiseOptions } from './noise.js';
