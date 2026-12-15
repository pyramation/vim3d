import {
  BUILTIN_CONTEXTS, compileScene, createContextRegistry, evaluateFrame, fromStorageGraph, toStorageGraph,
  type CompileOptions, type ExtensionContextDefinition, type ExtensionNodeType, type Result,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function diagnostic<T>(result: Result<T>, code: string) {
  if (!('diagnostics' in result)) throw new Error('Expected ' + code);
  expect(result.diagnostics[0].code).toBe(code);
  return result.diagnostics[0];
}

const numberPort = (name: string) => ({ name, type: 'number' as const });
const lamp: ExtensionNodeType = {
  type: 'fixture:lamp',
  props: [{ name: 'label', type: 'string', required: true }, { name: 'config', type: 'object' }],
  inputs: [numberPort('level'), numberPort('bias'), { name: 'local', type: 'matrix4' },
    { name: 'world', type: 'matrix4' }, { name: 'object', type: 'object' }],
  outputs: [numberPort('value')],
  evaluate: ({ inputs }) => ({ value: Number(inputs.level ?? 0) + Number(inputs.bias ?? 0) }),
};

const rig: ExtensionContextDefinition = { name: 'rig', stage: 'evaluate', nodeTypes: [lamp] };
const out: ExtensionContextDefinition = {
  name: 'out', stage: 'output',
  nodeTypes: [{
    type: 'rop:device', props: [{ name: 'enabled', type: 'boolean', default: false }],
    inputs: [numberPort('level')], outputs: [{ name: 'sent', type: 'boolean' }],
    evaluate: ({ props, inputs, snapshot }) => ({
      sent: props.enabled === true &&
        snapshot.contexts.rig.find(node => node.path === '/rig/result').outputs.value === inputs.level &&
        Number(inputs.level) <= 2 && Object.isFrozen(snapshot),
    }),
  }],
};

const compile = (text: string, options: CompileOptions = { contexts: [rig, out] }) =>
  compileScene({ path: 'scene.vim3d', text }, options);

test('the registry includes built-ins and plugins by name, without modifying the built-ins', () => {
  expect(BUILTIN_CONTEXTS.map(context => context.name)).toEqual(['audio', 'ch', 'geo', 'img', 'obj', 'sim']);
  const registry = createContextRegistry([rig, out]);
  expect(registry.get('audio').nodeTypes.map(node => node.type)).toEqual([
    'audio:file', 'audio:mic', 'audio:fft', 'audio:envelope',
  ]);
  expect(registry.get('geo').nodeTypes.map(node => node.type)).toEqual([
    'source:tiles',
    'geo:sweep',
    'geo:box', 'geo:sphere', 'geo:gable', 'geo:hip', 'geo:baywindow', 'geo:transform', 'geo:merge', 'geo:difference', 'geo:openings',
    'geo:footprint', 'geo:extrude', 'geo:stack', 'geo:lsystem', 'geo:tube', 'geo:leaf', 'geo:flower', 'geo:fruit', 'geo:stamp', 'geo:plant', 'geo:mesh',
    'geo:terraform',
    'geo:heightfield', 'geo:height-sample', 'geo:drape', 'geo:projection-map', 'geo:project', 'geo:offset', 'geo:noise', 'geo:copy',
    'geo:place', 'geo:resample', 'geo:point-tint',
    'geo:jitter', 'geo:attribute-random', 'geo:attribute-set',
    'geo:point-filter',
  ]);
  expect(registry.get('sim').stage).toBe('reserved');
  expect(registry.get('rig').nodeTypes[0].type).toBe('fixture:lamp');
  expect(createContextRegistry().get('rig')).toBeUndefined();
});

test('a plugin can define geo:extrude without the built-in footprint requirement', () => {
  const scene = value(compile('node /fixture/extrude geo:extrude', {
    contexts: [{
      name: 'fixture', stage: 'evaluate',
      nodeTypes: [{
        type: 'geo:extrude', props: [], inputs: [], outputs: [numberPort('value')],
        evaluate: () => ({ value: 7 }),
      }],
    }],
  }));
  expect(value(evaluateFrame(scene, 0)).contexts.fixture[0].outputs).toEqual({ value: 7 });
});

test('live audio flows through channels and objects into rig nodes and guarded output', () => {
  const scene = value(compile([
    'node /audio/mic audio:mic', 'set gain 2', 'node /audio/fft audio:fft',
    'connect /audio/mic/signal /audio/fft/signal',
    'node /audio/env audio:envelope', 'connect /audio/mic/rms /audio/env/value',
    'add channel', 'name feature', 'expr /ch/feature "ch(\'/audio/env/value\') + ch(\'/audio/fft/bass\')"',
    'add null', 'name anchor', 'expr /obj/anchor/tx "ch(\'/ch/feature\')"',
    'node /out/device rop:device', 'set enabled true',
    'node /rig/result fixture:lamp', 'set label result',
    'expr /rig/result/level "ch(\'../source/value\') + ch(\'/ch/feature\')"',
    'node /rig/source fixture:lamp', 'set label "Source fixture"',
    'set /rig/source/config {"label": "A#B", "nested": [true, {"size": 3}]} # comment',
    'connect /obj/anchor/tx /rig/source/level',
    'connect /obj/anchor/worldMatrix /rig/source/world',
    'connect /obj/anchor/localMatrix /rig/source/local',
    'connect /obj/anchor/snapshot /rig/source/object',
    'connect /rig/result/value /out/device/level',
  ].join('\n')));
  const graphName = (path: string) => path.replaceAll('/', '%2F');
  expect(scene.graph.nodes.find(node => node.name === graphName('/rig/source'))).toMatchObject({
    type: 'fixture:lamp', context: 'rig', inputs: lamp.inputs, outputs: lamp.outputs,
    props: [{ name: 'config', type: 'object', value: { label: 'A#B', nested: [true, { size: 3 }] } },
      { name: 'label', type: 'string', value: 'Source fixture' }],
  });
  expect(scene.graph.edges.filter(edge => edge.dst.node === graphName('/rig/result'))).toEqual([
    { src: { node: graphName('/ch/feature/value'), port: 'value' }, dst: { node: graphName('/rig/result'), port: 'level' } },
    { src: { node: graphName('/rig/source'), port: 'value' }, dst: { node: graphName('/rig/result'), port: 'level' } },
  ]);
  const stored = toStorageGraph(scene);
  const rigScope = stored.nodes.find(node => node.name === 'rig');
  expect(rigScope.edges).toContainEqual(expect.objectContaining({
    src: { node: 'source', port: 'value' }, dst: expect.objectContaining({ node: 'result' }),
  }));
  expect(stored.edges).toContainEqual({
    src: { node: 'ch', port: 'feature/value' }, dst: { node: 'rig', port: 'ch/feature/value' },
  });
  expect(stored.edges).toContainEqual({
    src: { node: 'audio', port: 'fft/bass' }, dst: { node: 'ch', port: 'audio/fft/bass' },
  });
  const loaded = value(fromStorageGraph(stored, { contexts: [rig, out] }));
  expect(loaded).toEqual(scene);
  const spectrum = [1, 2];
  for (const [frame, rms, level, sent] of [[0, 0.25, 1.5, true], [1, 0.75, 3.5, false]] as const) {
    const snapshot = value(evaluateFrame(scene, frame, { audio: { mic: { rms: 0 }, '/audio/mic': { rms }, fft: { bass: 0.25, spectrum } } }));
    expect(evaluateFrame(loaded, frame, { audio: { mic: { rms: 0 }, '/audio/mic': { rms }, fft: { bass: 0.25, spectrum } } }))
      .toEqual({ value: snapshot });
    expect(snapshot.channels['/ch/feature/value']).toBe(level / 2);
    expect(snapshot.objects.find(object => object.path === '/obj/anchor').parameters.tx).toBe(level / 2);
    const [result, source] = snapshot.contexts.rig;
    expect([result.path, source.path]).toEqual(['/rig/result', '/rig/source']);
    expect(result.outputs.value).toBe(level);
    expect(source.inputs).toMatchObject({ level: level / 2, world: expect.any(Array), local: expect.any(Array),
      object: { path: '/obj/anchor' } });
    expect(snapshot.contexts.out[0].outputs.sent).toBe(sent);
    expect(Object.isFrozen(snapshot.contexts)).toBe(true);
    expect(Object.isFrozen(snapshot.contexts.rig)).toBe(true);
    expect(Object.isFrozen(source.props.config)).toBe(true);
    expect(Object.isFrozen(source.inputs.world)).toBe(true);
    expect(Object.isFrozen(snapshot.contexts.audio.find(node => node.path === '/audio/fft').outputs.spectrum)).toBe(true);
  }
  expect(Object.isFrozen(spectrum)).toBe(false);
});

test('geometry networks read channels and instantiate immutable descriptors on objects', () => {
  const scene = value(compile([
    'add geo', 'add channel', 'expr /ch/ch1 "$F + 2"',
    'node /geo/merge geo:merge', 'node /geo/transform geo:transform',
    'node /geo/box geo:box', 'set width 2', 'node /geo/sphere geo:sphere',
    'connect /geo/box/geometry /geo/transform/geometry',
    'expr /geo/transform/tx "ch(\'/ch/ch1\')"',
    'connect /geo/transform/geometry /geo/merge/a',
    'connect /geo/sphere/geometry /geo/merge/b',
    'connect /geo/merge/geometry /obj/geo1/geometry',
  ].join('\n'), {}));
  const snapshot = value(evaluateFrame(scene, 3));
  const geometry = snapshot.contexts.geo.find(node => node.path === '/geo/merge').outputs.geometry;
  expect(geometry).toEqual({
    kind: 'merge', geometries: [
      { kind: 'transform', translate: [5, 0, 0], scale: [1, 1, 1], geometry: { primitive: 'box', args: [2, 1, 1] } },
      { primitive: 'sphere', args: [1, 1, 32] },
    ],
  });
  expect(snapshot.objects.find(object => object.path === '/obj/geo1').proceduralGeometry).toBe(geometry);
  expect(Object.isFrozen(geometry)).toBe(true);
});

test('geo:merge appends nested geometry arrays in order and accepts empty arrays', () => {
  const box = { primitive: 'box', args: [2, 3, 4] };
  const sphere = { primitive: 'sphere', args: [2, 2, 32] };
  const scene = value(compile([
    'node /geo/source fixture:list', 'node /geo/box geo:box', 'node /geo/sphere geo:sphere',
    'node /geo/list geo:merge', 'connect /geo/source/items /geo/list/items',
    'node /geo/mixed geo:merge', 'connect /geo/source/items /geo/mixed/items',
    'connect /geo/sphere/geometry /geo/mixed/b', 'connect /geo/box/geometry /geo/mixed/a',
    'node /geo/empty geo:merge', 'connect /geo/source/empty /geo/empty/items',
  ].join('\n'), { contexts: [{ name: 'geo', stage: 'geo', nodeTypes: [{
    type: 'fixture:list', inputs: [], props: [],
    outputs: [{ name: 'items', type: 'object' }, { name: 'empty', type: 'object' }],
    evaluate: () => ({ items: [box, [[], sphere, [box]]], empty: [] }),
  }] }] }));
  const { geo } = value(evaluateFrame(scene, 0)).contexts;
  const geometry = (name: string) => geo.find(node => node.path === '/geo/' + name).outputs.geometry;
  expect(geometry('list')).toEqual({ kind: 'merge', geometries: [box, sphere, box] });
  expect(geometry('mixed')).toEqual({ kind: 'merge', geometries: [
    { primitive: 'box', args: [1, 1, 1] }, { primitive: 'sphere', args: [1, 1, 32] }, box, sphere, box,
  ] });
  expect(geometry('empty')).toEqual({ kind: 'merge', geometries: [] });
});

test('difference snapshots describe the base and oriented cutters without instancing the operands', () => {
  const scene = value(compile([
    'node /geo/wall geo:box', 'set width 8', 'node /geo/cutter geo:box',
    'node /geo/oriented geo:transform', 'connect /geo/cutter/geometry /geo/oriented/geometry',
    'expr /geo/oriented/ry "15"', 'expr /geo/oriented/tx "2"',
    'node /geo/windows geo:difference', 'connect /geo/wall/geometry /geo/windows/base',
    'connect /geo/oriented/geometry /geo/windows/cutters',
    'add geo', 'name facade', 'connect /geo/windows/geometry /obj/facade/geometry',
  ].join('\n'), {}));
  const snapshot = value(evaluateFrame(scene, 0));
  const descriptor = snapshot.contexts.geo.find(node => node.path === '/geo/windows').outputs.geometry;
  expect(descriptor).toEqual({
    kind: 'difference',
    base: { primitive: 'box', args: [8, 1, 1] },
    cutters: { kind: 'transform', translate: [2, 0, 0], rotate: [0, 15, 0], scale: [1, 1, 1],
      geometry: { primitive: 'box', args: [1, 1, 1] } },
  });
  expect(Object.isFrozen(descriptor)).toBe(true);
  expect(snapshot.objects.filter(object => object.kind === 'geo').map(object => object.proceduralGeometry)).toEqual([descriptor]);
  diagnostic(evaluateFrame(value(compile('node /geo/windows geo:difference', {})), 0), 'invalid-geometry');
});

const openings = [
  'node /geo/wall geo:box', 'node /geo/windows geo:openings', 'connect /geo/wall/geometry /geo/windows/base',
].join('\n') + '\n';

test('openings describe the layout and explicit cutters without evaluating the mesh in core', () => {
  const scene = value(compile(openings + [
    'set floors 3', 'set mode inset', 'set depth 0.25',
    'node /geo/manual geo:box', 'connect /geo/manual/geometry /geo/windows/cutters',
    'add geo', 'name building', 'connect /geo/windows/geometry /obj/building/geometry',
  ].join('\n'), {}));
  const snapshot = value(evaluateFrame(scene, 0));
  const geometry = snapshot.contexts.geo.find(node => node.path === '/geo/windows').outputs.geometry;
  expect(geometry).toEqual({
    kind: 'openings', base: { primitive: 'box', args: [1, 1, 1] }, cutters: { primitive: 'box', args: [1, 1, 1] },
    floors: 3, floor_height: 3, width: 1.2, height: 1.5, sill: 0.8, spacing: 2, margin: 0.3,
    min_facet_width: 0, mode: 'inset', depth: 0.25,
  });
  expect(Object.isFrozen(geometry)).toBe(true);
  expect(snapshot.objects.find(object => object.path === '/obj/building').proceduralGeometry).toBe(geometry);
});

test.each(['floors 1.5', 'floors -1', 'floor_height 0', 'width 0', 'height -1', 'sill -1', 'spacing 0', 'margin -1',
  'depth 0', 'min_facet_width -1', 'mode opaque'])('rejects invalid openings prop %s', setting => {
  const scene = value(compile(openings + 'set ' + setting, {}));
  diagnostic(evaluateFrame(scene, 0), 'invalid-geometry');
});

test('openings require a base connection', () => {
  diagnostic(evaluateFrame(value(compile('node /geo/windows geo:openings', {})), 0), 'invalid-geometry');
});

test('legacy scenes omit contexts and registered empty plugin contexts are listed', () => {
  const original = value(evaluateFrame(value(compile('add cube', {})), 0));
  expect(original).not.toHaveProperty('contexts');
  expect(value(evaluateFrame(value(compile('add cube', { contexts: [rig] })), 0))).toEqual({
    ...original, contexts: { rig: [] },
  });
});

test.each(['badName', 'audio', 'ch', 'geo', 'obj', 'sim'])('invalid or reserved context %s', name => {
  diagnostic(compile('', { contexts: [{ ...rig, name }] }), 'invalid-extension-context');
});

test.each([
  [[rig, rig], 'duplicate-extension-context'],
  [[{ ...rig, nodeTypes: [lamp, lamp] }], 'duplicate-extension-type'],
  [[{ ...rig, nodeTypes: [{ ...lamp, inputs: [numberPort('x'), numberPort('x')] }] }], 'invalid-extension-definition'],
  [[{ ...rig, nodeTypes: [{ ...lamp, props: [{ name: 'x', type: 'number', default: 'x' }] }] }], 'invalid-extension-definition'],
] as const)('rejects invalid registrations %#', (contexts, code) => {
  diagnostic(compile('', { contexts }), code);
});

test.each([
  ['node /unknown/n fixture:lamp', 'unknown-extension-context'],
  ['node /rig/n fixture:unknown', 'unknown-extension-type'],
  ['node /rig/n fixture:lamp', 'missing-extension-prop'],
  ['node /rig/n fixture:lamp\nset overrideSafety true', 'unknown-extension-prop'],
  ['node /rig/n fixture:lamp\nexpr /rig/n/missing "1"', 'unknown-extension-port'],
  ['node /rig/n fixture:lamp\nconnect /obj/Cam0/worldMatrix /rig/n/level', 'extension-port-type'],
  ['node /rig/n fixture:lamp\nexpr /rig/n/level "1"\nconnect /obj/Cam0/tx /rig/n/level', 'overlapping-drivers'],
  ['node /rig/n fixture:lamp\nexpr /obj/Cam0/tx "ch(\'/rig/n/value\')"', 'extension-stage'],
  ['node /rig/n fixture:lamp\nadd channel\nexpr /ch/ch1 "ch(\'/rig/n/value\')"', 'extension-stage'],
  ['add channel\nexpr /ch/ch1 "ch(\'/unknown/n/value\')"', 'invalid-path'],
  ['expr /obj/Cam0/tx "chf(\'/unknown/n/value\', 0)"', 'invalid-path'],
  ['node /out/n rop:device\nnode /rig/n fixture:lamp\nconnect /out/n/sent /rig/n/level', 'extension-stage'],
  ['node /geo/n geo:box\nnode /geo/m geo:transform\nexpr /geo/m/tx "ch(\'/obj/Cam0/tx\')"', 'extension-stage'],
  ['node /audio/n audio:envelope\nconnect /obj/Cam0/tx /audio/n/value', 'extension-stage'],
])('validates scene definitions: %s', (text, code) => {
  expect(diagnostic(compile(text), code).source.file).toBe('scene.vim3d');
});

test('reports a cycle in canonical dependency order', () => {
  const result = compile([
    'node /rig/b fixture:lamp', 'set label b', 'node /rig/a fixture:lamp', 'set label a',
    'expr /rig/a/level "ch(\'../b/value\')"', 'connect /rig/a/value /rig/b/level',
  ].join('\n'));
  expect(diagnostic(result, 'dependency-cycle').dependencyPath).toEqual(['/rig/a', '/rig/b', '/rig/a']);
});

test('rejects non-finite audio output and off-time sampling of an audio-derived channel', () => {
  const scene = value(compile('node /audio/mic audio:mic', {}));
  diagnostic(evaluateFrame(scene, 0, { audio: { mic: { rms: Infinity } } }), 'non-finite');
  const sampling = value(compile([
    'node /audio/mic audio:mic', 'add channel', 'expr /ch/ch1 "ch(\'/audio/mic/rms\')"',
    'expr /obj/Cam0/tx "chf(\'/ch/ch1\', 1)"',
  ].join('\n'), {}));
  diagnostic(evaluateFrame(sampling, 0), 'off-time-audio-reference');
});

test('a non-finite plugin output is diagnosed at its node before sinks run', () => {
  const sink = jest.fn();
  const scene = value(compile([
    'node /rig/lamp fixture:lamp', 'set label lamp', 'node /out/device rop:device',
  ].join('\n'), { contexts: [
    { ...rig, nodeTypes: [{ ...lamp, evaluate: () => ({ value: Infinity }) }] },
    { ...out, nodeTypes: [{ ...out.nodeTypes[0], evaluate: sink }] },
  ] }));
  expect(diagnostic(evaluateFrame(scene, 0), 'non-finite').source).toEqual({ file: 'scene.vim3d', line: 1 });
  expect(sink).not.toHaveBeenCalled();
});

test('audio scalar connections can drive built-in channels and object parameters', () => {
  const scene = value(compile([
    'node /audio/mic audio:mic', 'add channel',
    'connect /audio/mic/rms /ch/ch1/value', 'connect /audio/mic/peak /obj/Cam0/tx',
  ].join('\n'), {}));
  const snapshot = value(evaluateFrame(scene, 0, { audio: { mic: { rms: 0.25, peak: 0.75 } } }));
  expect(snapshot.channels['/ch/ch1/value']).toBe(0.25);
  expect(snapshot.objects[0].parameters.tx).toBe(0.75);
});

test('seconds-based sampling within rounding error reads the exact current audio frame', () => {
  const scene = value(compile([
    'node /audio/mic audio:mic', 'add channel', 'name live',
    'expr /ch/live "ch(\'/audio/mic/rms\') + ($F - 31) * 100"',
    'expr /obj/Cam0/tx "cht(\'/ch/live\', $T)"',
  ].join('\n'), { fps: 30 }));
  const snapshot = value(evaluateFrame(scene, 31, { audio: { mic: { rms: 0.25 } } }));
  expect(snapshot.objects[0].parameters.tx).toBe(0.25);
});

test('an off-frame audio-derived channel cannot shift nested sampling back to the current frame', () => {
  const scene = value(compile([
    'node /audio/mic audio:mic', 'add channel', 'name raw',
    'expr /ch/raw "ch(\'/audio/mic/rms\')"',
    'add channel', 'name live', 'expr /ch/live "chf(\'/ch/raw\', $FPS + 1)"',
    'expr /obj/Cam0/tx "chf(\'/ch/live\', $F - 1)"',
  ].join('\n'), { fps: 30 }));
  const error = diagnostic(evaluateFrame(scene, 31, { audio: { mic: { rms: 0.25 } } }), 'off-time-audio-reference');
  expect(error.message).toContain('/ch/live/value');
});

test('a thrown plugin exception becomes a diagnostic at its node', () => {
  const scene = value(compile('node /rig/lamp fixture:lamp\nset label lamp', { contexts: [
    { ...rig, nodeTypes: [{ ...lamp, evaluate: () => { throw new Error('boom'); } }] },
  ] }));
  expect(diagnostic(evaluateFrame(scene, 0), 'plugin-error')).toMatchObject({
    message: '/rig/lamp: boom', source: { file: 'scene.vim3d', line: 1 },
  });
});

test('the compiled graph retains input expression ASTs even without dependency edges', () => {
  const scene = value(compile([
    'node /rig/lamp fixture:lamp', 'set label lamp',
    'expr /rig/lamp/level "42"', 'expr /rig/lamp/bias "$F"',
  ].join('\n')));
  const node = scene.graph.nodes.find(node => node.context === 'rig');
  expect(node.props).toEqual([
    { name: 'label', type: 'string', value: 'lamp' },
    { name: 'expr/bias', type: 'object', value: { kind: 'variable', name: '$F' } },
    { name: 'expr/level', type: 'object', value: { kind: 'number', value: 42 } },
  ]);
  expect(scene.graph.edges.some(edge => edge.dst.node === node.name)).toBe(false);
});
