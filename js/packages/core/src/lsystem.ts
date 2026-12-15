import { type Formula, formula } from './arithmetic.js';
import { type ContextValues, fail, freeze } from './types.js';

const maxGenerations = 16;
const maxModules = 100_000;
const maxText = 100_000;
const maxAlternatives = 64;
const maxCachedResults = 8;
const results = new Map<string, ContextValues>();
const decimal = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const identifier = '[A-Za-z][A-Za-z0-9_]*';
const literal = new RegExp(`^${decimal}$`);
type Module<T> = { symbol: string; args?: T[] };
type Invalid = (message: string) => never;
type Rule = { modules: Module<Formula>[]; accepts?: Formula; weight: number };
type Point = [number, number, number];
type Curve = { primitive: 'curve'; vertices: Point[]; radii?: number[] };
type Mark = { position: Point; tangent: Point; up: Point; symbol: string; value?: number; values?: number[]; radius: number };

const symbols = /[A-Za-z+&^[\]{}.~!/\\$-]/;

/** Where the bracket opened at `open` closes. */
function closing(text: string, open: number, invalid: Invalid): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return invalid(`missing ) after character ${open + 1}`);
}

/** The parts of a bracket's contents, split at the commas that are not inside a bracket of their own. */
function parts(text: string): string[] {
  const found: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth--;
    else if (text[i] === ',' && !depth) {
      found.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  found.push(text.slice(from).trim());
  return found;
}

function readModules<T>(text: string, argument: (text: string) => T, invalid: Invalid): Module<T>[] {
  const input = text.trimEnd();
  const modules: Module<T>[] = [];
  let at = 0;
  while (at < input.length) {
    if (/\s/.test(input[at])) { at++; continue; }
    const symbol = input[at];
    if (!symbols.test(symbol)) return invalid(`invalid module at character ${at + 1}`);
    at++;
    let open = at;
    while (open < input.length && /\s/.test(input[open])) open++;
    if (input[open] !== '(') { modules.push({ symbol }); continue; }
    const close = closing(input, open, invalid);
    modules.push({ symbol, args: parts(input.slice(open + 1, close)).map(argument) });
    at = close + 1;
  }
  return modules;
}

function readNumber(text: string, invalid: Invalid): number {
  const value = Number(text);
  if (!literal.test(text) || !Number.isFinite(value)) invalid(`invalid number '${text}'`);
  return value;
}

const noNames = {};

function ruleStrings(raw: unknown, invalid: Invalid): string[] {
  if (!Array.isArray(raw) || raw.length > maxText) return invalid('rules must be an array of production strings');
  let length = 0;
  for (const entry of raw) {
    if (typeof entry !== 'string') return invalid('rules must be an array of production strings');
    length += entry.length;
    if (length > maxText) return invalid(`rules exceed ${maxText} characters`);
  }
  return raw;
}

/** The first = that stands alone: not part of <=, >=, == or !=. */
function equals(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '=') continue;
    if (text[i + 1] === '=') { i++; continue; }
    if (i && '<>!'.includes(text[i - 1])) continue;
    return i;
  }
  return -1;
}

const head = new RegExp(`^([A-Za-z])\\s*(?:\\(([^()]*)\\))?\\s*(?:\\?([\\s\\S]*))?$`);
const name = new RegExp(`^${identifier}$`);

function readRules(raw: string[], invalid: Invalid): Map<string, Rule[]> {
  const rules = new Map<string, Rule[]>();
  for (const entry of raw) {
    const text = entry.trimStart();
    const split = equals(text);
    const match = split < 0 ? null : head.exec(text.slice(0, split).trimEnd());
    if (!match) return invalid(`invalid production '${entry}'`);
    const [, symbol, listed, condition] = match;
    const params = listed === undefined ? [] : parts(listed);
    if (params.some(param => !name.test(param)) || new Set(params).size !== params.length) return invalid(`invalid production '${entry}'`);
    const body = text.slice(split + 1);
    const colon = body.lastIndexOf(':');
    const weight = colon === -1 ? 1 : readNumber(body.slice(colon + 1).trim(), invalid);
    if (weight < 0 || weight > 1) return invalid('rule weight must be between 0 and 1');
    const modules = readModules(colon === -1 ? body : body.slice(0, colon), part => formula(part, params, noNames, invalid), invalid);
    const key = `${symbol}/${listed === undefined ? '' : params.length}`;
    const alternatives = rules.get(key) ?? [];
    if (alternatives.length >= maxAlternatives) return invalid(`too many alternatives for ${symbol} (limit ${maxAlternatives})`);
    alternatives.push({ modules, ...(condition !== undefined && { accepts: formula(condition.trim(), params, noNames, invalid) }), weight });
    rules.set(key, alternatives);
  }
  return rules;
}

