import {
  compileScene, createContextRegistry, evaluateFrame, fromStorageGraph, serializeStorageGraph, toStorageGraph,
  type ContextValue, type ExtensionContextDefinition, type ExtensionNodeType, type GraphPortType, type Result,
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
const props = (pairs: Record<string, unknown>) => Object.entries(pairs).map(([name, value]) => ({ name, value }));
const boundary = (name: string, dataType = 'number', output = false) => ({
  name, type: output ? 'core:graphOutput' : 'core:graphInput', props: props({ portName: name, dataType }),
});
const edge = (node: string, port: string, to: string, input: string) => ({ src: { node, port }, dst: { node: to, port: input } });
const attribute = (name: string, dataType: string, fallback?: unknown) => ({
  ...boundary(name, dataType), props: props({ portName: name, dataType, ...(fallback !== undefined && { default: fallback }) }),
});
const geometry = (scene: ReturnType<typeof evaluateFrame>) =>
  value(scene).contexts.geo.find(entry => entry.path === '/geo/copy').outputs.geometry;
const copies = (result: ContextValue) =>
  (result as { geometries: { geometry: ContextValue; translate: number[]; rotate?: number[] }[] }).geometries;

test.each([[points], [{ points }], [{ samples: points }]])('copies one wired immutable descriptor at the authored points: %j', samples => {
  const scene = value(compile(box, node, 'set seed 42', set('points', samples), wire));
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
    expect(Object.isFrozen(entry.geometry)).toBe(true);
  }
});

const graph = {
  nodes: [
    boundary('index'), boundary('seed'), boundary('count'), boundary('position', 'object'),
    boundary('geometry', 'object', true),
    { name: 'box', type: 'geo:box' }, { name: 'fixed', type: 'geo:transform' },
    { name: 'variable', type: 'geo:transform' }, { name: 'all', type: 'geo:merge' },
  ],
  edges: [
    edge('count', 'value', 'fixed', 'tz'), edge('box', 'geometry', 'fixed', 'geometry'),
    edge('fixed', 'geometry', 'variable', 'geometry'),
    edge('index', 'value', 'variable', 'tx'), edge('seed', 'value', 'variable', 'ty'),
    edge('variable', 'geometry', 'all', 'a'), edge('position', 'value', 'all', 'b'),
    edge('all', 'geometry', 'geometry', 'value'),
  ],
};

test('stamps deterministic uint32 seeds, index, position and count, reusing the static subgraph', () => {
  const make = (seed: number) => value(compile(node, set('seed', seed), set('points', points), set('graph', graph)));
  const scene = make(42);
  const result = geometry(evaluateFrame(scene, 5));
  expect(geometry(evaluateFrame(scene, 0))).toEqual(result);
  const staticBox = { kind: 'transform', geometry: { primitive: 'box', args: [1, 1, 1] },
    translate: [0, 0, points.length], scale: [1, 1, 1] };
  const stamped = copies(result).map(item => (item.geometry as { geometries: [{ geometry: ContextValue; translate: number[] }, ContextValue] }).geometries);
  const ordinary = (other: ContextValue) => copies(other).map(item => (item.geometry as typeof item.geometry & {
    geometries: [{ translate: number[] }];
  }).geometries[0].translate[1]);
  const seeds = ordinary(result);
  const adjacent = ordinary(geometry(evaluateFrame(make(43), 0)));
  expect(seeds).toEqual([388445122, 258243101, 2585076559]);
  expect(adjacent).not.toEqual(seeds);
  expect(seeds[1]).not.toBe(adjacent[0]);
  const positiveHigh = ordinary(geometry(evaluateFrame(make(42 + 2 ** 32), 0)));
  const negativeHigh = ordinary(geometry(evaluateFrame(make(42 - 2 ** 32), 0)));
  expect(new Set([seeds[0], positiveHigh[0], negativeHigh[0]]).size).toBe(3);
  for (const [index, [dynamic, position]] of stamped.entries()) {
    expect(dynamic.translate[0]).toBe(index);
    expect(position).toEqual(points[index]);
    expect(dynamic.geometry).toEqual(staticBox);
    expect(dynamic.geometry).toBe(stamped[0][0].geometry);
  }
  expect(Object.isFrozen(stamped[0][0].geometry)).toBe(true);
  expect(stamped[0][0]).not.toBe(stamped[1][0]);

  const storage = JSON.parse(serializeStorageGraph(toStorageGraph(scene)));
  expect(geometry(evaluateFrame(value(fromStorageGraph(storage)), 0))).toEqual(result);
});

