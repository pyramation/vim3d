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
export type PlantMesh = {
  primitive: 'mesh'; positions: number[]; indices: number[]; normals?: number[]; colors?: number[]; uvs?: number[];
};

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
  round: t => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
  needle: t => Math.max(0, 1 - t ** 4),
  spoon: t => Math.sin(Math.PI * Math.min(1, t) ** 1.7) ** 0.7,
};

export const leafDefaults = {
  length: 1, width: 0.25, arch: 30, fold: 0.2, twist: 0, segments: 5, stalk: 0, shade: 1,
  lobes: 0, lobeDepth: 0.5, wave: 0, veins: 0,
};

/** Corners across the blade: edge, midrib, edge; and half-way points when there is detail to carry. */
const plain = [1, 0, -1], detailed = [1, 0.5, 0, -0.5, -1];

export function leafMesh(props: ContextValues, node: string): PlantMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = (name: keyof typeof leafDefaults) => {
    const value = props[name] ?? leafDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(name + ' must be a finite number');
    return value;
  };
  const length = read('length'), width = read('width'), fold = read('fold'), stalk = read('stalk'), shade = read('shade');
  const arch = read('arch') * (Math.PI / 180), twist = read('twist') * (Math.PI / 180);
  const lobes = read('lobes'), lobeDepth = read('lobeDepth'), wave = read('wave'), veins = read('veins');
  if (!(length > 0) || !(width > 0)) return invalid('length and width must be positive');
  if (!Number.isInteger(read('segments')) || read('segments') < 1 || read('segments') > 64) {
    return invalid('segments must be a whole number from 1 to 64');
  }
  if (!Number.isInteger(lobes) || lobes < 0 || lobes > 16) return invalid('lobes must be a whole number from 0 to 16');
  if (lobeDepth < 0 || lobeDepth > 1) return invalid('lobeDepth must be from 0 to 1');
  if (stalk < 0 || veins < 0) return invalid('stalk and veins cannot be negative');
  // Lobes and veins need enough rows to show.
  const segments = Math.min(64, Math.max(read('segments'), lobes * 6, Math.ceil(veins) * 2));
  const shape = props.shape ?? 'lance';
  const profile = typeof shape === 'string' ? shapes[shape] : undefined;
  if (!profile) return invalid('shape must be one of ' + Object.keys(shapes).join(', '));
  const colour = (name: string) => props[name] === undefined ? undefined : scaled(rgb(props[name], name, invalid), shade) as Rgb;
  const base = colour('color') ?? scaled(rgb('#2f6b2a', 'color', invalid), shade) as Rgb;
  const tip = colour('tipColor') ?? base, rib = colour('ribColor'), edge = colour('edgeColor');

  const across = veins || wave || edge ? detailed : plain;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uvs: number[] = [];
  const vertex = (p: Vec3, c: Rgb, u: number, v: number) => {
    positions.push(p[0], p[1], p[2]);
    colors.push(c[0], c[1], c[2]);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  let at: Vec3 = [0, 0, 0];
  if (stalk > 0) {
    // A thin strip from the stem to the blade, in the midrib's colour.
    const half = Math.max(width * 0.04, length * 0.004), tone = rib ?? base;
    const a = vertex([0, 0, -half], tone, 0.5, 0), b = vertex([0, 0, half], tone, 0.5, 0);
    const c = vertex([stalk, 0, half], tone, 0.5, 0), d = vertex([stalk, 0, -half], tone, 0.5, 0);
    indices.push(a, b, c, a, c, d);
    at = [stalk, 0, 0];
  }
  let bend = 0;
  const rows: number[][] = [];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const heading: Vec3 = [Math.cos(bend), -Math.sin(bend), 0], normal: Vec3 = [Math.sin(bend), Math.cos(bend), 0];
    // The blade twists about its own midrib toward the tip.
    const turn = twist * t;
    const side: Vec3 = [normal[0] * -Math.sin(turn), normal[1] * -Math.sin(turn), Math.cos(turn)];
    const lifted = cross(side, heading);
    // Lobes cut notches into the outline: full width between them, `lobeDepth` of it gone at each notch.
    // The notches are narrow slits; the lobes between them keep their width.
    const notch = lobes ? 1 - lobeDepth * (0.5 + 0.5 * Math.cos(2 * Math.PI * lobes * t)) ** 3 : 1;
    const half = Math.max(width * 0.02, width / 2 * profile(t) * notch);
    const tone = mix(base, tip, t ** 1.4);
    // Side veins: thin bands of the midrib's colour running out from it.
    const vein = veins && rib ? Math.abs(Math.sin(Math.PI * veins * t)) ** 8 * 0.7 : 0;
    rows.push(across.map(offset => {
      const out = Math.abs(offset);
      const lift = fold * half * out + wave * width * 0.5 * out * out * Math.sin(t * 6 * Math.PI + (offset > 0 ? 0 : 1.7));
      let shade = tone;
      if (edge) shade = mix(shade, edge, out * out);
      if (rib) shade = offset === 0 ? mix(rib, tone, t * 0.5) : out === 0.5 ? mix(shade, rib, vein) : shade;
      return vertex([
        at[0] + side[0] * half * offset + lifted[0] * lift, at[1] + side[1] * half * offset + lifted[1] * lift,
        at[2] + side[2] * half * offset + lifted[2] * lift,
      ], shade, (offset + 1) / 2, t);
    }));
    if (k < segments) {
      at = [at[0] + heading[0] * length / segments, at[1] + heading[1] * length / segments, at[2]];
      // It bends more toward the tip, where the blade is thinner.
      bend += arch * 2 * (k + 1) / (segments * (segments + 1));
    }
  }
  for (let k = 0; k < segments; k++) {
    for (let j = 0; j < across.length - 1; j++) {
      const a = rows[k][j], b = rows[k][j + 1], c = rows[k + 1][j], d = rows[k + 1][j + 1];
      indices.push(a, b, d, a, d, c);
    }
  }
  // A leaf is seen from above and below: every face is given again, facing the other way.
  for (let i = 0, count = indices.length; i < count; i += 3) indices.push(indices[i], indices[i + 2], indices[i + 1]);
  return { primitive: 'mesh', positions, indices, colors, uvs };
}

