export const name = '@vim3d/core';
export { compileScene } from './compile.js';
export { evaluateFrame } from './evaluate.js';
export type { BinaryOperator, Expression, MathFunction, ReferenceFunction, UnaryOperator, Variable } from './expression.js';
export type {
  CameraSnapshot, ChannelSnapshot, CompiledScene, CompileOptions, Diagnostic, EvaluateOptions, EvaluationGraph,
  FrameSnapshot, GeometrySnapshot, GraphEdge, GraphEndpoint, GraphNode, GraphPort, GraphProp, LightKind,
  LightSnapshot, LiveChannelInput, LiveChannelSample, MaterialSnapshot, Matrix4, ObjectKind, ObjectSnapshot,
  Result, SceneSource, SourceLocation, Vec3,
} from './types.js';
