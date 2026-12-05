import { channelOperators } from './ch-operators.js';
import {
  fail, finite, freeze, type AudioFrameData, type ContextValues, type ExtensionContextDefinition,
  type ExtensionNodeType, type ExtensionPropDefinition,
} from './types.js';

const ports = <T extends 'number' | 'object'>(type: T, ...names: string[]) => names.map(name => ({ name, type }));
const numeric = (defaults: Record<string, number>): ExtensionPropDefinition[] => Object.entries(defaults)
  .map(([name, value]) => ({ name, type: 'number', default: value }));

interface BuiltinNodeType extends ExtensionNodeType {
  readonly evaluate: (ctx: Parameters<ExtensionNodeType['evaluate']>[0], audio?: AudioFrameData) => ContextValues;
}

const audioSource = (type: 'file' | 'mic'): BuiltinNodeType => ({
  type: 'audio:' + type,
  inputs: [],
  outputs: [...ports('object', 'signal'), ...ports('number', 'rms', 'peak')],
  props: type === 'file' ? [{ name: 'asset', type: 'string', required: true }, ...numeric({ gain: 1 })]
    : [{ name: 'device', type: 'string' }, ...numeric({ gain: 1 })],
  evaluate: ({ path, props }, audio) => {
    const gain = Math.abs(props.gain as number);
    const rms = finite((audio?.rms ?? 0) * gain, path + '/rms');
    const peak = finite((audio?.peak ?? 0) * gain, path + '/peak');
    return { signal: { rms, peak }, rms, peak };
  },
});

const audio: BuiltinNodeType[] = [
  audioSource('file'), audioSource('mic'),
  {
    type: 'audio:fft',
    inputs: ports('object', 'signal'),
    outputs: [...ports('number', 'bass', 'mid', 'high', 'centroid', 'flux'), ...ports('object', 'spectrum')],
    props: numeric({ fftSize: 2048, smoothing: 0.8 }),
    evaluate: (_, data) => ({
      bass: data?.bass ?? 0, mid: data?.mid ?? 0, high: data?.high ?? 0, centroid: data?.centroid ?? 0,
      flux: data?.flux ?? 0, spectrum: data?.spectrum ?? [],
    }),
  },
  {
    type: 'audio:envelope',
    inputs: ports('number', 'value'), outputs: ports('number', 'value'),
    props: numeric({ attack: 0.01, release: 0.1 }),
    evaluate: ({ inputs }, data) => ({ value: data?.rms ?? inputs.value ?? 0 }),
  },
];

export const geoTransformDefaults = freeze({ tx: 0, ty: 0, tz: 0, sx: 1, sy: 1, sz: 1 });

const geo: BuiltinNodeType[] = [
  {
    type: 'geo:box', inputs: [], outputs: ports('object', 'geometry'), props: numeric({ width: 1, height: 1, depth: 1 }),
    evaluate: ({ props }) => ({ geometry: { primitive: 'box', args: [props.width, props.height, props.depth] } }),
  },
  {
    type: 'geo:sphere', inputs: [], outputs: ports('object', 'geometry'), props: numeric({ radius: 1, segments: 32 }),
    evaluate: ({ props }) => ({ geometry: { primitive: 'sphere', args: [props.radius, props.radius, props.segments] } }),
  },
  {
    type: 'geo:transform',
    inputs: [...ports('object', 'geometry'), ...ports('number', ...Object.keys(geoTransformDefaults))],
    outputs: ports('object', 'geometry'), props: [],
    evaluate: ({ inputs }) => ({ geometry: {
      kind: 'transform', geometry: inputs.geometry ?? null,
      translate: [inputs.tx ?? geoTransformDefaults.tx, inputs.ty ?? geoTransformDefaults.ty, inputs.tz ?? geoTransformDefaults.tz],
      scale: [inputs.sx ?? geoTransformDefaults.sx, inputs.sy ?? geoTransformDefaults.sy, inputs.sz ?? geoTransformDefaults.sz],
    } }),
  },
  {
    type: 'geo:merge', inputs: ports('object', 'a', 'b'), outputs: ports('object', 'geometry'), props: [],
    evaluate: ({ inputs }) => ({ geometry: { kind: 'merge', geometries: [inputs.a, inputs.b].filter(value => value !== undefined) } }),
  },
];

export type ContextStage = 'audio' | 'ch' | 'geo' | 'obj' | 'evaluate' | 'output' | 'reserved';

export interface ContextDefinition {
  readonly name: string;
  readonly stage: ContextStage;
  readonly nodeTypes: readonly ExtensionNodeType[];
}

export const BUILTIN_CONTEXTS: readonly ContextDefinition[] = freeze([
  { name: 'audio', stage: 'audio', nodeTypes: audio },
  { name: 'ch', stage: 'ch', nodeTypes: channelOperators },
  { name: 'geo', stage: 'geo', nodeTypes: geo },
  { name: 'obj', stage: 'obj', nodeTypes: [] },
  { name: 'sim', stage: 'reserved', nodeTypes: [] },
]);

export interface ContextRegistry {
  readonly contexts: readonly ContextDefinition[];
  readonly get: (name: string) => ContextDefinition | undefined;
}

export function createContextRegistry(extensions: readonly ExtensionContextDefinition[] = []): ContextRegistry {
  const contexts = new Map(BUILTIN_CONTEXTS.map(context => [context.name, context]));
  for (const context of extensions) {
    if (typeof context.name !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(context.name) ||
        BUILTIN_CONTEXTS.some(({ name }) => name === context.name)) {
      fail('invalid-extension-context', 'Invalid or reserved extension context: ' + context.name);
    }
    if (contexts.has(context.name)) fail('duplicate-extension-context', 'Duplicate extension context: ' + context.name);
    if ((context.stage !== 'evaluate' && context.stage !== 'output') || !Array.isArray(context.nodeTypes)) {
      fail('invalid-extension-definition', 'Invalid stage or node types for /' + context.name);
    }
    contexts.set(context.name, Object.freeze({ ...context, nodeTypes: Object.freeze([...context.nodeTypes]) }));
  }
  return Object.freeze({ contexts: Object.freeze([...contexts.values()]), get: (name: string) => contexts.get(name) });
}

export function allowedSource(target: ContextStage, source: ContextStage): boolean {
  switch (target) {
    case 'audio': return source === 'audio';
    case 'ch': return source === 'audio' || source === 'ch';
    case 'geo': return source === 'audio' || source === 'ch' || source === 'geo';
    case 'obj': return source === 'audio' || source === 'ch' || source === 'geo' || source === 'obj';
    case 'evaluate': case 'output': return source !== 'output' && source !== 'reserved';
    case 'reserved': return false;
  }
}
