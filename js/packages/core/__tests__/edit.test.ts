import {
  applySceneCommand, compileScene, evaluateFrame, fromStorageGraph, type Result, type StorageGraph, toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const stored = (text: string) => toStorageGraph(value(compileScene({ path: 'edit.vim3d', text })));
const object = (graph: StorageGraph, path: string) =>
  value(evaluateFrame(value(fromStorageGraph(graph)), 0)).objects.find(o => o.path === path);
const run = (graph: StorageGraph, line: string, selection?: string) => value(applySceneCommand(graph, line, selection));

test('moves and rotates the selected object without changing the input graph', () => {
  const graph = stored('add cube\nname box\ntranslate 1 2 3');
  const before = JSON.stringify(graph);
  const moved = run(graph, 'm 1 0 0', '/obj/box');
  expect(moved.selection).toBe('/obj/box');
  expect(JSON.stringify(graph)).toBe(before);
  expect(object(moved.graph, '/obj/box')?.worldMatrix.slice(12, 15)).toEqual([2, 2, 3]);
  const turned = run(moved.graph, 'rotate 90 0 1 0', '/obj/box');
  expect(object(turned.graph, '/obj/box')?.worldMatrix[8]).toBeCloseTo(1);
  expect(object(graph, '/obj/box')?.worldMatrix.slice(12, 15)).toEqual([1, 2, 3]);
});

test('adds, names, copies, colours and deletes objects', () => {
  const graph = stored('add cube');
  const added = run(graph, 'add sphere');
  expect(added.selection).toBe('/obj/geo2');
  const named = run(added.graph, 'name ball', added.selection);
  expect(named.selection).toBe('/obj/ball');
  const copied = run(named.graph, 'cp', '/obj/ball');
  expect(copied.selection).toBe('/obj/geo2');
  const red = run(copied.graph, 'diffuse 1 0 0 1', copied.selection);
  expect(object(red.graph, '/obj/geo2')?.material?.diffuse).toEqual([1, 0, 0, 1]);
  const removed = run(red.graph, 'delete', '/obj/ball');
  expect(removed.selection).toBeUndefined();
  expect(object(removed.graph, '/obj/ball')).toBeUndefined();
  expect(object(removed.graph, '/obj/geo2')).toBeDefined();
});

test('selects nodes and reseeds context nodes', () => {
  const graph = stored('add cube\nnode /geo/lots geo:jitter\nset seed 3');
  expect(run(graph, 's /obj/geo1').selection).toBe('/obj/geo1');
  const reseeded = run(graph, 'set seed 4', '/geo/lots');
  expect(JSON.stringify(reseeded.graph)).toContain('"seed",4');
});

test('reports errors as diagnostics', () => {
  const graph = stored('add cube');
  const codes = (line: string, selection?: string) => {
    const result = applySceneCommand(graph, line, selection);
    return 'diagnostics' in result ? result.diagnostics.map(d => d.code) : [];
  };
  expect(codes('m 1 0 0')).toEqual(['missing-target']);
  expect(codes('frobnicate', '/obj/geo1')).toEqual(['unsupported-edit']);
  expect(codes('name geo1', '/obj/geo1')).toEqual([]);
  expect(codes('s /obj/nope')).toEqual(['missing-target']);
});
