import { type ContextValue, fail } from '@vim3d/core';

/**
 * Planting that covers ground: a lawn, a hedge and a planted bed. Each is built from a few numbers. What repeats
 * (a tuft of grass, a spray of leaves, a plant) is made a few times over and drawn at every place it stands, and
 * from far off only the ground or the body under it is drawn.
 */
type Vec3 = [number, number, number];
type Rgb = Vec3;
type Flat = [number, number];
type Props = Readonly<Record<string, unknown>>;
type Invalid = (message: string) => never;
export type GroundMesh = { primitive: 'mesh'; positions: number[]; normals?: number[]; colors: number[]; indices: number[] };
type Instances = { kind: 'instances'; geometry: ContextValue; matrices: number[] };

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: Rgb, by: number): Rgb => [c[0] * by, c[1] * by, c[2] * by];

/** A number from 0 up to 1 that is the same every time for the same whole numbers. */
export function chance(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 2246822519 | 0);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1 over space. */
function noise(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), ease = (t: number): number => t * t * (3 - 2 * t);
  const fx = ease(x - ix), fy = ease(y - iy), fz = ease(z - iz), at = (a: number, b: number, c: number): number => chance(a + c * 131, b + c * 57, seed);
  const along = (b: number, c: number): number => at(ix, b, c) + (at(ix + 1, b, c) - at(ix, b, c)) * fx;
  const low = along(iy, iz) + (along(iy + 1, iz) - along(iy, iz)) * fy, high = along(iy, iz + 1) + (along(iy + 1, iz + 1) - along(iy, iz + 1)) * fy;
  return low + (high - low) * fz;
}

class Build {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];
  point(p: Vec3, n: Vec3, c: Rgb): number {
    this.positions.push(...p); this.normals.push(...n); this.colors.push(...c);
    return this.positions.length / 3 - 1;
  }
  /** A triangle, and the same again seen from behind when it has two sides. */
  tri(a: number, b: number, c: number, both = false): void {
    this.indices.push(a, b, c);
    if (both) this.indices.push(a, c, b);
  }
  /** Each corner's normal from the faces that meet there. */
  smooth(): this {
    const { positions: p, normals: n, indices } = this;
    n.fill(0);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
      const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const at of [a, b, c]) for (let k = 0; k < 3; k++) n[at + k] += face[k];
    }
    for (let i = 0; i < n.length; i += 3) {
      const length = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= length; n[i + 1] /= length; n[i + 2] /= length;
      if (!(Math.hypot(n[i], n[i + 1], n[i + 2]) > 0.5)) n[i + 1] = 1;
    }
    return this;
  }
  get mesh(): GroundMesh {
    return { primitive: 'mesh', positions: this.positions, normals: this.normals, colors: this.colors, indices: this.indices };
  }
  /**
   * The mesh without normals, for thin things seen from both sides (a blade, a leaf): the renderer then gives each
   * face its own, as it does for the leaves of a plant, so each side is lit as the side it is.
   */
  get leaf(): GroundMesh {
    return { primitive: 'mesh', positions: this.positions, colors: this.colors, indices: this.indices };
  }
}

function reader(props: Props, kind: Readonly<Record<string, unknown>>, invalid: Invalid) {
  /** A number of the node, or the kind's where the node has none (or -1), within its range. */
  return (name: string, low: number, high: number, otherwise?: number): number => {
    const own = props[name], value = own === undefined || own === -1 ? kind[name] ?? otherwise : own;
    if (typeof value !== 'number' || !(value >= low && value <= high)) return invalid(`${name} must be a number from ${low} to ${high}`);
    return value;
  };
}
function colors<T extends string>(props: Props, kind: Readonly<Record<string, string>>, names: readonly T[], invalid: Invalid): Record<T, Rgb> {
  return Object.fromEntries(names.map(name => {
    const value = props[name] ?? kind[name];
    if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return invalid(`${name} must be a colour such as "#3f7a2c"`);
    return [name, [1, 3, 5].map(i => linear(parseInt(value.slice(i, i + 2), 16) / 255))];
  })) as Record<T, Rgb>;
}
function kindOf<T>(props: Props, kinds: Readonly<Record<string, T>>, invalid: Invalid): T {
  const name = props.kind ?? Object.keys(kinds)[0];
  if (typeof name !== 'string' || !Object.hasOwn(kinds, name)) return invalid(`kind must be one of ${Object.keys(kinds).join(', ')}`);
  return kinds[name];
}

