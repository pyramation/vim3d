import { findCommand } from './commands.js';
import { parse } from './grammar/generated/parser.js';
import { isInteger } from './numbers.js';
import { operandKinds } from './signatures.js';
import { byteString, tokenize, words } from './words.js';

export type ReadFile = (path: string) => Uint8Array | null;
export interface ParseOptions {
  readFile: (path: string) => ReturnType<ReadFile> | string;
  expandDirectives?: boolean;
  reservedCommands?: readonly string[];
  preserveText?: boolean;
}

interface Location {
  file: string;
  line: number;
}

interface SourceLine extends Location {
  text: string;
}

export interface ExpandedLine extends Location {
  words: string[];
  text?: string;
}

export interface Problem extends Location {
  message: string;
}

export interface ExpansionResult {
  lines: ExpandedLine[];
  problems: Problem[];
}

interface Definition {
  parameters: string[];
  body: SourceLine[];
}

const directives = new Set(['include', 'repeat', 'define']);
const openers = new Set(['repeat', 'define', 'begin']);
const plainName = /^[a-zA-Z0-9_]+$/;
const maxLong = (1n << 63n) - 1n;

// Spec 2 (docs/SPEC-2.md) is read by @vim3d/core; a Spec 1 reader reports each of its lines and drops it.
const spec2Tail = ' is Spec 2; this vim3d reads Spec 1: run Spec 2 scenes with @vim3d/core';
const fileCommands = new Set(['file', 'load', 'texture', 'record', 'export', 'save', 'write', 'normalmap']);
// Looked for in this order, as the native reader does.
const channelReads = ['ch', 'chf', 'cht'].map((name) => [name, new RegExp(`(?:^|[^A-Za-z0-9_])${name}\\(`)] as const);
const variables = ['NFRAMES', 'FPS', 'TAU', 'PI', 'F', 'T', 'E']
  .map((name) => [name, new RegExp(`\\$${name}(?![A-Za-z0-9_])`)] as const);
const literalKinds = new Set(['NEWNAME', 'PARAM', 'PATH', 'DIR', 'OUT', 'WORD']);
const referenceKinds = new Set(['NAME', 'CHANNEL', 'CAMERA']);

function spec2Word(word: string, kind?: string): string | null {
  if (kind && literalKinds.has(kind)) return null;
  if (word === '/obj' || word === '/ch' || word.startsWith('/obj/') || word.startsWith('/ch/')) return `'${word}' (a node path)`;
  if (kind && referenceKinds.has(kind)) return null;
  for (const [name, pattern] of channelReads) if (pattern.test(word)) return `${name}() (a channel read)`;
  for (const [name, pattern] of variables) if (pattern.test(word)) return `$${name} (an expression variable)`;
  return null;
}

function spec2(tokens: ReturnType<typeof tokenize>): string | null {
  const first = tokens.length >= 3 && tokens[0].text === 'at' ? 2 : 0;
  if (first >= tokens.length) return null;
  const name = tokens[first].text;
  const spec = findCommand(name);
  const command = spec?.name ?? name;
  const kind = tokens[first + 1]?.text;
  const path = tokens[first + 2]?.text;
  if (command === 'import') return 'import';
  if (command === 'expr') return 'expr (an expression)';
  if (command === 'parent') return 'parent';
  if (command === 'camera' && kind === 'follow') return 'camera follow';
  if (command === 'add' && kind && ['null', 'gable', 'hip', 'baywindow'].includes(kind)) return 'add ' + kind;
  if (command === 'load' && kind === 'channel' && path?.endsWith('.json')) return `load channel ${path} (a JSON channel)`;
  if (fileCommands.has(command)) return null;
  const args = tokens.slice(first + 1);
  let kinds: string[] | undefined;
  for (const [index, { text, quoted }] of args.entries()) {
    if (quoted || (command === 's' && index === 0)) continue;
    if (!spec2Word(text)) continue;
    kinds ??= operandKinds(spec, args.map(({ text }) => text));
    const found = spec2Word(text, kinds[index]);
    if (found) return found;
  }
  if (command === 'path') {
    const frequency = tokens[first + 6]?.text;
    const shift = tokens[first + 7]?.text;
    if (frequency !== undefined && !isInteger(frequency)) return 'path (a non-integer frequency or position expression)';
    if (shift !== undefined && !isInteger(shift)) return 'path (a non-integer shift)';
  }
  return null;
}

function closing(lines: SourceLine[], at: number, end: number): number {
  let open = 1;
  for (let close = at + 1; close < end; close++) {
    const first = words(lines[close].text)[0];
    if (openers.has(first)) open++;
    else if (first === 'end' && --open === 0) return close;
  }
  return end;
}

function substitute(definition: Definition, args: string[]): SourceLine[] {
  const { parameters, body } = definition;
  const order = parameters.map((_, i) => i);
  // Keep the native swap order for equal length names when other names move.
  for (let a = 0; a < order.length; a++) {
    for (let b = a + 1; b < order.length; b++) {
      if (parameters[order[b]].length > parameters[order[a]].length) {
        [order[a], order[b]] = [order[b], order[a]];
      }
    }
  }
  return body.map(({ text, ...location }) => {
    for (const i of order) {
      const arg = args[i];
      const replacement = arg.includes(' ') ? `"${arg}"` : arg;
      text = text.replaceAll('$' + parameters[i], () => replacement);
    }
    return { ...location, text };
  });
}

