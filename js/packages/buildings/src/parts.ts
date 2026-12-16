import { fail } from '@vim3d/core';

/**
 * The parts a building is finished with: a window, a door, a roof. Each is a function of a few numbers.
 *
 * A window or a door fills an opening in a wall. It is built in the opening's own frame: x across it, y up it, and z
 * out of the wall, with the opening's lower left corner at the origin. A roof covers a rectangle: x and y along its
 * two sides and z up.
 */
type Vec3 = [number, number, number];
type Rgb = [number, number, number];
type Invalid = (message: string) => never;
/** `glass` lists the triangles that are glass, as indices like `indices`; they are not in `indices`. */
export type PartMesh = { primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[]; glass: number[] };

/** The glass triangles of a mesh as a mesh of their own, with only the corners they use. */
export function glassOf(mesh: PartMesh): Omit<PartMesh, 'glass'> {
  const seen = new Map<number, number>(), out = { primitive: 'mesh' as const, positions: [] as number[], indices: [] as number[], normals: [] as number[], colors: [] as number[] };
  for (const index of mesh.glass) {
    let at = seen.get(index);
    if (at === undefined) {
      seen.set(index, at = out.positions.length / 3);
      for (const key of ['positions', 'normals', 'colors'] as const) out[key].push(mesh[key][index * 3], mesh[key][index * 3 + 1], mesh[key][index * 3 + 2]);
    }
    out.indices.push(at);
  }
  return out;
}
type Props = Readonly<Record<string, unknown>>;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

class Mesh {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  /** A flat face through the corners given in order round it, facing the way `toward` points. */
  readonly glass: number[] = [];

  face(corners: readonly Vec3[], color: Rgb, toward: Vec3, glass = false): void {
    let normal: Vec3 = [0, 0, 0];
    for (let i = 1; i < corners.length - 1 && Math.hypot(...normal) < 1e-12; i++) normal = cross(sub(corners[i], corners[0]), sub(corners[i + 1], corners[0]));
    const size = Math.hypot(...normal);
    if (size < 1e-12) return;
    const flip = dot(normal, toward) < 0;
    normal = normal.map(c => (flip ? -c : c) / size || 0) as Vec3;
    const first = this.positions.length / 3;
    for (const corner of corners) {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.colors.push(...color);
    }
    for (let i = 1; i < corners.length - 1; i++) (glass ? this.glass : this.indices).push(first, first + (flip ? i + 1 : i), first + (flip ? i : i + 1));
  }

  box([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, color: Rgb, glass = false): void {
    if (!(x1 - x0 > 1e-9 && y1 - y0 > 1e-9 && z1 - z0 > 1e-9)) return;
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, [0, 0, 1], glass);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], color, [0, 0, -1]);
    this.face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], color, [1, 0, 0]);
    this.face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], color, [-1, 0, 0]);
    this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], color, [0, 1, 0]);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, [0, -1, 0]);
  }

  get mesh(): PartMesh {
    return { primitive: 'mesh', positions: this.positions, indices: this.indices, normals: this.normals, colors: this.colors, glass: this.glass };
  }
}

/** `#rrggbb` as linear red, green and blue. */
function colorOf(props: Props, name: string, otherwise: string, invalid: Invalid): Rgb {
  const value = props[name] ?? otherwise;
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return invalid(name + ' must be a colour such as "#a0522d"');
  return [1, 3, 5].map(at => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
}

function reader(props: Props, defaults: Readonly<Record<string, number>>, invalid: Invalid) {
  return (name: string, low = 0, high = Infinity): number => {
    const value = props[name] ?? defaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) {
      return invalid(`${name} must be a number from ${low}${high === Infinity ? ' up' : ' to ' + high}`);
    }
    return value;
  };
}

const shade = (color: Rgb, by: number): Rgb => [color[0] * by, color[1] * by, color[2] * by];

