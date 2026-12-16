import { channelOperators } from './ch-operators.js';
import { validSegment } from './channels.js';
import { finishScene } from './compile.js';
import {
  Extensions, type ExtensionSource, validateExpressionSource, validateGeometrySource, validateScalarConnectionSource,
} from './contexts.js';
import { bindExpression, type Expression, type ReferenceFunction } from './expression.js';
import { comparePaths } from './graph.js';
import {
  type ActiveRange, type AimBinding, type Channel, channelPath, type ChannelPort, type ContextWire, defaults, type Driver,
  objectPath, type PathBinding, plans, positionStep, propertyEdit, type SceneObject, worldStep,
} from './model.js';
import { createContextRegistry } from './registry.js';
import { checkPathTracing } from './path-tracing.js';
import { checkWorld } from './world.js';
import {
  type CompiledScene, type CompileOptions, type ContextValue, EvaluationError, fail, type GraphEdge,
  type GraphPortType, type Result, type SourceLocation,
} from './types.js';

export interface StorageProp {
  readonly name: string;
  readonly value?: unknown;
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
  readonly graph?: StorageSubgraph;
}

interface StorageSubgraph {
  readonly name?: string;
  readonly context?: string;
  readonly nodes: readonly StorageNode[];
  readonly edges: readonly GraphEdge[];
  readonly definitions?: readonly StorageDefinition[];
}

export interface StorageGraph extends StorageSubgraph {
  readonly context: 'vim3d';
  readonly definitions: readonly StorageDefinition[];
}

type SceneMetadata = Pick<CompiledScene, 'fps' | 'frameCount' | 'ranges' | 'world' | 'ambientOcclusion' | 'pathTracing'> & {
  readonly viewCamera?: NonNullable<CompiledScene['view']>['camera'];
  readonly displayTransform?: NonNullable<CompiledScene['view']>['transform'];
};
type Span<T extends ActiveRange> = T extends ActiveRange ? Omit<T, 'end'> & { end: number | null } : never;
type StoredDriver = Span<Driver>;
type StoredPath<T = PathBinding> = T extends PathBinding ?
  Span<Omit<T, 'curve' | 'offsetSpace'> & { curve: string; offsetSpace?: string }> : never;
type Parameter = { value: number; drivers: StoredDriver[] };
type ObjectData = Pick<SceneObject, 'kind' | 'source' | 'geometry' | 'geometrySource' | 'lightPointsSource' | 'importRoot'> & {
  authored: Omit<SceneObject['authored'], 'parameters'>;
  parent?: string;
  paths: StoredPath[];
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
const inputMarker = '$';
const SUBNET = 'core:subnet';
const GRAPH_INPUT = 'core:graphInput';
const GRAPH_OUTPUT = 'core:graphOutput';
type BoundaryType = typeof GRAPH_INPUT | typeof GRAPH_OUTPUT;

function storageNodeType(type: string): string {
  switch (type) {
    case 'subnet': return SUBNET;
    case 'graphInput': return GRAPH_INPUT;
    case 'graphOutput': return GRAPH_OUTPUT;
    case 'graphProp': return 'core:graphProp';
    default: return type;
  }
}

const scopeOf = (path: string) => path.split('/')[1];
const ownerOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const memberOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const inScope = (scope: string, ancestor: string) => scope === ancestor || scope.startsWith(ancestor + '/');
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
  route: (path: string) => string;
};

