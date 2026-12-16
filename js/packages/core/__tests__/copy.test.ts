import { evaluate as evaluateGraph, type NodeDefinitionWithImpl } from '@fbp/evaluator';
import type { Graph, Node } from '@fbp/spec';

import {
  compileScene,   type ContextValue, type ContextValues, createContextRegistry, evaluateFrame, fromStorageGraph, type Result,
  serializeStorageGraph, toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => compileScene({ path: 'copy.vim3d', text: lines.join('\n') });
const node = 'node /geo/copy geo:copy';
const box = 'node /geo/box geo:box';
const wire = 'connect /geo/box/geometry /geo/copy/geometry';
const points = [[1, 2, 3], [4, 5, 6], [-5, 2, 1]];
const set = (key: string, data: unknown) => 'set ' + key + ' ' + JSON.stringify(data);
const geometry = (scene: ReturnType<typeof evaluateFrame>) =>
  value(scene).contexts.geo.find(entry => entry.path === '/geo/copy').outputs.geometry;
const copies = (result: ContextValue) =>
  (result as { geometries: { geometry: ContextValue; translate: number[]; rotate?: number[] }[] }).geometries;

test.each([[points], [{ points }], [{ samples: points }]])('copies one wired immutable descriptor at the authored points: %j', samples => {
  const scene = value(compile(box, node, set('points', samples), wire));
  const frame = evaluateFrame(scene, 0);
  const output = geometry(frame);
  const template = value(frame).contexts.geo.find(entry => entry.path === '/geo/box').outputs.geometry;
  expect(output).toEqual({ kind: 'merge', geometries: points.map(translate => ({
    kind: 'transform', geometry: template, translate, scale: [1, 1, 1],
  })) });
  expect(Object.isFrozen(output)).toBe(true);
  expect(Object.isFrozen(copies(output))).toBe(true);
  for (const entry of copies(output)) {
    expect(entry.geometry).toBe(template);
    expect(Object.isFrozen(entry)).toBe(true);
    expect(Object.isFrozen(entry.translate)).toBe(true);
  }
  const stored = JSON.parse(serializeStorageGraph(toStorageGraph(scene)));
  expect(geometry(evaluateFrame(value(fromStorageGraph(stored)), 0))).toEqual(output);
});

const geoNodes = createContextRegistry().get('geo').nodeTypes;
const geoNode = (type: string, props: ContextValues = {}) => (inputs: ContextValues) =>
  geoNodes.find(entry => entry.type === type).evaluate({ path: '/geo/' + type, frame: 0, time: 0, fps: 24, inputs, props });
const definition = (name: string, inputs: string[], props: string[], impl: NodeDefinitionWithImpl['impl']): NodeDefinitionWithImpl => ({
  context: 'geo', category: 'geo', name, inputs: inputs.map(name => ({ name })), outputs: [{ name: 'geometry' }],
  props: props.map(name => ({ name })), impl,
});
const definitions: NodeDefinitionWithImpl[] = [
  definition('value', [], ['value'], (_inputs, props) => ({ geometry: props.value })),
  definition('box', [], [], () => geoNode('geo:box', { width: 1, height: 1, depth: 1 })({})),
  definition('transform', ['geometry', 'sy'], [], inputs => geoNode('geo:transform')(inputs)),
  definition('place', ['geometry', 'point'], ['orient'], (inputs, props) => geoNode('geo:place', props)(inputs)),
  definition('merge', ['items'], [], inputs => geoNode('geo:merge')(inputs)),
];
const fbpNode = (name: string, type: string, props: Record<string, unknown> = {}): Node =>
  ({ name, type, props: Object.entries(props).map(([name, value]) => ({ name, value })) });
const edge = (node: string, port: string, to: string, input: string) => ({ src: { node, port }, dst: { node: to, port: input } });

/** geo:copy written out as the pattern it is a shortcut for: core:forEach(items = points) ending in geo:place, then geo:merge. */
function stamp(samples: unknown, orient: string, inner: { nodes: Node[]; edges: Graph['edges']; geometry: string }): Graph {
  return {
    name: 'copy', context: 'geo',
    nodes: [
      fbpNode('points', 'geo:value', { value: { literal: samples } }),
      fbpNode('box', 'geo:box'),
      { name: 'each', type: 'core:forEach', nodes: [
        fbpNode('item', 'core:graphInput', { portName: 'item' }),
        fbpNode('geometry', 'core:graphInput', { portName: 'geometry' }),
        ...inner.nodes,
        fbpNode('place', 'geo:place', { orient }),
        fbpNode('placed', 'core:graphOutput', { portName: 'placed' }),
      ], edges: [
        ...inner.edges,
        edge(inner.geometry, inner.geometry === 'geometry' ? 'value' : 'geometry', 'place', 'geometry'),
        edge('item', 'value', 'place', 'point'),
        edge('place', 'geometry', 'placed', 'value'),
      ] },
      fbpNode('merge', 'geo:merge'),
    ],
    edges: [
      edge('points', 'geometry', 'each', 'items'), edge('box', 'geometry', 'each', 'geometry'),
      edge('each', 'placed', 'merge', 'items'),
    ],
  };
}
const run = (graph: Graph) => evaluateGraph(graph as never, { definitions, outputNode: 'merge', outputPort: 'geometry' });

test.each(['full', 'horizontal', 'none'])('equals core:forEach + geo:place + geo:merge in @fbp/evaluator (%s)', async orient => {
  const samples = { samples: [
    { position: [1, 2, 3], tangent: [0, 1, 1], side: [-1, 0, 0], scale: 2 },
    { position: [4, 0, 0], tangent: [1, 0, 0] }, [-5, 2, 1],
  ] };
  const scene = value(compile(box, node, set('orient', orient), set('points', samples), wire));
  const expanded = await run(stamp(samples.samples, orient, { nodes: [], edges: [], geometry: 'geometry' }));
  expect(geometry(evaluateFrame(scene, 0))).toEqual(expanded);
});

test('per-point attributes drive the stamped geometry through core:forEach parameters', async () => {
  const samples = [{ position: [0, 0, 0], floors: 3 }, { position: [5, 0, 0], attributes: { floors: 4 } }, [10, 0, 0]];
  const result = await run(stamp(samples, 'full', {
    nodes: [fbpNode('floors', 'core:graphProp', { propName: 'floors', dataType: 'number', default: 2 }),
      fbpNode('tall', 'geo:transform', { sy: { ref: './floors' } })],
    edges: [edge('geometry', 'value', 'tall', 'geometry')],
    geometry: 'tall',
  })) as { geometries: { translate: number[]; geometry: { scale: number[] } }[] };
  expect(result.geometries.map(item => [item.translate, item.geometry.scale[1]])).toEqual([
    [[0, 0, 0], 3], [[5, 0, 0], 4], [[10, 0, 0], 2],
  ]);
});

test('accepts point wrappers from object wires', () => {
  const scene = value(compile(
    box, 'node /geo/ground geo:heightfield', 'set grid {"columns":2,"rows":2,"origin":[0,0],"spacing":[1,1],"heights":[0,0,0,0]}',
    'node /geo/samples geo:drape', set('feature', { kind: 'point', position: [0, 0, 0], points }),
    'connect /geo/ground/heightfield /geo/samples/heightfield',
    node, 'connect /geo/samples/feature /geo/copy/points', wire,
  ));
  expect(copies(geometry(evaluateFrame(scene, 0))).map(item => item.translate)).toEqual(points);
});

test.each(['full', 'horizontal', 'none'])('applies scale and the %s orientation mode', orient => {
  const samples = [{ position: [1, 2, 3], tangent: [0, 1, 1], side: [-1, 0, 0], scale: 2 }];
  const scene = value(compile(box, node, set('orient', orient), set('points', samples), wire));
  const [item] = copies(geometry(evaluateFrame(scene, 0)));
  expect(item).toMatchObject({ translate: [1, 2, 3], scale: [2, 2, 2] });
  if (orient === 'full') expect(item.rotate).toEqual([-45, -90, 0]);
  if (orient === 'horizontal') expect(item.rotate).toEqual([0, -90, 0]);
  if (orient === 'none') expect(item.rotate).toBeUndefined();
});

test('allows an empty set of samples', () => {
  const scene = value(compile(box, node, 'set points []', wire));
  expect(geometry(evaluateFrame(scene, 0))).toEqual({ kind: 'merge', geometries: [] });
});

test.each(['set seed 1', 'set graph {"nodes":[],"edges":[]}'])('has no seed or graph prop: %s', line => {
  expect(compile(box, node, 'set points []', line, wire)).toMatchObject({
    diagnostics: [{ code: 'unknown-extension-prop' }],
  });
});

test.each([
  [['set points []'], 'geometry must be a descriptor object'],
  [[wire], 'points must be an array'],
  [['set orient unknown', 'set points []', wire], 'orient must be'],
  [['set instances many', 'set points []', wire], 'instances must be off or on'],
  [['set points [[1,2]]', wire], 'point 0: point must be a finite XYZ vector'],
  [['set points [{"position":[0,0,0],"tangent":[1,0,0],"side":[2,0,0]}]', wire], 'degenerate frame'],
  [['set points [[0,0,0],{"position":[0,0,0],"tangent":[0,0,0]}]', wire], 'point 1: degenerate frame'],
])('reports invalid copy inputs: %j', (lines, message) => {
  const scene = value(compile(box, node, ...lines));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code: 'invalid-copy', message: expect.stringContaining(message) }] });
});

