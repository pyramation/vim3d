import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Ajv from 'ajv';
import { compileScene, evaluateFrame, fromStorageGraph, hashStorageGraph, serializeStorageGraph, toStorageGraph,
  type CompiledScene, type CompileOptions, type Diagnostic, type Result } from '../dist/index.js';
import schema from './fbp-graph.schema.json';

const fixtures = resolve(__dirname, '../../../../conformance/v2');
const cases = join(fixtures, 'cases');
const expected = join(fixtures, 'expected');
const caseNames = readdirSync(cases).filter(file => file.endsWith('.vim3d')).map(file => file.slice(0, -6));
const validateStorage = new Ajv().addKeyword('x-spec-rules').compile(schema);

function success<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function compare(actual: unknown, desired: unknown): void {
  if (typeof desired === 'number') {
    expect(typeof actual).toBe('number');
    expect(Math.abs(Number(actual) - desired)).toBeLessThanOrEqual(1e-6);
  } else if (Array.isArray(desired)) {
    expect(Array.isArray(actual)).toBe(true);
    expect(actual).toHaveLength(desired.length);
    desired.forEach((value, i) => compare((actual as unknown[])[i], value));
  } else if (desired && typeof desired === 'object') {
    expect(actual).toEqual(expect.any(Object));
    for (const [key, value] of Object.entries(desired)) compare((actual as Record<string, unknown>)[key], value);
  } else expect(actual).toEqual(desired);
}

test('every fixture has one case and one expected result', () => {
  expect([...caseNames].sort()).toEqual(readdirSync(expected).filter(file => file.endsWith('.json')).map(file => file.slice(0, -5)).sort());
});

