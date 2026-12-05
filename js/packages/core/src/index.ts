export const name = '@vim3d/core';
export { compileScene } from './compile.js';
export { evaluateFrame } from './evaluate.js';
export { BUILTIN_CONTEXTS, createContextRegistry } from './registry.js';
export type { ContextDefinition, ContextRegistry, ContextStage } from './registry.js';
export type { BinaryOperator, Expression, MathFunction, ReferenceFunction, UnaryOperator, Variable } from './expression.js';
export type {
  CameraSnapshot, ChannelSnapshot, CompiledScene, CompileOptions, Diagnostic, EvaluationGraph, FrameSnapshot,
  AudioFrameData, ContextNodeSnapshot, ContextValue, ContextValues, EvaluateFrameOptions, ExtensionContextDefinition, ExtensionContextStage,
  ExtensionNodeEvalContext, ExtensionNodeType, ExtensionPropDefinition, GraphPortType,
  GeometrySnapshot, GraphEdge, GraphEndpoint, GraphNode, GraphPort, GraphProp, LightKind, LightSnapshot,
  MaterialSnapshot, Matrix4, ObjectKind, ObjectSnapshot, ParameterRange, Result, SceneSource, SourceLocation, Vec3,
} from './types.js';
