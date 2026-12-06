import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (text: string) => compileScene({ path: 'architecture.vim3d', text });

test.each([
  ['gable', [4, 6, 2, 0], [8, 5, 3, 0.25], 'overhang'],
  ['hip', [4, 6, 2, 0], [8, 5, 3, 0.25], 'overhang'],
  ['baywindow', [2, 0.5, 1.5, 45], [3, 0.75, 2, 60], 'angle'],
] as const)('%s shares defaults and descriptor order across the object and geometry graph', (primitive, defaults, args, detail) => {
  const [width, depth, height, last] = args;
  const scene = value(compile([
    `add ${primitive}`, `add ${primitive} ${args.join(' ')}`,
    'add geo', 'position 1 2 3', `node /geo/defaults geo:${primitive}`,
    `node /geo/custom geo:${primitive}`, `set width ${width}`, `set depth ${depth}`,
    `set height ${height}`, `set ${detail} ${last}`,
    'connect /geo/custom/geometry /obj/geo3/geometry',
  ].join('\n')));
  const frame = value(evaluateFrame(scene, 0));
  expect(frame.objects.find(object => object.path === '/obj/geo1')?.geometry).toEqual({ primitive, args: defaults });
  expect(frame.objects.find(object => object.path === '/obj/geo2')?.geometry).toEqual({ primitive, args });
  expect(frame.contexts.geo.find(node => node.path === '/geo/defaults')?.outputs.geometry).toEqual({ primitive, args: defaults });
  expect(frame.objects.find(object => object.path === '/obj/geo3')).toMatchObject({
    proceduralGeometry: { primitive, args },
  });
  const restored = value(fromStorageGraph(toStorageGraph(scene)));
  expect(value(evaluateFrame(restored, 0))).toEqual(frame);
});

test.each([
  ['add gable 0', 'invalid-geometry'], ['add hip 4 6 2 -1', 'invalid-geometry'],
  ['add baywindow 2 1 2 45', 'invalid-geometry'], ['add baywindow 2 1 2 90', 'invalid-geometry'],
  ['add gable 4 6 2 0 1', 'invalid-operands'],
])('reports invalid arguments for %s', (text, code) => {
  expect(compile(text)).toMatchObject({ diagnostics: [{ code, source: { file: 'architecture.vim3d', line: 1 } }] });
});

test('validates dimensions authored as geometry node props', () => {
  const scene = value(compile('node /geo/bay geo:baywindow\nset depth 2'));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-geometry', message: '/geo/bay: front face must have positive width' }],
  });
});

test('evaluates the architecture example', () => {
  const path = resolve(__dirname, '../../../../docs/examples/architecture.vim3d');
  const frame = value(evaluateFrame(value(compileScene({ path, text: readFileSync(path, 'utf8') })), 0));
  expect(frame.objects.find(object => object.path === '/obj/gabled-roof')?.geometry?.primitive).toBe('gable');
  expect(frame.objects.find(object => object.path === '/obj/hipped-roof')?.geometry?.primitive).toBe('hip');
  expect(frame.objects.find(object => object.path === '/obj/bay')?.proceduralGeometry).toMatchObject({ primitive: 'baywindow' });
});
