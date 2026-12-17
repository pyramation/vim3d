#!/usr/bin/env node
import { closeSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

import { assets } from '@vim3d/assets';
import { type CompiledScene, compileScene, type Diagnostic, evaluateFrame, type FrameSnapshot } from '@vim3d/core';
import { ElevationSources } from '@vim3d/tiles';

import { runPhoto } from './photo-command.js';
import { sceneReader } from './read-scene.js';
import { renderPngs } from './render.js';
import { tileGeoJSON } from './tile.js';
import { loadUsed } from './use.js';
import { view } from './view.js';

const usage = `Usage:
  vim3d-cli tile <input.geojson> --out <new-dir> --origin <lat,lon,elevation>
      [--max-features <count>] [--max-positions <count>] [--max-depth <n>]
  vim3d-cli check <scene> [--fps <fps>] [--frame-count <count>]
  Any of check, eval, render and view: [--use <module.mjs>]... adds a project's own asset package
  vim3d-cli eval <scene> [--frame <n> | --frames <start:end>]
      [--fps <fps>] [--frame-count <count>] [-o, --output <file>]
  vim3d-cli render <scene> --t <progress,...> --out <dir>
      [--camera <name>] [--frame <n>] [--fps <fps>] [--frame-count <count>] [--browser <executable>]
  vim3d-cli render <scene> --frames <start-end[:step]> --out <dir>
      [--camera <name>] [--fps <fps>] [--frame-count <count>] [--browser <executable>]
  Render quality (either render form):
      [--ao|--no-ao] [--ao-radius <units>] [--ao-strength <0..1>] [--ao-samples <1..64>]
      [--ao-resolution-scale <0..1>] [--shadow-map-size <256..8192>]
      [--size <width>x<height>]
  vim3d-cli view <scene> [--blocks [--tex <file>]] [--port <port>] [--host <host>]
      [--builders <module.mjs>] [--no-open] [--no-controls] [--fps <fps>] [--frame-count <count>]
  vim3d-cli photo <image> --source <buildings.pmtiles|buildings.fgb URL> --out <dir>
      [--heading <degrees>] [--pitch <degrees>] [--range <metres>] [--zoom <n>]
      [--layers <layer,...>] [--height-field <property>] [--browser <executable>]
      [--terrain <Terrarium XYZ URL>] [--beam-origin <lat,lon,height>] [--beam-target <lat,lon>]
      [--beam-clearance <metres above target>] [--beam-mask <normalized x,y pairs>]
      [--beam-target-label <label>] [--wide-landmark <lat,lon,label>]
      Use --flag=value for coordinates starting with a minus sign (e.g. --beam-target=-37.8,144.9).`;

function report(diagnostics: readonly Diagnostic[]): number {
  for (const { source, code, message, dependencyPath } of diagnostics) {
    const location = source ? `${source.file}:${source.line}: ` : '';
    const chain = dependencyPath?.length ? ` (${dependencyPath.join(' -> ')})` : '';
    console.error(`${location}[${code}] ${message}${chain}`);
  }
  return 1;
}

function frameNumber(value: string): number {
  const frame = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(frame)) {
    throw new Error(`Invalid frame number: ${value}`);
  }
  return frame;
}

async function writeRange(scene: CompiledScene, first: FrameSnapshot, end: number, output?: string): Promise<number> {
  const indent = (snapshot: FrameSnapshot) => '  ' + JSON.stringify(snapshot, null, 2).replaceAll('\n', '\n  ');
  const chunks = ['[\n' + indent(first)];
  for (let frame = first.frame + 1; frame <= end; frame++) {
    const snapshot = evaluateFrame(scene, frame);
    if ('diagnostics' in snapshot) return report(snapshot.diagnostics);
    chunks.push(',\n' + indent(snapshot.value));
  }
  chunks.push('\n]\n');

  if (output === undefined) {
    await pipeline(chunks, process.stdout, { end: false });
  } else {
    const file = openSync(output, 'w');
    try {
      for (const chunk of chunks) writeFileSync(file, chunk);
    } finally {
      closeSync(file);
    }
  }
  return 0;
}

