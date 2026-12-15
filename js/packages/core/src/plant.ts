import { isRecord } from './contexts.js';
import { lsystem, seededRandom } from './lsystem.js';
import { cross, dot, matrix, normalize, point as transformed, scale as scaled, sub } from './math.js';
import { isOrient, type Orient, placement } from './place.js';
import { plantKinds } from './plant-kinds.js';
import {
  type ContextValue, type ContextValues, type ExtensionNodeEvalContext, type ExtensionNodeType, fail, freeze, type Vec3,
} from './types.js';

type Invalid = (message: string) => never;
type Rgb = [number, number, number];
export type PlantMesh = { primitive: 'mesh'; positions: number[]; indices: number[]; normals?: number[]; colors?: number[] };

// ---- Small arithmetic, for a definition's derived values: numbers, names, + - * / % ^, and a few functions. ----

const functions: Record<string, (...values: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt,
  sin: Math.sin, cos: Math.cos, pow: Math.pow, clamp: (value, low, high) => Math.max(low, Math.min(high, value)),
};

export function arithmetic(text: string, names: Readonly<Record<string, number>>, invalid: Invalid): number {
  const tokens = text.match(/\s*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/%^(),])/gy);
  if (!tokens || tokens.join('').length !== text.trimEnd().length) return invalid(`cannot read '${text}'`);
  const list = tokens.map(token => token.trim());
  let at = 0;
  const take = (token: string) => (list[at] === token ? (at++, true) : false);
  const primary = (): number => {
    const token = list[at++];
    if (token === undefined) return invalid(`'${text}' ends early`);
    if (token === '(') {
      const value = sum();
      if (!take(')')) return invalid(`missing ) in '${text}'`);
      return value;
    }
    if (token === '-') return -power();
    if (token === '+') return power();
    if (/^[\d.]/.test(token)) return Number(token);
    if (!/^[A-Za-z_]/.test(token)) return invalid(`unexpected '${token}' in '${text}'`);
    if (take('(')) {
      const call = functions[token];
      if (!call) return invalid(`unknown function ${token} in '${text}'`);
      const values: number[] = [];
      if (!take(')')) {
        do values.push(sum()); while (take(','));
        if (!take(')')) return invalid(`missing ) in '${text}'`);
      }
      return call(...values);
    }
    if (token === 'pi') return Math.PI;
    if (!Object.hasOwn(names, token)) return invalid(`'${token}' is not a parameter (in '${text}')`);
    return names[token];
  };
  const power = (): number => {
    const base = primary();
    return take('^') ? base ** power() : base;
  };
  const product = (): number => {
    let value = power();
    for (;;) {
      if (take('*')) value *= power();
      else if (take('/')) value /= power();
      else if (take('%')) value %= power();
      else return value;
    }
  };
  const sum = (): number => {
    let value = product();
    for (;;) {
      if (take('+')) value += product();
      else if (take('-')) value -= product();
      else return value;
    }
  };
  const value = sum();
  if (at !== list.length) return invalid(`unexpected '${list[at]}' in '${text}'`);
  if (!Number.isFinite(value)) return invalid(`'${text}' is not a finite number`);
  return value;
}

/** A number, or a string of arithmetic over the names. */
function numberOf(value: unknown, names: Readonly<Record<string, number>>, label: string, invalid: Invalid): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return arithmetic(value, names, invalid);
  return invalid(label + ' must be a number or arithmetic over the parameters');
}

/** Replaces each `${...}` in a string with its value. */
function fill(text: string, names: Readonly<Record<string, number>>, invalid: Invalid): string {
  return text.replace(/\$\{([^}]*)\}/g, (_, inner: string) => String(Number(arithmetic(inner, names, invalid).toFixed(6))));
}