/** The ground a lawn or a bed covers: its outline, clockwise seen from above with +z toward the viewer, and the box round it. */
type Area = { outline: Flat[]; box: [number, number, number, number]; size: number; rectangle: boolean };
const cross = (a: Flat, b: Flat, c: Flat): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function areaOf(props: Props, read: ReturnType<typeof reader>, invalid: Invalid): Area {
  let outline: Flat[], rectangle = true;
  if (props.outline !== undefined) {
    const given = props.outline;
    if (!Array.isArray(given) || given.length < 3 || given.length > 256
      || !given.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v)))) {
      return invalid('outline must be a list of 3 to 256 corners, each [x, z]');
    }
    outline = (given as Flat[]).map(p => [p[0], p[1]]);
    rectangle = false;
  } else {
    const w = read('width', 0.1, 2000) / 2, d = read('depth', 0.1, 2000) / 2;
    outline = [[-w, -d], [-w, d], [w, d], [w, -d]];
  }
  let twice = 0;
  for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; twice += a[0] * b[1] - b[0] * a[1]; }
  // No side may cross another that it does not join.
  const crosses = outline.some((a, i) => outline.some((c, j) => {
    const b = outline[(i + 1) % outline.length], d = outline[(j + 1) % outline.length];
    return j > i + 1 && (i > 0 || j < outline.length - 1) && cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
  }));
  if (crosses) return invalid('outline must not cross itself');
  if (Math.abs(twice) < 1e-6) return invalid('outline must enclose some ground');
  // Turned so that its top faces up.
  if (twice > 0) outline.reverse();
  const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
  return { outline, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], size: Math.abs(twice) / 2, rectangle };
}
function within(outline: readonly Flat[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** The outline cut into triangles, an ear at a time. */
function triangles(outline: readonly Flat[], invalid: Invalid): number[] {
  const left = outline.map((_, i) => i), out: number[] = [];
  while (left.length > 3) {
    const ear = left.findIndex((at, i) => {
      const a = outline[left[(i + left.length - 1) % left.length]], b = outline[at], c = outline[left[(i + 1) % left.length]];
      return cross(a, b, c) < 0 && !left.some(k => { const p = outline[k]; return p !== a && p !== b && p !== c && cross(a, b, p) <= 0 && cross(b, c, p) <= 0 && cross(c, a, p) <= 0; });
    });
    if (ear < 0) return invalid('outline must not cross itself');
    out.push(left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]);
    left.splice(ear, 1);
  }
  return [...out, ...left];
}
function sheet(build: Build, area: Area, y: number, color: Rgb, invalid: Invalid): void {
  const first = build.positions.length / 3;
  for (const [x, z] of area.outline) build.point([x, y, z], [0, 1, 0], color);
  const cut = triangles(area.outline, invalid);
  for (let i = 0; i < cut.length; i += 3) build.tri(first + cut[i], first + cut[i + 1], first + cut[i + 2]);
}
/** Places over an area: one in each square of a grid, moved about inside it, kept where it falls on the ground. */
function scatter(area: Area, cell: number, seed: number, margin = 0): { x: number; z: number; i: number; j: number }[] {
  const [x0, z0, x1, z1] = area.box, out: { x: number; z: number; i: number; j: number }[] = [];
  for (let i = 0; x0 + i * cell < x1; i++) {
    for (let j = 0; z0 + j * cell < z1; j++) {
      const x = x0 + (i + 0.15 + 0.7 * chance(i, j, seed)) * cell, z = z0 + (j + 0.15 + 0.7 * chance(j, i, seed + 7)) * cell;
      const clear = margin > 0 ? [[margin, 0], [-margin, 0], [0, margin], [0, -margin]] : [[0, 0]];
      if (clear.every(([dx, dz]) => within(area.outline, x + dx, z + dz))) out.push({ x, z, i, j });
    }
  }
  return out;
}
/** A place as a matrix: turned about the upright, scaled, and set down. */
const stood = (x: number, y: number, z: number, turn: number, wide: number, tall = wide): number[] => {
  const c = Math.cos(turn) * wide, s = Math.sin(turn) * wide;
  return [c, 0, -s, 0, 0, tall, 0, 0, s, 0, c, 0, x, y, z, 1];
};
const levels = (near: ContextValue[], far: ContextValue[], distance: number): ContextValue => (distance > 0 && near.length > far.length
  ? { kind: 'lod', levels: [{ distance: 0, geometry: { kind: 'merge', geometries: near } }, { distance, geometry: { kind: 'merge', geometries: far } }] }
  : { kind: 'merge', geometries: near }) as unknown as ContextValue;

/** A kind of lawn: how long and how thick its grass is, how it is mown, what flowers in it, and its colours. */
export interface LawnKind {
  readonly about: string;
  /** How tall the grass stands. */
  readonly height: number;
  /** Tufts to a square unit of ground. */
  readonly density: number;
  /** Blades in a tuft. */
  readonly blades: number;
  /** The width of each mown stripe. 0: none. */
  readonly stripes: number;
  /** Flowers to a square unit. 0: none. */
  readonly flowers: number;
  readonly colors: Readonly<Record<'color' | 'tipColor' | 'ground' | 'flowerColor', string>>;
}
export const lawnKinds: Readonly<Record<string, LawnKind>> = {
  lawn: {
    about: 'A mown lawn: short, even grass, cut in stripes that lie one way and then the other.',
    height: 0.06, density: 36, blades: 5, stripes: 0.9, flowers: 0, colors: { color: '#3f7f2e', tipColor: '#74a640', ground: '#3d7230', flowerColor: '#f4f0e0' },
  },
  rough: {
    about: 'Rough grass: left to grow a hand high, uneven, a little paler at the tips.',
    height: 0.16, density: 26, blades: 7, stripes: 0, flowers: 0, colors: { color: '#427a2e', tipColor: '#8fa848', ground: '#3f6a2e', flowerColor: '#f4f0e0' },
  },
  meadow: {
    about: 'A meadow: long grass that leans, with flowers standing in it.',
    height: 0.42, density: 14, blades: 9, stripes: 0, flowers: 1.6, colors: { color: '#4f8232', tipColor: '#a8b050', ground: '#46682e', flowerColor: '#f2d640' },
  },
  dry: {
    about: 'Dry grass: the gold of a hillside late in summer, thin and tall over pale ground.',
    height: 0.3, density: 12, blades: 7, stripes: 0, flowers: 0, colors: { color: '#a8964e', tipColor: '#dcc888', ground: '#8f7d4c', flowerColor: '#f4f0e0' },
  },
  clover: {
    about: 'A clover lawn: low and dense, a deeper green, dotted with white flowers.',
    height: 0.05, density: 40, blades: 6, stripes: 0, flowers: 5, colors: { color: '#2f7234', tipColor: '#4f9440', ground: '#2f6630', flowerColor: '#f6f4ea' },
  },
};
export const lawnDefaults = { width: 10, depth: 10, height: -1, density: -1, blades: -1, stripes: -1, flowers: -1, far: 60, seed: 0 };
export const lawnColors = ['color', 'tipColor', 'ground', 'flowerColor'] as const;
/** The most tufts a lawn is made of: a larger one is thinned to this many. */
export const lawnMost = 60000;

/** A tuft: blades from about one point, each two quads and a tip, leaning out and bending over. */
function tuft(blades: number, height: number, reach: number, color: Rgb, tip: Rgb, seed: number): GroundMesh {
  const build = new Build(), wide = Math.min(0.03, Math.max(0.007, height * 0.11));
  for (let b = 0; b < blades; b++) {
    const turn = (b + chance(b, 1, seed)) / blades * Math.PI * 2, lean = 0.12 + 0.5 * chance(b, 2, seed), tall = height * (0.6 + 0.55 * chance(b, 3, seed));
    const out: Vec3 = [Math.cos(turn), 0, Math.sin(turn)], side: Vec3 = [-out[2], 0, out[0]], from = reach * chance(b, 4, seed);
    const foot: Vec3 = [out[0] * from, 0, out[2] * from];
    const up = (along: number, bend: number): Vec3 => [foot[0] + out[0] * Math.sin(bend) * along, Math.cos(bend) * along, foot[2] + out[2] * Math.sin(bend) * along];
    const mid = up(tall * 0.55, lean), end: Vec3 = [mid[0] + out[0] * Math.sin(lean * 1.9) * tall * 0.45, mid[1] + Math.cos(lean * 1.9) * tall * 0.45, mid[2] + out[2] * Math.sin(lean * 1.9) * tall * 0.45];
    const normal: Vec3 = [out[0] * 0.25, 0.97, out[2] * 0.25], tone = 0.86 + 0.28 * chance(b, 5, seed);
    const edge = (p: Vec3, half: number, c: Rgb): [number, number] => [
      build.point([p[0] - side[0] * half, p[1], p[2] - side[2] * half], normal, c), build.point([p[0] + side[0] * half, p[1], p[2] + side[2] * half], normal, c)];
    const [a0, a1] = edge(foot, wide / 2, shade(color, 0.7 * tone)), [b0, b1] = edge(mid, wide * 0.38, shade(mix(color, tip, 0.45), tone));
    const top = build.point(end, normal, shade(tip, tone));
    build.tri(a0, a1, b1, true); build.tri(a0, b1, b0, true); build.tri(b0, b1, top, true);
  }
  return build.leaf;
}
/** A flower in the grass: a stalk and a small head of crossed petals. */
function bloom(height: number, color: Rgb, stalk: Rgb, seed: number): GroundMesh {
  const build = new Build(), tall = height * (1.02 + 0.25 * chance(1, 1, seed)), size = Math.min(0.05, Math.max(0.012, height * 0.1)), up: Vec3 = [0, 1, 0];
  const a = build.point([-0.004, 0, 0], up, stalk), b = build.point([0.004, 0, 0], up, stalk), c = build.point([0, tall, 0], up, stalk);
  build.tri(a, b, c, true);
  for (let p = 0; p < 3; p++) {
    const turn = p / 3 * Math.PI, x = Math.cos(turn) * size, z = Math.sin(turn) * size, x2 = -z * 0.45, z2 = x * 0.45;
    const corners = [[-x, -z], [x2, z2], [x, z], [-x2, -z2]].map(([dx, dz], i) => build.point([dx, tall + (i % 2 ? 0.2 : 0.45) * size, dz], up, shade(color, i % 2 ? 0.85 : 1)));
    build.tri(corners[0], corners[1], corners[2], true); build.tri(corners[0], corners[2], corners[3], true);
  }
  return build.leaf;
}

/** `geo:lawn`: ground under grass. The ground is one sheet; the grass is a few tufts drawn all over it. */
export function lawnOf(props: Props, node: string, kinds: Readonly<Record<string, LawnKind>> = lawnKinds): { geometry: ContextValue } {
  const invalid: Invalid = message => fail('invalid-planting', `${node}: ${message}`);
  const kind = kindOf(props, kinds, invalid), read = reader(props, { ...lawnDefaults, ...kind } as unknown as Props, invalid);
  const tone = colors(props, kind.colors, lawnColors, invalid), area = areaOf(props, read, invalid);
  const height = read('height', 0.01, 3), blades = Math.round(read('blades', 1, 24)), stripes = read('stripes', 0, 50), flowers = read('flowers', 0, 50);
  const far = read('far', 0, 100000), seed = Math.round(read('seed', -2147483648, 2147483647));
  const density = read('density', 0, 400);
  // The ground: one sheet, or bands that take the light two ways where it is mown in stripes. It lies a hair above
  // y = 0, so that it can be laid on other ground.
  const ground = new Build(), [x0, z0, x1, z1] = area.box, lift = 0.012;
  if (stripes > 0 && area.rectangle) {
    for (let i = 0, x = x0; x < x1 - 1e-9; i++, x += stripes) {
      const to = Math.min(x1, x + stripes), c = shade(tone.ground, i % 2 ? 0.9 : 1.08);
      const [a, b, c2, d] = ([[x, z0], [x, z1], [to, z1], [to, z0]] as Flat[]).map(([px, pz]) => ground.point([px, lift, pz], [0, 1, 0], c));
      ground.tri(a, b, c2); ground.tri(a, c2, d);
    }
  } else sheet(ground, area, lift, tone.ground, invalid);
  const standing: ContextValue[] = [];
  if (density > 0) {
    // Thinned, if it would be more tufts than a lawn is made of.
    let cell = Math.max(1 / Math.sqrt(density), Math.sqrt((x1 - x0) * (z1 - z0) / lawnMost));
    while (Math.ceil((x1 - x0) / cell) * Math.ceil((z1 - z0) / cell) > lawnMost) cell *= 1.002;
    const sorts = 4;
    const matrices: number[][] = Array.from({ length: sorts }, (): number[] => []);
    for (const { x, z, i, j } of scatter(area, cell, seed)) {
      // A mown stripe leans the way the mower went.
      const band = stripes > 0 && area.rectangle ? (Math.floor((x - x0) / stripes) % 2 ? 0.9 : 1.08) : 1;
      matrices[Math.floor(chance(i, j, seed + 1) * sorts)].push(...stood(x, lift, z, chance(i, j, seed + 2) * Math.PI * 2, 0.85 + 0.4 * chance(i, j, seed + 3), (0.8 + 0.45 * chance(i, j, seed + 4)) * band));
    }
    matrices.forEach((places, sort) => {
      if (places.length) standing.push({ kind: 'instances', geometry: tuft(blades, height, cell * 0.42, tone.color, tone.tipColor, seed + sort * 31), matrices: places } as Instances as unknown as ContextValue);
    });
  }
  if (flowers > 0) {
    const cell = Math.max(1 / Math.sqrt(flowers), Math.sqrt((x1 - x0) * (z1 - z0) / 20000)), sorts = 2;
    const matrices: number[][] = Array.from({ length: sorts }, (): number[] => []);
    for (const { x, z, i, j } of scatter(area, cell, seed + 100)) matrices[Math.floor(chance(i, j, seed + 101) * sorts)].push(...stood(x, lift, z, chance(i, j, seed + 102) * 6.283, 0.8 + 0.5 * chance(i, j, seed + 103)));
    matrices.forEach((places, sort) => {
      if (places.length) standing.push({ kind: 'instances', geometry: bloom(height, shade(tone.flowerColor, sort ? 0.86 : 1), tone.color, seed + sort), matrices: places } as Instances as unknown as ContextValue);
    });
  }
  const sheetMesh = ground.mesh as unknown as ContextValue;
  return { geometry: levels([sheetMesh, ...standing], [sheetMesh], far) };
}

/** A kind of hedge: how tall and wide, how round its top, how lumpy, and its leaves. */
export interface HedgeKind {
  readonly about: string;
  readonly height: number;
  readonly width: number;
  /** How far its top edges are rounded off, from 0 (square) to 1 (a half round top). */
  readonly round: number;
  /** How far its surface swells and dips, as a share of its width. */
  readonly bumps: number;
  /** How long each leaf is. */
  readonly leaf: number;
  /** Sprays of leaves to a square unit of its surface. */
  readonly leaves: number;
  readonly colors: Readonly<Record<'color' | 'tipColor', string>>;
}
export const hedgeKinds: Readonly<Record<string, HedgeKind>> = {
  box: {
    about: 'A clipped box hedge: square shoulders and a flat top, dense and dark.',
    height: 1.1, width: 0.6, round: 0.15, bumps: 0.03, leaf: 0.045, leaves: 90, colors: { color: '#27552a', tipColor: '#4f8a38' },
  },
  low: {
    about: 'A low edging hedge, knee high, to run round a bed or along a path.',
    height: 0.4, width: 0.35, round: 0.4, bumps: 0.04, leaf: 0.035, leaves: 110, colors: { color: '#2a5a2a', tipColor: '#5a9438' },
  },
  round: {
    about: 'A hedge clipped to a rounded top, a little wider at its foot.',
    height: 1.3, width: 0.9, round: 1, bumps: 0.05, leaf: 0.05, leaves: 80, colors: { color: '#2c5f2c', tipColor: '#5f9a3c' },
  },
  tall: {
    about: 'A tall screen hedge, above head height, to close a garden from the street.',
    height: 2.2, width: 0.8, round: 0.25, bumps: 0.05, leaf: 0.06, leaves: 60, colors: { color: '#2a5a30', tipColor: '#5a9040' },
  },
  loose: {
    about: 'An unclipped hedge: shrubs grown into each other, swelling and dipping along its length.',
    height: 1.5, width: 1.2, round: 0.8, bumps: 0.22, leaf: 0.07, leaves: 55, colors: { color: '#336a2c', tipColor: '#74a644' },
  },
};
export const hedgeDefaults = { length: 6, height: -1, width: -1, round: -1, bumps: -1, leaf: -1, leaves: -1, far: 40, seed: 0 };
export const hedgeColors = ['color', 'tipColor'] as const;

/** A spray of leaves that lies on a surface facing +y. */
function spray(leaf: number, color: Rgb, tip: Rgb, seed: number): GroundMesh {
  const build = new Build();
  for (let i = 0; i < 4; i++) {
    const turn = (i + chance(i, 1, seed)) / 4 * Math.PI * 2, rise = 0.25 + 0.7 * chance(i, 2, seed), long = leaf * (0.75 + 0.5 * chance(i, 3, seed));
    const out: Vec3 = [Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)], side: Vec3 = [-Math.sin(turn), 0, Math.cos(turn)];
    const normal: Vec3 = [-Math.cos(turn) * Math.sin(rise) * 0.5, 0.86, -Math.sin(turn) * Math.sin(rise) * 0.5], tone = 0.8 + 0.4 * chance(i, 4, seed);
    const at = (along: number, across: number): Vec3 => [out[0] * along * long + side[0] * across * long, out[1] * along * long, out[2] * along * long + side[2] * across * long];
    const [a, b, c, d] = [build.point(at(0, 0), normal, shade(color, tone)), build.point(at(0.5, 0.3), normal, shade(mix(color, tip, 0.5), tone)),
      build.point(at(1, 0), normal, shade(tip, tone)), build.point(at(0.5, -0.3), normal, shade(mix(color, tip, 0.5), tone))];
    build.tri(a, b, c, true); build.tri(a, c, d, true);
  }
  return build.leaf;
}

