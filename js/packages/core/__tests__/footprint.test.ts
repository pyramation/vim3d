import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...props: string[]) => value(compileScene({
  path: 'footprint.vim3d', text: ['node /geo/plan geo:footprint', ...props].join('\n'),
}));

test.each([
  [[], [[0, 0], [1, 0], [1, 1], [0, 1]]],
  [['set plan rect', 'set width 12', 'set depth 8'], [[0, 0], [12, 0], [12, 8], [0, 8]]],
  [['set plan L', 'set width 12', 'set depth 8'], [[0, 0], [12, 0], [12, 4], [6, 4], [6, 8], [0, 8]]],
  [['set plan L', 'set width 12', 'set depth 8', 'set wingWidth 5', 'set wingDepth 3'],
    [[0, 0], [12, 0], [12, 3], [5, 3], [5, 8], [0, 8]]],
])('geo:footprint with %j emits an implicit ring and an explicitly closed planar curve', (props, footprint) => {
  const frame = value(evaluateFrame(compile(...props), 0));
  expect(frame.contexts.geo[0].outputs).toEqual({
    footprint,
    geometry: { primitive: 'curve', vertices: [...footprint.map(([x, z]) => [x, 0, z]), [0, 0, 0]] },
  });
});

test.each([
  ['set plan T', 'plan'],
  ['set width 0', 'width'],
  ['set depth -1', 'depth'],
  ['set wingWidth 1', 'wingWidth'],
  ['set wingDepth 0', 'wingDepth'],
])('geo:footprint rejects %s at evaluation', (prop, name) => {
  expect(evaluateFrame(compile('set plan L', prop), 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-geometry', message: expect.stringContaining('/geo/plan: ' + name) }],
  });
});

test('the footprint example wires rectangle and L rings into extrude and stack', () => {
  const path = join(__dirname, '../../../../docs/examples/footprint.vim3d');
  const frame = value(evaluateFrame(value(compileScene({ path, text: readFileSync(path, 'utf8') })), 0));
  const geometry = (name: string) => frame.objects.find(object => object.path === '/obj/' + name)?.proceduralGeometry;
  expect(geometry('annex')).toMatchObject({
    primitive: 'extrude', footprint: [[0, 0], [6, 0], [6, 5], [0, 5]], height: 3,
  });
  expect(geometry('tower')).toMatchObject({
    primitive: 'stack', storeys: [
      { footprint: [[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]], height: 4, base: 0 },
      { footprint: [[1, 1], [9, 1], [9, 3], [4, 3], [4, 7], [1, 7]], height: 3, base: 4 },
    ],
  });
});
