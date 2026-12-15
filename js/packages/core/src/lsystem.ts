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
const header = new RegExp(
  `^([A-Za-z])(?:\\(\\s*(${identifier})\\s*\\))?` +
  `(?:\\s*\\?\\s*(${identifier})\\s*(<=|>=|==|!=|<|>)\\s*(${decimal}))?\\s*=([\\s\\S]*)$`,
);

type Module<T> = { symbol: string; argument?: T };
type Argument = (value: number) => number;
type Invalid = (message: string) => never;
type Rule = { modules: Module<Argument>[]; accepts: (value: number) => boolean; weight: number };
type Point = [number, number, number];
type Curve = { primitive: 'curve'; vertices: Point[]; radii?: number[] };
type Mark = { position: Point; tangent: Point; up: Point; symbol: string; value?: number; radius: number };

function readModules<T>(text: string, argument: (text: string) => T, invalid: Invalid): Module<T>[] {
  const token = /\s*([A-Za-z+&^[\]{}.~!/\\-])(?:\s*\(([^()]*)\))?/y;
  const input = text.trimEnd();
  const modules: Module<T>[] = [];
  while (token.lastIndex < input.length) {
    const index = token.lastIndex;
    const match = token.exec(input);
    if (!match) return invalid(`invalid module at character ${index + 1}`);
    modules.push(match[2] === undefined ? { symbol: match[1] } : { symbol: match[1], argument: argument(match[2].trim()) });
  }
  return modules;
}

function readNumber(text: string, invalid: Invalid): number {
  const value = Number(text);
  if (!literal.test(text) || !Number.isFinite(value)) invalid(`invalid number '${text}'`);
  return value;
}

function readArgument(text: string, param: string | undefined, invalid: Invalid): Argument {
  if (param && text === param) return value => value;
  if (param) {
    const operation = new RegExp(`^${param}\\s*([+*/-])\\s*(${decimal})$`).exec(text);
    if (operation) {
      const operand = readNumber(operation[2], invalid);
      switch (operation[1]) {
      case '+': return value => value + operand;
      case '-': return value => value - operand;
      case '*': return value => value * operand;
      case '/': return value => value / operand;
      }
    }
  }
  const constant = readNumber(text, invalid);
  return () => constant;
}

function comparison(operator: string | undefined, limit: number): (value: number) => boolean {
  switch (operator) {
  case '<': return value => value < limit;
  case '<=': return value => value <= limit;
  case '>': return value => value > limit;
  case '>=': return value => value >= limit;
  case '==': return value => value === limit;
  case '!=': return value => value !== limit;
  default: return () => true;
  }
}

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

function readRules(raw: string[], invalid: Invalid): Map<string, Rule[]> {
  const rules = new Map<string, Rule[]>();
  for (const entry of raw) {
    const match = header.exec(entry.trimStart());
    if (!match) return invalid(`invalid production '${entry}'`);
    const [, symbol, param, compared, operator, limit, body] = match;
    if (compared && compared !== param) return invalid('a condition must compare the production parameter');
    const colon = body.lastIndexOf(':');
    const weight = colon === -1 ? 1 : readNumber(body.slice(colon + 1).trim(), invalid);
    if (weight < 0 || weight > 1) return invalid('rule weight must be between 0 and 1');
    const modules = readModules(colon === -1 ? body : body.slice(0, colon), text => readArgument(text, param, invalid), invalid);
    const key = symbol + (param ? '()' : '');
    const alternatives = rules.get(key) ?? [];
    if (alternatives.length >= maxAlternatives) return invalid(`too many alternatives for ${key} (limit ${maxAlternatives})`);
    alternatives.push({ modules, accepts: comparison(operator, operator ? readNumber(limit, invalid) : 0), weight });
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

function choose(alternatives: Rule[] | undefined, value: number, random: () => number): Rule | undefined {
  if (!alternatives) return;
  let weight = 0;
  let last: Rule | undefined;
  let count = 0;
  for (const rule of alternatives) {
    if (rule.weight > 0 && rule.accepts(value)) {
      last = rule;
      weight += rule.weight;
      count++;
    }
  }
  if (count <= 1) return last;
  let draw = random() * weight;
  for (const rule of alternatives) {
    if (rule.weight > 0 && rule.accepts(value) && (draw -= rule.weight) < 0) return rule;
  }
  return last;
}

function rewrite(axiom: string, rawRules: string[], generations: number, random: () => number, invalid: Invalid): Module<number>[] {
  const rules = readRules(rawRules, invalid);
  let modules = readModules(axiom, text => readNumber(text, invalid), invalid);
  for (let generation = 0; generation < generations && modules.length; generation++) {
    const next: Module<number>[] = [];
    for (const module of modules) {
      const value = module.argument ?? 0;
      const rule = choose(rules.get(module.symbol + (module.argument === undefined ? '' : '()')), value, random);
      if (next.length + (rule?.modules.length ?? 1) > maxModules) return invalid(`expansion exceeds ${maxModules} modules`);
      if (!rule) next.push(module);
      else for (const template of rule.modules) {
        const argument = template.argument?.(value);
        if (argument !== undefined && !Number.isFinite(argument)) return invalid('production argument must be finite');
        next.push(argument === undefined ? { symbol: template.symbol } : { symbol: template.symbol, argument });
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
  for (const { symbol, argument } of modules) {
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
        points.push({ position, tangent: heading, up, symbol, ...(argument !== undefined && { value: argument }), radius: arrived });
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
