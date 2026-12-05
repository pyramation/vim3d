import type { LiveChannelSample } from '@vim3d/core';

export const DEFAULT_AUDIO_BANDS: Readonly<Record<'bass' | 'mid' | 'treble', readonly [number, number]>> = Object.freeze({
  bass: Object.freeze([20, 250] as const),
  mid: Object.freeze([250, 2000] as const),
  treble: Object.freeze([2000, 16000] as const),
});

export const DEFAULT_AUDIO_FEATURE_PORTS = Object.freeze([
  'loudness', 'bass', 'mid', 'treble', 'onset', 'travel',
] as const);

export interface AnalyserLike {
  readonly fftSize: number;
  readonly frequencyBinCount: number;
  readonly context?: { readonly sampleRate: number; readonly currentTime: number };
  getByteFrequencyData(array: Uint8Array<ArrayBuffer>): void;
  getByteTimeDomainData?(array: Uint8Array<ArrayBuffer>): void;
  getFloatTimeDomainData?(array: Float32Array<ArrayBuffer>): void;
}

export interface RecordedChannelTable {
  readonly sampleRate: number;
  readonly boundary: 'clamp' | 'wrap';
  readonly interpolation: 'step' | 'linear';
  readonly channels: Readonly<Record<string, readonly number[]>>;
}

export interface WebAudioSourceOptions {
  readonly audioContext?: AudioContext;
  readonly fftSize?: number;
  readonly smoothingTimeConstant?: number;
  readonly bands?: Readonly<Record<string, readonly [number, number]>>;
  readonly sampleRate?: number;
  readonly onsetGain?: number;
  readonly smoothing?: number;
  readonly record?: boolean;
}

export interface WebAudioConnectOptions extends WebAudioSourceOptions {
  readonly monitor?: boolean;
  readonly loop?: boolean;
  readonly autoplay?: boolean;
}

export interface WebAudioMicrophoneOptions extends WebAudioSourceOptions {
  readonly constraints?: boolean | MediaTrackConstraints;
  readonly monitor?: boolean;
}

interface InternalOptions extends WebAudioSourceOptions {
  readonly ownedContext?: AudioContext;
  readonly cleanup?: () => void;
  readonly starter?: (when?: number, offset?: number) => void;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function createAudioContext(provided?: AudioContext): { context: AudioContext; owned?: AudioContext } {
  if (provided) return { context: provided };
  const AudioCtx = globalThis.AudioContext
    ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('Web Audio AudioContext is not available in this environment');
  const context = new AudioCtx();
  return { context, owned: context };
}

function configureAnalyser(context: AudioContext, options: WebAudioSourceOptions): AnalyserNode {
  const analyser = context.createAnalyser();
  if (options.fftSize !== undefined) analyser.fftSize = options.fftSize;
  if (options.smoothingTimeConstant !== undefined) {
    analyser.smoothingTimeConstant = options.smoothingTimeConstant;
  }
  return analyser;
}

function validateBands(bands: Readonly<Record<string, readonly [number, number]>>): [string, readonly [number, number]][] {
  const entries = Object.entries(bands);
  for (const [name, range] of entries) {
    if (!name || name === 'loudness' || name === 'onset' || name === 'travel') {
      throw new RangeError('Invalid audio band name: ' + name);
    }
    if (!Array.isArray(range) || range.length !== 2 || !Number.isFinite(range[0]) || !Number.isFinite(range[1]) || range[0] < 0 || range[0] >= range[1]) {
      throw new RangeError('Invalid frequency band range for ' + name);
    }
  }
  return entries;
}

export class WebAudioChannelSource {
  readonly ports: readonly string[];
  readonly analyser: AnalyserLike;
  readonly context?: AudioContext;

  private readonly bands: readonly [string, readonly [number, number]][];
  private readonly sampleRateOverride?: number;
  private readonly onsetGain: number;
  private readonly smoothing: number;
  private readonly freqData: Uint8Array<ArrayBuffer>;
  private readonly prevSpectrum: Float32Array;
  private readonly floatTimeData?: Float32Array<ArrayBuffer>;
  private readonly byteTimeData?: Uint8Array<ArrayBuffer>;
  private readonly ownedContext?: AudioContext;
  private readonly cleanup?: () => void;
  private readonly starter?: (when?: number, offset?: number) => void;

