import { channelOperators } from './ch-operators.js';
import { validSegment } from './channels.js';
import { finishScene } from './compile.js';
import { Extensions, type ExtensionSource } from './contexts.js';
import { bindExpression, type Expression } from './expression.js';
import { comparePaths } from './graph.js';
import {
  type ActiveRange, type AimBinding, type Channel, channelPath, type ChannelPort, type ContextWire, type Driver,
  objectPath, type PathBinding, plans, propertyEdit, type SceneObject, worldStep,
} from './model.js';
import { createContextRegistry } from './registry.js';
import {
  type CompiledScene, type CompileOptions, type ContextValue, EvaluationError, fail, type GraphEdge,
  type GraphPortType, type Result, type SourceLocation,
} from './types.js';

export interface StorageProp {
  readonly name: string;
  readonly value?: unknown;
  readonly ref?: true;
}

export interface StorageNode {
  readonly name: string;
  readonly type: string;
  readonly props?: readonly StorageProp[];
  readonly nodes?: readonly StorageNode[];
  readonly edges?: readonly GraphEdge[];
}

interface Declaration {
  readonly name: string;
  readonly type?: GraphPortType;
  readonly multi?: boolean;
}

export interface StorageDefinition {
  readonly context: string;
  readonly category: string;
  readonly name: string;
  readonly inputs?: readonly Declaration[];
  readonly outputs?: readonly Declaration[];
  readonly props?: readonly Omit<Declaration, 'multi'>[];
}

export interface StorageGraph {
  readonly context: 'vim3d';
  readonly nodes: readonly StorageNode[];
  readonly edges: readonly GraphEdge[];
  readonly definitions: readonly StorageDefinition[];
}

type SceneMetadata = Pick<CompiledScene, 'fps' | 'frameCount' | 'ranges' | 'view'>;
type Span<T extends ActiveRange> = T extends ActiveRange ? Omit<T, 'end'> & { end: number | null } : never;
type StoredDriver = Span<Driver>;
type Parameter = { value: number; drivers: StoredDriver[] };
type ObjectData = Pick<SceneObject, 'kind' | 'source' | 'geometry' | 'geometrySource'> & {
  authored: Omit<SceneObject['authored'], 'parameters'>;
  parent?: string;
  paths: Span<Omit<PathBinding, 'curve'> & { curve: string }>[];
  aims: Span<Omit<AimBinding, 'target'> & { target: string }>[];
};
type ChannelData = Pick<Channel, 'source' | 'table' | 'extend' | 'ramp' | 'live'> & {
  operator?: { type: string; props: [string, string | number][] };
};
type ExtensionData = {
  source: SourceLocation;
  type: string;
  props: [string, ContextValue][];
  expressions: [string, Expression, SourceLocation][];
};
type Link = ['depend' | 'connect' | 'expression', member: string] | ['wire', member: string, input: string];
type StoredLink = { port: string; from: string };
type SceneData = SceneMetadata & {
  contexts: string[];
  events: { object: string; frame: number; command: string; args: string[]; source: SourceLocation }[];
};

const dataProp = '/data';
const linksProp = '/links';
const refPrefix = '/ref/';
const hint = '$';
const scopeOf = (path: string) => path.split('/')[1];
const ownerOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const memberOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const storeSpan = <T extends ActiveRange>(span: T): Span<T> =>
  ({ ...span, end: span.end === Infinity ? null : span.end }) as Span<T>;
const loadSpan = <T extends { end: number | null }>(span: T) =>
  ({ ...span, end: span.end === null ? Infinity : span.end });

type PendingNode = {
  path: string;
  category: string;
  props: Map<string, StorageProp>;
  inputs: Map<string, Declaration>;
  outputs: Map<string, Declaration>;
  links: StoredLink[];
  reference: (path: string) => string;
};

