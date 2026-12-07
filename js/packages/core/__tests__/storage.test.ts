import Ajv from 'ajv';
import publishedSchema from '@fbp/spec/graph.schema.json';

import {
  compileScene, evaluateFrame, fromStorageGraph, hashStorageGraph, type Result, serializeStorageGraph, type StorageGraph,
  toStorageGraph,
} from '../dist/index.js';
import schema from './fbp-graph.schema.json';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test.each(['', '\nview transform agx'])('round-trips the authored view camera with view suffix %j', suffix => {
  const scene = value(compileScene({ path: 'camera.vim3d', text: 'add camera\nname hero\nview camera hero' + suffix }));
  const storage = toStorageGraph(scene);
  expect(storage.nodes.find(node => node.name === '@scene')?.props).toContainEqual({
    name: '/data', value: expect.objectContaining({ viewCamera: '/obj/hero' }),
  });
  const restored = value(fromStorageGraph(JSON.parse(serializeStorageGraph(storage))));
  expect(restored.view).toEqual(scene.view);
});

test('round-trips a tile source config and typed edge without fetching', () => {
  const config = { kind: 'socrata', url: 'https://example.com/resource/demo.geojson',
    bounds: [-75.1, 40, -75, 40.1], origin: { lat: 40, lon: -75, elevation: 0 }, minZoom: 12, maxZoom: 17 };
  const contexts = [{
    name: 'geo', stage: 'geo' as const,
    nodeTypes: [{ type: 'acme:builder', inputs: [{ name: 'source', type: 'object' as const }],
      outputs: [], props: [], evaluate: () => ({}) }],
  }];
  const scene = value(compileScene({ path: 'tiles.vim3d', text: [
    'node /geo/parcels source:tiles', 'set config ' + JSON.stringify(config),
    'node /geo/buildings acme:builder', 'connect /geo/parcels/source /geo/buildings/source',
  ].join('\n') }, { contexts }));
  const storage = toStorageGraph(scene);
  expect(new Ajv().addKeyword('x-spec-rules').compile(publishedSchema)(storage)).toBe(true);
  const restored = value(fromStorageGraph(JSON.parse(serializeStorageGraph(storage)), { contexts }));
  expect(toStorageGraph(restored)).toEqual(storage);
  expect(value(evaluateFrame(restored, 0)).contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/parcels', outputs: { source: config },
  }));
});

test('stores named scenes, routes typed subnet dataflow, and keeps timed bindings distinct', async () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\')"',
    'register hero tx ramp 1 1 0 0 0 1',
    'register hero tx ramp 1 2 0 0 2 3',
    'add null', 'name child', 'parent child hero',
  ].join('\n') }));
  const storage = toStorageGraph(scene);
  const validate = new Ajv().addKeyword('x-spec-rules').compile(schema);
  expect(validate(storage)).toBe(true);
  const validatePublished = new Ajv({ allErrors: true }).addKeyword('x-spec-rules').compile(publishedSchema);
  if (!validatePublished(storage)) throw new Error(JSON.stringify(validatePublished.errors));
  const channels = storage.nodes.find(node => node.name === 'ch');
  const objects = storage.nodes.find(node => node.name === 'obj');
  expect(channels.type).toBe('core:subnet');
  expect(objects.type).toBe('core:subnet');
  const ramp = channels.nodes.find(node => node.name === 'ramp');
  const hero = objects.nodes.find(node => node.name === 'hero');
  expect(ramp.props).toContainEqual(expect.objectContaining({ name: 'value' }));
  const output = channels.nodes.find(node => node.type === 'core:graphOutput');
  const input = objects.nodes.find(node => node.type === 'core:graphInput');
  expect(output.props).toEqual([{ name: 'dataType', value: 'number' }, { name: 'portName', value: 'ramp/value' }]);
  expect(input.props).toEqual([{ name: 'dataType', value: 'number' }, { name: 'portName', value: 'ch/ramp/value' }]);
  expect(channels.edges).toContainEqual({
    src: { node: 'ramp', port: 'value' }, dst: { node: output.name, port: 'value' },
  });
  expect(objects.edges).toContainEqual({
    src: { node: input.name, port: 'value' }, dst: { node: 'hero', port: '["depend","ty"]' },
  });
  expect(hero.props.find(prop => prop.name === 'tx')).toMatchObject({
    value: { drivers: [{ start: 0, end: 1 }, { start: 2, end: 3 }] },
  });
  expect(hero.props.filter(({ name }) => name === 'tx')).toHaveLength(1);
  expect(storage.edges).toEqual([{ src: { node: 'ch', port: 'ramp/value' }, dst: { node: 'obj', port: 'ch/ramp/value' } }]);
  for (const node of storage.nodes.flatMap(node => node.nodes ?? [node])) {
    if (node.type === 'core:graphInput' || node.type === 'core:graphOutput') continue;
    const definition = storage.definitions.find(({ category, name }) => category + ':' + name === node.type);
    expect(definition).toBeDefined();
    expect(definition.inputs.every(({ name }) => !name.includes('/obj/'))).toBe(true);
    expect(node).not.toHaveProperty('context');
    expect(node).not.toHaveProperty('inputs');
  }

  const serialized = serializeStorageGraph(storage);
  const loaded = value(fromStorageGraph(JSON.parse(serialized)));
  expect(loaded).toEqual(scene);
  expect(value(evaluateFrame(loaded, 0))).toEqual(value(evaluateFrame(scene, 0)));
  expect(value(evaluateFrame(loaded, 2))).toEqual(value(evaluateFrame(scene, 2)));
  expect(serializeStorageGraph(toStorageGraph(loaded))).toBe(serialized);
  expect(await hashStorageGraph(toStorageGraph(loaded))).toEqual(await hashStorageGraph(storage));
  expect(await hashStorageGraph(storage)).toMatch(/^[a-f0-9]{64}$/);
});

