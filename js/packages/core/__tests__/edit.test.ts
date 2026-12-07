import {
  applySceneCommand, compileScene, evaluateFrame, type ExtensionContextDefinition, type ExtensionNodeType, fromStorageGraph, type Result, type StorageGraph, toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const stored = (text: string) => toStorageGraph(value(compileScene({ path: 'edit.vim3d', text })));
const object = (graph: StorageGraph, path: string) =>
  value(evaluateFrame(value(fromStorageGraph(graph)), 0)).objects.find(o => o.path === path);
const run = (graph: StorageGraph, line: string, selection?: string) => value(applySceneCommand(graph, line, selection));

test('keeps the authored view camera after editing and follows camera renames', () => {
  const graph = stored('add camera\nname hero\nview camera hero\nadd cube');
  const moved = run(graph, 'm 1 0 0', '/obj/geo1');
  expect(value(fromStorageGraph(moved.graph)).view?.camera).toBe('/obj/hero');
  const renamed = run(moved.graph, 'name shot', '/obj/hero');
  expect(value(fromStorageGraph(renamed.graph)).view?.camera).toBe('/obj/shot');
  expect(value(fromStorageGraph(graph)).view?.camera).toBe('/obj/hero');
});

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

test('renames carry readers, ranges and geometry wires; copies keep wires; deletes refuse readers', () => {
  const graph = stored([
    'add geo', 'node /geo/box geo:box', 'connect /geo/box/geometry /obj/geo1/geometry',
    's /obj/geo1', 'translate 9 0 0', 'range /obj/geo1/tx 0 4',
    'add null', 'expr /obj/null1/ty "ch(\'/obj/geo1/tx\')"',
  ].join('\n'));
  const named = run(graph, 'name crate', '/obj/geo1');
  expect(object(named.graph, '/obj/crate')?.worldMatrix[12]).toBe(4);
  expect(object(named.graph, '/obj/null1')?.worldMatrix[13]).toBe(4);
  const copied = run(named.graph, 'cp', '/obj/crate');
  expect(object(copied.graph, copied.selection!)?.worldMatrix[12]).toBe(4);
  expect(object(copied.graph, copied.selection!)?.proceduralGeometry).toBeDefined();
  expect(applySceneCommand(copied.graph, 'delete', '/obj/crate')).toEqual({ diagnostics: [
    expect.objectContaining({ code: 'object-in-use', message: expect.stringContaining('/obj/null1') })] });
  const removed = run(copied.graph, 'delete', copied.selection);
  expect(object(removed.graph, copied.selection!)).toBeUndefined();
  const free = run(run(removed.graph, 'delete', '/obj/null1').graph, 'delete', '/obj/crate');
  expect(object(free.graph, '/obj/crate')).toBeUndefined();
});

test('copies rewrite self-reading path positions; extension readers follow renames and block deletes', () => {
  const rail = ['begin', '0 0 0', '2 0 0', 'end', 'name Rail', 'add camera', 'name Tour', 'translate 1 0 0'];
  const follow = stored([...rail, 'camera follow /obj/Tour Rail "ch(\'/obj/Tour/tx\')" 0 0 0'].join('\n'));
  const copied = run(follow, 'cp', '/obj/Tour');
  expect(object(copied.graph, copied.selection!)?.worldMatrix[12]).toBeCloseTo(object(follow, '/obj/Tour')!.worldMatrix[12]);
  const meter: ExtensionNodeType = { type: 'rig:meter', props: [], inputs: [{ name: 'level', type: 'number' }],
    outputs: [{ name: 'value', type: 'number' }], evaluate: ({ inputs }) => ({ value: Number(inputs.level ?? 0) }) };
  const options = { contexts: [{ name: 'rig', stage: 'evaluate', nodeTypes: [meter] } satisfies ExtensionContextDefinition] };
  const text = ['add null', 'translate 2 0 0', 'node /rig/meter rig:meter', 'connect /obj/null1/tx /rig/meter/level'].join('\n');
  const graph = toStorageGraph(value(compileScene({ path: 'edit.vim3d', text }, options)));
  const named = value(applySceneCommand(graph, 'name pivot', '/obj/null1', options));
  expect(named.selection).toBe('/obj/pivot');
  const meterValue = value(evaluateFrame(value(fromStorageGraph(named.graph, options)), 0)).contexts.rig
    .find(node => node.path === '/rig/meter')?.outputs.value;
  expect(meterValue).toBe(2);
  expect(applySceneCommand(named.graph, 'delete', '/obj/pivot', options)).toEqual({ diagnostics: [
    expect.objectContaining({ code: 'object-in-use', message: expect.stringContaining('/rig/meter') })] });
});