  private hasPrevious = false;
  private prevTimestamp?: number;
  private prevValues?: Record<string, number>;
  private travel = 0;
  private recording: boolean;
  private recordedFrames: Map<number, Record<string, number>> = new Map();
  private disposed = false;

  constructor(analyser: AnalyserLike, options: InternalOptions = {}) {
    if (!analyser || typeof analyser.getByteFrequencyData !== 'function') {
      throw new TypeError('An AnalyserNode-compatible analyser is required');
    }
    if (!Number.isInteger(analyser.frequencyBinCount) || analyser.frequencyBinCount <= 0) {
      throw new RangeError('Analyser frequencyBinCount must be a positive integer');
    }
    const smoothing = options.smoothing ?? 0;
    if (!Number.isFinite(smoothing) || smoothing < 0 || smoothing >= 1) {
      throw new RangeError('Smoothing must be in [0, 1)');
    }
    const onsetGain = options.onsetGain ?? 4;
    if (!Number.isFinite(onsetGain) || onsetGain <= 0) {
      throw new RangeError('onsetGain must be finite and positive');
    }
    if (options.sampleRate !== undefined && (!Number.isFinite(options.sampleRate) || options.sampleRate <= 0)) {
      throw new RangeError('sampleRate must be finite and positive');
    }

    this.analyser = analyser;
    this.context = options.audioContext;
    this.ownedContext = options.ownedContext;
    this.cleanup = options.cleanup;
    this.starter = options.starter;
    this.sampleRateOverride = options.sampleRate;
    this.onsetGain = onsetGain;
    this.smoothing = smoothing;
    this.recording = options.record ?? false;

    const bandMap = options.bands ?? DEFAULT_AUDIO_BANDS;
    this.bands = validateBands(bandMap);
    this.ports = Object.freeze(['loudness', ...this.bands.map(([name]) => name), 'onset', 'travel']);

    this.freqData = new Uint8Array(analyser.frequencyBinCount);
    this.prevSpectrum = new Float32Array(analyser.frequencyBinCount);
    const timeSize = Math.max(1, analyser.fftSize || analyser.frequencyBinCount * 2);
    if (typeof analyser.getFloatTimeDomainData === 'function') {
      this.floatTimeData = new Float32Array(timeSize);
    } else if (typeof analyser.getByteTimeDomainData === 'function') {
      this.byteTimeData = new Uint8Array(timeSize);
    }
  }

  static fromMediaElement(element: HTMLMediaElement, options: WebAudioConnectOptions = {}): WebAudioChannelSource {
    const { context, owned } = createAudioContext(options.audioContext);
    const monitor = options.monitor ?? true;
    const analyser = configureAnalyser(context, options);
    const node = context.createMediaElementSource(element);
    node.connect(analyser);
    if (monitor) analyser.connect(context.destination);
    const restoreOutput = () => {
      try { node.disconnect(); } catch { /* ignore */ }
      try { analyser.disconnect(); } catch { /* ignore */ }
      if (!owned && monitor) {
        try { node.connect(context.destination); } catch { /* ignore */ }
      }
    };
    try {
      return new WebAudioChannelSource(analyser, {
        ...options,
        audioContext: context,
        ownedContext: owned,
        starter: () => { void element.play(); },
        cleanup: restoreOutput,
      });
    } catch (error) {
      restoreOutput();
      if (owned) void owned.close();
      throw error;
    }
  }

  static fromAudioBuffer(buffer: AudioBuffer, options: WebAudioConnectOptions = {}): WebAudioChannelSource {
    const { context, owned } = createAudioContext(options.audioContext);
    return WebAudioChannelSource.connectBuffer(buffer, context, owned, options);
  }

  private static connectBuffer(
    buffer: AudioBuffer,
    context: AudioContext,
    owned: AudioContext | undefined,
    options: WebAudioConnectOptions,
  ): WebAudioChannelSource {
    const analyser = configureAnalyser(context, options);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = options.loop ?? false;
    source.connect(analyser);
    if (options.monitor ?? true) analyser.connect(context.destination);
    let started = false;
    const startBuffer = (when?: number, offset?: number) => {
      if (started) return;
      started = true;
      source.start(when, offset);
    };
    const disconnect = () => {
      if (started) {
        try { source.stop(); } catch { /* ignore */ }
      }
      try { source.disconnect(); } catch { /* ignore */ }
      try { analyser.disconnect(); } catch { /* ignore */ }
    };
    try {
      const channel = new WebAudioChannelSource(analyser, {
        ...options,
        audioContext: context,
        ownedContext: owned,
        starter: startBuffer,
        cleanup: disconnect,
      });
      if (options.autoplay) channel.start();
      return channel;
    } catch (error) {
      disconnect();
      if (owned) void owned.close();
      throw error;
    }
  }

