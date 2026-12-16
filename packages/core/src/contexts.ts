import { validSegment } from './channels.js';
import { comparePaths, type GraphBuilder } from './graph.js';
import { evaluateExpression, type Expression, type ReferenceFunction } from './expression.js';
import { allowedSource, geoTransformDefaults, type ContextRegistry, type ContextStage } from './registry.js';
import { applyRange } from './ranges.js';
import {
  EvaluationError, fail, freeze, type AudioFrameData, type ContextNodeSnapshot, type ContextValue, type ContextValues,
  type EvaluateFrameOptions, type ExtensionNodeType, type ExtensionPropDefinition, type FrameSnapshot,
  type GraphPort, type GraphProp, type ParameterRange, type SourceLocation,
} from './types.js';

const nodeType = /^[a-zA-Z][a-zA-Z0-9_-]*:[a-zA-Z][a-zA-Z0-9_-]*$/;
const propTypes = new Set(['string', 'number', 'boolean', 'object']);
const portTypes = new Set([...propTypes, 'vector3', 'matrix4']);

export function isGraphPortType(value: unknown): value is GraphPort['type'] {
  return typeof value === 'string' && portTypes.has(value);
}

export function jsonProp(text: string, invalid: () => never): unknown {
  const raw = text?.trimEnd().match(/^[ \t:]*(?:set|"set")[ \t]+(?:"[^"]*"|[^ \t]+)[ \t]+(.*)$/)?.[1];
  const literal = raw?.match(/^(?:"(?:\\.|[^"\\])*"|[^"#])*/)?.[0];
  try { return JSON.parse(literal); } catch { return invalid(); }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export function matches(value: unknown, type: GraphPort['type']): boolean {
  if (type === 'object') return isRecord(value) || Array.isArray(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'vector3' || type === 'matrix4') {
    return Array.isArray(value) && value.length === (type === 'vector3' ? 3 : 16) &&
      Array.from(value).every(item => typeof item === 'number' && Number.isFinite(item));
  }
  return typeof value === type;
}

const geometryCopies = new WeakMap<object, ContextValue>();

export function copyValue(value: unknown, invalid: () => never, geometry = false): ContextValue {
  const active = new Set<object>();
  const memo = new Map<object, ContextValue>();
  function visit(item: unknown): ContextValue {
    if (item === null) return null;
    if (typeof item === 'string' || typeof item === 'boolean' ||
        (typeof item === 'number' && Number.isFinite(item))) return item;
    if ((!Array.isArray(item) && !isRecord(item)) || active.has(item)) return invalid();
    const cached = memo.get(item) ?? (geometry ? geometryCopies.get(item) : undefined);
    if (cached !== undefined) return cached;
    active.add(item);
    const result = freeze(Array.isArray(item) ? Array.from(item, visit)
      : Object.fromEntries(Object.entries(item).map(([key, child]) => [key, visit(child)])));
    active.delete(item);
    memo.set(item, result);
    if (geometry) {
      // Frozen built-in geometry values are deep-frozen, unlike arbitrary plugin results.
      if (Object.isFrozen(item)) geometryCopies.set(item, result);
      geometryCopies.set(result, result);
    }
    return result;
  }
  return visit(value);
}

function samePropValue(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return Array.isArray(actual) && Array.isArray(expected) && actual.length === expected.length &&
      actual.every((value, i) => samePropValue(value, expected[i]));
  }
  return isRecord(actual) && isRecord(expected) && Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(actual).every(([key, value]) => Object.hasOwn(expected, key) && samePropValue(value, expected[key]));
}

function definitions<T extends GraphPort | ExtensionPropDefinition>(
  entries: readonly T[], types: Set<string>, kind: string, owner: string,
): Map<string, T> {
  if (!Array.isArray(entries)) fail('invalid-extension-definition', 'Expected ' + kind + ' definitions for ' + owner);
  const map = new Map<string, T>();
  for (const entry of entries) {
    if (!entry || typeof entry.name !== 'string' || !validSegment(entry.name) || !types.has(entry.type) || map.has(entry.name)) {
      fail('invalid-extension-definition', 'Invalid or duplicate ' + kind + ' on ' + owner + ': ' + entry?.name);
    }
    map.set(entry.name, { ...entry });
  }
  return map;
}

interface NodeDefinition {
  type: string;
  inputs: Map<string, GraphPort>;
  outputs: Map<string, GraphPort>;
  props: Map<string, ExtensionPropDefinition>;
  tileSourcePorts: ReadonlySet<string>;
  evaluate: (ctx: Parameters<ExtensionNodeType['evaluate']>[0], audio?: AudioFrameData) => ContextValues | void;
}

export interface ExtensionSource {
  address: string;
  path: string;
  port: string;
  type: GraphPort['type'];
  stage: ContextStage;
}

type RejectSource = (code: string, message: string) => never;

export function validateExpressionSource(
  target: 'ch' | 'obj' | 'extension', from: Pick<ExtensionSource, 'address' | 'stage' | 'type'>,
  name: ReferenceFunction, ramp: boolean, reject: RejectSource,
): void {
  const { stage, address, type } = from;
  if (name === 'chramp' && (stage !== 'ch' || !ramp)) {
    reject('invalid-ramp', 'chramp requires a ch:ramp node: ' + address);
  }
  if (target === 'ch' || target === 'obj') {
    if (stage === 'obj') {
      if (target === 'ch') reject('channel-object-reference', 'Channel expressions cannot read object parameters: ' + address);
      if (name !== 'ch') reject('off-time-object-reference', name + ' requires a channel: ' + address);
    } else if (stage !== 'ch') {
      if (!allowedSource(target, stage)) reject('extension-stage', 'Built-in nodes cannot read ' + address);
      if (stage !== 'audio' || name !== 'ch') {
        reject('off-time-extension-reference', 'Only ch() can read built-in audio scalars: ' + address);
      }
    }
  } else if (name !== 'ch' && stage !== 'ch') {
    reject('off-time-extension-reference', name + ' requires a channel: ' + address);
  }
  if (type !== 'number') reject('extension-port-type', 'Expected a number at ' + address);
}

export function validateGeometrySource(target: string, from: ExtensionSource, reject: RejectSource): void {
  if (from.stage !== 'geo') reject('extension-stage', 'connect cannot drive this built-in input: ' + target);
  if (from.type !== 'object') reject('extension-port-type', 'Expected object ' + (target.endsWith('/points') ? 'points' : 'geometry') + ' at ' + target);
}

export function validateScalarConnectionSource(
  target: string, operator: boolean, from: ExtensionSource, reject: RejectSource,
): void {
  if (from.stage !== 'audio' && from.stage !== 'ch') {
    reject('extension-stage', 'connect cannot drive this built-in input: ' + target);
  }
  if (from.type !== 'number') reject('extension-port-type', 'Expected a numeric output at ' + from.address);
  if (from.stage === 'ch' && target.startsWith('/ch/') && !operator) {
    reject('extension-stage', 'Expected a channel operator input: ' + target);
  }
}

type InputDriver = { kind: 'wire'; from: ExtensionSource } |
  { kind: 'expr'; expression: Expression; references: ExtensionSource[]; source: SourceLocation };

export interface ExtensionNode {
  path: string;
  context: string;
  stage: ContextStage;
  definition: NodeDefinition;
  source: SourceLocation;
  props: Map<string, ContextValue>;
  drivers: Map<string, InputDriver>;
}

const geoResults = new WeakMap<ExtensionNode, { inputs: ContextValues; outputs: ContextValues }>();

export class Extensions {
  private readonly types = new Map<string, Map<string, NodeDefinition>>();
  private readonly streamedOnly = new Set<string>();
  readonly nodes = new Map<string, ExtensionNode>();

  constructor(readonly registry: ContextRegistry) {
    for (const context of registry.contexts) {
      const { name, stage, nodeTypes } = context;
      if (stage === 'ch' || stage === 'reserved') continue;
      const types = new Map<string, NodeDefinition>();
      for (const definition of nodeTypes) {
        const { type, evaluate } = definition;
        if (!nodeType.test(type) || typeof evaluate !== 'function') fail('invalid-extension-definition', 'Invalid node type: ' + type);
        if (types.has(type)) fail('duplicate-extension-type', 'Duplicate node type in /' + name + ': ' + type);
        const owner = '/' + name + ' ' + type;
        const inputs = definitions<GraphPort>(definition.inputs, portTypes, 'input', owner);
        const declaredSources = definition.tileSourcePorts ?? [];
        if (!Array.isArray(declaredSources) || declaredSources.some(port => inputs.get(port)?.type !== 'object')) {
          fail('invalid-extension-definition', 'Invalid tile source port on ' + owner);
        }
        const outputs = definitions<GraphPort>(definition.outputs, portTypes, 'output', owner);
        const props = definitions<ExtensionPropDefinition>(definition.props, propTypes, 'prop', owner);
        for (const [key, prop] of props) {
          const invalid = () => fail('invalid-extension-definition', 'Invalid prop definition on ' + owner + ': ' + key);
          if (prop.required !== undefined && typeof prop.required !== 'boolean') invalid();
          if (prop.default !== undefined) {
            if (!matches(prop.default, prop.type)) invalid();
            props.set(key, { ...prop, default: copyValue(prop.default, invalid) });
          }
        }
        types.set(type, { type, inputs, outputs, props, evaluate, tileSourcePorts: new Set(['source', ...declaredSources]) });
      }
      this.types.set(name, types);
    }
  }

  add(path: string, type: string, source: SourceLocation): ExtensionNode {
    const [root, context, ...names] = path.split('/');
    if (root || !context || !names.length || !names.every(validSegment)) {
      fail('invalid-path', 'Expected an extension node path: ' + path, source);
    }
    const registered = this.registry.get(context);
    if (!registered) fail('unknown-extension-context', 'Unknown extension context: /' + context, source);
    const definition = this.types.get(context)?.get(type);
    if (!definition) fail('unknown-extension-type', 'Unknown node type in /' + context + ': ' + type, source);
    if (this.nodes.has(path)) fail('duplicate-name', 'Name is already used: ' + path, source);
    if ([...this.nodes.keys()].some(other => path.startsWith(other + '/') || other.startsWith(path + '/'))) {
      fail('duplicate-name', 'A node and a namespace cannot share a path: ' + path, source);
    }
    const props = new Map<string, ContextValue>();
    for (const [key, def] of definition.props) if (def.default !== undefined) props.set(key, def.default);
    const node: ExtensionNode = { path, context, stage: registered.stage, definition, source, props, drivers: new Map() };
    this.nodes.set(path, node);
    return node;
  }

  property(address: string, args: string[], text: string, source: SourceLocation,
    mapValue?: (type: string, key: string, value: ContextValue) => ContextValue): void {
    const { node, key } = this.member(address, source);
    const def = node.definition.props.get(key);
    if (!def) fail('unknown-extension-prop', 'Unknown prop: ' + address, source);
    const invalid = () => fail('invalid-extension-prop', 'Expected ' + def.type + ' for ' + address, source);
    let value: unknown = args[0];
    if (def.type === 'object') {
      value = jsonProp(text, invalid);
    } else {
      if (args.length !== 1) fail('invalid-operands', 'Expected one value for ' + address, source);
      if (def.type === 'number') value = args[0].trim() === '' ? NaN : Number(args[0]);
      if (def.type === 'boolean') value = args[0] === 'true' ? true : args[0] === 'false' ? false : undefined;
    }
    if (!matches(value, def.type)) invalid();
    const parsed = copyValue(value, invalid);
    node.props.set(key, mapValue ? freeze(mapValue(node.definition.type, key, parsed)) : parsed);
  }

  input(address: string, type: GraphPort['type'], driver: InputDriver, source: SourceLocation): void {
    const { node, key } = this.member(address, source);
    const port = node.definition.inputs.get(key);
    if (!port) fail('unknown-extension-port', 'Unknown input port: ' + address, source);
    if (port.type !== type) fail('extension-port-type', 'Expected ' + port.type + ' at ' + address + ', got ' + type, source);
    if (node.definition.type === 'obj:projector' && key === 'source' &&
        (driver.kind !== 'wire' || driver.from.stage !== 'img' || driver.from.port !== 'media')) {
      fail('extension-stage', 'Projector source must be a media output from /img: ' + address, source);
    }
    for (const from of driver.kind === 'wire' ? [driver.from] : driver.references) {
      if (!allowedSource(node.stage, from.stage)) fail('extension-stage', address + ' cannot read ' + from.address, source);
    }
    if (node.drivers.has(key)) fail('overlapping-drivers', 'Input already has a driver: ' + address, source);
    node.drivers.set(key, driver);
  }

  output(address: string, source: SourceLocation): ExtensionSource {
    const { node, key } = this.member(address, source);
    if (node.stage === 'output') fail('extension-stage', 'Cannot read an output-stage node: ' + node.path, source);
    const port = node.definition.outputs.get(key);
    if (!port) fail('unknown-extension-port', 'Unknown output port: ' + address, source);
    return { address, path: node.path, port: key, type: port.type, stage: node.stage };
  }

  numericPort(address: string, source: SourceLocation): string {
    const { node, key } = this.member(address, source);
    if (node.definition.inputs.get(key)?.type !== 'number' && node.definition.outputs.get(key)?.type !== 'number') {
      fail('extension-port-type', 'Expected a numeric port at ' + address, source);
    }
    return address;
  }

  private member(address: string, source: SourceLocation): { node: ExtensionNode; key: string } {
    const [root, context, ...names] = address.split('/');
    const key = names.pop();
    if (root || !context || !names.length || !key) fail('invalid-path', 'Expected an extension member path: ' + address, source);
    if (!this.registry.get(context)) fail('unknown-extension-context', 'Unknown extension context: /' + context, source);
    const path = address.slice(0, address.lastIndexOf('/'));
    const node = this.nodes.get(path);
    if (!node) fail('missing-target', 'Unknown extension node: ' + path, source);
    return { node, key };
  }

  isStreamOnly(path: string): boolean {
    return this.streamedOnly.has(path);
  }

  private streamsWithoutStaticInputs(node: ExtensionNode): boolean {
    if (node.stage !== 'geo' || !node.drivers.has('source')) return false;
    for (const [port, driver] of node.drivers) {
      if (!node.definition.tileSourcePorts.has(port) || driver.kind !== 'wire' || driver.from.port !== 'source' ||
          this.nodes.get(driver.from.path)?.definition.type !== 'source:tiles') return false;
    }
    return !node.props.has('dataset') &&
      ![...node.definition.inputs.keys()].some(name => !node.drivers.has(name) && node.props.has(name) &&
        !samePropValue(node.props.get(name), node.definition.props.get(name)?.default));
  }

  addToGraph(graph: GraphBuilder, consumed: Set<string>): void {
    for (const { drivers } of this.nodes.values()) {
      for (const driver of drivers.values()) {
        if (driver.kind === 'wire') consumed.add(driver.from.path);
        else for (const reference of driver.references) consumed.add(reference.path);
      }
    }
    for (const node of this.nodes.values()) {
      const { definition, path, context, source } = node;
      if (definition.type === 'obj:projector' && !node.drivers.has('source')) {
        fail('missing-projector-source', 'Connect an /img media output to ' + path + '/source', source);
      }
      if (!consumed.has(path) && this.streamsWithoutStaticInputs(node)) this.streamedOnly.add(path);
      if (context === 'geo' && (definition.type === 'geo:extrude' || definition.type === 'geo:stack') &&
          !node.props.has('footprint') && !node.drivers.has('footprint') && !this.isStreamOnly(path)) {
        fail('missing-extension-prop', 'Missing required prop or input: ' + path + '/footprint', source);
      }
      for (const [name, prop] of definition.props) {
        if (prop.required && !node.props.has(name)) fail('missing-extension-prop', 'Missing required prop: ' + path + '/' + name, source);
      }
      const props: GraphProp[] = [...node.props.keys()].sort(comparePaths).map(name => ({
        name, type: definition.props.get(name).type, value: node.props.get(name),
      }));
      for (const input of [...node.drivers.keys()].sort(comparePaths)) {
        const driver = node.drivers.get(input);
        if (driver.kind === 'expr') {
          props.push({ name: 'expr/' + input, type: 'object', value: driver.expression });
        }
      }
      graph.addNode(path, { context, type: definition.type, props,
        inputs: [...definition.inputs.values()], outputs: [...definition.outputs.values()] }, source);
    }
    for (const { path, drivers } of this.nodes.values()) {
      for (const [input, driver] of drivers) {
        for (const from of driver.kind === 'wire' ? [driver.from] : driver.references) {
          graph.expose(from.path, { name: from.port, type: from.type });
          graph.wire(path, input, from.path, from.port);
        }
      }
    }
  }
}

export function checkAudioFrame(path: string, sampleFrame: number, frame: number): void {
  if (Math.abs(sampleFrame - frame) > 1e-9) {
    fail('off-time-audio-reference', 'Audio features are available only at the evaluated frame: ' + path);
  }
}

export function createContextEvaluation(
  extensions: Extensions, order: readonly string[], frame: number, time: number, fps: number,
  frameCount: number | undefined, options: EvaluateFrameOptions, readBuiltIn: (path: string, frame: number, rampPosition?: number) => number,
  ranges: Readonly<Record<string, ParameterRange>> | undefined,
) {
  const used = new Set([...extensions.nodes.values()].map(node => node.context));
  const contextNames = extensions.registry.contexts.filter(({ stage, name }) =>
    stage === 'evaluate' || stage === 'output' || used.has(name)).map(({ name }) => name).sort(comparePaths);
  let base: FrameSnapshot;
  let objects = new Map<string, FrameSnapshot['objects'][number]>();
  const values = new Map<string, ContextValue>();
  const snapshots = new Map<string, ContextNodeSnapshot>();
  const sorted = [...extensions.nodes.keys()].sort(comparePaths);
  const read = (path: string, sampleFrame: number, rampPosition?: number): ContextValue => {
    if (path.startsWith('/ch/')) return readBuiltIn(path, sampleFrame, rampPosition);
    if (path.startsWith('/obj/') && !extensions.nodes.has(path.slice(0, path.lastIndexOf('/')))) {
      const end = path.lastIndexOf('/');
      const object = objects.get(path.slice(0, end));
      const key = path.slice(end + 1);
      if (key === 'snapshot') return copyValue(object, () => fail('invalid-extension-input', 'Invalid object snapshot: ' + path));
      if (key === 'worldMatrix' || key === 'localMatrix') return object[key];
      return object.parameters[key];
    }
    if (path.startsWith('/audio/')) checkAudioFrame(path, sampleFrame, frame);
    return values.get(path);
  };

  const snapshot = (): FrameSnapshot => {
    if (!contextNames.length) return base;
    const contexts = Object.fromEntries(contextNames.map(name => [name, [] as ContextNodeSnapshot[]]));
    for (const path of sorted) {
      const node = snapshots.get(path);
      if (node) contexts[node.context].push(node);
    }
    return freeze({ ...base, contexts });
  };

  function run(stage: 'audio' | 'geo' | 'img' | 'obj' | 'evaluate' | 'output'): void {
    const inputSnapshot = stage === 'output' ? snapshot() : undefined;
    for (const path of order) {
      const node = extensions.nodes.get(path);
      if (!node || node.stage !== stage) continue;
      const { definition, source, context } = node;
      const inputs = Object.fromEntries([...node.drivers].map(([key, driver]) => {
        const value = driver.kind === 'wire' ? read(driver.from.address, frame) : evaluateExpression(driver.expression, {
          frame, fps, frameCount, source: driver.source, read: (address, sampleFrame, u) => read(address, sampleFrame, u) as number,
        });
        return [key, typeof value === 'number' ? applyRange(ranges, path + '/' + key, value) : value];
      }));
      if (ranges && (stage === 'geo' || stage === 'obj')) {
        const defaults: Readonly<Record<string, number>> | undefined =
          definition.type === 'geo:transform' ? geoTransformDefaults : undefined;
        for (const [key, port] of definition.inputs) {
          const address = path + '/' + key;
          if (port.type !== 'number' || !ranges[address] || Object.hasOwn(inputs, key)) continue;
          const value = node.props.get(key) ?? defaults?.[key];
          if (typeof value === 'number') inputs[key] = applyRange(ranges, address, value);
        }
      }
      const props = freeze(Object.fromEntries(node.props));
      const publish = (outputs: ContextValues) => {
        for (const [key, value] of Object.entries(outputs)) values.set(path + '/' + key, value);
        snapshots.set(path, freeze({ path, context, type: definition.type, stage, props, inputs, outputs }));
      };
      if (extensions.isStreamOnly(path)) {
        publish({});
        continue;
      }
      const cached = stage === 'geo' ? geoResults.get(node) : undefined;
      if (cached && Object.keys(inputs).length === Object.keys(cached.inputs).length &&
          Object.entries(inputs).every(([key, value]) => Object.is(value, cached.inputs[key]))) {
        publish(cached.outputs);
        continue;
      }
      const evaluate = definition.evaluate;
      const audio = options.audio;
      const name = path.slice('/audio/'.length);
      const data = stage === 'audio' && audio
        ? Object.hasOwn(audio, path) ? audio[path] : Object.hasOwn(audio, name) ? audio[name] : undefined
        : undefined;
      const ctx = freeze({ path, frame, time, fps, inputs, props, ...(inputSnapshot && { snapshot: inputSnapshot }) });
      let result: ContextValues | void;
      try {
        result = stage === 'audio' ? evaluate(ctx, data) : evaluate(ctx);
      } catch (error) {
        if (error instanceof EvaluationError || (stage !== 'geo' && stage !== 'evaluate' && stage !== 'output')) throw error;
        const message = error instanceof Error ? error.message : String(error);
        fail('plugin-error', `${path}: ${message}`, source);
      }
      const returned = result === undefined ? {} : result;
      if (!isRecord(returned)) fail('invalid-extension-output', 'Expected an output record from ' + path, source);
      for (const name of Object.keys(returned)) {
        if (!definition.outputs.has(name)) fail('invalid-extension-output', 'Undeclared output: ' + path + '/' + name, source);
      }
      const outputs = Object.fromEntries([...definition.outputs].map(([name, { type }]) => {
        const address = path + '/' + name;
        const value = Object.hasOwn(returned, name) ? returned[name] : undefined;
        const invalid = () => fail('invalid-extension-output', 'Expected ' + type + ' output at ' + address, source);
        if (type === 'number' && typeof value === 'number' && !Number.isFinite(value)) {
          fail('non-finite', address + ' must be finite', source);
        }
        if (!matches(value, type)) invalid();
        const output = typeof value === 'number' ? applyRange(ranges, address, value)
          : copyValue(value, invalid, stage === 'geo');
        return [name, output];
      }));
      publish(outputs);
      if (stage === 'geo') geoResults.set(node, { inputs, outputs });
    }
  }
  return {
    run, read,
    finish(snapshotBase: FrameSnapshot) {
      base = snapshotBase;
      objects = new Map(base.objects.map(object => [object.path, object]));
      run('img');
      run('obj');
      run('evaluate');
      run('output');
      return snapshot();
    },
  };
}
