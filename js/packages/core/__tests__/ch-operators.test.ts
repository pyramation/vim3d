import { BUILTIN_CONTEXTS, compileScene, evaluateFrame, type CompiledScene, type CompileOptions, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (text: string[], options?: CompileOptions) =>
  compileScene({ path: 'memory', text: text.join('\n') }, options);
const frameValue = (scene: CompiledScene, frame: number, node = 'op') =>
  value(evaluateFrame(scene, frame)).channels['/ch/' + node + '/value'];
const input = (expression: string) => `expr /ch/op/input/value "${expression}"`;

test('registers all operators with typed value ports', () => {
  const context = BUILTIN_CONTEXTS.find(item => item.name === 'ch');
  expect(context.stage).toBe('ch');
  expect(context.nodeTypes.map(item => item.type)).toEqual(['ch:limit', 'ch:lag', 'ch:spring', 'ch:filter']);
  for (const node of context.nodeTypes) {
    expect(node.inputs).toEqual([{ name: 'value', type: 'number' }]);
    expect(node.outputs).toEqual(node.inputs);
  }
});

test.each([
  ['boundary', 'cycle', 6], ['boundary', 'wrap', 6], ['boundary', 'hold', 2],
  ['boundary', 'clamp', 2], ['extend', 'hold', 2], ['extend', 'cycle', 6],
])('samples JSON %s=%s at a fractional seam', (key, mode, expected) => {
  const scene = value(compile(['load channel samples.json', 'name source', 'add channel', 'name probe',
    'expr /ch/probe "chf(\'/ch/source\', -0.5)"'], {
    fps: 10, readFile: () => JSON.stringify({ sampleRate: 10, interpolation: 'linear', [key]: mode, channels: { value: [2, 10] } }),
  }));
  expect(frameValue(scene, 0, 'probe')).toBe(expected);
});

test('overrides loaded-table extension and bounds or wraps the scene domain on nodes', () => {
  const scene = value(compile([
    'load channel samples.chan', 'name source', 'set extend hold',
    'add channel', 'name held', 'set extend hold', 'expr /ch/held "$F"',
    'node /ch/op ch:limit', 'set extend cycle', input('$F'),
    'add channel', 'name probe', 'expr /ch/probe "chf(\'/ch/source\', -1) + chf(\'/ch/held\', 5) + chf(\'/ch/op\', -1)"',
  ], { frameCount: 3, readFile: () => '0 10\n1 20' }));
  expect(frameValue(scene, 0, 'probe')).toBe(14);
  expect(compile(['node /ch/op ch:limit', 'set extend cycle', input('1')]))
    .toMatchObject({ diagnostics: [{ code: 'invalid-channel-extend' }] });
});

test.each([
  ['clamp', '$F * 4 - 2', [0, 2, 4, 4]],
  ['loop', '$F * 4 - 2', [2, 2, 2, 2]],
  ['loop', '4', [0, 0, 0, 0]],
  ['zigzag', '$F * 3 - 1', [1, 2, 3, 0]],
])('applies the %s limit mode', (mode, expression, expected) => {
  const scene = value(compile(['node /ch/op ch:limit', 'set min 0', 'set max 4', 'set type ' + mode, input(expression)]));
  expect(expected.map((_, frame) => frameValue(scene, frame))).toEqual(expected);
});

test('quantizes and clamps again, and ranges input and output separately', () => {
  const scene = value(compile(['node /ch/op ch:limit', 'set quantize 0.5', 'set max 0.9',
    input('1.5'), 'range /ch/op/input/value 0 0.85', 'range /ch/op/value 0 0.95 error']));
  expect(frameValue(scene, 0)).toBe(0.9);
  const bounded = value(compile(['node /ch/op ch:limit', 'set quantize 0.5', input('0.9'),
    'range /ch/op/input/value 0 0.7', 'range /ch/op/value 0 0.4']));
  expect(frameValue(bounded, 0)).toBe(0.4);
});

test.each([
  ['limit', 'set min 2\nset max 1'], ['limit', 'set quantize 0'], ['limit', 'set type loop'],
  ['limit', 'set type zigzag\nset min 1\nset max 1'], ['limit', 'set type invalid'],
  ['lag', 'set lagUp -1'], ['spring', 'set stiffness 0'], ['spring', 'set damping -1'],
  ['spring', 'set mass 0'], ['filter', 'set width -1'], ['filter', 'set type invalid'],
])('rejects invalid %s properties: %s', (type, edits) => {
  expect(compile([`node /ch/op ch:${type}`, edits, input('0')]))
    .toMatchObject({ diagnostics: [{ code: 'invalid-channel-operator' }] });
});

test('lags asymmetrically using directional time constants without depending on call order', () => {
  const scene = value(compile(['node /ch/op ch:lag', 'set lagUp 0', 'set lagDown 1',
    input('clamp(2 - abs($F - 2) * 2, 0, 1)')], { fps: 2 }));
  const late = frameValue(scene, 4);
  expect(frameValue(scene, 0)).toBe(0);
  expect(frameValue(scene, 2)).toBe(1);
  expect(frameValue(scene, 3)).toBeCloseTo(Math.exp(-0.5), 12);
  expect(late).toBeCloseTo(Math.exp(-1), 12);
  expect(frameValue(scene, 4)).toBe(late);
});

test('reuses lag and spring histories during playback and matches uncached random access', () => {
  const source = ['node /ch/lag ch:lag', 'expr /ch/lag/value "rand($F)"',
    'node /ch/spring ch:spring', 'expr /ch/spring/value "rand($F)"'];
  const scene = value(compile(source));
  const mix = jest.spyOn(Math, 'imul');
  const frames = [];
  const work = [];
  try {
    for (let frame = 0; frame < 12; frame++) {
      mix.mockClear();
      frames.push(value(evaluateFrame(scene, frame)));
      work.push(mix.mock.calls.length);
    }
    mix.mockClear();
    const isolated = value(evaluateFrame(scene, 11, { audio: {} }));
    work.push(mix.mock.calls.length);
    frames.push(isolated);
  } finally {
    mix.mockRestore();
  }
  expect(work).toEqual([...Array(12).fill(4), 48]);
  const fresh = value(compile(source));
  expect(value(evaluateFrame(fresh, 11))).toEqual(frames[11]);
  expect(value(evaluateFrame(fresh, 4))).toEqual(frames[4]);
  expect(frames[12]).toEqual(frames[11]);
});

test('spring overshoots, settles, and remains stable at high stiffness', () => {
  const createSpring = (stiffness: number, fps: number) => value(compile(['node /ch/op ch:spring',
    'set stiffness ' + stiffness, 'set damping 8', input('clamp($F, 0, 1)')], { fps }));
  const scene = createSpring(100, 30);
  expect(frameValue(scene, 0)).toBe(0);
  expect(frameValue(scene, 10)).toBeGreaterThan(1.2);
  expect(frameValue(scene, 150)).toBeCloseTo(1, 6);
  for (const fps of [24, 60]) {
    const stiff = createSpring(1e8, fps);
    for (const frame of [1, 12, 50, 300]) {
      expect(Math.abs(frameValue(stiff, frame))).toBeLessThanOrEqual(2);
    }
    expect(frameValue(stiff, 300)).toBeCloseTo(1, 6);
  }
});

test('box and Gaussian filters smooth an impulse and hold the finite frame domain', () => {
  const createFilter = (type: string) => value(compile(['node /ch/op ch:filter', 'set width 0.2',
    'set type ' + type, input('1 - clamp(abs($F - 1), 0, 1)')], { fps: 10, frameCount: 2 }));
  const box = createFilter('box'), gaussian = createFilter('gaussian');
  expect(frameValue(box, 0)).toBeCloseTo(1 / 3);
  expect(frameValue(box, 1)).toBeCloseTo(2 / 3);
  const tail = Math.exp(-2);
  expect(frameValue(gaussian, 0)).toBeCloseTo(tail / (1 + 2 * tail), 12);
  expect(frameValue(gaussian, 1)).toBeCloseTo((1 + tail) / (1 + 2 * tail), 12);
});

test.each(['lag', 'spring', 'filter'])('blends a fractional cycle seam on ch:%s', type => {
  const scene = value(compile([
    `node /ch/op ch:${type}`, 'set extend cycle', input('$F'),
    'add channel', 'name positive', 'expr /ch/positive "chf(\'/ch/op\', 3.5)"',
    'add channel', 'name negative', 'expr /ch/negative "chf(\'/ch/op\', -0.5)"',
  ], { fps: 10, frameCount: 4 }));
  const start = frameValue(scene, 0), end = frameValue(scene, 3);
  expect(start).not.toBe(end);
  for (const head of ['positive', 'negative']) {
    expect(frameValue(scene, 0, head)).toBeCloseTo((start + end) / 2, 12);
  }
});

test.each(['clamp', 'error'])('applies the %s output range after blending raw cycle endpoints', mode => {
  const scene = value(compile([
    'node /ch/op ch:filter', 'set type box', 'set extend cycle', input('$F'),
    `range /ch/op/value 0.75 2 ${mode}`,
    'add channel', 'name seam', 'expr /ch/seam "chf(\'/ch/op\', 3.5)"',
  ], { fps: 10, frameCount: 4 }));
  expect(frameValue(scene, 1, 'seam')).toBeCloseTo(1.5, 12);
});

test('passes a wrapped fractional frame directly to a positive-width zero-radius filter input', () => {
  const scene = value(compile([
    'node /ch/op ch:filter', 'set width 0.1', 'set extend cycle', input('$F * $F'),
    'add channel', 'name seam', 'expr /ch/seam "chf(\'/ch/op\', -0.5)"',
  ], { fps: 10, frameCount: 4 }));
  expect(frameValue(scene, 0, 'seam')).toBe(12.25);
});

test('passes off-domain frames directly to an unextended zero-radius filter input', () => {
  const scene = value(compile([
    'node /ch/op ch:filter', 'set width 0', input('$F'),
    'add channel', 'name preroll', 'expr /ch/preroll "chf(\'/ch/op\', -2)"',
    'add channel', 'name postroll', 'expr /ch/postroll "chf(\'/ch/op\', 5)"',
  ], { fps: 10, frameCount: 4 }));
  expect(frameValue(scene, 0, 'preroll')).toBe(-2);
  expect(frameValue(scene, 0, 'postroll')).toBe(5);
});

test('centers an unextended filter window on the requested pre-roll and post-roll frames', () => {
  const scene = value(compile([
    'node /ch/op ch:filter', 'set type box', 'set width 0.2', input('$F'),
    'add channel', 'name preroll', 'expr /ch/preroll "chf(\'/ch/op\', -2)"',
    'add channel', 'name postroll', 'expr /ch/postroll "chf(\'/ch/op\', 5)"',
  ], { fps: 10, frameCount: 4 }));
  expect(frameValue(scene, 0, 'preroll')).toBe(0);
  expect(frameValue(scene, 0, 'postroll')).toBeCloseTo(3, 12);
});

test('chains a loaded table through spring and limit into an object and exposes typed graph edges', () => {
  const scene = value(compile([
    'load channel pulse.chan', 'name pulse', 'node /ch/spring ch:spring', 'connect /ch/pulse /ch/spring/value',
    'node /ch/op ch:limit', 'set max 0.1', 'connect /ch/spring/value /ch/op/input/value',
    'add null', 'connect /ch/op /obj/null1/tx',
  ], { fps: 10, readFile: () => '0 0\n1 1' }));
  expect(scene.graph.edges).toContainEqual({
    src: { node: '%2Fch%2Fspring%2Fvalue', port: 'value' },
    dst: { node: '%2Fch%2Fop%2Fvalue', port: 'value' },
  });
  expect(value(evaluateFrame(scene, 1)).objects.find(o => o.path === '/obj/null1').parameters.tx).toBe(0.1);
  expect(compile(['node /ch/a ch:lag', 'node /ch/b ch:limit', 'connect /ch/b /ch/a/value',
    'expr /ch/b/value "ch(\'/ch/a\')"'])).toMatchObject({ diagnostics: [{ code: 'dependency-cycle',
    dependencyPath: ['/ch/a/value', '/ch/b/value', '/ch/a/value'] }] });
});

test('rejects temporal live or audio chains but allows a current-frame limit', () => {
  const setup = ['node /ch/op ch:limit', 'set max 0.5', 'connect /ch/live /ch/op/value'];
  const options = { liveChannels: { live: ['value'] } };
  const scene = value(compile(setup, options));
  expect(value(evaluateFrame(scene, 3, { liveChannels: { live: { value: 1 } } })).channels['/ch/op/value']).toBe(0.5);
  expect(compile([...setup, 'node /ch/lag ch:lag', 'connect /ch/op /ch/lag/value'], options))
    .toMatchObject({ diagnostics: [{ code: 'off-time-channel-operator' }] });
  expect(compile(['node /audio/mic audio:mic', 'node /ch/op ch:filter',
    'connect /audio/mic/rms /ch/op/value'])).toMatchObject({ diagnostics: [{ code: 'off-time-channel-operator' }] });
});
