import { validSegment } from './channels.js';
import { copyValue, isGraphPortType, isRecord, matches } from './contexts.js';
import { mix32 } from './expression.js';
import { GraphBuilder } from './graph.js';
import { cross, length, worldUp } from './math.js';
import {
  fail, freeze, type ContextValue, type ContextValues, type ExtensionNodeEvalContext,
  type ExtensionNodeType, type GraphPortType, type Vec3,
} from './types.js';

type Invalid = (message: string) => never;
type Resolve = (type: string) => ExtensionNodeType | undefined;
type Endpoint = { node: string; port: string };
type Step = {
  inputs: ReadonlyMap<string, GraphPortType>;
  outputs: ReadonlyMap<string, GraphPortType>;
  wires: Map<string, Endpoint>;
  evaluate?: (context: ExtensionNodeEvalContext) => ContextValues | void;
  props?: ContextValues;
};
const stampTypes = { index: 'number', seed: 'number', count: 'number', position: 'object' } as const;
type Stamp = keyof typeof stampTypes;
type AttributeStamp = { node: string; port: string; type: GraphPortType; fallback?: ContextValue };
type Instruction = { name: string; step: Step };
type Plan = {
  statics: Instruction[]; dynamics: Instruction[];
  count?: string; stamps: [Stamp, string][]; attributes: AttributeStamp[]; output: Endpoint;
};
const plans = new WeakMap<Resolve, WeakMap<object, Plan>>();

function compileGraph(graph: unknown, resolve: Resolve, path: string): Plan {
  const invalid = (message: string): never => fail('invalid-copy-graph', path + ': ' + message);
  if (!isRecord(graph) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return invalid('graph must have nodes and edges arrays');
  }
  const builder = new GraphBuilder();
  const steps = new Map<string, Step>();
  const stamps = new Map<Stamp, string>();
  const attributes = new Map<string, AttributeStamp>();
  let outputName: string | undefined;
  for (const node of graph.nodes) {
    if (!isRecord(node) || typeof node.name !== 'string' || !validSegment(node.name) ||
        steps.has(node.name) || typeof node.type !== 'string') return invalid('invalid or duplicate node');
    const { name, type } = node;
    const raw = new Map<string, ContextValue>();
    const entries = node.props ?? [];
    if (!Array.isArray(entries)) return invalid(name + ': props must be an array');
    for (const prop of entries) {
      if (!isRecord(prop) || typeof prop.name !== 'string' || raw.has(prop.name) || !Object.hasOwn(prop, 'value')) {
        return invalid(name + ': invalid or duplicate prop');
      }
      raw.set(prop.name, prop.value as ContextValue);
    }
    const step: Step = { inputs: new Map(), outputs: new Map(), wires: new Map() };
    if (type === 'core:graphInput' || type === 'core:graphOutput') {
      const port = raw.get('portName'), dataType = raw.get('dataType');
      if (typeof port !== 'string' || !validSegment(port) || !isGraphPortType(dataType)) {
        return invalid(name + ': expected a valid portName and dataType');
      }
      if (type === 'core:graphInput') {
        if (Object.hasOwn(stampTypes, port)) {
          const stamp = port as Stamp;
          if (raw.size !== 2 || dataType !== stampTypes[stamp] || stamps.has(stamp)) {
            return invalid(name + ': invalid or duplicate stamp input ' + port);
          }
          stamps.set(stamp, name);
        } else {
          const hasDefault = raw.has('default');
          if (raw.size !== (hasDefault ? 3 : 2) || attributes.has(port)) {
            return invalid(name + ': invalid or duplicate attribute input ' + port);
          }
          const badDefault = () => invalid(name + ': invalid default for attribute ' + port + ' (expected ' + dataType + ')');
          let fallback: ContextValue | undefined;
          if (hasDefault) {
            const value = raw.get('default');
            if (!matches(value, dataType)) return badDefault();
            fallback = copyValue(value, badDefault, true);
          }
          attributes.set(port, { node: name, port, type: dataType, fallback });
        }
        step.outputs = new Map([['value', dataType]]);
      } else {
        if (raw.size !== 2 || port !== 'geometry' || dataType !== 'object' || outputName !== undefined) {
          return invalid(name + ': expected a single object geometry output');
        }
        outputName = name;
        step.inputs = new Map([['value', 'object']]);
      }
    } else {
      if (type === 'geo:copy') return invalid(name + ': nested geo:copy is not supported');
      const definition = resolve(type);
      if (!definition) return invalid(name + ': unknown geometry node type ' + type);
      const props = new Map(definition.props.map(prop => [prop.name, prop]));
      for (const [key, value] of raw) {
        const prop = props.get(key);
        if (!prop || !matches(value, prop.type)) return invalid(name + ': invalid prop ' + key);
      }
      for (const [key, prop] of props) {
        if (raw.has(key)) continue;
        if (prop.default !== undefined) raw.set(key, prop.default);
        else if (prop.required) return invalid(name + ': missing required prop ' + key);
      }
      step.props = freeze(Object.fromEntries(raw));
      step.inputs = new Map(definition.inputs.map(({ name, type }) => [name, type]));
      step.outputs = new Map(definition.outputs.map(({ name, type }) => [name, type]));
      step.evaluate = definition.evaluate;
    }
    steps.set(name, step);
    builder.addNode(name, { context: 'geo', type, props: [], inputs: [], outputs: [] });
  }
  const endpoint = (value: unknown): Endpoint => {
    if (!isRecord(value) || typeof value.node !== 'string' || typeof value.port !== 'string') {
      return invalid('invalid edge endpoint');
    }
    return { node: value.node, port: value.port };
  };
  for (const edge of graph.edges) {
    if (!isRecord(edge)) return invalid('invalid edge');
    const src = endpoint(edge.src), dst = endpoint(edge.dst);
    const from = steps.get(src.node)?.outputs.get(src.port), to = steps.get(dst.node);
    if (!from || from !== to?.inputs.get(dst.port) || to.wires.has(dst.port)) {
      return invalid(`invalid or duplicate wire: ${src.node}/${src.port} -> ${dst.node}/${dst.port}`);
    }
    to.wires.set(dst.port, src);
    builder.depend(dst.node, src.node);
  }
  const output = outputName === undefined ? undefined : steps.get(outputName).wires.get('value');
  if (!output) return invalid('expected a connected object geometry output');

  const dynamic = new Set([...stamps].filter(([stamp]) => stamp !== 'count').map(([, name]) => name));
  for (const attribute of attributes.values()) dynamic.add(attribute.node);
  const statics: Instruction[] = [], dynamics: Instruction[] = [];
  for (const name of builder.finish().order) {
    const step = steps.get(name);
    if (!step.evaluate) continue;
    const changes = [...step.wires.values()].some(({ node }) => dynamic.has(node));
    if (changes) dynamic.add(name);
    (changes ? dynamics : statics).push({ name, step });
  }
  return { statics, dynamics, count: stamps.get('count'), stamps: [...stamps].filter(([stamp]) => stamp !== 'count'),
    attributes: [...attributes.values()], output };
}