export function seededRandom(seed: number): () => number {
  let state = (seed | 0) ^ Math.imul(Math.floor(seed / 0x100000000), 0x9e3779b1);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 0x100000000;
  };
}

function choose(alternatives: Rule[] | undefined, values: readonly number[], random: () => number): Rule | undefined {
  if (!alternatives) return;
  let weight = 0;
  let last: Rule | undefined;
  let count = 0;
  for (const rule of alternatives) {
    if (rule.weight > 0 && (!rule.accepts || rule.accepts(values) !== 0)) {
      last = rule;
      weight += rule.weight;
      count++;
    }
  }
  if (count <= 1) return last;
  let draw = random() * weight;
  for (const rule of alternatives) {
    if (rule.weight > 0 && (!rule.accepts || rule.accepts(values) !== 0) && (draw -= rule.weight) < 0) return rule;
  }
  return last;
}

function rewrite(axiom: string, rawRules: string[], generations: number, random: () => number, invalid: Invalid): Module<number>[] {
  const rules = readRules(rawRules, invalid);
  let modules = readModules(axiom, text => {
    const value = formula(text, [], noNames, invalid)([]);
    return Number.isFinite(value) ? value : invalid(`invalid number '${text}'`);
  }, invalid);
  for (let generation = 0; generation < generations && modules.length; generation++) {
    const next: Module<number>[] = [];
    for (const module of modules) {
      const values = module.args ?? [];
      const rule = choose(rules.get(`${module.symbol}/${module.args ? values.length : ''}`), values, random);
      if (next.length + (rule?.modules.length ?? 1) > maxModules) return invalid(`expansion exceeds ${maxModules} modules`);
      if (!rule) next.push(module);
      else for (const template of rule.modules) {
        const args = template.args?.map(argument => argument(values));
        if (args?.some(argument => !Number.isFinite(argument))) return invalid('production argument must be finite');
        next.push(args ? { symbol: template.symbol, args } : { symbol: template.symbol });
      }
    }
    modules = next;
  }
  return modules;
}