test('loads legacy subnet and boundary types and re-saves them as qualified types', () => {
  const scene = value(compileScene({ path: 'legacy.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\')"',
  ].join('\n') }));
  const storage = toStorageGraph(scene);
  const legacyTypes: Record<string, string> = {
    'core:subnet': 'subnet',
    'core:graphInput': 'graphInput',
    'core:graphOutput': 'graphOutput',
  };
  const legacy = {
    ...storage,
    nodes: storage.nodes.map(node => ({
      ...node,
      type: legacyTypes[node.type] ?? node.type,
      nodes: node.nodes?.map(child => ({ ...child, type: legacyTypes[child.type] ?? child.type })),
    })),
  };
  const loaded = value(fromStorageGraph(legacy));
  const frame = value(evaluateFrame(loaded, 0));
  expect(frame.objects.find(object => object.path === '/obj/hero')?.parameters.ty).toBe(2);
  expect(toStorageGraph(loaded)).toEqual(storage);
});

test('round-trips integer and expression path bindings including channel and audio reads', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'begin draw', '0 0 0', '8 0 0', 'end', 'name rail',
    'add camera', 'name tour', 'add channel', 'name travel', 'expr /ch/travel "$F / 4"',
    'node /audio/mic audio:mic',
    'path tour rail 0 0 0 1 0 0 1',
    'path tour rail 0 0 0 "ch(\'/ch/travel\') + ch(\'/audio/mic/rms\')" 0 2 3',
  ].join('\n') }));
  const storage = serializeStorageGraph(toStorageGraph(scene));
  const loaded = value(fromStorageGraph(JSON.parse(storage)));
  expect(loaded).toEqual(scene);
  expect(serializeStorageGraph(toStorageGraph(loaded))).toBe(storage);
  const options = { audio: { mic: { rms: 0.25 } } };
  const positions = [0, 1, 2, 3].map(frame => value(evaluateFrame(loaded, frame, options))
    .objects.find(object => object.path === '/obj/tour').worldMatrix[12]);
  expect(positions).toEqual([0, 8, 6, 8]);
});

test('rewiring a root edge changes the sampled output and disconnecting it is rejected', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add channel', 'name other', 'expr /ch/other "3"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\')"',
    'expr /obj/hero/tz "ch(\'/ch/other/value\')"',
  ].join('\n') }));
  const storage = toStorageGraph(scene);
  const rewired = { ...storage, edges: storage.edges.map(edge => edge.src.port === 'ramp/value'
    ? { ...edge, src: { node: 'ch', port: 'other/value' } } : edge) };
  const result = value(evaluateFrame(value(fromStorageGraph(rewired)), 0));
  expect(result.objects.find(object => object.path === '/obj/hero').parameters.ty).toBe(3);
  const broken = { ...storage, edges: storage.edges.filter(edge => edge.src.port !== 'ramp/value') };
  expect(fromStorageGraph(broken)).toEqual({
    diagnostics: [{ code: 'invalid-storage-graph', message: 'Unconnected subnet input ch/ramp/value' }],
  });
});