function ownValue(record: unknown, key: string): unknown {
  return isRecord(record) && Object.hasOwn(record, key) ? record[key] : undefined;
}

function pointAttribute(sample: unknown, { port, type, fallback }: AttributeStamp, invalid: Invalid): ContextValue {
  let value = ownValue(sample, port);
  if (value === undefined) value = ownValue(ownValue(sample, 'attributes'), port);
  if (value === undefined) {
    if (fallback === undefined) return invalid('missing attribute ' + port);
    return fallback;
  }
  const badValue = () => invalid('invalid attribute ' + port + ' (expected ' + type + ' containing only finite JSON values)');
  if (!matches(value, type)) return badValue();
  return copyValue(value, badValue, true);
}

const right: Vec3 = [1, 0, 0], forward: Vec3 = [0, 0, 1], one: Vec3 = [1, 1, 1];
function vector(value: unknown, label: string, invalid: Invalid): Vec3 {
  if (!matches(value, 'vector3')) return invalid(label + ' must be a finite XYZ vector');
  return value as Vec3;
}

function unit(v: Vec3, invalid: Invalid, minimum = 0): Vec3 {
  const max = Math.max(...v.map(Math.abs));
  if (max <= minimum) return invalid('degenerate frame: zero-length or collinear axes');
  const scaled: Vec3 = [v[0] / max, v[1] / max, v[2] / max];
  const n = length(scaled);
  return [scaled[0] / n, scaled[1] / n, scaled[2] / n];
}

const epsilon = 1e-12;
const degrees = 180 / Math.PI;
function xyz(x: Vec3, y: Vec3, z: Vec3): Vec3 {
  const cos = Math.hypot(x[0], y[0]);
  // Three.js intrinsic XYZ; the third angle is redundant at gimbal lock.
  return cos > epsilon
    ? [Math.atan2(-z[1], z[2]) * degrees, Math.atan2(z[0], cos) * degrees, Math.atan2(-y[0], x[0]) * degrees]
    : [Math.atan2(y[2], y[1]) * degrees, Math.atan2(z[0], cos) * degrees, 0];
}