export function expand(path: string, {
  readFile, expandDirectives = false, reservedCommands = [], preserveText = false,
}: ParseOptions): ExpansionResult {
  const lines: ExpandedLine[] = [];
  const problems: Problem[] = [];
  const defines = new Map<string, Definition>();
  const calling: string[] = [];

  function report({ file, line }: Location, message: string): void {
    problems.push({ file, line, message });
  }

  function expandFile(file: string, depth: number, from?: SourceLine): void {
    const bytes = readFile(file);
    if (bytes === null) {
      if (from) report(from, `include: no file '${file}'`);
      else report({ file, line: 0 }, 'no such scene');
      return;
    }
    const source = parse(typeof bytes === 'string' ? bytes : byteString(bytes)).map((text, i) => ({ file, line: i + 1, text }));
    let version = expandDirectives ? 2 : 1;
    let start = 0;
    for (const line of source) {
      const tokens = words(line.text);
      if (!tokens.length) continue;
      if (tokens[0] === 'vim3d') {
        if (tokens.length === 2 && (tokens[1] === '1' || tokens[1] === '2')) {
          if (!expandDirectives) version = Number(tokens[1]);
        } else {
          report(line, "this Vim3D reads 'vim3d 1' and 'vim3d 2'");
        }
        start = line.line;
      }
      break;
    }
    expandLines(source, start, source.length, version, depth);
  }

  function expandLines(source: SourceLine[], start: number, end: number, version: number, depth: number, index?: bigint): void {
    for (let at = start; at < end; at++) {
      const line = source[at];
      const text = index === undefined ? line.text : line.text.replaceAll('$i', String(index));
      const lexed = tokenize(text);
      const tokens = lexed.map(({ text }) => text);
      const [first, argument] = tokens;
      const newer = expandDirectives ? null : spec2(lexed);
      if (version === 2 && first === 'include') {
        if (tokens.length !== 2) report(line, 'include <file>');
        else if (depth > 16) report(line, 'include: more than 16 deep; does a file include itself?');
        else {
          const folder = line.file.slice(0, line.file.lastIndexOf('/') + 1);
          expandFile(argument.startsWith('/') ? argument : folder + argument, depth + 1, line);
        }
      } else if (version === 2 && first === 'repeat') {
        let times = tokens.length === 2 && isInteger(argument) ? BigInt(argument) : -1n;
        if (times < 0n || times > maxLong) {
          report(line, 'repeat <times>, then lines, then end');
          times = 0n;
        }
        const close = closing(source, at, end);
        if (close === end) report(line, 'repeat with no end');
        for (let i = 0n; at + 1 < close && i < times; i++) {
          expandLines(source, at + 1, close, version, depth, i);
        }
        at = close;
      } else if (version === 2 && first === 'define') {
        const close = closing(source, at, end);
        if (close === end) report(line, 'define with no end');
        if (tokens.length < 2) report(line, 'define <name> [<param> ...], then lines, then end');
        else if (findCommand(argument) || reservedCommands.includes(argument) || directives.has(argument) ||
            argument === 'vim3d' || (expandDirectives && argument === 'import')) {
          report(line, `define: '${argument}' is a command already`);
        } else if (defines.has(argument)) report(line, `define: '${argument}' is defined already`);
        else if (!plainName.test(argument)) report(line, `define: '${argument}' is not a plain name (letters, digits, _)`);
        else {
          const parameters = tokens.slice(2);
          const seen = new Set<string>();
          const before = problems.length;
          for (const parameter of parameters) {
            if (!plainName.test(parameter)) report(line, `define: '${parameter}' is not a plain name`);
            if (seen.has(parameter)) report(line, `define: '${parameter}' is named twice`);
            seen.add(parameter);
          }
          if (close < end && problems.length === before) {
            defines.set(argument, { parameters, body: source.slice(at + 1, close) });
          }
        }
        at = close;
      } else if (expandDirectives && first === 'import') {
        const name = tokens[3];
        if (tokens.length !== 4 || !argument || tokens[2] !== 'as' || !name || name === '.' || name === '..' ||
            name.includes('/') || [...name].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
          report(line, 'Expected import PATH as NAME');
        } else lines.push({ file: line.file, line: line.line, words: tokens, ...(preserveText && { text }) });
      } else if (expandDirectives && first === 'at' && tokens[2] === 'import') {
        report(line, 'at cannot execute import');
      } else if (defines.has(first)) {
        const definition = defines.get(first)!;
        const count = definition.parameters.length;
        const cycle = calling.indexOf(first);
        if (tokens.length - 1 !== count) report(line, `${first} takes ${count} argument${count === 1 ? '' : 's'}`);
        else if (cycle !== -1) report(line, `define ${first} calls itself: ${[...calling.slice(cycle), first].join(' -> ')}`);
        else {
          const body = substitute(definition, tokens.slice(1));
          calling.push(first);
          expandLines(body, 0, body.length, version, depth);
          calling.pop();
        }
      } else if (directives.has(first)) {
        report(line, `${first} is version 2: put 'vim3d 2' as the file's first line`);
      } else if (first === 'vim3d') {
        report(line, "the version line ('vim3d 2') comes first in a file");
      } else if (newer) {
        report(line, newer + spec2Tail);
      } else if (tokens.length) {
        lines.push({ file: line.file, line: line.line, words: tokens, ...(preserveText && { text }) });
      }
    }
  }

  expandFile(path, 0);
  return { lines, problems };
}
