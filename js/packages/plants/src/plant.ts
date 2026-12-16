import {
  arithmetic, type ContextValue, type ContextValues, type ExtensionNodeEvalContext, type ExtensionNodeType, fail, freeze, isOrient,
  isRecord, lsystem, type Orient, placement, seededRandom, type Vec3, vector,
} from '@vim3d/core';

import { barkImage, type BarkPattern, barkPatterns } from './bark-image.js';
import { type CrownShape, crownShapes, growCrown } from './crown.js';
import { type LeafImage, leafImage, type Venation, venations } from './leaf-image.js';
import { plantKinds } from './plant-kinds.js';

// Held here because looking `Math` up as a global in every inner loop is slow where globals are wrapped, as they are
// under a test runner.
const math = Math;

const { cross, dot, matrix, normalize, point: transformed, scale: scaled, sub } = vector;

type Invalid = (message: string) => never;
type Rgb = [number, number, number];
export type PlantMesh = {
  primitive: 'mesh'; positions: number[]; indices: number[]; normals?: number[]; colors?: number[]; uvs?: number[];
  /** An image the mesh is drawn with: its colours, and where it is see-through. Both faces are then drawn. */
  image?: LeafImage;
};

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
  strap: t => math.min(1, 0.55 + t * 5) * math.max(0, 1 - t ** 3.2) ** 0.75,
  sword: t => math.min(1, 0.6 + t * 3.5) * math.max(0, 1 - t) ** 0.7,
  lance: t => math.sin(math.PI * math.min(1, t) ** 0.7) ** 0.85,
  ovate: t => math.sin(math.PI * math.min(1, t) ** 0.62) ** 0.6,
  heart: t => math.min(1, 0.72 + t * 2.2) * math.max(0, 1 - t ** 1.9) ** 0.62,
  round: t => math.sqrt(math.max(0, 1 - (2 * t - 1) ** 2)),
  needle: t => math.max(0, 1 - t ** 4),
  spoon: t => math.sin(math.PI * math.min(1, t) ** 1.7) ** 0.7,
};
/** The names of the leaf and petal shapes. */
export const leafShapes: readonly string[] = Object.keys(shapes);

/** sRGB bytes of a colour, for an image. */
function bytes(value: unknown, label: string, invalid: Invalid): [number, number, number] {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
  return rgb(value, label, invalid).map(c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)) as [number, number, number];
}

