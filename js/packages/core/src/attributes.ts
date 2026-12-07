import { copyValue, isRecord, matches } from './contexts.js';
import { evaluateExpression, type Expression, mix32, parseExpression } from './expression.js';
import { type ContextValue, type ContextValues, type ExtensionNodeEvalContext, fail, type Vec3 } from './types.js';

type Sample = Record<string, ContextValue> & { readonly position: Vec3; readonly attributes?: Record<string, ContextValue> };
type Invalid = (message: string) => never;

const NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const RESERVED = new Set(['position', 'attributes', 'index', 'total']);
const STRIDE = 0x9e3779b1;
const frames = { tangents: 'tangent', sides: 'side', normals: 'normal', scales: 'scale' } as const;

export function readPoints(points: unknown, invalid: Invalid): Sample[] {
  const vertexArrays = isRecord(points) && points.primitive === 'points' && Array.isArray(points.vertices);
  const items = vertexArrays ? points.vertices as unknown[]
    : isRecord(points) ? points.points ?? points.samples : points;
  if (!Array.isArray(items)) {
    return invalid('points must be an array, a wrapper with a points or samples array, or a points primitive');
  }
  return items.map((item, index) => {
    const at = 'point ' + index + ': ';
    if (Array.isArray(item)) {
      if (!matches(item, 'vector3')) return invalid(at + 'expected a finite XYZ position');
      const sample: Record<string, unknown> = { position: item };
      if (vertexArrays) {
        for (const [plural, singular] of Object.entries(frames)) {
          const values = (points as Record<string, unknown>)[plural];
          if (values === undefined) continue;
          const valid = (value: unknown) => matches(value, 'vector3') || (plural === 'scales' && matches(value, 'number'));
          if (!Array.isArray(values) || values.length !== items.length || !valid(values[index])) {
            return invalid(at + plural + ' must align with vertices as finite ' + (plural === 'scales' ? 'numbers or ' : '') + 'XYZ vectors');
          }
          sample[singular] = values[index];
        }
      }
      return sample as Sample;
    }
    if (vertexArrays) return invalid(at + 'expected a finite XYZ vertex');
    if (!isRecord(item) || !matches(item.position, 'vector3')) return invalid(at + 'expected position as a finite XYZ vector');
    if (item.attributes !== undefined && !isRecord(item.attributes)) return invalid(at + 'attributes must be an object');
    return item as Sample;
  });
}

function writable(name: unknown, sample: Sample, invalid: Invalid): string {
  if (typeof name !== 'string' || !NAME.test(name) || RESERVED.has(name)) {
    return invalid('invalid or reserved attribute name ' + JSON.stringify(name));
  }
  if (Object.hasOwn(sample, name)) return invalid('attribute ' + name + ' is shadowed by a sample field of the same name');
  return name;
}

export function readPointAttribute(sample: Sample, name: string): unknown {
  if (Object.hasOwn(sample, name)) return sample[name];
  return sample.attributes && Object.hasOwn(sample.attributes, name) ? sample.attributes[name] : undefined;
}

function output(samples: readonly Sample[], invalid: () => never): ContextValues {
  const points = copyValue(samples, invalid) as readonly Sample[];
  return { points, geometry: { primitive: 'points', vertices: points.map(sample => sample.position) } };
}

function list(value: unknown, invalid: Invalid): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) return invalid('attributes must be an array of objects');
  return value;
}

