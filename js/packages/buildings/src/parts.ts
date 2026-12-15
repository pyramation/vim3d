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
export type PartMesh = { primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[] };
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
  face(corners: readonly Vec3[], color: Rgb, toward: Vec3): void {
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
    for (let i = 1; i < corners.length - 1; i++) this.indices.push(first, first + (flip ? i + 1 : i), first + (flip ? i : i + 1));
  }

  box([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, color: Rgb): void {
    if (!(x1 - x0 > 1e-9 && y1 - y0 > 1e-9 && z1 - z0 > 1e-9)) return;
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, [0, 0, 1]);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], color, [0, 0, -1]);
    this.face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], color, [1, 0, 0]);
    this.face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], color, [-1, 0, 0]);
    this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], color, [0, 1, 0]);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, [0, -1, 0]);
  }

  get mesh(): PartMesh {
    return { primitive: 'mesh', positions: this.positions, indices: this.indices, normals: this.normals, colors: this.colors };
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
  width: 1.1, height: 1.5, depth: 0.12, frame: 0.06, columns: 1, rows: 2, arch: 0, trim: 0.1, sill: 0.08, hood: 0,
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
  mesh.face([[0, 0, -depth], [w, 0, -depth], ...[...top].reverse()], glass, [0, 0, 1]);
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
  surround(mesh, w, h, arch, read('trim', 0, 1), read('sill', 0, 1), read('hood', 0, 1), trimColor, sillColor);
  return mesh.mesh;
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
    mesh.face(light.filter((p, i, all) => !i || p.join() !== all[i - 1].join()), glass, [0, 0, 1]);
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
      mesh.box([x0, y0, -depth], [x1, y1, -depth + (isGlass ? 0.008 : 0.022)], isGlass ? glass : shade(leaf, 1.25));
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
      face([[0, 0, 0], [0, short, 0], [0, mid, mid * tan]], wall, [-1, 0, 0]);
      face([[long, 0, 0], [long, short, 0], [long, mid, mid * tan]], wall, [1, 0, 0]);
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
  const w = read('width', 0.001), h = read('height', 0.001), board = read('board', 0.02), offset = read('offset', -1e6);
  const color = colorOf(props, 'color', '#6f6a66', invalid);
  const line = props.lineColor === undefined ? shade(color, 0.5) : colorOf(props, 'lineColor', '', invalid);
  const mesh = new Mesh();
  const gap = Math.min(0.022, board * 0.14);
  if (h / board > 400) return invalid('more than 400 boards; make board larger');
  // The first line at or below the wall's lower edge.
  let from = Math.floor(offset / board + 1e-9) * board - offset;
  for (; from < h - 1e-9; from += board) {
    const y0 = Math.max(0, from), y1 = Math.min(h, from + gap), y2 = Math.min(h, from + board);
    if (y1 > y0 + 1e-9) mesh.face([[0, y0, 0], [w, y0, 0], [w, y1, 0], [0, y1, 0]], line, [0, 0, 1]);
    if (y2 > Math.max(y0, y1) + 1e-9) mesh.face([[0, Math.max(y0, y1), 0], [w, Math.max(y0, y1), 0], [w, y2, 0], [0, y2, 0]], color, [0, 0, 1]);
  }
  return mesh.mesh;
}

/** The part nodes by type, for a grammar to put at its final pieces. */
export const partMakers: Readonly<Record<string, (props: Props, node: string) => PartMesh>> = {
  'geo:window': windowMesh, 'geo:door': doorMesh, 'geo:roof': roofMesh, 'geo:siding': sidingMesh,
};