function placement(point: unknown, orient: 'full' | 'horizontal' | 'none', invalid: Invalid) {
  if (Array.isArray(point)) return { translate: vector(point, 'point', invalid), scale: one };
  if (!isRecord(point)) return invalid('expected an XYZ tuple or sample object');
  const translate = vector(point.position, 'position', invalid);
  const scale: Vec3 = point.scale === undefined ? one : matches(point.scale, 'number')
    ? [point.scale as number, point.scale as number, point.scale as number] : vector(point.scale, 'scale', invalid);
  const optional = (key: string) => point[key] === undefined ? undefined : vector(point[key], key, invalid);
  const tangent = optional('tangent'), side = optional('side'), normal = optional('normal'), up = optional('up');
  if (orient === 'none') return { translate, scale };
  const xHint = tangent && unit(tangent, invalid), zHint = side && unit(side, invalid);
  if (orient === 'horizontal') {
    const x = xHint && Math.hypot(xHint[0], xHint[2]) > epsilon && xHint;
    const z = zHint && Math.hypot(zHint[0], zHint[2]) > epsilon && zHint;
    if (!x && !z) {
      if (xHint || zHint) return invalid('degenerate frame: no horizontal direction');
      return { translate, scale };
    }
    const yaw = (x ? Math.atan2(-x[2], x[0]) : Math.atan2(z[0], z[2])) * degrees;
    return { translate, scale, rotate: [0, yaw, 0] as Vec3 };
  }
  const yHint = (up ?? normal) && unit(up ?? normal, invalid);
  if (!xHint && !zHint && !yHint) return { translate, scale };
  const orthogonal = (a: Vec3, b: Vec3) => unit(cross(a, b), invalid, epsilon);
  if (xHint) {
    const y = zHint ? orthogonal(zHint, xHint) : undefined;
    const hint = yHint ?? (length(cross(xHint, worldUp)) > epsilon ? worldUp : forward);
    const z = y ? cross(xHint, y) : orthogonal(xHint, hint);
    return { translate, scale, rotate: xyz(xHint, y ?? cross(z, xHint), z) };
  }
  if (zHint) {
    const hint = yHint ?? (length(cross(worldUp, zHint)) > epsilon ? worldUp : right);
    const x = orthogonal(hint, zHint);
    return { translate, scale, rotate: xyz(x, cross(zHint, x), zHint) };
  }
  const hint = length(cross(right, yHint)) > epsilon ? right : forward;
  const z = orthogonal(hint, yHint);
  return { translate, scale, rotate: xyz(cross(yHint, z), yHint, z) };
}

export function evaluateCopy(context: ExtensionNodeEvalContext, resolve: Resolve): ContextValue {
  const { path, props, inputs } = context;
  const invalid = (message: string): never => fail('invalid-copy', path + ': ' + message);
  const seed = props.seed;
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  const stride = 0x9e3779b1;
  const high = Math.floor(seed / 0x100000000) >>> 0;
  const seedKey = (seed >>> 0) ^ Math.imul(high, stride);
  const orient = props.orient;
  if (orient !== 'full' && orient !== 'horizontal' && orient !== 'none') return invalid('orient must be full, horizontal or none');
  const graph = inputs.graph ?? props.graph;
  const template = inputs.geometry;
  if ((graph === undefined) === (template === undefined)) return invalid('expected exactly one of geometry or graph');
  if (template !== undefined && !isRecord(template)) return invalid('geometry must be a descriptor object');
  const points = inputs.points ?? props.points;
  const samples = isRecord(points) ? points.points ?? points.samples : points;
  if (!Array.isArray(samples)) return invalid('points must be an array or a wrapper with a points or samples array');

  const values = new Map<string, ContextValues>();
  const read = ({ node, port }: Endpoint) => values.get(node)?.[port];
  const run = ({ name, step }: Instruction) => {
    const result = step.evaluate({
      ...context, path: path + '/' + name, props: step.props,
      inputs: freeze(Object.fromEntries([...step.wires].map(([port, source]) => [port, read(source)]))),
    });
    const returned = result === undefined ? {} : result;
    if (!isRecord(returned)) return invalid(name + ': expected an output record');
    for (const port of Object.keys(returned)) {
      if (!step.outputs.has(port)) return invalid(name + ': undeclared ' + port + ' output');
    }
    for (const [port, type] of step.outputs) {
      if (!Object.hasOwn(returned, port) || !matches(returned[port], type)) return invalid(name + ': invalid ' + port + ' output');
    }
    values.set(name, copyValue(returned, () => invalid(name + ': outputs must contain only finite JSON values'), true) as ContextValues);
  };
  let plan: Plan | undefined;
  if (graph !== undefined) {
    if (!isRecord(graph)) return invalid('graph must be an object');
    let cached = plans.get(resolve);
    if (!cached) plans.set(resolve, cached = new WeakMap());
    plan = cached.get(graph);
    if (!plan) {
      plan = compileGraph(graph, resolve, path);
      cached.set(graph, plan);
    }
    if (plan.count !== undefined) values.set(plan.count, { value: samples.length });
    if (samples.length) plan.statics.forEach(run);
  }
  return { kind: 'merge', geometries: samples.map((sample, index) => {
    const transform = placement(sample, orient, message => invalid(`point ${index}: ${message}`));
    if (plan) {
      for (const [stamp, name] of plan.stamps) {
        const value = stamp === 'seed' ? mix32(seedKey + Math.imul(index, stride))
          : stamp === 'position' ? transform.translate : index;
        values.set(name, { value });
      }
      for (const attribute of plan.attributes) {
        const value = pointAttribute(sample, attribute, message => invalid(`point ${index}: ${message}`));
        values.set(attribute.node, { value });
      }
      plan.dynamics.forEach(run);
    }
    const geometry = plan ? read(plan.output) : template;
    if (!isRecord(geometry)) return invalid('graph geometry output must be a descriptor object');
    return { kind: 'transform', geometry, ...transform };
  }) };
}