function combine(a: Point, x: number, b: Point, y: number): Point {
  return [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
}

function cross([x, y, z]: Point, [a, b, c]: Point): Point {
  return [y * c - z * b, z * a - x * c, x * b - y * a];
}

function coincident(a: Point, b: Point): boolean {
  return a.every((coordinate, i) => Math.abs(coordinate - b[i]) <= 1e-9);
}

function footprintOf(vertices: Point[]): number[][] | undefined {
  const [x, y, z] = vertices[0];
  if (!vertices.every(point => Math.abs(point[1] - y) <= 1e-9)) return;
  let area = 0;
  for (let i = 1; i < vertices.length - 1; i++) {
    const [ax, , az] = vertices[i], [bx, , bz] = vertices[i + 1];
    area += (ax - x) * (bz - z) - (az - z) * (bx - x);
  }
  if (Number.isFinite(area) && Math.abs(area) > 1e-9) return vertices.map(([px, , pz]) => [px, pz]);
}

function trace(
  modules: Module<number>[], angle: number, step: number, marked: string, pull: Point, bend: number,
  random: () => number, invalid: Invalid,
): ContextValues {
  let position: Point = [0, 0, 0], heading: Point = [1, 0, 0], up: Point = [0, 1, 0];
  // `radius` is what the next stretch is drawn to; `arrived` is the radius where the turtle stands. A shoot that has
  // drawn nothing yet is `fresh`: setting its radius sets both, so it starts at its own size, not its parent's.
  let radius = 1, arrived = 1, fresh = true;
  const states: { position: Point; heading: Point; up: Point; radius: number; arrived: number; fresh: boolean }[] = [];
  const points: Mark[] = [];
  // Radii are kept only once a scene sets one, so scenes without `!` keep the curves they always had.
  let sized = false;
  let radii: number[] = [];
  const open: Point[][] = [];
  const polylines: Curve[] = [];
  const polygons: Curve[] = [];
  const geometries: Curve[] = [];
  let line: Point[] = [];
  let footprint: number[][] | undefined;
  function endLine() {
    if (line.length > 1) {
      const curve: Curve = sized ? { primitive: 'curve', vertices: line, radii } : { primitive: 'curve', vertices: line };
      polylines.push(curve);
      geometries.push(curve);
    }
    line = [];
    radii = [];
  }
  for (const { symbol, args } of modules) {
    const argument = args?.[0];
    switch (symbol) {
    case 'F': case 'f': {
      if (symbol === 'f') endLine();
      else if (!line.length) {
        line.push(position);
        radii.push(arrived);
      }
      const next = combine(position, 1, heading, argument ?? step);
      if (!next.every(Number.isFinite)) return invalid('turtle coordinates must be finite');
      position = next;
      if (symbol === 'F') {
        line.push(position);
        radii.push(radius);
      }
      arrived = radius;
      // A move with the pen up draws nothing, so the shoot is still to start.
      if (symbol === 'F') fresh = false;
      if (bend) {
        // A tropism: each step turns the turtle toward `pull`, most when it faces across it. With the pull
        // downward this is a shoot bending under its own weight; upward, one reaching for light.
        const axis = cross(heading, pull), across = Math.hypot(axis[0], axis[1], axis[2]);
        if (across > 1e-9) {
          const turn = bend * across * (Math.PI / 180), cos = Math.cos(turn), sin = Math.sin(turn);
          const k: Point = [axis[0] / across, axis[1] / across, axis[2] / across];
          const about = (v: Point): Point => {
            const side = cross(k, v), along = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - cos);
            return [v[0] * cos + side[0] * sin + k[0] * along, v[1] * cos + side[1] * sin + k[1] * along,
              v[2] * cos + side[2] * sin + k[2] * along];
          };
          heading = about(heading);
          up = about(up);
        }
      }
      break;
    }
    case '+': case '-': case '~': {
      const turn = (argument ?? angle) * (Math.PI / 180) *
          (symbol === '~' ? 2 * random() - 1 : symbol === '-' ? -1 : 1);
      heading = combine(heading, Math.cos(turn), cross(up, heading), Math.sin(turn));
      break;
    }
    case '&': case '^': {
      const turn = (argument ?? angle) * (Math.PI / 180) * (symbol === '&' ? -1 : 1);
      const cos = Math.cos(turn), sin = Math.sin(turn);
      [heading, up] = [combine(heading, cos, up, sin), combine(up, cos, heading, -sin)];
      break;
    }
    case '/': case '\\': {
      // Roll about the way the turtle faces, so branches can leave a stem all the way round it.
      const turn = (argument ?? angle) * (Math.PI / 180) * (symbol === '/' ? 1 : -1);
      up = combine(up, Math.cos(turn), cross(heading, up), Math.sin(turn));
      break;
    }
    case '[':
      endLine();
      states.push({ position, heading, up, radius, arrived, fresh });
      fresh = true;
      break;
    case ']': {
      endLine();
      const saved = states.pop();
      if (!saved) return invalid('unmatched ]');
      ({ position, heading, up, radius, arrived, fresh } = saved);
      break;
    }
    case '$': {
      // Roll until up is as near to straight up as the heading allows, so what branches next spreads level.
      const level = combine([0, 1, 0], 1, heading, -heading[1]);
      const size = Math.hypot(...level);
      if (size > 1e-9) up = [level[0] / size, level[1] / size, level[2] / size];
      break;
    }
    case '!': {
      // Sets the radius the next stretch is drawn to, so a stem tapers along it.
      if (argument === undefined) return invalid('! needs a radius, as in !(0.05)');
      if (!(argument > 0)) return invalid('a radius must be positive');
      if (!sized) {
        sized = true;
        for (const curve of polylines) curve.radii = curve.vertices.map(() => 1);
      }
      radius = argument;
      if (fresh) arrived = radius;
      break;
    }
    case '{': open.push([]); break;
    case '.': {
      const vertices = open.at(-1);
      if (!vertices) return invalid('. must be inside a polygon');
      if (!vertices.length || !coincident(vertices[vertices.length - 1], position)) vertices.push(position);
      break;
    }
    case '}': {
      const vertices = open.pop();
      if (!vertices) return invalid('unmatched }');
      if (vertices.length > 1 && coincident(vertices[0], vertices[vertices.length - 1])) vertices.pop();
      if (vertices.length < 3) return invalid('a polygon needs at least three vertices');
      footprint ??= footprintOf(vertices);
      const polygon: Curve = { primitive: 'curve', vertices: [...vertices, vertices[0]] };
      polygons.push(polygon);
      geometries.push(polygon);
      break;
    }
    default:
      // A marked letter leaves a point where the turtle stands, facing the way it faces: somewhere to put a leaf.
      if (marked.includes(symbol)) {
        points.push({
          position, tangent: heading, up, symbol, ...(argument !== undefined && { value: argument }),
          ...(args && args.length > 1 && { values: args }), radius: arrived,
        });
      }
    }
  }
  if (states.length || open.length) return invalid('unclosed branch or polygon');
  endLine();
  return { geometry: { kind: 'merge', geometries }, polylines, polygons, footprint: footprint ?? [], points };
}

