import type { CommandSpec } from './commands.js';
import { findCommand } from './commands.js';
import type { ParseOptions, Problem } from './expand.js';
import { expand } from './expand.js';
import { isFloat } from './numbers.js';
import { matches, signatures } from './signatures.js';

const cannotSchedule = new Set(['at', 'strict', 'record', 'export']);
const extendModes = new Set(['hold', 'cycle', 'clamp', 'wrap']);

function checkCommand(command: CommandSpec, args: string[]): string | null {
  if (!command.checked) return null;
  const forms = signatures.get(command);
  if (!forms) return null;
  const best = { at: -1, message: '' };
  for (const form of forms) {
    if (!matches(form, 0, args, 0, best)) continue;
    if (command.name !== 'at') return null;
    const [frame, name, ...innerArgs] = args;
    const inner = findCommand(name);
    if (!inner) return `at: '${name}' is not a command`;
    if (cannotSchedule.has(inner.name)) return `at: ${inner.name} cannot run at a frame`;
    const message = checkCommand(inner, innerArgs);
    if (message === null) return null;
    const last = innerArgs[innerArgs.length - 1];
    if (extendModes.has(last)) {
      return `at ${frame}: '${last}' is a channel extend mode; timed property edits already persist until changed`;
    }
    return `at ${frame}: ${message}`;
  }
  let message = best.message || 'wrong arguments';
  if (message.startsWith('missing') || message.includes('too many')) {
    message += `; it is written ${command.name}${command.signature ? ' ' + command.signature : ''}`;
  }
  return `${command.name}: ${message}`;
}

export function check(path: string, options: ParseOptions): Problem[] {
  const { lines, problems } = expand(path, options);
  let inCurve: { file: string; line: number } | undefined;
  for (const { file, line, words } of lines) {
    const [name, ...args] = words;
    const report = (message: string) => problems.push({ file, line, message });
    if (name === 'end') {
      if (!inCurve) report('end with no begin, repeat or define open');
      inCurve = undefined;
    }
    if (inCurve) {
      if (words.length > 3) report('a point between begin and end is X Y Z, X Z or Y');
      else for (const word of words) if (!isFloat(word)) report(`'${word}' in a point is not a number`);
      continue;
    }
    if (options.expandDirectives && name === 'import') continue;
    const command = findCommand(name);
    const message = command ? checkCommand(command, args) : `'${name}' is not a command`;
    if (message !== null) report(message);
    else if (name === 'begin') inCurve = { file, line };
  }
  if (inCurve) problems.push({ ...inCurve, message: 'begin with no end' });
  return problems;
}