export function toStorageGraph(scene: CompiledScene): StorageGraph {
  const plan = plans.get(scene);
  if (!plan) fail('invalid-scene', 'Scene was not created by compileScene or fromStorageGraph');
  const pending = new Map<string, PendingNode>();
  function node(path: string, category: string): PendingNode {
    const props = new Map<string, StorageProp>();
    const refs = new Map<string, string>();
    const entry: PendingNode = {
      path, category, props, inputs: new Map(), outputs: new Map(), links: [],
      reference(address) {
        if (scopeOf(address) === scopeOf(path)) return address;
        if (!refs.has(address)) {
          const name = refPrefix + refs.size;
          refs.set(address, hint + name);
          props.set(name, { name, value: address, ref: true });
        }
        return refs.get(address);
      },
    };
    pending.set(path, entry);
    return entry;
  }
  function property(entry: PendingNode, name: string, value: unknown): void {
    entry.props.set(name, { name, value });
  }
  function output(entry: PendingNode, name: string, type: GraphPortType, value: unknown = {}): void {
    property(entry, name, value);
    entry.outputs.set(name, { name, type });
  }
  function expression(entry: PendingNode, ast: Expression): Expression {
    return bindExpression(ast, entry.reference);
  }
  const sceneData: SceneData = {
    fps: scene.fps, frameCount: scene.frameCount, ranges: scene.ranges, view: scene.view,
    contexts: plan.extensions.registry.contexts
      .filter(({ stage }) => stage === 'evaluate' || stage === 'output').map(({ name }) => name).sort(comparePaths),
    events: plan.events.map(({ object, frame, command, args, source }) => ({
      object: objectPath(object), frame, command, args, source,
    })),
  };
  const settings = node('/@scene', 'scene');
  property(settings, dataProp, sceneData);

  for (const object of plan.objects) {
    const path = objectPath(object);
    const entry = node(path, object.kind);
    const { source, kind, parent, geometry, geometrySource, pathBindings, aimBindings } = object;
    const { parameters, ...authored } = object.authored;
    const data: ObjectData = {
      kind, source, authored, parent: parent && objectPath(parent), geometry,
      geometrySource: geometrySource && entry.reference(geometrySource),
      paths: pathBindings.map(({ curve, ...span }) => storeSpan({ ...span, curve: objectPath(curve) })),
      aims: aimBindings.map(({ target, ...span }) => storeSpan({ ...span, target: objectPath(target) })),
    };
    property(entry, dataProp, data);
    for (const name of Object.keys(parameters).sort(comparePaths)) {
      const drivers: StoredDriver[] = (plan.drivers.get(path + '/' + name) ?? []).map(driver =>
        driver.kind === 'expr' ? storeSpan({ ...driver, expression: expression(entry, driver.expression) })
          : storeSpan({ ...driver, input: entry.reference(driver.input) }));
      output(entry, name, 'number', { value: parameters[name], drivers } satisfies Parameter);
    }
    output(entry, 'worldMatrix', 'matrix4');
    output(entry, 'localMatrix', 'matrix4');
    output(entry, 'snapshot', 'object');
  }
  for (const channel of plan.channels) {
    const path = channelPath(channel);
    const entry = node(path, 'channel');
    const { table, extend, ramp, live, source, operator } = channel;
    property(entry, dataProp, {
      table, extend, ramp, live, source,
      operator: operator && { type: operator.definition.type, props: Object.entries(operator.props) },
    } satisfies ChannelData);
    for (const [name, port] of [...channel.ports].sort(([a], [b]) => comparePaths(a, b))) {
      output(entry, name, 'number', { ...port, expression: port.expression && expression(entry, port.expression) });
    }
  }

  const edges = new Map<string, GraphEdge[]>();
  function link(to: string, role: Link, from: string, type: GraphPortType): void {
    const entry = pending.get(to);
    const scope = scopeOf(to);
    const port = JSON.stringify(role);
    if (scopeOf(from) !== scope || ownerOf(from) === to) {
      entry.links.push({ port, from: entry.reference(from) });
      return;
    }
    const name = memberOf(to);
    const connections = edges.get(scope) ?? [];
    const previous = entry.inputs.get(port);
    entry.inputs.set(port, { name: port, type, ...(previous && { multi: true }) });
    connections.push({ src: { node: memberOf(ownerOf(from)), port: memberOf(from) }, dst: { node: name, port } });
    edges.set(scope, connections);
  }

  for (const [path, extension] of [...plan.extensions.nodes].sort(([a], [b]) => comparePaths(a, b))) {
    const entry = node(path, 'extension');
    const { definition, source, props, drivers } = extension;
    const expressions: ExtensionData['expressions'] = [];
    for (const [input, driver] of [...drivers].sort(([a], [b]) => comparePaths(a, b))) {
      if (driver.kind === 'wire') link(path, ['connect', input], driver.from.address, driver.from.type);
      else {
        expressions.push([input, expression(entry, driver.expression), driver.source]);
        for (const from of driver.references) link(path, ['expression', input], from.address, from.type);
      }
    }
    property(entry, dataProp, { type: definition.type, source, props: [...props], expressions } satisfies ExtensionData);
    for (const [name, { type }] of definition.outputs) output(entry, name, type);
  }
  for (const [to, inputs] of [...plan.inputs].sort(([a], [b]) => comparePaths(a, b))) {
    for (const from of [...inputs].sort(comparePaths)) link(ownerOf(to), ['depend', memberOf(to)], from, 'number');
  }
  for (const { to, input, from } of [...plan.contextWires].sort((a, b) =>
    comparePaths(a.to, b.to) || comparePaths(a.input, b.input) || comparePaths(a.from.address, b.from.address))) {
    link(ownerOf(to), ['wire', memberOf(to), input], from.address, from.type);
  }

  const types = new Map<string, string>();
  const definitions: StorageDefinition[] = [];
  const scopes = new Map<string, StorageNode[]>();
  for (const name of ['obj', 'ch', ...sceneData.contexts]) scopes.set(name, []);
  let metadata: StorageNode;
  function type(entry: PendingNode): string {
    const { category } = entry;
    const inputs = [...entry.inputs.values()].sort((a, b) => comparePaths(a.name, b.name));
    const outputs = [...entry.outputs.values()].sort((a, b) => comparePaths(a.name, b.name));
    const props = [...entry.props.values()].sort((a, b) => comparePaths(a.name, b.name)).map(({ name, ref }) =>
      ({ name, type: ref ? 'string' as const : 'object' as const }));
    const signature = JSON.stringify([category, inputs, outputs, props]);
    let found = types.get(signature);
    if (!found) {
      const name = category + '-' + definitions.length;
      found = 'scene:' + name;
      types.set(signature, found);
      definitions.push({ context: 'vim3d', category: 'scene', name, inputs, outputs, props });
    }
    return found;
  }
  for (const [path, entry] of [...pending].sort(([a], [b]) => comparePaths(a, b))) {
    if (entry.links.length) property(entry, linksProp, entry.links);
    const stored: StorageNode = { name: memberOf(path), type: type(entry), props: [...entry.props.values()] };
    if (path === settings.path) metadata = stored;
    else {
      const scope = scopeOf(path);
      if (!scopes.has(scope)) scopes.set(scope, []);
      scopes.get(scope).push(stored);
    }
  }
  const nodes = [...scopes].sort(([a], [b]) => comparePaths(a, b)).map(([name, nodes]) =>
    ({ name, type: 'subnet', nodes, edges: edges.get(name) ?? [] }));
  return JSON.parse(serializeStorageGraph({ context: 'vim3d', nodes: [metadata, ...nodes], edges: [], definitions }));
}