const customGraph = {
  nodes: [
    boundary('index'), boundary('seed'), boundary('geometry', 'object', true),
    { name: 'shell', type: 'custom:shell', props: props({ width: 3 }) },
    { name: 'building', type: 'custom:building' },
  ],
  edges: [
    edge('index', 'value', 'building', 'index'), edge('seed', 'value', 'building', 'seed'),
    edge('shell', 'geometry', 'building', 'shell'), edge('building', 'geometry', 'geometry', 'value'),
  ],
};
const customShell = (evaluate: ExtensionNodeType['evaluate']): ExtensionNodeType => ({
  type: 'custom:shell', inputs: [], outputs: [{ name: 'geometry', type: 'object' }],
  props: [{ name: 'width', type: 'number', required: true }], evaluate,
});
const customBuilding = (evaluate: ExtensionNodeType['evaluate']): ExtensionNodeType => ({
  type: 'custom:building',
  inputs: [{ name: 'index', type: 'number' }, { name: 'seed', type: 'number' }, { name: 'shell', type: 'object' }],
  outputs: [{ name: 'geometry', type: 'object' }], props: [], evaluate,
});
const geoExtensions = (...nodeTypes: ExtensionNodeType[]): ExtensionContextDefinition[] => [
  { name: 'geo', stage: 'geo', nodeTypes },
];
const compileCustom = (contexts: ExtensionContextDefinition[], ...lines: string[]) => value(compileScene({
  path: 'custom-copy.vim3d', text: [...lines, 'set seed 42', set('points', points)].join('\n'),
}, { contexts }));

test('registered geometry nodes receive per-point stamps and share normalized static outputs', () => {
  const descriptor = { primitive: 'box', args: [3, 1, 1] };
  const shell = jest.fn(() => ({ geometry: descriptor }));
  const building = jest.fn<ReturnType<ExtensionNodeType['evaluate']>, Parameters<ExtensionNodeType['evaluate']>>(
    ({ inputs }) => ({ geometry: {
      kind: 'transform', geometry: inputs.shell, translate: [inputs.index, inputs.seed, 0], scale: [1, 1, 1],
    } }),
  );
  const contexts = geoExtensions(customShell(shell), customBuilding(building));
  const scene = compileCustom(contexts, node, set('graph', customGraph));
  const result = geometry(evaluateFrame(scene, 0));
  expect(shell).toHaveBeenCalledTimes(1);
  expect(building).toHaveBeenCalledTimes(points.length);
  const seeds = [388445122, 258243101, 2585076559];
  const shared = building.mock.calls[0][0].inputs.shell;
  for (const [index, [{ inputs }]] of building.mock.calls.entries()) {
    expect(inputs).toEqual({ shell: descriptor, index, seed: seeds[index] });
    expect(inputs.shell).toBe(shared);
    expect(copies(result)[index].geometry).toMatchObject({ geometry: descriptor, translate: [index, seeds[index], 0] });
    expect((copies(result)[index].geometry as { geometry: ContextValue }).geometry).toBe(shared);
  }
  expect(Object.isFrozen(shared)).toBe(true);
  expect(Object.isFrozen(descriptor)).toBe(false);
  const stored = JSON.parse(serializeStorageGraph(toStorageGraph(scene)));
  expect(geometry(evaluateFrame(value(fromStorageGraph(stored, { contexts })), 0))).toEqual(result);
});