/** `geo:hedge`: a hedge along a path. Its body is one mesh; its leaves are a few sprays drawn all over it. */
export function hedgeOf(props: Props, node: string, kinds: Readonly<Record<string, HedgeKind>> = hedgeKinds): { geometry: ContextValue } {
  const invalid: Invalid = message => fail('invalid-planting', `${node}: ${message}`);
  const kind = kindOf(props, kinds, invalid), read = reader(props, { ...hedgeDefaults, ...kind } as unknown as Props, invalid);
  const tone = colors(props, kind.colors, hedgeColors, invalid);
  const height = read('height', 0.05, 20), width = read('width', 0.05, 20), round = read('round', 0, 1), bumps = read('bumps', 0, 1), leaf = read('leaf', 0.005, 1);
  const leaves = read('leaves', 0, 2000), far = read('far', 0, 100000), seed = Math.round(read('seed', -2147483648, 2147483647));
  let path: Flat[];
  if (props.path !== undefined) {
    const given = props.path;
    if (!Array.isArray(given) || given.length < 2 || given.length > 512
      || !given.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v)))) {
      return invalid('path must be a list of 2 to 512 places, each [x, z]');
    }
    path = (given as Flat[]).filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-6);
    if (path.length < 2) return invalid('path must have two places that are apart');
  } else {
    const half = read('length', 0.1, 5000) / 2;
    path = [[-half, 0], [half, 0]];
  }
  // A path that ends where it began is a ring: no ends, and the last stretch meets the first.
  const ring = path.length > 3 && Math.hypot(path[0][0] - path[path.length - 1][0], path[0][1] - path[path.length - 1][1]) < 1e-6;
  if (ring) path = path.slice(0, -1);
  // Stations along it: each corner, and steps between, with the way across the hedge at each.
  const step = Math.max(0.2, Math.min(0.6, width * 0.6)), stations: { at: Flat; side: Flat; along: number }[] = [];
  const count = path.length, ahead = (i: number): Flat => {
    const a = path[i], b = path[(i + 1) % count], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  };
  let run = 0;
  for (let i = 0; i < (ring ? count : count - 1); i++) {
    const a = path[i], b = path[(i + 1) % count], length = Math.hypot(b[0] - a[0], b[1] - a[1]), parts = Math.max(1, Math.round(length / step)), way = ahead(i);
    for (let k = 0; k < parts; k++) {
      let side: Flat = [-way[1], way[0]];
      if (k === 0 && (ring || i > 0)) {
        // At a corner the way across is between the two stretches, and longer, so that the hedge keeps its width round it.
        const before = ahead((i + count - 1) % count), sum: Flat = [before[0] + way[0], before[1] + way[1]], size = Math.hypot(sum[0], sum[1]);
        if (size > 1e-6) {
          const mid: Flat = [sum[0] / size, sum[1] / size], stretch = Math.min(2.5, 1 / Math.max(0.05, mid[0] * way[0] + mid[1] * way[1]));
          side = [-mid[1] * stretch, mid[0] * stretch];
        }
      }
      stations.push({ at: [a[0] + (b[0] - a[0]) * k / parts, a[1] + (b[1] - a[1]) * k / parts], side, along: run + length * k / parts });
    }
    run += length;
  }
  if (!ring) { const way = ahead(count - 2); stations.push({ at: path[count - 1], side: [-way[1], way[0]], along: run }); }
  // Its section: up one side, over the top, down the other. Each corner is how far across, how high, and which way it faces.
  const radius = Math.min(width / 2, height * 0.8) * round, section: { across: number; up: number; out: Flat }[] = [];
  const sides = Math.max(1, Math.round((height - radius) / 0.45)), arcs = radius > 0.02 ? 4 : 1;
  for (let i = 0; i <= sides; i++) section.push({ across: -width / 2, up: (height - radius) * i / sides, out: [-1, 0] });
  for (let i = 1; i <= arcs; i++) { const a = Math.PI / 2 * i / arcs; section.push({ across: -width / 2 + radius * (1 - Math.cos(a)), up: height - radius * (1 - Math.sin(a)), out: [-Math.cos(a), Math.sin(a)] }); }
  if (width - 2 * radius > 0.3) section.push({ across: 0, up: height, out: [0, 1] });
  for (let i = arcs - (width - 2 * radius > 1e-6 ? 0 : 1); i >= 0; i--) { const a = Math.PI / 2 * i / arcs; section.push({ across: width / 2 - radius * (1 - Math.cos(a)), up: height - radius * (1 - Math.sin(a)), out: [Math.cos(a), Math.sin(a)] }); }
  for (let i = sides - 1; i >= 0; i--) section.push({ across: width / 2, up: (height - radius) * i / sides, out: [1, 0] });
  const body = new Build(), swell = bumps * width, grain = 1.6 / Math.max(0.3, width);
  const corner = (station: typeof stations[number], part: typeof section[number]): Vec3 => {
    const flat: Vec3 = [station.at[0] + station.side[0] * part.across, part.up, station.at[1] + station.side[1] * part.across];
    // It swells and dips along the way it faces; its foot stays on the ground.
    const push = swell * (noise(flat[0] * grain, flat[1] * grain, flat[2] * grain, seed) - 0.45) * 2;
    return [flat[0] + station.side[0] * part.out[0] * push, Math.max(0, flat[1] + part.out[1] * push), flat[2] + station.side[1] * part.out[0] * push];
  };
  const rows = stations.map(station => section.map(part => {
    const p = corner(station, part), light = noise(p[0] * 3.1, p[1] * 3.1, p[2] * 3.1, seed + 9);
    return body.point(p, [0, 1, 0], shade(mix(tone.color, tone.tipColor, light * 0.6), 0.62 + 0.38 * Math.min(1, p[1] / height)));
  }));
  const faces: [number, number, number, number][] = [];
  for (let i = 0; i < (ring ? rows.length : rows.length - 1); i++) {
    const a = rows[i], b = rows[(i + 1) % rows.length];
    for (let k = 0; k < section.length - 1; k++) {
      body.tri(a[k], b[k + 1], b[k]); body.tri(a[k], a[k + 1], b[k + 1]);
      faces.push([a[k], a[k + 1], b[k + 1], b[k]]);
    }
  }
  if (!ring) {
    // Its two ends, each closed about a point in its middle.
    for (const [row, turned] of [[rows[0], false], [rows[rows.length - 1], true]] as const) {
      const station = turned ? stations[stations.length - 1] : stations[0];
      const middle = body.point([station.at[0], height * 0.5, station.at[1]], [0, 1, 0], shade(tone.color, 0.8));
      for (let k = 0; k < section.length; k++) { const next = (k + 1) % section.length; if (turned) body.tri(middle, row[k], row[next]); else body.tri(middle, row[next], row[k]); }
    }
  }
  body.smooth();
  // Leaves: sprays set on the body, each facing the way the body faces there.
  const standing: ContextValue[] = [], sorts = 3, matrices: number[][] = Array.from({ length: sorts }, (): number[] => []), p = body.positions;
  if (leaves > 0) {
    const at = (index: number): Vec3 => [p[index * 3], p[index * 3 + 1], p[index * 3 + 2]];
    faces.forEach(([ia, ib, ic, id], f) => {
      const a = at(ia), b = at(ib), c = at(ic), d = at(id), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(n[0], n[1], n[2]);
      if (size < 1e-9) return;
      const y: Vec3 = [n[0] / size, n[1] / size, n[2] / size], want = size * leaves, many = Math.floor(want) + (chance(f, 1, seed) < want % 1 ? 1 : 0);
      for (let k = 0; k < Math.min(many, 200); k++) {
        const s = chance(f, k * 4 + 2, seed), t = chance(f, k * 4 + 3, seed), spin = chance(f, k * 4 + 4, seed) * Math.PI * 2, scale = 0.8 + 0.5 * chance(f, k * 4 + 5, seed);
        const place = [0, 1, 2].map(i => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t);
        // Any two ways across the surface there, turned about the way it faces.
        const hint: Vec3 = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x0: Vec3 = [hint[1] * y[2] - hint[2] * y[1], hint[2] * y[0] - hint[0] * y[2], hint[0] * y[1] - hint[1] * y[0]];
        const size0 = Math.hypot(x0[0], x0[1], x0[2]), x1 = x0.map(value => value / size0), z1 = [x1[1] * y[2] - x1[2] * y[1], x1[2] * y[0] - x1[0] * y[2], x1[0] * y[1] - x1[1] * y[0]];
        const x = [0, 1, 2].map(i => (x1[i] * Math.cos(spin) + z1[i] * Math.sin(spin)) * scale), z = [0, 1, 2].map(i => (z1[i] * Math.cos(spin) - x1[i] * Math.sin(spin)) * scale);
        matrices[Math.floor(chance(f, k, seed + 5) * sorts)].push(...x, 0, y[0] * scale, y[1] * scale, y[2] * scale, 0, ...z, 0, ...place, 1);
      }
    });
    matrices.forEach((places, sort) => {
      if (places.length) standing.push({ kind: 'instances', geometry: spray(leaf, tone.color, tone.tipColor, seed + sort * 17), matrices: places } as Instances as unknown as ContextValue);
    });
  }
  const bodyMesh = body.mesh as unknown as ContextValue;
  return { geometry: levels([bodyMesh, ...standing], [bodyMesh], far) };
}

