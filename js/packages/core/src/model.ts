import type { Expression } from './expression.js';
import type { Extensions, ExtensionSource } from './contexts.js';
import type { ChannelOperatorDefinition } from './ch-operators.js';
import { aim, column, cross, decompose, dot, euler, identity, matrix, normalize, scale, worldUp } from './math.js';
import type { RampStop } from './ramp.js';
import { fail, finite, type CompiledScene, type GeometrySnapshot, type LightKind,
  type Matrix4, type ObjectKind, type SourceLocation, type Vec3 } from './types.js';

export interface Authored {
  parameters: Record<string, number>;
  matrix?: Matrix4;
  up: Vec3;
  focus?: Vec3;
  light: LightKind;
  visible: boolean;
  enabled: boolean;
  shadow: boolean;
  castsLight: boolean;
  texture?: string;
  normalMap?: string;
  roughnessMap?: string;
  textureRepeat?: readonly [number, number];
  tags?: readonly string[];
  pbr?: Partial<Record<PbrParameter, boolean>>;
}

export type PbrParameter = 'roughness' | 'metalness' | 'transmission' | 'ior';

export interface SceneObject {
  id: number;
  name: string;
  kind: ObjectKind;
  source: SourceLocation;
  parent?: SceneObject;
  importRoot?: true;
  geometry?: GeometrySnapshot;
  geometrySource?: string;
  lightPointsSource?: string;
  authored: Authored;
  pathBindings: PathBinding[];
  aimBindings: AimBinding[];
}

export interface Table {
  asset: string;
  sampleRate?: number;
  interpolation: 'step' | 'linear';
  boundary: 'wrap' | 'clamp' | 'cycle' | 'hold';
}

export interface Channel {
  id: number;
  name: string;
  source: SourceLocation;
  table?: Table;
  extend?: Table['boundary'];
  ramp?: readonly RampStop[];
  operator?: { definition: ChannelOperatorDefinition; props: Record<string, string | number> };
  live?: boolean;
  ports: Map<string, ChannelPort>;
}

export interface ChannelPort {
  samples?: number[];
  expression?: Expression;
  live?: boolean;
  source: SourceLocation;
}

export interface ActiveRange {
  start: number;
  end: number;
  source: SourceLocation;
}
export type Driver = ActiveRange & (
  | { kind: 'expr'; expression: Expression }
  | { kind: 'ref'; input: string; scale: number; offset: number }
  | { kind: 'register'; input: string; scale: number; offset: number; freq: number; shift: number }
);
export type PathBinding = ActiveRange & {
  curve: SceneObject;
  offsetSpace?: SceneObject;
  shift: number;
  offset: Vec3;
  follow?: true;
} & ({ freq: number; position?: never } | { freq?: never; position: Expression });
export interface AimBinding extends ActiveRange {
  target: SceneObject;
}

export type PropertyEdit = (state: Authored) => void;
export interface Event {
  frame: number;
  object: SceneObject;
  command: string;
  args: string[];
  source: SourceLocation;
  edit: PropertyEdit;
}
export interface ContextWire {
  to: string;
  input: string;
  from: ExtensionSource;
}
export interface Plan {
  extensions: Extensions;
  audioChannels: ReadonlySet<string>;
  objects: SceneObject[];
  channels: Channel[];
  drivers: Map<string, Driver[]>;
  events: Event[];
  order: string[];
  inputs: Map<string, Set<string>>;
  contextWires: ContextWire[];
  offTimeRefs?: readonly { path: string; source: SourceLocation }[];
}
export const plans = new WeakMap<CompiledScene, Plan>();
export const objectPath = (object: SceneObject) => '/obj/' + object.name;
export const channelPath = (channel: Channel) => '/ch/' + channel.name;
export const positionStep = (object: SceneObject) => objectPath(object) + '/@position';
export const worldStep = (object: SceneObject) => objectPath(object) + '/@world';
export const translations = ['tx', 'ty', 'tz'] as const;
export const rotations = ['rx', 'ry', 'rz'] as const;
export const scales = ['sx', 'sy', 'sz'] as const;
export const vector = (p: Record<string, number>, keys: readonly [string, string, string]): Vec3 =>
  [p[keys[0]], p[keys[1]], p[keys[2]]];
export const copyState = (state: Authored): Authored => ({
  ...state, parameters: { ...state.parameters }, ...(state.pbr && { pbr: { ...state.pbr } }),
});
export const active = (f: number, range: ActiveRange) => f >= range.start && f <= range.end;
export const isColor = (param: string) => /^(diff|amb|spec)[rgba]$|^ground[rgb]$/.test(param);

