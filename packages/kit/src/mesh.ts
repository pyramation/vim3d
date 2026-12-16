/**
 * A wall's pattern as a small image that repeats: boards with a line of shadow under each, or bricks in courses
 * with mortar between. A wall drawn this way is one flat piece whatever its size, in place of a strip of mesh for
 * every board or course.
 */
export interface SurfaceImage {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha bytes, row by row from the bottom. */
  readonly pixels: readonly number[];
  readonly repeat: true;
}

/** What every part is built with: a mesh that takes flat faces and boxes, and readers for a part's numbers and colours. */
export type Vec3 = [number, number, number];
export type Rgb = [number, number, number];
export type Invalid = (message: string) => never;
/** `glass` lists the triangles that are glass, as indices like `indices`; they are not in `indices`. */
export type PartMesh = {
  primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[]; glass: number[];
  /** With an image: where each corner is on it, two numbers a corner. */
  uvs?: number[]; image?: SurfaceImage;
};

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
export type Props = Readonly<Record<string, unknown>>;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Mesh {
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

  /**
   * A box. `skip` names faces to leave out because nothing can see them: `b` the back (against the wall), `f` the
   * front, `t` the top, `d` the underside, `l` and `r` the two ends.
   */
  box([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, color: Rgb, glass = false, skip = ''): void {
    if (!(x1 - x0 > 1e-9 && y1 - y0 > 1e-9 && z1 - z0 > 1e-9)) return;
    if (!skip.includes('f')) this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, [0, 0, 1], glass);
    if (!skip.includes('b')) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], color, [0, 0, -1]);
    if (!skip.includes('r')) this.face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], color, [1, 0, 0]);
    if (!skip.includes('l')) this.face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], color, [-1, 0, 0]);
    if (!skip.includes('t')) this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], color, [0, 1, 0]);
    if (!skip.includes('d')) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, [0, -1, 0]);
  }

  /** A bar of rectangular section from `a` to `b`, the middles of its lower edge at each end: `thick` across, `tall` up. */
  beam(a: Vec3, b: Vec3, thick: number, tall: number, color: Rgb): void {
    const dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz);
    if (run < 1e-9 || !(thick > 0 && tall > 0)) return;
    const nx = -dz / run * thick / 2, nz = dx / run * thick / 2;
    const end = (p: Vec3): Vec3[] => [[p[0] - nx, p[1], p[2] - nz], [p[0] + nx, p[1], p[2] + nz], [p[0] + nx, p[1] + tall, p[2] + nz], [p[0] - nx, p[1] + tall, p[2] - nz]];
    const s = end(a), e = end(b);
    this.face([s[1], e[1], e[2], s[2]], color, [nx, 0, nz]);
    this.face([s[0], e[0], e[3], s[3]], color, [-nx, 0, -nz]);
    this.face([s[3], s[2], e[2], e[3]], color, [0, 1, 0]);
    this.face([s[0], s[1], e[1], e[0]], color, [0, -1, 0]);
    this.face(s, color, [-dx, 0, -dz]);
    this.face(e, color, [dx, 0, dz]);
  }

  /**
   * A shape turned about an upright line through (`cx`, `cz`): `profile` lists [height, radius] up it. Round the
   * line it is smooth; along it each stretch of the profile is flat. `color` may give each side its own colour.
   */
  lathe(cx: number, cz: number, profile: readonly (readonly [number, number])[], sides: number, color: Rgb | ((side: number) => Rgb)): void {
    for (let i = 0; i < profile.length - 1; i++) {
      // Each stretch is taken going up, so its outside is always the same way round.
      const [[y0, r0], [y1, r1]] = profile[i][0] <= profile[i + 1][0] ? [profile[i], profile[i + 1]] : [profile[i + 1], profile[i]];
      const length = Math.hypot(y1 - y0, r1 - r0);
      if (length < 1e-9 || (r0 < 1e-9 && r1 < 1e-9)) continue;
      const nr = (y1 - y0) / length, ny = (r0 - r1) / length;
      for (let j = 0; j < sides; j++) {
        const tone = typeof color === 'function' ? color(j) : color, first = this.positions.length / 3;
        for (const a of [j, j + 1]) {
          const c = Math.cos(a / sides * 2 * Math.PI), s = Math.sin(a / sides * 2 * Math.PI);
          for (const [y, r] of [[y0, r0], [y1, r1]]) {
            this.positions.push(cx + r * c, y, cz + r * s);
            this.normals.push(nr * c, ny, nr * s);
            this.colors.push(...tone);
          }
        }
        if (r1 > 1e-9) this.indices.push(first, first + 1, first + 3);
        if (r0 > 1e-9) this.indices.push(first, first + 3, first + 2);
      }
    }
  }

  /** A flat disc of `sides` corners facing out of the wall, at depth `z`. */
  disc(cx: number, cy: number, radius: number, z: number, sides: number, color: Rgb): void {
    const corners: Vec3[] = [];
    for (let i = 0; i < sides; i++) corners.push([cx + radius * Math.cos(i / sides * 2 * Math.PI), cy + radius * Math.sin(i / sides * 2 * Math.PI), z]);
    this.face(corners, color, [0, 0, 1]);
  }

  /** Another part's mesh, set in a frame: its x, y and z turned to the three directions given, at `origin`. */
  place(part: PartMesh, origin: Vec3, x: Vec3, y: Vec3, z: Vec3): void {
    const first = this.positions.length / 3;
    for (let i = 0; i < part.positions.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        this.positions.push(origin[c] + x[c] * part.positions[i] + y[c] * part.positions[i + 1] + z[c] * part.positions[i + 2]);
        this.normals.push(x[c] * part.normals[i] + y[c] * part.normals[i + 1] + z[c] * part.normals[i + 2]);
      }
    }
    this.colors.push(...part.colors);
    for (const index of part.indices) this.indices.push(first + index);
    for (const index of part.glass) this.glass.push(first + index);
  }

  /** Another part's mesh, moved by `by`. */
  add(part: PartMesh, by: Vec3): void {
    const first = this.positions.length / 3;
    for (let i = 0; i < part.positions.length; i++) this.positions.push(part.positions[i] + by[i % 3]);
    this.normals.push(...part.normals);
    this.colors.push(...part.colors);
    for (const index of part.indices) this.indices.push(first + index);
    for (const index of part.glass) this.glass.push(first + index);
  }

  get mesh(): PartMesh {
    return { primitive: 'mesh', positions: this.positions, indices: this.indices, normals: this.normals, colors: this.colors, glass: this.glass };
  }
}