function nameHash(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

const timeVariables = new Set(['$F', '$T', '$FPS', '$NFRAMES']);

function timeVariable(ast: Expression): string | undefined {
  switch (ast.kind) {
    case 'variable': return timeVariables.has(ast.name) ? ast.name : undefined;
    case 'unary': return timeVariable(ast.operand);
    case 'binary': return timeVariable(ast.left) ?? timeVariable(ast.right);
    case 'call': return ast.args.map(timeVariable).find(Boolean);
    case 'reference': return ast.time && timeVariable(ast.time);
    default: return undefined;
  }
}

type Draw = (u: number) => ContextValue;

function distribution(spec: Record<string, unknown>, invalid: Invalid): Draw {
  const { type, min, max, choices, weights } = spec;
  if (type === 'number' || type === 'integer') {
    const valid = type === 'number' ? Number.isFinite : Number.isSafeInteger;
    if (!valid(min) || !valid(max) || (min as number) > (max as number)) {
      return invalid(type + ' attributes need finite' + (type === 'integer' ? ' safe integer' : '') + ' min <= max');
    }
    const lo = min as number, span = (max as number) - lo;
    if (type === 'number') return u => lo + u * span;
    if (!Number.isSafeInteger(span + 1)) return invalid('integer range is too large');
    return u => lo + Math.floor(u * (span + 1));
  }
  if (type !== 'choice') return invalid('type must be number, integer or choice');
  if (!Array.isArray(choices) || choices.length === 0) return invalid('choice attributes need a nonempty choices array');
  const values = choices.map(choice => copyValue(choice, () => invalid('choices must contain only finite JSON values')));
  const w = weights === undefined ? values.map(() => 1) : weights;
  if (!Array.isArray(w) || w.length !== values.length || !w.every(x => Number.isFinite(x) && x >= 0)) {
    return invalid('weights must be finite nonnegative numbers, one per choice');
  }
  const total = (w as number[]).reduce((sum, x) => sum + x, 0);
  if (!(total > 0) || !Number.isFinite(total)) return invalid('weights must have a positive finite sum');
  let last = w.length - 1;
  while ((w as number[])[last] === 0) last--;
  return u => {
    const target = u * total;
    let cumulative = 0;
    for (let i = 0; i < last; i++) {
      cumulative += (w as number[])[i];
      if (target < cumulative) return values[i];
    }
    return values[last];
  };
}

export function randomAttributes({ path, props, inputs }: ExtensionNodeEvalContext): ContextValues {
  const invalid = (message: string): never => fail('invalid-attribute', path + ': ' + message);
  const seed = props.seed;
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  const seedKey = (seed >>> 0) ^ Math.imul(Math.floor(seed / 0x100000000) >>> 0, STRIDE);
  const specs = list(props.attributes, invalid).map((spec, i) => {
    const label = (message: string) => invalid('attributes[' + i + ']: ' + message);
    if (typeof spec.name !== 'string' || !NAME.test(spec.name) || RESERVED.has(spec.name)) {
      return label('invalid or reserved attribute name ' + JSON.stringify(spec.name));
    }
    return { name: spec.name, hash: nameHash(spec.name), draw: distribution(spec, label) };
  });
  const samples = readPoints(inputs.points ?? props.points, invalid).map((sample, index) => {
    const pointSeed = mix32(seedKey + Math.imul(index, STRIDE));
    const attributes: Record<string, ContextValue> = { ...sample.attributes };
    for (const { name, hash, draw } of specs) {
      attributes[writable(name, sample, message => invalid('point ' + index + ': ' + message))] =
        draw(mix32(pointSeed ^ hash) / 4294967296);
    }
    return { ...sample, attributes };
  });
  return output(samples, () => invalid('points must contain only finite JSON values'));
}

export function setAttributes({ path, props, inputs }: ExtensionNodeEvalContext): ContextValues {
  const invalid = (message: string): never => fail('invalid-attribute', path + ': ' + message);
  const source = { file: path, line: 0 };
  const entries = list(props.attributes, invalid).map((entry, i) => {
    const label = (message: string) => invalid('attributes[' + i + ']: ' + message);
    if (typeof entry.name !== 'string' || !NAME.test(entry.name) || RESERVED.has(entry.name)) {
      return label('invalid or reserved attribute name ' + JSON.stringify(entry.name));
    }
    const hasValue = Object.hasOwn(entry, 'value'), hasExpression = Object.hasOwn(entry, 'expression');
    if (hasValue === hasExpression) return label('set exactly one of value or expression');
    if (hasValue) {
      return { name: entry.name, value: copyValue(entry.value, () => label('value must contain only finite JSON values')) };
    }
    if (typeof entry.expression !== 'string') return label('expression must be a string');
    let ast: Expression;
    try {
      ast = parseExpression(entry.expression, source, { attributes: true });
    } catch (error) {
      return label(error instanceof Error ? error.message : String(error));
    }
    const time = timeVariable(ast);
    if (time) return label(time + ' is not available in point expressions; geometry does not depend on the frame');
    return { name: entry.name, ast };
  });
  const points = readPoints(inputs.points ?? props.points, invalid);
  const total = points.length;
  const samples = points.map((sample, index) => {
    const at = (message: string): never => invalid('point ' + index + ': ' + message);
    const attributes: Record<string, ContextValue> = { ...sample.attributes };
    const current = { ...sample, attributes } as Sample;
    const attribute = (name: string, component?: 'x' | 'y' | 'z') => {
      const value = name === 'index' ? index : name === 'total' ? total : readPointAttribute(current, name);
      if (value === undefined) return at('missing attribute @' + name);
      if (component === undefined) {
        return typeof value === 'number' ? value : at('@' + name + ' must be a number; use .x, .y or .z for a vector');
      }
      if (!matches(value, 'vector3')) return at('@' + name + '.' + component + ' needs an XYZ vector attribute');
      return (value as Vec3)['xyz'.indexOf(component)];
    };
    const channels = () => at('channel references are not available in point expressions');
    for (const entry of entries) {
      const name = writable(entry.name, sample, at);
      attributes[name] = 'ast' in entry
        ? evaluateExpression(entry.ast, { frame: 0, fps: 1, source, read: channels, attribute })
        : entry.value;
    }
    return current;
  });
  return output(samples, () => invalid('points must contain only finite JSON values'));
}