/** The opening cut back into the wall: its sides, and the wall left above an arched top. Returns the arch's points. */
function opening(mesh: Mesh, w: number, h: number, depth: number, arch: number, wall: Rgb, inside: Rgb): Vec3[] {
  const rise = Math.min(arch * w / 2, h * 0.6), spring = h - rise;
  // The top edge of the opening, left to right: a straight line, or half an ellipse.
  const top: [number, number][] = [];
  const steps = rise > 1e-9 ? 10 : 1;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * i / steps;
    top.push(rise > 1e-9 ? [w / 2 - w / 2 * Math.cos(a), spring + rise * Math.sin(a)] : [i * w, h]);
  }
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = top[i], [bx, by] = top[i + 1];
    // The wall between the arch and the top of the piece, and the underside of the arch.
    if (rise > 1e-9) mesh.face([[ax, ay, 0], [bx, by, 0], [bx, h, 0], [ax, h, 0]], wall, [0, 0, 1]);
    mesh.face([[ax, ay, 0], [bx, by, 0], [bx, by, -depth], [ax, ay, -depth]], inside, [w / 2 - (ax + bx) / 2, -1, 0]);
  }
  mesh.face([[0, 0, 0], [0, spring, 0], [0, spring, -depth], [0, 0, -depth]], inside, [1, 0, 0]);
  mesh.face([[w, 0, 0], [w, spring, 0], [w, spring, -depth], [w, 0, -depth]], inside, [-1, 0, 0]);
  mesh.face([[0, 0, 0], [w, 0, 0], [w, 0, -depth], [0, 0, -depth]], inside, [0, 1, 0]);
  return top.map(([x, y]) => [x, y, -depth]);
}

/** The casing round an opening, a sill under it and a hood over it, standing out from the wall. */
function surround(mesh: Mesh, w: number, h: number, arch: number, trim: number, sill: number, hood: number, color: Rgb, sillColor: Rgb): void {
  const stand = 0.04, top = arch > 0 ? h - Math.min(arch * w / 2, h * 0.6) : h;
  if (trim > 0) {
    mesh.box([-trim, 0, 0], [0, top, stand], color);
    mesh.box([w, 0, 0], [w + trim, top, stand], color);
    if (!(arch > 0)) mesh.box([-trim, h, 0], [w + trim, h + trim, stand], color);
  }
  if (sill > 0) mesh.box([-trim - 0.04, -0.07, 0], [w + trim + 0.04, 0, sill], sillColor);
  if (hood > 0) {
    const base = h + (arch > 0 ? 0 : trim);
    mesh.box([-trim - hood * 0.6, base, 0], [w + trim + hood * 0.6, base + 0.09, hood], color);
    // Two brackets carry the hood.
    mesh.box([-trim, base - 0.16, 0], [-trim + 0.08, base, hood * 0.7], color);
    mesh.box([w + trim - 0.08, base - 0.16, 0], [w + trim, base, hood * 0.7], color);
  }
}

export const windowDefaults = {
  width: 1.1, height: 1.5, depth: 0.12, frame: 0.06, columns: 1, rows: 2, arch: 0, trim: 0.1, sill: 0.08, hood: 0, pediment: 0,
};