// ---- A flower and a fruit. Both sit at the end of a stem that runs along +X. ----

export const flowerDefaults = {
  petals: 5, length: 0.1, width: 0.05, open: 65, curl: 25, layers: 1, center: 0.02, fold: 0.15, shade: 1,
};

export function flowerMesh(props: ContextValues, node: string): PlantMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = (name: keyof typeof flowerDefaults) => {
    const value = props[name] ?? flowerDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(name + ' must be a finite number');
    return value;
  };
  const petals = read('petals'), layers = read('layers'), center = read('center'), shade = read('shade');
  if (!Number.isInteger(petals) || petals < 1 || petals > 64) return invalid('petals must be a whole number from 1 to 64');
  if (!Number.isInteger(layers) || layers < 1 || layers > 6) return invalid('layers must be a whole number from 1 to 6');
  if (center < 0) return invalid('center cannot be negative');
  const mesh: PlantMesh = { primitive: 'mesh', positions: [], indices: [], colors: [], uvs: [] };
  for (let layer = 0; layer < layers; layer++) {
    // Inner layers are smaller and stand more upright.
    const inward = layer / layers;
    const open = read('open') * (1 - inward * 0.6) * (Math.PI / 180);
    const petal = leafMesh({
      length: read('length') * (1 - inward * 0.35), width: read('width') * (1 - inward * 0.3), arch: read('curl'),
      fold: read('fold'), shade, segments: 4, shape: props.shape ?? 'spoon', color: props.color ?? '#f4f1ea',
      ...(props.tipColor !== undefined && { tipColor: props.tipColor }),
      ...(props.edgeColor !== undefined && { edgeColor: props.edgeColor }),
    }, node);
    for (let k = 0; k < petals; k++) {
      const a = 2 * Math.PI * (k + layer * 0.5) / petals;
      const out: Vec3 = [0, Math.cos(a), Math.sin(a)];
      addPlaced(mesh, petal, {
        position: [0, out[1] * center * 0.6, out[2] * center * 0.6],
        tangent: [Math.cos(open), out[1] * Math.sin(open), out[2] * Math.sin(open)], up: [1, 0, 0],
      }, 'full', invalid);
    }
  }
  if (center > 0) {
    // The middle: a low dome.
    const tone = scaled(rgb(props.centerColor ?? '#e0b020', 'centerColor', invalid), shade) as Rgb;
    const first = mesh.positions.length / 3, around = 8;
    const add = (p: Vec3, k: number) => {
      mesh.positions.push(...p);
      mesh.colors!.push(tone[0] * k, tone[1] * k, tone[2] * k);
      mesh.uvs!.push(0.5, 0.5);
    };
    add([center * 0.7, 0, 0], 1);
    for (let k = 0; k < around; k++) {
      const a = 2 * Math.PI * k / around;
      add([center * 0.35, Math.cos(a) * center * 0.8, Math.sin(a) * center * 0.8], 0.85);
      add([0, Math.cos(a) * center, Math.sin(a) * center], 0.6);
    }
    for (let k = 0; k < around; k++) {
      const a = first + 1 + k * 2, b = first + 1 + (k + 1) % around * 2;
      mesh.indices.push(first, a, b, a, a + 1, b + 1, a, b + 1, b);
    }
  }
  return mesh;
}