/** What is planted in a bed: a kind of plant, how much of the bed is its, and any settings of the plant. */
export interface BedPlant { readonly kind: string; readonly share?: number; readonly props?: Readonly<Record<string, unknown>> }
/** A kind of bed: its plants, how far apart they stand, and what they stand in. */
export interface BedKind {
  readonly about: string;
  readonly plants: readonly BedPlant[];
  readonly spacing: number;
  /** How high the edging round it stands. 0: none. */
  readonly edge: number;
  readonly colors: Readonly<Record<'soil' | 'edgeColor', string>>;
}
export const bedKinds: Readonly<Record<string, BedKind>> = {
  border: {
    about: 'A garden border: lavender with balls of boxwood among it, in dark mulch behind a stone edge.',
    plants: [{ kind: 'lavender', share: 3 }, { kind: 'boxwood', share: 1, props: { height: 0.6, spread: 0.7 } }], spacing: 0.75, edge: 0.1, colors: { soil: '#3a2c20', edgeColor: '#a8a398' },
  },
  roses: {
    about: 'A rose bed: bushes in rows of bare soil, edged in brick.',
    plants: [{ kind: 'rose' }], spacing: 1, edge: 0.1, colors: { soil: '#4a3626', edgeColor: '#8f4a38' },
  },
  shade: {
    about: 'A shady bed: ferns under hydrangeas, in leaf mould.',
    plants: [{ kind: 'fern', share: 2 }, { kind: 'hydrangea', share: 1 }], spacing: 1, edge: 0, colors: { soil: '#33281c', edgeColor: '#6a5a48' },
  },
  dry: {
    about: 'A dry garden: agaves and fountain grass standing apart in gravel, behind a steel edge.',
    plants: [{ kind: 'agave', share: 1 }, { kind: 'fountain', share: 1 }], spacing: 1.2, edge: 0.06, colors: { soil: '#b0a48a', edgeColor: '#5a4a3c' },
  },
  flowers: {
    about: 'A flower bed: flowers close together with tufts of grass between, in dark soil.',
    plants: [{ kind: 'flower', share: 3 }, { kind: 'grass', share: 1 }], spacing: 0.5, edge: 0.08, colors: { soil: '#3a2a1e', edgeColor: '#a8a398' },
  },
};
export const bedDefaults = { width: 4, depth: 1.5, spacing: -1, edge: -1, sorts: 2, far: 0, seed: 0 };
export const bedColors = ['soil', 'edgeColor'] as const;
/** The most plants a bed holds. */
export const bedMost = 5000;