/** A window: the opening set back into the wall, glass, a frame with glazing bars, and its surround. */
export function windowMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, windowDefaults, invalid);
  const w = read('width', 0.05), h = read('height', 0.05), depth = read('depth', 0, 2), frame = Math.min(read('frame', 0, 1), w / 4, h / 4);
  const columns = Math.round(read('columns', 1, 24)), rows = Math.round(read('rows', 1, 24)), arch = read('arch', 0, 1);
  const frameColor = colorOf(props, 'frameColor', '#f2efe6', invalid), glass = colorOf(props, 'glassColor', '#27384a', invalid);
  const wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const trimColor = props.trimColor === undefined ? frameColor : colorOf(props, 'trimColor', '', invalid);
  const sillColor = props.sillColor === undefined ? trimColor : colorOf(props, 'sillColor', '', invalid);
  const mesh = new Mesh();
  const top = opening(mesh, w, h, depth, arch, wall, shade(trimColor, 0.8));
  const spring = top[0][1];
  // The glass, in one piece: the upright part and whatever is under the arch.
  mesh.face([[0, 0, -depth], [w, 0, -depth], ...[...top].reverse()], glass, [0, 0, 1], true);
  // The frame and its bars stand a little proud of the glass.
  const front = -depth + 0.035, bar = frame * 0.55;
  mesh.box([0, 0, -depth], [frame, spring, front], frameColor);
  mesh.box([w - frame, 0, -depth], [w, spring, front], frameColor);
  mesh.box([frame, 0, -depth], [w - frame, frame, front], frameColor);
  mesh.box([frame, spring - frame, -depth], [w - frame, spring, front], frameColor);
  for (let i = 1; i < columns; i++) {
    const x = frame + (w - 2 * frame) * i / columns;
    mesh.box([x - bar / 2, frame, -depth], [x + bar / 2, spring - frame, front], frameColor);
  }
  for (let i = 1; i < rows; i++) {
    const y = frame + (spring - 2 * frame) * i / rows;
    // The middle bar of a sash window is the meeting rail, heavier than the rest.
    const thick = rows === 2 ? frame * 0.8 : bar;
    mesh.box([frame, y - thick / 2, -depth], [w - frame, y + thick / 2, front + (rows === 2 ? 0.015 : 0)], frameColor);
  }
  const trim = read('trim', 0, 1), hood = read('hood', 0, 1), pediment = read('pediment', 0, 1);
  surround(mesh, w, h, arch, trim, read('sill', 0, 1), hood, trimColor, sillColor);
  if (pediment > 0 && hood > 0) gablet(mesh, -trim - hood * 0.6, w + trim + hood * 0.6, h + (arch > 0 ? 0 : trim) + 0.09, pediment, hood, trimColor);
  return mesh.mesh;
}

/** A small triangular gable, as over a window or a porch: `pitch` 1 rises a quarter of its width. */
function gablet(mesh: Mesh, x0: number, x1: number, y: number, pitch: number, out: number, color: Rgb): void {
  const mid = (x0 + x1) / 2, top = y + (x1 - x0) * 0.25 * pitch, edge = 0.06;
  mesh.face([[x0, y, out], [x1, y, out], [mid, top, out]], shade(color, 0.92), [0, 0, 1]);
  mesh.face([[x0, y, 0], [x0, y, out], [mid, top, out], [mid, top, 0]], color, [-1, 1, 0]);
  mesh.face([[x1, y, 0], [x1, y, out], [mid, top, out], [mid, top, 0]], color, [1, 1, 0]);
  // A raised edge along the two slopes.
  for (const [ax, bx] of [[x0, mid], [x1, mid]]) {
    const lean = (top - y) / Math.abs(bx - ax) * edge;
    mesh.face([[ax, y, out + 0.03], [ax + Math.sign(bx - ax) * edge * 1.6, y, out + 0.03], [bx, top - lean * 1.6, out + 0.03], [bx, top, out + 0.03]], color, [0, 0, 1]);
  }
}

export const doorDefaults = {
  width: 1.1, height: 2.3, depth: 0.15, frame: 0.07, panels: 3, columns: 2, transom: 0, arch: 0, trim: 0.12, hood: 0, glazed: 0,
};

