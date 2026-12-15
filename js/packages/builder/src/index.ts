/**
 * Write Vim3D scene files from code.
 *
 * A program that works out a scene (from a survey, a plan, a dataset) should hand Vim3D boxes and extrusions, not
 * triangles. This builder emits the compact Spec 2 commands for them, checks names as it goes, and formats numbers
 * the same way as its Python twin (`python/vim3d_builder`), so both produce the same text for the same calls.
 */

export type Vec3 = readonly [number, number, number];

export interface Material {
  /** Linear RGB, or RGBA; alpha defaults to 1. */
  readonly diffuse?: readonly [number, number, number] | readonly [number, number, number, number];
  readonly roughness?: number;
  readonly metalness?: number;
  /** Emitted radiance, linear RGB. */
  readonly emission?: Vec3;
  readonly transmission?: number;
  readonly ior?: number;
  /** A texture asset: a path relative to the scene file, a built-in name or a URL. */
  readonly texture?: string;
}

export interface Placement {
  /** Where the object's origin goes, in scene units. */
  readonly at?: Vec3;
  /** One rotation: degrees about an axis, `[degrees, x, y, z]`. */
  readonly rotate?: readonly [number, number, number, number];
  readonly scale?: Vec3;
}

export interface Solid extends Placement {
  /** The object's name: unique in the scene, no spaces or slashes. It becomes `/obj/NAME`. */
  readonly name: string;
  readonly material?: Material;
  /** Semantic tags (`wall`, `glass`, `section`): lowercase identifiers a viewer can show, hide or restyle by. */
  readonly tags?: readonly string[];
  /** Hidden until a viewer shows it (by tag) or a timed `show`. */
  readonly hidden?: boolean;
}

export interface Box extends Solid {
  /** Width (x), height (y) and depth (z). The box is centred on its origin. */
  readonly size: Vec3;
}

export interface Extrusion extends Solid {
  /** At least three `[x, z]` points; the ring is closed for you. */
  readonly footprint: readonly (readonly [number, number])[];
  readonly height: number;
  /** The height of the underside (default 0). */
  readonly base?: number;
}

export interface Mesh extends Solid {
  /** `x, y, z` for each vertex, flat. */
  readonly positions: readonly number[];
  /** Three vertex numbers for each triangle, flat. */
  readonly indices?: readonly number[];
  /** Linear `r, g, b` for each vertex, flat. */
  readonly colors?: readonly number[];
}

export interface Camera {
  readonly name: string;
  readonly position: Vec3;
  readonly lookat: Vec3;
  readonly fovy?: number;
  readonly znear?: number;
  readonly zfar?: number;
}

export interface Instance extends Placement {
  /** Another scene file, relative to the file this text is written to. */
  readonly path: string;
  /** The name the instance gets here: its objects become `/obj/NAME/...`. */
  readonly name: string;
}

export interface SceneBuilderOptions {
  /** Decimal places kept in every number (default 3). */
  readonly precision?: number;
}

