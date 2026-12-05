import { compileScene, evaluateFrame, type FrameSnapshot } from '@vim3d/core';

import {
  type AnalyserLike,
  DEFAULT_AUDIO_FEATURE_PORTS,
  Vim3DPlayer,
  WebAudioChannelSource,
} from '../dist/index.js';

function createMockAnalyser(options: {
  sampleRate?: number;
  fftSize?: number;
  withFloatTime?: boolean;
  withByteTime?: boolean;
} = {}) {
  const sampleRate = options.sampleRate ?? 48000;
  const fftSize = options.fftSize ?? 256;
  const frequencyBinCount = fftSize / 2;
  const freq = new Uint8Array(frequencyBinCount);
  const floatTime = new Float32Array(fftSize);
  const byteTime = new Uint8Array(fftSize).fill(128);
  let currentTime = 0;

  const analyser: AnalyserLike = {
    fftSize,
    frequencyBinCount,
    context: {
      get sampleRate() { return sampleRate; },
      get currentTime() { return currentTime; },
    },
    getByteFrequencyData(target) {
      target.set(freq);
    },
    ...(options.withFloatTime !== false ? {
      getFloatTimeDomainData(target: Float32Array<ArrayBuffer>) {
        target.set(floatTime);
      },
    } : {}),
    ...(options.withByteTime ? {
      getByteTimeDomainData(target: Uint8Array<ArrayBuffer>) {
        target.set(byteTime);
      },
    } : {}),
  };

  const hzPerBin = (sampleRate / 2) / frequencyBinCount;
  const setTone = (hz: number, magnitude: number) => {
    const bin = Math.max(0, Math.min(frequencyBinCount - 1, Math.round(hz / hzPerBin)));
    freq[bin] = Math.round(Math.max(0, Math.min(1, magnitude)) * 255);
  };

  return {
    analyser,
    freq,
    floatTime,
    byteTime,
    setTone,
    setTime(t: number) { currentTime = t; },
    clear() {
      freq.fill(0);
      floatTime.fill(0);
      byteTime.fill(128);
    },
  };
}

test('extracts bass, mid, treble, loudness, onset, and travel from analyser data', () => {
  const mock = createMockAnalyser({ sampleRate: 48000, fftSize: 256 });
  const source = new WebAudioChannelSource(mock.analyser);
  expect(source.ports).toEqual(DEFAULT_AUDIO_FEATURE_PORTS);

  // Frame 0: silence
  const s0 = source.sample(0, 0);
  expect(s0.timestamp).toBe(0);
  expect(s0.values).toEqual({ loudness: 0, bass: 0, mid: 0, treble: 0, onset: 0, travel: 0 });

  // Frame 1: strong bass tone at 100 Hz + time-domain signal
  mock.setTone(100, 1);
  mock.floatTime.fill(0.5);
  const s1 = source.sample(1, 0.5);
  expect(s1.values.bass).toBeGreaterThan(0.5);
  expect(s1.values.mid).toBe(0);
  expect(s1.values.treble).toBe(0);
  expect(s1.values.loudness).toBeCloseTo(0.5, 4);
  expect(s1.values.onset).toBeGreaterThan(0);
  expect(s1.values.travel).toBeCloseTo(0.25, 4);

  // Frame 2: steady bass -> onset returns to 0, travel keeps accumulating
  const s2 = source.sample(2, 1.0);
  expect(s2.values.onset).toBe(0);
  expect(s2.values.travel).toBeCloseTo(0.5, 4);

  // Frame 3: mid and treble tones
  mock.clear();
  mock.setTone(1000, 1);
  mock.setTone(6000, 1);
  mock.floatTime.fill(0.25);
  const s3 = source.sample(3, 1.5);
  expect(s3.values.bass).toBe(0);
  expect(s3.values.mid).toBeGreaterThan(0.2);
  expect(s3.values.treble).toBeGreaterThan(0.1);
  expect(s3.values.onset).toBeGreaterThan(0);
  expect(s3.values.travel).toBeCloseTo(0.625, 4);
});