/** A door: the opening, a leaf with raised panels, a light over it, and its surround. */
export function doorMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, doorDefaults, invalid);
  const w = read('width', 0.05), h = read('height', 0.05), depth = read('depth', 0, 2), frame = Math.min(read('frame', 0, 1), w / 4, h / 4);
  const panels = Math.round(read('panels', 0, 12)), columns = Math.round(read('columns', 1, 6));
  const transom = read('transom', 0, 0.5), arch = read('arch', 0, 1), glazed = read('glazed', 0, 1);
  const leaf = colorOf(props, 'color', '#5a3a22', invalid), frameColor = colorOf(props, 'frameColor', '#f2efe6', invalid);
  const glass = colorOf(props, 'glassColor', '#27384a', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const trimColor = props.trimColor === undefined ? frameColor : colorOf(props, 'trimColor', '', invalid);
  const mesh = new Mesh();
  const top = opening(mesh, w, h, depth, arch, wall, shade(trimColor, 0.8));
  const spring = top[0][1], front = -depth + 0.04;
  // The leaf reaches up to the light over the door, if there is one; the arch, if any, is glass.
  const head = arch > 0 ? spring : h * (1 - transom);
  mesh.face([[0, 0, -depth], [w, 0, -depth], [w, head, -depth], [0, head, -depth]], leaf, [0, 0, 1]);
  if (head < h - 1e-9 || arch > 0) {
    const light: Vec3[] = [[0, head, -depth], [w, head, -depth], ...[...top].reverse()];
    mesh.face(light.filter((p, i, all) => !i || p.join() !== all[i - 1].join()), glass, [0, 0, 1], true);
    mesh.box([0, head - frame / 2, -depth], [w, head + frame / 2, front], frameColor);
  }
  mesh.box([0, 0, -depth], [frame, spring, front], frameColor);
  mesh.box([w - frame, 0, -depth], [w, spring, front], frameColor);
  if (!(arch > 0)) mesh.box([frame, h - frame, -depth], [w - frame, h, front], frameColor);
  // Raised panels, in rows; the upper `glazed` share of the rows is glass.
  const gap = 0.09, inner = [frame + gap, w - frame - gap], low = gap, high = head - frame / 2 - gap;
  for (let row = 0; row < panels; row++) {
    for (let column = 0; column < columns; column++) {
      const x0 = inner[0] + (inner[1] - inner[0]) * column / columns + (column ? gap / 2 : 0);
      const x1 = inner[0] + (inner[1] - inner[0]) * (column + 1) / columns - (column < columns - 1 ? gap / 2 : 0);
      const y0 = low + (high - low) * row / panels + (row ? gap / 2 : 0), y1 = low + (high - low) * (row + 1) / panels - (row < panels - 1 ? gap / 2 : 0);
      const isGlass = row >= panels - Math.round(glazed * panels);
      mesh.box([x0, y0, -depth], [x1, y1, -depth + (isGlass ? 0.008 : 0.022)], isGlass ? glass : shade(leaf, 1.25), isGlass);
    }
  }
  // The handle.
  mesh.box([w - frame - 0.16, head * 0.45, -depth], [w - frame - 0.1, head * 0.45 + 0.14, -depth + 0.06], [0.6, 0.5, 0.2]);
  surround(mesh, w, h, arch, read('trim', 0, 1), 0, read('hood', 0, 1), trimColor, trimColor);
  return mesh.mesh;
}

export const roofKinds = ['flat', 'hip', 'gable', 'shed', 'mansard'] as const;
export const roofDefaults = { width: 8, depth: 10, pitch: 30, overhang: 0.3, parapet: 0.5, rise: 2.4 };

/**
 * A roof over a rectangle `width` by `depth`.
 *
 * - `flat`: a deck with a low wall (`parapet`) round it.
 * - `hip`: four slopes at `pitch`, meeting in a ridge along the longer side. Its height is half the shorter side
 *   times tan(pitch).
 * - `gable`: two slopes and an upright triangle of wall at each end. `ridge` (`x` or `y`) says which way it runs.
 * - `shed`: one slope, rising along y.
 * - `mansard`: steep slopes `rise` high, then a flat top.
 */
