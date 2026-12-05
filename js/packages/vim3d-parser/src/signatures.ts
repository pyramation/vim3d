import type { CommandSpec } from './commands.js';
import { commandTable } from './commands.js';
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

export const signatures = new Map(commandTable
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

function matchWord(item: Exclude<Item, { kind: 'optional' }>, args: string[], at: number, best: Failure, shapeOnly: boolean): boolean {
  const word = args[at];
  if (word === undefined) {
    const expected = item.kind === 'choice' ? 'a word' : item.kind === 'keyword' ? `'${item.text}'` : item.text;
    return failed(best, at, 'missing ' + expected);
  }
  if (item.kind === 'choice') {
    return item.choices.includes(word) || failed(best, at, `'${word}' is not one of ${item.choices.join(', ')}`);
  }
  if (item.kind === 'keyword') return word === item.text || failed(best, at, `'${word}' is not '${item.text}'`);
  if (shapeOnly) return true;
  if (item.text === 'FLOAT' && !isFloat(word)) return failed(best, at, `'${word}' is not a number`);
  if (item.text === 'INT' && !isInteger(word)) return failed(best, at, `'${word}' is not a whole number`);
  if (item.text === 'PARAM' && !parameters.has(word)) {
    return failed(best, at, `'${word}' is not a value that can move (tx, ty, tz, rx, ry, rz, diffr ... amba, shine)`);
  }
  return true;
}

export function matches(items: Item[], i: number, args: string[], at: number, best: Failure, kinds?: string[]): boolean {
  const item = items[i];
  if (!item) return at === args.length || failed(best, at, `'${args[at]}' is one word too many`);
  if (item.kind === 'optional') {
    return matches([...item.group, ...items.slice(i + 1)], 0, args, at, best, kinds)
      || matches(items, i + 1, args, at, best, kinds);
  }
  if (item.kind === 'type' && item.text === 'TEXT') {
    return item.star || at < args.length || failed(best, at, 'missing the rest of the line');
  }
  if (item.star) {
    for (let k = at;; k++) {
      if (matches(items, i + 1, args, k, best, kinds)) {
        if (item.kind === 'type') kinds?.fill(item.text, at, k);
        return true;
      }
      if (!matchWord(item, args, k, best, kinds !== undefined)) return false;
    }
  }
  if (!matchWord(item, args, at, best, kinds !== undefined) || !matches(items, i + 1, args, at + 1, best, kinds)) return false;
  if (kinds && item.kind === 'type') kinds[at] = item.text;
  return true;
}

export function operandKinds(command: CommandSpec | undefined, args: string[]): string[] {
  const kinds = Array<string>(args.length).fill('');
  const best = { at: -1, message: '' };
  if (command) {
    for (const form of signatures.get(command) ?? []) {
      if (matches(form, 0, args, 0, best, kinds)) break;
    }
  }
  return kinds;
}