test('supports byte time-domain loudness, custom bands, smoothing, and Tier-1 JSON recording', () => {
  const mock = createMockAnalyser({ sampleRate: 48000, fftSize: 256, withFloatTime: false, withByteTime: true });
  const source = new WebAudioChannelSource(mock.analyser, {
    bands: { low: [20, 400], high: [2000, 12000] },
    smoothing: 0.5,
    record: true,
  });
  expect(source.ports).toEqual(['loudness', 'low', 'high', 'onset', 'travel']);

  // First sample: silence
  source.sample(0, 0);
  // Second sample: full scale byte waveform (255 -> ~1.0) and low tone
  mock.byteTime.fill(255);
  mock.setTone(187.5, 1);
  const s1 = source.sample(1, 1 / 30);
  expect(s1.values.loudness).toBeCloseTo(0.5 * (127 / 128), 3);
  expect(s1.values.low).toBeGreaterThan(0);
  expect(s1.values.high).toBe(0);

  // Export recorded table and replay deterministically in @vim3d/core
  const table = source.toChannelTable(30);
  expect(table.sampleRate).toBe(30);
  expect(table.channels.low).toHaveLength(2);
  const compiled = compileScene({
    path: 'recorded.vim3d',
    text: 'load channel recorded.json\nname music\nadd cube\nexpr /obj/geo1/ty "10 * ch(\'/ch/music/low\')"',
  }, {
    fps: 30,
    readFile: p => p === 'recorded.json' ? JSON.stringify(table) : null,
  });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const replayed = evaluateFrame(compiled.value, 1, { deterministic: true });
  if ('diagnostics' in replayed) throw new Error(JSON.stringify(replayed.diagnostics));
  expect(replayed.value.objects.find(o => o.path === '/obj/geo1').parameters.ty).toBeCloseTo(10 * s1.values.low, 5);
});