test('rejects chramp reads rewired to an ordinary channel', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'node /ch/shape ch:ramp', 'set stops [{"pos":0,"value":0},{"pos":1,"value":4}]',
    'add channel', 'name plain', 'expr /ch/plain "9"',
    'add null', 'expr /obj/null1/tx "chramp(\'/ch/shape\', 0.5)"', 'expr /obj/null1/ty "ch(\'/ch/plain\')"',
    'node /geo/motion geo:transform', 'expr /geo/motion/tx "chramp(\'/ch/shape\', 0.5)"',
  ].join('\n') }));
  const stored = toStorageGraph(scene);
  expect(value(fromStorageGraph(stored))).toEqual(scene);
  for (const target of ['obj', 'geo']) {
    const rewired = {
      ...stored, edges: stored.edges.map(edge => edge.src.port === 'shape/value' && edge.dst.node === target
        ? { ...edge, src: { ...edge.src, port: 'plain/value' } } : edge),
    };
    expect(fromStorageGraph(rewired)).toEqual({
      diagnostics: [{ code: 'invalid-storage-graph', message: 'chramp requires a ch:ramp node: /ch/plain/value' }],
    });
  }
});

test('canonical bytes and hash ignore graph ordering and omit transient view settings', async () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add channel', 'name other', 'expr /ch/other "3"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\') + ch(\'/ch/other/value\')"',
    'view camera Cam0', 'view bgcolor 0 0 0', 'display none',
  ].join('\n') }));
  const stored = toStorageGraph(scene);
  const reverseNodes = (nodes: StorageGraph['nodes']): StorageGraph['nodes'] => [...nodes].reverse().map(node => ({
    ...node,
    props: node.props && [...node.props].reverse(),
    edges: node.edges && [...node.edges].reverse(),
    nodes: node.nodes && reverseNodes(node.nodes),
  }));
  const reordered = {
    ...stored, nodes: reverseNodes(stored.nodes), edges: [...stored.edges].reverse(), definitions: [...stored.definitions].reverse(),
  };
  expect(serializeStorageGraph(reordered)).toBe(serializeStorageGraph(stored));
  expect(await hashStorageGraph(reordered)).toBe(await hashStorageGraph(stored));
  expect(scene.view).toBeDefined();
  expect(value(fromStorageGraph(reordered)).view).toEqual({ camera: '/obj/Cam0' });
  expect(serializeStorageGraph(toStorageGraph(value(fromStorageGraph(reordered))))).toBe(serializeStorageGraph(stored));
});

test('canonicalizes definition graphs recursively without sorting property values', async () => {
  const sceneGraph = toStorageGraph(value(compileScene({ path: 'storage.vim3d', text: '' })));
  function graph(reverse: boolean): StorageGraph {
    const order = <T>(items: T[]) => reverse ? items.reverse() : items;
    const leaf = {
      nodes: order([
        { name: 'input', type: 'core:graphInput', props: order([
          { name: 'portName', value: 'samples' }, { name: 'dataType', value: 'object' },
        ]) },
        { name: 'output', type: 'core:graphOutput', props: order([
          { name: 'portName', value: 'result' }, { name: 'dataType', value: 'object' },
        ]) },
        { name: 'constant', type: 'scene:constant', props: [{ name: 'samples', value: [3, 1, 2] }] },
      ]),
      edges: order([
        { src: { node: 'input', port: 'value' }, dst: { node: 'constant', port: 'samples' } },
        { src: { node: 'constant', port: 'samples' }, dst: { node: 'output', port: 'value' } },
      ]),
    };
    return {
      ...sceneGraph,
      definitions: [...sceneGraph.definitions, {
        context: 'vim3d', category: 'scene', name: 'outer',
        graph: {
          nodes: [{ name: 'inline', type: 'core:subnet', ...leaf }],
          edges: [],
          definitions: order([
            { context: 'vim3d', category: 'scene', name: 'inner', graph: leaf },
            {
              context: 'vim3d', category: 'scene', name: 'constant',
              props: order([{ name: 'samples' }, { name: 'label' }]),
              inputs: order([{ name: 'samples' }, { name: 'reset' }]),
              outputs: order([{ name: 'samples' }, { name: 'label' }]),
            },
          ]),
        },
      }],
    };
  }
  const original = graph(false);
  const reordered = graph(true);
  expect(reordered).not.toEqual(original);
  const validate = new Ajv().addKeyword('x-spec-rules').compile(schema);
  expect(validate(reordered)).toBe(true);
  const serialized = serializeStorageGraph(original);
  expect(serializeStorageGraph(reordered)).toBe(serialized);
  expect(serialized).toContain('"value":[3,1,2]');
  expect(await hashStorageGraph(reordered)).toBe(await hashStorageGraph(original));
});

