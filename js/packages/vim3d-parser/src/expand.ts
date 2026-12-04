import { findCommand } from './commands.js';
import { isInteger } from './numbers.js';
import { byteString, words } from './words.js';

export type ReadFile = (path: string) => Uint8Array | null;
export interface ParseOptions {
  readFile: ReadFile;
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

export function expandScene(path: string, { readFile }: ParseOptions): ExpansionResult & { lastLine: number } {
  const lines: ExpandedLine[] = [];
  const problems: Problem[] = [];
  const defines = new Map<string, Definition>();
  const calling: string[] = [];
  let lastLine = 0;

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
    const source: SourceLine[] = [];
    for (let start = 0; start < bytes.length;) {
      let end = start;
      const limit = Math.min(bytes.length, start + 511);
      while (end < limit) {
        if (bytes[end++] === 10) break;
      }
      const line = source.length + 1;
      // fgets consumes bytes after a NUL, but the native string ends at it.
      const chunk = bytes.subarray(start, end);
      const nul = chunk.indexOf(0);
      const text = byteString(nul === -1 ? chunk : chunk.subarray(0, nul));
      if (text.length === 511 && !text.endsWith('\n')) {
        report({ file, line }, 'the line is longer than 511 bytes, and is cut');
      }
      source.push({ file, line, text });
      start = end;
    }
    let version = 1;
    let start = 0;
    for (const line of source) {
      const tokens = words(line.text);
      if (!tokens.length) continue;
      if (tokens[0] === 'vim3d') {
        if (tokens.length === 2 && (tokens[1] === '1' || tokens[1] === '2')) {
          version = Number(tokens[1]);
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
      const tokens = words(text);
      const [first, argument] = tokens;
      if (version === 2 && first === 'include') {
        if (tokens.length !== 2) report(line, 'include <file>');
        else if (depth > 16) report(line, 'include: more than 16 deep; does a file include itself?');
        else {
          const folder = line.file.slice(0, line.file.lastIndexOf('/') + 1);
          expandFile(argument.startsWith('/') ? argument : folder + argument, depth + 1, line);
        }
      } else if (version === 2 && first === 'repeat') {
        let times = 0n;
        // Unlike the command checker, native strtol accepts an empty repeat count as zero.
        if (tokens.length === 2 && (argument === '' || isInteger(argument))) times = BigInt(argument);
        else report(line, 'repeat <times>, then lines, then end');
        if (times < 0n) {
          report(line, 'repeat <times>, then lines, then end');
          times = 0n;
        }
        if (times > maxLong) times = maxLong;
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
        else if (findCommand(argument) || directives.has(argument) || argument === 'vim3d') {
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
          if (problems.length === before) defines.set(argument, { parameters, body: source.slice(at + 1, close) });
        }
        at = close;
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
      } else {
        lastLine = line.line;
        if (tokens.length) lines.push({ file: line.file, line: line.line, words: tokens });
      }
    }
  }

  expandFile(path, 0);
  return { lines, problems, lastLine };
}

export function expand(path: string, options: ParseOptions): ExpansionResult {
  const { lines, problems } = expandScene(path, options);
  return { lines, problems };
}
