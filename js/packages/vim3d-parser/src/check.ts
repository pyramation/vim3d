import type { CommandSpec } from './commands.js';
import { commandTable, findCommand } from './commands.js';
import type { ParseOptions, Problem } from './expand.js';
import { expand } from './expand.js';
import { parse } from './grammar/generated/parser.js';
import { isFloat, isInteger } from './numbers.js';

export type Item = (
  | { kind: 'type' | 'keyword'; text: string }
  | { kind: 'choice'; choices: string[] }
  | { kind: 'optional'; group: Item[] }
) & { star: boolean };

const parameters = new Set([
  'tx', 'ty', 'tz', 'rx', 'ry', 'rz', 'diffr', 'diffg', 'diffb', 'diffa', 'specr',
  'specg', 'specb', 'speca', 'ambr', 'ambg', 'ambb', 'amba', 'shine', 'lookat', 'pos', 'update',
]);

const signatures = new Map(commandTable.filter((c) => c.checked)
  .map((c) => [c, parse(c.signature, { startRule: 'Signature' })]));

interface Failure {
  at: number;
  message: string;
}

function failed(best: Failure, at: number, message: string): false {
  if (at > best.at) {
    best.at = at;
    best.message = message;
  }
  return false;
}

function matchWord(item: Exclude<Item, { kind: 'optional' }>, args: string[], at: number, best: Failure): boolean {
  const word = args[at];
  if (word === undefined) {
    const expected = item.kind === 'choice' ? 'a word' : item.kind === 'keyword' ? `'${item.text}'` : item.text;
    return failed(best, at, 'missing ' + expected);
  }
  if (item.kind === 'choice') {
    return item.choices.includes(word) || failed(best, at, `'${word}' is not one of ${item.choices.join(', ')}`);
  }
  if (item.kind === 'keyword') return word === item.text || failed(best, at, `'${word}' is not '${item.text}'`);
  if (item.text === 'FLOAT' && !isFloat(word)) return failed(best, at, `'${word}' is not a number`);
  if (item.text === 'INT' && !isInteger(word)) return failed(best, at, `'${word}' is not a whole number`);
  if (item.text === 'PARAM' && !parameters.has(word)) {
    return failed(best, at, `'${word}' is not a value that can move (tx, ty, tz, rx, ry, rz, diffr ... amba, shine)`);
  }
  return true;
}

function matches(items: Item[], i: number, args: string[], at: number, best: Failure): boolean {
  const item = items[i];
  if (!item) return at === args.length || failed(best, at, `'${args[at]}' is one word too many`);
  if (item.kind === 'optional') {
    return matches([...item.group, ...items.slice(i + 1)], 0, args, at, best)
      || matches(items, i + 1, args, at, best);
  }
  if (item.kind === 'type' && item.text === 'TEXT') {
    return item.star || at < args.length || failed(best, at, 'missing the rest of the line');
  }
  if (item.star) {
    for (let k = at;; k++) {
      if (matches(items, i + 1, args, k, best)) return true;
      if (!matchWord(item, args, k, best)) return false;
    }
  }
  return matchWord(item, args, at, best) && matches(items, i + 1, args, at + 1, best);
}

const cannotSchedule = new Set(['at', 'strict', 'record', 'export']);
const extendModes = new Set(['hold', 'cycle', 'clamp', 'wrap']);

function checkCommand(command: CommandSpec, args: string[]): string | null {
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
    const command = findCommand(name);
    const message = command ? checkCommand(command, args) : `'${name}' is not a command`;
    if (message !== null) report(message);
    else if (name === 'begin') inCurve = { file, line };
  }
  if (inCurve) problems.push({ ...inCurve, message: 'begin with no end' });
  return problems;
}