  static async fromFile(file: Blob | ArrayBuffer | string, options: WebAudioConnectOptions = {}): Promise<WebAudioChannelSource> {
    const { context, owned } = createAudioContext(options.audioContext);
    try {
      let bytes: ArrayBuffer;
      if (typeof file === 'string') {
        const response = await fetch(file);
        if (!response.ok) throw new Error(`Failed to fetch audio file (${response.status}): ${file}`);
        bytes = await response.arrayBuffer();
      } else if (file instanceof ArrayBuffer) {
        bytes = file.slice(0);
      } else {
        bytes = await file.arrayBuffer();
      }
      const buffer = await context.decodeAudioData(bytes);
      return WebAudioChannelSource.connectBuffer(buffer, context, owned, options);
    } catch (error) {
      if (owned) void owned.close();
      throw error;
    }
  }

  static fromMediaStream(stream: MediaStream, options: WebAudioConnectOptions = {}): WebAudioChannelSource {
    const { context, owned } = createAudioContext(options.audioContext);
    const analyser = configureAnalyser(context, options);
    const node = context.createMediaStreamSource(stream);
    node.connect(analyser);
    if (options.monitor ?? false) analyser.connect(context.destination);
    return new WebAudioChannelSource(analyser, {
      ...options,
      audioContext: context,
      ownedContext: owned,
      cleanup: () => {
        try { node.disconnect(); } catch { /* ignore */ }
        try { analyser.disconnect(); } catch { /* ignore */ }
      },
    });
  }

  static async fromMicrophone(options: WebAudioMicrophoneOptions = {}): Promise<WebAudioChannelSource> {
    const mediaDevices = globalThis.navigator?.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      throw new Error('Microphone capture (navigator.mediaDevices.getUserMedia) is not available');
    }
    const stream = await mediaDevices.getUserMedia({ audio: options.constraints ?? true });
    let owned: AudioContext | undefined;
    let node: MediaStreamAudioSourceNode | undefined;
    let analyser: AnalyserNode | undefined;
    try {
      const ctx = createAudioContext(options.audioContext);
      owned = ctx.owned;
      analyser = configureAnalyser(ctx.context, options);
      node = ctx.context.createMediaStreamSource(stream);
      node.connect(analyser);
      if (options.monitor ?? false) analyser.connect(ctx.context.destination);
      const connectedNode = node;
      const connectedAnalyser = analyser;
      return new WebAudioChannelSource(connectedAnalyser, {
        ...options,
        audioContext: ctx.context,
        ownedContext: owned,
        cleanup: () => {
          try { connectedNode.disconnect(); } catch { /* ignore */ }
          try { connectedAnalyser.disconnect(); } catch { /* ignore */ }
          for (const track of stream.getTracks()) track.stop();
        },
      });
    } catch (error) {
      try { node?.disconnect(); } catch { /* ignore */ }
      try { analyser?.disconnect(); } catch { /* ignore */ }
      for (const track of stream.getTracks()) track.stop();
      if (owned) void owned.close();
      throw error;
    }
  }

  async resume(): Promise<void> {
    this.assertActive();
    if (this.context && this.context.state === 'suspended') {
      await this.context.resume();
    }
  }

  start(when?: number, offset?: number): void {
    this.assertActive();
    this.starter?.(when, offset);
  }

  startRecording(): void {
    this.recording = true;
  }

  stopRecording(): void {
    this.recording = false;
  }

  reset(): void {
    this.hasPrevious = false;
    this.prevTimestamp = undefined;
    this.prevValues = undefined;
    this.travel = 0;
    this.prevSpectrum.fill(0);
    this.recordedFrames.clear();
  }

