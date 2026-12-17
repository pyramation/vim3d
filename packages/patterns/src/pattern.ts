import { compileExpression, type ContextValues, fail, parseExpression, type SourceLocation } from '@vim3d/core';

/**
 * A pattern: a few expressions over a place on a surface that give its colour there, and if wanted its height, its
 * roughness and how solid it is. The expressions are Vim3D's own, with the functions for noise, cells and bricks.
 *
 * A place is `@u`, `@v` (0 to 1 across one tile) and `@x`, `@y` (the same in scene units: a tile is `@size`
 * across). `@t` is the time and `@seed` the seed, which is also added to the seed of every noise. Each of
 * `params` and each value named in `let` is read the same way, `@name`.
 */
export type PatternColor =
  /** One colour, `#rrggbb`, or `@name` for one of the pattern's `colors`. */
  | string
  /** A colour for each value of an expression: `stops` are `[value, colour]`, and between two it is mixed. */
  | { readonly ramp: string; readonly stops: readonly (readonly [number, string])[] }
  /** Two colours mixed by an expression: all the first at 0, all the second at 1. */
  | { readonly mix: readonly [PatternColor, PatternColor]; readonly by: string }
  /** Red, green and blue from 0 to 1, each its own expression. */
  | { readonly r: string; readonly g: string; readonly b: string };

export interface PatternDefinition {
  /** What it is, for the catalogue. */
  readonly about?: string;
  /** How far one tile reaches, in scene units: 1 where left out. */
  readonly size?: number;
  /** Its numbers: each a default, or a default with the least and the most it can be. */
  readonly params?: Readonly<Record<string, number | { readonly default: number; readonly min?: number; readonly max?: number }>>;
  /** What the numbers change, by name, for the catalogue. */
  readonly notes?: Readonly<Record<string, string>>;
  /** Its colours by name, which a use of the pattern can change: read as `"@name"` where a colour goes. */
  readonly colors?: Readonly<Record<string, string>>;
  /** Values worked out once for a place and read by name in what follows, in the order written. */
  readonly let?: Readonly<Record<string, string>>;
  readonly color: PatternColor;
  /** How high the surface stands there: its slopes become the image of the surface's relief. */
  readonly height?: string;
  /** How strong that relief is: 1 where left out. */
  readonly relief?: number;
  /** How rough the surface is there, from 0 (a mirror) to 1. */
  readonly roughness?: string;
  /** How solid it is there, from 0 (nothing) to 1. */
  readonly alpha?: string;
}

/** An image: red, green, blue and alpha bytes, row by row from the bottom, that repeats in both directions. */
export interface PatternImage { readonly width: number; readonly height: number; readonly pixels: readonly number[]; readonly repeat: true }
export interface Baked { readonly image: PatternImage; readonly normal?: PatternImage; readonly roughness?: PatternImage; readonly size: number }
export interface BakeOptions {
  readonly resolution?: number; readonly seed?: number; readonly time?: number; readonly size?: number;
  readonly params?: Readonly<Record<string, unknown>>; readonly colors?: Readonly<Record<string, unknown>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const hex = /^#[0-9a-fA-F]{6}$/;
const bytesOf = (color: string): [number, number, number] => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
const byte = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 255 : Math.round(value * 255));