/**
 * `geo:bed`: a planted bed. Its soil and edging are one mesh. Each of its plants is grown a few times over and
 * drawn at every place one stands. `grow` grows a plant from the settings of `geo:plant`.
 */
export function bedOf(
  props: Props, node: string, grow: (props: Record<string, unknown>) => ContextValue, kinds: Readonly<Record<string, BedKind>> = bedKinds,
): { geometry: ContextValue; points: ContextValue } {
  const invalid: Invalid = message => fail('invalid-planting', `${node}: ${message}`);
  const kind = kindOf(props, kinds, invalid), read = reader(props, { ...bedDefaults, ...kind } as unknown as Props, invalid);
  const tone = colors(props, kind.colors, bedColors, invalid), area = areaOf(props, read, invalid);
  const spacing = read('spacing', 0.05, 100), edge = read('edge', 0, 2), sorts = Math.round(read('sorts', 1, 8)), far = read('far', 0, 100000);
  const seed = Math.round(read('seed', -2147483648, 2147483647)), detail = props.detail;
  if (detail !== undefined && detail !== 'mesh' && detail !== 'image') return invalid('detail must be mesh or image');
  const given = props.plants ?? kind.plants;
  if (!Array.isArray(given) || !given.length || given.length > 12) return invalid('plants must be a list of 1 to 12 kinds of plant');
  const plants = (given as unknown[]).map((one, index): BedPlant => {
    if (typeof one === 'string') return { kind: one };
    const { kind: name, share = 1, props: own } = (typeof one === 'object' && one !== null ? one : {}) as Record<string, unknown>;
    if (typeof name !== 'string') return invalid(`plant ${index + 1} must be a kind of plant, or an object with a kind`);
    if (typeof share !== 'number' || !(share > 0)) return invalid(`plant ${index + 1}: share must be a number above 0`);
    if (own !== undefined && (typeof own !== 'object' || own === null || Array.isArray(own))) return invalid(`plant ${index + 1}: props must be an object of settings for geo:plant`);
    return { kind: name, share, ...(own !== undefined && { props: own as Record<string, unknown> }) };
  });
  // Soil, a little proud of the ground, and an edging round it.
  const ground = new Build(), top = Math.max(0.02, edge * 0.6);
  sheet(ground, area, top, tone.soil, invalid);
  const { outline } = area, thick = 0.07;
  if (edge > 0) {
    // Each corner of the edging: the outline, and the same moved out along the way between its two sides.
    const outer = outline.map((p, i): Flat => {
      const a = outline[(i + outline.length - 1) % outline.length], b = outline[(i + 1) % outline.length];
      const one = [p[0] - a[0], p[1] - a[1]], two = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(one[0], one[1]) || 1, l2 = Math.hypot(two[0], two[1]) || 1;
      // The outline runs clockwise seen from above, so its outside is to the left of the way it goes.
      const n1 = [-one[1] / l1, one[0] / l1], n2 = [-two[1] / l2, two[0] / l2], sum = [n1[0] + n2[0], n1[1] + n2[1]], size = Math.hypot(sum[0], sum[1]) || 1;
      const stretch = Math.min(3, 1 / Math.max(0.1, (sum[0] / size) * n1[0] + (sum[1] / size) * n1[1]));
      return [p[0] + sum[0] / size * thick * stretch, p[1] + sum[1] / size * thick * stretch];
    });
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length, a = outline[i], b = outline[j], c = outer[j], d = outer[i];
      const out: Vec3 = [-(b[1] - a[1]), 0, b[0] - a[0]], length = Math.hypot(out[0], out[2]) || 1, facing: Vec3 = [out[0] / length, 0, out[2] / length];
      const quad = (corners: Vec3[], normal: Vec3, color: Rgb): void => {
        const [q0, q1, q2, q3] = corners.map(point => ground.point(point, normal, color));
        // Wound so that it is seen from the side it faces.
        const [p0, p1, p2] = corners, u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        const facesIt = (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] + (u[0] * v[1] - u[1] * v[0]) * normal[2] > 0;
        if (facesIt) { ground.tri(q0, q1, q2); ground.tri(q0, q2, q3); } else { ground.tri(q0, q2, q1); ground.tri(q0, q3, q2); }
      };
      quad([[a[0], edge, a[1]], [b[0], edge, b[1]], [c[0], edge, c[1]], [d[0], edge, d[1]]], [0, 1, 0], tone.edgeColor);
      quad([[d[0], 0, d[1]], [c[0], 0, c[1]], [c[0], edge, c[1]], [d[0], edge, d[1]]], facing, shade(tone.edgeColor, 0.82));
      quad([[a[0], top, a[1]], [b[0], top, b[1]], [b[0], edge, b[1]], [a[0], edge, a[1]]], [-facing[0], 0, -facing[2]], shade(tone.edgeColor, 0.7));
    }
  }
  // Where the plants stand, and which plant each is: by its share of the bed.
  const places = scatter(area, spacing, seed, Math.min(spacing * 0.2, 0.3));
  if (places.length > bedMost) return invalid(`spacing is too close for a bed this large: at most ${bedMost} plants`);
  const shares = plants.reduce((sum, plant) => sum + (plant.share ?? 1), 0), matrices = plants.map(() => Array.from({ length: sorts }, (): number[] => []));
  const points: { position: Vec3; kind: string }[] = [];
  for (const { x, z, i, j } of places) {
    let pick = chance(i, j, seed + 11) * shares, which = 0;
    while (which < plants.length - 1 && pick >= (plants[which].share ?? 1)) pick -= plants[which++].share ?? 1;
    matrices[which][Math.floor(chance(i, j, seed + 12) * sorts)].push(...stood(x, top, z, chance(i, j, seed + 13) * Math.PI * 2, 0.85 + 0.3 * chance(i, j, seed + 14)));
    points.push({ position: [x, top, z], kind: plants[which].kind });
  }
  const standing: ContextValue[] = [];
  plants.forEach((plant, which) => matrices[which].forEach((stand, sort) => {
    if (!stand.length) return;
    // A plant is a mesh or several: each is drawn at every place the plant stands.
    const gather = (value: unknown): void => {
      const one = value as { kind?: unknown; geometries?: unknown[]; indices?: unknown[] } | null;
      if (one && one.kind === 'merge' && Array.isArray(one.geometries)) one.geometries.forEach(gather);
      else if (one && one.kind === undefined && Array.isArray(one.indices) && one.indices.length) standing.push({ kind: 'instances', geometry: one, matrices: stand } as unknown as ContextValue);
    };
    gather(grow({ ...plant.props, kind: plant.kind, seed: seed + 1 + sort + which * 8, ...(detail !== undefined && { detail }) }));
  }));
  const soil = ground.mesh as unknown as ContextValue;
  return { geometry: levels([soil, ...standing], [soil], far), points: { points } as unknown as ContextValue };
}