export const leafDefaults = {
  length: 1, width: 0.25, arch: 30, fold: 0.2, twist: 0, segments: 5, stalk: 0, shade: 1,
  lobes: 0, lobeDepth: 0.5, wave: 0, veins: 0, teeth: 0, toothDepth: 0.15, holes: 0, resolution: 128,
  baseTaper: 0.6, tipTaper: 1,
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
  const arch = read('arch') * (math.PI / 180), twist = read('twist') * (math.PI / 180);
  const lobes = read('lobes'), lobeDepth = read('lobeDepth'), wave = read('wave'), veins = read('veins');
  if (!(length > 0) || !(width > 0)) return invalid('length and width must be positive');
  if (!Number.isInteger(read('segments')) || read('segments') < 1 || read('segments') > 64) {
    return invalid('segments must be a whole number from 1 to 64');
  }
  if (!Number.isInteger(lobes) || lobes < 0 || lobes > 16) return invalid('lobes must be a whole number from 0 to 16');
  if (lobeDepth < 0 || lobeDepth > 1) return invalid('lobeDepth must be from 0 to 1');
  if (stalk < 0 || veins < 0) return invalid('stalk and veins cannot be negative');
  // Lobes and veins need enough rows to show.
  const segments = math.min(64, math.max(read('segments'), lobes * 6, props.ribColor === undefined ? 0 : math.ceil(veins) * 2));
  const shape = props.shape ?? 'lance';
  // `taper` is the outline as two numbers: how slowly it widens from the stalk and how slowly it narrows to the tip.
  const baseTaper = read('baseTaper'), tipTaper = read('tipTaper');
  if (!(baseTaper > 0) || !(tipTaper > 0)) return invalid('baseTaper and tipTaper must be positive');
  const widest = baseTaper / (baseTaper + tipTaper), most = widest ** baseTaper * (1 - widest) ** tipTaper;
  const profile = shape === 'taper' ? (t: number) => math.max(0, t) ** baseTaper * math.max(0, 1 - t) ** tipTaper / most
    : typeof shape === 'string' ? shapes[shape] : undefined;
  if (!profile) return invalid('shape must be taper or one of ' + Object.keys(shapes).join(', '));
  const detail = props.detail ?? 'mesh';
  if (detail !== 'mesh' && detail !== 'image') return invalid('detail must be mesh or image');
  if (detail === 'image') return imageLeaf(props, profile, { length, width, fold, stalk, shade, arch, twist, segments: read('segments'), lobes, lobeDepth, veins }, read, invalid);
  const colour = (name: string) => props[name] === undefined ? undefined : scaled(rgb(props[name], name, invalid), shade) as Rgb;
  const base = colour('color') ?? scaled(rgb('#2f6b2a', 'color', invalid), shade) as Rgb;
  const tip = colour('tipColor') ?? base, rib = colour('ribColor'), edge = colour('edgeColor');

  const across = (veins && rib) || wave || edge ? detailed : plain;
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
    const half = math.max(width * 0.04, length * 0.004), tone = rib ?? base;
    const a = vertex([0, 0, -half], tone, 0.5, 0), b = vertex([0, 0, half], tone, 0.5, 0);
    const c = vertex([stalk, 0, half], tone, 0.5, 0), d = vertex([stalk, 0, -half], tone, 0.5, 0);
    indices.push(a, b, c, a, c, d);
    at = [stalk, 0, 0];
  }
  let bend = 0;
  const rows: number[][] = [];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const heading: Vec3 = [math.cos(bend), -math.sin(bend), 0], normal: Vec3 = [math.sin(bend), math.cos(bend), 0];
    // The blade twists about its own midrib toward the tip.
    const turn = twist * t;
    const side: Vec3 = [normal[0] * -math.sin(turn), normal[1] * -math.sin(turn), math.cos(turn)];
    const lifted = cross(side, heading);
    // Lobes cut notches into the outline: full width between them, `lobeDepth` of it gone at each notch.
    // The notches are narrow slits; the lobes between them keep their width.
    const notch = lobes ? 1 - lobeDepth * (0.5 + 0.5 * math.cos(2 * math.PI * lobes * t)) ** 3 : 1;
    const half = math.max(width * 0.02, width / 2 * profile(t) * notch);
    const tone = mix(base, tip, t ** 1.4);
    // Side veins: thin bands of the midrib's colour running out from it.
    const vein = veins && rib ? math.abs(math.sin(math.PI * veins * t)) ** 8 * 0.7 : 0;
    rows.push(across.map(offset => {
      const out = math.abs(offset);
      const lift = fold * half * out + wave * width * 0.5 * out * out * math.sin(t * 6 * math.PI + (offset > 0 ? 0 : 1.7));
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

/**
 * A leaf whose outline, veins and colours are an image: the mesh is a plain strip as wide as the blade's widest
 * point, bent and folded like any leaf, and the image cuts the outline out of it.
 */
function imageLeaf(
  props: ContextValues, profile: (t: number) => number, size: Record<string, number>,
  read: (name: keyof typeof leafDefaults) => number, invalid: Invalid,
): PlantMesh {
  const { length, width, fold, stalk, shade, arch, twist, lobes, lobeDepth, veins } = size;
  const venation = (props.venation ?? 'pinnate') as Venation;
  if (!venations.includes(venation)) return invalid('venation must be one of ' + venations.join(', '));
  const teeth = read('teeth'), toothDepth = read('toothDepth'), holes = read('holes'), resolution = read('resolution');
  if (!Number.isInteger(resolution) || resolution < 16 || resolution > 512) return invalid('resolution must be a whole number from 16 to 512');
  if (teeth < 0 || toothDepth < 0 || toothDepth > 1 || holes < 0 || holes > 1) return invalid('teeth, toothDepth and holes are out of range');
  const seed = props.seed ?? 0;
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  const color = bytes(props.color ?? '#2f6b2a', 'color', invalid);
  const look = {
    // Leaves of one kind differ a little in size but share one image, drawn at the kind's own proportions.
    profile, aspect: typeof props.proportion === 'number' && props.proportion > 0 ? props.proportion : width / length, lobes, lobeDepth, teeth, toothDepth, venation, veins: veins || 6, holes, color,
    tipColor: props.tipColor === undefined ? color : bytes(props.tipColor, 'tipColor', invalid),
    // Without a colour of their own, veins are a paler shade of the leaf.
    veinColor: props.veinColor ?? props.ribColor
      ? bytes(props.veinColor ?? props.ribColor, 'veinColor', invalid)
      : color.map(c => math.min(255, c * 1.35 + 28)) as [number, number, number],
    ...(props.edgeColor !== undefined && { edgeColor: bytes(props.edgeColor, 'edgeColor', invalid) }),
    seed, resolution,
  };
  const key = JSON.stringify([props.shape ?? 'lance', read('baseTaper'), read('tipTaper'), look]);
  const image = leafImage(look, key);

  // Few rows are needed: the strip only has to carry the bend.
  const segments = math.max(1, math.min(size.segments, 8));
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uvs: number[] = [];
  let at: Vec3 = [stalk, 0, 0], bend = 0;
  for (let k = 0; k <= segments; k++) {
    const t = k / segments, turn = twist * t;
    const heading: Vec3 = [math.cos(bend), -math.sin(bend), 0], normal: Vec3 = [math.sin(bend), math.cos(bend), 0];
    const side: Vec3 = [normal[0] * -math.sin(turn), normal[1] * -math.sin(turn), math.cos(turn)];
    const lifted = cross(side, heading), half = width / 2;
    for (const offset of plain) {
      const lift = fold * half * math.abs(offset);
      positions.push(at[0] + side[0] * half * offset + lifted[0] * lift, at[1] + side[1] * half * offset + lifted[1] * lift,
        at[2] + side[2] * half * offset + lifted[2] * lift);
      colors.push(shade, shade, shade);
      uvs.push((offset + 1) / 2, t);
    }
    if (k < segments) {
      at = [at[0] + heading[0] * length / segments, at[1] + heading[1] * length / segments, at[2]];
      bend += arch * 2 * (k + 1) / (segments * (segments + 1));
    }
  }
  for (let k = 0; k < segments; k++) {
    for (let j = 0; j < 2; j++) {
      const a = k * 3 + j, b = a + 1, c = a + 3, d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  return { primitive: 'mesh', positions, indices, colors, uvs, image };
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
    const open = read('open') * (1 - inward * 0.6) * (math.PI / 180);
    const petal = leafMesh({
      length: read('length') * (1 - inward * 0.35), width: read('width') * (1 - inward * 0.3), arch: read('curl'),
      fold: read('fold'), shade, segments: 4, shape: props.shape ?? 'spoon', color: props.color ?? '#f4f1ea',
      ...(props.tipColor !== undefined && { tipColor: props.tipColor }),
      ...(props.edgeColor !== undefined && { edgeColor: props.edgeColor }),
    }, node);
    for (let k = 0; k < petals; k++) {
      const a = 2 * math.PI * (k + layer * 0.5) / petals;
      const out: Vec3 = [0, math.cos(a), math.sin(a)];
      addPlaced(mesh, petal, {
        position: [0, out[1] * center * 0.6, out[2] * center * 0.6],
        tangent: [math.cos(open), out[1] * math.sin(open), out[2] * math.sin(open)], up: [1, 0, 0],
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
      const a = 2 * math.PI * k / around;
      add([center * 0.35, math.cos(a) * center * 0.8, math.sin(a) * center * 0.8], 0.85);
      add([0, math.cos(a) * center, math.sin(a) * center], 0.6);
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
  const rings = math.max(4, sides / 2 | 0), radius = size / 2, height = size * long;
  for (let i = 0; i <= rings; i++) {
    const v = i / rings, polar = math.PI * v;
    const tone = mix(body, blush, v ** 1.5);
    for (let j = 0; j < sides; j++) {
      const a = 2 * math.PI * j / sides;
      const n: Vec3 = [math.sin(polar) * math.cos(a), math.cos(polar), math.sin(polar) * math.sin(a)];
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
  /** `image` draws the bark as an image on a plain tube; `mesh` (the default) shapes and colours the tube. */
  readonly detail?: string;
  readonly pattern?: BarkPattern;
  readonly seed?: number;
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
  let h = math.imul(a + 1, 0x9e3779b1) ^ math.imul(b + 1, 0x85ebca6b) ^ math.imul(c + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 0x7fffffff - 1;
}

/** The colours a tube node was given, read from its props. */
export function tubeColors(props: Readonly<Record<string, unknown>>, node: string): Pick<TubeOptions, 'color' | 'barkColor'> {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  return {
    ...(props.color !== undefined && { color: rgb(props.color, 'color', invalid) }),
    ...(props.barkColor !== undefined && { barkColor: rgb(props.barkColor, 'barkColor', invalid) }),
  };
}

export function tubeMesh(paths: unknown, options: TubeOptions, node: string): PlantMesh {
  const { radius, sides, thinColor, thin = 0, ridges = 0, flare = 0, detail = 'mesh', pattern = 'furrowed' } = options;
  // Drawn as an image, bark costs no triangles: the stem stays a plain tube and the image carries the cracks.
  const drawn = detail === 'image' && (options.bark ?? 0) > 0;
  const bark = drawn ? 0 : options.bark ?? 0;
  const color = options.color ?? (drawn ? [1, 1, 1] as Rgb : undefined);
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  if (!(radius > 0) || !Number.isFinite(radius)) return invalid('radius must be positive');
  if (!Number.isInteger(sides) || sides < 3 || sides > 64) return invalid('sides must be a whole number from 3 to 64');
  if (!((options.bark ?? 0) >= 0 && (options.bark ?? 0) <= 1) || !(ridges >= 0) || !(flare >= 0)) return invalid('bark is from 0 to 1; ridges and flare cannot be negative');
  if (detail !== 'mesh' && detail !== 'image') return invalid('detail must be mesh or image');
  if (!barkPatterns.includes(pattern)) return invalid('pattern must be one of ' + barkPatterns.join(', '));
  const tall = 2;
  const barkColor = options.barkColor ?? (color && scaled(color, 0.55) as Rgb);
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], colors: number[] = [], uvs: number[] = [];
  const curves = curvesOf(paths, invalid);
  // Twigs are seen small, so a curve much thinner than the thickest is given half the sides.
  let thickest = 0;
  for (const curve of curves) for (const r of curve.radii ?? [1]) thickest = math.max(thickest, r);
  const full = sides;
  curves.forEach((curve, which) => {
    let widest = 0;
    for (const r of curve.radii ?? [1]) widest = math.max(widest, r);
    const sides = widest < thickest * 0.2 ? math.max(3, math.ceil(full / 2)) : full;
    const stride = sides + 1;
    // Points that sit on top of the one before add nothing and have no direction.
    const centers: Vec3[] = [], sizes: number[] = [];
    curve.vertices.forEach((p, i) => {
      const last = centers[centers.length - 1];
      if (last && math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) <= 1e-9) return;
      centers.push(p);
      sizes.push((curve.radii?.[i] ?? 1) * radius);
    });
    if (centers.length < 2) return;
    if (bark) {
      // Bark needs rings close enough together to show: long stretches of thick wood are cut into shorter ones.
      for (let k = centers.length - 2; k >= 0; k--) {
        const a = centers[k], b = centers[k + 1], thickest = math.max(sizes[k], sizes[k + 1]);
        if (thickest < thin) continue;
        const pieces = math.min(16, math.floor(math.hypot(...sub(b, a)) / (thickest * 2.5)));
        for (let i = pieces - 1; i >= 1; i--) {
          const s = i / pieces;
          centers.splice(k + 1, 0, [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]);
          sizes.splice(k + 1, 0, sizes[k] + (sizes[k + 1 + (pieces - 1 - i)] - sizes[k]) * s);
        }
      }
    }
    const first = positions.length / 3;
    let u: Vec3 | undefined, travelled = 0, wound = 0;
    centers.forEach((center, k) => {
      if (k) {
        const length = math.hypot(...sub(center, centers[k - 1]));
        travelled += length;
        // For an image: how far along counts in turns round the stem, so the bark keeps its shape as the stem narrows.
        wound += length / (math.PI * (sizes[k] + sizes[k - 1]) * tall);
      }
      const tangent = normalize(sub(centers[math.min(k + 1, centers.length - 1)], centers[math.max(k - 1, 0)]));
      // Carry the ring's start direction along the curve, so the tube does not twist.
      const hint: Vec3 = u ?? (math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const flat = sub(hint, scaled(tangent, dot(hint, tangent)));
      u = normalize(math.hypot(...flat) > 1e-9 ? flat : cross(tangent, math.abs(tangent[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const v = cross(tangent, u);
      const thick = sizes[k] >= thin;
      const tone = color && (thick || !thinColor ? color : thinColor);
      const size = sizes[k] * (which === 0 && flare ? 1 + flare * math.exp(-travelled / (sizes[0] * 3)) : 1);
      for (let j = 0; j <= sides; j++) {
        const a = 2 * math.PI * j / sides, c = math.cos(a), s = math.sin(a);
        const out: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
        // Bark on the thick wood: furrows that run up the stem, wandering a little, and roughness between them.
        let furrow = 0, rough = 0;
        if (bark && thick) {
          rough = scatter(j % sides, k, which);
          furrow = ridges ? 0.5 + 0.5 * math.cos(ridges * a + travelled / sizes[k] * 0.35 + scatter(k >> 1, which, 7) * 0.9) : 0.5 + 0.5 * rough;
        }
        const r = size * (1 + bark * (0.5 - furrow) + bark * 0.3 * rough);
        positions.push(center[0] + out[0] * r, center[1] + out[1] * r, center[2] + out[2] * r);
        normals.push(out[0], out[1], out[2]);
        uvs.push(j / sides, drawn ? wound : travelled);
        if (tone) {
          const shade = bark && thick && barkColor ? mix(tone, barkColor, math.max(0, math.min(1, furrow * 0.85 + rough * 0.15))) : tone;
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
  if (!drawn) return { primitive: 'mesh', positions, indices, normals, uvs, ...(color && { colors }) };
  // The cracks are the bark colour over the stem's own, as a share of it.
  const base = options.color ?? [1, 1, 1], dark = options.barkColor ?? scaled(base, 0.55) as Rgb;
  const image = barkImage({
    pattern, ridges: ridges || 7, depth: options.bark!, seed: options.seed ?? 0, resolution: 128,
    furrow: [0, 1, 2].map(c => math.min(1, dark[c] / math.max(base[c], 1e-6))) as [number, number, number],
  });
  return { primitive: 'mesh', positions, indices, normals, uvs, colors, image };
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
  const [sx, sy, sz] = (rotate ?? [0, 0, 0]).map(a => math.sin(a * math.PI / 180));
  const [cx, cy, cz] = (rotate ?? [0, 0, 0]).map(a => math.cos(a * math.PI / 180));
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
  if (mesh.image) into.image = mesh.image;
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
  const meshes = new Gathered();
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
    if (allMeshes && isMesh(geometry)) addPlaced(meshes.into(geometry), geometry, point, orient, wrong);
    else allMeshes = false;
    placed.push({ kind: 'transform', geometry, ...placement(point, orient, wrong) });
  });
  // Meshes are joined into one, so a thousand leaves are one object to draw. Anything else is placed as geo:copy does.
  if (!allMeshes) return { kind: 'merge', geometries: placed };
  const joined = meshes.meshes;
  for (const mesh of joined) if (mesh.colors && mesh.colors.length !== mesh.positions.length) delete mesh.colors;
  return (joined.length === 1 ? joined[0] : { kind: 'merge', geometries: joined }) as unknown as ContextValue;
}

// ---- A plant: a definition (skeleton, stems, leaves) and a few numbers. ----

type Line = { primitive: 'curve'; vertices: Vec3[]; radii?: number[] };
type Mark = { position: Vec3; tangent: Vec3; up: Vec3; symbol: string; value?: number; radius: number };

const place = (p: Vec3) => p.map(c => math.round(c * 1e6)).join(',');

/** Which line each line grows from: the earlier one that ends where it starts. -1 for a line from the ground. */
function parents(lines: readonly Line[]): number[] {
  const ends = new Map<string, number>();
  return lines.map((line, index) => {
    const parent = ends.get(place(line.vertices[0])) ?? -1;
    ends.set(place(line.vertices[line.vertices.length - 1]), index);
    return parent;
  });
}

const lengthOf = (line: Line) => line.vertices.reduce((sum, p, k) => k ? sum + math.hypot(...sub(p, line.vertices[k - 1])) : 0, 0);

/**
 * Stem widths by Leonardo's rule: where a stem forks, r^n of the stem is the sum of r^n of what it forks into.
 * With only `base` or only `tip`, every end shoot is alike and the whole is scaled to fit the one given. With both,
 * a stem also thickens steadily toward the ground, as if each stretch carried its share of leaves (the pipe model):
 * r^n = (end shoots above) * tip^n + (length of plant above) * k, with k chosen so the thickest stem comes to `base`.
 */
function widths(lines: readonly Line[], exponent: number, base: number | undefined, tip: number | undefined): Line[] {
  const parent = parents(lines);
  const ends = lines.map(() => 0), above = lines.map(lengthOf), forks = lines.map(() => false);
  let root = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!forks[i]) ends[i] = 1;
    if (parent[i] >= 0) {
      forks[parent[i]] = true;
      ends[parent[i]] += ends[i];
      above[parent[i]] += above[i];
    } else if (root < 0 || ends[i] > ends[root] || (ends[i] === ends[root] && above[i] > above[root])) root = i;
  }
  if (root < 0) return [...lines];
  const unit = tip === undefined ? base! ** exponent / ends[root] : tip ** exponent;
  const growth = base !== undefined && tip !== undefined ? math.max(0, (base ** exponent - ends[root] * unit) / (above[root] || 1)) : 0;
  // When there are too many end shoots for `base` to hold them, the whole is scaled down to it.
  const fit = base === undefined ? 1 : base / (ends[root] * unit + growth * above[root]) ** (1 / exponent);
  return lines.map((line, i) => {
    let along = 0;
    return { ...line, radii: line.vertices.map((p, k) => {
      if (k) along += math.hypot(...sub(p, line.vertices[k - 1]));
      return fit * (ends[i] * unit + growth * (above[i] - along)) ** (1 / exponent);
    }) };
  });
}

/**
 * Sag under the plant's own weight, by the law for a beam held at one end: a stem bends in proportion to the length
 * of plant it carries and to 1 / r^k, so a twig hangs and a bough hardly moves. `amount` is in degrees.
 */
function sag(lines: readonly Line[], marks: readonly Mark[], amount: number, stiffness: number): { lines: Line[]; marks: Mark[] } {
  const parent = parents(lines);
  const carried = lines.map(lengthOf);
  const beyond = lines.map(() => 0);
  let whole = 0, stoutest = 0, low = Infinity, high = -Infinity;
  for (const line of lines) for (const p of line.vertices) { low = math.min(low, p[1]); high = math.max(high, p[1]); }
  for (let i = lines.length - 1; i >= 0; i--) {
    carried[i] += beyond[i];
    if (parent[i] >= 0) beyond[parent[i]] += carried[i];
    else {
      whole = math.max(whole, carried[i]);
      stoutest = math.max(stoutest, lines[i].radii?.[0] ?? 1);
    }
  }
  const tall = high - low || whole || 1;
  // Which line and vertex each mark stands on.
  const stands = new Map<string, [number, number]>();
  lines.forEach((line, i) => line.vertices.forEach((p, k) => { if (k || parent[i] < 0) stands.set(place(p), [i, k]); }));
  type Turn = [Vec3, Vec3, Vec3];
  const identity: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const apply = (m: Turn, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
  const about = (axis: Vec3, angle: number, m: Turn): Turn => {
    const c = math.cos(angle), s = math.sin(angle);
    const turn = (v: Vec3): Vec3 => {
      const side = cross(axis, v), along = dot(axis, v) * (1 - c);
      return [v[0] * c + side[0] * s + axis[0] * along, v[1] * c + side[1] * s + axis[1] * along, v[2] * c + side[2] * s + axis[2] * along];
    };
    // The columns of the new turn are the old columns turned.
    const cols = [0, 1, 2].map(j => turn([m[0][j], m[1][j], m[2][j]]));
    return [[cols[0][0], cols[1][0], cols[2][0]], [cols[0][1], cols[1][1], cols[2][1]], [cols[0][2], cols[1][2], cols[2][2]]];
  };
  const bent: Line[] = [], turns: Turn[][] = [];
  lines.forEach((line, i) => {
    const from = parent[i];
    let turn = from < 0 ? identity : turns[from][turns[from].length - 1];
    const vertices: Vec3[] = [from < 0 ? line.vertices[0] : bent[from].vertices[bent[from].vertices.length - 1]];
    const here: Turn[] = [turn];
    let left = carried[i];
    for (let k = 1; k < line.vertices.length; k++) {
      const step = sub(line.vertices[k], line.vertices[k - 1]);
      const way = normalize(apply(turn, step));
      const axis = cross(way, [0, -1, 0]), across = math.hypot(...axis);
      const radius = line.radii?.[k - 1] ?? 1;
      if (across > 1e-9) {
        // Bending is spread along the stem, so cutting a stem into more pieces does not bend it more.
        const share = math.hypot(...step) / tall;
        const angle = math.min(14, amount * share * across * (left / whole) * (stoutest / radius) ** stiffness) * (math.PI / 180);
        // Never past hanging straight down.
        turn = about(scaled(axis, 1 / across), math.min(angle, math.atan2(across, -way[1]) * 0.6), turn);
      }
      vertices.push(add3(vertices[k - 1], apply(turn, step)));
      here.push(turn);
      left -= math.hypot(...step);
    }
    bent.push({ ...line, vertices });
    turns.push(here);
  });
  return { lines: bent, marks: marks.map(mark => {
    const at = stands.get(place(mark.position));
    if (!at) return mark;
    const turn = turns[at[0]][at[1]];
    return { ...mark, position: bent[at[0]].vertices[at[1]], tangent: apply(turn, mark.tangent), up: apply(turn, mark.up) };
  }) };
}

const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Meshes being gathered, one for each image they are drawn with (and one for those with none). */
class Gathered {
  private readonly byImage = new Map<unknown, PlantMesh>([[undefined, { primitive: 'mesh', positions: [], indices: [], colors: [] }]]);
  into(mesh: PlantMesh): PlantMesh {
    let found = this.byImage.get(mesh.image);
    if (!found) this.byImage.set(mesh.image, found = { primitive: 'mesh', positions: [], indices: [], colors: [] });
    return found;
  }
  /** The meshes that hold anything, or the empty plain one if none does. */
  get meshes(): PlantMesh[] {
    const filled = [...this.byImage.values()].filter(mesh => mesh.positions.length);
    return filled.length ? filled : [this.byImage.get(undefined)!];
  }
}

/** Every mesh in a geometry made of meshes and merges of them. */
function meshesIn(geometry: unknown, invalid: Invalid): PlantMesh[] {
  if (isMesh(geometry)) return [geometry];
  if (isRecord(geometry) && geometry.kind === 'merge' && Array.isArray(geometry.geometries)) {
    return geometry.geometries.flatMap(child => meshesIn(child, invalid));
  }
  return invalid('a plant can only carry nodes that give meshes');
}

/** Plant definitions by name. */
export type PlantKinds = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

// Plants already grown, for each set of kinds they were grown from.
const grownFrom = new WeakMap<PlantKinds, Map<string, ContextValues>>();

export function evaluatePlant(
  context: ExtensionNodeEvalContext, lookup: (type: string) => ExtensionNodeType | undefined, kinds: PlantKinds = plantKinds,
): ContextValues {
  const { path, props } = context;
  const invalid = (message: string): never => fail('invalid-plant', path + ': ' + message);
  // A plant is a function of its props alone, so one grown before is handed back as it was.
  const memo = JSON.stringify(props);
  let grownPlants = grownFrom.get(kinds);
  if (!grownPlants) grownFrom.set(kinds, grownPlants = new Map());
  const before = grownPlants.get(memo);
  if (before) return before;
  const { kind, seed } = props;
  if (kind !== undefined && (typeof kind !== 'string' || !Object.hasOwn(kinds, kind))) {
    return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  }
  const definition = props.definition ?? (kind === undefined ? undefined : kinds[kind as string]);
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
      ? math.max(typeof limits.min === 'number' ? limits.min : -Infinity, math.min(typeof limits.max === 'number' ? limits.max : Infinity, value))
      : value;
  }
  for (const [name, text] of Object.entries(derive)) names[name] = numberOf(text, names, `derive.${name}`, invalid);

  const marks = Object.keys(leaves).join('');
  if (!/^[A-Za-z]*$/.test(marks) || Object.keys(leaves).some(key => key.length !== 1)) return invalid('each leaf is keyed by the one letter that marks it');
  let polylines: Line[], points: Mark[];
  if (skeleton.crown !== undefined) {
    // The skeleton grown into a crown shape by competing for space. Its widths can only come from the law.
    const crown = skeleton.crown;
    if (!isRecord(crown)) return invalid('skeleton.crown must be an object');
    if (!Object.hasOwn(names, 'height') || !Object.hasOwn(names, 'spread')) return invalid('a crown needs height and spread parameters');
    const read = (name: string, otherwise: number | string) => numberOf(crown[name] ?? otherwise, names, 'skeleton.crown.' + name, invalid);
    const shape = (crown.shape ?? 'round') as CrownShape;
    if (!crownShapes.includes(shape)) return invalid('skeleton.crown.shape must be one of ' + crownShapes.join(', '));
    const step = read('step', 'height*0.035');
    const options = {
      shape, height: names.height, spread: names.spread, trunk: read('trunk', 0.3), points: math.round(read('points', 400)),
      reach: read('reach', step * 6), step, clear: read('clear', step * 2), lift: read('lift', 0), seed: seed as number,
    };
    if (!(options.step > 0) || !(options.reach > options.step) || !(options.clear > 0) || !(options.trunk >= 0 && options.trunk < 1)
      || !(options.points >= 1 && options.points <= 5000)) {
      return invalid('skeleton.crown: step and clear must be positive, reach more than step, trunk from 0 to under 1, points from 1 to 5000');
    }
    if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
    if (stems.exponent === undefined) return invalid('a crown needs stems.exponent, for its widths');
    ({ lines: polylines, marks: points } = growCrown(options, typeof crown.leaf === 'string' ? crown.leaf : marks[0] ?? 'L'));
  } else {
    // The skeleton: Vim3D's own L-system, marking where each kind of leaf goes.
    const { axiom, rules = [] } = skeleton;
    if (typeof axiom !== 'string') return invalid('skeleton.axiom must be a string');
    if (!Array.isArray(rules) || !rules.every(rule => typeof rule === 'string')) return invalid('skeleton.rules must be strings');
    const grown = lsystem({ path: path + '/skeleton', props: {
      axiom: fill(axiom, names, invalid), rules: (rules as string[]).map(rule => fill(rule, names, invalid)), marks, seed,
      generations: math.round(numberOf(skeleton.generations ?? 1, names, 'skeleton.generations', invalid)),
      angle: numberOf(skeleton.angle ?? 25, names, 'skeleton.angle', invalid),
      step: numberOf(skeleton.step ?? 1, names, 'skeleton.step', invalid),
      // How far a shoot bends toward the ground at each step; below zero it reaches up.
      bend: numberOf(skeleton.gravity ?? 0, names, 'skeleton.gravity', invalid),
    } });

    polylines = grown.polylines as unknown as Line[];
    points = grown.points as unknown as Mark[];
  }
  // Widths from one law in place of the rules' own, then sag under the plant's weight.
  if (stems.exponent !== undefined) {
    const exponent = numberOf(stems.exponent, names, 'stems.exponent', invalid);
    if (!(exponent >= 1 && exponent <= 4)) return invalid('stems.exponent must be from 1 to 4');
    const base = stems.base !== undefined ? numberOf(stems.base, names, 'stems.base', invalid)
      : Object.hasOwn(names, 'thickness') ? names.thickness : undefined;
    const tip = stems.tip === undefined ? undefined : numberOf(stems.tip, names, 'stems.tip', invalid);
    if ((tip !== undefined && !(tip > 0)) || (base !== undefined && !(base > 0))) return invalid('stems.base and stems.tip must be positive');
    if (base === undefined && tip === undefined) return invalid('stems.exponent needs stems.base, stems.tip or a thickness');
    polylines = widths(polylines, exponent, base, tip);
    // Marks stand on the stems, so they take the stems' new widths.
    const wide = new Map<string, number>();
    for (const line of polylines) line.vertices.forEach((p, k) => wide.set(place(p), line.radii![k]));
    points = points.map(mark => ({ ...mark, radius: wide.get(place(mark.position)) ?? mark.radius }));
  }
  if (skeleton.sag !== undefined) {
    const amount = numberOf(skeleton.sag, names, 'skeleton.sag', invalid);
    const stiffness = numberOf(skeleton.stiffness ?? 3, names, 'skeleton.stiffness', invalid);
    if (!(amount >= 0) || !(stiffness >= 0 && stiffness <= 4)) return invalid('skeleton.sag cannot be negative; stiffness is from 0 to 4');
    if (amount && polylines.length) ({ lines: polylines, marks: points } = sag(polylines, points, amount, stiffness));
  }
  // The fit: the skeleton is stretched so it stands `height` tall and `spread` wide, whatever the rules drew.
  // Stem thickness and leaf size are left as the definition gave them.
  if ((definition.fit ?? true) && Object.hasOwn(names, 'height') && Object.hasOwn(names, 'spread')) {
    let top = 0, reach = 0;
    for (const p of [...polylines.flatMap(line => line.vertices), ...points.map(mark => mark.position)]) {
      top = math.max(top, p[1]);
      reach = math.max(reach, math.hypot(p[0], p[2]));
    }
    const sy = top > 1e-9 ? names.height / top : 1, sxz = reach > 1e-9 ? names.spread / 2 / reach : 1;
    const fit = (p: Vec3): Vec3 => [p[0] * sxz, p[1] * sy, p[2] * sxz];
    polylines = polylines.map(line => ({ ...line, vertices: line.vertices.map(fit) }));
    points = points.map(mark => ({ ...mark, position: fit(mark.position), tangent: normalize(fit(mark.tangent)) }));
  }

  const detail = props.detail;
  if (detail !== undefined && detail !== 'mesh' && detail !== 'image') return invalid('detail must be mesh or image');

  // Stems: one tube round every line of the skeleton.
  const stemMesh = tubeMesh(polylines, {
    radius: numberOf(stems.radius ?? 1, names, 'stems.radius', invalid),
    sides: math.round(numberOf(stems.sides ?? 6, names, 'stems.sides', invalid)),
    color: rgb(stems.color ?? '#6f5a3c', 'stems.color', invalid),
    thinColor: rgb(stems.thinColor ?? stems.color ?? '#6f5a3c', 'stems.thinColor', invalid),
    thin: numberOf(stems.thin ?? 0, names, 'stems.thin', invalid),
    bark: numberOf(stems.bark ?? 0, names, 'stems.bark', invalid),
    ridges: math.round(numberOf(stems.ridges ?? 0, names, 'stems.ridges', invalid)),
    flare: numberOf(stems.flare ?? 0, names, 'stems.flare', invalid),
    ...(stems.barkColor !== undefined && { barkColor: rgb(stems.barkColor, 'stems.barkColor', invalid) }),
    detail: (stems.detail ?? detail ?? 'mesh') as string, seed: typeof seed === 'number' ? seed : 0,
    ...(stems.pattern !== undefined && { pattern: stems.pattern as BarkPattern }),
  }, path + '/stems');

  // Leaves: each kind is a leaf made afresh at each of its marks. A mark's value scales the length, and `vary` gives
  // every leaf its own share of chance, from the plant's seed.
  const random = seededRandom(seed * 7919 + 13);
  const gathered = new Gathered();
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
          ? { position: point.position, tangent: math.abs(point.tangent[1]) < 0.98 ? [point.tangent[0], 0, point.tangent[2]] : [1, 0, 0], up: [0, 1, 0] }
          : point;
        const placed = point.value === undefined ? hung : { ...hung, scale: point.value };
        for (const part of parts) {
          if (!part.colors) return invalid(`leaves.${symbol}: ${type} gives a mesh without colours`);
          addPlaced(gathered.into(part), part, placed, 'full', message => invalid(`mark ${index}: ${message}`));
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
      const own: Record<string, ContextValue> = { ...leafDefaults, ...(detail !== undefined && { detail }), ...base };
      own.proportion = (own.width as number) / (own.length as number);
      if (point.value !== undefined) own.length = (own.length as number) * point.value;
      for (const [name, amount] of Object.entries(vary)) {
        if (!Object.hasOwn(leafDefaults, name) || typeof amount !== 'number') return invalid(`leaves.${symbol}.vary.${name} must be a number for a leaf value`);
        const chance = random() * 2 - 1;
        // Twist has no size of its own to vary about: its amount is the most it turns, either way, in degrees.
        own[name] = name === 'twist' ? (own.twist as number) + amount * chance : (own[name] as number) * (1 + amount * chance);
      }
      // A drooping leaf bends toward the ground whichever way its stem rolled; otherwise it keeps the turtle's up.
      const { tangent } = point;
      const placed = droop && math.abs(tangent[1]) < 0.98 ? { ...point, up: [0, 1, 0] } : point;
      const leaf = leafMesh(own, `${path}/leaves/${symbol}/${index}`);
      addPlaced(gathered.into(leaf), leaf, placed, 'full', message => invalid(`leaf ${index}: ${message}`));
    }
  }
  const leafMeshes = gathered.meshes;
  const result = freeze({
    geometry: { kind: 'merge', geometries: [stemMesh, ...leafMeshes] as unknown as ContextValue[] },
    // One mesh, or one for each image the leaves are drawn with.
    stems: stemMesh as unknown as ContextValue,
    leaves: (leafMeshes.length === 1 ? leafMeshes[0] : { kind: 'merge', geometries: leafMeshes }) as unknown as ContextValue,
    points: points as unknown as ContextValue, polylines: polylines as unknown as ContextValue,
  });
  if (grownPlants.size >= 64) grownPlants.delete(grownPlants.keys().next().value!);
  grownPlants.set(memo, result);
  return result;
}
