import { expand, type ExpandedLine } from '@vim3d/parser';

import { architecturalDefaults, architecturalGeometry, isArchitecturalPrimitive } from './architectural-geometry.js';
import { boundaryMode, cyclic, loadTable, validSegment } from './channels.js';
import { channelOperators } from './ch-operators.js';
import {
  Extensions, jsonProp, type ExtensionNode, type ExtensionSource,
  validateExpressionSource, validateGeometrySource, validateScalarConnectionSource,
} from './contexts.js';
import { bindExpression, parseExpression } from './expression.js';
import { comparePaths, GraphBuilder } from './graph.js';
import { cloneSubgraph } from './mount.js';
import { createContextRegistry } from './registry.js';
import { mapContextAssetProp } from './scene-assets.js';
import { bounceFields, checkPathTracing, clampFields } from './path-tracing.js';
import { checkEnvironment, checkOrigin, checkTimezone, geodeticToScene, parseDatetime } from './world.js';
import { rampStops } from './ramp.js';
import { channelPath, checkArity, copyState, defaults, editCommands, isNumberLiteral, objectPath,
  plans, positionStep, propertyEdit, readFrame, readNumber, rotations, scales, translations,
  worldStep, type ActiveRange, type Channel, type ChannelPort, type ContextWire, type Driver, type Event, type Plan,
  type SceneObject } from './model.js';
import { EvaluationError, fail, freeze, type CompiledScene, type Diagnostic, type GeoOrigin, type WorldSettings, type CompileOptions, type GraphProp, type ParameterRange,
  type EnvironmentSettings, type ObjectKind, type PathTracingSettings, type Result, type SceneSource, type SourceLocation, type Vec3 } from './types.js';

const aliases: Record<string, string> = {
  s: 'select', m: 'translate', mv: 'translate', cam: 'camera', l: 'light',
  zNear: 'znear', zFar: 'zfar', reg: 'register', reference: 'ref', disp: 'display',
};
const primitives = new Set(['cube', 'grid', 'sphere', 'ellipse', 'ellipseFace', 'circle', 'circleFace', 'ring']);
const prefixes = { geo: 'geo', curve: 'curve', null: 'null', camera: 'cam', light: 'light', beam: 'beam', channel: 'ch' };
const deferred = new Set(['parent', 'expr', 'register', 'ref', 'path', 'lookat', 'children', 'connect', 'set', 'range']);

type Node = SceneObject | Channel;
type Selection = Node | ExtensionNode;
const isChannel = (node: Selection): node is Channel => 'ports' in node;
const isObject = (node: Selection): node is SceneObject => 'authored' in node;
const isExtension = (node: Selection): node is ExtensionNode => 'definition' in node;
const isBuiltInPath = (path: string) => /^\/(?:obj|ch)\//.test(path);
const commandOf = (text: string) => Object.hasOwn(aliases, text) ? aliases[text] : text;
const location = ({ file, line }: SourceLocation): SourceLocation => ({ file, line });
const ownerOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const memberOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const prop = (name: string, value: string | number | object): GraphProp =>
  ({ name, type: typeof value as GraphProp['type'], value });

function range(args: string[], at: number, source: SourceLocation): ActiveRange {
  const start = args[at] === undefined ? 0 : readFrame(args[at], source);
  const end = args[at + 1] === undefined ? Infinity : readFrame(args[at + 1], source);
  if (start > end) fail('invalid-range', 'Range ends before it starts', source);
  return { start, end, source };
}

function addBinding<T extends ActiveRange>(bindings: T[], binding: T, target: string): void {
  if (bindings.some(b => b.start <= binding.end && binding.start <= b.end)) {
    fail('overlapping-drivers', 'Overlapping drivers for ' + target, binding.source);
  }
  bindings.push(binding);
}

function coversTimeline(bindings: ActiveRange[]): boolean {
  let next = 0;
  for (const binding of [...bindings].sort((a, b) => a.start - b.start)) {
    if (binding.start > next) return false;
    if (binding.end === Infinity) return true;
    next = binding.end + 1;
  }
  return false;
}

function normalizePath(text: string, owner: string, source: SourceLocation): string {
  const parts = text.startsWith('/') ? [] : owner.slice(1).split('/');
  for (const segment of (text.startsWith('/') ? text.slice(1) : text).split('/')) {
    if (segment === '.') continue;
    if (segment === '..' && parts.length) parts.pop();
    else if (validSegment(segment)) parts.push(segment);
    else fail('invalid-path', 'Invalid path: ' + text, source);
  }
  return '/' + parts.join('/');
}

function resolveScenePath(file: string, from = ''): string {
  const url = /^[a-z][a-z\d+.-]*:\/\//i;
  if (url.test(file)) return new URL(file).href;
  if (url.test(from)) return new URL(file, from).href;
  file = file.replaceAll('\\', '/');
  from = from.replaceAll('\\', '/');
  const path = /^(?:[a-z]:)?\//i.test(file) ? file : from.slice(0, from.lastIndexOf('/') + 1) + file;
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && parts.at(-1) !== '..' && parts.length) parts.pop();
    else if (part !== '..' || !path.startsWith('/')) parts.push(part);
  }
  return (path.startsWith('/') ? '/' : '') + parts.join('/');
}

function rebaseTextureAsset(asset: string, from: string, root: string): string {
  if (!asset || /^(?:[a-z][a-z\d+.-]*:|[\\/])/i.test(asset)) return asset;
  const target = resolveScenePath(asset, from);
  const base = resolveScenePath(root);
  const volume = (path: string) => /^(?:[a-z]:)?\//i.exec(path)?.[0];
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(target) || volume(target) !== volume(base)) return target;
  const directories = base.split('/').slice(0, -1);
  const path = target.split('/');
  while (directories.length && path.length > 1 && directories[0] === path[0]) { directories.shift(); path.shift(); }
  return [...directories.map(() => '..'), ...path].join('/');
}

function rebaseTexture(args: string[], from: string, root: string): string[] {
  if (args[0] === 'repeat') return args;
  const index = args[0] === 'normal' || args[0] === 'roughness' ? 1 : 0;
  const asset = args[index];
  if (!asset || asset === 'none') return args;
  const result = [...args];
  result[index] = rebaseTextureAsset(asset, from, root);
  return result;
}

class ExpansionError extends Error {
  constructor(readonly diagnostics: Diagnostic[]) { super('Scene expansion failed'); }
}

