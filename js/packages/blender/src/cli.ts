#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { compileScene, evaluateFrame } from '@vim3d/core';

import { toRenderScene } from './export.js';
import { renderWithBlender } from './render.js';

const usage = `Usage: vim3d-blender <scene.vim3d> -o <out.png> [options]
  --frame N        frame to render (default 0)
  --width N        image width (default 1280)
  --height N       image height (default 720)
  --samples N      Cycles samples (default 128)
  --no-denoise     turn off the denoiser
  --blender PATH   Blender executable (default $BLENDER or blender)
  --scene FILE     also write the exported render scene JSON`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true, options: {
      out: { type: 'string', short: 'o' }, frame: { type: 'string' }, width: { type: 'string' }, height: { type: 'string' },
      samples: { type: 'string' }, 'no-denoise': { type: 'boolean' }, blender: { type: 'string' }, scene: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length !== 1 || !values.out) {
    console.error(usage);
    return values.help ? 0 : 2;
  }
  const integer = (value: string | undefined, fallback: number, label: string) => {
    if (value === undefined) return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new Error(`Expected a non-negative integer for --${label}`);
    return n;
  };
  const path = resolve(positionals[0]);
  const text = readFileSync(path, 'utf8');
  const compiled = compileScene({ path, text }, { readFile: (file: string) => readFileSync(resolve(dirname(path), file)) });
  if ('diagnostics' in compiled) {
    for (const d of compiled.diagnostics) console.error(`${d.source?.file ?? path}:${d.source?.line ?? 0}: ${d.code}: ${d.message}`);
    return 1;
  }
  const frame = evaluateFrame(compiled.value, integer(values.frame, 0, 'frame'));
  if ('diagnostics' in frame) {
    for (const d of frame.diagnostics) console.error(`${d.code}: ${d.message}`);
    return 1;
  }
  await renderWithBlender(toRenderScene(compiled.value, frame.value), values.out, {
    width: integer(values.width, 1280, 'width'), height: integer(values.height, 720, 'height'),
    samples: integer(values.samples, 128, 'samples'), denoise: !values['no-denoise'],
    ...(values.blender && { blender: values.blender }), ...(values.scene && { sceneFile: values.scene }),
  });
  return 0;
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, (error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