export function roofMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, roofDefaults, invalid);
  const kind = props.kind ?? 'hip';
  if (typeof kind !== 'string' || !(roofKinds as readonly string[]).includes(kind)) return invalid('kind must be one of ' + roofKinds.join(', '));
  const w = read('width', 0.05), d = read('depth', 0.05), tan = Math.tan(read('pitch', 0, 85) * Math.PI / 180);
  const over = kind === 'flat' || kind === 'mansard' ? 0 : read('overhang', 0, 5);
  const color = colorOf(props, 'color', '#5c5148', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const gableColor = props.gableColor === undefined ? wall : colorOf(props, 'gableColor', '', invalid);
  const rakeColor = props.trimColor === undefined ? undefined : colorOf(props, 'trimColor', '', invalid);
  const mesh = new Mesh();
  const ridge = props.ridge ?? (w >= d ? 'x' : 'y');
  if (ridge !== 'x' && ridge !== 'y') return invalid('ridge must be x or y');
  // Built with the ridge along x, then turned if it runs along y.
  const turned = ridge === 'y' && (kind === 'hip' || kind === 'gable');
  const [long, short] = turned ? [d, w] : [w, d];
  const at = (x: number, y: number, z: number): Vec3 => (turned ? [y, x, z] : [x, y, z]);
  const face = (corners: [number, number, number][], tone: Rgb, toward: [number, number, number]) => mesh.face(corners.map(c => at(...c)), tone, at(...toward));
  const x0 = -over, x1 = long + over, y0 = -over, y1 = short + over, mid = short / 2;
  if (kind === 'flat') {
    const p = read('parapet', 0, 5), t = Math.min(0.22, w / 4, d / 4);
    mesh.face([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], color, [0, 0, 1]);
    if (p > 0) {
      mesh.box([0, 0, 0], [w, t, p], wall);
      mesh.box([0, d - t, 0], [w, d, p], wall);
      mesh.box([0, t, 0], [t, d - t, p], wall);
      mesh.box([w - t, t, 0], [w, d - t, p], wall);
    }
  } else if (kind === 'shed') {
    const top = (y1 - y0) * tan;
    mesh.face([[-over, y0, 0], [w + over, y0, 0], [w + over, y1, top], [-over, y1, top]], color, [0, 0, 1]);
    // The wall under the high edge and the two triangles at the sides.
    mesh.face([[0, d, 0], [w, d, 0], [w, d, (d + over) * tan], [0, d, (d + over) * tan]], wall, [0, 1, 0]);
    mesh.face([[0, 0, over * tan], [0, d, (d + over) * tan], [0, d, 0], [0, 0, 0]], wall, [-1, 0, 0]);
    mesh.face([[w, 0, over * tan], [w, d, (d + over) * tan], [w, d, 0], [w, 0, 0]], wall, [1, 0, 0]);
  } else if (kind === 'mansard') {
    const rise = read('rise', 0.05), inset = Math.min(rise / Math.tan(70 * Math.PI / 180), w / 2 - 0.05, d / 2 - 0.05);
    const a: Vec3[] = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]];
    const b: Vec3[] = [[inset, inset, rise], [w - inset, inset, rise], [w - inset, d - inset, rise], [inset, d - inset, rise]];
    const out: Vec3[] = [[0, -1, 0.3], [1, 0, 0.3], [0, 1, 0.3], [-1, 0, 0.3]];
    for (let i = 0; i < 4; i++) mesh.face([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], color, out[i]);
    mesh.face(b, shade(color, 0.85), [0, 0, 1]);
  } else {
    // The ridge is as high as the slope climbs over half the shorter side. The eaves hang below the wall top.
    const height = (mid + over) * tan, drop = -over * tan;
    if (kind === 'gable') {
      face([[x0, y0, drop], [x1, y0, drop], [x1, mid, mid * tan], [x0, mid, mid * tan]], color, [0, -1, 1]);
      face([[x0, y1, drop], [x1, y1, drop], [x1, mid, mid * tan], [x0, mid, mid * tan]], color, [0, 1, 1]);
      face([[0, 0, 0], [0, short, 0], [0, mid, mid * tan]], gableColor, [-1, 0, 0]);
      face([[long, 0, 0], [long, short, 0], [long, mid, mid * tan]], gableColor, [1, 0, 0]);
      if (rakeColor) {
        // Boards along the two slopes of each gable, and one across its foot.
        const board = 0.24, top = mid * tan;
        for (const [x, way] of [[-over - 0.02, -1], [long + over + 0.02, 1]] as const) {
          face([[x, y0, drop], [x, mid, top], [x, mid, top - board], [x, y0, drop - board]], rakeColor, [way, 0, 0]);
          face([[x, y1, drop], [x, mid, top], [x, mid, top - board], [x, y1, drop - board]], rakeColor, [way, 0, 0]);
          face([[x, y0, drop], [x - way * (over + 0.02), y0, drop], [x - way * (over + 0.02), mid, top], [x, mid, top]], color, [0, -1, 1]);
        }
      }
    } else {
      // A hip's ridge stops half the shorter side short of each end.
      const top = height + drop, r0 = x0 + (mid + over), r1 = x1 - (mid + over);
      face([[x0, y0, drop], [x1, y0, drop], [r1, mid, top], [r0, mid, top]], color, [0, -1, 1]);
      face([[x0, y1, drop], [x1, y1, drop], [r1, mid, top], [r0, mid, top]], color, [0, 1, 1]);
      face([[x0, y0, drop], [x0, y1, drop], [r0, mid, top]], color, [-1, 0, 1]);
      face([[x1, y0, drop], [x1, y1, drop], [r1, mid, top]], color, [1, 0, 1]);
    }
  }
  return mesh.mesh;
}