export function compileScene(source: SceneSource, options: CompileOptions = {}): Result<CompiledScene> {
  try {
    const fps = options.fps ?? 30;
    const { frameCount } = options;
    if (!Number.isFinite(fps) || fps <= 0) fail('invalid-fps', 'FPS must be finite and positive');
    if (frameCount !== undefined && (!Number.isSafeInteger(frameCount) || frameCount < 0)) {
      fail('invalid-frame-count', 'Frame count must be a nonnegative safe integer');
    }
    const decoder = new TextDecoder();
    const read = (file: string) => {
      const data = options.readFile?.(file);
      return data instanceof Uint8Array ? decoder.decode(data) : data ?? null;
    };
    const active = [resolveScenePath(source.path)];
    function load(path: string, text: string, imported: boolean): CompiledScene {
      const expanded = expand(path, {
        readFile: file => file === path ? text : read(file),
        expandDirectives: true,
        reservedCommands: ['expr', 'parent', 'range'],
        preserveText: true,
      });
      if (expanded.problems.length) throw new ExpansionError(expanded.problems.map(problem => ({
        code: 'expansion', message: problem.message, source: location(problem),
      })));
      return compile(expanded.lines, { file: path, line: 0 }, fps, imported ? { ...options, liveChannels: undefined } : options,
        (file, from) => {
          const target = resolveScenePath(file, from.file);
          const cycle = active.indexOf(target);
          if (cycle !== -1) fail('import-cycle', 'Scene import cycle', from, [...active.slice(cycle), target]);
          const contents = read(target);
          if (contents === null) fail('missing-import', 'Cannot read imported scene: ' + target, from);
          active.push(target);
          try { return load(target, contents, true); } finally { active.pop(); }
        }, imported ? source.path : undefined);
    }
    return { value: load(source.path, source.text, false) };
  } catch (error) {
    if (error instanceof EvaluationError) return { diagnostics: [error.diagnostic] };
    if (error instanceof ExpansionError) return { diagnostics: error.diagnostics };
    throw error;
  }
}