export const fruitDefaults = { size: 0.08, length: 1, stalk: 0.02, shade: 1, sides: 8 };

/** A fruit hanging from the origin toward -Y: a stalk, then a rounded body. */
export function fruitMesh(props: ContextValues, node: string): PlantMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = (name: keyof typeof fruitDefaults) => {
    const value = props[name] ?? fruitDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(name + ' must be a finite number');
    return value;
  };
  const size = read('size'), long = read('length'), stalk = read('stalk'), shade = read('shade'), sides = read('sides');
  if (!(size > 0) || !(long > 0) || stalk < 0) return invalid('size and length must be positive');
  if (!Number.isInteger(sides) || sides < 4 || sides > 32) return invalid('sides must be a whole number from 4 to 32');
  const body = scaled(rgb(props.color ?? '#d9772b', 'color', invalid), shade) as Rgb;
  const blush = props.tipColor === undefined ? body : scaled(rgb(props.tipColor, 'tipColor', invalid), shade) as Rgb;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], normals: number[] = [];
  const rings = Math.max(4, sides / 2 | 0), radius = size / 2, height = size * long;
  for (let i = 0; i <= rings; i++) {
    const v = i / rings, polar = Math.PI * v;
    const tone = mix(body, blush, v ** 1.5);
    for (let j = 0; j < sides; j++) {
      const a = 2 * Math.PI * j / sides;
      const n: Vec3 = [Math.sin(polar) * Math.cos(a), Math.cos(polar), Math.sin(polar) * Math.sin(a)];
      positions.push(n[0] * radius, -stalk - height / 2 + n[1] * height / 2, n[2] * radius);
      normals.push(...normalize([n[0] / radius, n[1] / (height / 2), n[2] / radius]));
      colors.push(...tone);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
      if (i > 0) indices.push(a, b, d);
      if (i < rings - 1) indices.push(a, d, c);
    }
  }
  return { primitive: 'mesh', positions, indices, colors, normals };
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
  /** Bark: how deep the furrows are as a share of the radius, how many run round the stem, and their colour. */
  readonly bark?: number;
  readonly ridges?: number;
  readonly barkColor?: Rgb;
  /** How much wider the first curve is where it starts: a trunk spreading into the ground. */
  readonly flare?: number;
}