export function lsystem({ path, props }: { path: string; props: ContextValues }): ContextValues {
  const { axiom, rules, generations, angle, step, seed, marks = '', tropism = [0, -1, 0], bend = 0 } = props;
  const invalid: Invalid = message => fail('invalid-geometry', `${path}: ${message}`);
  if (typeof axiom !== 'string') return invalid('axiom must be a string');
  if (axiom.length > maxText) return invalid(`axiom exceeds ${maxText} characters`);
  if (typeof generations !== 'number' || !Number.isInteger(generations) || generations < 0 || generations > maxGenerations) {
    return invalid(`generations must be an integer from 0 to ${maxGenerations}`);
  }
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return invalid('seed must be a safe integer');
  if (typeof angle !== 'number' || !Number.isFinite(angle)) return invalid('angle must be finite');
  if (typeof step !== 'number' || !Number.isFinite(step) || !(step > 0)) return invalid('step must be positive and finite');
  if (typeof marks !== 'string' || !/^[A-Za-z]*$/.test(marks) || /[Ff]/.test(marks)) {
    return invalid('marks must be letters other than F and f');
  }
  if (typeof bend !== 'number' || !Number.isFinite(bend)) return invalid('bend must be finite');
  if (!Array.isArray(tropism) || tropism.length !== 3 || !tropism.every(n => typeof n === 'number' && Number.isFinite(n))) {
    return invalid('tropism must be a finite XYZ direction');
  }
  const size = Math.hypot(...tropism as number[]);
  if (bend && !(size > 0)) return invalid('tropism cannot be zero');
  const pull = (size ? (tropism as number[]).map(n => n / size) : [0, -1, 0]) as Point;
  const productions = ruleStrings(rules, invalid);
  const turn = angle || 0;
  const key = JSON.stringify([axiom, productions, generations, turn, step, seed, marks, bend && pull, bend]);
  const cached = results.get(key);
  if (cached) {
    results.delete(key);
    results.set(key, cached);
    return cached;
  }
  const random = seededRandom(seed);
  const result = freeze(trace(rewrite(axiom, productions, generations, random, invalid), turn, step, marks, pull, bend, random, invalid));
  if (results.size >= maxCachedResults) results.delete(results.keys().next().value!);
  results.set(key, result);
  return result;
}
