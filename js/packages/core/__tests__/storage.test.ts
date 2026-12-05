import Ajv from 'ajv';

import {
  compileScene, evaluateFrame, fromStorageGraph, hashStorageGraph, type Result, serializeStorageGraph, toStorageGraph,
} from '../dist/index.js';
import schema from './fbp-graph.schema.json';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('stores named scenes, resolves cross-context reads, and keeps ref bindings distinct', async () => {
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
  const ramp = storage.nodes.find(node => node.name === 'ch').nodes.find(node => node.name === 'ramp');
  const hero = storage.nodes.find(node => node.name === 'obj').nodes.find(node => node.name === 'hero');
  expect(ramp.props).toContainEqual(expect.objectContaining({ name: 'value' }));
  expect(hero.props).toContainEqual(expect.objectContaining({ value: '/ch/ramp/value', ref: true }));
  expect(hero.props.find(prop => prop.name === 'tx')).toMatchObject({
    value: { drivers: [{ start: 0, end: 1 }, { start: 2, end: 3 }] },
  });
  expect(hero.props.filter(({ name }) => name === 'tx')).toHaveLength(1);
  expect(storage.edges).toEqual([]);
  for (const node of storage.nodes.flatMap(node => node.nodes ?? [node])) {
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

test('changing a stored reference changes the sampled property after loading', () => {
  const scene = value(compileScene({ path: 'storage.vim3d', text: [
    'add channel', 'name ramp', 'expr /ch/ramp "2"',
    'add channel', 'name other', 'expr /ch/other "3"',
    'add null', 'name hero', 'expr /obj/hero/ty "ch(\'/ch/ramp/value\')"',
  ].join('\n') }));
  const storage = JSON.parse(serializeStorageGraph(toStorageGraph(scene)).replaceAll('/ch/ramp/value', '/ch/other/value'));
  const result = value(evaluateFrame(value(fromStorageGraph(storage)), 0));
  expect(result.objects.find(object => object.path === '/obj/hero').parameters.ty).toBe(3);
  const broken = JSON.parse(serializeStorageGraph(storage).replaceAll('/ch/other/value', '/ch/missing/value'));
  expect(fromStorageGraph(broken)).toEqual({
    diagnostics: [{ code: 'invalid-storage-graph', message: 'Missing output property /ch/missing/value' }],
  });
});
