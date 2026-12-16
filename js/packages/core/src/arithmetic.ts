// Small arithmetic, read once and worked out many times: numbers, names, + - * / % ^, comparisons (1 or 0),
// && and ||, and a few functions. A plant definition's derived values and an L-system's rule arguments both use it.

type Invalid = (message: string) => never;
/** Arithmetic that has been read: give it the values of its parameters, in the order they were named. */
export type Formula = (values: readonly number[]) => number;

const functions: Record<string, (...values: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt,
  sin: Math.sin, cos: Math.cos, pow: Math.pow, exp: Math.exp, log: Math.log,
  clamp: (value, low, high) => Math.max(low, Math.min(high, value)),
};
const token = /\s*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|<=|>=|==|!=|&&|\|\||[-+*/%^(),<>])/gy;

/**
 * Reads arithmetic over `params` (whose values come at each call) and `names` (whose values are fixed now).
 */
export function formula(
  text: string, params: readonly string[], names: Readonly<Record<string, number>>, invalid: Invalid,
): Formula {
  const tokens = text.match(token);
  if (!tokens || tokens.join('').length !== text.trimEnd().length) return invalid(`cannot read '${text}'`);
  const list = tokens.map(part => part.trim());
  let at = 0;
  const take = (part: string) => (list[at] === part ? (at++, true) : false);
  const primary = (): Formula => {
    const part = list[at++];
    if (part === undefined) return invalid(`'${text}' ends early`);
    if (part === '(') {
      const inner = either();
      if (!take(')')) return invalid(`missing ) in '${text}'`);
      return inner;
    }
    if (part === '-') {
      const inner = power();
      return values => -inner(values);
    }
    if (part === '+') return power();
    if (/^[\d.]/.test(part)) {
      const constant = Number(part);
      return () => constant;
    }
    if (!/^[A-Za-z_]/.test(part)) return invalid(`unexpected '${part}' in '${text}'`);
    if (take('(')) {
      const call = functions[part];
      if (!call) return invalid(`unknown function ${part} in '${text}'`);
      const inputs: Formula[] = [];
      if (!take(')')) {
        do inputs.push(either()); while (take(','));
        if (!take(')')) return invalid(`missing ) in '${text}'`);
      }
      return values => call(...inputs.map(input => input(values)));
    }
    const index = params.indexOf(part);
    if (index >= 0) return values => values[index];
    if (Object.hasOwn(names, part)) {
      const constant = names[part];
      return () => constant;
    }
    if (part === 'pi') return () => Math.PI;
    return invalid(`'${part}' is not a parameter (in '${text}')`);
  };
  const power = (): Formula => {
    const base = primary();
    if (!take('^')) return base;
    const exponent = power();
    return values => base(values) ** exponent(values);
  };
  const product = (): Formula => {
    let left = power();
    for (;;) {
      const a = left;
      if (take('*')) { const b = power(); left = values => a(values) * b(values); }
      else if (take('/')) { const b = power(); left = values => a(values) / b(values); }
      else if (take('%')) { const b = power(); left = values => a(values) % b(values); }
      else return left;
    }
  };
  const sum = (): Formula => {
    let left = product();
    for (;;) {
      const a = left;
      if (take('+')) { const b = product(); left = values => a(values) + b(values); }
      else if (take('-')) { const b = product(); left = values => a(values) - b(values); }
      else return left;
    }
  };
  const compare = (): Formula => {
    const a = sum();
    const operator = list[at];
    if (operator === undefined || !['<', '<=', '>', '>=', '==', '!='].includes(operator)) return a;
    at++;
    const b = sum();
    switch (operator) {
    case '<': return values => +(a(values) < b(values));
    case '<=': return values => +(a(values) <= b(values));
    case '>': return values => +(a(values) > b(values));
    case '>=': return values => +(a(values) >= b(values));
    case '==': return values => +(a(values) === b(values));
    default: return values => +(a(values) !== b(values));
    }
  };
  const both = (): Formula => {
    let left = compare();
    while (take('&&')) {
      const a = left, b = compare();
      left = values => +(a(values) !== 0 && b(values) !== 0);
    }
    return left;
  };
  const either = (): Formula => {
    let left = both();
    while (take('||')) {
      const a = left, b = both();
      left = values => +(a(values) !== 0 || b(values) !== 0);
    }
    return left;
  };
  const whole = either();
  if (at !== list.length) return invalid(`unexpected '${list[at]}' in '${text}'`);
  return whole;
}

const none: readonly number[] = [];

/** Works out arithmetic over the names, once. */
export function arithmetic(text: string, names: Readonly<Record<string, number>>, invalid: Invalid): number {
  const value = formula(text, [], names, invalid)(none);
  if (!Number.isFinite(value)) return invalid(`'${text}' is not a finite number`);
  return value;
}
