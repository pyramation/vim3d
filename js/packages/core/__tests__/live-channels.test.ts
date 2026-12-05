import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const audioPorts = ['loudness', 'bass', 'mid', 'treble', 'onset', 'travel'] as const;

test('evaluates live multi-port channels through /ch expressions, register, and derived channels', () => {
  const scene = value(compileScene({
    path: 'audio-live.vim3d',
    text: [
      'add channel',
      'name pulse',
      'expr /ch/pulse/value "clamp(ch(\'/ch/music/bass\') * 2, 0, 1)"',
      'add cube',
      'name speaker',
      'expr /obj/speaker/ty "8 * ch(\'/ch/music/bass\')"',
      'expr /obj/speaker/sx "1 + ch(\'/ch/pulse\')"',
      'expr /obj/speaker/diffr "ch(\'/ch/music/loudness\')"',
      'register speaker tz /ch/music/mid 1 4 0.5',
    ].join('\n'),
  }, {
    fps: 30,
    liveChannels: { music: audioPorts },
  }));

  expect(scene.liveChannels).toEqual(['/ch/music']);
  expect(scene.graph.nodes).toContainEqual(expect.objectContaining({
    name: '%2Fch%2Fmusic%2Fbass',
    context: 'ch',
    type: 'source:live',
  }));

  const f0 = value(evaluateFrame(scene, 0, {
    liveChannels: {
      music: {
        timestamp: 0,
        values: { loudness: 0.4, bass: 0.25, mid: 0.5, treble: 0.1, onset: 0, travel: 0 },
      },
    },
  }));
  expect(f0.channels['/ch/music/bass']).toBe(0.25);
  expect(f0.channels['/ch/pulse/value']).toBe(0.5);
  const s0 = f0.objects.find(o => o.path === '/obj/speaker');
  expect(s0.parameters.ty).toBeCloseTo(2);
  expect(s0.parameters.sx).toBeCloseTo(1.5);
  expect(s0.parameters.diffr).toBeCloseTo(0.4);
  expect(s0.parameters.tz).toBeCloseTo(2.5);

  // Accepts plain value records keyed by canonical path too
  const f1 = value(evaluateFrame(scene, 1, {
    liveChannels: {
      '/ch/music': { loudness: 0.9, bass: 0.75, mid: 0.25, treble: 0.8, onset: 1, travel: 0.1 },
    },
  }));
  expect(f1.channels['/ch/music/bass']).toBe(0.75);
  expect(f1.channels['/ch/pulse/value']).toBe(1);
  const s1 = f1.objects.find(o => o.path === '/obj/speaker');
  expect(s1.parameters.ty).toBeCloseTo(6);
  expect(s1.parameters.sx).toBeCloseTo(2);
  expect(s1.parameters.tz).toBeCloseTo(1.5);
});

test('supports single-port live channel shorthand', () => {
  const scene = value(compileScene({
    path: 'mic.vim3d',
    text: 'add sphere 2\nname orb\nexpr /obj/orb/sy "1 + ch(\'/ch/mic\')"',
  }, {
    liveChannels: { mic: ['value'] },
  }));
  const snapshot = value(evaluateFrame(scene, 0, { liveChannels: { mic: { value: 0.6 } } }));
  expect(snapshot.channels['/ch/mic/value']).toBeCloseTo(0.6);
  expect(snapshot.objects.find(o => o.path === '/obj/orb').parameters.sy).toBeCloseTo(1.6);
});

test.each([
  ['direct chf', 'add cube\nexpr /obj/geo1/tx "chf(\'/ch/music/bass\', $F - 1)"'],
  ['direct cht', 'add cube\nexpr /obj/geo1/tx "cht(\'/ch/music/bass\', 0.5)"'],
  ['transitive chf via expression channel', [
    'add channel', 'name derived',
    'expr /ch/derived/value "2 * ch(\'/ch/music/bass\')"',
    'add cube', 'expr /obj/geo1/tx "chf(\'/ch/derived/value\', $F - 1)"',
  ].join('\n')],
  ['register with non-unit freq', 'add cube\nregister geo1 tx /ch/music/bass 2'],
  ['register with non-zero shift', 'add cube\nregister geo1 tx /ch/music/bass 1 1 0 3'],
  ['register driving rotation', 'add cube\nregister geo1 rx /ch/music/bass'],
])('rejects off-time reads of live channels (%s)', (_label, text) => {
  expect(compileScene({ path: 'offtime.vim3d', text }, {
    liveChannels: { music: ['bass'] },
  })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'off-time-live-channel' })],
  });
});

test('rejects overriding a live channel port with expr', () => {
  expect(compileScene({
    path: 'override.vim3d',
    text: 'expr /ch/music/bass "1"',
  }, {
    liveChannels: { music: ['bass'] },
  })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'overlapping-drivers' })],
  });
});

test.each([
  ['bad channel name', { 'a/b': ['bass'] }],
  ['empty port list', { music: [] }],
  ['bad port name', { music: ['..'] }],
  ['duplicate ports', { music: ['bass', 'bass'] }],
])('rejects invalid live channel declaration (%s)', (_label, liveChannels) => {
  expect(compileScene({ path: 'invalid.vim3d', text: '' }, { liveChannels })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'invalid-live-channel' })],
  });
});

test('reports diagnostics for missing, non-finite, or deterministic evaluation of live channels', () => {
  const scene = value(compileScene({
    path: 'live.vim3d',
    text: 'add cube\nexpr /obj/geo1/ty "ch(\'/ch/music/bass\')"',
  }, {
    liveChannels: { music: ['bass', 'mid'] },
  }));

  expect(evaluateFrame(scene, 0)).toEqual({
    diagnostics: [expect.objectContaining({ code: 'missing-live-channel' })],
  });
  expect(evaluateFrame(scene, 0, { liveChannels: { music: { bass: 0.5 } } })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'missing-live-channel' })],
  });
  expect(evaluateFrame(scene, 0, { liveChannels: { music: { bass: Number.NaN, mid: 0 } } })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'non-finite' })],
  });
  expect(evaluateFrame(scene, 0, {
    liveChannels: { music: { timestamp: Infinity, values: { bass: 0.5, mid: 0 } } },
  })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'non-finite' })],
  });
  expect(evaluateFrame(scene, 0, {
    deterministic: true,
    liveChannels: { music: { bass: 0.5, mid: 0 } },
  })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'non-deterministic-live-channel' })],
  });

  // Deterministic scenes still succeed with deterministic: true
  const detScene = value(compileScene({ path: 'det.vim3d', text: 'add cube\nexpr /obj/geo1/tx "$F"' }));
  expect(detScene.liveChannels).toEqual([]);
  expect(value(evaluateFrame(detScene, 3, { deterministic: true })).objects.find(o => o.path === '/obj/geo1').parameters.tx).toBe(3);
});

test('rejects off-time live channel reads from extension node expressions', () => {
  expect(compileScene({
    path: 'live-ext-chf.vim3d',
    text: [
      'node /geo/box geo:box',
      'node /geo/transform geo:transform',
      'connect /geo/box/geometry /geo/transform/geometry',
      'expr /geo/transform/tx "chf(\'/ch/music/bass\', $F - 1)"',
    ].join('\n'),
  }, { liveChannels: { music: ['bass'] } })).toEqual({
    diagnostics: [expect.objectContaining({ code: 'off-time-live-channel' })],
  });
});
