import { existsSync, readdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';

import { check, expand, formatCheck, formatExpand, type FormattedOutput, type ParseOptions } from '../dist/index.js';
import { generateCommands, output } from '../scripts/commands';

const root = join(__dirname, '../../..');
const cpp = join(root, 'cpp');
const conformance = join(root, 'conformance');
const expected = join(conformance, 'expected');

function snapshot({ stdout, stderr, exitCode }: FormattedOutput) {
  return `${stdout}--- stderr\n${stderr}--- exit ${exitCode}\n`;
}

// These diagnostics require executing commands or inspecting runtime assets.
// Remove only the known lines, and adjust stdout/summary/exit to count syntax
// problems alone. All remaining text, including file and line, must match.
const stateDiagnostics = new Set([
  "check.vim3d:5: s: nothing is named 'nobody'",
  'check.vim3d:6: up: the current object is not a camera (s Cam0)',
  "check.vim3d:8: name: 'box' is taken",
  "repeat.vim3d:7: name: 'inner1' is taken",
  "words.vim3d:8: file: no file 'my models/ship.obj' (read from the folder vim3d started in)",
  `words.vim3d:10: s: nothing is named 'a"b'`,
]);

// The native matcher stops at the unknown name on this line, before it can
// report the extra argument. Keeping both would compare different failures.
const maskedSyntax = new Set([
  `words.vim3d:10: s: 'c"' is one word too many; it is written s NAME`,
]);

function comparable(fixture: string, file: string, ignored: ReadonlySet<string>) {
  const [stdout, rest] = fixture.split('--- stderr\n');
  const [stderr] = rest.split('--- exit ');
  const lines = stderr.split('\n').filter(Boolean);
  const kept = lines.filter((line) => !ignored.has(line));
  if (kept.length === lines.length) return fixture;
  expect(kept.pop()).toMatch(/: \d+ problems?$/);
  const count = kept.length;
  if (count) kept.push(`${file}: ${count} problem${count === 1 ? '' : 's'}`);
  return snapshot({
    stdout: count ? stdout : `${file}: fine\n`,
    stderr: count ? kept.join('\n') + '\n' : '',
    exitCode: count ? 2 : 0,
  });
}

test('command metadata is up to date with the command table snapshot', () => {
  expect(readFileSync(output, 'utf8')).toBe(generateCommands());
});

function suite(fixturesDir: string, cwd: string, fixtures: [string, string][]) {
  const options: ParseOptions = {
    readFile(path) {
      const source = path.startsWith('/') ? path : join(cwd, path);
      return existsSync(source) ? readFileSync(source) : null;
    },
  };
  for (const [file, name] of fixtures) {
    const base = join(fixturesDir, name);
    test(`--expand ${file}`, () => {
      expect(snapshot(formatExpand(expand(file, options)))).toBe(readFileSync(base + '.expand', 'latin1'));
    });
    test(`--check ${file}`, () => {
      const fixture = comparable(readFileSync(base + '.check', 'latin1'), file, stateDiagnostics);
      const actual = snapshot(formatCheck(file, check(file, options)));
      expect(comparable(actual, file, maskedSyntax)).toBe(fixture);
    });
  }
}

function cases(fixturesDir: string, cwd: string) {
  suite(fixturesDir, cwd, readdirSync(cwd)
    .filter((file) => file.endsWith('.vim3d'))
    .map((file) => [file, file.slice(0, -6)]));
}

cases(join(expected, 'cases'), join(conformance, 'cases'));
const parserCases = join(conformance, 'parser-cases');
cases(parserCases, parserCases);
suite(join(expected, 'scenes'), cpp, readdirSync(join(expected, 'scenes'))
  .filter((file) => file.endsWith('.expand'))
  .map((file) => {
    const name = file.slice(0, -7);
    const path = 'scenes/' + name;
    return [existsSync(join(cpp, path)) ? path : path + '.vim3d', name];
  }));