test('connects Web Audio file, buffer, media element, and microphone sources with proper cleanup', async () => {
  const createMockAudioContext = () => {
    const analyser = {
      fftSize: 2048,
      frequencyBinCount: 1024,
      smoothingTimeConstant: 0.8,
      context: { sampleRate: 48000, currentTime: 0 },
      connect: jest.fn(),
      disconnect: jest.fn(),
      getByteFrequencyData: jest.fn(),
      getFloatTimeDomainData: jest.fn(),
    };
    const elementNode = { connect: jest.fn(), disconnect: jest.fn() };
    const streamNode = { connect: jest.fn(), disconnect: jest.fn() };
    const bufferNode = {
      buffer: null as unknown,
      loop: false,
      connect: jest.fn(),
      disconnect: jest.fn(),
      start: jest.fn(),
      stop: jest.fn(),
    };
    const context = {
      state: 'suspended' as AudioContextState,
      destination: { kind: 'destination' },
      resume: jest.fn(async () => { context.state = 'running'; }),
      close: jest.fn(async () => undefined),
      createAnalyser: jest.fn(() => analyser),
      createMediaElementSource: jest.fn(() => elementNode),
      createMediaStreamSource: jest.fn(() => streamNode),
      createBufferSource: jest.fn(() => bufferNode),
      decodeAudioData: jest.fn(async () => ({ duration: 1 }) as AudioBuffer),
    };
    return { context, analyser, elementNode, streamNode, bufferNode };
  };

  // 1. MediaElement (monitors to destination by default, caller-owned context is not closed)
  const elEnv = createMockAudioContext();
  const play = jest.fn();
  const elementSource = WebAudioChannelSource.fromMediaElement(
    { play } as unknown as HTMLMediaElement,
    { audioContext: elEnv.context as unknown as AudioContext, fftSize: 512 },
  );
  expect(elEnv.analyser.fftSize).toBe(512);
  expect(elEnv.elementNode.connect).toHaveBeenCalledWith(elEnv.analyser);
  expect(elEnv.analyser.connect).toHaveBeenCalledWith(elEnv.context.destination);
  await elementSource.resume();
  expect(elEnv.context.resume).toHaveBeenCalledTimes(1);
  elementSource.start();
  expect(play).toHaveBeenCalledTimes(1);
  elementSource.dispose();
  expect(elEnv.elementNode.disconnect).toHaveBeenCalled();
  // Caller-owned context with monitor enabled restores direct output route on dispose
  expect(elEnv.elementNode.connect).toHaveBeenCalledWith(elEnv.context.destination);
  expect(elEnv.context.close).not.toHaveBeenCalled();

  // 2. File (ArrayBuffer) with auto-created AudioContext (owned -> closed on dispose)
  const fileEnv = createMockAudioContext();
  const prevAudioContext = globalThis.AudioContext;
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = jest.fn(() => fileEnv.context);
  try {
    const fileSource = await WebAudioChannelSource.fromFile(new ArrayBuffer(16), { loop: true, autoplay: true });
    expect(fileEnv.context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(fileEnv.bufferNode.loop).toBe(true);
    expect(fileEnv.bufferNode.start).toHaveBeenCalledTimes(1);
    expect(fileEnv.analyser.connect).toHaveBeenCalledWith(fileEnv.context.destination);
    fileSource.dispose();
    expect(fileEnv.bufferNode.stop).toHaveBeenCalledTimes(1);
    expect(fileEnv.context.close).toHaveBeenCalledTimes(1);
  } finally {
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = prevAudioContext;
  }

  // 3. Microphone (monitor defaults to false, stops tracks on dispose)
  const micEnv = createMockAudioContext();
  const track = { stop: jest.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const prevNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: jest.fn(async () => stream) } },
  });
  try {
    const micSource = await WebAudioChannelSource.fromMicrophone({
      audioContext: micEnv.context as unknown as AudioContext,
    });
    expect(micEnv.streamNode.connect).toHaveBeenCalledWith(micEnv.analyser);
    expect(micEnv.analyser.connect).not.toHaveBeenCalled();
    micSource.dispose();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(micEnv.context.close).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNavigator });
  }
});

test('drives Vim3DPlayer frames reactively from WebAudioChannelSource', () => {
  const mock = createMockAnalyser({ sampleRate: 48000, fftSize: 256 });
  const audio = new WebAudioChannelSource(mock.analyser);
  const compiled = compileScene({
    path: 'live-viz.vim3d',
    text: [
      'add cube',
      'name bassBar',
      'expr /obj/bassBar/sy "1 + 5 * ch(\'/ch/music/bass\')"',
      'add sphere 1',
      'name midOrb',
      'register midOrb ty /ch/music/mid 1 4 0',
    ].join('\n'),
  }, {
    fps: 30,
    liveChannels: { music: audio.ports },
  });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));

  const frames: FrameSnapshot[] = [];
  const renderer = { render: jest.fn() };
  const player = new Vim3DPlayer(compiled.value, {
    renderer,
    liveChannels: { music: audio },
    onFrame: snapshot => frames.push(snapshot),
  });

  // Frame 0: silence
  expect('value' in player.renderFrame(0)).toBe(true);
  expect(player.adapter.getObject('/obj/bassBar').matrix.elements[5]).toBeCloseTo(1);
  expect(player.adapter.getObject('/obj/midOrb').matrix.elements[13]).toBeCloseTo(0);

  // Frame 1: bass + mid active
  mock.setTone(100, 1);
  mock.setTone(1000, 1);
  expect('value' in player.step(1)).toBe(true);
  expect(player.adapter.getObject('/obj/bassBar').matrix.elements[5]).toBeGreaterThan(3);
  expect(player.adapter.getObject('/obj/midOrb').matrix.elements[13]).toBeGreaterThan(0.8);
  expect(frames[1].channels['/ch/music/bass']).toBeGreaterThan(0.5);

  // Detaching live channel surfaces core missing-live-channel diagnostic
  const onDiagnostics = jest.fn();
  player.setLiveChannel('music', undefined);
  const failed = player.renderFrame(2);
  expect(failed).toEqual({
    diagnostics: [expect.objectContaining({ code: 'missing-live-channel' })],
  });
  expect(onDiagnostics).not.toHaveBeenCalled();

  player.dispose();
  // Caller owns audio source lifecycle: sampling still works until caller disposes it
  expect(() => audio.sample(3, 0.1)).not.toThrow();
  audio.dispose();
  expect(() => audio.sample(4, 0.2)).toThrow('disposed');
});

