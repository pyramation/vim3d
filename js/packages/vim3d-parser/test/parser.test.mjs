import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, expand, findCommand, formatCheck, formatExpand, words } from '../dist/index.js';
import { expand as expandFromDisk } from '../dist/node.js';

function scene(text) {
  return { readFile: () => Buffer.from(text, 'latin1') };
}

test('words preserve empty and unterminated quotes, byte values, and bare punctuation', () => {
  assert.deepEqual(words(Buffer.from(' :\t::m "" "a"b c"d # ignored')), ['m', '', 'a', 'b', 'c"d']);
  assert.deepEqual(words(Buffer.from([34, 128, 255, 13, 10])), ['\x80\xff\r\n']);
  assert.deepEqual(words(' :: #nothing'), []);
});

test('line limits count bytes instead of UTF-8 characters', () => {
  const source = Buffer.concat([Buffer.from('#'), Buffer.from('é'.repeat(255)), Buffer.from('add cube\n')]);
  assert.deepEqual(expand('s', { readFile: () => source }), {
    lines: [{ file: 's', line: 2, words: ['add', 'cube'] }],
    problems: [{ file: 's', line: 1, message: 'the line is longer than 511 bytes, and is cut' }],
  });
});

test('includes keep literal paths, their own version, and the shared definitions', () => {
  const files = new Map([
    ['scenes/main', 'vim3d 2\ninclude ../part\ninclude /legacy\n'],
    ['scenes/../part', 'vim3d 2\ndefine moveBox X\nm $X 0 0\nend\n'],
    ['/legacy', 'moveBox 5\n'],
  ]);
  const result = expand('scenes/main', { readFile: (path) => files.has(path) ? Buffer.from(files.get(path)) : null });
  assert.deepEqual(result, {
    lines: [{ file: 'scenes/../part', line: 3, words: ['m', '5', '0', '0'] }],
    problems: [],
  });
});

test('include recursion stops at the native depth limit', () => {
  let reads = 0;
  const { problems } = expand('loop', {
    readFile() {
      reads++;
      return Buffer.from('vim3d 2\ninclude loop\n');
    },
  });
  assert.equal(reads, 18);
  assert.deepEqual(problems, [{ file: 'loop', line: 2, message: 'include: more than 16 deep; does a file include itself?' }]);
});

test('macro parameter replacement is literal and re-scans for later parameters', () => {
  const result = expand('s', scene(
    'vim3d 2\ndefine x A BBB\nname $BBB\nname $A\nend\nx final $A\nx $& $BBB\n',
  ));
  assert.deepEqual(result.lines.map(({ words }) => words), [
    ['name', 'final'], ['name', 'final'], ['name', '$BBB'], ['name', '$&'],
  ]);
  assert.deepEqual(result.problems, []);
});

test('a missing root scene and an empty scene are distinct', () => {
  const missing = { readFile: () => null };
  const result = { stdout: '', stderr: 's: no such scene\n', exitCode: 2 };
  assert.deepEqual(formatExpand(expand('s', missing)), result);
  assert.deepEqual(formatCheck('s', check('s', missing)), result);
  assert.deepEqual(formatCheck('s', check('s', scene(''))), { stdout: 's: fine\n', stderr: '', exitCode: 0 });
});

test('the Node entry defaults to reading from the filesystem', () => {
  const file = fileURLToPath(new URL('../../../../conformance/cases/motion.vim3d', import.meta.url));
  assert.ok(expandFromDisk(file).lines.some(({ words }) => words[0] === 'at'));
});

test('the Node reader opens literal include path bytes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-parser-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'main');
  writeFileSync(file, 'vim3d 2\ninclude modèle\n');
  writeFileSync(join(dir, 'modèle'), 'add cube\n');
  const result = expandFromDisk(Buffer.from(file).toString('latin1'));
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.lines[0].words, ['add', 'cube']);
});

test('the Node reader reports overlong root and include paths as missing files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-parser-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const missing = 'x'.repeat(256);
  const longPath = join(dir, missing);
  assert.deepEqual(formatExpand(expandFromDisk(longPath)), {
    stdout: '', stderr: `${longPath}: no such scene\n`, exitCode: 2,
  });
  const file = join(dir, 'main');
  writeFileSync(file, `vim3d 2\ninclude ${missing}\n`);
  assert.deepEqual(expandFromDisk(file).problems, [
    { file, line: 2, message: `include: no file '${dir}/${missing}'` },
  ]);
});

test('command signatures accept nested optionals, repeated choices, native numbers, and TEXT', () => {
  const text = [
    'add sphere .5 2 +3', 'm " 0x1.fp2" infinity nan(payload)', 'copy a b align points geo', 'compute',
    'compute smooth', 'cam lookat 1 2 3', 'reg box update channel', 'at 123 translate 1 2 3',
    'begin bezier', '1', '.5 2', '3 4 5', 'end',
  ].join('\n');
  assert.deepEqual(check('s', scene(text)), []);
  assert.equal(findCommand('zNear').name, 'znear');
  assert.equal(findCommand('ZNEAR'), undefined);
});

test('command diagnostics use canonical names and the most advanced failed form', () => {
  const text = [
    'translate 1', 'add sphere 1 2 3.5', 'm "1 " 2 3', 'reg box bad c', 'compute other',
    'at 2 nope', 'at 3 record out 1', 'at 4 m 1 2 xx', 'at 5', 's thing extra', 'begin', 'a b', 'end extra',
  ].join('\n');
  assert.deepEqual(check('s', scene(text)).map(({ message }) => message), [
    'm: missing FLOAT; it is written m FLOAT FLOAT FLOAT',
    "add: '3.5' is not a whole number",
    "m: '1 ' is not a number",
    "register: 'bad' is not a value that can move (tx, ty, tz, rx, ry, rz, diffr ... amba, shine)",
    "compute: 'other' is not 'smooth'",
    "at: 'nope' is not a command",
    'at: record cannot run at a frame',
    "at 4: m: 'xx' is not a number",
    'at: missing the rest of the line; it is written at INT TEXT',
    "s: 'extra' is one word too many; it is written s NAME",
    "'a' in a point is not a number",
    "'b' in a point is not a number",
    "end: 'extra' is one word too many; it is written end",
  ]);
});