export const sidingDefaults = { width: 4, height: 3, board: 0.19, offset: 0 };

/**
 * A wall of boards laid across it, each with a line of shadow under its lower edge. The lines fall at whole numbers
 * of `board` above the ground, where `offset` is the height of the wall's lower edge, so two pieces of wall side by
 * side have their boards in line whatever their sizes.
 */
export function sidingMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, sidingDefaults, invalid);
  const w = read('width', 0.001), h = read('height', 0.001), offset = read('offset', -1e6);
  // Never more than 400 boards: on a very tall wall they are made taller.
  const board = Math.max(read('board', 0.02), h / 400);
  const color = colorOf(props, 'color', '#6f6a66', invalid);
  const line = props.lineColor === undefined ? shade(color, 0.5) : colorOf(props, 'lineColor', '', invalid);
  const mesh = new Mesh();
  const gap = Math.min(0.022, board * 0.14);
  // The first line at or below the wall's lower edge.
  let from = Math.floor(offset / board + 1e-9) * board - offset;
  for (; from < h - 1e-9; from += board) {
    const y0 = Math.max(0, from), y1 = Math.min(h, from + gap), y2 = Math.min(h, from + board);
    if (y1 > y0 + 1e-9) mesh.face([[0, y0, 0], [w, y0, 0], [w, y1, 0], [0, y1, 0]], line, [0, 0, 1]);
    if (y2 > Math.max(y0, y1) + 1e-9) mesh.face([[0, Math.max(y0, y1), 0], [w, Math.max(y0, y1), 0], [w, y2, 0], [0, y2, 0]], color, [0, 0, 1]);
  }
  return mesh.mesh;
}

export const corniceDefaults = { width: 4, height: 1, out: 0.4, spacing: 0.62 };

/**
 * A cornice across the top of a wall: a frieze, brackets at even steps with a panel between each pair, and above
 * them mouldings that step out to the crown.
 */