export function defaults(kind: ObjectKind): Authored {
  const parameters: Record<string, number> = {
    tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1,
  };
  if (kind === 'geo' || kind === 'curve' || kind === 'light' || kind === 'beam') {
    Object.assign(parameters, { diffr: 1, diffg: 1, diffb: 1, diffa: 1,
      ambr: 0, ambg: 0, ambb: 0, amba: 1, specr: 0, specg: 0, specb: 0, speca: 1 });
    if (kind === 'geo' || kind === 'curve') {
      Object.assign(parameters, { shine: 0, emisr: 0, emisg: 0, emisb: 0, emisa: 1 });
    }
    if (kind === 'geo') {
      Object.assign(parameters, { roughness: 1, metalness: 0, transmission: 0, ior: 1.5 });
    }
  }
  if (kind === 'light') Object.assign(parameters, lightDefaults);
  if (kind === 'beam') Object.assign(parameters, beamDefaults);
  if (kind === 'camera') Object.assign(parameters, { fovy: 45, znear: 0.1, zfar: 1000 });
  return { parameters, up: worldUp, light: 'point', visible: true, enabled: true, shadow: false, castsLight: false };
}

export const lightDefaults = {
  intensity: 1, range: 0, cone: 60, penumbra: 0, softness: 0, width: 1, height: 1, groundr: 0, groundg: 0, groundb: 0,
};
const lightLimits: Record<string, (v: number) => boolean> = {
  intensity: v => v >= 0, range: v => v >= 0, cone: v => v > 0 && v <= 90, penumbra: v => v >= 0 && v <= 1, softness: v => v >= 0,
};
const lightModes = ['point', 'dir', 'directional', 'spot', 'area', 'ambient', 'hemisphere', 'on', 'off'];

export const beamDefaults = { length: 100, width: 0.1, spread: 0.1, intensity: 1, haze: 0.5 };
const beamLimits: Record<string, (v: number) => boolean> = {
  length: v => v > 0, width: v => v >= 0, spread: v => v >= 0 && v < 90, intensity: v => v >= 0, haze: v => v >= 0 && v <= 1,
};

const pbrLimits: Record<PbrParameter, (v: number) => boolean> = {
  roughness: v => v >= 0 && v <= 1,
  metalness: v => v >= 0 && v <= 1,
  transmission: v => v >= 0 && v <= 1,
  ior: v => v >= 1,
};

export const isNumberLiteral = (text: string) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text);

export function readNumber(text: string, source: SourceLocation): number {
  if (!isNumberLiteral(text)) {
    fail('invalid-number', 'Expected a finite number, got ' + JSON.stringify(text), source);
  }
  return finite(Number(text), 'Number', source);
}

export function readFrame(text: string, source: SourceLocation): number {
  const n = readNumber(text, source);
  if (n < 0 || !Number.isSafeInteger(n) || !/^\+?\d+$/.test(text)) {
    fail('invalid-frame', 'Expected a nonnegative integer frame, got ' + text, source);
  }
  return n;
}

export function checkArity(command: string, args: string[], counts: readonly number[], source: SourceLocation): void {
  if (!counts.includes(args.length)) fail('invalid-operands', command + ': invalid argument count', source);
}

