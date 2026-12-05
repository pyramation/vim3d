import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (...lines: string[]) => compileScene({ path: 'memory', text: lines.join('\n') });

test('clamps authored, timed, and driven object parameters before their consumers', () => {
  const scene = value(compile(
    'add null', 'position 12 0 0', 'range /obj/null1/tx -2 3',
    'at 2 position -10 0 0', 'expr /obj/null1/ty "ch(\'tx\') * 2"',
    'range /obj/null1/ty -3 4', 'range /obj/Cam0/fovy 25 35',
  ));
  expect(scene.ranges['/obj/null1/tx']).toMatchObject({ min: -2, max: 3, mode: 'clamp' });
  expect(Object.isFrozen(scene.ranges['/obj/null1/tx'])).toBe(true);
  for (const [frame, position] of [[0, [3, 4, 0]], [2, [-2, -3, 0]]] as const) {
    const snapshot = value(evaluateFrame(scene, frame));
    expect(snapshot.objects.find(o => o.path === '/obj/null1').worldMatrix.slice(12, 15)).toEqual(position);
    expect(snapshot.objects.find(o => o.path === '/obj/Cam0').camera.fovy).toBe(35);
  }
  expect(value(compile('add null'))).not.toHaveProperty('ranges');
});

test('translation ranges update an authored shear matrix without changing its basis', () => {
  const shear = [1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0];
  const authored = ['add null', `matrix ${shear.join(' ')} 12 -5 2 1`];
  const scene = value(compile(...authored, 'range /obj/null1/tx 0 4', 'range /obj/null1/ty -1 1',
    'expr /obj/null1/tz "$F"', 'at 2 position -4 2 2'));
  for (const [frame, xyz] of [[0, [4, -1, 0]], [2, [0, 1, 2]]] as const) {
    const object = value(evaluateFrame(scene, frame)).objects.find(o => o.path === '/obj/null1');
    expect(object.parameters).toMatchObject({ tx: xyz[0], ty: xyz[1], tz: xyz[2] });
    expect(object.localMatrix).toEqual([...shear, ...xyz, 1]);
    expect(object.worldMatrix).toEqual(object.localMatrix);
  }
  expect(compile(...authored, 'range /obj/null1/rx -1 1')).toMatchObject({ diagnostics: [{ code: 'invalid-trs' }] });
  expect(compile(...authored, 'range /obj/null1/sx 1 2')).toMatchObject({ diagnostics: [{ code: 'invalid-trs' }] });
});

test('clamps channel samples and typed context inputs and outputs before downstream reads', () => {
  const scene = value(compile(
    'node /audio/mic audio:mic', 'range /audio/mic/rms 0 0.75',
    'add channel', 'expr /ch/ch1 "2 * ch(\'/audio/mic/rms\')"', 'range /ch/ch1 0 1',
    'node /geo/motion geo:transform', 'connect /ch/ch1 /geo/motion/ty', 'range /geo/motion/ty 0 0.5',
  ));
  const snapshot = value(evaluateFrame(scene, 0, { audio: { mic: { rms: 0.9 } } }));
  expect(snapshot.contexts.audio[0].outputs.rms).toBe(0.75);
  expect(snapshot.channels['/ch/ch1/value']).toBe(1);
  expect(snapshot.contexts.geo[0].outputs.geometry).toMatchObject({ translate: [0, 0.5, 0] });
});

test('range clamps undriven geometry translation and scale defaults', () => {
  const scene = value(compile('node /geo/motion geo:transform',
    'range /geo/motion/tx 2 4', 'range /geo/motion/sy 0 0.5'));
  const [motion] = value(evaluateFrame(scene, 0)).contexts.geo;
  expect(motion.inputs).toEqual({ tx: 2, sy: 0.5 });
  expect(motion.outputs.geometry).toMatchObject({ translate: [2, 0, 0], scale: [1, 0.5, 1] });
});

test('range error mode rejects an out-of-range undriven geometry default', () => {
  const scene = value(compile('node /geo/motion geo:transform', 'range /geo/motion/sz 2 3 error'));
  expect(evaluateFrame(scene, 0)).toMatchObject({
    diagnostics: [{ code: 'range-violation', message: '/geo/motion/sz is 1, outside [2, 3]' }],
  });
});

test('error ranges permit endpoints and diagnose out-of-range frames', () => {
  const scene = value(compile('add null', 'expr /obj/null1/tx "$F"', 'range /obj/null1/tx 1 1 error'));
  expect(evaluateFrame(scene, 1)).toHaveProperty('value');
  expect(evaluateFrame(scene, 2)).toMatchObject({ diagnostics: [{ code: 'range-violation' }] });
  const color = value(compile('add cube', 'expr /obj/geo1/diffr "2"', 'range /obj/geo1/diffr 0 1 error'));
  expect(evaluateFrame(color, 0)).toMatchObject({ diagnostics: [{ code: 'range-violation' }] });
});

test.each([
  ['range /obj/null1/tx 2 1', 'invalid-range'],
  ['range /obj/null1/tx 0 Infinity', 'invalid-number'],
  ['range /obj/null1/tx 0 1 wrap', 'invalid-range'],
  ['range /obj/null1/tx 0 1\nrange /obj/null1/tx 0 2', 'overlapping-ranges'],
  ['range /geo/box/geometry 0 1', 'extension-port-type'],
])('rejects bad range declaration: %s', (declaration, code) => {
  expect(compile('add null', 'node /geo/box geo:box', declaration)).toMatchObject({ diagnostics: [{ code }] });
});