export function corniceMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, corniceDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.05), out = read('out', 0, 3), spacing = read('spacing', 0.1);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const accent = props.accentColor === undefined ? shade(color, 0.85) : colorOf(props, 'accentColor', '', invalid);
  const mesh = new Mesh();
  const frieze = h * 0.58;
  mesh.face([[0, 0, 0], [w, 0, 0], [w, frieze, 0], [0, frieze, 0]], color, [0, 0, 1]);
  mesh.box([0, 0, 0], [w, h * 0.07, 0.05], color);
  // Mouldings, each standing out further than the one below.
  mesh.box([0, frieze, 0], [w, h * 0.7, out * 0.4], color);
  mesh.box([0, h * 0.7, 0], [w, h * 0.86, out], color);
  mesh.box([0, h * 0.86, 0], [w, h, out * 1.12], shade(color, 1.04));
  // A row of small blocks under the crown.
  const teeth = Math.max(1, Math.round(w / 0.16));
  for (let i = 0; i < teeth; i++) {
    const x = (i + 0.25) * w / teeth;
    mesh.box([x, h * 0.62, out * 0.4], [x + w / teeth * 0.5, h * 0.7, out * 0.55], color);
  }
  const count = Math.max(2, Math.round(w / spacing) + 1), thick = Math.min(0.11, w / count / 3);
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : (w - thick) * i / (count - 1);
    // A bracket: deep at the top, shallow at the foot.
    mesh.box([x, h * 0.36, 0], [x + thick, h * 0.7, out * 0.85], color);
    mesh.box([x, h * 0.12, 0], [x + thick, h * 0.36, out * 0.4], color);
    if (i < count - 1) {
      const next = (w - thick) * (i + 1) / (count - 1), gap = (next - x - thick) * 0.14;
      mesh.box([x + thick + gap, h * 0.16, 0], [next - gap, frieze - h * 0.08, 0.025], accent);
    }
  }
  return mesh.mesh;
}

export const panelDefaults = { width: 1, height: 0.7, border: 0.08 };

/** A raised panel: a moulded frame round a field, as under a window. */
export function panelMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, panelDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.01), b = Math.min(read('border', 0, 1), w / 4, h / 4);
  const color = colorOf(props, 'color', '#8fa9b8', invalid), frame = colorOf(props, 'frameColor', '#f2efe6', invalid);
  const mesh = new Mesh();
  mesh.face([[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], color, [0, 0, 1]);
  mesh.box([0, 0, 0], [w, b, 0.035], frame);
  mesh.box([0, h - b, 0], [w, h, 0.035], frame);
  mesh.box([0, b, 0], [b, h - b, 0.035], frame);
  mesh.box([w - b, b, 0], [w, h - b, 0.035], frame);
  mesh.box([b * 1.9, b * 1.9, 0], [w - b * 1.9, h - b * 1.9, 0.02], shade(color, 1.12));
  return mesh.mesh;
}

export const stairsDefaults = { width: 1.6, height: 2.6, tread: 0.28, landing: 1, wall: 0.16 };

/** Steps down from a door to the ground, out from the wall, with a low wall each side and a post at the foot. */
export function stairsMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, stairsDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.05), tread = read('tread', 0.1, 1), landing = read('landing', 0, 5);
  const side = Math.min(read('wall', 0, 1), w / 4);
  const color = colorOf(props, 'color', '#b9b4aa', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const cap = props.trimColor === undefined ? wall : colorOf(props, 'trimColor', '', invalid);
  const mesh = new Mesh();
  const steps = Math.max(1, Math.round(h / 0.18)), riser = h / steps;
  let z = 0;
  for (let k = 0; k < steps; k++) {
    const top = h - k * riser, run = k ? tread : landing + tread;
    mesh.box([side, 0, z], [w - side, top, z + run], color);
    z += run;
  }
  if (side > 0) {
    // A wall each side: level beside the landing, then sloping down with the steps.
    const rail = 0.8, foot = Math.max(rail, riser + rail);
    for (const x of [0, w - side]) {
      mesh.box([x, 0, 0], [x + side, h + rail, landing], wall);
      const a: Vec3[] = [[x, 0, landing], [x, h + rail, landing], [x, foot, z], [x, 0, z]];
      const b = a.map(([, y, zz]): Vec3 => [x + side, y, zz]);
      mesh.face(a, wall, [-1, 0, 0]);
      mesh.face(b, wall, [1, 0, 0]);
      mesh.face([a[1], b[1], b[2], a[2]], cap, [0, 1, 1]);
      mesh.face([a[2], b[2], b[3], a[3]], wall, [0, 0, 1]);
    }
  }
  if (side > 0) {
    // A post at the foot of each wall.
    for (const x of [-0.04, w - side - 0.04]) {
      mesh.box([x, 0, z], [x + side + 0.08, 1.15, z + side + 0.08], wall);
      mesh.box([x - 0.04, 1.15, z - 0.04], [x + side + 0.12, 1.22, z + side + 0.12], cap);
    }
  }
  return mesh.mesh;
}

