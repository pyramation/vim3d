import { compileScene, finishScene } from './compile.js';
import { type Channel, channelPath, copyState, objectPath, type PathBinding, plans, propertyEdit, type SceneObject } from './model.js';
import { cloneSubgraph } from './mount.js';
import { fromStorageGraph, type StorageGraph, toStorageGraph } from './storage.js';
import { type CompileOptions, EvaluationError, fail, type ParameterRange, type Result, type SourceLocation } from './types.js';

export interface SceneEdit {
  readonly graph: StorageGraph;
  /** Path of the current node after the command (`/obj/NAME`, `/ch/NAME` or a context node). */
  readonly selection?: string;
}

const aliases: Record<string, string> = { s: 'select', m: 'translate', mv: 'translate', cp: 'copy', rm: 'delete' };
const prefixes: Record<string, string> = { geo: 'geo', curve: 'curve', null: 'null', camera: 'cam', light: 'light', beam: 'beam' };
const source: SourceLocation = { file: '<edit>', line: 1 };

const under = (value: string, path: string) => value === path || value.startsWith(path + '/');

function mentions(value: unknown, path: string): boolean {
  if (typeof value === 'string') return under(value, path);
  if (Array.isArray(value)) return value.some(item => mentions(item, path));
  return !!value && typeof value === 'object' && Object.values(value).some(item => mentions(item, path));
}

const movedBinding = (binding: PathBinding, from: string, to: string): PathBinding =>
  binding.position ? { ...binding, position: rewrite(binding.position, from, to) } as PathBinding : binding;

function rewrite<T>(value: T, from: string, to: string): T {
  if (typeof value === 'string') return (under(value, from) ? to + value.slice(from.length) : value) as T;
  if (Array.isArray(value)) return value.map(item => rewrite(item, from, to)) as T;
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item, from, to)])) as T;
  }
  return value;
}

/**
 * Applies one modeling command line (`add`, `m`, `rotate`, `name`, `copy`, `diffuse`, `delete`, `set`, `s`, ...)
 * to a stored scene and returns a new graph; the input graph is never changed, so undo can keep the old one.
 */
