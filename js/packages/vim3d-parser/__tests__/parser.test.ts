import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { check, expand, findCommand, formatCheck, formatExpand, words } from '../dist/index.js';
import { expand as expandFromDisk } from '../dist/node.js';

function scene(text: string) {
  return { readFile: () => Buffer.from(text, 'latin1') };
}

test('words preserve empty and unterminated quotes, byte values, and bare punctuation', () => {
  expect(words(Buffer.from(' :\t::m "" "a"b c"d # ignored'))).toStrictEqual(['m', '', 'a', 'b', 'c"d']);
  expect(words(Buffer.from([34, 128, 255, 13, 10]))).toStrictEqual(['\x80\xff\r\n']);
  expect(words(' :: #nothing')).toStrictEqual([]);
});

test('long lines are not split, including after multibyte input', () => {
  const source = Buffer.concat([Buffer.from('#'), Buffer.from('é'.repeat(255)), Buffer.from('add cube\nadd cube\n')]);
  expect(expand('s', { readFile: () => source })).toStrictEqual({
    lines: [{ file: 's', line: 2, words: ['add', 'cube'] }],
    problems: [],
  });
});

test('an unclosed curve is reported at its opener in an included file', () => {
  const files = new Map([
    ['main', 'vim3d 2\ninclude parts/curve\n1 2\n'],
    ['parts/curve', 'begin draw\n1\n'],
  ]);
  expect(check('main', {
    readFile(path) {
      const text = files.get(path);
      return text === undefined ? null : Buffer.from(text);
    },
  })).toStrictEqual([{ file: 'parts/curve', line: 1, message: 'begin with no end' }]);
});