/** `#rrggbb` as linear red, green and blue. */
export function colorOf(props: Props, name: string, otherwise: string, invalid: Invalid): Rgb {
  const value = props[name] ?? otherwise;
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return invalid(name + ' must be a colour such as "#a0522d"');
  return [1, 3, 5].map(at => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
}

export function reader(props: Props, defaults: Readonly<Record<string, number>>, invalid: Invalid) {
  return (name: string, low = 0, high = Infinity): number => {
    const value = props[name] ?? defaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) {
      return invalid(`${name} must be a number from ${low}${high === Infinity ? ' up' : ' to ' + high}`);
    }
    return value;
  };
}

export const shade = (color: Rgb, by: number): Rgb => [color[0] * by, color[1] * by, color[2] * by];

/** Whether an option given as a number is on: above a half. So a kind can leave it to chance with a range `[0, 1]`. */
export const isOn = (value: number): boolean => value >= 0.5;

/** A prop that names one of a few kinds. */
export function oneOf<T extends string>(props: Props, name: string, kinds: readonly T[], otherwise: T, invalid: Invalid): T {
  const value = props[name] ?? otherwise;
  return typeof value === 'string' && (kinds as readonly string[]).includes(value) ? value as T : invalid(`${name} must be one of ${kinds.join(', ')}`);
}