test('copy graph plans are isolated by registry even for the same wired graph object', () => {
  const sharedGraph = Object.freeze({ ...customGraph });
  const graphNode: ExtensionNodeType = {
    type: 'custom:graph', inputs: [], props: [], outputs: [{ name: 'graph', type: 'object' }],
    evaluate: () => ({ graph: sharedGraph }),
  };
  const scene = (primitive: string) => compileCustom(geoExtensions(
    graphNode, customShell(() => ({ geometry: { primitive: 'box', args: [1, 1, 1] } })),
    customBuilding(() => ({ geometry: { primitive, args: [1, 1, 1] } })),
  ), 'node /geo/template custom:graph', node, 'connect /geo/template/graph /geo/copy/graph');
  const first = evaluateFrame(scene('box'), 0);
  const second = evaluateFrame(scene('sphere'), 0);
  const wireValue = (frame: typeof first) => value(frame).contexts.geo.find(entry => entry.path === '/geo/template').outputs.graph;
  expect(wireValue(first)).toBe(wireValue(second));
  expect(copies(geometry(first))[0].geometry).toMatchObject({ primitive: 'box' });
  expect(copies(geometry(second))[0].geometry).toMatchObject({ primitive: 'sphere' });
});

test('reports host geometry callback errors both standalone and inside a copy graph', () => {
  const throws = customShell(() => { throw new Error('geometry callback failed'); });
  const contexts = geoExtensions(throws, customBuilding(() => undefined));
  const standalone = value(compileScene({
    path: 'host.vim3d', text: 'node /geo/shell custom:shell\nset width 3',
  }, { contexts }));
  const copied = compileCustom(contexts, node, set('graph', customGraph));
  expect(evaluateFrame(standalone, 0)).toMatchObject({
    diagnostics: [{ code: 'plugin-error', message: '/geo/shell: geometry callback failed' }],
  });
  expect(evaluateFrame(copied, 0)).toMatchObject({
    diagnostics: [{ code: 'plugin-error', message: '/geo/copy: geometry callback failed' }],
  });
});

test('caches copied geometry without freezing the host result', () => {
  const returned = { geometry: { primitive: 'box', args: [3, 1, 1] } };
  const evaluate = jest.fn(() => returned);
  const scene = value(compileScene({
    path: 'host.vim3d', text: 'node /geo/shell custom:shell\nset width 3',
  }, { contexts: geoExtensions(customShell(evaluate)) }));
  const first = value(evaluateFrame(scene, 0)).contexts.geo[0].outputs;
  expect(first).toEqual(returned);
  expect(Object.isFrozen(first.geometry)).toBe(true);
  expect(Object.isFrozen(returned)).toBe(false);
  expect(Object.isFrozen(returned.geometry)).toBe(false);
  returned.geometry.args[0] = 9;
  const second = value(evaluateFrame(scene, 1)).contexts.geo[0].outputs;
  expect(evaluate).toHaveBeenCalledTimes(1);
  expect(second).toBe(first);
  expect(second.geometry).toEqual({ primitive: 'box', args: [3, 1, 1] });
});

test('rejects cyclic host geometry through the output diagnostic', () => {
  const cyclic: Record<string, ContextValue> = {};
  cyclic.self = cyclic;
  const scene = value(compileScene({
    path: 'host.vim3d', text: 'node /geo/shell custom:shell\nset width 3',
  }, { contexts: geoExtensions(customShell(() => ({ geometry: cyclic }))) }));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-extension-output', message: 'Expected object output at /geo/shell/geometry' }],
  });
});

test('allows host nodes with no outputs to return void inside a copy graph', () => {
  const evaluate = jest.fn(() => undefined);
  const context = geoExtensions({ type: 'custom:check', inputs: [], outputs: [], props: [], evaluate });
  const template = { ...graph, nodes: [...graph.nodes, { name: 'check', type: 'custom:check' }] };
  const output = geometry(evaluateFrame(compileCustom(context, node, set('graph', template)), 0));
  expect(copies(output)).toHaveLength(points.length);
  expect(evaluate).toHaveBeenCalledTimes(1);
});

