import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => value(compileScene({ path: 'attributes.vim3d', text: lines.join('\n') }));
const geo = (lines: string[], path: string, frame = 0) =>
  value(evaluateFrame(compile(...lines), frame)).contexts.geo.find(node => node.path === path)!.outputs;
const json = (data: unknown) => JSON.stringify(data);

type Sample = { position: number[]; tangent?: number[]; side?: number[]; attributes: Record<string, unknown> };

function mix32(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

function fnv1a(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

const unitRandom = (seed: number, index: number, name: string) => {
  const key = (seed >>> 0) ^ Math.imul(Math.floor(seed / 0x100000000) >>> 0, 0x9e3779b1);
  return mix32(mix32(key + Math.imul(index, 0x9e3779b1)) ^ fnv1a(name)) / 4294967296;
};

const random = (seed: number, attributes: unknown, extra: string[] = []) => [
  'node /geo/sample geo:resample',
  'set curve ' + json({ kind: 'curve', vertices: [[0, 0, 0], [40, 0, 0]] }),
  'set count 9',
  'node /geo/lots geo:attribute-random',
  'set seed ' + seed,
  'set attributes ' + json(attributes),
  'connect /geo/sample/geometry /geo/lots/points',
  ...extra,
];

const specs = [
  { name: 'height', type: 'number', min: 3, max: 5 },
  { name: 'floors', type: 'integer', min: 2, max: 8 },
  { name: 'style', type: 'choice', choices: ['brick', 'glass', 'never'], weights: [3, 1, 0] },
];

test('geo:attribute-random writes seeded number, integer and weighted choice attributes per point', () => {
  const { points, geometry } = geo(random(42, specs), '/geo/lots') as { points: Sample[]; geometry: unknown };
  expect(points).toHaveLength(10);
  expect(geometry).toEqual({ primitive: 'points', vertices: points.map(sample => sample.position) });
  points.forEach((sample, index) => {
    expect(sample.position[0]).toBeCloseTo((index * 40) / 9);
    expect(sample.tangent).toEqual([1, 0, 0]);
    expect(sample.side).toEqual([0, 0, 1]);
    expect(sample.attributes.height).toBe(3 + unitRandom(42, index, 'height') * 2);
    expect(sample.attributes.floors).toBe(2 + Math.floor(unitRandom(42, index, 'floors') * 7));
    expect(sample.attributes.style).toBe(unitRandom(42, index, 'style') * 4 < 3 ? 'brick' : 'glass');
  });
  expect(new Set(points.map(sample => sample.attributes.style))).toEqual(new Set(['brick', 'glass']));
  expect(geo(random(42, [...specs].reverse()), '/geo/lots').points).toEqual(points);
  expect(geo(random(43, specs), '/geo/lots').points).not.toEqual(points);
  expect(geo(random(42, specs), '/geo/lots', 7).points).toEqual(points);
});

test('geo:attribute-random keeps existing attributes and accepts sample arrays and wrappers', () => {
  const lines = (points: unknown) => [
    'node /geo/lots geo:attribute-random', 'set seed -5', 'set points ' + json(points),
    'set attributes ' + json([{ name: 'kind', type: 'choice', choices: [{ roof: 'gable' }] }]),
  ];
  const expected = [
    { position: [0, 0, 0], attributes: { kind: { roof: 'gable' } } },
    { position: [1, 2, 3], scale: 2, attributes: { style: 'brick', kind: { roof: 'gable' } } },
  ];
  const input = [[0, 0, 0], { position: [1, 2, 3], scale: 2, attributes: { style: 'brick' } }];
  expect(geo(lines(input), '/geo/lots').points).toEqual(expected);
  expect(geo(lines({ samples: input }), '/geo/lots').points).toEqual(expected);
  expect(geo(lines([]), '/geo/lots').points).toEqual([]);
  expect(geo(lines({ primitive: 'points', vertices: [[0, 0, 0], [1, 0, 0]], scales: [2, [1, 2, 3]] }), '/geo/lots').points).toEqual([
    { position: [0, 0, 0], scale: 2, attributes: { kind: { roof: 'gable' } } },
    { position: [1, 0, 0], scale: [1, 2, 3], attributes: { kind: { roof: 'gable' } } },
  ]);
});

test('geo:attribute-set writes constants and point expressions that read earlier attributes', () => {
  const lines = random(7, [{ name: 'floors', type: 'integer', min: 2, max: 4 }], [
    'node /geo/set geo:attribute-set',
    'set attributes ' + json([
      { name: 'zone', value: 'downtown' },
      { name: 'along', expression: '@index / (@total - 1)' },
      { name: 'far', expression: '@distance / 40' },
      { name: 'height', expression: '@floors * 3 + @position.x / 10 + fit01(@along, 0, 1) + $PI' },
      { name: 'facing', expression: 'atan2(@side.z, @side.x)' },
    ]),
    'connect /geo/lots/points /geo/set/points',
  ]);
  lines[lines.indexOf('connect /geo/sample/geometry /geo/lots/points')] = 'connect /geo/sample/points /geo/lots/points';
  const lots = geo(lines, '/geo/lots').points as Sample[];
  const points = geo(lines, '/geo/set', 2).points as Sample[];
  points.forEach((sample, index) => {
    const floors = lots[index].attributes.floors as number;
    const along = index / 9;
    expect(sample.attributes).toEqual({
      floors, zone: 'downtown', along, far: expect.closeTo(along), height: floors * 3 + sample.position[0] / 10 + along + Math.PI, facing: Math.PI / 2,
    });
  });
});

test('random attributes stamp geo:copy graph inputs', () => {
  const graph = {
    nodes: [
      { name: 'floors', type: 'core:graphInput', props: [{ name: 'portName', value: 'floors' }, { name: 'dataType', value: 'number' }] },
      { name: 'box', type: 'geo:box' },
      { name: 'tall', type: 'geo:transform' },
      { name: 'geometry', type: 'core:graphOutput', props: [{ name: 'portName', value: 'geometry' }, { name: 'dataType', value: 'object' }] },
    ],
    edges: [
      { src: { node: 'floors', port: 'value' }, dst: { node: 'tall', port: 'sy' } },
      { src: { node: 'box', port: 'geometry' }, dst: { node: 'tall', port: 'geometry' } },
      { src: { node: 'tall', port: 'geometry' }, dst: { node: 'geometry', port: 'value' } },
    ],
  };
  const outputs = geo(random(3, [{ name: 'floors', type: 'integer', min: 1, max: 6 }], [
    'node /geo/city geo:copy', 'set seed 1', 'set graph ' + json(graph), 'connect /geo/lots/points /geo/city/points',
  ]), '/geo/city');
  const lots = geo(random(3, [{ name: 'floors', type: 'integer', min: 1, max: 6 }]), '/geo/lots').points as Sample[];
  const { geometries } = outputs.geometry as { geometries: { geometry: { scale: number[] } }[] };
  expect(geometries.map(copy => copy.geometry.scale[1])).toEqual(lots.map(sample => sample.attributes.floors));
});

test.each([
  ['geo:attribute-random', [{ name: 'position', type: 'number', min: 0, max: 1 }], 'reserved attribute name'],
  ['geo:attribute-random', [{ name: 'tangent', type: 'number', min: 0, max: 1 }], 'shadowed by a sample field'],
  ['geo:attribute-random', [{ name: 'a', type: 'integer', min: 1.5, max: 2 }], 'safe integer min <= max'],
  ['geo:attribute-random', [{ name: 'a', type: 'choice', choices: [1, 2], weights: [0, 0] }], 'positive finite sum'],
  ['geo:attribute-random', [{ name: 'a', type: 'gaussian' }], 'number, integer or choice'],
  ['geo:attribute-set', [{ name: 'a', value: 1, expression: '1' }], 'exactly one of value or expression'],
  ['geo:attribute-set', [{ name: 'a', expression: '@missing + 1' }], 'point 0: missing attribute @missing'],
  ['geo:attribute-set', [{ name: 'a', expression: '@tangent' }], 'use .x, .y or .z'],
  ['geo:attribute-set', [{ name: 'a', expression: "ch('/ch/x/value')" }], 'channel references are not available'],
  ['geo:attribute-set', [{ name: 'a', expression: '1 +' }], 'attributes[0]'],
  ['geo:attribute-set', [{ name: 'a', expression: 'sin($T * 2)' }], '$T is not available'],
])('%s rejects %j', (type, attributes, message) => {
  const result = evaluateFrame(compile(
    'node /geo/sample geo:resample', 'set curve ' + json({ kind: 'curve', vertices: [[0, 0, 0], [1, 0, 0]] }), 'set count 1',
    'node /geo/node ' + type, ...(type === 'geo:attribute-random' ? ['set seed 1'] : []), 'set attributes ' + json(attributes), 'connect /geo/sample/geometry /geo/node/points',
  ), 0);
  expect('diagnostics' in result && result.diagnostics[0]).toMatchObject({
    code: 'invalid-attribute', message: expect.stringContaining(message),
  });
});

test('point attributes are rejected in scene expressions', () => {
  const result = compileScene({ path: 'attributes.vim3d', text: 'add sphere 1\nname s\nexpr /obj/s/tx "@index"' });
  expect('diagnostics' in result && result.diagnostics[0]).toMatchObject({ code: 'expression-syntax' });
});
