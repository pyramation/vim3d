import { commandTable, findCommand } from './commands.js';
import type { CommandSpec } from './commands.js';
import { expandScene } from './expand.js';
import type { ParseOptions, Problem } from './expand.js';
import { isFloat, isInteger } from './numbers.js';

type Item = (
  | { kind: 'type' | 'keyword'; text: string }
  | { kind: 'choice'; choices: string[] }
  | { kind: 'optional'; group: Item[] }
) & { star: boolean };

const types = new Set(['NAME', 'CHANNEL', 'CAMERA', 'NEWNAME', 'PARAM', 'FLOAT', 'INT', 'PATH', 'DIR', 'OUT', 'WORD', 'TEXT']);
const parameters = new Set([
  'tx', 'ty', 'tz', 'rx', 'ry', 'rz', 'diffr', 'diffg', 'diffb', 'diffa', 'specr',
  'specg', 'specb', 'speca', 'ambr', 'ambg', 'ambb', 'amba', 'shine', 'lookat', 'pos', 'update',
]);

function parseSignature(signature: string): Item[][] {
  const tokens = signature.match(/\{camera\}|\([^()]*\)|[^\s[\]()*|{}]+|[\[\]*|]/g) ?? [];
  let at = 0;

  function readForm(): Item[] {
    const items: Item[] = [];
    while (at < tokens.length && tokens[at] !== ']' && tokens[at] !== '|') {
      const token = tokens[at++];
      let item: Item;
      if (token === '[') {
        item = { kind: 'optional', group: readForm(), star: false };
        if (tokens[at++] !== ']') throw new Error(`Unclosed group in signature: ${signature}`);
      } else if (token.startsWith('(')) {
        item = { kind: 'choice', choices: token.slice(1, -1).split('|'), star: false };
      } else {
        item = { kind: types.has(token) ? 'type' : 'keyword', text: token, star: false };
      }
      if (tokens[at] === '*') {
        item.star = true;
        at++;
      }
      items.push(item);
    }
    return items;
  }

  const forms: Item[][] = [];
  do {
    if (tokens[at] === '{camera}') at++;
    forms.push(readForm());
  } while (tokens[at++] === '|');
  return forms;
}

const signatures = new Map(commandTable.filter((c) => c.checked).map((c) => [c, parseSignature(c.signature)]));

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
    return message === null ? null : `at ${frame}: ${message}`;
  }
  let message = best.message || 'wrong arguments';
  if (message.startsWith('missing') || message.includes('too many')) {
    message += `; it is written ${command.name}${command.signature ? ' ' + command.signature : ''}`;
  }
  return `${command.name}: ${message}`;
}

export function check(path: string, options: ParseOptions): Problem[] {
  const { lines, problems, lastLine } = expandScene(path, options);
  let inCurve = false;
  for (const { file, line, words } of lines) {
    const [name, ...args] = words;
    const report = (message: string) => problems.push({ file, line, message });
    if (name === 'end') {
      if (!inCurve) report('end with no begin, repeat or define open');
      inCurve = false;
    }
    if (inCurve) {
      if (words.length > 3) report('a point between begin and end is X Y Z, X Z or Y');
      else for (const word of words) if (!isFloat(word)) report(`'${word}' in a point is not a number`);
      continue;
    }
    const command = findCommand(name);
    const message = command ? checkCommand(command, args) : `'${name}' is not a command`;
    if (message !== null) report(message);
    else if (name === 'begin') inCurve = true;
  }
  if (inCurve) problems.push({ file: path, line: lastLine, message: 'begin with no end' });
  return problems;
}