test('includes keep literal paths, their own version, and the shared definitions', () => {
  const files = new Map([
    ['scenes/main', 'vim3d 2\ninclude ../part\ninclude /legacy\n'],
    ['scenes/../part', 'vim3d 2\ndefine moveBox X\nm $X 0 0\nend\n'],
    ['/legacy', 'moveBox 5\n'],
  ]);
  const result = expand('scenes/main', {
    readFile(path) {
      const text = files.get(path);
      return text === undefined ? null : Buffer.from(text);
    },
  });
  expect(result).toStrictEqual({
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
  expect(reads).toBe(18);
  expect(problems).toStrictEqual([{ file: 'loop', line: 2, message: 'include: more than 16 deep; does a file include itself?' }]);
});

test('Spec 2 imports are located commands, not textual expansion', () => {
  const files = new Map([
    ['scenes/main', 'include macros\nmount "museum wing.vim3d" east\n'],
    ['scenes/macros', 'define mount PATH NAME\nimport $PATH as $NAME # a module\nend\n'],
  ]);
  const options = { readFile: (path: string) => files.get(path) ?? null, expandDirectives: true };
  expect(expand('scenes/main', options)).toEqual({
    lines: [{ file: 'scenes/macros', line: 2, words: ['import', 'museum wing.vim3d', 'as', 'east'] }],
    problems: [],
  });
  expect(check('scenes/main', options)).toEqual([]);
  expect(check('legacy', scene('import x.vim3d as x'))).toEqual([
    { file: 'legacy', line: 1, message: expect.stringContaining('import is Spec 2') },
  ]);
});

test('reports malformed, scheduled, and shadowed imports in Spec 2', () => {
  const options = { ...scene('import "" as wing\nimport wing under a\nimport wing as ../a\nat 5 import wing as a\n'
    + 'define import A\nadd cube\nend'), expandDirectives: true };
  expect(check('s', options).map(({ line, message }) => [line, message])).toEqual([
    [1, 'Expected import PATH as NAME'], [2, 'Expected import PATH as NAME'], [3, 'Expected import PATH as NAME'],
    [4, 'at cannot execute import'], [5, "define: 'import' is a command already"],
  ]);
});

test('macro parameter replacement is literal and re-scans for later parameters', () => {
  const result = expand('s', scene(
    'vim3d 2\ndefine x A BBB\nname $BBB\nname $A\nend\nx final $A\nx $& $BBB\n',
  ));
  expect(result.lines.map(({ words }) => words)).toStrictEqual([
    ['name', 'final'], ['name', 'final'], ['name', '$BBB'], ['name', '$&'],
  ]);
  expect(result.problems).toStrictEqual([]);
});

test('a missing root scene and an empty scene are distinct', () => {
  const missing = { readFile: () => null };
  const result = { stdout: '', stderr: 's: no such scene\n', exitCode: 2 };
  expect(formatExpand(expand('s', missing))).toStrictEqual(result);
  expect(formatCheck('s', check('s', missing))).toStrictEqual(result);
  expect(formatCheck('s', check('s', scene('')))).toStrictEqual({ stdout: 's: fine\n', stderr: '', exitCode: 0 });
});

test('the Node entry defaults to reading from the filesystem', () => {
  const file = join(__dirname, '../../../../conformance/cases/motion.vim3d');
  expect(expandFromDisk(file).lines.some(({ words }) => words[0] === 'at')).toBe(true);
});

test('the Node reader opens literal include path bytes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-parser-'));
  try {
    const file = join(dir, 'main');
    writeFileSync(file, 'vim3d 2\ninclude modèle\n');
    writeFileSync(join(dir, 'modèle'), 'add cube\n');
    const result = expandFromDisk(Buffer.from(file).toString('latin1'));
    expect(result.problems).toStrictEqual([]);
    expect(result.lines[0].words).toStrictEqual(['add', 'cube']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the Node reader reports overlong root and include paths as missing files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-parser-'));
  try {
    const missing = 'x'.repeat(256);
    const longPath = join(dir, missing);
    expect(formatExpand(expandFromDisk(longPath))).toStrictEqual({
      stdout: '', stderr: `${longPath}: no such scene\n`, exitCode: 2,
    });
    const file = join(dir, 'main');
    writeFileSync(file, `vim3d 2\ninclude ${missing}\n`);
    expect(expandFromDisk(file).problems).toStrictEqual([
      { file, line: 2, message: `include: no file '${dir}/${missing}'` },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('command signatures accept nested optionals, repeated choices, native numbers, and TEXT', () => {
  const text = [
    'add sphere .5 2 +3', 'm " 0x1.fp2" infinity nan(payload)', 'copy a b align points geo', 'compute',
    'compute smooth', 'cam lookat 1 2 3', 'reg box update channel', 'at 123 translate 1 2 3',
    'begin bezier', '1', '.5 2', '3 4 5', 'end',
  ].join('\n');
  expect(check('s', scene(text))).toStrictEqual([]);
  expect(findCommand('zNear')?.name).toBe('znear');
  expect(findCommand('ZNEAR')).toBe(undefined);
});

test('command diagnostics use canonical names and the most advanced failed form', () => {
  const text = [
    'translate 1', 'add sphere 1 2 3.5', 'm "1 " 2 3', 'reg box bad c', 'compute other',
    'at 2 nope', 'at 3 record out 1', 'at 4 m 1 2 xx', 'at 5', 's thing extra', 'begin', 'a b', 'end extra',
  ].join('\n');
  expect(check('s', scene(text)).map(({ message }) => message)).toStrictEqual([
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

test.each(['hold', 'clamp', 'cycle', 'wrap'])('rejects %s as a timed edit modifier', mode => {
  expect(check('s', scene(`vim3d 2\nat 1 diffuse 1 0 0 1 ${mode}`))).toStrictEqual([
    { file: 's', line: 2, message: `at 1: '${mode}' is a channel extend mode; timed property edits already persist until changed` },
  ]);
});

test('accepts plain timed edits and extend mode words as names', () => {
  expect(check('s', scene('vim3d 2\nat 1 s hold\nat 1 diffuse 1 0 0 1'))).toStrictEqual([]);
});

test.each(['ch(1)', "chf('x')", "cht('x')", '$F', '/obj/cube', String.raw`models\ch(1)`])(
  'a Spec 1 scene keeps the quoted name %s as a literal',
  (name) => {
    const source = scene(`add cube\nname "${name}"\n`);
    expect(expand('s', source)).toStrictEqual({
      lines: [
        { file: 's', line: 1, words: ['add', 'cube'] },
        { file: 's', line: 2, words: ['name', name] },
      ],
      problems: [],
    });
    expect(check('s', source)).toStrictEqual([]);
  },
);

test('a Spec 1 read names Spec 2 lines and drops them; a Spec 2 read keeps them', () => {
  const source = scene('add cube\nexpr /obj/box/tx "$F*2"\nm chf(\'x\') 0 0\nm $FX 0 0\nload channel $F.json\nfile $T.png\n');
  const tail = ' is Spec 2; this vim3d reads Spec 1: run Spec 2 scenes with @vim3d/core';
  const spec1 = expand('s', source);
  expect(spec1.problems.map(({ line, message }) => [line, message])).toStrictEqual([
    [2, `expr (an expression)${tail}`],
    [3, `chf() (a channel read)${tail}`],
    [5, `load channel $F.json (a JSON channel)${tail}`],
  ]);
  expect(spec1.lines.map(({ words }) => words[0])).toStrictEqual(['add', 'm', 'file']);
  expect(expand('s', { ...source, expandDirectives: true }).problems).toStrictEqual([]);
});

test.each(['gable', 'hip', 'baywindow'])('add %s is a Spec 2 command', (primitive) => {
  const source = scene(`add ${primitive} 6 4 2 1\n`);
  expect(expand('s', source)).toEqual({
    lines: [],
    problems: [{
      file: 's', line: 1,
      message: `add ${primitive} is Spec 2; this vim3d reads Spec 1: run Spec 2 scenes with @vim3d/core`,
    }],
  });
  expect(expand('s', { ...source, expandDirectives: true }).lines[0].words).toEqual(['add', primitive, '6', '4', '2', '1']);
});

test.each(['s', 'select'])('bare names stay literal in name and %s', (select) => {
  const source = scene(`add cube\nname ch(1)\nadd sphere\n${select} ch(1)\nat 1 ${select} ch(1)\n`);
  const result = expand('s', source);
  expect(result.problems).toStrictEqual([]);
  expect(result.lines.map(({ words }) => words)).toStrictEqual([
    ['add', 'cube'], ['name', 'ch(1)'], ['add', 'sphere'], [select, 'ch(1)'], ['at', '1', select, 'ch(1)'],
  ]);
  expect(check('s', source)).toStrictEqual([]);
});

test('references are literal names, but node paths and value expressions still require Spec 2', () => {
  const source = scene('lookat ch(1) $F\nlookat ch(1) $F 0 $F\nref /obj/box tx box tx\n');
  const result = expand('s', source);
  expect(result.lines.map(({ words }) => words)).toStrictEqual([['lookat', 'ch(1)', '$F']]);
  expect(result.problems.map(({ line, message }) => [line, message.split(' is Spec 2')[0]])).toStrictEqual([
    [2, '$F (an expression variable)'],
    [3, "'/obj/box' (a node path)"],
  ]);
});

test('camera follow is Spec 2 even with bare names and literal progress', () => {
  const result = expand('s', scene('camera follow Tour Rail 0.5\nat 1 cam follow Tour Rail 0'));
  expect(result.lines).toEqual([]);
  expect(result.problems.map(({ message }) => message.split(' is Spec 2')[0])).toEqual([
    'camera follow', 'camera follow',
  ]);
});

test.each(['s', 'select'])('slash-prefixed names stay literal in %s', (select) => {
  const source = scene(`add cube\nname /obj/Deck\n${select} /obj/Deck`);
  expect(check('s', source)).toStrictEqual([]);
  expect(expand('s', source)).toStrictEqual({
    lines: [
      { file: 's', line: 1, words: ['add', 'cube'] },
      { file: 's', line: 2, words: ['name', '/obj/Deck'] },
      { file: 's', line: 3, words: [select, '/obj/Deck'] },
    ],
    problems: [],
  });
  expect(check('s', scene(`add cube\nname /ch/Deck\nat 1 ${select} /ch/Deck`))).toStrictEqual([]);
});