export function applySceneCommand(
  graph: StorageGraph,
  line: string,
  selection?: string,
  options: Pick<CompileOptions, 'contexts'> = {},
): Result<SceneEdit> {
  const loaded = fromStorageGraph(graph, options);
  if ('diagnostics' in loaded) return loaded;
  const scene = loaded.value;
  const plan = plans.get(scene);
  const [word, ...args] = line.trim().split(/\s+/);
  const command = Object.hasOwn(aliases, word) ? aliases[word] : word;
  try {
    if (!command) fail('invalid-operands', 'Expected a command');
    const names = new Set(plan.objects.map(object => object.name));
    const usedNamespace = (name: string) => plan.channels.some(channel => under(channel.name, name)) ||
      [...plan.extensions.nodes.keys()].some(path => under(path.slice(path.indexOf('/', 1) + 1), name));
    const nextName = (kind: string, scope = '', namespace = false) => {
      let n = 0, name: string;
      do name = scope + (prefixes[kind] ?? kind) + ++n; while (names.has(name) || (namespace && usedNamespace(name)));
      return name;
    };
    const nextId = () => Math.max(0, ...plan.objects.map(o => o.id), ...plan.channels.map(c => c.id)) + 1;
    const findObject = (path: string) => plan.objects.find(o => o.name === path.replace(/^\/obj\//, ''));
    const findChannel = (path: string): Channel | undefined =>
      path.startsWith('/ch/') ? plan.channels.find(c => channelPath(c) === path) : undefined;
    const current = () => {
      const object = selection === undefined ? undefined : findObject(selection);
      if (!object) fail('missing-target', selection ? 'Unknown object: ' + selection : 'No current object', source);
      return object;
    };
    const resolve = (path: string) => {
      if (plan.extensions.nodes.has(path)) return path;
      const found = findChannel(path) ?? (path.startsWith('/ch/') ? undefined : findObject(path));
      if (!found) fail('missing-target', 'Unknown node: ' + path, source);
      return 'authored' in found ? objectPath(found) : channelPath(found);
    };
    let ranges: Record<string, ParameterRange> = { ...scene.ranges };
    let view = scene.view;
    const rangesUnder = (path: string) => Object.entries(ranges).filter(([key]) => under(key, path));
    const readers = (path: string) => [
      ...[...plan.drivers].filter(([key, drivers]) => !under(key, path) && mentions(drivers, path)).map(([key]) => key),
      ...[...plan.inputs].filter(([key, inputs]) => !under(key, path) && mentions([...inputs], path)).map(([key]) => key),
      ...plan.contextWires.filter(wire => !under(wire.to, path) && under(wire.from.address, path)).map(wire => wire.to),
      ...plan.channels.filter(channel => [...channel.ports.values()].some(port => mentions(port.expression, path))).map(channelPath),
      ...[...plan.extensions.nodes.values()].filter(node => mentions([...node.drivers.values()], path)).map(node => node.path),
      ...plan.objects.filter(object => !under(objectPath(object), path) &&
        object.pathBindings.some(binding => mentions(binding.position, path))).map(objectPath),
    ];
    const movePaths = (from: string, to: string) => {
      plan.drivers = new Map([...plan.drivers].map(([key, drivers]) => [rewrite(key, from, to), rewrite(drivers, from, to)]));
      plan.inputs = new Map([...plan.inputs].map(([key, inputs]) =>
        [rewrite(key, from, to), new Set([...inputs].map(input => rewrite(input, from, to)))]));
      plan.contextWires = plan.contextWires.map(wire => ({ ...wire, to: rewrite(wire.to, from, to),
        from: { ...wire.from, address: rewrite(wire.from.address, from, to), path: rewrite(wire.from.path, from, to) } }));
      for (const channel of plan.channels) {
        for (const port of channel.ports.values()) if (port.expression) port.expression = rewrite(port.expression, from, to);
      }
      for (const node of plan.extensions.nodes.values()) {
        for (const [input, driver] of node.drivers) node.drivers.set(input, rewrite(driver, from, to));
      }
      for (const object of plan.objects) object.pathBindings = object.pathBindings.map(binding => movedBinding(binding, from, to));
      ranges = Object.fromEntries(Object.entries(ranges).map(([key, range]) => [rewrite(key, from, to), range]));
    };
    const finish = (next?: string): Result<SceneEdit> => {
      const { fps, frameCount, world, ambientOcclusion, pathTracing } = scene;
      const rebuilt = finishScene({ fps, frameCount, ranges, view, world, ambientOcclusion, pathTracing }, plan);
      const stored = toStorageGraph(rebuilt);
      const checked = fromStorageGraph(stored, options);
      return 'diagnostics' in checked ? checked : { value: { graph: stored, ...(next && { selection: next }) } };
    };
    const referenced = (object: SceneObject) => plan.objects.some(o => o !== object && (o.parent === object
      || o.pathBindings.some(b => b.curve === object || b.offsetSpace === object) || o.aimBindings.some(b => b.target === object)));

    switch (command) {
    case 'select': {
      if (args.length !== 1) fail('invalid-operands', 'Expected select NAME', source);
      return { value: { graph, selection: resolve(args[0]) } };
    }
    case 'add': {
      const added = compileScene({ path: '<edit>', text: line });
      if ('diagnostics' in added) return added;
      const object = plans.get(added.value).objects.at(-1);
      if (!object) fail('invalid-operands', 'add makes objects only', source);
      object.id = nextId();
      object.name = nextName(object.kind);
      plan.objects.push(object);
      return finish(objectPath(object));
    }
    case 'copy': {
      if (args.length > 1) fail('invalid-operands', 'Expected copy [NAME]; copies along curves are not supported here', source);
      const original = args.length ? findObject(args[0]) : current();
      if (!original) fail('missing-target', 'Unknown object: ' + args[0], source);
      const scope = original.name.slice(0, original.name.lastIndexOf('/') + 1);
      if (original.importRoot) {
        const name = nextName(original.kind, scope, true);
        const remap = (path: string) => {
          const split = path.indexOf('/', 1) + 1;
          if (!split) return path;
          return path.slice(0, split) + rewrite(path.slice(split), original.name, name);
        };
        let id = nextId();
        const member = (path: string) => {
          const last = path.lastIndexOf('/');
          return remap(path.slice(0, last)) + path.slice(last);
        };
        const mounted = cloneSubgraph(plan, ranges, remap, () => id++, undefined, member);
        plan.objects.push(...mounted.objects);
        plan.channels.push(...mounted.channels);
        for (const node of mounted.nodes) plan.extensions.nodes.set(node.path, node);
        for (const [path, drivers] of mounted.drivers) plan.drivers.set(path, drivers);
        for (const [path, inputs] of mounted.inputs) plan.inputs.set(path, inputs);
        for (const [path, range] of mounted.ranges) ranges[path] = range;
        plan.contextWires.push(...mounted.contextWires);
        plan.events.push(...mounted.events);
        plan.events.sort((a, b) => a.frame - b.frame);
        return finish('/obj/' + name);
      }
      const copy: SceneObject = { ...original, id: nextId(), name: nextName(original.kind, scope),
        authored: copyState(original.authored), aimBindings: [...original.aimBindings] };
      const from = objectPath(original), to = objectPath(copy);
      copy.pathBindings = original.pathBindings.map(binding => movedBinding(binding, from, to));
      plan.objects.push(copy);
      for (const [key, drivers] of [...plan.drivers]) if (under(key, from)) plan.drivers.set(rewrite(key, from, to), rewrite(drivers, from, to));
      for (const [key, inputs] of [...plan.inputs]) {
        if (under(key, from)) plan.inputs.set(rewrite(key, from, to), new Set([...inputs].map(input => rewrite(input, from, to))));
      }
      for (const wire of [...plan.contextWires]) {
        if (under(wire.to, from)) plan.contextWires.push({ ...wire, to: rewrite(wire.to, from, to) });
      }
      for (const [key, range] of rangesUnder(from)) ranges[rewrite(key, from, to)] = range;
      return finish(to);
    }
    case 'name': {
      if (args.length !== 1 || !/^[A-Za-z_][\w.-]*$/.test(args[0])) fail('invalid-name', 'Expected name NEWNAME', source);
      const object = current();
      if (object.importRoot || object.name.includes('/')) fail('invalid-subject', 'Cannot rename an imported node', source);
      if (names.has(args[0]) && args[0] !== object.name) fail('duplicate-name', 'Name is already used: ' + args[0], source);
      const from = objectPath(object), to = '/obj/' + args[0];
      object.name = args[0];
      movePaths(from, to);
      if (view?.camera === from) view = { ...view, camera: to };
      return finish(to);
    }
    case 'delete': {
      const object = args.length ? findObject(args[0]) : current();
      if (!object) fail('missing-target', 'Unknown object: ' + args[0], source);
      if (object.kind === 'camera') fail('invalid-target', 'Cameras cannot be deleted', source);
      if (object.importRoot) fail('object-in-use', 'Cannot delete an import root', source);
      if (referenced(object)) fail('object-in-use', objectPath(object) + ' is a parent, path or aim target', source);
      const path = objectPath(object);
      const users = readers(path);
      if (users.length) fail('object-in-use', path + ' is read by ' + users.join(', '), source);
      plan.objects = plan.objects.filter(o => o !== object);
      plan.events = plan.events.filter(event => event.object !== object);
      for (const key of [...plan.drivers.keys()]) if (under(key, path)) plan.drivers.delete(key);
      for (const key of [...plan.inputs.keys()]) if (under(key, path)) plan.inputs.delete(key);
      plan.contextWires = plan.contextWires.filter(wire => !under(wire.to, path));
      for (const [key] of rangesUnder(path)) delete ranges[key];
      return finish();
    }
    case 'set': {
      const [target, ...rest] = args;
      if (!target || !rest.length) fail('invalid-operands', 'Expected set KEY VALUE', source);
      const address = target.startsWith('/') ? target : (selection ?? '') + '/' + target;
      if (!plan.extensions.nodes.has(address.slice(0, address.lastIndexOf('/')))) {
        fail('invalid-subject', 'set requires a context node', source);
      }
      plan.extensions.property(address, rest, line, source);
      return finish(selection);
    }
    case 'connect': {
      const [from, to] = args;
      if (args.length !== 2 || !to.endsWith('/source')) fail('invalid-operands', 'Expected connect SOURCE /obj/NAME/source', source);
      const node = plan.extensions.nodes.get(to.slice(0, -'/source'.length));
      if (node?.definition.type !== 'obj:projector') fail('invalid-subject', 'connect editing requires a projector source', source);
      const output = plan.extensions.output(from, source);
      node.drivers.delete('source');
      plan.extensions.input(to, output.type, { kind: 'wire', from: output }, source);
      return finish(selection);
    }
    default: {
      const object = current();
      const edit = propertyEdit(command, args, object, source);
      if (!edit) fail('unsupported-edit', 'Not a modeling command: ' + word, source);
      edit(object.authored);
      return finish(objectPath(object));
    }
    }
  } catch (error) {
    if (error instanceof EvaluationError) return { diagnostics: [error.diagnostic] };
    throw error;
  }
}