/** A fixed number from -1 to 1 for three whole numbers, so bark is the same every time. */
function scatter(a: number, b: number, c: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(c + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 0x7fffffff - 1;
}

export function tubeMesh(paths: unknown, options: TubeOptions, node: string): PlantMesh {
  const { radius, sides, color, thinColor, thin = 0, bark = 0, ridges = 0, flare = 0 } = options;
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  if (!(radius > 0) || !Number.isFinite(radius)) return invalid('radius must be positive');
  if (!Number.isInteger(sides) || sides < 3 || sides > 64) return invalid('sides must be a whole number from 3 to 64');
  if (!(bark >= 0 && bark <= 1) || !(ridges >= 0) || !(flare >= 0)) return invalid('bark is from 0 to 1; ridges and flare cannot be negative');
  const barkColor = options.barkColor ?? (color && scaled(color, 0.55) as Rgb);
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], colors: number[] = [], uvs: number[] = [];
  const stride = sides + 1;
  curvesOf(paths, invalid).forEach((curve, which) => {
    // Points that sit on top of the one before add nothing and have no direction.
    const centers: Vec3[] = [], sizes: number[] = [];
    curve.vertices.forEach((p, i) => {
      const last = centers[centers.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) <= 1e-9) return;
      centers.push(p);
      sizes.push((curve.radii?.[i] ?? 1) * radius);
    });
    if (centers.length < 2) return;
    if (bark) {
      // Bark needs rings close enough together to show: long stretches of thick wood are cut into shorter ones.
      for (let k = centers.length - 2; k >= 0; k--) {
        const a = centers[k], b = centers[k + 1], thickest = Math.max(sizes[k], sizes[k + 1]);
        if (thickest < thin) continue;
        const pieces = Math.min(16, Math.floor(Math.hypot(...sub(b, a)) / (thickest * 2.5)));
        for (let i = pieces - 1; i >= 1; i--) {
          const s = i / pieces;
          centers.splice(k + 1, 0, [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]);
          sizes.splice(k + 1, 0, sizes[k] + (sizes[k + 1 + (pieces - 1 - i)] - sizes[k]) * s);
        }
      }
    }
    const first = positions.length / 3;
    let u: Vec3 | undefined, travelled = 0;
    centers.forEach((center, k) => {
      if (k) travelled += Math.hypot(...sub(center, centers[k - 1]));
      const tangent = normalize(sub(centers[Math.min(k + 1, centers.length - 1)], centers[Math.max(k - 1, 0)]));
      // Carry the ring's start direction along the curve, so the tube does not twist.
      const hint: Vec3 = u ?? (Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const flat = sub(hint, scaled(tangent, dot(hint, tangent)));
      u = normalize(Math.hypot(...flat) > 1e-9 ? flat : cross(tangent, Math.abs(tangent[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const v = cross(tangent, u);
      const thick = sizes[k] >= thin;
      const tone = color && (thick || !thinColor ? color : thinColor);
      const size = sizes[k] * (which === 0 && flare ? 1 + flare * Math.exp(-travelled / (sizes[0] * 3)) : 1);
      for (let j = 0; j <= sides; j++) {
        const a = 2 * Math.PI * j / sides, c = Math.cos(a), s = Math.sin(a);
        const out: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
        // Bark on the thick wood: furrows that run up the stem, wandering a little, and roughness between them.
        let furrow = 0, rough = 0;
        if (bark && thick) {
          rough = scatter(j % sides, k, which);
          furrow = ridges ? 0.5 + 0.5 * Math.cos(ridges * a + travelled / sizes[k] * 0.35 + scatter(k >> 1, which, 7) * 0.9) : 0.5 + 0.5 * rough;
        }
        const r = size * (1 + bark * (0.5 - furrow) + bark * 0.3 * rough);
        positions.push(center[0] + out[0] * r, center[1] + out[1] * r, center[2] + out[2] * r);
        normals.push(out[0], out[1], out[2]);
        uvs.push(j / sides, travelled);
        if (tone) {
          const shade = bark && thick && barkColor ? mix(tone, barkColor, Math.max(0, Math.min(1, furrow * 0.85 + rough * 0.15))) : tone;
          colors.push(shade[0], shade[1], shade[2]);
        }
      }
    });
    for (let k = 0; k < centers.length - 1; k++) {
      for (let j = 0; j < sides; j++) {
        const a = first + k * stride + j, b = a + 1, c = a + stride, d = b + stride;
        indices.push(a, b, d, a, d, c);
      }
    }
    // Close the far end; the near end sits in the soil or inside the stem it branches from.
    const end = first + (centers.length - 1) * stride;
    for (let j = 1; j < sides - 1; j++) indices.push(end, end + j, end + j + 1);
  });
  return { primitive: 'mesh', positions, indices, normals, uvs, ...(color && { colors }) };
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
    const p = transformed(frame, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    into.positions.push(p[0], p[1], p[2]);
  }
  for (const index of mesh.indices) into.indices.push(first + index);
  if (mesh.colors) {
    const colors = into.colors ??= [];
    for (const c of mesh.colors) colors.push(c);
  }
  // Texture coordinates are kept only while every mesh added has them.
  if (mesh.uvs && (into.uvs?.length ?? 0) === first * 2) {
    const uvs = into.uvs ??= [];
    for (const c of mesh.uvs) uvs.push(c);
  } else delete into.uvs;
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
    // How far a shoot bends toward the ground at each step; below zero it reaches up.
    bend: numberOf(skeleton.gravity ?? 0, names, 'skeleton.gravity', invalid),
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
    bark: numberOf(stems.bark ?? 0, names, 'stems.bark', invalid),
    ridges: Math.round(numberOf(stems.ridges ?? 0, names, 'stems.ridges', invalid)),
    flare: numberOf(stems.flare ?? 0, names, 'stems.flare', invalid),
    ...(stems.barkColor !== undefined && { barkColor: rgb(stems.barkColor, 'stems.barkColor', invalid) }),
  }, path + '/stems');

  // Leaves: each kind is a leaf made afresh at each of its marks. A mark's value scales the length, and `vary` gives
  // every leaf its own share of chance, from the plant's seed.
  const random = seededRandom(seed * 7919 + 13);
  const leafMeshes: PlantMesh = { primitive: 'mesh', positions: [], indices: [], colors: [] };
  for (const [symbol, raw] of Object.entries(leaves)) {
    if (!isRecord(raw)) return invalid(`leaves.${symbol} must be an object`);
    const { vary = {}, type = 'geo:leaf', bind, ...rest } = raw;
    // Leaves and fruit hang toward the ground whichever way their stem has rolled, unless told not to.
    const droop = raw.droop ?? (type === 'geo:leaf' || type === 'geo:fruit');
    delete rest.droop;
    if (!isRecord(vary)) return invalid(`leaves.${symbol}.vary must be an object`);
    if (type !== 'geo:leaf') {
      // Something other than a leaf at each mark: any geometry node, a whole plant included (a frond, a flower).
      // It is made once for each set of values its marks give it, and copied to the marks that share them.
      const template = typeof type === 'string' && type !== 'geo:stamp' ? lookup(type) : undefined;
      if (!template) return invalid(`leaves.${symbol}.type must name a geometry node type`);
      const defaults: Record<string, ContextValue> = {};
      for (const prop of template.props ?? []) {
        if (prop.default !== undefined) defaults[prop.name] = prop.default;
        // A number can be given as arithmetic over the plant's parameters.
        if (prop.type === 'number' && typeof rest[prop.name] === 'string') {
          rest[prop.name] = numberOf(rest[prop.name], names, `leaves.${symbol}.${prop.name}`, invalid);
        }
      }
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
        // A mark's value is the size of what stands on it; fruit and the like hang straight down.
        const hung = droop
          ? { position: point.position, tangent: Math.abs(point.tangent[1]) < 0.98 ? [point.tangent[0], 0, point.tangent[2]] : [1, 0, 0], up: [0, 1, 0] }
          : point;
        const placed = point.value === undefined ? hung : { ...hung, scale: point.value };
        for (const part of parts) {
          if (!part.colors) return invalid(`leaves.${symbol}: ${type} gives a mesh without colours`);
          addPlaced(leafMeshes, part, placed, 'full', message => invalid(`mark ${index}: ${message}`));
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
