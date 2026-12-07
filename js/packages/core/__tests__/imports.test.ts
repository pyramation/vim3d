import publishedSchema from '@fbp/spec/graph.schema.json';
import Ajv from 'ajv';

import {
  applySceneCommand, compileScene, evaluateFrame, fromStorageGraph, type Result, serializeStorageGraph, toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (text: string, files: Record<string, string>) =>
  compileScene({ path: 'project/main.vim3d', text }, { readFile: path => files[path] ?? null });

const leaf = [
  'add channel', 'name anim', 'expr /ch/anim "$F + 2"',
  'node /ch/ease ch:limit', 'expr /ch/ease/input/value "ch(\'../anim\')"',
  'add null', 'name base', 'add geo', 'name roof', 'parent roof base',
  'node /geo/shape geo:box', 'set width 4', 'connect /geo/shape/geometry /obj/roof/geometry',
  'expr /obj/roof/tx "ch(\'/ch/ease\')"', 'at 3 s roof', 'at 3 m 0 1 0',
].join('\n');

test('evaluates independent transforms and scoped animation with duplicate aliases, nested and diamond imports', () => {
  const scene = value(compile([
    'import parts/branch.vim3d as left', 'm 10 0 0', 'scale 2 2 2',
    'import ./parts/branch.vim3d as right', 'm 0 0 10', 'rotate 90 0 1 0',
    'import parts/peer.vim3d as district',
  ].join('\n'), {
    'project/parts/branch.vim3d': 'import ../shared/leaf.vim3d as building',
    'project/parts/peer.vim3d': 'import ../shared/leaf.vim3d as building',
    'project/shared/leaf.vim3d': leaf,
  }));
  const frame = value(evaluateFrame(scene, 3));
  const object = (path: string) => frame.objects.find(object => object.path === '/obj/' + path);
  expect(object('left/building/roof').parent).toBe('/obj/left/building/base');
  expect(object('left/building/roof').worldMatrix.slice(12, 15)).toEqual([20, 2, 0]);
  expect(object('right/building/roof').worldMatrix[12]).toBeCloseTo(0);
  expect(object('right/building/roof').worldMatrix.slice(13, 15)).toEqual([1, 5]);
  expect(object('district/building/roof').worldMatrix.slice(12, 15)).toEqual([5, 1, 0]);
  expect(frame.channels['/ch/left/building/anim/value']).toBe(5);
  expect(frame.channels['/ch/right/building/anim/value']).toBe(5);
});

test('keeps includes textual within each scene and resolves macro imports from the defining file', () => {
  const scene = value(compile([
    'define place X', 'm $X 0 0', 'end', 'include commands/mounts', 'place 4',
  ].join('\n'), {
    'project/commands/mounts': 'define mount PATH\nimport $PATH as building\nend\nmount "../parts/./east wing.vim3d"',
    'project/parts/east wing.vim3d': 'include init\nbuild\nplace 2',
    'project/parts/init': 'define place X\nm 0 $X 0\nend\ndefine build\nadd cube\nname roof\nend',
  }));
  expect(value(evaluateFrame(scene, 0)).objects).toContainEqual(expect.objectContaining({
    path: '/obj/building/roof', worldMatrix: expect.arrayContaining([4, 2]),
  }));
});

test('resolves nested channels, operators, extensions, and mount-root outputs through typed FBP subnets', () => {
  const scene = value(compile([
    'import parts/district.vim3d as district', 'm 10 0 0',
    'expr /obj/district/ty "ch(\'/obj/district/building/roof/tx\')"',
    'range /ch/district/building/ease/input/value 0 4', 'set /geo/district/building/shape/height 6',
    'node /geo/arrangement geo:copy', 'set points [[1,0,0], [2,0,0]]',
    'connect /geo/district/building/shape/geometry /geo/arrangement/geometry',
    'add geo', 'name extras', 'connect /geo/arrangement/geometry /obj/extras/geometry',
    'expr /obj/extras/tx "ch(\'/ch/district/building/anim\')"',
  ].join('\n'), {
    'project/parts/district.vim3d': 'import ../shared/leaf.vim3d as building',
    'project/shared/leaf.vim3d': leaf,
  }));
  const graph = toStorageGraph(scene);
  const validate = new Ajv({ allErrors: true }).addKeyword('x-spec-rules').compile(publishedSchema);
  if (!validate(graph)) throw new Error(JSON.stringify(validate.errors));
  const obj = graph.nodes.find(node => node.name === 'obj');
  const district = obj.nodes.find(node => node.name === 'district');
  const building = district.nodes.find(node => node.name === 'building');
  expect([district.type, building.type]).toEqual(['core:subnet', 'core:subnet']);
  expect(building.nodes).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'core:graphInput' }),
    expect.objectContaining({ type: 'core:graphOutput' }),
  ]));
  expect(district.edges).toContainEqual(expect.objectContaining({
    src: expect.objectContaining({ node: 'building', port: 'roof/tx' }),
  }));
  const restored = value(fromStorageGraph(JSON.parse(serializeStorageGraph(graph))));
  expect(toStorageGraph(restored)).toEqual(graph);
  const frame = value(evaluateFrame(restored, 3));
  expect(frame).toEqual(value(evaluateFrame(scene, 3)));
  expect(frame.objects.find(object => object.path === '/obj/district/building/roof').worldMatrix.slice(12, 15))
    .toEqual([14, 5, 0]);
  expect(frame.objects.find(object => object.path === '/obj/extras').proceduralGeometry)
    .toMatchObject({ kind: 'merge', geometries: [{ translate: [1, 0, 0] }, { translate: [2, 0, 0] }] });

  const copied = value(applySceneCommand(graph, 'copy /obj/district'));
  expect(copied.selection).toBe('/obj/null1');
  const shifted = value(applySceneCommand(copied.graph, 'm 20 0 0', copied.selection));
  const edited = value(evaluateFrame(value(fromStorageGraph(shifted.graph)), 3));
  expect(edited.objects.find(object => object.path === '/obj/null1/building/roof').worldMatrix.slice(12, 15))
    .toEqual([34, 5, 0]);
  expect(edited.objects.find(object => object.path === '/obj/district/building/roof').worldMatrix.slice(12, 15))
    .toEqual([14, 5, 0]);
  expect(applySceneCommand(graph, 'name broken', '/obj/district')).toMatchObject({
    diagnostics: [{ code: 'invalid-subject' }],
  });
});