test.each([
  [props({ width: 3, unknown: true }), 'invalid prop unknown'],
  [props({ width: 'wide' }), 'invalid prop width'],
  [[], 'missing required prop width'],
])('validates custom node properties: %j', (shellProps, message) => {
  const evaluate = jest.fn(() => ({ geometry: { primitive: 'box' } }));
  const template = { ...customGraph, nodes: customGraph.nodes.map(step =>
    step.name === 'shell' ? { ...step, props: shellProps } : step) };
  const scene = compileCustom(geoExtensions(customShell(evaluate), customBuilding(evaluate)), node, set('graph', template));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-copy-graph', message: expect.stringContaining(message) }],
  });
  expect(evaluate).not.toHaveBeenCalled();
});

test.each([
  [{ geometry: 1 }, 'invalid geometry output'],
  [{ geometry: { primitive: 'box' }, extra: true }, 'undeclared extra output'],
  [{ geometry: { args: [NaN] } }, 'outputs must contain only finite JSON values'],
])('validates custom node outputs: %j', (outputs, message) => {
  const scene = compileCustom(geoExtensions(customShell(() => outputs), customBuilding(() => undefined)), node, set('graph', customGraph));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-copy', message: expect.stringContaining(message) }],
  });
});

test('a registered node in a later stage is not visible to a copy graph', () => {
  const scene = compileCustom([{ name: 'custom', stage: 'evaluate', nodeTypes: [
    customShell(() => ({ geometry: { primitive: 'box' } })),
    customBuilding(() => ({ geometry: { primitive: 'box' } })),
  ] }], node, set('graph', customGraph));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'invalid-copy-graph', message: expect.stringContaining('unknown geometry node type custom:shell') }],
  });
});

const attributeTemplate = (input = attribute('floors', 'number', 2)) => ({
  nodes: [input, { name: 'box', type: 'geo:box' }, { name: 'scaled', type: 'geo:transform' },
    boundary('geometry', 'object', true)],
  edges: [edge('floors', 'value', 'scaled', 'sy'), edge('box', 'geometry', 'scaled', 'geometry'),
    edge('scaled', 'geometry', 'geometry', 'value')],
});

test('stamps floors from sample fields, then attributes, then defaults', () => {
  const samples = [
    { position: [0, 0, 0], floors: 3, attributes: { floors: 9 } },
    { position: [5, 0, 0], attributes: { floors: 4 } },
    [10, 0, 0],
  ];
  const scene = value(compile(node, 'set seed 42', set('points', samples), set('graph', attributeTemplate())));
  const result = copies(geometry(evaluateFrame(scene, 0)));
  expect(result.map(({ geometry }) => (geometry as { scale: number[] }).scale)).toEqual([[1, 3, 1], [1, 4, 1], [1, 2, 1]]);
  const stored = JSON.parse(serializeStorageGraph(toStorageGraph(scene)));
  expect(copies(geometry(evaluateFrame(value(fromStorageGraph(stored)), 0)))).toEqual(result);
});