test('with instances on, each mesh is there once with a matrix for each point', () => {
  const samples = [[1, 2, 3], { position: [4, 5, 6], scale: 2 }, { position: [0, 0, 0], tangent: [0, 0, -1], scale: [1, 2, 3] }];
  const frame = evaluateFrame(value(compile(box, node, set('points', samples), 'set instances on', wire)), 0);
  const template = value(frame).contexts.geo.find(entry => entry.path === '/geo/box').outputs.geometry;
  const output = geometry(frame) as unknown as { kind: string; geometries: { kind: string; geometry: unknown; matrices: number[] }[] };
  expect(output.geometries).toHaveLength(1);
  expect(output.geometries[0].geometry).toBe(template);
  expect(output.geometries[0].kind).toBe('instances');
  // Moved; moved and scaled; and turned so that +x is the tangent (a quarter turn about y), each axis scaled.
  expect(output.geometries[0].matrices.map(v => Math.round(v * 1e9) / 1e9 + 0)).toEqual([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1,
    2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 4, 5, 6, 1,
    0, 0, -1, 0, 0, 2, 0, 0, 3, 0, 0, 0, 0, 0, 0, 1,
  ]);
  // A merge of meshes is each of them at the same places; anything else is refused; no points, nothing.
  const merged = ['node /geo/a geo:box', 'node /geo/b geo:box', 'node /geo/both geo:merge', 'connect /geo/a/geometry /geo/both/a', 'connect /geo/b/geometry /geo/both/b',
    node, 'set instances on', 'connect /geo/both/geometry /geo/copy/geometry'];
  const two = geometry(evaluateFrame(value(compile(...merged, set('points', points))), 0)) as unknown as typeof output;
  expect(two.geometries.map(one => [one.kind, one.matrices.length])).toEqual([['instances', 48], ['instances', 48]]);
  expect(two.geometries[0].matrices).toBe(two.geometries[1].matrices);
  expect(geometry(evaluateFrame(value(compile(...merged, 'set points []')), 0))).toEqual({ kind: 'merge', geometries: [] });
  const nested = ['node /geo/inner geo:copy', set('points', [[0, 0, 0]]), 'connect /geo/box/geometry /geo/inner/geometry', node, 'set instances on', set('points', points),
    'connect /geo/inner/geometry /geo/copy/geometry'];
  expect(evaluateFrame(value(compile(box, ...nested)), 0)).toMatchObject({ diagnostics: [{ code: 'invalid-copy', message: expect.stringContaining('geometry must be a mesh or a merge of meshes') }] });
});

test('normalization shares plugin output branches but still rejects cycles', () => {
  const leaf = { array: [1, 2, 3] };
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  const scene = value(compileScene({ path: 'dag.vim3d', text: 'node /test/value test:value' }, { contexts: [{
    name: 'test', stage: 'evaluate', nodeTypes: [{
      type: 'test:value', inputs: [], props: [], outputs: [{ name: 'value', type: 'object' }],
      evaluate: ({ frame }) => ({ value: frame ? cyclic as ContextValue : { a: leaf, b: leaf } }),
    }],
  }] }));
  const output = value(evaluateFrame(scene, 0)).contexts.test[0].outputs.value as { a: object; b: object };
  expect(output.a).toBe(output.b);
  expect(output.a).not.toBe(leaf);
  expect(Object.isFrozen(output.a)).toBe(true);
  expect(Object.isFrozen(leaf)).toBe(false);
  expect(evaluateFrame(scene, 1)).toMatchObject({ diagnostics: [{ code: 'invalid-extension-output' }] });
});
