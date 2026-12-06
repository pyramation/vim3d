import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (text: string) => compileScene({ path: 'lsystem.vim3d', text });
const scene = (...props: string[]) => ['node /geo/trace geo:lsystem', ...props].join('\n');
const evaluate = (text: string) => evaluateFrame(value(compile(text)), 0);
const outputs = (...props: string[]) => value(evaluate(scene(...props))).contexts.geo[0].outputs;
type Curve = { primitive: string; vertices: number[][] };
const round = (value: number) => Number(value.toFixed(8)) || 0;

test('rewrites the Koch curve in parallel and emits a frozen polyline', () => {
  const result = outputs('set axiom F', 'set rules ["F = F+F--F+F"]', 'set generations 2',
    'set angle 60', 'set step 0.1111111111111111', 'set seed 1');
  const [line] = result.polylines as Curve[];
  expect(line.primitive).toBe('curve');
  expect(line.vertices).toHaveLength(17);
  expect(line.vertices.slice(0, 5).map(point => point.map(round))).toEqual([
    [0, 0, 0], [0.11111111, 0, 0], [0.16666667, 0, -0.09622504], [0.22222222, 0, 0], [0.33333333, 0, 0],
  ]);
  expect(line.vertices[16].map(round)).toEqual([1, 0, 0]);
  expect(result.geometry).toEqual({ kind: 'merge', geometries: [line] });
  expect(Object.isFrozen(line.vertices[0])).toBe(true);
});

test('reuses immutable geometry across frames and equivalent resolved props', () => {
  const props = ['set axiom F', 'set rules ["F = F+F"]', 'set seed 5'];
  const compiled = value(compile(scene(...props)));
  const first = value(evaluateFrame(compiled, 0)).contexts.geo[0].outputs;
  const later = value(evaluateFrame(compiled, 1)).contexts.geo[0].outputs;
  const equivalent = outputs(...props, 'set generations 1', 'set angle 90', 'set step 1');
  for (const name of ['geometry', 'polylines', 'polygons', 'footprint']) {
    expect(later[name]).toBe(first[name]);
    expect(equivalent[name]).toBe(first[name]);
    expect(Object.isFrozen(first[name])).toBe(true);
  }
  expect(outputs(...props, 'set angle 15').geometry).not.toEqual(first.geometry);
});

test('the three-facet bay example emits a closed outline and drives an extrusion', () => {
  const path = resolve(__dirname, '../../../../docs/examples/lsystem.vim3d');
  const compiled = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(compiled, 0));
  const plan = frame.contexts.geo.find(node => node.path === '/geo/plan')?.outputs;
  const [polygon] = plan?.polygons as Curve[];
  expect(polygon.vertices.map(point => point.map(round))).toEqual([
    [0, 0, 0], [6, 0, 0], [6, 0, -4], [5, 0, -4], [4, 0, -5],
    [2, 0, -5], [1, 0, -4], [0, 0, -4], [0, 0, 0],
  ]);
  expect(plan?.polylines).toEqual([]);
  expect(plan?.geometry).toEqual({ kind: 'merge', geometries: [polygon] });
  expect(frame.objects.find(object => object.path === '/obj/bay')?.proceduralGeometry).toEqual({
    primitive: 'extrude', footprint: plan?.footprint, height: 2.8, base: 0,
  });
  expect((plan?.footprint as number[][]).map(point => point.map(round))).toEqual([
    [0, 0], [6, 0], [6, -4], [5, -4], [4, -5], [2, -5], [1, -4], [0, -4],
  ]);
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(compiled))), 0))).toEqual(frame);
});

test.each([
  ['weighted rewrites', 'AAAAAAAAAAAAAAAA', 'set rules ["A = F : 0.3", "A = +F : 0.7"]'],
  ['random turns', 'F~F~F', 'set rules []'],
])('%s depend only on the explicit seed', (_, axiom, rules) => {
  const withSeed = (seed: number) => outputs(`set axiom ${axiom}`, rules, 'set angle 30', `set seed ${seed}`);
  expect(withSeed(17)).toEqual(withSeed(17));
  expect(withSeed(17)).not.toEqual(withSeed(29));
});

test('matches parametric guards and evaluates a replacement argument', () => {
  const result = outputs('set axiom F(8)', 'set rules ["F(len) ? len > 2 = F(len/2)+(90)F(len/2)"]',
    'set generations 3', 'set seed 0');
  const [line] = result.polylines as Curve[];
  expect(line.vertices.map(point => point.map(round))).toEqual([
    [0, 0, 0], [2, 0, 0], [2, 0, -2], [0, 0, -2], [0, 0, 0],
  ]);
});

test('restores local orientation and keeps pen-up moves out of polylines', () => {
  const result = outputs('set axiom "F[^F]f&F"', 'set generations 0', 'set seed 0');
  expect((result.polylines as Curve[]).map(line => line.vertices.map(point => point.map(round)))).toEqual([
    [[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [1, 1, 0]], [[2, 0, 0], [2, -1, 0]],
  ]);
});

test('requires an explicit seed', () => {
  expect(compile(scene('set axiom F'))).toMatchObject({ diagnostics: [{ code: 'missing-extension-prop' }] });
});

test.each([
  ['set seed 1.5', 'seed must be a safe integer'],
  ['set generations 17', 'generations must be an integer from 0 to 16'],
  ['set rules ["F = FFFFFFFFFF"]\nset generations 6', 'expansion exceeds 100000 modules'],
  ['set rules ["F = F : -1"]', 'rule weight must be between 0 and 1'],
  ['set axiom "F]"', 'unmatched ]'],
])('rejects invalid geometry: %s', (prop, message) => {
  expect(evaluate(scene('set axiom F', 'set seed 1', prop))).toMatchObject({
    diagnostics: [{ code: 'invalid-geometry', message: '/geo/trace: ' + message }],
  });
});