test('custom attributes drive host nodes per point without recomputing static dependencies', () => {
  const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const fields: [name: string, type: GraphPortType, fallback: ContextValue][] = [
    ['floors', 'number', 2], ['style', 'string', ''], ['lit', 'boolean', false],
    ['details', 'object', { trim: ['wood'] }], ['axis', 'vector3', [0, 1, 0]], ['frame', 'matrix4', matrix],
  ];
  const shell = jest.fn(() => ({ geometry: { primitive: 'box', args: [3, 1, 1] } }));
  const build = jest.fn<ReturnType<ExtensionNodeType['evaluate']>, Parameters<ExtensionNodeType['evaluate']>>(
    ({ inputs }) => ({ geometry: {
      kind: 'transform', geometry: inputs.shell, scale: [1, inputs.floors, 1], translate: [0, 0, 0],
    } }),
  );
  const building = customBuilding(build);
  const contexts = geoExtensions(customShell(shell), {
    ...building, inputs: [{ name: 'shell', type: 'object' }, ...fields.map(([name, type]) => ({ name, type }))],
  });
  const template = {
    nodes: [...customGraph.nodes.filter(({ name }) => name !== 'index' && name !== 'seed'),
      ...fields.map(([name, type, fallback]) => attribute(name, type, fallback))],
    edges: [...customGraph.edges.filter(({ src }) => src.node !== 'index' && src.node !== 'seed'),
      ...fields.map(([name]) => edge(name, 'value', 'building', name))],
  };
  const direct = { floors: 6, style: 'brick', lit: true, details: { trim: ['stone'] }, axis: [0, 0, 1], frame: matrix };
  const nested = { ...direct, floors: 1, style: 'plaster' };
  const samples = [{ position: points[0], ...direct }, { position: points[1], attributes: nested }, points[2]];
  const scene = value(compileScene({ path: 'attributes.vim3d', text: [
    node, 'set seed 42', set('points', { samples }), set('graph', template),
  ].join('\n') }, { contexts }));
  expect(copies(geometry(evaluateFrame(scene, 0)))).toHaveLength(3);
  expect(shell).toHaveBeenCalledTimes(1);
  expect(build).toHaveBeenCalledTimes(3);
  const seen = build.mock.calls.map(([ctx]) => ctx.inputs);
  expect(seen[0]).toMatchObject(direct);
  expect(seen[1]).toMatchObject(nested);
  expect(seen[2]).toMatchObject({ floors: 2, style: '', lit: false, details: { trim: ['wood'] }, axis: [0, 1, 0], frame: matrix });
  for (const inputs of seen) {
    expect(inputs.shell).toBe(seen[0].shell);
    expect(Object.isFrozen(inputs.details)).toBe(true);
    expect(Object.isFrozen((inputs.details as { trim: string[] }).trim)).toBe(true);
    expect(Object.isFrozen(inputs.axis)).toBe(true);
    expect(Object.isFrozen(inputs.frame)).toBe(true);
  }
});

test.each([
  [attributeTemplate(attribute('floors', 'number')), [points[0]], 'invalid-copy', 'point 0: missing attribute floors'],
  [attributeTemplate(), [{ position: points[0], floors: '3', attributes: { floors: 4 } }], 'invalid-copy', 'point 0: invalid attribute floors'],
  [attributeTemplate(attribute('floors', 'number', false)), [], 'invalid-copy-graph', 'invalid default for attribute floors'],
  [attributeTemplate(attribute('floors', 'bogus')), [], 'invalid-copy-graph', 'valid portName and dataType'],
  [attributeTemplate({ ...attribute('a/b', 'number'), name: 'floors' }), [], 'invalid-copy-graph', 'valid portName and dataType'],
  [{ ...attributeTemplate(), nodes: [...attributeTemplate().nodes, { ...attribute('floors', 'number'), name: 'duplicate' }] },
    [], 'invalid-copy-graph', 'duplicate attribute input floors'],
])('rejects invalid attribute or boundary declarations %#', (template, samples, code, message) => {
  const scene = value(compile(node, 'set seed 42', set('points', samples), set('graph', template)));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code, message: expect.stringContaining(message) }] });
});

test('rejects non-finite and cyclic attributes passed directly to the evaluator', () => {
  const evaluate = createContextRegistry().get('geo').nodeTypes.find(type => type.type === 'geo:copy').evaluate;
  const cycle: Record<string, ContextValue> = {};
  cycle.self = cycle;
  for (const data of [{ width: Infinity }, cycle]) {
    const template = attributeTemplate(attribute('floors', 'object'));
    const graph = { ...template, edges: template.edges.slice(1) };
    expect(() => evaluate({
      path: '/geo/copy', frame: 0, time: 0, fps: 24, inputs: { points: [{ position: points[0], floors: data }] },
      props: { graph: graph as ContextValue, seed: 42, orient: 'full' },
    })).toThrow('point 0: invalid attribute floors');
  }
});