const NAME = /^[^\s/"#]+$/;
const TAG = /^[a-z][a-z\d_-]*$/;

export class SceneBuilder {
  private readonly lines: string[] = ['vim3d 2'];
  private readonly names = new Set<string>();
  private readonly precision: number;

  constructor(options: SceneBuilderOptions = {}) {
    const precision = options.precision ?? 3;
    if (!Number.isInteger(precision) || precision < 0 || precision > 9) throw new RangeError('precision must be a whole number from 0 to 9');
    this.precision = precision;
  }

  /** A `#` comment line for each line of `text`. */
  comment(text: string): this {
    for (const line of text.split('\n')) this.lines.push(line ? '# ' + line : '#');
    return this;
  }

  /** Scene text passed through as it is: world settings, lights, anything this builder has no call for. */
  raw(text: string): this {
    this.lines.push(...text.replace(/\n+$/, '').split('\n'), '');
    return this;
  }

  /** Textual include of another scene file: it shares this scene's names. */
  include(path: string): this {
    this.lines.push('include ' + quote(path), '');
    return this;
  }

  /** An independent copy of another scene file (`import PATH as NAME`), placed as one object. */
  instance(instance: Instance): this {
    this.claim(instance.name);
    this.lines.push(`import ${quote(instance.path)} as ${instance.name}`, ...this.placement(instance), '');
    return this;
  }

  box(box: Box): this {
    const [width, height, depth] = box.size;
    return this.solid(box, 'geo:box', [`set width ${this.n(width)}`, `set height ${this.n(height)}`, `set depth ${this.n(depth)}`]);
  }

  extrude(extrusion: Extrusion): this {
    if (extrusion.footprint.length < 3) throw new RangeError(extrusion.name + ': a footprint needs at least three points');
    if (!(extrusion.height > 0)) throw new RangeError(extrusion.name + ': height must be positive');
    const ring = extrusion.footprint.map(([x, z]) => `[${this.n(x)}, ${this.n(z)}]`).join(', ');
    return this.solid(extrusion, 'geo:extrude', [
      `set footprint [${ring}]`, `set height ${this.n(extrusion.height)}`,
      ...(extrusion.base ? [`set base ${this.n(extrusion.base)}`] : []),
    ]);
  }

  mesh(mesh: Mesh): this {
    const { positions, indices, colors } = mesh;
    if (positions.length % 3) throw new RangeError(mesh.name + ': positions come in threes');
    if (indices && indices.length % 3) throw new RangeError(mesh.name + ': indices come in threes');
    if (indices?.some(i => !Number.isInteger(i) || i < 0 || i >= positions.length / 3)) throw new RangeError(mesh.name + ': an index points at no vertex');
    if (colors && colors.length !== positions.length) throw new RangeError(mesh.name + ': colors need one r, g, b per vertex');
    return this.solid(mesh, 'geo:mesh', [
      `set positions [${this.list(positions)}]`,
      ...(indices ? [`set indices [${indices.join(', ')}]`] : []),
      ...(colors ? [`set colors [${this.list(colors)}]`] : []),
    ]);
  }

  camera(camera: Camera): this {
    this.claim(camera.name);
    this.lines.push('add camera', 'name ' + camera.name, 'position ' + this.vec(camera.position), 'camera lookat ' + this.vec(camera.lookat),
      ...(camera.fovy === undefined ? [] : ['fovy ' + this.n(camera.fovy)]),
      ...(camera.znear === undefined ? [] : ['znear ' + this.n(camera.znear)]),
      ...(camera.zfar === undefined ? [] : ['zfar ' + this.n(camera.zfar)]), '');
    return this;
  }

  /** The scene file's text. */
  text(): string {
    return this.lines.join('\n').replace(/\n+$/, '') + '\n';
  }

  private solid(solid: Solid, type: string, props: string[]): this {
    const { name, material = {}, tags, hidden } = solid;
    this.claim(name);
    for (const tag of tags ?? []) if (!TAG.test(tag) || tag === 'none') throw new RangeError(name + ': not a tag: ' + JSON.stringify(tag));
    const { diffuse, roughness, metalness, emission, transmission, ior, texture } = material;
    this.lines.push('add geo', 'name ' + name, ...this.placement(solid),
      ...(diffuse ? ['diffuse ' + [...diffuse, ...(diffuse.length === 3 ? [1] : [])].map(v => this.n(v)).join(' ')] : []),
      ...(roughness === undefined ? [] : ['roughness ' + this.n(roughness)]),
      ...(metalness === undefined ? [] : ['metalness ' + this.n(metalness)]),
      ...(emission ? ['emission ' + this.vec(emission) + ' 1'] : []),
      ...(transmission === undefined ? [] : ['transmission ' + this.n(transmission)]),
      ...(ior === undefined ? [] : ['ior ' + this.n(ior)]),
      ...(texture === undefined ? [] : ['texture ' + quote(texture)]),
      ...(tags?.length ? ['tag ' + [...new Set(tags)].sort().join(' ')] : []),
      ...(hidden ? ['hide'] : []),
      `node /geo/${name} ${type}`, ...props, `connect /geo/${name}/geometry /obj/${name}/geometry`, '');
    return this;
  }

  private placement({ at, rotate, scale }: Placement): string[] {
    return [
      ...(at ? ['position ' + this.vec(at)] : []),
      ...(rotate ? ['rotate ' + rotate.map(v => this.n(v)).join(' ')] : []),
      ...(scale ? ['scale ' + this.vec(scale)] : []),
    ];
  }

  private claim(name: string): void {
    if (!NAME.test(name)) throw new RangeError('Not a name (no spaces, slashes, quotes or #): ' + JSON.stringify(name));
    if (this.names.has(name)) throw new RangeError('Two objects are named ' + name);
    this.names.add(name);
  }

  private vec(values: readonly number[]): string {
    return values.map(v => this.n(v)).join(' ');
  }

  private list(values: readonly number[]): string {
    return values.map(v => this.n(v)).join(', ');
  }

  private n(value: number): string {
    return formatNumber(value, this.precision);
  }
}

/**
 * A number with at most `precision` decimal places and no trailing zeros. Halves round away from zero. The Python
 * builder does the same arithmetic, so both write the same digits.
 */
export function formatNumber(value: number, precision = 3): string {
  if (!Number.isFinite(value)) throw new RangeError('Not a finite number: ' + value);
  const unit = 10 ** precision;
  const scaled = Math.floor(Math.abs(value) * unit + 0.5);
  if (scaled === 0) return '0';
  const whole = Math.floor(scaled / unit);
  const rest = precision ? String(scaled % unit).padStart(precision, '0').replace(/0+$/, '') : '';
  return (value < 0 ? '-' : '') + whole + (rest ? '.' + rest : '');
}

function quote(path: string): string {
  if (/["\n]/.test(path)) throw new RangeError('A path cannot hold a quote or a line break: ' + JSON.stringify(path));
  return /\s/.test(path) ? `"${path}"` : path;
}