export const porticoDefaults = { width: 1.7, height: 3, out: 0.9, column: 0.17, pediment: 1 };

/** A porch over a door: two columns and two flat ones against the wall, a beam across them, and a small gable. */
export function porticoMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, porticoDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.5), out = read('out', 0.1, 5), c = Math.min(read('column', 0.03, 1), w / 5);
  const pediment = read('pediment', 0, 2);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const mesh = new Mesh();
  const beam = Math.min(0.42, h * 0.16), top = h - beam;
  for (const x of [0, w - c]) {
    for (const [z0, z1] of [[out - c, out], [0, c * 0.4]]) {
      mesh.box([x, 0.14, z0], [x + c, top - 0.1, z1], color);
      // A base and a head, wider than the shaft.
      mesh.box([x - 0.04, 0, z0 - (z0 ? 0.04 : 0)], [x + c + 0.04, 0.14, z1 + 0.04], color);
      mesh.box([x - 0.04, top - 0.1, z0 - (z0 ? 0.04 : 0)], [x + c + 0.04, top, z1 + 0.04], color);
    }
  }
  mesh.box([-0.06, top, 0], [w + 0.06, h - beam * 0.3, out + 0.06], color);
  mesh.box([-0.14, h - beam * 0.3, 0], [w + 0.14, h, out + 0.14], shade(color, 1.04));
  if (pediment > 0) gablet(mesh, -0.14, w + 0.14, h, pediment, out + 0.14, color);
  return mesh.mesh;
}

export const chimneyDefaults = { width: 0.7, depth: 0.7, height: 2.4 };

/** A chimney standing on a rectangle: a shaft, a wider band near the top, and two pots. */
export function chimneyMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, chimneyDefaults, invalid);
  const w = read('width', 0.05), d = read('depth', 0.05), h = read('height', 0.1);
  const color = colorOf(props, 'color', '#8a4f3d', invalid), pot = colorOf(props, 'potColor', '#b5694a', invalid);
  const mesh = new Mesh();
  mesh.box([0, 0, 0], [w, d, h - 0.25], color);
  mesh.box([-0.05, -0.05, h - 0.25], [w + 0.05, d + 0.05, h - 0.1], shade(color, 0.9));
  mesh.box([0, 0, h - 0.1], [w, d, h], color);
  for (const x of [w * 0.2, w * 0.6]) mesh.box([x, d * 0.3, h], [x + w * 0.2, d * 0.7, h + 0.3], pot);
  return mesh.mesh;
}

/** The part nodes by type, for a grammar to put at its final pieces. */
export const partMakers: Readonly<Record<string, (props: Props, node: string) => PartMesh>> = {
  'geo:window': windowMesh, 'geo:door': doorMesh, 'geo:roof': roofMesh, 'geo:siding': sidingMesh,
  'geo:cornice': corniceMesh, 'geo:panel': panelMesh, 'geo:stairs': stairsMesh, 'geo:portico': porticoMesh, 'geo:chimney': chimneyMesh,
};
