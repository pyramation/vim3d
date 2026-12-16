import type { ContextStage } from './registry.js';

export interface SourceLocation {
  readonly file: string;
  readonly line: number;
}

export interface Diagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: SourceLocation;
  readonly dependencyPath?: readonly string[];
}

export type Result<T> = { readonly value: T } | { readonly diagnostics: readonly Diagnostic[] };

export interface SceneSource {
  readonly path: string;
  readonly text: string;
}

export interface LiveChannelSample {
  readonly timestamp?: number;
  readonly values: Readonly<Record<string, number>>;
}

export type LiveChannelInput = Readonly<Record<string, number>> | LiveChannelSample;

export interface CompileOptions {
  readonly readFile?: (path: string) => string | Uint8Array | null;
  readonly fps?: number;
  readonly frameCount?: number;
  readonly liveChannels?: Readonly<Record<string, readonly string[]>>;
  readonly contexts?: readonly ExtensionContextDefinition[];
}

export type GraphPortType = 'number' | 'vector3' | 'matrix4' | 'boolean' | 'string' | 'object';

export interface GraphPort {
  readonly name: string;
  readonly type: GraphPortType;
}

export interface GraphProp {
  readonly name: string;
  readonly type: 'string' | 'number' | 'boolean' | 'object';
  readonly value: unknown;
}

export interface GraphNode {
  readonly name: string;
  readonly context: string;
  readonly type: string;
  readonly inputs: readonly GraphPort[];
  readonly outputs: readonly GraphPort[];
  readonly props: readonly GraphProp[];
}

export interface GraphEndpoint {
  readonly node: string;
  readonly port: string;
}

export interface GraphEdge {
  readonly src: GraphEndpoint;
  readonly dst: GraphEndpoint;
}

