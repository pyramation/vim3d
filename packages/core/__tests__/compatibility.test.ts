import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test.each([
  ['view camera', 'invalid-operands'],
  ['view camera missing', 'missing-target'],
  ['view camera null1', 'invalid-target'],
  ['view bgcolor 1 0', 'invalid-operands'],
  ['view bgcolor 1 0 bogus', 'invalid-number'],
  ['view channel', 'invalid-operands'],
  ['disp none extra', 'invalid-operands'],
  ['display wireframe', 'invalid-operands'],
  ['at 0 view camera Cam0', 'forbidden-event-command'],
  ['at 0 display none', 'forbidden-event-command'],
])('reports invalid scene view command %s', (command, code) => {
  expect(compileScene({ path: 'memory', text: 'add null\n' + command })).toEqual({
    diagnostics: [expect.objectContaining({ code, source: { file: 'memory', line: 2 } })],
  });
});

test('ref reads its first object and drives its second object', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add null', 'position 3 0 0', 'add null', 'position 0 20 0',
    'ref null1 tx null2 ty 99 2 1 5',
  ].join('\n') }));
  const { objects } = value(evaluateFrame(scene, 0));
  expect(objects.find(object => object.path === '/obj/null1').parameters.tx).toBe(3);
  expect(objects.find(object => object.path === '/obj/null2').parameters.ty).toBe(7);
});

test('leading legacy headers in root and include do not select expansion semantics', () => {
  const scene = value(compileScene({ path: 'root.vim3d', text: '# scene\nvim3d 2\ninclude shared.vim3d' }, {
    readFile: path => path === 'shared.vim3d'
      ? 'vim3d 1\nrepeat 2\nadd null\nend'
      : null,
  }));
  expect(value(evaluateFrame(scene, 0)).objects.map(object => object.path)).toEqual([
    '/obj/Cam0', '/obj/null1', '/obj/null2',
  ]);
});

test.each(['text', 'bytes'])('UTF-8 names in includes returned as %s resolve in the root scene', format => {
  const included = 'add null\nname café\nposition 4 0 0';
  const scene = value(compileScene({ path: 'root.vim3d', text: [
    'include shared.vim3d', 'add null', 'expr /obj/null2/ty "ch(\'/obj/café/tx\')"',
  ].join('\n') }, {
    readFile: path => path !== 'shared.vim3d' ? null : format === 'text' ? included : new TextEncoder().encode(included),
  }));
  const { objects } = value(evaluateFrame(scene, 0));
  expect(objects.find(object => object.path === '/obj/null2').parameters.ty).toBe(4);
});

test('timed select binds to the object available under that name at the event source', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add null', 'name early', 'at 0 s early', 'at 0 position 4 0 0',
    'name renamed', 'add null', 'name early',
  ].join('\n') }));
  const { objects } = value(evaluateFrame(scene, 0));
  expect(objects.find(object => object.path === '/obj/renamed').parameters.tx).toBe(4);
  expect(objects.find(object => object.path === '/obj/early').parameters.tx).toBe(0);
});

test.each([
  ['add camera', 'camera lookat 1 0 0'],
  ['add light', 'light spot 1 0 0'],
])('rejects a direction edit for %s when its matrix is sheared', (add, direction) => {
  const matrix = 'matrix 1 0 0 0  1 1 0 0  0 0 1 0  0 0 0 1';
  const source = { path: 'memory', text: [add, matrix].join('\n') };
  const scene = value(compileScene(source));
  expect(value(evaluateFrame(scene, 0)).objects.at(-1).localMatrix[4]).toBe(1);
  expect(compileScene({ ...source, text: source.text + '\n' + direction })).toEqual({
    diagnostics: [{
      code: 'invalid-trs', message: 'Cannot rotate a matrix without TRS', source: { file: 'memory', line: 3 },
    }],
  });
});

test('normalizes absolute expression targets in both contexts', () => {
  const scene = value(compileScene({ path: 'memory', text: [
    'add channel', 'expr /ch/./ch1/value "7"', 'add null',
    'expr /obj/null1/../null1/tx "ch(\'/ch/ch1\')"',
  ].join('\n') }));
  const snapshot = value(evaluateFrame(scene, 0));
  expect(snapshot.channels['/ch/ch1/value']).toBe(7);
  expect(snapshot.objects.find(object => object.path === '/obj/null1').parameters.tx).toBe(7);
});

test.each(['/../obj/null1/tx', 'null1/tx'])('rejects invalid expression target %s', target => {
  expect(compileScene({ path: 'memory', text: 'add null\nexpr ' + target + ' "1"' })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'invalid-path', source: { file: 'memory', line: 2 } })],
  });
});