test('accepts graph and point wrappers from object wires', () => {
  const scene = value(compile(
    'node /geo/ground geo:heightfield', 'set grid {"columns":2,"rows":2,"origin":[0,0],"spacing":[1,1],"heights":[0,0,0,0]}',
    'node /geo/samples geo:drape', set('feature', { kind: 'point', position: [0, 0, 0], points }),
    'node /geo/recipe geo:drape', set('feature', { kind: 'point', position: [0, 0, 0], ...graph }),
    'connect /geo/ground/heightfield /geo/samples/heightfield', 'connect /geo/ground/heightfield /geo/recipe/heightfield',
    node, 'set seed 9', 'connect /geo/samples/feature /geo/copy/points', 'connect /geo/recipe/feature /geo/copy/graph',
  ));
  expect(copies(geometry(evaluateFrame(scene, 0))).map(item => item.translate)).toEqual(points);
});

test.each(['full', 'horizontal', 'none'])('applies scale and the %s orientation mode', orient => {
  const samples = [{ position: [1, 2, 3], tangent: [0, 1, 1], side: [-1, 0, 0], scale: 2 }];
  const scene = value(compile(box, node, 'set seed -1', set('orient', orient), set('points', samples), wire));
  const [item] = copies(geometry(evaluateFrame(scene, 0)));
  expect(item).toMatchObject({ translate: [1, 2, 3], scale: [2, 2, 2] });
  if (orient === 'full') expect(item.rotate).toEqual([-45, -90, 0]);
  if (orient === 'horizontal') expect(item.rotate).toEqual([0, -90, 0]);
  if (orient === 'none') expect(item.rotate).toBeUndefined();
});

test('allows an empty set of samples', () => {
  const scene = value(compile(box, node, 'set seed 0', 'set points []', wire));
  expect(geometry(evaluateFrame(scene, 0))).toEqual({ kind: 'merge', geometries: [] });
});

test('requires an explicit seed at compile time', () => {
  expect(compile(box, node, 'set points []', wire)).toMatchObject({
    diagnostics: [{ code: 'missing-extension-prop', message: 'Missing required prop: /geo/copy/seed' }],
  });
});

test.each([
  [['set seed 1.5', 'set points []', wire], 'seed must be a safe integer'],
  [['set seed 9007199254740992', 'set points []', wire], 'seed must be a safe integer'],
  [['set seed 1', wire], 'points must be an array'],
  [['set seed 1', 'set points []'], 'expected exactly one of geometry or graph'],
  [['set seed 1', 'set points []', wire, set('graph', graph)], 'expected exactly one of geometry or graph'],
  [['set seed 1', 'set orient unknown', 'set points []', wire], 'orient must be'],
  [['set seed 1', 'set points [[1,2]]', wire], 'point must be a finite XYZ vector'],
  [['set seed 1', 'set points [{"position":[0,0,0],"tangent":[1,0,0],"side":[2,0,0]}]', wire], 'degenerate frame'],
  [['set seed 1', 'set points [{"position":[0,0,0],"tangent":[0,0,0]}]', wire], 'degenerate frame'],
  [['set seed 1', 'set points []', 'set graph {"nodes":[],"edges":[]}'], 'connected object geometry output'],
  [['set seed 1', 'set points []', set('graph', { ...graph, edges: [...graph.edges, edge('seed', 'value', 'all', 'b')] })], 'invalid or duplicate wire'],
  [['set seed 1', 'set points []', set('graph', { ...graph, nodes: [...graph.nodes, { name: 'inner', type: 'geo:copy' }] })], 'nested geo:copy'],
  [['set seed 1', 'set points []', set('graph', { ...graph, edges: [
    ...graph.edges.filter(wire => wire.dst.node !== 'fixed' || wire.dst.port !== 'geometry'), edge('all', 'geometry', 'fixed', 'geometry'),
  ] })], 'Dependency cycle'],
])('reports invalid copy inputs: %j', (lines, message) => {
  const scene = value(compile(box, node, ...lines));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ message: expect.stringContaining(message) }] });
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