function invalid(message: string): never {
  fail('invalid-storage-graph', message);
}

function propsOf(node: StorageNode): Map<string, StorageProp> {
  const props = new Map<string, StorageProp>();
  for (const prop of node.props ?? []) {
    if (!prop.name || props.has(prop.name)) invalid('Invalid or duplicate property on ' + node.name);
    props.set(prop.name, prop);
  }
  return props;
}

export function fromStorageGraph(
  graph: StorageGraph,
  options: Pick<CompileOptions, 'contexts'> = {},
): Result<CompiledScene> {
  try {
    return { value: load(JSON.parse(serializeStorageGraph(graph)), options) };
  } catch (error) {
    if (error instanceof EvaluationError) return { diagnostics: [error.diagnostic] };
    return { diagnostics: [{ code: 'invalid-storage-graph', message: 'Invalid Vim3D scene data' }] };
  }
}

function load(graph: StorageGraph, options: Pick<CompileOptions, 'contexts'>): CompiledScene {
  if (graph.context !== 'vim3d' || graph.edges.length) invalid('Expected a Vim3D graph with scope-local edges');
  const settings = graph.nodes.find(node => node.name === '@scene');
  if (!settings) invalid('Missing @scene settings');
  const metadata = propsOf(settings).get(dataProp)?.value as SceneData;
  const { contexts, events, fps, frameCount, ranges, view } = metadata;
  if (!(fps > 0) || !Number.isFinite(fps) || (frameCount !== undefined && (!Number.isSafeInteger(frameCount) || frameCount < 0))) {
    invalid('Invalid scene timing');
  }
  const registry = createContextRegistry(options.contexts?.filter(({ name }) => contexts.includes(name)));
  for (const name of contexts) {
    if (!registry.get(name)) invalid('Missing host context /' + name);
  }
  const extensions = new Extensions(registry);
  const objects = new Map<string, SceneObject>();
  const channels = new Map<string, Channel>();
  const drivers = new Map<string, Driver[]>();
  const inputs = new Map<string, Set<string>>();
  const contextWires: ContextWire[] = [];
  const declarations = new Map(graph.definitions.map(def => [def.category + ':' + def.name, def]));
  const nodes = new Map<string, { props: Map<string, StorageProp>; def: StorageDefinition }>();
  const links: { to: string; port: string; from: string }[] = [];
  for (const scope of graph.nodes) {
    if (scope === settings) continue;
    if (!validSegment(scope.name) || scope.type !== 'subnet') invalid('Expected a context subnet');
    const prefix = '/' + scope.name + '/';
    for (const node of scope.nodes) {
      const def = declarations.get(node.type);
      if (!validSegment(node.name) || nodes.has(prefix + node.name) || !def || def.context !== 'vim3d') {
        invalid('Invalid node in /' + scope.name + ': ' + node.name);
      }
      nodes.set(prefix + node.name, { props: propsOf(node), def });
    }
    for (const { src, dst } of scope.edges) {
      if (!validSegment(src.node) || !validSegment(dst.node)) invalid('Expected scope-local edge endpoints');
      links.push({ to: prefix + dst.node, port: dst.port, from: prefix + src.node + '/' + src.port });
    }
  }

  function prop<T>(path: string, name: string): T {
    return nodes.get(path)?.props.get(name)?.value as T;
  }
  function resolve(owner: string, path: string): string {
    if (path.startsWith(hint)) {
      const ref = nodes.get(owner)?.props.get(path.slice(hint.length));
      if (ref?.ref !== true || typeof ref.value !== 'string') invalid('Missing reference on ' + owner);
      path = ref.value;
    }
    const target = nodes.get(ownerOf(path));
    if (!target?.props.has(memberOf(path)) || !target.def.outputs?.some(output => output.name === memberOf(path))) {
      invalid('Missing output property ' + path);
    }
    return path;
  }
  const ast = (owner: string, expression: Expression) => bindExpression(expression, address => resolve(owner, address));
  function objectAt(path: string): SceneObject {
    const object = objects.get(path);
    if (!object) invalid('Missing object ' + path);
    return object;
  }
  function sourceAt(path: string): ExtensionSource {
    const owner = ownerOf(path), member = memberOf(path), stage = scopeOf(path);
    if (stage === 'ch') return { address: path, path, port: 'value', type: 'number', stage };
    if (stage === 'obj') {
      if (member === 'worldMatrix' || member === 'localMatrix' || member === 'snapshot') {
        return { address: path, path: worldStep(objectAt(owner)), port: member === 'worldMatrix' ? 'value' : member,
          type: member === 'snapshot' ? 'object' : 'matrix4', stage };
      }
      return { address: path, path, port: 'value', type: 'number', stage };
    }
    return extensions.output(path, prop<ExtensionData>(owner, dataProp).source);
  }
  for (const [path, { def }] of nodes) {
    const context = scopeOf(path);
    const name = memberOf(path);
    if (context === 'obj') {
      const data = prop<ObjectData>(path, dataProp);
      const parameters: Record<string, number> = Object.create(null);
      for (const { name: param, type } of def.outputs ?? []) {
        if (type !== 'number') continue;
        const info = prop<Parameter>(path, param);
        parameters[param] = info.value;
        if (info.drivers.length) drivers.set(path + '/' + param, info.drivers.map(driver => driver.kind === 'expr'
          ? loadSpan({ ...driver, expression: ast(path, driver.expression) })
          : loadSpan({ ...driver, input: resolve(path, driver.input) })));
      }
      objects.set(path, {
        id: objects.size, name, kind: data.kind, source: data.source, authored: { ...data.authored, parameters },
        geometry: data.geometry, geometrySource: data.geometrySource && resolve(path, data.geometrySource),
        pathBindings: [], aimBindings: [],
      });
    } else if (context === 'ch') {
      const data = prop<ChannelData>(path, dataProp);
      const { operator, ...config } = data;
      const definition = operator && channelOperators.find(definition => definition.type === operator.type);
      if (operator && !definition) invalid('Unknown channel operator ' + operator.type);
      const ports = new Map<string, ChannelPort>();
      for (const { name: port } of def.outputs ?? []) {
        const descriptor = prop<ChannelPort>(path, port);
        ports.set(port, { ...descriptor, ...(descriptor.expression && { expression: ast(path, descriptor.expression) }) });
      }
      channels.set(path, { ...config, name, id: channels.size, ports,
        ...(operator && { operator: { definition, props: Object.fromEntries(operator.props) } }),
      });
    } else {
      const data = prop<ExtensionData>(path, dataProp);
      const node = extensions.add(path, data.type, data.source);
      node.props = new Map(data.props);
    }
    for (const { port, from } of prop<StoredLink[]>(path, linksProp) ?? []) links.push({ to: path, port, from });
  }
  for (const [path, object] of objects) {
    const { parent, paths, aims } = prop<ObjectData>(path, dataProp);
    if (parent) object.parent = objectAt(parent);
    object.pathBindings = paths.map(span => loadSpan({ ...span, curve: objectAt(span.curve) }));
    object.aimBindings = aims.map(span => loadSpan({ ...span, target: objectAt(span.target) }));
  }
  for (const [path] of extensions.nodes) {
    for (const [input, expression, source] of prop<ExtensionData>(path, dataProp).expressions) {
      const references = new Map<string, ExtensionSource>();
      const decoded = bindExpression(expression, value => {
        const address = resolve(path, value);
        references.set(address, sourceAt(address));
        return address;
      });
      extensions.input(path + '/' + input, 'number', { kind: 'expr', expression: decoded, references: [...references.values()], source }, source);
    }
  }
  for (const { to, port, from } of links) {
    if (!nodes.has(to)) invalid('Missing edge destination ' + to);
    const [kind, member, input] = JSON.parse(port) as Link;
    const target = to + '/' + member;
    const address = resolve(to, from);
    if (kind === 'depend') {
      if (!inputs.has(target)) inputs.set(target, new Set());
      inputs.get(target).add(address);
    } else if (kind === 'wire') contextWires.push({ to: target, input, from: sourceAt(address) });
    else if (kind === 'connect') {
      const source = prop<ExtensionData>(to, dataProp).source;
      const from = sourceAt(address);
      extensions.input(target, from.type, { kind: 'wire', from }, source);
    } else if (kind !== 'expression') invalid('Unknown link on ' + to);
  }
  const loadedEvents = events.map(({ object: path, ...event }) => {
    const object = objectAt(path);
    const edit = propertyEdit(event.command, event.args, object, event.source);
    if (!edit) invalid('Invalid event command ' + event.command);
    return { ...event, object, edit };
  });
  return finishScene({ fps, frameCount, ranges, view }, {
    objects: [...objects.values()], channels: [...channels.values()], drivers, events: loadedEvents, extensions, inputs, contextWires,
  });
}

function json(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return Object.is(value, -0) ? '-0' : JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(json).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => comparePaths(a, b)).map(([key, value]) => JSON.stringify(key) + ':' + json(value)).join(',') + '}';
  }
  return invalid('Expected finite JSON scene data');
}

export function serializeStorageGraph(graph: StorageGraph): string {
  return json(graph);
}

export async function hashStorageGraph(graph: StorageGraph): Promise<string> {
  const bytes = new TextEncoder().encode(serializeStorageGraph(graph));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