test('transforms authored path offsets with the entire mount', () => {
  const scene = value(compile('import leaf as left\nscale 2 2 2', {
    'project/leaf': 'begin\n1 0 0\nend\nadd cube\npath geo1 curve1 1 2 3',
  }));
  const loaded = value(fromStorageGraph(toStorageGraph(scene)));
  expect(value(evaluateFrame(loaded, 0)).objects.find(object => object.path === '/obj/left/geo1').worldMatrix.slice(12, 15))
    .toEqual([4, 4, 6]);
});

test('validates host lookat against imported light changes in playback order', () => {
  const host = 'import lights as hall\nadd null\nname target\nlookat /obj/hall/lamp target 2 4';
  const lights = 'add light\nname lamp\nlight point\nat 2 light spot';
  const scene = value(compile(host, { 'project/lights': lights }));
  expect(value(evaluateFrame(scene, 2)).objects.find(object => object.path === '/obj/hall/lamp')?.light?.kind).toBe('spot');
  expect(compile(host, { 'project/lights': lights.replace('light point\nat', 'light spot\nat') + '\nat 3 light point' }))
    .toMatchObject({ diagnostics: [{ code: 'invalid-lookat-subject', source: { file: 'project/main.vim3d', line: 4 } }] });
});

test('loads channels from the imported scene entry directory even inside includes', () => {
  const files = {
    'project/module/entry': 'include parts/track',
    'project/module/parts/track': 'load channel motion.chan\nname motion',
    'project/module/motion.chan': '0 7\n1 12',
    'project/module/parts/motion.chan': '0 100\n1 200',
  };
  const standalone = value(compileScene({ path: 'project/module/entry', text: files['project/module/entry'] }, {
    readFile: path => path === 'motion.chan' ? files['project/module/motion.chan'] : files[path] ?? null,
  }));
  const imported = value(compile('import module/entry as hall', files));
  expect(value(evaluateFrame(imported, 1)).channels['/ch/hall/motion/value'])
    .toBe(value(evaluateFrame(standalone, 1)).channels['/ch/motion/value']);
});

test.each([
  ['import ./parts/../main.vim3d as self', {}, 'import-cycle', 'project/main.vim3d', 1,
    ['project/main.vim3d', 'project/main.vim3d']],
  ['import parts/child as branch', { 'project/parts/child': '# comment\nimport ../main.vim3d as back' },
    'import-cycle', 'project/parts/child', 2, ['project/main.vim3d', 'project/parts/child', 'project/main.vim3d']],
  ['include commands/load', { 'project/commands/load': 'import ../missing.vim3d as branch' },
    'missing-import', 'project/commands/load', 1, undefined],
  ['import leaf as branch\nimport leaf as branch', { 'project/leaf': '' },
    'duplicate-name', 'project/main.vim3d', 2, undefined],
  ['add channel\nname branch\nimport leaf as branch', { 'project/leaf': '' },
    'duplicate-name', 'project/main.vim3d', 3, undefined],
  ['at 2 import leaf as branch', {}, 'expansion', 'project/main.vim3d', 1, undefined],
] as const)('reports located import diagnostics for %s', (text, files, code, file, line, dependencyPath) => {
  expect(compile(text, files)).toMatchObject({
    diagnostics: [{ code, source: { file, line }, ...(dependencyPath && { dependencyPath }) }],
  });
});