export function toStorageGraph(scene: CompiledScene): StorageGraph {
  const plan = plans.get(scene);
  if (!plan) fail('invalid-scene', 'Scene was not created by compileScene or fromStorageGraph');
  const pending = new Map<string, PendingNode>();
  const scopes = new Map<string, StorageNode[]>([['/obj', []], ['/ch', []]]);
  const paths = new Set([...plan.objects.map(objectPath), ...plan.channels.map(channelPath), ...plan.extensions.nodes.keys()]);
  const mountLeaves = new Map<string, string>();
  for (const object of plan.objects) {
    if (!object.importRoot) continue;
    const path = objectPath(object);
    let leaf = path + '/@mount';
    while (paths.has(leaf)) leaf += '-';
    paths.add(leaf);
    mountLeaves.set(path, leaf);
  }
  const storedPath = (path: string) => mountLeaves.get(path) ?? path;
  const scopeFor = (path: string) => ownerOf(storedPath(path));
  function ensureScope(scope: string): void {
    for (; scope && !scopes.has(scope); scope = ownerOf(scope)) scopes.set(scope, []);
  }
  for (const path of paths) ensureScope(ownerOf(path));
  function node(path: string, category: string): PendingNode {
    const props = new Map<string, StorageProp>();
    const entry: PendingNode = {
      path, category, props, inputs: new Map(), outputs: new Map(), links: [],
      route: address => inScope(scopeFor(ownerOf(address)), scopeFor(path)) ? address : inputMarker + address.slice(1),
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
    return bindExpression(ast, entry.route);
  }
  const sceneData: SceneData = {
    fps: scene.fps, frameCount: scene.frameCount, ranges: scene.ranges, world: scene.world, ambientOcclusion: scene.ambientOcclusion,
    pathTracing: scene.pathTracing,
    viewCamera: scene.view?.camera,
    displayTransform: scene.view?.transform,
    contexts: plan.extensions.registry.contexts
      .filter(({ stage }) => stage === 'evaluate' || stage === 'output').map(({ name }) => name).sort(comparePaths),
    events: plan.events.map(({ object, frame, command, args, source }) => ({
      object: objectPath(object), frame, command, args, source,
    })),
  };
  for (const name of sceneData.contexts) ensureScope('/' + name);
  const settings = node('/@scene', 'scene');
  property(settings, dataProp, sceneData);

  for (const object of plan.objects) {
    const path = objectPath(object);
    const entry = node(path, object.kind);
    const { source, kind, parent, importRoot, geometry, geometrySource, lightPointsSource, pathBindings, aimBindings } = object;
    const { parameters, ...authored } = object.authored;
    const data: ObjectData = {
      kind, source, authored, parent: parent && objectPath(parent), geometry, importRoot,
      geometrySource: geometrySource && entry.route(geometrySource),
      lightPointsSource: lightPointsSource && entry.route(lightPointsSource),
      paths: pathBindings.map(({ curve, offsetSpace, position, freq, ...span }) => storeSpan({
        ...span, curve: objectPath(curve), offsetSpace: offsetSpace && objectPath(offsetSpace),
        ...(position ? { position: expression(entry, position) } : { freq }),
      })),
      aims: aimBindings.map(({ target, ...span }) => storeSpan({ ...span, target: objectPath(target) })),
    };
    property(entry, dataProp, data);
    for (const name of Object.keys(parameters).sort(comparePaths)) {
      const drivers: StoredDriver[] = (plan.drivers.get(path + '/' + name) ?? []).map(driver =>
        driver.kind === 'expr' ? storeSpan({ ...driver, expression: expression(entry, driver.expression) })
          : storeSpan({ ...driver, input: entry.route(driver.input) }));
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
  const boundaries = new Map<string, Map<string, StorageNode>>();
  const addEdge = (scope: string, edge: GraphEdge) => {
    if (!edges.has(scope)) edges.set(scope, []);
    edges.get(scope).push(edge);
  };
  function boundary(scope: string, kind: BoundaryType, portName: string, dataType: GraphPortType) {
    if (!boundaries.has(scope)) boundaries.set(scope, new Map());
    const ports = boundaries.get(scope);
    const key = kind + '/' + portName;
    const existing = ports.get(key);
    if (existing) return { name: existing.name, created: false };
    let index = ports.size;
    let name: string;
    do name = '@boundary-' + index++;
    while (paths.has(scope + '/' + name) || scopes.has(scope + '/' + name)
      || [...ports.values()].some(port => port.name === name));
    ports.set(key, { name, type: kind, props: [{ name: 'portName', value: portName }, { name: 'dataType', value: dataType }] });
    return { name, created: true };
  }
  function link(to: string, role: Link, from: string, type: GraphPortType): void {
    const entry = pending.get(to);
    const scope = scopeFor(to);
    const port = JSON.stringify(role);
    if (ownerOf(from) === to) {
      entry.links.push({ port, from });
      return;
    }
    let src = { node: memberOf(storedPath(ownerOf(from))), port: memberOf(from) };
    let sourceScope = scopeFor(ownerOf(from));
    for (; !inScope(scope, sourceScope); sourceScope = ownerOf(sourceScope)) {
      const outputPort = from.slice(sourceScope.length + 1);
      const output = boundary(sourceScope, GRAPH_OUTPUT, outputPort, type);
      if (output.created) addEdge(sourceScope, { src, dst: { node: output.name, port: 'value' } });
      src = { node: memberOf(sourceScope), port: outputPort };
    }
    const childScopes: string[] = [];
    for (let child = scope; child !== sourceScope; child = ownerOf(child)) childScopes.push(child);
    for (const child of childScopes.reverse()) {
      const inputPort = from.slice(1);
      const input = boundary(child, GRAPH_INPUT, inputPort, type);
      if (input.created) addEdge(ownerOf(child), { src, dst: { node: memberOf(child), port: inputPort } });
      src = { node: input.name, port: 'value' };
    }
    const previous = entry.inputs.get(port);
    entry.inputs.set(port, { name: port, type, ...(previous && { multi: true }) });
    addEdge(scope, { src, dst: { node: memberOf(storedPath(to)), port } });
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
  let metadata: StorageNode;
  function type(entry: PendingNode): string {
    const { category } = entry;
    const inputs = [...entry.inputs.values()].sort((a, b) => comparePaths(a.name, b.name));
    const outputs = [...entry.outputs.values()].sort((a, b) => comparePaths(a.name, b.name));
    const props = [...entry.props.keys()].sort(comparePaths).map(name => ({ name, type: 'object' as const }));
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
    const stored: StorageNode = { name: memberOf(storedPath(path)), type: type(entry), props: [...entry.props.values()] };
    if (path === settings.path) metadata = stored;
    else {
      scopes.get(scopeFor(path)).push(stored);
    }
  }
  const nodes = [metadata];
  const children = (scope: string) => scope ? scopes.get(scope) : nodes;
  for (const [scope, scopeNodes] of scopes) {
    scopeNodes.push(...(boundaries.get(scope)?.values() ?? []));
    children(ownerOf(scope)).push({ name: memberOf(scope), type: SUBNET, nodes: scopeNodes, edges: edges.get(scope) ?? [] });
  }
  return JSON.parse(serializeStorageGraph({ context: 'vim3d', nodes, edges: edges.get('') ?? [], definitions }));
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
  if (graph.context !== 'vim3d') invalid('Expected a Vim3D graph');
  const settings = graph.nodes.find(node => node.name === '@scene');
  if (!settings) invalid('Missing @scene settings');
  const metadata = propsOf(settings).get(dataProp)?.value as SceneData;
  const { contexts, events, fps, frameCount, ranges, world, ambientOcclusion, viewCamera, displayTransform, pathTracing } = metadata;
  if (!(fps > 0) || !Number.isFinite(fps) || (frameCount !== undefined && (!Number.isSafeInteger(frameCount) || frameCount < 0))) {
    invalid('Invalid scene timing');
  }
  const registry = createContextRegistry(options.contexts?.filter(({ name, stage }) =>
    (name === 'geo' && stage === 'geo') || contexts.includes(name)));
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
  const nodes = new Map<string, { props: Map<string, StorageProp>; def: StorageDefinition; scope: string }>();
  const links: { to: string; port: string; from: string }[] = [];
  type Boundary = { kind: BoundaryType; name: string; type: string; source?: string | Boundary };
  const subgraphs = new Map<string, Pick<StorageNode, 'nodes' | 'edges'>>();
  const logicalPaths = new Map<string, string>();
  const boundaryNodes = new Map<string, Boundary>();
  const inputPorts = new Map<string, Boundary>();
  const outputPorts = new Map<string, Boundary>();
  const portKey = (scope: string, port: string) => JSON.stringify([scope, port]);
  function collect(scope: string, graph: Pick<StorageNode, 'nodes' | 'edges'>): void {
    const names = new Set<string>();
    subgraphs.set(scope, graph);
    for (const node of graph.nodes ?? []) {
      if (node === settings) continue;
      const path = scope + '/' + node.name;
      if (!validSegment(node.name) || names.has(node.name)) invalid('Invalid node in ' + scope + ': ' + node.name);
      names.add(node.name);
      const nodeType = storageNodeType(node.type);
      if (nodeType === SUBNET) {
        collect(path, node);
        continue;
      }
      if (!scope) invalid('Expected a context subnet');
      const props = propsOf(node);
      if (nodeType === GRAPH_INPUT || nodeType === GRAPH_OUTPUT) {
        const name = props.get('portName')?.value;
        const type = props.get('dataType')?.value;
        const ports = nodeType === GRAPH_INPUT ? inputPorts : outputPorts;
        if (typeof name !== 'string' || !name || typeof type !== 'string' || ports.has(portKey(scope, name))) {
          invalid('Invalid boundary ' + path);
        }
        const boundary: Boundary = { kind: nodeType, name, type };
        boundaryNodes.set(path, boundary);
        ports.set(portKey(scope, name), boundary);
        continue;
      }
      const def = declarations.get(nodeType);
      if (!def || def.context !== 'vim3d') invalid('Missing node definition for ' + path);
      const data = props.get(dataProp)?.value as ObjectData | undefined;
      const mount = scopeOf(path) === 'obj' && data?.importRoot;
      if (mount && (mount !== true || data.kind !== 'null' || scope === '/obj')) invalid('Invalid import root ' + path);
      const logical = mount ? scope : path;
      if (nodes.has(logical)) invalid('Duplicate node ' + logical);
      logicalPaths.set(path, logical);
      nodes.set(logical, { props, def, scope });
    }
  }
  collect('', graph);
  const edgeLinks: { to: string; port: string; source: string | Boundary; input?: Boundary }[] = [];
  for (const [scope, graph] of subgraphs) {
    for (const { src, dst } of graph.edges ?? []) {
      if (!validSegment(src.node) || !validSegment(dst.node)) invalid('Expected scope-local edge endpoints');
      const to = scope + '/' + dst.node;
      const from = scope + '/' + src.node;
      const localIn = boundaryNodes.get(from);
      const localOut = boundaryNodes.get(to);
      if (localIn && (localIn.kind !== GRAPH_INPUT || src.port !== 'value')) invalid('Invalid graphInput ' + from);
      if (localOut && (localOut.kind !== GRAPH_OUTPUT || dst.port !== 'value')) invalid('Invalid graphOutput ' + to);
      const output = localIn ?? outputPorts.get(portKey(from, src.port));
      const input = localOut ?? inputPorts.get(portKey(to, dst.port));
      const sourcePath = logicalPaths.get(from);
      const destPath = logicalPaths.get(to);
      const sourceType = output?.type ?? nodes.get(sourcePath)?.def.outputs?.find(port => port.name === src.port)?.type;
      const destType = input?.type ?? nodes.get(destPath)?.def.inputs?.find(port => port.name === dst.port)?.type;
      if (!sourceType || sourceType !== destType) invalid(scope ? 'Mismatched edge ports in ' + scope : 'Invalid subnet connection');
      const source = output ?? sourcePath + '/' + src.port;
      if (input) {
        if (input.source) invalid('Multiple connections to subnet port ' + to + '/' + dst.port);
        input.source = source;
      } else edgeLinks.push({ to: destPath, port: dst.port, source, input: localIn });
    }
  }
  function trace(source: string | Boundary): string {
    const seen = new Set<Boundary>();
    while (typeof source !== 'string') {
      if (!source?.source) invalid('Unconnected subnet input ' + source?.name);
      if (seen.has(source)) invalid('Cyclic subnet boundary ' + source.name);
      seen.add(source);
      source = source.source;
    }
    return source;
  }
  for (const boundary of boundaryNodes.values()) if (boundary.source) trace(boundary);
  for (const { to, port, source, input } of edgeLinks) links.push({ to, port, from: input ? inputMarker + input.name : trace(source) });

  function prop<T>(path: string, name: string): T {
    return nodes.get(path)?.props.get(name)?.value as T;
  }
  function resolve(owner: string, path: string): string {
    const scope = nodes.get(owner)?.scope;
    if (path.startsWith(inputMarker)) {
      const port = path.slice(inputMarker.length);
      const boundary = inputPorts.get(portKey(scope, port));
      if (!boundary?.source) invalid('Unconnected subnet input ' + port);
      path = trace(boundary);
    } else if (!inScope(nodes.get(ownerOf(path))?.scope ?? '', scope)) invalid('Cross-context read requires a subnet input');
    const target = nodes.get(ownerOf(path));
    if (!target?.props.has(memberOf(path)) || !target.def.outputs?.some(output => output.name === memberOf(path))) {
      invalid('Missing output property ' + path);
    }
    return path;
  }
  const reads = new Map<string, Set<string>>();
  const scalarReads = new Set<string>();
  const offTimeRefs: { path: string; source: SourceLocation }[] = [];
  const rejectSource = (_code: string, message: string) => invalid(message);
  function recordRead(target: string, from: string): void {
    if (!reads.has(target)) reads.set(target, new Set());
    reads.get(target).add(from);
  }
  function readAddress(owner: string, member: string, from: string, name: ReferenceFunction, source: SourceLocation): string {
    const address = resolve(owner, from);
    const scope = scopeOf(owner);
    const target = (scope === 'ch' || scope === 'obj') && !extensions.nodes.has(owner) ? scope : 'extension';
    const output = sourceAt(address);
    const ramp = output.stage === 'ch' && !!prop<ChannelData>(ownerOf(address), dataProp)?.ramp;
    validateExpressionSource(target, output, name, ramp, rejectSource);
    if (name === 'chf' || name === 'cht') offTimeRefs.push({ path: address, source });
    const kind = target === 'extension' ? 'expression' : output.stage === 'audio' ? 'wire' : 'depend';
    recordRead(JSON.stringify([owner, kind, member]), from);
    if (name === 'ch') scalarReads.add(JSON.stringify([owner, member, from]));
    return address;
  }
  const ast = (owner: string, member: string, expression: Expression, source: SourceLocation) =>
    bindExpression(expression, (address, name) => readAddress(owner, member, address, name, source));
  function timedInput(owner: string, member: string, driver: Exclude<StoredDriver, { kind: 'expr' }>): string {
    const address = resolve(owner, driver.input);
    const from = sourceAt(address);
    if (from.stage !== (driver.kind === 'register' ? 'ch' : 'obj') || from.type !== 'number') {
      invalid('Invalid ' + driver.kind + ' source: ' + address);
    }
    if (driver.kind === 'register' && (driver.freq !== 1 || driver.shift !== 0 || /^(rx|ry|rz)$/.test(member))) {
      offTimeRefs.push({ path: address, source: driver.source });
    }
    recordRead(JSON.stringify([owner, 'depend', member]), driver.input);
    return address;
  }
  function objectAt(path: string): SceneObject {
    const object = objects.get(path);
    if (!object) invalid('Missing object ' + path);
    return object;
  }
  function sourceAt(path: string): ExtensionSource {
    const owner = ownerOf(path), member = memberOf(path), stage = scopeOf(path);
    if (extensions.nodes.has(owner)) return extensions.output(path, prop<ExtensionData>(owner, dataProp).source);
    if (stage === 'ch') return { address: path, path, port: 'value', type: 'number', stage };
    if (stage === 'obj') {
      if (member === 'worldMatrix' || member === 'localMatrix' || member === 'snapshot') {
        return { address: path, path: owner + '/@world', port: member === 'worldMatrix' ? 'value' : member,
          type: member === 'snapshot' ? 'object' : 'matrix4', stage };
      }
      return { address: path, path, port: 'value', type: 'number', stage };
    }
    return extensions.output(path, prop<ExtensionData>(owner, dataProp).source);
  }
  for (const [path, { def }] of nodes) {
    if ((scopeOf(path) === 'obj' && !def.name.startsWith('extension-')) || scopeOf(path) === 'ch') continue;
    const data = prop<ExtensionData>(path, dataProp);
    const node = extensions.add(path, data.type, data.source);
    node.props = new Map(data.props);
  }
  for (const [path, { def }] of nodes) {
    const context = scopeOf(path);
    const name = path.slice(context.length + 2);
    if (context === 'obj' && !extensions.nodes.has(path)) {
      const data = prop<ObjectData>(path, dataProp);
      const parameters: Record<string, number> = Object.assign(Object.create(null), defaults(data.kind).parameters);
      for (const { name: param, type } of def.outputs ?? []) {
        if (type !== 'number') continue;
        const info = prop<Parameter>(path, param);
        parameters[param] = info.value;
        if (info.drivers.length) drivers.set(path + '/' + param, info.drivers.map(driver => driver.kind === 'expr'
          ? loadSpan({ ...driver, expression: ast(path, param, driver.expression, driver.source) })
          : loadSpan({ ...driver, input: timedInput(path, param, driver) })));
      }
      objects.set(path, {
        id: objects.size, name, kind: data.kind, source: data.source, authored: { shadow: false, castsLight: false, ...data.authored, parameters },
        geometry: data.geometry, importRoot: data.importRoot, geometrySource: data.geometrySource && resolve(path, data.geometrySource),
        lightPointsSource: data.lightPointsSource && resolve(path, data.lightPointsSource),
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
        ports.set(port, { ...descriptor, ...(descriptor.expression && {
          expression: ast(path, port, descriptor.expression, descriptor.source),
        }) });
      }
      channels.set(path, { ...config, name, id: channels.size, ports,
        ...(operator && { operator: { definition, props: Object.fromEntries(operator.props) } }),
      });
    }
    for (const { port, from } of prop<StoredLink[]>(path, linksProp) ?? []) links.push({ to: path, port, from });
  }
  for (const [path, object] of objects) {
    const { parent, paths, aims, geometrySource, lightPointsSource } = prop<ObjectData>(path, dataProp);
    if (paths.some(binding => binding.follow && (
      object.kind !== 'camera' || !binding.position || paths.length !== 1 || aims.length
    ))) invalid('Invalid camera follow constraint for ' + path);
    if (parent) object.parent = objectAt(parent);
    object.pathBindings = paths.map(({ curve, offsetSpace, position, freq, ...span }) => loadSpan({
      ...span, curve: objectAt(curve), offsetSpace: offsetSpace && objectAt(offsetSpace),
      ...(position ? { position: ast(path, memberOf(positionStep(object)), position, span.source) } : { freq }),
    }));
    object.aimBindings = aims.map(span => loadSpan({ ...span, target: objectAt(span.target) }));
    if (geometrySource) {
      if (object.kind !== 'geo' || object.geometry) invalid('Invalid geometry destination: ' + path);
      validateGeometrySource(path + '/geometry', sourceAt(object.geometrySource), rejectSource);
      recordRead(JSON.stringify([path, 'wire', memberOf(worldStep(object))]), geometrySource);
    }
    if (lightPointsSource) {
      if (object.kind !== 'light') invalid('Invalid light points destination: ' + path);
      validateGeometrySource(path + '/points', sourceAt(object.lightPointsSource), rejectSource);
      recordRead(JSON.stringify([path, 'wire', memberOf(worldStep(object))]), lightPointsSource);
    }
  }
  for (const [path] of extensions.nodes) {
    for (const [input, expression, source] of prop<ExtensionData>(path, dataProp).expressions) {
      const references = new Map<string, ExtensionSource>();
      const decoded = bindExpression(expression, (value, name) => {
        const address = readAddress(path, input, value, name, source);
        references.set(address, sourceAt(address));
        return address;
      });
      extensions.input(path + '/' + input, 'number', { kind: 'expr', expression: decoded, references: [...references.values()], source }, source);
    }
  }
  const linkedReads = new Map<string, Set<string>>();
  function matchRead(key: string, target: string, from: string): void {
    if (!reads.get(key)?.has(from)) invalid('Stored links disagree with reads for ' + target);
    if (!linkedReads.has(key)) linkedReads.set(key, new Set());
    linkedReads.get(key).add(from);
  }
  for (const { to, port, from } of links) {
    if (!nodes.has(to)) invalid('Missing edge destination ' + to);
    const [kind, member, input] = JSON.parse(port) as Link;
    const target = to + '/' + member;
    const address = resolve(to, from);
    const readKey = JSON.stringify([to, kind, member]);
    if (kind === 'depend' || kind === 'expression') matchRead(readKey, target, from);
    if (kind === 'depend') {
      if (!inputs.has(target)) inputs.set(target, new Set());
      inputs.get(target).add(address);
    } else if (kind === 'wire') {
      const output = sourceAt(address);
      const object = objects.get(to);
      const channel = channels.get(to);
      if (object && target === worldStep(object)) {
        const expected = object.kind === 'light' ? 'points' : 'geometry';
        if (input !== expected) invalid('Invalid ' + expected + ' wire for ' + target);
        validateGeometrySource(to + '/' + expected, output, rejectSource);
      } else if (object && target === positionStep(object)) {
        if (output.stage !== 'audio') invalid('Invalid path expression wire for ' + target);
      } else {
        if (!(object && Object.hasOwn(object.authored.parameters, member)) && !channel?.ports.has(member)) {
          invalid('Invalid scalar wire for ' + target);
        }
        validateScalarConnectionSource(target, !!channel?.operator, output, rejectSource);
        if (!scalarReads.has(JSON.stringify([to, member, from]))) invalid('Stored links disagree with reads for ' + target);
      }
      if (output.stage !== 'ch') matchRead(readKey, target, from);
      contextWires.push({ to: target, input, from: output });
    } else if (kind === 'connect') {
      const source = prop<ExtensionData>(to, dataProp).source;
      const from = sourceAt(address);
      extensions.input(target, from.type, { kind: 'wire', from }, source);
    } else if (kind !== 'expression') invalid('Unknown link on ' + to);
  }
  for (const [key, addresses] of reads) {
    if (linkedReads.get(key)?.size !== addresses.size) {
      const [owner, , member] = JSON.parse(key) as [string, string, string];
      invalid('Stored links disagree with reads for ' + owner + '/' + member);
    }
  }
  const loadedEvents = events.map(({ object: path, ...event }) => {
    const object = objectAt(path);
    const edit = propertyEdit(event.command, event.args, object, event.source);
    if (!edit) invalid('Invalid event command ' + event.command);
    return { ...event, object, edit };
  });
  if (world !== undefined) {
    try {
      checkWorld(world);
    } catch {
      invalid('Invalid world settings');
    }
  }
    if (ambientOcclusion !== undefined) {
    const { enabled, radius, strength } = ambientOcclusion;
    if (typeof enabled !== 'boolean' || !(radius > 0) || !(strength >= 0 && strength <= 1)) invalid('Invalid ambient occlusion settings');
  }
  if (displayTransform !== undefined && displayTransform !== 'standard' && displayTransform !== 'agx') {
    invalid('Invalid display transform');
  }
  if (pathTracing !== undefined) {
    try {
      checkPathTracing(pathTracing);
    } catch {
      invalid('Invalid path tracing settings');
    }
  }
  if (viewCamera !== undefined && objects.get(viewCamera)?.kind !== 'camera') {
    invalid('Invalid view camera');
  }
  return finishScene({ fps, frameCount, ranges, pathTracing, ...(world && { world }), ...(ambientOcclusion && { ambientOcclusion }),
    ...((viewCamera || displayTransform) && { view: {
      ...(viewCamera && { camera: viewCamera }),
      ...(displayTransform && { transform: displayTransform }),
    } }) }, {
    objects: [...objects.values()], channels: [...channels.values()], drivers, events: loadedEvents, extensions, inputs, contextWires,
  }, offTimeRefs);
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

function sorted<T>(values: readonly T[] | undefined, key?: (value: T) => string): T[] | undefined {
  return values && [...values].sort((a, b) =>
    (key && comparePaths(key(a), key(b))) || comparePaths(json(a), json(b)));
}

function sortedNodes(nodes: readonly StorageNode[] | undefined): StorageNode[] | undefined {
  return sorted(nodes?.map(node => ({
    ...node,
    props: sorted(node.props, prop => prop.name),
    nodes: sortedNodes(node.nodes),
    edges: sorted(node.edges),
  })), node => node.name);
}

function sortedGraph(graph: StorageSubgraph): StorageSubgraph {
  return {
    ...graph,
    nodes: sortedNodes(graph.nodes),
    edges: sorted(graph.edges),
    definitions: sorted(graph.definitions?.map(def => ({
      ...def,
      props: sorted(def.props, prop => prop.name),
      inputs: sorted(def.inputs, port => port.name),
      outputs: sorted(def.outputs, port => port.name),
      graph: def.graph && sortedGraph(def.graph),
    })), def => json([def.context, def.category ?? '', def.name, def.category !== undefined])),
  };
}

export function serializeStorageGraph(graph: StorageGraph): string {
  return json(sortedGraph(graph));
}

export async function hashStorageGraph(graph: StorageGraph): Promise<string> {
  const bytes = new TextEncoder().encode(serializeStorageGraph(graph));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