test.each(['root', 'nested'])('canonicalizes %s definitions with an omitted category', async scope => {
  const definitions = [
    { context: 'vim3d', category: 'scene', name: 'categorized' },
    { context: 'vim3d', name: 'uncategorized' },
  ];
  const graph = (definitions: readonly object[]) => JSON.parse(JSON.stringify({
    context: 'vim3d', nodes: [], edges: [],
    definitions: scope === 'root' ? definitions : [{
      context: 'vim3d', category: 'scene', name: 'outer', graph: { nodes: [], edges: [], definitions },
    }],
  }));
  const original = graph(definitions);
  const reordered = graph([...definitions].reverse());
  const validate = new Ajv().addKeyword('x-spec-rules').compile(schema);
  expect(validate(original)).toBe(true);
  const serialized = serializeStorageGraph(original);
  expect(serializeStorageGraph(reordered)).toBe(serialized);
  expect(serialized).toContain('"context":"vim3d","name":"uncategorized"');
  expect(await hashStorageGraph(reordered)).toBe(await hashStorageGraph(original));
});

test('keeps omitted and explicitly empty definition categories distinct when sorting', async () => {
  const definitions = [
    { context: 'vim3d', name: 'asset' },
    { context: 'vim3d', category: '', name: 'asset' },
  ];
  const graph = (definitions: readonly object[]) => JSON.parse(JSON.stringify({
    context: 'vim3d', nodes: [], edges: [],
    definitions: [{ context: 'vim3d', category: 'scene', name: 'outer', graph: { nodes: [], edges: [], definitions } }],
  }));
  const original = graph(definitions);
  const reversed = graph([...definitions].reverse());
  const serialized = serializeStorageGraph(original);
  expect(serializeStorageGraph(reversed)).toBe(serialized);
  expect(serialized).toContain('"definitions":[{"context":"vim3d","name":"asset"},{"category":"","context":"vim3d","name":"asset"}]');
  expect(await hashStorageGraph(reversed)).toBe(await hashStorageGraph(original));
});

test('breaks equal sort keys using the full canonical entry, including nested graphs', async () => {
  function fixture(reverse: boolean): StorageGraph {
    const order = <T>(items: T[]) => reverse ? items.reverse() : items;
    const definition = (value: number) => ({
      context: 'vim3d', category: 'scene', name: 'asset',
      graph: {
        nodes: order([
          { name: 'same', type: 'constant', props: order([{ name: 'value', value }, { name: 'value', value: 0 }]) },
          { name: 'same', type: 'constant', props: order([{ name: 'label', value: 1 }, { name: 'label', value: 2 }]) },
        ]),
        edges: [],
      },
    });
    return { context: 'vim3d', nodes: [], edges: [], definitions: order([definition(1), definition(2)]) };
  }
  const original = fixture(false);
  const reversed = fixture(true);
  expect(serializeStorageGraph(reversed)).toBe(serializeStorageGraph(original));
  expect(await hashStorageGraph(reversed)).toBe(await hashStorageGraph(original));
});

test('rejects an expression whose stored dependencies disagree with its reads', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name first', 'expr /ch/first "2"',
    'add channel', 'name second', 'expr /ch/second "ch(\'/ch/first/value\')"',
    'add channel', 'name third', 'expr /ch/third "ch(\'/ch/second/value\')"',
  ].join('\n') }));
  const stored = toStorageGraph(scene);
  const editChannels = (edit: (node: StorageGraph['nodes'][number]) => StorageGraph['nodes'][number]) =>
    ({ ...stored, nodes: stored.nodes.map(node => node.name === 'ch' ? edit(node) : node) });
  const rewired = editChannels(node => ({
    ...node, edges: node.edges.map(edge => edge.dst.node === 'second'
      ? { ...edge, src: { node: 'third', port: 'value' } } : edge),
  }));
  const edited = editChannels(node => ({
    ...node, nodes: node.nodes.map(child => child.name !== 'second' ? child : {
      ...child, props: child.props.map(prop => prop.name !== 'value' ? prop : {
        ...prop, value: { ...(prop.value as object), expression: { kind: 'reference', name: 'ch', path: '/ch/third/value' } },
      }),
    }),
  }));
  const mismatch = { diagnostics: [{
    code: 'invalid-storage-graph', message: 'Stored links disagree with reads for /ch/second/value',
  }] };
  expect(fromStorageGraph(rewired)).toEqual(mismatch);
  expect(fromStorageGraph(edited)).toEqual(mismatch);
  expect(fromStorageGraph({
    ...edited, nodes: edited.nodes.map(node => node.name !== 'ch' ? node
      : { ...node, edges: rewired.nodes.find(scope => scope.name === 'ch').edges }),
  })).toMatchObject({ diagnostics: [{ code: 'dependency-cycle' }] });
});