export function propertyEdit(command: string, args: string[], object: SceneObject, source: SourceLocation): PropertyEdit | undefined {
  const numbers = (length: number) => {
    checkArity(command, args, [length], source);
    return args.map(s => readNumber(s, source));
  };
  const setRotation = (state: Authored, axes: ReturnType<typeof euler>) => {
    if (state.matrix) fail('invalid-trs', 'Cannot rotate a matrix without TRS', source);
    const trs = decompose(matrix([0, 0, 0], axes, [1, 1, 1]), source);
    rotations.forEach((key, i) => { state.parameters[key] = trs.rotation[i]; });
  };
  switch (command) {
    case 'position': case 'translate': case 'scale': {
      const values = numbers(3);
      return state => {
        const keys = command === 'scale' ? scales : translations;
        if (state.matrix && command === 'scale') fail('invalid-trs', 'Cannot scale a matrix without TRS', source);
        keys.forEach((key, i) => {
          const original = state.parameters[key];
          state.parameters[key] = finite(command === 'translate' ? original + values[i]
            : command === 'scale' ? original * values[i] : values[i], key, source);
        });
        if (state.matrix) state.matrix = [...state.matrix.slice(0, 12), ...vector(state.parameters, translations), 1];
      };
    }
    case 'rotate': {
      const [degrees, x, y, z] = numbers(4);
      const axis = normalize([x, y, z]);
      if (!axis.some(Boolean)) fail('invalid-rotation', 'Rotation axis must be nonzero', source);
      const a = degrees * (Math.PI / 180);
      return state => {
        const rot = (v: Vec3): Vec3 => {
          const c = Math.cos(a), s = Math.sin(a), p = cross(axis, v), k = dot(axis, v) * (1 - c);
          return [v[0] * c + p[0] * s + k * axis[0], v[1] * c + p[1] * s + k * axis[1], v[2] * c + p[2] * s + k * axis[2]];
        };
        const [a1, a2, a3] = euler(vector(state.parameters, rotations));
        setRotation(state, [rot(a1), rot(a2), rot(a3)]);
      };
    }
    case 'matrix': {
      const m = numbers(16);
      if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1) fail('invalid-matrix', 'Expected an affine matrix', source);
      const trs = decompose(m, source);
      return state => {
        state.matrix = trs ? undefined : m;
        translations.forEach((key, i) => { state.parameters[key] = m[12 + i]; });
        rotations.forEach((key, i) => { state.parameters[key] = trs?.rotation[i] ?? 0; });
        scales.forEach((key, i) => { state.parameters[key] = trs?.scale[i] ?? Math.hypot(...column(m, i)); });
      };
    }
    case 'emission': {
      if (object.kind !== 'geo' && object.kind !== 'curve') fail('invalid-subject', 'emission requires a geometry object', source);
      const values = numbers(4);
      return state => { [...'rgba'].forEach((c, i) => { state.parameters['emis' + c] = values[i]; }); };
    }
    case 'roughness': case 'metalness': case 'transmission': case 'ior': {
      if (object.kind !== 'geo') fail('invalid-subject', command + ' requires a geometry object', source);
      const [value] = numbers(1);
      if (!pbrLimits[command](value)) fail('invalid-operands', command + ' out of range: ' + args[0], source);
      return state => {
        state.parameters[command] = value;
        state.pbr = { ...state.pbr, [command]: true };
      };
    }
    case 'diffuse': case 'ambient': case 'specular': case 'shininess':
    case 'fovy': case 'znear': case 'zfar': {
      const prefix = command === 'diffuse' ? 'diff' : command === 'ambient' ? 'amb' : command === 'specular' ? 'spec' : undefined;
      const keys = prefix ? [...'rgba'].map(c => prefix + c) : [command === 'shininess' ? 'shine' : command];
      const values = numbers(keys.length);
      if (!Object.hasOwn(object.authored.parameters, keys[0])) fail('unsupported-parameter', 'Unsupported property: ' + command, source);
      return state => { keys.forEach((key, i) => { state.parameters[key] = values[i]; }); };
    }
    case 'up': case 'camera': {
      if (object.kind !== 'camera') fail('invalid-subject', command + ' requires a camera', source);
      if (command === 'camera') {
        if (args[0] !== 'lookat') fail('invalid-operands', 'Expected camera lookat X Y Z', source);
        args = args.slice(1);
      }
      const [x, y, z] = numbers(3);
      const value: Vec3 = [x, y, z];
      return state => {
        if (command === 'up') state.up = value;
        if (command === 'camera') state.focus = value;
        if (state.focus) {
          const axes = aim(identity, vector(state.parameters, translations), state.focus, state.up, -1, [1, 1, 1], source);
          if (axes) setRotation(state, axes);
        }
      };
    }
    case 'texture': {
      if (object.kind !== 'geo') fail('invalid-subject', 'texture requires a geometry object', source);
      if (args[0] === 'repeat') {
        checkArity(command, args, [3], source);
        const [u, v] = args.slice(1).map(s => readNumber(s, source));
        if (!(u > 0 && v > 0)) fail('invalid-operands', 'texture repeat must be positive', source);
        return state => { state.textureRepeat = [u, v]; };
      }
      if (args[0] === 'normal' || args[0] === 'roughness') {
        checkArity(command, args, [2], source);
        const asset = args[1];
        if (!asset) fail('invalid-operands', 'Expected texture ' + args[0] + ' ASSET or none', source);
        const field = args[0] === 'normal' ? 'normalMap' : 'roughnessMap';
        return state => { state[field] = asset === 'none' ? undefined : asset; };
      }
      checkArity(command, args, [1], source);
      const [asset] = args;
      if (!asset) fail('invalid-operands', 'Expected texture ASSET, texture repeat U V, texture normal|roughness ASSET or texture none', source);
      return state => { state.texture = asset === 'none' ? undefined : asset; };
    }
    case 'hide': case 'show': {
      if (object.kind !== 'geo' && object.kind !== 'curve') fail('invalid-subject', command + ' requires a geometry object', source);
      checkArity(command, args, [0], source);
      const visible = command === 'show';
      return state => { state.visible = visible; };
    }
    case 'tag': {
      if (object.kind !== 'geo' && object.kind !== 'curve') fail('invalid-subject', 'tag requires a geometry object', source);
      if (!args.length) fail('invalid-operands', 'Expected tag NAME [NAME ...] or tag none', source);
      const clear = args.length === 1 && args[0] === 'none';
      for (const name of args) {
        if (!/^[a-z][a-z\d_-]*$/.test(name) || (name === 'none' && !clear)) {
          fail('invalid-operands', 'Invalid tag: ' + JSON.stringify(name), source);
        }
      }
      const tags = clear ? undefined : [...new Set(args)].sort();
      return state => { state.tags = tags; };
    }
    case 'beam': {
      if (object.kind !== 'beam') fail('invalid-subject', 'beam requires a beam', source);
      const [key] = args;
      if (key === 'on' || key === 'off') {
        checkArity(command, args, [1], source);
        return state => { state.enabled = key === 'on'; };
      }
      if (key === 'light') {
        checkArity(command, args, [2], source);
        if (args[1] !== 'on' && args[1] !== 'off') fail('invalid-operands', 'Expected beam light on|off', source);
        return state => { state.castsLight = args[1] === 'on'; };
      }
      if (key === 'aim') {
        checkArity(command, args, [4], source);
        const [x, y, z] = args.slice(1).map(s => readNumber(s, source));
        if (!x && !y && !z) fail('invalid-operands', 'beam aim direction must be nonzero', source);
        return state => {
          const axes = aim(identity, [0, 0, 0], [x, y, z], worldUp, -1, [1, 1, 1], source);
          if (axes) setRotation(state, axes);
        };
      }
      if (!Object.hasOwn(beamLimits, key)) {
        fail('invalid-operands', 'Expected beam on|off, beam light on|off, beam aim X Y Z or beam length|width|spread|intensity|haze N', source);
      }
      checkArity(command, args, [2], source);
      const value = readNumber(args[1], source);
      if (!beamLimits[key](value)) fail('invalid-operands', 'beam ' + key + ' out of range: ' + args[1], source);
      return state => { state.parameters[key] = value; };
    }
    case 'latlon': return fail('world-origin-required', 'latlon requires a preceding world origin', source);
    case 'light': {
      if (object.kind !== 'light') fail('invalid-subject', 'light requires a light', source);
      const [mode] = args;
      if (mode === 'shadow') {
        checkArity(command, args, [2], source);
        if (args[1] !== 'on' && args[1] !== 'off') fail('invalid-operands', 'Expected light shadow on|off', source);
        return state => { state.shadow = args[1] === 'on'; };
      }
      if (mode === 'ground') {
        checkArity(command, args, [4], source);
        const [r, g, b] = args.slice(1).map(s => readNumber(s, source));
        return state => { Object.assign(state.parameters, { groundr: r, groundg: g, groundb: b }); };
      }
      if (Object.hasOwn(lightLimits, mode)) {
        checkArity(command, args, [2], source);
        const value = readNumber(args[1], source);
        if (!lightLimits[mode](value)) fail('invalid-operands', 'light ' + mode + ' out of range: ' + args[1], source);
        return state => { state.parameters[mode] = value; };
      }
      if (!lightModes.includes(mode)) {
        fail('invalid-operands', 'Unsupported light mode: ' + mode, source);
      }
      checkArity(command, args, mode === 'spot' ? [1, 4] : mode === 'area' ? [1, 3] : [1], source);
      const values = args.slice(1).map(s => readNumber(s, source));
      if (mode === 'area' && values.some(v => !(v > 0))) fail('invalid-operands', 'light area size must be positive', source);
      return state => {
        if (mode === 'on' || mode === 'off') state.enabled = mode === 'on';
        else state.light = mode === 'dir' ? 'directional' : mode as LightKind;
        if (mode === 'area' && values.length) [state.parameters.width, state.parameters.height] = values;
        if (mode === 'spot' && values.length) {
          const axes = aim(identity, [0, 0, 0], [values[0], values[1], values[2]], worldUp, -1, [1, 1, 1], source);
          if (axes) setRotation(state, axes);
        }
      };
    }
  }
}

export const editCommands = new Set([
  'position', 'translate', 'scale', 'rotate', 'matrix', 'diffuse', 'specular', 'ambient',
  'shininess', 'emission', 'roughness', 'metalness', 'transmission', 'ior',
  'fovy', 'znear', 'zfar', 'up', 'camera', 'light', 'beam', 'texture', 'tag', 'hide', 'show', 'latlon',
]);