test('aligns recorded audio rows to scene frames, skips out-of-range seeks, and cleans up failed setups', async () => {
  const mock = createMockAnalyser({ sampleRate: 48000, fftSize: 256 });
  const audio = new WebAudioChannelSource(mock.analyser, { record: true });

  // Skip frame 1: frame 0 silent, frame 2 has bass
  audio.sample(0, 0);
  mock.setTone(100, 1);
  const f2 = audio.sample(2, 2 / 30);
  // Rewinding (e.g. player.stop() redrawing frame 0) must not overwrite the recorded frame 0
  audio.sample(0, 0);
  const table = audio.toChannelTable(30);
  expect(table.channels.bass).toHaveLength(3);
  expect(table.channels.bass[0]).toBe(0);
  expect(table.channels.bass[1]).toBe(0);
  expect(table.channels.bass[2]).toBeCloseTo(f2.values.bass, 6);

  // Out-of-range seek in Vim3DPlayer must not sample the live provider
  const compiled = compileScene({
    path: 'bounded.vim3d',
    text: 'add cube\nexpr /obj/geo1/ty "ch(\'/ch/music/bass\')"',
  }, { fps: 30, frameCount: 3, liveChannels: { music: audio.ports } });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const spySample = jest.spyOn(audio, 'sample');
  const player = new Vim3DPlayer(compiled.value, { renderer: { render: jest.fn() }, liveChannels: { music: audio } });
  expect(player.seek(10)).toEqual({ diagnostics: [expect.objectContaining({ code: 'invalid-frame' })] });
  expect(player.seek(-1)).toEqual({ diagnostics: [expect.objectContaining({ code: 'invalid-frame' })] });
  expect(spySample).not.toHaveBeenCalled();
  player.dispose();

  // Failed autoplay setup in fromAudioBuffer must not start playback
  const start = jest.fn();
  const disconnect = jest.fn();
  const ctx = {
    destination: {},
    createAnalyser: () => ({ fftSize: 256, frequencyBinCount: 128, connect: jest.fn(), disconnect, getByteFrequencyData: jest.fn() }),
    createBufferSource: () => ({ buffer: null, loop: false, connect: jest.fn(), disconnect, start, stop: jest.fn() }),
  } as unknown as AudioContext;
  expect(() => WebAudioChannelSource.fromAudioBuffer({} as AudioBuffer, {
    audioContext: ctx, autoplay: true, smoothing: 1,
  })).toThrow(RangeError);
  expect(start).not.toHaveBeenCalled();

  // Failed AudioContext creation in fromMicrophone must still stop acquired mic tracks
  const track = { stop: jest.fn() };
  const prevNavigator = globalThis.navigator;
  const prevAudioContext = globalThis.AudioContext;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: jest.fn(async () => ({ getTracks: () => [track] })) } },
  });
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = undefined;
  try {
    await expect(WebAudioChannelSource.fromMicrophone()).rejects.toThrow('AudioContext');
    expect(track.stop).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNavigator });
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = prevAudioContext;
  }
});