export interface EvaluationGraph {
  readonly name: string;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

export interface CompiledScene {
  readonly fps: number;
  readonly frameCount?: number;
  readonly graph: EvaluationGraph;
  readonly ranges?: Readonly<Record<string, ParameterRange>>;
  readonly liveChannels: readonly string[];
  readonly view?: {
    readonly camera?: string;
    readonly backgroundColor?: Vec3;
    readonly display?: 'none';
    readonly transform?: DisplayTransform;
  };
  readonly world?: WorldSettings;
  readonly ambientOcclusion?: AmbientOcclusionSettings;
  readonly pathTracing?: PathTracingSettings;
}

export interface PathTracingSettings {
  readonly maxBounces?: number;
  readonly diffuseBounces?: number;
  readonly glossyBounces?: number;
  readonly transmissionBounces?: number;
  readonly volumeBounces?: number;
  readonly transparentBounces?: number;
  readonly clampDirect?: number;
  readonly clampIndirect?: number;
}

export type EnvironmentSettings = { readonly intensity: number; readonly rotation: number } & (
  { readonly kind: 'hdr'; readonly asset: string }
  | { readonly kind: 'nishita'; readonly elevation: number; readonly altitude: number;
    readonly air: number; readonly dust: number; readonly ozone: number; readonly ground?: Vec3 }
);

/** WGS84 latitude and longitude in degrees, elevation in metres above the ellipsoid. */
export interface GeoOrigin {
  readonly lat: number;
  readonly lon: number;
  readonly elevation: number;
}
export interface WorldSettings {
  readonly origin?: GeoOrigin;
  /** ISO 8601 date-time with Z or a UTC offset, at frame 0. */
  readonly datetime?: string;
  readonly timezone?: string;
  /** World seconds per scene second. */
  readonly timescale: number;
  readonly sky: boolean;
  readonly skyLighting?: boolean;
  readonly sun: boolean;
  /** Sky fill multiplier (default 1); 0 keeps the sky visible but unlit. */
  readonly skyLightIntensity?: number;
  /** Sun and moon multiplier (default 1). */
  readonly sunIntensity?: number;
  readonly haze?: HazeSettings;
  readonly environment?: EnvironmentSettings;
}
/** Participating medium filling the scene: what makes beams and light shafts visible. */
export interface HazeSettings {
  /** Scattering coefficient per metre at height 0 (0 is clear air). */
  readonly density: number;
  /** Scattering albedo, linear RGB. */
  readonly color: Vec3;
  /** Henyey-Greenstein g, -1 (back) to 1 (forward). */
  readonly anisotropy: number;
  /** Exponential falloff height in metres; 0 is uniform. */
  readonly height: number;
}
export interface SunSnapshot {
  /** Degrees clockwise from north. */
  readonly azimuth: number;
  /** Apparent degrees above the horizon, with refraction. */
  readonly elevation: number;
  /** Unit vector toward the sun in scene space (+X east, +Y up, -Z north). */
  readonly direction: Vec3;
}
export interface WorldSnapshot {
  readonly origin?: GeoOrigin;
  readonly timezone?: string;
  readonly time?: string;
  readonly epochMs?: number;
  readonly sun?: SunSnapshot;
  /** 1 in daylight, 0 at night, smooth through civil twilight. */
  readonly daylight: number;
  readonly sky: boolean;
  readonly skyLighting: boolean;
  readonly sunLight: boolean;
  readonly skyLightIntensity: number;
  readonly sunIntensity: number;
  readonly haze?: HazeSettings;
  readonly environment?: EnvironmentSettings;
}

export interface ParameterRange {
  readonly min: number;
  readonly max: number;
  readonly mode: 'clamp' | 'error';
  readonly source: SourceLocation;
}

export type Vec3 = readonly [number, number, number];
export type Matrix4 = readonly number[];
export type ObjectKind = 'geo' | 'curve' | 'null' | 'camera' | 'light' | 'beam';
export type LightKind = 'point' | 'directional' | 'spot' | 'area' | 'ambient' | 'hemisphere';
export type ChannelSnapshot = Readonly<Record<string, number>>;
export interface GeometrySnapshot {
  readonly primitive: string;
  readonly args: readonly number[];
  readonly vertices?: readonly Vec3[];
}
export interface CameraSnapshot {
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly up: Vec3;
  readonly fovy: number;
  readonly znear: number;
  readonly zfar: number;
}
export interface LightSnapshot {
  readonly kind: LightKind;
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly enabled: boolean;
  /** Linear RGB from `diffuse`; the sky colour of a hemisphere light. */
  readonly color: Vec3;
  /** Directional, ambient, hemisphere: irradiance. Point, spot: radiant intensity. Area: radiance of the front face. */
  readonly intensity: number;
  /** Hemisphere only. */
  readonly groundColor?: Vec3;
  /** Point and spot: distance where a renderer may cut the light to zero; 0 is unlimited. */
  readonly range?: number;
  /** Spot only: half-angle in degrees. */
  readonly coneAngle?: number;
  /** Spot only: 0 is a hard cone edge, 1 fades from the axis to the edge. */
  readonly penumbra?: number;
  /** Area only: width and height in metres. */
  readonly size?: readonly [number, number];
  /** Point, spot, directional and area lights. */
  readonly shadow?: LightShadowSnapshot;
}
export interface LightShadowSnapshot {
  readonly enabled: boolean;
  /** Point, spot: emitter radius in metres. Directional: angular diameter in degrees. Area: unused (its size). */
  readonly softness: number;
}
/** Ambient occlusion of environment light (ambient, hemisphere and sky fill); direct lights are never occluded by it. */
export interface AmbientOcclusionSettings {
  readonly enabled: boolean;
  /** Metres: only geometry closer than this occludes. */
  readonly radius: number;
  /** 0 to 1: how much fully occluded fill is removed. */
  readonly strength: number;
}
/** A visible, simulation-only light beam (a laser or searchlight shaft); it does not light the scene. */
export interface BeamSnapshot {
  readonly origin: Vec3;
  readonly direction: Vec3;
  readonly length: number;
  readonly width: number;
  /** Half-angle divergence in degrees. */
  readonly spread: number;
  readonly color: Vec3;
  readonly intensity: number;
  /** 0 keeps full brightness to the end; 1 fades linearly to nothing at the end. */
  readonly haze: number;
  readonly enabled: boolean;
  /** Also a narrow spot light (cone = spread) that lights and shadows what it hits. */
  readonly light: boolean;
}
export interface MaterialSnapshot {
  readonly diffuse: readonly number[];
  readonly ambient: readonly number[];
  readonly specular: readonly number[];
  readonly shininess?: number;
  /** Linear RGBA radiance the surface gives off itself, when authored. */
  readonly emission?: readonly number[];
  /** Microfacet roughness, 0 (mirror) to 1 (matte), when authored or driven. */
  readonly roughness?: number;
  /** Conductor factor, 0 (dielectric) to 1 (metal), when authored or driven. */
  readonly metalness?: number;
  /** Dielectric transmission, 0 (opaque) to 1 (refracting glass), when authored or driven. */
  readonly transmission?: number;
  /** Index of refraction (>= 1, default 1.5), when authored, driven, or transmission is set. */
  readonly ior?: number;
  readonly texture?: TextureSnapshot;
  readonly normalMap?: TextureSnapshot;
  readonly roughnessMap?: TextureSnapshot;
  /** Authored semantic tags (`tag water`), sorted and unique; renderers and plugins match on these instead of names. */
  readonly tags?: readonly string[];
}
export interface TextureSnapshot {
  /** `builtin:NAME` or a host-resolved URL or path. */
  readonly asset: string;
  readonly repeat: readonly [number, number];
}
export interface ObjectSnapshot {
  readonly path: string;
  readonly kind: ObjectKind;
  readonly parent?: string;
  readonly localMatrix: Matrix4;
  readonly worldMatrix: Matrix4;
  readonly parameters: Readonly<Record<string, number>>;
  readonly visible: boolean;
  readonly geometry?: GeometrySnapshot;
  readonly proceduralGeometry?: ContextValue;
  readonly material?: MaterialSnapshot;
  readonly camera?: CameraSnapshot;
  readonly light?: LightSnapshot;
  /** When present, these world-space lights replace emission from the authored template. */
  readonly lightInstances?: readonly LightSnapshot[];
  readonly beam?: BeamSnapshot;
}

export type DisplayTransform = 'standard' | 'agx';

export interface FrameSnapshot {
  readonly frame: number;
  readonly time: number;
  readonly fps: number;
  readonly objects: readonly ObjectSnapshot[];
  readonly channels: ChannelSnapshot;
  readonly cameras: readonly ObjectSnapshot[];
  readonly lights: readonly ObjectSnapshot[];
  readonly contexts?: Readonly<Record<string, readonly ContextNodeSnapshot[]>>;
  readonly world?: WorldSnapshot;
  readonly displayTransform?: DisplayTransform;
  readonly ambientOcclusion?: AmbientOcclusionSettings;
  readonly pathTracing?: PathTracingSettings;
}

export type ExtensionContextStage = 'geo' | 'evaluate' | 'output';
export type ContextValue = string | number | boolean | null | readonly ContextValue[]
  | { readonly [key: string]: ContextValue };
export type ContextValues = Readonly<Record<string, ContextValue>>;

export interface ExtensionPropDefinition {
  readonly name: string;
  readonly type: GraphProp['type'];
  readonly required?: boolean;
  readonly default?: ContextValue;
}

export interface ExtensionNodeEvalContext {
  readonly path: string;
  readonly frame: number;
  readonly time: number;
  readonly fps: number;
  readonly props: ContextValues;
  readonly inputs: ContextValues;
  readonly snapshot?: FrameSnapshot;
}

export interface AudioFrameData {
  readonly rms?: number;
  readonly peak?: number;
  readonly bass?: number;
  readonly mid?: number;
  readonly high?: number;
  readonly centroid?: number;
  readonly flux?: number;
  readonly spectrum?: readonly number[];
}

export interface EvaluateFrameOptions {
  readonly audio?: Readonly<Record<string, AudioFrameData>>;
  readonly liveChannels?: Readonly<Record<string, LiveChannelInput>>;
  readonly deterministic?: boolean;
  /** Override the progress expression on the specified camera (canonical object path). */
  readonly cameraProgress?: { readonly camera: string; readonly progress: number };
}

export type EvaluateOptions = EvaluateFrameOptions;

export interface ExtensionNodeType {
  readonly type: string;
  readonly inputs: readonly GraphPort[];
  readonly outputs: readonly GraphPort[];
  readonly props: readonly ExtensionPropDefinition[];
  readonly tileSourcePorts?: readonly string[];
  readonly evaluate: (ctx: ExtensionNodeEvalContext) => ContextValues | void;
}

export interface ExtensionContextDefinition {
  readonly name: string;
  readonly stage: ExtensionContextStage;
  readonly nodeTypes: readonly ExtensionNodeType[];
  readonly augmentNodeTypes?: readonly {
    readonly type: string;
    readonly inputs?: readonly GraphPort[];
    readonly props?: readonly ExtensionPropDefinition[];
    readonly tileSourcePorts?: readonly string[];
  }[];
}

export interface ContextNodeSnapshot {
  readonly path: string;
  readonly context: string;
  readonly type: string;
  readonly stage: ContextStage;
  readonly props: ContextValues;
  readonly inputs: ContextValues;
  readonly outputs: ContextValues;
}

export class EvaluationError extends Error {
  constructor(readonly diagnostic: Diagnostic) {
    super(diagnostic.message);
  }
}

export function fail(code: string, message: string, source?: SourceLocation, dependencyPath?: readonly string[]): never {
  throw new EvaluationError({ code, message, ...(source && { source }), ...(dependencyPath && { dependencyPath }) });
}

export function finite(value: number, description: string, source?: SourceLocation): number {
  if (!Number.isFinite(value)) fail('non-finite', `${description} must be finite`, source);
  return value;
}

export function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