async function run([command, ...args]: string[]): Promise<number> {
  if ((command === '--help' || command === '-h') && !args.length) {
    console.log(usage);
    return 0;
  }
  if (command === 'photo') return runPhoto(args, usage, report);
  if (command === 'tile') {
    const tileArgs: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--') {
        tileArgs.push(...args.slice(i));
        break;
      }
      if (arg === '--origin' && /^-\d|^-\.\d/.test(args[i + 1] ?? '')) tileArgs.push(`--origin=${args[++i]}`);
      else tileArgs.push(arg);
    }
    const { values, positionals } = parseArgs({ args: tileArgs, allowPositionals: true, options: {
      help: { type: 'boolean', short: 'h' }, out: { type: 'string' }, origin: { type: 'string' },
      'max-features': { type: 'string' }, 'max-positions': { type: 'string' }, 'max-depth': { type: 'string' },
    } });
    if (values.help) {
      console.log(usage);
      return 0;
    }
    if (positionals.length !== 1 || !values.out || !values.origin) throw new Error(usage);
    const parts = values.origin.split(',');
    const [lat, lon, elevation] = parts.map(Number);
    if (parts.length !== 3 || parts.some(part => !part.trim() || !Number.isFinite(Number(part))) ||
        Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Invalid --origin: expected lat,lon,elevation');
    const maxFeatures = frameNumber(values['max-features'] ?? '500');
    const maxPositions = frameNumber(values['max-positions'] ?? '50000');
    const maxDepth = frameNumber(values['max-depth'] ?? '16');
    if (!maxFeatures || !maxPositions || maxDepth > 24) throw new Error('Expected positive tile limits and --max-depth in [0, 24]');
    tileGeoJSON(resolve(positionals[0]), resolve(values.out), { lat, lon, elevation }, { maxFeatures, maxPositions, maxDepth });
    return 0;
  }
  if (command !== 'check' && command !== 'eval' && command !== 'view' && command !== 'render') throw new Error(usage);

  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      fps: { type: 'string' },
      'frame-count': { type: 'string' },
      use: { type: 'string', multiple: true },
      ...(command === 'eval' ? {
        frame: { type: 'string' },
        frames: { type: 'string' },
        output: { type: 'string', short: 'o' },
      } as const : {}),
      ...(command === 'render' ? {
        frame: { type: 'string' },
        frames: { type: 'string' },
        t: { type: 'string' },
        out: { type: 'string' },
        camera: { type: 'string' },
        browser: { type: 'string' },
        ao: { type: 'boolean' },
        'no-ao': { type: 'boolean' },
        'ao-radius': { type: 'string' },
        'ao-strength': { type: 'string' },
        'ao-samples': { type: 'string' },
        'ao-resolution-scale': { type: 'string' },
        'shadow-map-size': { type: 'string' },
        size: { type: 'string' },
      } as const : {}),
      ...(command === 'view' ? {
        blocks: { type: 'boolean' },
        builders: { type: 'string' },
        tex: { type: 'string' },
        port: { type: 'string' },
        host: { type: 'string' },
        'no-open': { type: 'boolean' },
        'no-controls': { type: 'boolean' },
      } as const : {}),
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (positionals.length !== 1) throw new Error(usage);

  const path = resolve(positionals[0]);
  const base = dirname(path);
  const fps = values.fps === undefined ? undefined : Number(values.fps);
  const frameCount = values['frame-count'] === undefined ? undefined : frameNumber(values['frame-count']);

  if (command === 'view') {
    if (values.builders !== undefined && values.blocks) throw new Error('--builders requires the Three.js viewer');
    if (values.use?.length && values.blocks) throw new Error('--use requires the Three.js viewer');
    if (values.tex !== undefined && !values.blocks) throw new Error('--tex requires --blocks');
    if (values.port !== undefined && !(/^\d+$/.test(values.port) && Number(values.port) <= 65535)) {
      throw new Error(`Invalid port: ${values.port}`);
    }
    return view({
      scene: path, blocks: values.blocks, builders: values.builders, use: values.use, tex: values.tex, host: values.host, open: !values['no-open'], controls: !values['no-controls'],
      port: values.port === undefined ? undefined : Number(values.port), fps, frameCount, report,
    });
  }

  let start = 0;
  let end = 0;
  let step = 1;
  if (values.frames !== undefined) {
    if (values.frame !== undefined) throw new Error('Use either --frame or --frames, not both');
    if (command === 'render') {
      const range = /^(\d+)-(\d+)(?::(\d+))?$/.exec(values.frames);
      if (!range) throw new Error('Expected --frames <start-end[:step]>');
      start = frameNumber(range[1]);
      end = frameNumber(range[2]);
      if (range[3] !== undefined) step = frameNumber(range[3]);
      if (step === 0) throw new Error('Frame step must be positive');
    } else {
      const bounds = values.frames.split(':');
      if (bounds.length !== 2) throw new Error('Expected --frames <start:end>');
      [start, end] = bounds.map(frameNumber);
    }
    if (start > end) throw new Error('Frame range must be in ascending order');
  } else if (values.frame !== undefined) {
    start = end = frameNumber(values.frame);
  }

  const text = new TextDecoder().decode(readFileSync(path));
  const elevation = new ElevationSources();
  const used = await loadUsed(values.use);
  const scene = compileScene({ path, text }, { fps, frameCount, readFile: sceneReader(path), contexts: elevation.contexts(used.contexts(assets())) });
  if ('diagnostics' in scene) return report(scene.diagnostics);
  if (command === 'check') return 0;
  await elevation.load(scene.value, { signal: AbortSignal.timeout(45_000) });
  if (command === 'render') {
    if (!values.out || (values.t === undefined) === (values.frames === undefined)) {
      throw new Error('render requires --out <dir> and exactly one of --t <progress,...> or --frames <start-end[:step]>');
    }
    const clipLength = scene.value.frameCount;
    if (values.frames !== undefined && clipLength !== undefined && end >= clipLength) {
      return report([{ code: 'invalid-frame', message: 'Frame is outside the scene: ' + end }]);
    }
    const progress = values.t?.split(',').map(text => {
      const value = Number(text);
      if (!text.trim() || !Number.isFinite(value) || value < 0 || value > 1) {
        throw new Error('Invalid camera path progress (expected 0 to 1): ' + text);
      }
      return value;
    });
    const name = values.camera ?? scene.value.view?.camera ?? 'Cam0';
    const camera = name.startsWith('/') ? name : '/obj/' + name;
    const count = progress?.length ?? Math.floor((end - start) / step) + 1;
    const frameAt = (index: number) => progress
      ? evaluateFrame(scene.value, start, { cameraProgress: { camera, progress: progress[index] }, deterministic: true })
      : evaluateFrame(scene.value, start + index * step, { deterministic: true });
    const digits = progress ? 1 : Math.max(4, String(count).length);
    const quality = (key: keyof typeof values, valid: (value: number) => boolean): number | undefined => {
      const input = values[key];
      if (typeof input !== 'string') return;
      const value = Number(input);
      if (!input.trim() || !Number.isFinite(value) || !valid(value)) throw new Error('Invalid --' + key + ': ' + input);
      return value;
    };
    const radius = quality('ao-radius', x => x > 0);
    const strength = quality('ao-strength', x => x >= 0 && x <= 1);
    const samples = quality('ao-samples', x => Number.isInteger(x) && x >= 1 && x <= 64);
    const resolutionScale = quality('ao-resolution-scale', x => x > 0 && x <= 1);
    const shadowMapSize = quality('shadow-map-size', x => Number.isInteger(x) && x >= 256 && x <= 8192 && (x & (x - 1)) === 0);
    const ambientOcclusion = values['no-ao'] ? false : [radius, strength, samples, resolutionScale].some(x => x !== undefined)
      ? { radius, strength, samples, resolutionScale } : values.ao;
    // The picture is 960 by 540 unless a size is given.
    let size: readonly [number, number] | undefined;
    if (typeof values.size === 'string') {
      const [, wide, high] = /^(\d{1,5})x(\d{1,5})$/.exec(values.size) ?? [];
      const valid = (side: number) => side >= 16 && side <= 8192;
      if (!valid(Number(wide)) || !valid(Number(high))) throw new Error('Invalid --size: ' + values.size + ' (use <width>x<height>, each from 16 to 8192)');
      size = [Number(wide), Number(high)];
    }
    const diagnostics = await renderPngs(
      { count, camera, background: scene.value.view?.backgroundColor, ambientOcclusion, shadowMapSize, ...(size && { size }) },
      frameAt, base, values.out, values.browser, digits,
    );
    return diagnostics ? report(diagnostics) : 0;
  }

  const clipLength = scene.value.frameCount;
  const snapshot = evaluateFrame(scene.value, clipLength !== undefined && end >= clipLength ? end : start);
  if ('diagnostics' in snapshot) return report(snapshot.diagnostics);
  if (values.frames !== undefined) return writeRange(scene.value, snapshot.value, end, values.output);

  const json = JSON.stringify(snapshot.value, null, 2) + '\n';
  if (values.output !== undefined) writeFileSync(values.output, json);
  else process.stdout.write(json);
  return 0;
}

void run(process.argv.slice(2)).then(code => {
  process.exitCode = code;
}, error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