/** Makes the images of a pattern. `label` names it in a diagnostic. */
export function bakePattern(definition: PatternDefinition, options: BakeOptions = {}, label = 'pattern'): Baked {
  const source: SourceLocation = { file: label, line: 1 };
  const invalid = (message: string): never => fail('invalid-pattern', `${label}: ${message}`);
  if (!isRecord(definition)) return invalid('a pattern is an object with a color');
  const { resolution = 128, seed = 0, time = 0 } = options;
  if (!Number.isInteger(resolution) || resolution < 4 || resolution > 1024) return invalid('resolution must be a whole number from 4 to 1024');
  if (!Number.isSafeInteger(seed)) return invalid('seed must be a whole number');
  if (!Number.isFinite(time)) return invalid('time must be a number');
  const size = options.size ?? definition.size ?? 1;
  if (typeof size !== 'number' || !(size > 0) || !Number.isFinite(size)) return invalid('size must be a number above 0');
  for (const key of Object.keys(definition)) {
    if (!['about', 'size', 'params', 'notes', 'colors', 'let', 'color', 'height', 'relief', 'roughness', 'alpha'].includes(key)) return invalid(`a pattern has no '${key}'`);
  }
  const { params = {}, let: named = {} } = definition;
  if (!isRecord(params) || !isRecord(named)) return invalid('params and let must be objects');
  if (options.params !== undefined && !isRecord(options.params)) return invalid('params must be an object');

  // The names an expression may read, and their values: the place, then the numbers, then the named values.
  const names = ['@u', '@v', '@x', '@y', '@size', '@seed', '@t'], values: number[] = [0, 0, 0, 0, size, seed, time];
  const name = (key: string, what: string) => {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) invalid(`${what} '${key}' must be a name of letters, digits and _`);
    if (names.includes('@' + key)) invalid(`'${key}' is named twice`);
    names.push('@' + key);
  };
  for (const [key, given] of Object.entries(params)) {
    const range = isRecord(given) ? given : { default: given };
    if (typeof range.default !== 'number' || !Number.isFinite(range.default)) return invalid(`params.${key} needs a number`);
    name(key, 'the number');
    values.push(range.default);
  }
  for (const [key, given] of Object.entries(options.params ?? {})) {
    const at = names.indexOf('@' + key);
    if (at < 7 || !Object.hasOwn(params, key)) return invalid(`this pattern has no number '${key}'`);
    if (typeof given !== 'number' || !Number.isFinite(given)) return invalid(`${key} must be a number`);
    const range = params[key];
    values[at] = isRecord(range)
      ? Math.max(typeof range.min === 'number' ? range.min : -Infinity, Math.min(typeof range.max === 'number' ? range.max : Infinity, given))
      : given;
  }
  // Its colours by name: its own, then those the use gives.
  const palette: Record<string, string> = {};
  if (!isRecord(definition.colors ?? {}) || !isRecord(options.colors ?? {})) return invalid('colors must be an object');
  for (const [key, value] of Object.entries(definition.colors ?? {})) {
    if (typeof value !== 'string' || !hex.test(value)) return invalid(`colors.${key} must be a colour such as "#a0522d"`);
    palette[key] = value;
  }
  for (const [key, value] of Object.entries(options.colors ?? {})) {
    if (!Object.hasOwn(palette, key)) return invalid(`this pattern has no colour '${key}': it has ${Object.keys(palette).join(', ') || 'none'}`);
    if (typeof value !== 'string' || !hex.test(value)) return invalid(`colors.${key} must be a colour such as "#a0522d"`);
    palette[key] = value;
  }
  type Compiled = (at: ArrayLike<number>) => number;
  const compile = (text: unknown, what: string): Compiled => {
    if (typeof text === 'number' && Number.isFinite(text)) return () => text;
    if (typeof text !== 'string') return invalid(`${what} must be an expression`);
    try {
      return compileExpression(parseExpression(text, source, { attributes: true }), names, { seed, source });
    } catch (error) {
      return invalid(`${what}: ${(error as { message?: string }).message ?? error}`);
    }
  };
  const lets: Compiled[] = [];
  for (const [key, text] of Object.entries(named)) {
    // A named value reads those before it, so it is compiled before its own name is known.
    lets.push(compile(text, `let.${key}`));
    name(key, 'the value');
    values.push(0);
  }
  const first = names.length - lets.length, at = Float64Array.from(values);

  /** A colour as a function that writes red, green and blue, 0 to 255, into `out`. */
  type Paint = (out: number[]) => void;
  const paint = (color: unknown, what: string): Paint => {
    if (typeof color === 'string' && color.startsWith('@')) {
      if (!Object.hasOwn(palette, color.slice(1))) return invalid(`${what}: no colour is named '${color.slice(1)}'`);
      color = palette[color.slice(1)];
    }
    if (typeof color === 'string') {
      if (!hex.test(color)) return invalid(`${what} must be a colour such as "#a0522d", or a ramp, a mix, or r, g and b`);
      const [r, g, b] = bytesOf(color);
      return out => { out[0] = r; out[1] = g; out[2] = b; };
    }
    if (!isRecord(color)) return invalid(`${what} must be a colour such as "#a0522d", or a ramp, a mix, or r, g and b`);
    if ('ramp' in color) {
      const by = compile(color.ramp, `${what}.ramp`), { stops } = color;
      if (!Array.isArray(stops) || stops.length < 2 || !stops.every(stop => Array.isArray(stop) && typeof stop[0] === 'number' && typeof stop[1] === 'string' && (hex.test(stop[1]) || Object.hasOwn(palette, stop[1].slice(1)) && stop[1].startsWith('@')))) {
        return invalid(`${what}.stops must be two or more [value, colour], each colour "#rrggbb" or "@name"`);
      }
      const sorted = [...stops as [number, string][]].sort((a, b) => a[0] - b[0]), places = sorted.map(stop => stop[0]), tones = sorted.map(stop => bytesOf(stop[1].startsWith('@') ? palette[stop[1].slice(1)] : stop[1]));
      return out => {
        const value = by(at);
        let k = 1;
        while (k < places.length - 1 && value > places[k]) k++;
        const span = places[k] - places[k - 1], share = span > 0 ? Math.max(0, Math.min(1, (value - places[k - 1]) / span)) : value < places[k] ? 0 : 1;
        const a = tones[k - 1], b = tones[k];
        out[0] = a[0] + (b[0] - a[0]) * share; out[1] = a[1] + (b[1] - a[1]) * share; out[2] = a[2] + (b[2] - a[2]) * share;
      };
    }
    if ('mix' in color) {
      if (!Array.isArray(color.mix) || color.mix.length !== 2) return invalid(`${what}.mix must be two colours`);
      const one = paint(color.mix[0], `${what}.mix[0]`), two = paint(color.mix[1], `${what}.mix[1]`), by = compile(color.by, `${what}.by`), other = [0, 0, 0];
      return out => {
        const share = Math.max(0, Math.min(1, by(at)));
        one(out);
        two(other);
        out[0] += (other[0] - out[0]) * share; out[1] += (other[1] - out[1]) * share; out[2] += (other[2] - out[2]) * share;
      };
    }
    const r = compile(color.r, `${what}.r`), g = compile(color.g, `${what}.g`), b = compile(color.b, `${what}.b`);
    return out => { out[0] = r(at) * 255; out[1] = g(at) * 255; out[2] = b(at) * 255; };
  };
  const color = paint(definition.color, 'color');
  const alpha = definition.alpha === undefined ? undefined : compile(definition.alpha, 'alpha');
  const rough = definition.roughness === undefined ? undefined : compile(definition.roughness, 'roughness');
  const height = definition.height === undefined ? undefined : compile(definition.height, 'height');
  const relief = definition.relief ?? 1;
  if (typeof relief !== 'number' || !Number.isFinite(relief)) return invalid('relief must be a number');

  const n = resolution, pixels = new Array<number>(n * n * 4), out = [0, 0, 0];
  const roughs = rough && new Array<number>(n * n * 4), heights = height && new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      // A pixel is its middle.
      at[0] = (i + 0.5) / n; at[1] = (j + 0.5) / n; at[2] = at[0] * size; at[3] = at[1] * size;
      for (let k = 0; k < lets.length; k++) at[first + k] = lets[k](at);
      color(out);
      const p = (j * n + i) * 4, solid = alpha ? alpha(at) : 1;
      if (!Number.isFinite(out[0] + out[1] + out[2] + solid)) return invalid(`no number at u ${at[0]}, v ${at[1]}: an expression divides by 0 or leaves what a function takes`);
      pixels[p] = byte(out[0] / 255); pixels[p + 1] = byte(out[1] / 255); pixels[p + 2] = byte(out[2] / 255); pixels[p + 3] = byte(solid);
      if (roughs && rough) {
        const value = rough(at);
        if (!Number.isFinite(value)) return invalid(`roughness is no number at u ${at[0]}, v ${at[1]}`);
        roughs[p] = roughs[p + 1] = roughs[p + 2] = byte(value); roughs[p + 3] = 255;
      }
      if (heights && height) {
        heights[j * n + i] = height(at);
        if (!Number.isFinite(heights[j * n + i])) return invalid(`height is no number at u ${at[0]}, v ${at[1]}`);
      }
    }
  }
  let normal: number[] | undefined;
  if (heights) {
    // The slope at each pixel, from its neighbours either side, taking the image to repeat.
    normal = new Array<number>(n * n * 4);
    const step = size / n, h = (i: number, j: number) => heights[((j + n) % n) * n + (i + n) % n];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const dx = (h(i + 1, j) - h(i - 1, j)) / (2 * step) * relief, dy = (h(i, j + 1) - h(i, j - 1)) / (2 * step) * relief, length = Math.hypot(dx, dy, 1), p = (j * n + i) * 4;
        normal[p] = byte(0.5 - dx / length / 2); normal[p + 1] = byte(0.5 - dy / length / 2); normal[p + 2] = byte(0.5 + 1 / length / 2); normal[p + 3] = 255;
      }
    }
  }
  const image = (bytes: number[]): PatternImage => ({ width: n, height: n, pixels: bytes, repeat: true });
  return { image: image(pixels), ...(normal && { normal: image(normal) }), ...(roughs && { roughness: image(roughs) }), size };
}

export type PatternKinds = Readonly<Record<string, PatternDefinition>>;
export type { ContextValues };
