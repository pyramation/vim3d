import { compileScene, evaluateFrame, type StorageGraph, toStorageGraph } from '../dist/index.js';

test('projects a compiled graph to FBP storage without changing the execution graph', () => {
  const compiled = compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\')"',
  ].join('\n') });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const { graph } = compiled.value;
  const storage = toStorageGraph(graph);
  const stored: StorageGraph = JSON.parse(JSON.stringify(storage));
  expect(stored).toStrictEqual(storage);
  expect(stored.edges).toEqual(graph.edges);
  expect(stored.nodes).toContainEqual({
    name: '%2Fobj%2Fhero%2Fty', context: 'obj', type: 'parameter:scalar',
    props: [
      { name: 'target', value: '/obj/hero/ty' },
      { name: 'ast', value: { kind: 'reference', name: 'ch', path: '/ch/ramp/value' } },
    ],
  });

  const definitions = new Map(stored.definitions.map(definition =>
    [JSON.stringify([definition.context, definition.name]), definition]));
  expect(definitions.size).toBe(stored.definitions.length);
  expect(stored.definitions.length).toBeLessThan(stored.nodes.length);
  const nodes = new Map(stored.nodes.map(node => [
    node.name, definitions.get(JSON.stringify([node.context, node.type])),
  ]));
  for (const { src, dst } of stored.edges) {
    expect(nodes.get(src.node)?.outputs).toContainEqual(expect.objectContaining({ name: src.port }));
    expect(nodes.get(dst.node)?.inputs).toContainEqual(expect.objectContaining({ name: dst.port }));
  }
  expect(nodes.get('%2Fobj%2Fhero%2Fty')?.props).toContainEqual({ name: 'ast', type: 'object' });
  expect(graph.nodes.find(node => node.name === '%2Fobj%2Fhero%2Fty')?.props).toContainEqual(
    expect.objectContaining({ name: 'ast', type: 'object' }),
  );
  expect(evaluateFrame(compiled.value, 0)).toMatchObject({
    value: { objects: expect.arrayContaining([expect.objectContaining({
      path: '/obj/hero', parameters: expect.objectContaining({ ty: 2 }),
    })]) },
  });
});