test.each([
  ['fit01(-2, 4, 10)', 4], ['fit01(3, 4, 10)', 10], ['fit01(0.25, 4, 0)', 3],
  ['fit10(-2, 4, 10)', 10], ['fit10(3, 4, 10)', 4], ['fit10(0.25, 4, 8)', 7],
  ['fit11(-2, 4, 10)', 4], ['fit11(2, 4, 10)', 10], ['fit11(0, 4, 10)', 7],
  ['efit(2, 0, 1, 4, 10)', 16], ['efit(-1, 1, 0, 4, 10)', 16],
  ['sign(-2)', -1], ['sign(-0)', 0], ['sign(2)', 1],
  ['deg($PI)', 180], ['rad(90)', Math.PI / 2], ['modulo(-5, 3)', 1], ['modulo(5, -3)', -1],
  ['rand(1)', 0x688990c0 / 2 ** 32], ['rand(4294967297.75)', 0x688990c0 / 2 ** 32],
])('evaluates %s', (expression, expected) => {
  const scene = value(compile('add channel', `expr /ch/ch1 "${expression}"`));
  expect(value(evaluateFrame(scene, 3)).channels['/ch/ch1/value']).toBeCloseTo(expected, 12);
});

test('clamped fits hit the exact endpoints of an error range', () => {
  const scene = value(compile('add null',
    'expr /obj/null1/tx "fit01(1, 0.3, 0.1)"', 'range /obj/null1/tx 0.1 0.3 error',
    'expr /obj/null1/ty "fit10(1, 0.1, 0.3)"', 'range /obj/null1/ty 0.1 0.3 error',
    'expr /obj/null1/tz "fit11(1, 0.3, 0.1)"', 'range /obj/null1/tz 0.1 0.3 error',
    'expr /obj/null1/sx "fit(3, 1, 2, 0.3, 0.1)"', 'range /obj/null1/sx 0.1 0.3 error',
  ));
  const object = value(evaluateFrame(scene, 0)).objects.find(o => o.path === '/obj/null1');
  expect(object.parameters).toMatchObject({ tx: 0.1, ty: 0.1, tz: 0.1, sx: 0.1 });
});

test.each(['modulo(1, 0)', 'efit(3, 1, 1, 0, 1)'])('diagnoses %s', expression => {
  const scene = value(compile('add channel', `expr /ch/ch1 "${expression}"`));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code: 'non-finite' }] });
});

const ramp = [
  'node /ch/shape ch:ramp',
  'set stops [{"pos":1,"value":20},{"pos":0,"value":0},{"pos":0.25,"value":4,"interp":"smooth"},{"pos":0.75,"value":12,"interp":"constant"}]',
];

test('samples distinct ramp positions without conflating them in the frame cache', () => {
  const scene = value(compile(...ramp, 'add channel', 'expr /ch/ch1 "chramp(\'/ch/shape\', ($F - 4) / 16)"',
    'add null', 'expr /obj/null1/ty "chramp(\'/ch/shape\', 0.125) + chramp(\'/ch/shape/value\', 0.875)"',
    'node /geo/motion geo:transform', 'expr /geo/motion/tx "chramp(\'/ch/shape\', 1)"'));
  expect(scene.graph.edges).toContainEqual({
    src: { node: '%2Fch%2Fshape%2Fvalue', port: 'value' },
    dst: { node: '%2Fch%2Fch1%2Fvalue', port: '%2Fch%2Fshape%2Fvalue' },
  });
  for (const [frame, expected] of [[0, 0], [6, 2], [10, 5.25], [16, 12], [18, 12], [28, 20]]) {
    const snapshot = value(evaluateFrame(scene, frame));
    expect(snapshot.channels['/ch/ch1/value']).toBe(expected);
    expect(snapshot.objects.find(o => o.path === '/obj/null1').parameters.ty).toBe(14);
    expect(snapshot.contexts.geo[0].inputs.tx).toBe(20);
  }
});

test('bounds a live channel before using it as the ramp position', () => {
  const scene = value(compileScene({ path: 'memory', text: [...ramp,
    'range /ch/live 0 0.25', 'add null', 'expr /obj/null1/tx "chramp(\'/ch/shape\', ch(\'/ch/live\'))"',
  ].join('\n') }, { liveChannels: { live: ['value'] } }));
  const snapshot = value(evaluateFrame(scene, 0, { liveChannels: { live: { value: 0.75 } } }));
  expect(snapshot.channels['/ch/live/value']).toBe(0.25);
  expect(snapshot.objects.find(o => o.path === '/obj/null1').parameters.tx).toBe(4);
});

test('validates ramp paths and stops and includes ramp position dependencies in cycle checks', () => {
  expect(compile(...ramp, 'add channel', 'expr /ch/ch1 "chramp(\'/ch/shape\', ch(\'/ch/ch1\'))"'))
    .toMatchObject({ diagnostics: [{ code: 'dependency-cycle' }] });
  expect(compile('add channel', 'expr /ch/ch1 "chramp(\'/ch/ch1\', 0)"'))
    .toMatchObject({ diagnostics: [{ code: 'invalid-ramp' }] });
  expect(compile('node /ch/shape ch:ramp', 'set stops [{"pos":0,"value":0},{"pos":0,"value":1}]'))
    .toMatchObject({ diagnostics: [{ code: 'invalid-ramp' }] });
});