function compile(
  lines: ExpandedLine[], root: SourceLocation, fps: number, options: CompileOptions,
  loadImport: (file: string, from: SourceLocation) => CompiledScene, hostPath?: string,
): CompiledScene {
  const registry = createContextRegistry(options.contexts);
  const extensions = new Extensions(registry);
  const objects: SceneObject[] = [];
  const channels: Channel[] = [];
  const objNames = new Map<string, SceneObject>();
  const chNames = new Map<string, Channel>();
  const counters = new Map<string, number>();
  const drivers = new Map<string, Driver[]>();
  const events: Event[] = [];
  const aliasesUsed = new Set<string>();
  const ranges: Record<string, ParameterRange> = Object.create(null);
  const inputs = new Map<string, Set<string>>();
  const offTimeRefs: { path: string; source: SourceLocation }[] = [];
  const contextWires: ContextWire[] = [];
  const pending: { command: string; args: string[]; source: SourceLocation; current: Selection; text: string }[] = [];
  const timed: ({ frame: number; source: SourceLocation } & (
    { selection: SceneObject } | { command: string; args: string[]; objectCount: number }
  ))[] = [];
  let nextId = 0;

  for (const [name, portNames] of Object.entries(options.liveChannels ?? {})) {
    if (!validSegment(name)) fail('invalid-live-channel', 'Invalid live channel name: ' + name, root);
    if (!Array.isArray(portNames) || !portNames.length) {
      fail('invalid-live-channel', 'Live channel must declare at least one port: ' + name, root);
    }
    const ports = new Map<string, ChannelPort>();
    for (const portName of portNames) {
      if (typeof portName !== 'string' || !validSegment(portName)) {
        fail('invalid-live-channel', 'Invalid live channel port name: ' + String(portName), root);
      }
      if (ports.has(portName)) {
        fail('invalid-live-channel', 'Duplicate live channel port: /ch/' + name + '/' + portName, root);
      }
      ports.set(portName, { live: true, source: root });
    }
    const channel: Channel = { id: nextId++, name, source: root, live: true, ports };
    channels.push(channel);
    chNames.set(name, channel);
  }

  function nextName(type: keyof typeof prefixes, names: ReadonlyMap<string, Node>): string {
    let n = counters.get(type) ?? 0;
    let name: string;
    do name = prefixes[type] + ++n; while (names.has(name) || aliasesUsed.has(name));
    counters.set(type, n);
    return name;
  }

  function addObject(kind: ObjectKind, source: SourceLocation, name = nextName(kind, objNames)): SceneObject {
    const object: SceneObject = { id: nextId++, name, kind, source,
      authored: defaults(kind), pathBindings: [], aimBindings: [] };
    objects.push(object);
    objNames.set(name, object);
    return object;
  }

  function lookup(name: string, context: 'obj' | 'ch' | 'either', source: SourceLocation): Node {
    const object = context === 'ch' || name.startsWith('/ch/') ? undefined : objNames.get(name.replace(/^\/obj\//, ''));
    const channel = context === 'obj' || name.startsWith('/obj/') ? undefined : chNames.get(name.replace(/^\/ch\//, ''));
    if (object && channel) fail('ambiguous-name', 'Ambiguous name: ' + name, source);
    const node = object ?? channel;
    if (!node) fail('missing-target', 'Unknown ' + (context === 'either' ? 'node' : context === 'obj' ? 'object' : 'channel') + ': ' + name, source);
    return node;
  }

  const getObject = (name: string, source: SourceLocation) => lookup(name, 'obj', source) as SceneObject;
  const channelOutput = (path: string, source: SourceLocation): string => {
    if (!path.startsWith('/ch/') || !path.slice(4).split('/').every(validSegment)) {
      fail('invalid-path', 'Expected a channel output path: ' + path, source);
    }
    const node = chNames.get(path.slice(4));
    if (node && (node.ports.size !== 1 || !node.ports.has('value'))) {
      fail('ambiguous-channel', 'Channel shorthand requires a sole value port: ' + path, source);
    }
    if (node) return path + '/value';
    const owner = lookup(path.includes('/', 4) ? ownerOf(path) : path, 'ch', source) as Channel;
    if (!owner.ports.has(memberOf(path))) fail('missing-target', 'Unknown channel port: ' + path, source);
    return path;
  };
  const channelInput = (path: string, source: SourceLocation): string => {
    if (!path.endsWith('/input/value') || chNames.has(ownerOf(path).slice(4))) return channelOutput(path, source);
    const owner = path.slice(0, -'/input/value'.length);
    if (!chNames.get(owner.slice(4))?.operator) fail('missing-target', 'Unknown operator input: ' + path, source);
    return channelOutput(owner + '/value', source);
  };
  const isRamp = (output: string) => !!chNames.get(ownerOf(output).slice(4))?.ramp;
  const scalar = (node: SceneObject, param: string, source: SourceLocation): string => {
    if (!Object.hasOwn(node.authored.parameters, param)) {
      fail('unsupported-parameter', 'Unsupported parameter: ' + objectPath(node) + '/' + param, source);
    }
    return objectPath(node) + '/' + param;
  };
  const objectScalar = (path: string, source: SourceLocation): string => {
    const owner = ownerOf(path), param = memberOf(path);
    if (!owner.startsWith('/obj/') || !param) fail('invalid-path', 'Expected an object parameter path: ' + path, source);
    return scalar(getObject(owner, source), param, source);
  };

  const extensionAddress = (path: string, source: SourceLocation) => {
    if (!path?.startsWith('/')) fail('invalid-path', 'Expected an absolute path: ' + path, source);
    return normalizePath(path, '/', source);
  };
  const extensionSource = (address: string, source: SourceLocation): ExtensionSource => {
    if (extensions.nodes.has(ownerOf(address))) return extensions.output(address, source);
    if (address.startsWith('/ch/')) {
      const path = channelOutput(address, source);
      return { address: path, path, type: 'number', port: 'value', stage: 'ch' };
    }
    if (address.startsWith('/obj/')) {
      const owner = ownerOf(address), member = memberOf(address);
      if (!owner.startsWith('/obj/') || !member) fail('invalid-path', 'Expected an object output path: ' + address, source);
      const object = getObject(owner, source);
      if (member === 'worldMatrix' || member === 'localMatrix' || member === 'snapshot') {
        return { address, path: worldStep(object), port: member === 'worldMatrix' ? 'value' : member,
          type: member === 'snapshot' ? 'object' : 'matrix4', stage: 'obj' };
      }
      const path = scalar(object, member, source);
      return { address: path, path, type: 'number', port: 'value', stage: 'obj' };
    }
    return extensions.output(address, source);
  };

  let current: Selection = addObject('camera', root, 'Cam0');
  let viewCamera: SceneObject | undefined;
  let backgroundColor: Vec3 | undefined;
  let display: 'none' | undefined;
  let transform: NonNullable<CompiledScene['view']>['transform'];
  let worldUsed = false, latlonUsed = false, sky = true, sun = true, timescale = 1;
  let skyLighting: boolean | undefined;
  let skyLightIntensity: number | undefined, sunIntensity: number | undefined;
  let environmentMode: { kind: 'hdr'; asset: string } | { kind: 'nishita' } | undefined;
  let environmentIntensity = 1, environmentRotation = 0;
  const nishita = { elevation: 30, altitude: 0, air: 1, dust: 1, ozone: 1 };
  let environmentGround: Vec3 | undefined;
  let pathTracing: PathTracingSettings | undefined;
  let haze: { density: number; color: Vec3; anisotropy: number; height: number } | undefined;
  let ambientOcclusion: { enabled: boolean; radius: number; strength: number } | undefined;
  let origin: GeoOrigin | undefined, datetime: string | undefined, timezone: string | undefined;
  const lowerLatLon = (command: string, args: string[], source: SourceLocation): [string, string[]] => {
    if (command !== 'latlon') return [command, args];
    checkArity(command, args, [2, 3], source);
    if (!origin) fail('world-origin-required', 'latlon requires a preceding world origin', source);
    const [lat, lon, elevation = origin.elevation] = args.map(value => readNumber(value, source));
    checkOrigin({ lat, lon, elevation }, source);
    latlonUsed = true;
    return ['position', geodeticToScene(origin, lat, lon, elevation).map(String)];
  };
  let curve: { object: SceneObject; points: Vec3[] } | undefined;
  for (const line of lines) {
    const [word, ...args] = line.words;
    const command = commandOf(word);
    const source = location(line);
    const numbers = (args: string[]) => args.map(value => readNumber(value, source));
    if (curve && (word === 'point' || word === 'vertex' || word === 'v' || /^[+\-.\d]/.test(word))) {
      const values = /^[+\-.\d]/.test(word) ? line.words : args;
      checkArity('curve vertex', values, [3], source);
      const [x, y, z] = numbers(values);
      curve.points.push([x, y, z]);
    } else if (curve && command !== 'end') {
      fail('invalid-curve', 'Expected a curve vertex or end', source);
    } else if (command === 'import') {
      // Thanks to Julia for requesting namespaced scene imports.
      const [file, , name] = args;
      if (aliasesUsed.has(name) || objNames.has(name) || chNames.has(name) ||
          [...extensions.nodes.keys()].some(path => path.split('/')[2] === name)) {
        fail('duplicate-name', 'Name is already used: ' + name, source);
      }
      const scene = loadImport(file, source);
      const plan = plans.get(scene);
      aliasesUsed.add(name);
      const mount = addObject('null', source, name);
      mount.importRoot = true;
      const qualify = (path: string) => path.replace(/^(\/[^/]+\/)/, (_, context) => context + name + '/');
      const mounted = cloneSubgraph(plan, scene.ranges ?? {}, qualify, () => nextId++, mount);
      for (const object of mounted.objects) { objects.push(object); objNames.set(object.name, object); }
      for (const channel of mounted.channels) { channels.push(channel); chNames.set(channel.name, channel); }
      for (const node of mounted.nodes) extensions.nodes.set(node.path, node);
      for (const [path, bindings] of mounted.drivers) drivers.set(path, bindings);
      for (const [path, deps] of mounted.inputs) inputs.set(path, deps);
      for (const [path, range] of mounted.ranges) ranges[path] = range;
      for (const ref of plan.offTimeRefs ?? []) offTimeRefs.push({ ...ref, path: qualify(ref.path) });
      contextWires.push(...mounted.contextWires);
      events.push(...mounted.events);
      current = mount;
    } else if (command === 'node') {
      checkArity(command, args, [2], source);
      const path = extensionAddress(args[0], source);
      if (path.split('/').length === 3 && aliasesUsed.has(memberOf(path))) {
        fail('duplicate-name', 'Name is already used: ' + path, source);
      }
      const definition = path.startsWith('/ch/') ? channelOperators.find(operator => operator.type === args[1]) : undefined;
      if (path.startsWith('/ch/') && (args[1] === 'ch:ramp' || definition)) {
        const [, , name, ...extra] = path.split('/');
        if (!validSegment(name) || extra.length) fail('invalid-path', 'Expected a channel node path: ' + path, source);
        if (chNames.has(name)) fail('duplicate-name', 'Name is already used: ' + path, source);
        const channel: Channel = { id: nextId++, name, source, ports: new Map([['value', { source }]]) };
        if (definition) channel.operator = { definition, props: Object.assign(Object.create(null),
          Object.fromEntries(definition.props.flatMap(p => p.default === undefined ? [] : [[p.name, p.default]]))) };
        else channel.ramp = [];
        chNames.set(name, channel);
        channels.push(channel);
        current = channel;
      } else current = extensions.add(path, args[1], source);
    } else if (command === 'begin') {
      checkArity(command, args, [0, 1], source);
      if (args.length && args[0] !== 'draw') fail('invalid-curve', 'Only authored curve vertices are supported', source);
      current = addObject('curve', source);
      curve = { object: current, points: [] };
    } else if (command === 'end') {
      checkArity(command, args, [0], source);
      if (!curve) fail('invalid-curve', 'end without begin', source);
      curve.object.geometry = { primitive: 'curve', args: [], vertices: curve.points };
      curve = undefined;
    } else if (command === 'add' && args[0] !== 'channel') {
      const [type, ...params] = args;
      const architecture = isArchitecturalPrimitive(type);
      const kind = type === 'cam' ? 'camera' : architecture || primitives.has(type) ? 'geo' : type as ObjectKind;
      if (!['geo', 'null', 'curve', 'light', 'camera', 'beam'].includes(kind)) fail('invalid-object-kind', 'Unknown object type: ' + type, source);
      const limits = architecture ? [0, 1, 2, 3, 4] : { cube: [0], grid: [0, 1, 2, 3, 4, 5], sphere: [0, 1, 2, 3] }[type];
      if (limits || !primitives.has(type)) checkArity(command, params, limits ?? [0], source);
      const values = numbers(params);
      current = addObject(kind, source);
      if (architecture) {
        const dimensions = Object.values(architecturalDefaults[type]).map((fallback, i) => values[i] ?? fallback);
        current.geometry = architecturalGeometry(type, dimensions, 'add ' + type, source);
      } else if (primitives.has(type)) current.geometry = { primitive: type, args: values };
      else if (kind === 'curve') current.geometry = { primitive: 'curve', args: [], vertices: [] };
    } else if (command === 'load' || command === 'add') {
      checkArity(command, args, command === 'load' ? [2] : [1], source);
      if (args[0] !== 'channel') fail('invalid-operands', 'Expected load channel FILE', source);
      const asset = args[1];
      const file = hostPath !== undefined && asset ? resolveScenePath(asset, root.file) : asset;
      const data = command === 'load' ? loadTable(file, options.readFile?.(file) ?? null, source)
        : { ports: new Map([['value', { source }]]) };
      const channel: Channel = { id: nextId++, name: nextName('channel', chNames), source, ...data };
      channels.push(channel);
      chNames.set(channel.name, channel);
      current = channel;
    } else if (command === 'select') {
      checkArity(command, args, [1], source);
      const address = args[0].startsWith('/') && !isBuiltInPath(args[0]) ? extensionAddress(args[0], source) : args[0];
      current = extensions.nodes.get(address) ?? lookup(args[0], 'either', source);
    } else if (command === 'name') {
      checkArity(command, args, [1], source);
      const [name] = args;
      if (!validSegment(name)) fail('invalid-name', 'Invalid name: ' + name, source);
      if (isExtension(current)) fail('invalid-subject', 'name requires an object or channel', source);
      if (aliasesUsed.has(current.name.split('/')[0])) fail('invalid-subject', 'Cannot rename an imported node', source);
      if (aliasesUsed.has(name)) fail('duplicate-name', 'Name is already used: ' + name, source);
      if (isChannel(current)) rename(chNames, current, name, source);
      else rename(objNames, current, name, source);
    } else if (command === 'view') {
      if (args[0] === 'camera' || args[0] === 'cam') {
        checkArity(command, args, [2], source);
        const camera = getObject(args[1], source);
        if (camera.kind !== 'camera') fail('invalid-target', 'Expected a camera: ' + args[1], source);
        viewCamera = camera;
      } else if (args[0] === 'bgcolor') {
        checkArity(command, args, [4], source);
        const [r, g, b] = numbers(args.slice(1));
        backgroundColor = [r, g, b];
      } else if (args[0] === 'transform') {
        checkArity(command, args, [2], source);
        if (args[1] !== 'standard' && args[1] !== 'agx') fail('invalid-operands', 'Expected view transform standard|agx', source);
        transform = args[1];
      } else fail('invalid-operands', 'Expected view camera NAME, view bgcolor R G B or view transform standard|agx', source);
    } else if (command === 'world') {
      const [key, ...values] = args;
      if (key === 'origin') {
        checkArity(command, args, [3, 4], source);
        const [lat, lon, elevation = 0] = numbers(values);
        const next = { lat, lon, elevation };
        checkOrigin(next, source);
        if (latlonUsed && origin && (origin.lat !== lat || origin.lon !== lon || origin.elevation !== elevation)) {
          fail('world-origin-moved', 'world origin cannot change after latlon', source);
        }
        origin = next;
      } else if (key === 'datetime') {
        checkArity(command, args, [2], source);
        parseDatetime(values[0], source);
        datetime = values[0];
      } else if (key === 'timezone' || key === 'tz') {
        checkArity(command, args, [2], source);
        checkTimezone(values[0], source);
        timezone = values[0];
      } else if (key === 'timescale') {
        checkArity(command, args, [2], source);
        [timescale] = numbers(values);
      } else if (key === 'haze') {
        const [field] = values;
        const next = haze ?? { density: 0, color: [1, 1, 1] as Vec3, anisotropy: 0.7, height: 0 };
        if (field === 'color') {
          checkArity(command, args, [5], source);
          const color = numbers(values.slice(1)) as unknown as Vec3;
          if (!color.every(v => v >= 0)) fail('invalid-operands', 'world haze color must be >= 0', source);
          haze = { ...next, color };
        } else if (field === 'density' || field === 'anisotropy' || field === 'height') {
          checkArity(command, args, [3], source);
          const [value] = numbers(values.slice(1));
          const ok = field === 'anisotropy' ? value > -1 && value < 1 : value >= 0;
          if (!ok) fail('invalid-operands', field === 'anisotropy' ? 'world haze anisotropy must be in (-1, 1)' : 'world haze ' + field + ' must be >= 0', source);
          haze = { ...next, [field]: value };
        } else fail('invalid-operands', 'Expected world haze density|anisotropy|height N or world haze color R G B', source);
      } else if (key === 'environment') {
        const [field, raw] = values;
        if (field === 'hdr') {
          checkArity(command, args, [3], source);
          const next = { kind: 'hdr', asset: raw } as const;
          checkEnvironment({ ...next, intensity: 1, rotation: 0 }, source);
          environmentMode = next;
        } else if (field === 'nishita' || field === 'off') {
          checkArity(command, args, [2], source);
          environmentMode = field === 'off' ? undefined : { kind: 'nishita' };
        } else if (field === 'ground') {
          checkArity(command, args, [5], source);
          const [r, g, b] = numbers(values.slice(1));
          environmentGround = [r, g, b];
          checkEnvironment({ kind: 'nishita', ...nishita, intensity: environmentIntensity, rotation: environmentRotation,
            ground: environmentGround }, source);
        } else if (field === 'rotation' || field === 'intensity' || Object.hasOwn(nishita, field)) {
          checkArity(command, args, [3], source);
          const value = readNumber(raw, source);
          if (field === 'rotation') environmentRotation = value;
          else if (field === 'intensity') environmentIntensity = value;
          else nishita[field as keyof typeof nishita] = value;
          checkEnvironment({ kind: 'nishita', ...nishita, intensity: environmentIntensity, rotation: environmentRotation }, source);
        } else fail('invalid-operands', 'Expected world environment hdr ASSET, nishita, off or an environment setting', source);
      } else if (key === 'sky' && values[0] === 'lighting') {
        checkArity(command, args, [3], source);
        if (values[1] !== 'on' && values[1] !== 'off') fail('invalid-operands', 'Expected world sky lighting on|off', source);
        skyLighting = values[1] === 'on';
      } else if ((key === 'sky' || key === 'sun') && values[0] === 'intensity') {
        checkArity(command, args, [3], source);
        const [value] = numbers(values.slice(1));
        if (!(value >= 0)) fail('invalid-operands', 'world ' + key + ' intensity must be >= 0', source);
        if (key === 'sky') skyLightIntensity = value;
        else sunIntensity = value;
      } else if (key === 'sky' || key === 'sun') {
        checkArity(command, args, [2], source);
        if (values[0] !== 'on' && values[0] !== 'off') fail('invalid-operands', 'Expected world ' + key + ' on|off or world ' + key + ' intensity N', source);
        if (key === 'sky') sky = values[0] === 'on';
        else sun = values[0] === 'on';
      } else fail('invalid-operands', 'Expected world origin, datetime, timezone, timescale, sky, environment, sun or haze', source);
      worldUsed = true;
    } else if (command === 'pathtrace') {
      checkArity(command, args, [3], source);
      const [group, field, raw] = args;
      const fields = group === 'bounces' ? bounceFields : group === 'clamp' ? clampFields : undefined;
      if (!fields || !Object.hasOwn(fields, field)) fail('invalid-operands', 'Expected pathtrace bounces TYPE N or pathtrace clamp direct|indirect N', source);
      pathTracing = { ...pathTracing, [fields[field as keyof typeof fields]]: readNumber(raw, source) };
      checkPathTracing(pathTracing, source);
    } else if (command === 'ao') {
      const [key] = args;
      const next = ambientOcclusion ?? { enabled: false, radius: 1, strength: 1 };
      if (key === 'on' || key === 'off') {
        checkArity(command, args, [1], source);
        ambientOcclusion = { ...next, enabled: key === 'on' };
      } else if (key === 'radius' || key === 'strength') {
        checkArity(command, args, [2], source);
        const [value] = numbers(args.slice(1));
        if (key === 'radius' ? !(value > 0) : !(value >= 0 && value <= 1)) fail('invalid-operands', 'ao ' + key + ' out of range: ' + args[1], source);
        ambientOcclusion = { ...next, [key]: value };
      } else fail('invalid-operands', 'Expected ao on|off, ao radius N or ao strength N', source);
    } else if (command === 'display') {
      checkArity(command, args, [1], source);
      if (args[0] !== 'none') fail('invalid-operands', 'Expected display none', source);
      display = 'none';
    } else if (command === 'at') {
      if (args.length < 2) fail('invalid-operands', 'Expected at FRAME COMMAND', source);
      const [frameText, eventCommand, ...values] = args;
      const frame = readFrame(frameText, source);
      const inner = commandOf(eventCommand);
      const last = values[values.length - 1];
      if (((editCommands.has(inner) && inner !== 'tag') || (inner === 'select' && values.length > 1)) && boundaryMode(last)) {
        fail('invalid-operands', `at ${frameText}: '${last}' is a channel extend mode; timed property edits already persist until changed`, source);
      }
      if (inner === 'select') {
        checkArity('select', values, [1], source);
        const selection = lookup(values[0], 'either', source);
        if (isChannel(selection)) {
          fail('event-missing-target', 'Object is not available at the event source: ' + values[0], source);
        }
        timed.push({ frame, source, selection });
      } else {
        const [lowered, loweredArgs] = lowerLatLon(inner, values, source);
        const args = hostPath !== undefined && lowered === 'texture' ? rebaseTexture(loweredArgs, source.file, hostPath) : loweredArgs;
        timed.push({ frame, source, command: lowered === inner ? eventCommand : lowered, args, objectCount: nextId });
      }
    } else if (command === 'camera' && args[0] === 'follow') {
      pending.push({ command: 'camera-follow', args: args.slice(1), source, current, text: line.text });
    } else if (deferred.has(command)) {
      pending.push({ command, args, source, current, text: line.text });
    } else if (editCommands.has(command)) {
      if (!isObject(current)) fail('invalid-subject', command + ' requires an object', source);
      const [lowered, loweredArgs] = lowerLatLon(command, args, source);
      const props = hostPath !== undefined && lowered === 'texture' ? rebaseTexture(loweredArgs, source.file, hostPath) : loweredArgs;
      propertyEdit(lowered, props, current, source)(current.authored);
    } else fail('unsupported-command', 'Unsupported scene command: ' + word, source);
  }
  if (curve) fail('invalid-curve', 'Curve is missing end', curve.object.source);

  for (const { command, args, source } of pending) {
    if (command !== 'parent') continue;
    checkArity(command, args, [2], source);
    const child = getObject(args[0], source);
    child.parent = args[1] === '/obj' ? undefined : getObject(args[1], source);
  }

  const expressionPorts = new Map<string, { node: Channel; name: string; port: ChannelPort }>();
  for (const channel of channels) {
    for (const [name, port] of channel.ports) expressionPorts.set(channelPath(channel) + '/' + name, { node: channel, name, port });
  }
  const depend = (path: string, on: string) => {
    if (!inputs.has(path)) inputs.set(path, new Set());
    inputs.get(path).add(on);
  };
  const bind = (text: string, path: string, source: SourceLocation) =>
    bindExpression(parseExpression(text, source), (ref, name) => {
      const address = normalizePath(ref, path.slice(0, path.lastIndexOf('/')), source);
      if (name === 'chramp' && !address.startsWith('/ch/')) fail('invalid-ramp', 'chramp requires a ch:ramp node: ' + address, source);
      const targetStage = path.startsWith('/ch/') ? 'ch' : 'obj';
      const reject = (code: string, message: string) => fail(code, message, source);
      if (!isBuiltInPath(address)) {
        if (!registry.get(address.split('/')[1])) {
          fail('invalid-path', 'Expected an object parameter path: ' + address, source);
        }
        const from = extensionSource(address, source);
        validateExpressionSource(targetStage, from, name, false, reject);
        if (!contextWires.some(wire => wire.to === path && wire.from.address === from.address)) {
          contextWires.push({ to: path, input: from.address, from });
        }
        return from.address;
      }
      const stage = address.startsWith('/ch/') ? 'ch' : 'obj';
      const channel = stage === 'ch' && channelOutput(address, source);
      validateExpressionSource(targetStage, { stage, address, type: 'number' }, name, !!channel && isRamp(channel), reject);
      const input = channel || objectScalar(address, source);
      if (name === 'chf' || name === 'cht') offTimeRefs.push({ path: input, source });
      depend(path, input);
      return input;
    });
  const driveScalar = (path: string, expression: ReturnType<typeof parseExpression>, source: SourceLocation) => {
    if (path.startsWith('/ch/')) {
      const { node, port } = expressionPorts.get(path);
      if (node.ramp || port.samples || port.expression || port.live) fail('overlapping-drivers', 'Channel already has a driver: ' + path, source);
      port.expression = expression;
      port.source = source;
    } else addDriver(path, { kind: 'expr', expression, ...range([], 0, source) });
  };

  for (const { command, args, source, current, text: lineText } of pending) {
    if (command === 'parent') continue;
    const numberAt = (i: number, fallback: number) => args[i] === undefined ? fallback : readNumber(args[i], source);
    if (command === 'range') {
      checkArity(command, args, [3, 4], source);
      const address = extensionAddress(args[0], source);
      let path: string;
      if (address.startsWith('/ch/')) {
        if (address.endsWith('/input/value') && chNames.get(address.slice(4, -'/input/value'.length))?.operator) {
          path = address;
        } else path = channelOutput(address, source);
      } else if (address.startsWith('/obj/') && !extensions.nodes.has(ownerOf(address))) path = objectScalar(address, source);
      else path = extensions.numericPort(address, source);
      const min = readNumber(args[1], source), max = readNumber(args[2], source);
      const mode = args[3] ?? 'clamp';
      if (min > max || (mode !== 'clamp' && mode !== 'error')) {
        fail('invalid-range', 'Expected MIN <= MAX and mode clamp or error', source);
      }
      if (ranges[path]) fail('overlapping-ranges', 'Range already declared for ' + path, source);
      ranges[path] = { min, max, mode, source };
    } else if (command === 'set') {
      const [target] = args;
      if (!target) fail('invalid-operands', 'Expected set KEY VALUE', source);
      if (!target.startsWith('/') && !isExtension(current) && !isChannel(current)) {
        fail('invalid-subject', 'set requires a context node', source);
      }
      const address = target.startsWith('/') ? extensionAddress(target, source)
        : (isChannel(current) ? channelPath(current) : (current as ExtensionNode).path) + '/' + target;
      if (address.startsWith('/ch/')) {
        const key = memberOf(address);
        const node = chNames.get(ownerOf(address).slice(4));
        if (!node) fail('unknown-extension-prop', 'Unknown prop: ' + address, source);
        if (key === 'extend' || key === 'boundary') {
          checkArity(command, args, [2], source);
          const mode = args[1];
          if (node.live || !boundaryMode(mode) || (!node.table && cyclic(mode) && options.frameCount === undefined)) {
            fail('invalid-channel-extend', 'Invalid extend mode for ' + address, source);
          }
          if (node.table) node.table.boundary = mode;
          else node.extend = mode;
        } else if (node.ramp && key === 'stops') {
          node.ramp = rampStops(jsonProp(lineText, () => fail('invalid-ramp', 'Expected JSON ramp stops', source)), source);
        } else {
          const spec = node.operator?.definition.props.find(p => p.name === key);
          if (!spec) fail('unknown-extension-prop', 'Unknown prop: ' + address, source);
          checkArity(command, args, [2], source);
          node.operator.props[key] = spec.type === 'number' ? readNumber(args[1], source) : args[1];
        }
      } else extensions.property(address, args.slice(1), lineText, source, (type, key, value) => {
        const destination = hostPath ?? (type.startsWith('img:') && source.file !== root.file ? root.file : undefined);
        return destination === undefined ? value :
          mapContextAssetProp(type, key, value, asset => rebaseTextureAsset(asset, source.file, destination));
      });
    } else if (command === 'connect') {
      checkArity(command, args, [2], source);
      const to = extensionAddress(args[1], source);
      const from = extensionSource(extensionAddress(args[0], source), source);
      const reject = (code: string, message: string) => fail(code, message, source);
      if (isBuiltInPath(to) && !extensions.nodes.has(ownerOf(to))) {
        if (from.stage === 'audio' || from.stage === 'ch') {
          if (from.type !== 'number') fail('extension-port-type', 'Expected a numeric output at ' + from.address, source);
          const path = to.startsWith('/ch/') ? channelInput(to, source) : objectScalar(to, source);
          const operator = expressionPorts.get(path)?.node.operator;
          validateScalarConnectionSource(to, !!operator, from, reject);
          driveScalar(path, { kind: 'reference', name: 'ch', path: from.address }, source);
          if (from.stage === 'ch') depend(path, from.path);
          contextWires.push({ to: path, input: operator ? 'value' : from.address, from });
          continue;
        }
        const owner = ownerOf(to), input = memberOf(to);
        if (!owner.startsWith('/obj/') || (input !== 'geometry' && input !== 'points') || from.stage !== 'geo') {
          fail('extension-stage', 'connect cannot drive this built-in input: ' + to, source);
        }
        const object = getObject(owner, source);
        if (input === 'points') {
          if (object.kind !== 'light') fail('invalid-subject', 'A points connection requires a light object', source);
          validateGeometrySource(to, from, reject);
          if (object.lightPointsSource) fail('overlapping-drivers', 'Points already assigned: ' + to, source);
          object.lightPointsSource = from.address;
        } else {
          if (object.kind !== 'geo') fail('invalid-subject', 'A geometry connection requires a geometry object', source);
          validateGeometrySource(to, from, reject);
          if (object.geometry || object.geometrySource) fail('overlapping-drivers', 'Geometry already assigned: ' + to, source);
          object.geometrySource = from.address;
        }
        contextWires.push({ to: worldStep(object), input, from });
      } else extensions.input(to, from.type, { kind: 'wire', from }, source);
    } else if (command === 'expr') {
      checkArity(command, args, [2], source);
      const [target, text] = args;
      if (!target.startsWith('/')) fail('invalid-path', 'Expression targets must be absolute', source);
      const address = normalizePath(target, '/', source);
      if (extensions.nodes.has(ownerOf(address)) ||
          (!isBuiltInPath(address) && (registry.get(address.split('/')[1]) || options.contexts?.length))) {
        const references = new Map<string, ExtensionSource>();
        const owner = address.slice(0, address.lastIndexOf('/'));
        const expression = bindExpression(parseExpression(text, source), (ref, name) => {
          const address = normalizePath(ref, owner, source);
          if (name === 'chramp' && !address.startsWith('/ch/')) channelOutput(address, source);
          const from = extensionSource(address, source);
          validateExpressionSource('extension', { ...from, address: name === 'chramp' ? address : from.address },
            name, from.stage === 'ch' && isRamp(from.address),
            (code, message) => fail(code, message, source));
          if (name === 'chf' || name === 'cht') offTimeRefs.push({ path: from.address, source });
          references.set(from.address, from);
          return from.address;
        });
        extensions.input(address, 'number', { kind: 'expr', expression, references: [...references.values()], source }, source);
        continue;
      }
      const path = address.startsWith('/ch/') ? channelInput(address, source) : objectScalar(address, source);
      driveScalar(path, bind(text, path, source), source);
    } else if (command === 'register' || command === 'ref') {
      const register = command === 'register';
      const end = register ? 3 : 4;
      checkArity(command, args, [end, end + 1, end + 2, end + 3, end + 4, end + 6], source);
      const targetIndex = register ? 0 : 2;
      const path = scalar(getObject(args[targetIndex], source), args[targetIndex + 1], source);
      if (register && !/^(?:[tr][xyz]|(?:diff|spec|amb)[rgba]|shine|roughness|metalness|transmission|ior)$/.test(args[1])) {
        fail('unsupported-parameter', 'register cannot write ' + path, source);
      }
      const input = register ? channelOutput(args[2].startsWith('/') ? args[2] : '/ch/' + args[2], source)
        : scalar(getObject(args[0], source), args[1], source);
      const common = { input, scale: numberAt(end + 1, 1), offset: numberAt(end + 2, 0), ...range(args, end + 4, source) };
      const freq = numberAt(end, 1);
      const shift = numberAt(end + 3, 0);
      if (register && (freq !== 1 || shift !== 0 || args[1] === 'rx' || args[1] === 'ry' || args[1] === 'rz')) {
        offTimeRefs.push({ path: input, source });
      }
      addDriver(path, register ? { kind: 'register', freq, shift, ...common } : { kind: 'ref', ...common });
      depend(path, input);
    } else if (command === 'path' || command === 'camera-follow') {
      const follow = command === 'camera-follow';
      checkArity(follow ? 'camera follow' : command, args, follow ? [3, 6] : [2, 5, 6, 7, 9], source);
      const object = getObject(args[0], source);
      const target = getObject(args[1], source);
      const vertices = target.geometry?.vertices;
      if (!vertices?.length) fail('invalid-path-curve', 'Path requires a nonempty curve', source);
      const pos = positionStep(object);
      if (follow) {
        if (object.kind !== 'camera') fail('invalid-target', 'Camera follow requires a camera: ' + args[0], source);
        if (!vertices.some(vertex => vertex.some((value, i) => value !== vertices[0][i]))) {
          fail('invalid-path-curve', 'Camera follow requires a curve with distinct vertices', source);
        }
        if (object.aimBindings.length) fail('overlapping-drivers', 'Overlapping drivers for ' + worldStep(object), source);
        addBinding(object.pathBindings, {
          curve: target, follow: true, position: bind(args[2], pos, source),
          offset: [numberAt(3, 0), numberAt(4, 0), numberAt(5, 0)], shift: 0, ...range([], 0, source),
        }, pos);
      } else addBinding(object.pathBindings, {
        curve: target, offset: [numberAt(2, 0), numberAt(3, 0), numberAt(4, 0)],
        ...(args[5] === undefined || isNumberLiteral(args[5]) ? { freq: numberAt(5, 1) }
          : { position: bind(args[5], pos, source) }),
        shift: numberAt(6, 0), ...range(args, 7, source),
      }, pos);
    } else {
      checkArity(command, args, [2, 4], source);
      const target = getObject(args[1], source);
      if (command === 'children' && (args[0] !== 'lookat' || !isObject(current))) {
        fail('invalid-subject', 'Expected children lookat TARGET with an object current', source);
      }
      const activeRange = range(args, 2, source);
      const subjects = command === 'children' ? objects.filter(object => object.parent === current) : [getObject(args[0], source)];
      for (const object of subjects) {
        if (object.pathBindings.some(binding => binding.follow)) {
          fail('overlapping-drivers', 'Overlapping drivers for ' + worldStep(object), source);
        }
        addBinding(object.aimBindings, { target, ...activeRange }, worldStep(object));
      }
    }
  }

  function addDriver(path: string, driver: Driver): void {
    const bindings = drivers.get(path) ?? [];
    addBinding(bindings, driver, path);
    drivers.set(path, bindings);
  }

  function validateState(object: SceneObject, state: SceneObject['authored'], source: SourceLocation): void {
    if (state.matrix && (object.aimBindings.length || object.pathBindings.length ||
        [...rotations, ...scales].some(p => {
          const target = objectPath(object) + '/' + p;
          return drivers.has(target) || ranges[target];
        }))) {
      fail('invalid-trs', 'Rotation and scale drivers and ranges, and constraints, require a non-sheared, nonsingular TRS matrix', source);
    }
  }
  for (const object of objects) validateState(object, object.authored, object.source);
  let selected: Selection = current;
  for (const event of timed.sort((a, b) => a.frame - b.frame)) {
    if ('selection' in event) {
      selected = event.selection;
      continue;
    }
    const { frame, args, source, objectCount } = event;
    const command = commandOf(event.command);
    if (!editCommands.has(command) || (command === 'camera' && event.args[0] === 'follow')) {
      fail('forbidden-event-command', 'at cannot execute ' + event.command, source);
    }
    if (!isObject(selected) || selected.id >= objectCount) fail('event-missing-target', 'No current object is available at the event source', source);
    const edit = propertyEdit(command, args, selected, source);
    events.push({ frame, object: selected, command, args, source, edit });
  }
  events.sort((a, b) => a.frame - b.frame);
  const state = new Map(objects.map(object => [object, copyState(object.authored)]));
  const lightChanges = new Map<SceneObject, Map<number, boolean>>();
  for (const { frame, object, command, source, edit } of events) {
    const authored = state.get(object);
    edit(authored);
    validateState(object, authored, source);
    if (object.kind === 'light' && command === 'light') {
      if (!lightChanges.has(object)) lightChanges.set(object, new Map());
      lightChanges.get(object).set(frame, ['spot', 'area'].includes(authored.light));
    }
  }
  for (const object of objects) {
    if (object.kind !== 'light' || !object.aimBindings.length) continue;
    const changes = lightChanges.get(object) ?? new Map<number, boolean>();
    for (const binding of object.aimBindings) {
      let spot = ['spot', 'area'].includes(object.authored.light);
      for (const [frame, isSpot] of changes) {
        if (frame > binding.start) break;
        spot = isSpot;
      }
      if (!spot || [...changes].some(([frame, isSpot]) => frame > binding.start && frame <= binding.end && !isSpot)) {
        fail('invalid-lookat-subject', 'Only spot and area lights may use lookat', binding.source);
      }
    }
  }

  function worldSettings(): WorldSettings {
    if (datetime !== undefined && !origin) fail('world-origin-required', 'world datetime requires world origin');
    const environment: EnvironmentSettings | undefined = environmentMode && {
      ...(environmentMode.kind === 'nishita' ? {
        ...environmentMode, ...nishita, ...(environmentGround && { ground: environmentGround }),
      } : environmentMode),
      intensity: environmentIntensity, rotation: environmentRotation,
    };
    return freeze({ ...(origin && { origin }), ...(datetime !== undefined && { datetime }),
      ...(timezone !== undefined && { timezone }), timescale, sky, sun,
      ...(skyLighting !== undefined && { skyLighting }),
      ...(environment && { environment: freeze(environment) }),
      ...(skyLightIntensity !== undefined && { skyLightIntensity }), ...(sunIntensity !== undefined && { sunIntensity }),
      ...(haze && { haze: freeze({ ...haze, color: freeze(haze.color) }) }) });
  }
  return finishScene({
    fps, frameCount: options.frameCount, ranges,
    ...((viewCamera || backgroundColor || display || transform) && { view: {
      ...(viewCamera && { camera: objectPath(viewCamera) }),
      ...(backgroundColor && { backgroundColor }),
      ...(display && { display }),
      ...(transform && { transform }),
    } }),
    ...(worldUsed && { world: worldSettings() }),
    ...(ambientOcclusion && { ambientOcclusion: freeze(ambientOcclusion) }),
    ...(pathTracing && { pathTracing: freeze(pathTracing) }),
  }, { objects, channels, drivers, events, extensions, inputs, contextWires }, offTimeRefs);
}

export function finishScene(
  metadata: Pick<CompiledScene, 'fps' | 'frameCount' | 'ranges' | 'view' | 'world' | 'ambientOcclusion' | 'pathTracing'>,
  plan: Omit<Plan, 'order' | 'audioChannels'>,
  offTimeRefs: readonly { path: string; source: SourceLocation }[] = plan.offTimeRefs ?? [],
): CompiledScene {
  const { fps, frameCount, ranges, view, world, ambientOcclusion, pathTracing } = metadata;
  const { objects, channels, drivers, events, extensions, inputs, contextWires } = plan;
  const graph = new GraphBuilder();
  const expressionPorts = new Map<string, { node: Channel; name: string; port: ChannelPort }>();
  for (const channel of channels) {
    for (const [name, port] of channel.ports) expressionPorts.set(channelPath(channel) + '/' + name, { node: channel, name, port });
  }
  for (const [path, { node, name, port }] of expressionPorts) {
    const extend = node.extend ? [prop('extend', node.extend)] : [];
    if (node.ramp) {
      if (!node.ramp.length) fail('invalid-ramp', 'Missing ramp stops for ' + channelPath(node), port.source);
      graph.add(path, 'ch:ramp', 'number', [prop('target', path), prop('stops', node.ramp), ...extend], port.source);
      continue;
    }
    if (!port.samples && !port.expression && !port.live) fail('missing-channel-driver', 'Missing driver for ' + path, port.source);
    if (node.operator) {
      const { definition, props } = node.operator;
      definition.validate(props, message => fail('invalid-channel-operator', channelPath(node) + ': ' + message, node.source));
      graph.addNode(path, { context: 'ch', type: definition.type, inputs: definition.inputs, outputs: definition.outputs,
        props: [prop('target', path), prop('expr/value', port.expression), ...Object.entries(props).map(([key, value]) => prop(key, value)), ...extend],
      }, node.source);
      continue;
    }
    const nodeType = node.table ? 'source:table' : port.live ? 'source:live' : 'source:expression';
    const nodeProps = node.table
      ? [prop('asset', node.table.asset), prop('sampling', node.table)]
      : port.live ? [] : [prop('ast', port.expression)];
    graph.add(path, nodeType, 'number', [prop('target', path), prop('port', name), ...nodeProps, ...extend], port.source);
  }
  for (const object of objects) {
    const path = objectPath(object);
    if (extensions.nodes.has(path)) fail('duplicate-name', 'Name is already used: ' + path, object.source);
    const pos = positionStep(object), world = worldStep(object);
    for (const param of Object.keys(object.authored.parameters)) {
      const target = path + '/' + param;
      const bindings = drivers.get(target) ?? [];
      graph.add(target, 'parameter:scalar', 'number', [prop('target', target),
        ...bindings.map(binding => binding.kind === 'expr' ? prop('ast', binding.expression)
          : prop('binding', { ...binding, end: Number.isFinite(binding.end) ? binding.end : null }))],
      bindings[0]?.source ?? object.source);
    }
    graph.add(pos, 'transform:position', 'vector3', [prop('target', path),
      ...object.pathBindings.map(binding => prop('path', { curve: objectPath(binding.curve),
        ...(binding.follow && { follow: true }),
        ...(binding.position ? { position: binding.position } : { freq: binding.freq }),
        shift: binding.shift, offset: binding.offset, start: binding.start,
        end: Number.isFinite(binding.end) ? binding.end : null }))], object.pathBindings[0]?.source ?? object.source);
    graph.add(world, 'transform:world', 'matrix4', [prop('target', path),
      ...(object.parent ? [prop('parent', objectPath(object.parent))] : []),
      ...object.aimBindings.map(binding => prop('lookat', { target: objectPath(binding.target), start: binding.start,
        end: Number.isFinite(binding.end) ? binding.end : null }))], object.aimBindings[0]?.source ?? object.source);
    translations.forEach(param => graph.depend(pos, path + '/' + param));
    [...rotations, ...scales].forEach(param => graph.depend(world, path + '/' + param));
    graph.depend(world, pos);
    if (object.parent) {
      graph.depend(world, worldStep(object.parent));
      if (!coversTimeline(object.pathBindings)) graph.depend(pos, worldStep(object.parent));
    }
    for (const binding of object.pathBindings) {
      graph.depend(pos, worldStep(binding.curve));
      if (binding.offsetSpace) graph.depend(pos, worldStep(binding.offsetSpace));
    }
    for (const binding of object.aimBindings) graph.depend(world, positionStep(binding.target));
  }

  for (const [path, dependencies] of inputs) for (const input of dependencies) graph.depend(path, input);
  extensions.addToGraph(graph, new Set(contextWires.map(({ from }) => from.path)));
  for (const { to, input, from } of contextWires) graph.wire(to, input, from.path, from.port);
  const finished = graph.finish();
  const livePorts = new Set<string>();
  for (const path of finished.order) {
    const entry = expressionPorts.get(path);
    if (!entry) continue;
    if (entry.port.live || [...(inputs.get(path) ?? [])].some(dep => livePorts.has(dep))) {
      livePorts.add(path);
    }
  }
  for (const ref of offTimeRefs) {
    if (livePorts.has(ref.path)) {
      fail('off-time-live-channel', 'Live channel does not support off-time reads: ' + ref.path, ref.source);
    }
  }
  const liveChannels = channels.filter(channel => channel.live).map(channelPath).sort(comparePaths);
  const audioChannels = new Set(contextWires.filter(({ to, from }) =>
    to.startsWith('/ch/') && from.stage === 'audio').map(({ to }) => to));
  for (const path of finished.order) {
    if (path.startsWith('/ch/') && [...(inputs.get(path) ?? [])].some(input => audioChannels.has(input))) {
      audioChannels.add(path);
    }
  }
  for (const [path, { node }] of expressionPorts) {
    if (!livePorts.has(path) && !audioChannels.has(path)) continue;
    if (node.extend || node.operator?.definition.usesHistory?.(node.operator.props, fps)) {
      fail('off-time-channel-operator', 'Channel requires unavailable off-frame input: ' + path, node.source);
    }
  }
  const scene: CompiledScene = freeze({
    fps,
    ...(frameCount !== undefined && { frameCount }),
    graph: finished.graph,
    ...(ranges && Object.keys(ranges).length && { ranges }),
    liveChannels,
    ...(view && { view }),
    ...(world && { world }),
    ...(ambientOcclusion && { ambientOcclusion }),
    ...(pathTracing && { pathTracing }),
  });
  objects.sort((a, b) => comparePaths(objectPath(a), objectPath(b)));
  channels.sort((a, b) => comparePaths(channelPath(a), channelPath(b)));
  plans.set(scene, { ...plan, order: finished.order, audioChannels, offTimeRefs });
  return scene;
}

function rename<T extends Node>(names: Map<string, T>, node: T, name: string, source: SourceLocation): void {
  if (names.has(name) && names.get(name) !== node) fail('duplicate-name', 'Name is already used: ' + name, source);
  names.delete(node.name);
  node.name = name;
  names.set(name, node);
}
