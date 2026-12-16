import { isRecord, matches } from './contexts.js';
import { cross, length, worldUp } from './math.js';
import { type ContextValue, type ExtensionNodeEvalContext, fail, type Vec3 } from './types.js';

type Invalid = (message: string) => never;
export type Orient = 'full' | 'horizontal' | 'none';
export type Placement = { translate: Vec3; scale: Vec3; rotate?: Vec3 };

export function isOrient(value: unknown): value is Orient {
  return value === 'full' || value === 'horizontal' || value === 'none';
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

export function placement(point: unknown, orient: Orient, invalid: Invalid): Placement {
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

/** A placement as a matrix, sixteen numbers a column at a time: scaled, turned about x, then y, then z, then moved. */
function matrix({ translate, scale, rotate = [0, 0, 0] }: Placement): number[] {
  const [x, y, z] = rotate.map(angle => angle / degrees);
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const columns = [[c * e, a * f + b * e * d, b * f - a * e * d], [-c * f, a * e - b * f * d, b * e + a * f * d], [d, -b * c, a * c]];
  return [...columns.flatMap((column, i) => [...column.map(v => v * scale[i]), 0]), ...translate, 1];
}

export function evaluatePlace({ path, props, inputs }: ExtensionNodeEvalContext): ContextValue {
  const invalid = (message: string): never => fail('invalid-place', path + ': ' + message);
  const { orient } = props;
  if (!isOrient(orient)) return invalid('orient must be full, horizontal or none');
  const geometry = inputs.geometry;
  if (!isRecord(geometry)) return invalid('geometry must be a descriptor object');
  const point = inputs.point ?? props.point;
  if (point === undefined) return invalid('expected a point');
  return { kind: 'transform', geometry, ...placement(point, orient, invalid) };
}

export function evaluateCopy({ path, props, inputs }: ExtensionNodeEvalContext): ContextValue {
  const invalid = (message: string): never => fail('invalid-copy', path + ': ' + message);
  const { orient } = props;
  if (!isOrient(orient)) return invalid('orient must be full, horizontal or none');
  const geometry = inputs.geometry;
  if (!isRecord(geometry)) return invalid('geometry must be a descriptor object');
  const points = inputs.points ?? props.points;
  const samples = isRecord(points) ? points.points ?? points.samples : points;
  if (!Array.isArray(samples)) return invalid('points must be an array or a wrapper with a points or samples array');
  const placed = samples.map((point, index) => placement(point, orient, message => invalid(`point ${index}: ${message}`)));
  if (props.instances !== undefined && props.instances !== 'off' && props.instances !== 'on') return invalid('instances must be off or on');
  if (props.instances !== 'on') return { kind: 'merge', geometries: placed.map(place => ({ kind: 'transform', geometry, ...place })) };
  // Each mesh once, and where it stands: the places are the same for every mesh of the geometry.
  const matrices = placed.flatMap(matrix), meshes: ContextValue[] = [];
  const gather = (value: unknown): void => {
    if (isRecord(value) && value.kind === 'merge' && Array.isArray(value.geometries)) value.geometries.forEach(gather);
    else if (isRecord(value) && value.kind === undefined) meshes.push(value as ContextValue);
    else invalid('with instances on, geometry must be a mesh or a merge of meshes');
  };
  gather(geometry);
  return { kind: 'merge', geometries: matrices.length ? meshes.map(mesh => ({ kind: 'instances', geometry: mesh, matrices })) : [] };
}