test.each(caseNames)('%s', async name => {
  const path = name + '.vim3d';
  const fixture = JSON.parse(readFileSync(join(expected, name + '.json'), 'utf8')) as {
    options?: Omit<CompileOptions, 'readFile'>;
    diagnostics?: Diagnostic[];
    view?: CompiledScene['view'];
    frames?: { frame: number; objects?: Record<string, unknown> }[];
  };
  const scene = compileScene({ path, text: readFileSync(join(cases, path), 'utf8') }, {
    ...fixture.options,
    readFile: name => {
      try { return readFileSync(join(cases, name), 'utf8'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
    },
  });
  if (fixture.diagnostics) {
    expect(scene).toEqual({ diagnostics: fixture.diagnostics });
    return;
  }
  const compiled = success(scene);
  const stored = toStorageGraph(compiled);
  if (!validateStorage(stored)) throw new Error(JSON.stringify(validateStorage.errors));
  const serialized = serializeStorageGraph(stored);
  const loaded = success(fromStorageGraph(JSON.parse(serialized), fixture.options));
  const resaved = toStorageGraph(loaded);
  const { camera, transform } = compiled.view ?? {};
  const view = camera || transform ? { ...(camera && { camera }), ...(transform && { transform }) } : undefined;
  expect(loaded).toEqual({ ...compiled, view });
  if (!view) expect(loaded).not.toHaveProperty('view');
  expect(serializeStorageGraph(resaved)).toBe(serialized);
  expect(await hashStorageGraph(resaved)).toBe(await hashStorageGraph(stored));
  compare(compiled.view, fixture.view);
  for (const { frame, objects = {}, ...rest } of [...fixture.frames].reverse()) {
    const snapshot = success(evaluateFrame(compiled, frame));
    expect(evaluateFrame(loaded, frame)).toEqual({ value: snapshot });
    expect(snapshot.frame).toBe(frame);
    compare(snapshot, rest);
    for (const [path, object] of Object.entries(objects)) compare(snapshot.objects.find(o => o.path === path), object);
  }
});

test('exposes typed dependencies and immutable, repeatable snapshots', () => {
  const scene = success(compileScene({ path: 'memory', text: [
    'add null', 'add null', 'parent null2 null1',
    'expr /obj/null2/ty "ch(\'/obj/null1/tx\')"',
    'at 0 s null1', 'at 0 position 1 2 3', 'at 2 translate 1 0 0',
  ].join('\n') }));
  expect(scene.graph.edges).toContainEqual({
    src: { node: '%2Fobj%2Fnull1%2Ftx', port: 'value' },
    dst: { node: '%2Fobj%2Fnull2%2Fty', port: '%2Fobj%2Fnull1%2Ftx' },
  });
  const late = success(evaluateFrame(scene, 2));
  const early = success(evaluateFrame(scene, 0));
  expect(success(evaluateFrame(scene, 2))).toEqual(late);
  expect(early.objects.find(o => o.path === '/obj/null2').worldMatrix.slice(12, 15)).toEqual([1, 3, 3]);
  expect(Object.isFrozen(late)).toBe(true);
  expect(Object.isFrozen(late.channels)).toBe(true);
  expect(Object.isFrozen(late.objects[0].parameters)).toBe(true);
  expect(Object.isFrozen(late.objects[0].worldMatrix)).toBe(true);
  expect(Object.isFrozen(scene.graph.nodes[0].outputs[0])).toBe(true);
});

test('mutual root look-at is not a rotation cycle; coincidence preserves authored orientation', () => {
  const scene = success(compileScene({ path: 'memory', text: [
    'add null', 'add null', 'rotate 90 0 1 0', 'lookat null1 null2', 'lookat null2 null1',
    'at 1 position 1 0 0',
  ].join('\n') }));
  const zero = success(evaluateFrame(scene, 0));
  expect(zero.objects.find(o => o.path === '/obj/null2').worldMatrix[8]).toBeCloseTo(1);
  const one = success(evaluateFrame(scene, 1));
  expect(one.objects.find(o => o.path === '/obj/null1').worldMatrix[8]).toBeCloseTo(1);
  expect(one.objects.find(o => o.path === '/obj/null2').worldMatrix[8]).toBeCloseTo(-1);
});

test.each(['hold', 'clamp', 'cycle', 'wrap'])('rejects %s as a timed edit modifier', mode => {
  expect(compileScene({ path: 'memory', text: `add cube\nat 1 diffuse 1 0 0 1 ${mode}` })).toEqual({
    diagnostics: [{
      code: 'invalid-operands', source: { file: 'memory', line: 2 },
      message: `at 1: '${mode}' is a channel extend mode; timed property edits already persist until changed`,
    }],
  });
});

test('plain timed edits persist across frames until changed', () => {
  const scene = success(compileScene({ path: 'memory', text: [
    'add cube', 'name hold', 'at 1 s hold',
    'at 1 diffuse 1 0 0 1', 'at 3 diffuse 0 0 1 1',
  ].join('\n') }));
  const diffuse = (frame: number) =>
    success(evaluateFrame(scene, frame)).objects.find(o => o.path === '/obj/hold')?.material?.diffuse;
  expect([0, 1, 2, 3, 4].map(diffuse)).toEqual([
    [1, 1, 1, 1], [1, 0, 0, 1], [1, 0, 0, 1], [0, 0, 1, 1], [0, 0, 1, 1],
  ]);
});

test('a path-driven world position does not read its own parent rotation', () => {
  const scene = success(compileScene({ path: 'memory', text: [
    'add null', 'add null', 'parent null2 null1', 'lookat null1 null2',
    'begin draw', '1 0 0', 'end', 'path null2 curve1',
  ].join('\n') }));
  const snapshot = success(evaluateFrame(scene, 0));
  expect(snapshot.objects.find(o => o.path === '/obj/null1').worldMatrix[8]).toBeCloseTo(1);
  expect(snapshot.objects.find(o => o.path === '/obj/null2').worldMatrix.slice(12, 15)).toEqual([1, 0, 0]);
});

const railScene = [
  'begin draw', '0 0 0', '10 2 -4', 'end', 'name Rail', 'add camera', 'name Tour',
];

test.each([
  ['0.5', [[0, 0, 0], [5, 1, -2], [10, 2, -4], [5, 1, -2]]],
  ['1', [[0, 0, 0], [10, 2, -4], [0, 0, 0], [10, 2, -4]]],
])('samples a cyclic path at frequency %s without changing integer samples', (freq, expected) => {
  const scene = success(compileScene({ path: 'memory', text: [
    ...railScene, 'path Tour Rail 0 0 0 ' + freq,
  ].join('\n') }));
  const positions = [0, 1, 2, 3].map(frame =>
    success(evaluateFrame(scene, frame)).objects.find(o => o.path === '/obj/Tour').worldMatrix.slice(12, 15));
  expect(positions).toEqual(expected);
});

test('samples the position channel each frame, with shift and world-space offsets', () => {
  const scene = success(compileScene({ path: 'memory', text: [
    ...railScene, 'select Rail', 'position 10 2 3',
    'path Tour Rail 1 2 3 "ch(\'/ch/travel\')" -0.5 0 2',
    'add channel', 'name travel', 'expr /ch/travel/value "$F / 4"',
  ].join('\n') }));
  expect(scene.graph.edges).toContainEqual({
    src: { node: '%2Fch%2Ftravel%2Fvalue', port: 'value' },
    dst: { node: '%2Fobj%2FTour%2F@position', port: '%2Fch%2Ftravel%2Fvalue' },
  });
  const positions = [0, 1, 2, 3].map(frame =>
    success(evaluateFrame(scene, frame)).objects.find(o => o.path === '/obj/Tour').worldMatrix.slice(12, 15));
  expect(positions).toEqual([[16, 5, 4], [13.5, 4.5, 5], [11, 4, 6], [0, 0, 0]]);
});

test('rejects a point light as a look-at subject', () => {
  expect(compileScene({ path: 'memory', text: 'add light\nlookat light1 Cam0' })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'invalid-lookat-subject' })],
  });
});

test.each(['1/0', 'atan2(0,0)', 'noise(1,0.5)', '$NFRAMES'])('reports evaluation failure for %s', expression => {
  const scene = success(compileScene({ path: 'memory', text: 'add null\nexpr /obj/null1/tx "' + expression + '"' }));
  expect(evaluateFrame(scene, 0)).toEqual({ diagnostics: [
    expect.objectContaining({ source: { file: 'memory', line: 2 } }),
  ] });
});

test.each(['!1', '1 ? 2 : 3', 'sqrt()', 'ch(2)', 'globalThis'])('rejects non-grammar expression %s', expression => {
  expect(compileScene({ path: 'memory', text: 'add null\nexpr /obj/null1/tx "' + expression + '"' })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'expression-syntax' })],
  });
});
