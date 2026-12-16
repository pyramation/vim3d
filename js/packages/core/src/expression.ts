import { bias, billow, brick, brickid, cell, checker, fbm, gain, noise2, ridged, worley, worley2 } from './pattern-noise.js';
import { fail, finite, type SourceLocation } from './types.js';

const variables = ['$F', '$T', '$FPS', '$NFRAMES', '$PI', '$TAU', '$E'] as const;
export type Variable = typeof variables[number];
export type ReferenceFunction = 'ch' | 'chf' | 'cht' | 'chramp';
export type UnaryOperator = '+' | '-';
export type BinaryOperator = '+' | '-' | '*' | '/' | '%' | '^';
export type Expression =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'variable'; readonly name: Variable }
  | { readonly kind: 'unary'; readonly op: UnaryOperator; readonly operand: Expression }
  | { readonly kind: 'binary'; readonly op: BinaryOperator; readonly left: Expression; readonly right: Expression }
  | { readonly kind: 'call'; readonly name: MathFunction; readonly args: readonly Expression[] }
  | { readonly kind: 'reference'; readonly name: ReferenceFunction; readonly path: string; readonly time?: Expression }
  | { readonly kind: 'attribute'; readonly name: string; readonly component?: 'x' | 'y' | 'z' };

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const unit = (u: number) => Math.max(0, Math.min(1, u));
const smooth = (u: number) => u * u * (3 - 2 * u);

function boundedLerp(a: number, b: number, u: number): number {
  if (u <= 0) return a;
  if (u >= 1) return b;
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), lerp(a, b, u)));
}

function noise(x: number, seed = 0): number {
  const i = Math.floor(x);
  if (![i, i + 1, seed].every(Number.isSafeInteger)) return NaN;
  const hash = (j: number) => 2 * mix32(j ^ seed) / 4294967295 - 1;
  return lerp(hash(i), hash(i + 1), smooth(x - i));
}