test('round-trips connected object geometry and rejects a missing local connection', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add geo', 'node /geo/box geo:box', 'connect /geo/box/geometry /obj/geo1/geometry',
  ].join('\n') }));
  const stored = toStorageGraph(scene);
  const loaded = value(fromStorageGraph(stored));
  const reloaded = value(fromStorageGraph(toStorageGraph(loaded)));
  expect(evaluateFrame(reloaded, 0)).toEqual(evaluateFrame(scene, 0));

  const disconnected = {
    ...stored, nodes: stored.nodes.map(node => node.name === 'obj'
      ? { ...node, edges: node.edges.filter(edge => edge.dst.node !== 'geo1') } : node),
  };
  expect(fromStorageGraph(disconnected)).toEqual({
    diagnostics: [{ code: 'invalid-storage-graph', message: 'Stored links disagree with reads for /obj/geo1/@world' }],
  });
});

test('rejects object-typed audio rewired to an object geometry input', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add geo', 'node /geo/box geo:box', 'node /audio/mic audio:mic',
    'node /geo/merge geo:merge', 'connect /audio/mic/signal /geo/merge/a',
    'connect /geo/box/geometry /obj/geo1/geometry',
  ].join('\n') }));
  const stored = toStorageGraph(scene);
  expect(value(fromStorageGraph(stored))).toEqual(scene);
  const rewired = {
    ...stored, edges: stored.edges.map(edge => edge.dst.node === 'obj'
      ? { ...edge, src: { node: 'audio', port: 'mic/signal' } } : edge),
  };
  expect(fromStorageGraph(rewired)).toEqual({
    diagnostics: [{ code: 'invalid-storage-graph', message: 'connect cannot drive this built-in input: /obj/geo1/geometry' }],
  });
});

test('rejects numeric audio rewired to an off-time expression or timed register', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'node /audio/mic audio:mic', 'add channel', 'name sample', 'expr /ch/sample "7"',
    'node /geo/motion geo:transform', 'expr /geo/motion/tx "chf(\'/ch/sample\', 0)"',
    'expr /geo/motion/ty "ch(\'/audio/mic/rms\')"', 'add null', 'register null1 tx sample',
    'expr /geo/motion/tz "ch(\'/ch/live/value\')"',
  ].join('\n') }, { liveChannels: { live: ['value'] } }));
  const stored = toStorageGraph(scene);
  expect(value(fromStorageGraph(stored))).toEqual(scene);
  for (const [target, message] of [
    ['geo', 'chf requires a channel: /audio/mic/rms'],
    ['obj', 'Invalid register source: /audio/mic/rms'],
  ]) {
    const rewired = {
      ...stored, edges: stored.edges.map(edge => edge.dst.node === target && edge.src.port === 'sample/value'
        ? { ...edge, src: { node: 'audio', port: 'mic/rms' } } : edge),
    };
    expect(fromStorageGraph(rewired)).toEqual({ diagnostics: [{ code: 'invalid-storage-graph', message }] });
  }
  const liveRewire = {
    ...stored, edges: stored.edges.map(edge => edge.dst.node === 'geo' && edge.src.port === 'sample/value'
      ? { ...edge, src: { node: 'ch', port: 'live/value' } } : edge),
  };
  expect(fromStorageGraph(liveRewire)).toMatchObject({ diagnostics: [{ code: 'off-time-live-channel' }] });
});

test('loads subnets without optional child or edge arrays', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: '' }));
  const stored = toStorageGraph(scene);
  const compact = {
    ...stored, nodes: stored.nodes.map(node => node.name === 'ch' ? { name: node.name, type: node.type }
      : node.name === 'obj' ? { name: node.name, type: node.type, nodes: node.nodes } : node),
  };
  const validate = new Ajv().addKeyword('x-spec-rules').compile(schema);
  expect(validate(compact)).toBe(true);
  expect(value(fromStorageGraph(compact))).toEqual(scene);
});