function rgb(value: unknown, label: string, invalid: Invalid): Rgb {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) {
    // A hex colour is sRGB, as on a screen; vertex colours are linear.
    return [1, 3, 5].map(i => {
      const c = parseInt(value.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as Rgb;
  }
  if (Array.isArray(value) && value.length === 3 && value.every(c => typeof c === 'number' && Number.isFinite(c))) return value as Rgb;
  return invalid(label + ' must be #rrggbb or linear [r, g, b]');
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- A leaf. It grows from the origin along +X, its blade lies across Z, and it bends toward -Y. ----

/** How wide a leaf is along its length, 0 at the stem to 1 at the tip, as a share of its full width. */
const shapes: Record<string, (t: number) => number> = {
  strap: t => Math.min(1, 0.55 + t * 5) * Math.max(0, 1 - t ** 3.2) ** 0.75,
  sword: t => Math.min(1, 0.6 + t * 3.5) * Math.max(0, 1 - t) ** 0.7,
  lance: t => Math.sin(Math.PI * Math.min(1, t) ** 0.7) ** 0.85,
  ovate: t => Math.sin(Math.PI * Math.min(1, t) ** 0.62) ** 0.6,
  heart: t => Math.min(1, 0.72 + t * 2.2) * Math.max(0, 1 - t ** 1.9) ** 0.62,
};

export const leafDefaults = { length: 1, width: 0.25, arch: 30, fold: 0.2, twist: 0, segments: 5, stalk: 0, shade: 1 };

export function leafMesh(props: ContextValues, node: string): PlantMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = (name: keyof typeof leafDefaults) => {
    const value = props[name] ?? leafDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(name + ' must be a finite number');
    return value;
  };
  const length = read('length'), width = read('width'), fold = read('fold'), stalk = read('stalk'), shade = read('shade');
  const arch = read('arch') * (Math.PI / 180), twist = read('twist') * (Math.PI / 180);
  const segments = read('segments');
  if (!(length > 0) || !(width > 0)) return invalid('length and width must be positive');
  if (!Number.isInteger(segments) || segments < 1 || segments > 64) return invalid('segments must be a whole number from 1 to 64');
  if (stalk < 0) return invalid('stalk cannot be negative');
  const shape = props.shape ?? 'lance';
  const profile = typeof shape === 'string' ? shapes[shape] : undefined;
  if (!profile) return invalid('shape must be one of ' + Object.keys(shapes).join(', '));
  const base = scaled(rgb(props.color ?? '#2f6b2a', 'color', invalid), shade) as Rgb;
  const tip = props.tipColor === undefined ? base : scaled(rgb(props.tipColor, 'tipColor', invalid), shade) as Rgb;
  const rib = props.ribColor === undefined ? undefined : scaled(rgb(props.ribColor, 'ribColor', invalid), shade) as Rgb;

  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const vertex = (p: Vec3, c: Rgb) => (positions.push(...p), colors.push(...c), positions.length / 3 - 1);
  let at: Vec3 = [0, 0, 0];
  if (stalk > 0) {
    // A thin strip from the stem to the blade, in the midrib's colour.
    const half = Math.max(width * 0.04, length * 0.004), colour = rib ?? base;
    const a = vertex([0, 0, -half], colour), b = vertex([0, 0, half], colour);
    const c = vertex([stalk, 0, half], colour), d = vertex([stalk, 0, -half], colour);
    indices.push(a, b, c, a, c, d);
    at = [stalk, 0, 0];
  }
  let bend = 0;
  const rows: [number, number, number][] = [];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const heading: Vec3 = [Math.cos(bend), -Math.sin(bend), 0], normal: Vec3 = [Math.sin(bend), Math.cos(bend), 0];
    // The blade twists about its own midrib toward the tip.
    const turn = twist * t;
    const side: Vec3 = [normal[0] * -Math.sin(turn), normal[1] * -Math.sin(turn), Math.cos(turn)];
    const lifted = cross(side, heading);
    const half = k === segments ? 0 : width / 2 * (k === 0 ? profile(0) * 0.5 : profile(t));
    const lift = fold * half;
    const tone = mix(base, tip, t ** 1.4);
    const edge = (sign: number): Vec3 => [
      at[0] + side[0] * half * sign + lifted[0] * lift, at[1] + side[1] * half * sign + lifted[1] * lift,
      at[2] + side[2] * half * sign + lifted[2] * lift,
    ];
    rows.push([vertex(edge(1), tone), vertex(at, rib ? mix(rib, tone, t * 0.5) : tone), vertex(edge(-1), tone)]);
    if (k < segments) {
      at = [at[0] + heading[0] * length / segments, at[1] + heading[1] * length / segments, at[2]];
      // It bends more toward the tip, where the blade is thinner.
      bend += arch * 2 * (k + 1) / (segments * (segments + 1));
    }
  }
  for (let k = 0; k < segments; k++) {
    const [l0, c0, r0] = rows[k], [l1, c1, r1] = rows[k + 1];
    if (k === segments - 1) indices.push(l0, c0, c1, c0, r0, c1);
    else indices.push(l0, c0, c1, l0, c1, l1, c0, r0, r1, c0, r1, c1);
  }
  // A leaf is seen from above and below: every face is given again, facing the other way.
  for (let i = 0, count = indices.length; i < count; i += 3) indices.push(indices[i], indices[i + 2], indices[i + 1]);
  return { primitive: 'mesh', positions, indices, colors };
}

// ---- Tubes round curves: a stem with thickness, tapering where the curve says so. ----

type Curve = { vertices: Vec3[]; radii?: number[] };

function curvesOf(value: unknown, invalid: Invalid): Curve[] {
  const list = Array.isArray(value) && value.every(isRecord) ? value : isRecord(value) && Array.isArray(value.geometries)
    ? value.geometries : isRecord(value) ? [value] : undefined;
  if (!list) return invalid('paths must be a curve or a list of curves');
  return list.map((entry, index) => {
    if (!isRecord(entry) || !Array.isArray(entry.vertices)) return invalid(`path ${index} is not a curve`);
    const vertices = entry.vertices as unknown[];
    if (!vertices.every(p => Array.isArray(p) && p.length === 3 && p.every(c => typeof c === 'number' && Number.isFinite(c)))) {
      return invalid(`path ${index} must hold finite XYZ points`);
    }
    const radii = entry.radii;
    if (radii !== undefined && !(Array.isArray(radii) && radii.length === vertices.length
        && radii.every(r => typeof r === 'number' && r > 0 && Number.isFinite(r)))) {
      return invalid(`path ${index}: radii must give one positive radius per point`);
    }
    return { vertices: vertices as Vec3[], ...(radii !== undefined && { radii: radii as number[] }) };
  });
}

export interface TubeOptions {
  /** The radius where a curve has none of its own; curves with radii are multiplied by it. */
  readonly radius: number;
  readonly sides: number;
  /** Colour of the thick wood, and of the thin growth (below `thin` in radius). Both or neither. */
  readonly color?: Rgb;
  readonly thinColor?: Rgb;
  readonly thin?: number;
}

export function tubeMesh(paths: unknown, { radius, sides, color, thinColor, thin = 0 }: TubeOptions, node: string): PlantMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  if (!(radius > 0) || !Number.isFinite(radius)) return invalid('radius must be positive');
  if (!Number.isInteger(sides) || sides < 3 || sides > 64) return invalid('sides must be a whole number from 3 to 64');
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], colors: number[] = [];
  for (const curve of curvesOf(paths, invalid)) {
    // Points that sit on top of the one before add nothing and have no direction.
    const centers: Vec3[] = [], sizes: number[] = [];
    curve.vertices.forEach((p, i) => {
      const last = centers[centers.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) <= 1e-9) return;
      centers.push(p);
      sizes.push((curve.radii?.[i] ?? 1) * radius);
    });
    if (centers.length < 2) continue;
    const first = positions.length / 3;
    let u: Vec3 | undefined;
    centers.forEach((center, k) => {
      const tangent = normalize(sub(centers[Math.min(k + 1, centers.length - 1)], centers[Math.max(k - 1, 0)]));
      // Carry the ring's start direction along the curve, so the tube does not twist.
      const hint: Vec3 = u ?? (Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const flat = sub(hint, scaled(tangent, dot(hint, tangent)));
      u = normalize(Math.hypot(...flat) > 1e-9 ? flat : cross(tangent, Math.abs(tangent[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const v = cross(tangent, u);
      const tone = color && (sizes[k] < thin && thinColor ? thinColor : color);
      for (let j = 0; j < sides; j++) {
        const a = 2 * Math.PI * j / sides, c = Math.cos(a), s = Math.sin(a);
        const out: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
        positions.push(center[0] + out[0] * sizes[k], center[1] + out[1] * sizes[k], center[2] + out[2] * sizes[k]);
        normals.push(...out);
        if (tone) colors.push(...tone);
      }
    });
    for (let k = 0; k < centers.length - 1; k++) {
      for (let j = 0; j < sides; j++) {
        const a = first + k * sides + j, b = first + k * sides + (j + 1) % sides, c = a + sides, d = b + sides;
        indices.push(a, b, d, a, d, c);
      }
    }
    // Close the far end; the near end sits in the soil or inside the stem it branches from.
    const end = first + (centers.length - 1) * sides;
    for (let j = 1; j < sides - 1; j++) indices.push(end, end + j, end + j + 1);
  }
  return { primitive: 'mesh', positions, indices, normals, ...(color && { colors }) };
}

// ---- Stamping: one node type made afresh at every point, each point free to set some of its parameters. ----

function pointsOf(value: unknown, invalid: Invalid): unknown[] {
  const samples = isRecord(value) ? value.points ?? value.samples : value;
  if (!Array.isArray(samples)) return invalid('points must be an array or a wrapper with a points or samples array');
  return samples;
}

/** Adds a mesh to another, moved to a point's frame. Normals are dropped: the copies are shaded by face. */
function addPlaced(into: PlantMesh, mesh: PlantMesh, point: unknown, orient: Orient, invalid: Invalid): void {
  const { translate, scale, rotate } = placement(point, orient, invalid);
  // A placement's angles are the renderer's: X, then Y, then Z, each about the turned axes.
  const [sx, sy, sz] = (rotate ?? [0, 0, 0]).map(a => Math.sin(a * Math.PI / 180));
  const [cx, cy, cz] = (rotate ?? [0, 0, 0]).map(a => Math.cos(a * Math.PI / 180));
  const frame = matrix(translate, [
    [cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz],
    [-cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz],
    [sy, -sx * cy, cx * cy],
  ], scale);
  const first = into.positions.length / 3;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    into.positions.push(...transformed(frame, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]));
  }
  for (const index of mesh.indices) into.indices.push(first + index);
  if (mesh.colors) (into.colors ??= []).push(...mesh.colors);
}

function isMesh(value: unknown): value is PlantMesh {
  return isRecord(value) && value.primitive === 'mesh' && Array.isArray(value.positions) && Array.isArray(value.indices);
}

type Binding = { from: string; scale: number; offset: number };

function bindings(raw: unknown, invalid: Invalid): [string, Binding][] {
  if (raw === undefined) return [];
  if (!isRecord(raw)) return invalid('bind must be an object of parameter: point field');
  return Object.entries(raw).map(([name, value]) => {
    if (typeof value === 'string') return [name, { from: value, scale: 1, offset: 0 }];
    if (isRecord(value) && typeof value.from === 'string') {
      const scale = value.scale ?? 1, offset = value.offset ?? 0;
      if (typeof scale !== 'number' || typeof offset !== 'number') return invalid(`bind ${name}: scale and offset must be numbers`);
      return [name, { from: value.from, scale, offset }];
    }
    return invalid(`bind ${name} must name a point field, or be { from, scale?, offset? }`);
  });
}

/** A point's own field, then its `attributes`, as a number; undefined if it has neither. */
function fieldOf(point: unknown, name: string): number | undefined {
  if (!isRecord(point)) return;
  const direct = point[name], attributes = point.attributes;
  if (typeof direct === 'number') return direct;
  const held = isRecord(attributes) ? attributes[name] : undefined;
  return typeof held === 'number' ? held : undefined;
}

export function evaluateStamp(
  context: ExtensionNodeEvalContext, lookup: (type: string) => ExtensionNodeType | undefined,
): ContextValue {
  const { path, props, inputs } = context;
  const invalid = (message: string): never => fail('invalid-stamp', path + ': ' + message);
  const { orient, type } = props;
  if (!isOrient(orient)) return invalid('orient must be full, horizontal or none');
  if (typeof type !== 'string') return invalid('type must name a geometry node type, such as geo:leaf');
  const template = lookup(type);
  if (!template || type === 'geo:stamp' || type === 'geo:plant') return invalid(`cannot stamp ${type}`);
  if (props.props !== undefined && !isRecord(props.props)) return invalid('props must be an object');
  const base: Record<string, ContextValue> = {};
  for (const prop of template.props ?? []) if (prop.default !== undefined) base[prop.name] = prop.default;
  Object.assign(base, props.props);
  const bound = bindings(props.bind, invalid);
  const samples = pointsOf(inputs.points ?? props.points, invalid);
  // Points that set the same values share one copy of the template.
  const made = new Map<string, ContextValue>();
  const meshes: PlantMesh = { primitive: 'mesh', positions: [], indices: [] };
  const placed: ContextValue[] = [];
  let allMeshes = true;
  samples.forEach((point, index) => {
    const own: Record<string, ContextValue> = { ...base };
    for (const [name, { from, scale, offset }] of bound) {
      const value = fieldOf(point, from);
      if (value !== undefined) own[name] = value * scale + offset;
    }
    const key = JSON.stringify(bound.map(([name]) => own[name]));
    let geometry = made.get(key);
    if (geometry === undefined) {
      const outputs = template.evaluate({ ...context, path: `${path}/${index}`, props: own, inputs: {} });
      geometry = outputs ? outputs.geometry : undefined;
      if (!isRecord(geometry)) return invalid(`${type} gave no geometry at point ${index}`);
      made.set(key, geometry);
    }
    const wrong = (message: string) => invalid(`point ${index}: ${message}`);
    if (allMeshes && isMesh(geometry)) addPlaced(meshes, geometry, point, orient, wrong);
    else allMeshes = false;
    placed.push({ kind: 'transform', geometry, ...placement(point, orient, wrong) });
  });
  // Meshes are joined into one, so a thousand leaves are one object to draw. Anything else is placed as geo:copy does.
  return allMeshes ? meshes as unknown as ContextValue : { kind: 'merge', geometries: placed };
}

// ---- A plant: a definition (skeleton, stems, leaves) and a few numbers. ----

/** Every mesh in a geometry made of meshes and merges of them. */
function meshesIn(geometry: unknown, invalid: Invalid): PlantMesh[] {
  if (isMesh(geometry)) return [geometry];
  if (isRecord(geometry) && geometry.kind === 'merge' && Array.isArray(geometry.geometries)) {
    return geometry.geometries.flatMap(child => meshesIn(child, invalid));
  }
  return invalid('a plant can only carry nodes that give meshes');
}

export function evaluatePlant(
  context: ExtensionNodeEvalContext, lookup: (type: string) => ExtensionNodeType | undefined,
): ContextValues {
  const { path, props } = context;
  const invalid = (message: string): never => fail('invalid-plant', path + ': ' + message);
  const { kind, seed } = props;
  if (kind !== undefined && (typeof kind !== 'string' || !Object.hasOwn(plantKinds, kind))) {
    return invalid('kind must be one of ' + Object.keys(plantKinds).join(', '));
  }
  const definition = props.definition ?? (kind === undefined ? undefined : plantKinds[kind as string]);
  if (!isRecord(definition)) return invalid('set kind to a built-in plant, or definition to an object (see the specification)');
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  const { skeleton, stems = {}, leaves = {}, derive = {}, params = {} } = definition;
  if (!isRecord(skeleton) || !isRecord(stems) || !isRecord(leaves) || !isRecord(derive) || !isRecord(params)) {
    return invalid('skeleton, stems, leaves, derive and params must be objects');
  }
  if (props.params !== undefined && !isRecord(props.params)) return invalid('params must be an object');

  // The numbers a definition is written over: its own defaults, then what the node sets.
  const names: Record<string, number> = { seed };
  for (const [name, value] of Object.entries(params)) {
    const initial = isRecord(value) ? value.default : value;
    if (typeof initial !== 'number' || !Number.isFinite(initial)) return invalid(`params.${name} needs a numeric default`);
    names[name] = initial;
  }
  const given: Record<string, unknown> = { ...(props.params as object | undefined) };
  for (const name of ['height', 'spread', 'age', 'thickness'] as const) if (props[name] !== undefined) given[name] = props[name];
  for (const [name, value] of Object.entries(given)) {
    if (!Object.hasOwn(names, name)) return invalid(`this plant has no parameter '${name}'`);
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(`${name} must be a finite number`);
    const limits = params[name];
    names[name] = isRecord(limits)
      ? Math.max(typeof limits.min === 'number' ? limits.min : -Infinity, Math.min(typeof limits.max === 'number' ? limits.max : Infinity, value))
      : value;
  }
  for (const [name, text] of Object.entries(derive)) names[name] = numberOf(text, names, `derive.${name}`, invalid);

  // The skeleton: Vim3D's own L-system, marking where each kind of leaf goes.
  const { axiom, rules = [] } = skeleton;
  if (typeof axiom !== 'string') return invalid('skeleton.axiom must be a string');
  if (!Array.isArray(rules) || !rules.every(rule => typeof rule === 'string')) return invalid('skeleton.rules must be strings');
  const marks = Object.keys(leaves).join('');
  if (!/^[A-Za-z]*$/.test(marks) || Object.keys(leaves).some(key => key.length !== 1)) return invalid('each leaf is keyed by the one letter that marks it');
  const grown = lsystem({ path: path + '/skeleton', props: {
    axiom: fill(axiom, names, invalid), rules: (rules as string[]).map(rule => fill(rule, names, invalid)), marks, seed,
    generations: Math.round(numberOf(skeleton.generations ?? 1, names, 'skeleton.generations', invalid)),
    angle: numberOf(skeleton.angle ?? 25, names, 'skeleton.angle', invalid),
    step: numberOf(skeleton.step ?? 1, names, 'skeleton.step', invalid),
  } });

  // The fit: the skeleton is stretched so it stands `height` tall and `spread` wide, whatever the rules drew.
  // Stem thickness and leaf size are left as the definition gave them.
  type Mark = { position: Vec3; tangent: Vec3; up: Vec3; symbol: string; value?: number; radius: number };
  let polylines = grown.polylines as unknown as { primitive: 'curve'; vertices: Vec3[]; radii?: number[] }[];
  let points = grown.points as unknown as Mark[];
  if ((definition.fit ?? true) && Object.hasOwn(names, 'height') && Object.hasOwn(names, 'spread')) {
    let top = 0, reach = 0;
    for (const p of [...polylines.flatMap(line => line.vertices), ...points.map(mark => mark.position)]) {
      top = Math.max(top, p[1]);
      reach = Math.max(reach, Math.hypot(p[0], p[2]));
    }
    const sy = top > 1e-9 ? names.height / top : 1, sxz = reach > 1e-9 ? names.spread / 2 / reach : 1;
    const fit = (p: Vec3): Vec3 => [p[0] * sxz, p[1] * sy, p[2] * sxz];
    polylines = polylines.map(line => ({ ...line, vertices: line.vertices.map(fit) }));
    points = points.map(mark => ({ ...mark, position: fit(mark.position), tangent: normalize(fit(mark.tangent)) }));
  }

  // Stems: one tube round every line of the skeleton.
  const stemMesh = tubeMesh(polylines, {
    radius: numberOf(stems.radius ?? 1, names, 'stems.radius', invalid),
    sides: Math.round(numberOf(stems.sides ?? 6, names, 'stems.sides', invalid)),
    color: rgb(stems.color ?? '#6f5a3c', 'stems.color', invalid),
    thinColor: rgb(stems.thinColor ?? stems.color ?? '#6f5a3c', 'stems.thinColor', invalid),
    thin: numberOf(stems.thin ?? 0, names, 'stems.thin', invalid),
  }, path + '/stems');

  // Leaves: each kind is a leaf made afresh at each of its marks. A mark's value scales the length, and `vary` gives
  // every leaf its own share of chance, from the plant's seed.
  const random = seededRandom(seed * 7919 + 13);
  const leafMeshes: PlantMesh = { primitive: 'mesh', positions: [], indices: [], colors: [] };
  for (const [symbol, raw] of Object.entries(leaves)) {
    if (!isRecord(raw)) return invalid(`leaves.${symbol} must be an object`);
    const { vary = {}, droop = true, type = 'geo:leaf', bind, ...rest } = raw;
    if (!isRecord(vary)) return invalid(`leaves.${symbol}.vary must be an object`);
    if (type !== 'geo:leaf') {
      // Something other than a leaf at each mark: any geometry node, a whole plant included (a frond, a flower).
      // It is made once for each set of values its marks give it, and copied to the marks that share them.
      const template = typeof type === 'string' && type !== 'geo:stamp' ? lookup(type) : undefined;
      if (!template) return invalid(`leaves.${symbol}.type must name a geometry node type`);
      const defaults: Record<string, ContextValue> = {};
      for (const prop of template.props ?? []) if (prop.default !== undefined) defaults[prop.name] = prop.default;
      const bound = bindings(bind, invalid);
      const made = new Map<string, PlantMesh[]>();
      for (const [index, point] of points.entries()) {
        if (point.symbol !== symbol) continue;
        const own: Record<string, ContextValue> = { ...defaults, ...rest as Record<string, ContextValue> };
        for (const [name, { from, scale, offset }] of bound) {
          const value = from === 'index' ? index : fieldOf(point, from);
          if (value !== undefined) own[name] = value * scale + offset;
        }
        const key = JSON.stringify(bound.map(([name]) => own[name]));
        let parts = made.get(key);
        if (!parts) {
          const outputs = template.evaluate({ ...context, path: `${path}/leaves/${symbol}/${index}`, props: own, inputs: {} });
          parts = meshesIn(outputs ? outputs.geometry : undefined, invalid);
          made.set(key, parts);
        }
        for (const part of parts) {
          if (!part.colors) return invalid(`leaves.${symbol}: ${type} gives a mesh without colours`);
          addPlaced(leafMeshes, part, point, 'full', message => invalid(`mark ${index}: ${message}`));
        }
      }
      continue;
    }
    const base: Record<string, ContextValue> = {};
    for (const [name, value] of Object.entries(rest)) {
      base[name] = Object.hasOwn(leafDefaults, name)
        ? numberOf(value, names, `leaves.${symbol}.${name}`, invalid) : value as ContextValue;
    }
    for (const [index, point] of points.entries()) {
      if (point.symbol !== symbol) continue;
      const own: Record<string, ContextValue> = { ...leafDefaults, ...base };
      if (point.value !== undefined) own.length = (own.length as number) * point.value;
      for (const [name, amount] of Object.entries(vary)) {
        if (!Object.hasOwn(leafDefaults, name) || typeof amount !== 'number') return invalid(`leaves.${symbol}.vary.${name} must be a number for a leaf value`);
        const chance = random() * 2 - 1;
        // Twist has no size of its own to vary about: its amount is the most it turns, either way, in degrees.
        own[name] = name === 'twist' ? (own.twist as number) + amount * chance : (own[name] as number) * (1 + amount * chance);
      }
      // A drooping leaf bends toward the ground whichever way its stem rolled; otherwise it keeps the turtle's up.
      const { tangent } = point;
      const placed = droop && Math.abs(tangent[1]) < 0.98 ? { ...point, up: [0, 1, 0] } : point;
      addPlaced(leafMeshes, leafMesh(own, `${path}/leaves/${symbol}/${index}`), placed, 'full', message => invalid(`leaf ${index}: ${message}`));
    }
  }
  return freeze({
    geometry: { kind: 'merge', geometries: [stemMesh, leafMeshes] as unknown as ContextValue[] },
    stems: stemMesh as unknown as ContextValue, leaves: leafMeshes as unknown as ContextValue,
    points: points as unknown as ContextValue, polylines: polylines as unknown as ContextValue,
  });
}
