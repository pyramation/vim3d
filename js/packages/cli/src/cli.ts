#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

import { type CompiledScene, compileScene, type Diagnostic, evaluateFrame, type FrameSnapshot } from '@vim3d/core';

const usage = `Usage:
  vim3d-cli check <scene> [--fps <fps>] [--frame-count <count>]
  vim3d-cli eval <scene> [--frame <n> | --frames <start:end>]
      [--fps <fps>] [--frame-count <count>] [-o, --output <file>]`;

function readAsset(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw error;
  }
}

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
  let diagnostics: readonly Diagnostic[] | undefined;
  const indent = (snapshot: FrameSnapshot) => '  ' + JSON.stringify(snapshot, null, 2).replaceAll('\n', '\n  ');

  function* chunks(): Generator<string> {
    yield '[\n' + indent(first);
    for (let frame = first.frame + 1; frame <= end; frame++) {
      const snapshot = evaluateFrame(scene, frame);
      if ('diagnostics' in snapshot) {
        diagnostics = snapshot.diagnostics;
        return;
      }
      yield ',\n' + indent(snapshot.value);
    }
    yield '\n]\n';
  }

  if (output === undefined) {
    await pipeline(chunks(), process.stdout, { end: false });
  } else {
    const temp = join(dirname(output), `.vim3d-cli-${randomUUID()}.tmp`);
    const file = await open(temp, 'wx', 0o600);
    try {
      await pipeline(chunks(), file.createWriteStream());
      if (!diagnostics) await rename(temp, output);
    } finally {
      await rm(temp, { force: true });
    }
  }
  return diagnostics ? report(diagnostics) : 0;
}

async function run([command, ...args]: string[]): Promise<number> {
  if ((command === '--help' || command === '-h') && !args.length) {
    console.log(usage);
    return 0;
  }
  if (command !== 'check' && command !== 'eval') throw new Error(usage);

  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      fps: { type: 'string' },
      'frame-count': { type: 'string' },
      ...(command === 'eval' ? {
        frame: { type: 'string' },
        frames: { type: 'string' },
        output: { type: 'string', short: 'o' },
      } as const : {}),
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (positionals.length !== 1) throw new Error(usage);

  let start = 0;
  let end = 0;
  if (values.frames !== undefined) {
    if (values.frame !== undefined) throw new Error('Use either --frame or --frames, not both');
    const bounds = values.frames.split(':');
    if (bounds.length !== 2) throw new Error('Expected --frames <start:end>');
    [start, end] = bounds.map(frameNumber);
    if (start > end) throw new Error('Frame range must be in ascending order');
  } else if (values.frame !== undefined) {
    start = end = frameNumber(values.frame);
  }

  const path = resolve(positionals[0]);
  const base = dirname(path);
  const text = new TextDecoder().decode(readFileSync(path));
  const scene = compileScene({ path, text }, {
    fps: values.fps === undefined ? undefined : Number(values.fps),
    frameCount: values['frame-count'] === undefined ? undefined : frameNumber(values['frame-count']),
    readFile: file => readAsset(resolve(base, file)),
  });
  if ('diagnostics' in scene) return report(scene.diagnostics);
  if (command === 'check') return 0;

  const { frameCount } = scene.value;
  const snapshot = evaluateFrame(scene.value, frameCount !== undefined && end >= frameCount ? end : start);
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