export function mix32(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

const functions = {
  sin: [1, 1, Math.sin], cos: [1, 1, Math.cos], tan: [1, 1, Math.tan],
  atan2: [2, 2, (y, x) => x === 0 && y === 0 ? NaN : Math.atan2(y, x)],
  abs: [1, 1, Math.abs], floor: [1, 1, Math.floor], ceil: [1, 1, Math.ceil],
  round: [1, 1, Math.round], min: [1, Infinity, Math.min], max: [1, Infinity, Math.max],
  clamp: [3, 3, (x, lo, hi) => lo <= hi ? Math.max(lo, Math.min(hi, x)) : NaN],
  lerp: [3, 3, lerp],
  fit: [5, 5, (x, a, b, c, d) => {
    if (a >= b) return NaN;
    if (x <= a) return c;
    if (x >= b) return d;
    return boundedLerp(c, d, (x - a) / (b - a));
  }],
  fit01: [3, 3, (x, c, d) => boundedLerp(c, d, x)],
  fit10: [3, 3, (x, c, d) => boundedLerp(d, c, x)],
  fit11: [3, 3, (x, c, d) => boundedLerp(c, d, (x + 1) / 2)],
  efit: [5, 5, (x, a, b, c, d) => a !== b ? lerp(c, d, (x - a) / (b - a)) : NaN],
  rand: [1, 1, seed => mix32(seed) / 4294967296],
  sign: [1, 1, x => x === 0 ? 0 : Math.sign(x)],
  deg: [1, 1, x => x * (180 / Math.PI)],
  rad: [1, 1, x => x * (Math.PI / 180)],
  modulo: [2, 2, (a, b) => a - b * Math.floor(a / b)],
  smoothstep: [3, 3, (a, b, x) => a < b ? smooth(unit((x - a) / (b - a))) : NaN],
  pow: [2, 2, Math.pow], sqrt: [1, 1, Math.sqrt], exp: [1, 1, Math.exp],
  log: [1, 1, Math.log], noise: [1, 2, noise],
  // For patterns: values over a plane.
  fract: [1, 1, x => x - Math.floor(x)], step: [2, 2, (edge, x) => (x < edge ? 0 : 1)], mix: [3, 3, lerp], hypot: [2, 2, Math.hypot],
  bias: [2, 2, bias], gain: [2, 2, gain],
  noise2: [2, 5, noise2], fbm: [2, 7, fbm], ridged: [2, 7, ridged], billow: [2, 7, billow],
  worley: [2, 5, worley], worley2: [2, 5, worley2], cell: [2, 5, cell],
  checker: [2, 2, checker], brick: [4, 5, brick], brickid: [4, 7, brickid],
} satisfies Record<string, [number, number, (...args: number[]) => number]>;
export type MathFunction = keyof typeof functions;

export function parseExpression(text: string, source: SourceLocation, options: { attributes?: boolean } = {}): Expression {
  let pos = 0;
  const token = /[ \t]*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\$?[a-zA-Z][a-zA-Z0-9]*|@[a-zA-Z_][a-zA-Z0-9_]*(?:\.[xyz])?|'[^'\x00-\x1f\x7f]*'|"[^"\x00-\x1f\x7f]*"|[()+*/%^-]|,)/y;
  let current = '';
  function next() {
    token.lastIndex = pos;
    const match = token.exec(text);
    if (!match && !/^[ \t]*$/.test(text.slice(pos))) invalid('Unexpected token');
    current = match?.[1] ?? '';
    pos = match ? token.lastIndex : text.length;
  }
  function invalid(message: string): never {
    fail('expression-syntax', message + ' at expression column ' + (pos + 1), source);
  }
  function take(expected: string) {
    if (current !== expected) return false;
    next();
    return true;
  }
  function expect(expected: string) {
    if (!take(expected)) invalid('Expected ' + expected);
  }
  function primary(): Expression {
    if (take('(')) {
      const value = sum();
      expect(')');
      return value;
    }
    const word = current;
    next();
    if (/^[\d.]/.test(word)) return { kind: 'number', value: finite(Number(word), 'Number literal', source) };
    if (variables.includes(word as Variable)) return { kind: 'variable', name: word as Variable };
    if (word.startsWith('@')) {
      if (!options.attributes) invalid('Point attributes are only allowed in point expressions');
      const [name, component] = word.slice(1).split('.');
      return { kind: 'attribute', name, ...(component && { component: component as 'x' | 'y' | 'z' }) };
    }
    if (word === 'ch' || word === 'chf' || word === 'cht' || word === 'chramp') {
      expect('(');
      const path = current;
      if (!/^['"]/.test(path)) invalid('Expected a literal path');
      next();
      let time: Expression | undefined;
      if (word !== 'ch') {
        expect(',');
        time = sum();
      }
      expect(')');
      return { kind: 'reference', name: word, path: path.slice(1, -1), ...(time && { time }) };
    }
    if (!Object.hasOwn(functions, word)) invalid('Unknown expression name ' + JSON.stringify(word));
    const name = word as MathFunction;
    expect('(');
    const args = [sum()];
    while (take(',')) args.push(sum());
    expect(')');
    const [min, max] = functions[name];
    if (args.length < min || args.length > max) invalid('Wrong number of arguments to ' + name);
    return { kind: 'call', name, args };
  }
  function unary(): Expression {
    if (current === '+' || current === '-') {
      const op = current;
      next();
      return { kind: 'unary', op, operand: unary() };
    }
    const left = primary();
    return take('^') ? { kind: 'binary', op: '^', left, right: unary() } : left;
  }
  function chain(read: () => Expression, ops: readonly BinaryOperator[]): Expression {
    let left = read();
    while (ops.includes(current as BinaryOperator)) {
      const op = current as BinaryOperator;
      next();
      left = { kind: 'binary', op, left, right: read() };
    }
    return left;
  }
  const sum = () => chain(() => chain(unary, ['*', '/', '%']), ['+', '-']);
  next();
  const ast = sum();
  if (current) invalid('Unexpected token ' + current);
  return ast;
}

export function bindExpression(
  ast: Expression,
  resolve: (path: string, name: ReferenceFunction) => string,
): Expression {
  const bind = (expr: Expression) => bindExpression(expr, resolve);
  switch (ast.kind) {
    case 'reference': return { ...ast, path: resolve(ast.path, ast.name), ...(ast.time && { time: bind(ast.time) }) };
    case 'unary': return { ...ast, operand: bind(ast.operand) };
    case 'binary': return { ...ast, left: bind(ast.left), right: bind(ast.right) };
    case 'call': return { ...ast, args: ast.args.map(bind) };
    default: return ast;
  }
}

interface ExpressionContext {
  frame: number;
  fps: number;
  frameCount?: number;
  source: SourceLocation;
  read: (path: string, frame: number, rampPosition?: number) => number;
  attribute?: (name: string, component?: 'x' | 'y' | 'z') => number;
}

export function evaluateExpression(ast: Expression, context: ExpressionContext): number {
  const { frame, fps, frameCount, source, read, attribute } = context;
  const visit = (node: Expression): number => {
    let value: number;
    switch (node.kind) {
      case 'number': return node.value;
      case 'variable':
        if (node.name === '$NFRAMES' && frameCount === undefined) {
          fail('missing-frame-count', '$NFRAMES requires a configured frame count', source);
        }
        value = { $F: frame, $T: frame / fps, $FPS: fps, $NFRAMES: frameCount,
          $PI: Math.PI, $TAU: Math.PI * 2, $E: Math.E }[node.name];
        break;
      case 'reference': {
        const time = node.time ? visit(node.time) : frame;
        if (node.name === 'chramp') return read(node.path, frame, time);
        return read(node.path, finite(node.name === 'cht' ? time * fps : time, 'Sample frame', source));
      }
      case 'attribute':
        if (!attribute) fail('expression-syntax', 'Point attributes are only allowed in point expressions', source);
        value = attribute(node.name, node.component);
        break;
      case 'unary': return node.op === '-' ? -visit(node.operand) : visit(node.operand);
      case 'binary': {
        const a = visit(node.left);
        const b = visit(node.right);
        switch (node.op) {
          case '+': value = a + b; break;
          case '-': value = a - b; break;
          case '*': value = a * b; break;
          case '/': value = a / b; break;
          case '%': value = a % b; break;
          case '^': value = a ** b; break;
        }
        break;
      }
      case 'call': value = (functions[node.name][2] as (...args: number[]) => number)(...node.args.map(visit)); break;
    }
    return finite(value, 'Expression value', source);
  };
  return visit(ast);
}

/** Which argument of a function is its seed. */
const seeded: Readonly<Record<string, number>> = { noise2: 2, fbm: 4, ridged: 4, billow: 4, worley: 2, worley2: 2, cell: 2, brickid: 4 };
/** What a seeded function takes where an argument before its seed is left out. */
const given: Readonly<Record<string, readonly number[]>> = { fbm: [0, 0, 4, 0.5], ridged: [0, 0, 4, 0.5], billow: [0, 0, 4, 0.5] };

export interface ExpressionCompileOptions {
  /** Added to the seed of every noise in the expression, so one number varies a whole pattern. */
  readonly seed?: number;
  readonly source?: SourceLocation;
}

/**
 * An expression as a function, for evaluating it very many times: once for every pixel of an image, say. `names`
 * are what it may read, `@name` for a value and `$T` or `$F` for a time, and the function takes their values in
 * that order. It reads no channels. The result is not checked: a caller that needs a finite number checks it.
 */
export function compileExpression(ast: Expression, names: readonly string[], options: ExpressionCompileOptions = {}): (values: ArrayLike<number>) => number {
  const { seed = 0, source } = options;
  const invalid = (message: string): never => fail('expression-syntax', message, source);
  const slot = (name: string): number => {
    const at = names.indexOf(name);
    return at < 0 ? invalid('Unknown name ' + name + ' in this expression') : at;
  };
  type Compiled = (values: ArrayLike<number>) => number;
  const build = (node: Expression): Compiled => {
    switch (node.kind) {
    case 'number': { const { value } = node; return () => value; }
    case 'variable': {
      const fixed = { $PI: Math.PI, $TAU: Math.PI * 2, $E: Math.E }[node.name as string];
      if (fixed !== undefined) return () => fixed;
      const at = slot(node.name);
      return values => values[at];
    }
    case 'attribute': {
      if (node.component) invalid('@' + node.name + ' is a number here, with no .' + node.component);
      const at = slot('@' + node.name);
      return values => values[at];
    }
    case 'reference': return invalid('Channels cannot be read in this expression');
    case 'unary': { const operand = build(node.operand); return node.op === '-' ? values => -operand(values) : operand; }
    case 'binary': {
      const a = build(node.left), b = build(node.right);
      switch (node.op) {
      case '+': return values => a(values) + b(values);
      case '-': return values => a(values) - b(values);
      case '*': return values => a(values) * b(values);
      case '/': return values => a(values) / b(values);
      case '%': return values => a(values) % b(values);
      default: return values => a(values) ** b(values);
      }
    }
    default: {
      const call = functions[node.name][2] as (...args: number[]) => number, args = node.args.map(build);
      if (seed && Object.hasOwn(seeded, node.name)) {
        // The pattern's seed is added to the noise's own, which is 0 where it is left out.
        const at = seeded[node.name], before = given[node.name] ?? [];
        while (args.length < at) { const value = before[args.length] ?? 0; args.push(() => value); }
        const own = args[at];
        args[at] = own ? values => own(values) + seed : () => seed;
      }
      const [a, b, c] = args;
      if (args.length === 1) return values => call(a(values));
      if (args.length === 2) return values => call(a(values), b(values));
      if (args.length === 3) return values => call(a(values), b(values), c(values));
      return values => call(...args.map(arg => arg(values)));
    }
    }
  };
  return build(ast);
}