  sample(frame = 0, time?: number): LiveChannelSample {
    this.assertActive();
    this.analyser.getByteFrequencyData(this.freqData);
    const binCount = this.freqData.length;
    const sampleRate = this.sampleRateOverride ?? this.analyser.context?.sampleRate ?? 48000;
    const nyquist = sampleRate / 2;
    const hzPerBin = nyquist / binCount;

    const rawValues: Record<string, number> = {};
    for (const [name, [lowHz, highHz]] of this.bands) {
      const startBin = Math.max(0, Math.min(binCount - 1, Math.ceil(lowHz / hzPerBin)));
      const rawEnd = highHz / hzPerBin;
      const endBin = Math.max(startBin, Math.min(binCount - 1, Number.isInteger(rawEnd) ? rawEnd - 1 : Math.floor(rawEnd)));
      let sumSq = 0;
      for (let i = startBin; i <= endBin; i++) {
        const m = this.freqData[i] / 255;
        sumSq += m * m;
      }
      rawValues[name] = clampUnit(Math.sqrt(sumSq / (endBin - startBin + 1)));
    }

    let loudness = 0;
    if (this.floatTimeData && this.analyser.getFloatTimeDomainData) {
      this.analyser.getFloatTimeDomainData(this.floatTimeData);
      let sumSq = 0;
      for (let i = 0; i < this.floatTimeData.length; i++) {
        const v = this.floatTimeData[i];
        sumSq += v * v;
      }
      loudness = clampUnit(Math.sqrt(sumSq / this.floatTimeData.length));
    } else if (this.byteTimeData && this.analyser.getByteTimeDomainData) {
      this.analyser.getByteTimeDomainData(this.byteTimeData);
      let sumSq = 0;
      for (let i = 0; i < this.byteTimeData.length; i++) {
        const v = (this.byteTimeData[i] - 128) / 128;
        sumSq += v * v;
      }
      loudness = clampUnit(Math.sqrt(sumSq / this.byteTimeData.length));
    } else {
      let sumSq = 0;
      for (let i = 0; i < binCount; i++) {
        const m = this.freqData[i] / 255;
        sumSq += m * m;
      }
      loudness = clampUnit(Math.sqrt(sumSq / binCount));
    }
    rawValues.loudness = loudness;

    let fluxSum = 0;
    for (let i = 0; i < binCount; i++) {
      const current = this.freqData[i] / 255;
      if (this.hasPrevious) {
        const diff = current - this.prevSpectrum[i];
        if (diff > 0) fluxSum += diff;
      }
      this.prevSpectrum[i] = current;
    }
    rawValues.onset = this.hasPrevious ? clampUnit((fluxSum / binCount) * this.onsetGain) : 0;
    this.hasPrevious = true;

    const timestamp = time !== undefined && Number.isFinite(time)
      ? time
      : this.analyser.context?.currentTime ?? 0;
    const dt = this.prevTimestamp !== undefined ? Math.max(0, timestamp - this.prevTimestamp) : 0;
    this.prevTimestamp = timestamp;
    this.travel += loudness * dt;
    rawValues.travel = this.travel;

    const values: Record<string, number> = {};
    for (const port of this.ports) {
      const raw = rawValues[port];
      if (port === 'travel' || this.smoothing === 0 || !this.prevValues) {
        values[port] = raw;
      } else {
        values[port] = this.prevValues[port] * this.smoothing + raw * (1 - this.smoothing);
      }
    }
    this.prevValues = values;

    if (this.recording && Number.isSafeInteger(frame) && frame >= 0 && !this.recordedFrames.has(frame)) {
      this.recordedFrames.set(frame, { ...values });
    }

    return { timestamp, values };
  }

  toChannelTable(sampleRate = 30): RecordedChannelTable {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
      throw new RangeError('Channel table sampleRate must be finite and positive');
    }
    if (!this.recordedFrames.size) throw new Error('No recorded audio samples to export');
    let maxFrame = 0;
    for (const frame of this.recordedFrames.keys()) {
      if (frame > maxFrame) maxFrame = frame;
    }
    const channels: Record<string, number[]> = {};
    for (const port of this.ports) channels[port] = [];
    let last: Record<string, number> | undefined;
    for (let f = 0; f <= maxFrame; f++) {
      const entry = this.recordedFrames.get(f) ?? last;
      if (entry) last = entry;
      for (const port of this.ports) channels[port].push(entry ? entry[port] : 0);
    }
    return {
      sampleRate,
      boundary: 'clamp',
      interpolation: 'linear',
      channels,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanup?.();
    if (this.ownedContext) void this.ownedContext.close();
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('WebAudioChannelSource has been disposed');
  }
}
