import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { DisplayTransform } from '@vim3d/core';

import { cyclesSource } from './cycles-source.js';
import type { RenderScene } from './export.js';

export interface BlenderRenderOptions {
  /** Blender executable (default `$BLENDER` or `blender` on PATH). */
  readonly blender?: string;
  readonly width?: number;
  readonly height?: number;
  /** Cycles samples per pixel (default 128). */
  readonly samples?: number;
  readonly denoise?: boolean;
  /** `GPU` uses OptiX, CUDA, HIP or oneAPI when Blender finds one (default `CPU`). */
  readonly device?: 'CPU' | 'GPU';
  /** Spot light radiant intensity (W/sr) per unit `beam intensity` (default 1000). */
  readonly beamPower?: number;
  /** Shaft radiance per unit `beam intensity` (default 1). */
  readonly beamGlow?: number;
  /** Emission strength of each beam's lens per unit intensity (default 20, 0 = no lens). */
  readonly lensGlow?: number;
  /** Fog-glow bloom around bright beams and lights, 0 (off, default) to 1. */
  readonly bloom?: number;
  /** Overrides the scene's display transform. */
  readonly viewTransform?: DisplayTransform;
  /** Keep the exported scene JSON here instead of a temp file. */
  readonly sceneFile?: string;
  /** Path to a Cycles scene builder to run instead of the bundled `vim3d_cycles.py`. */
  readonly script?: string;
}


/** Renders `scene` to a PNG at `output` with Blender in background mode. */
export async function renderWithBlender(scene: RenderScene, output: string, options: BlenderRenderOptions = {}): Promise<void> {
  const temp = mkdtempSync(join(tmpdir(), 'vim3d-blender-'));
  const file = options.sceneFile ?? join(temp, 'scene.json');
  writeFileSync(file, JSON.stringify(scene));
  let script = options.script;
  if (!script) writeFileSync(script = join(temp, 'vim3d_cycles.py'), cyclesSource);
  const out = resolve(output);
  const settings = JSON.stringify({
    width: options.width ?? 1280, height: options.height ?? 720, samples: options.samples ?? 128, denoise: options.denoise ?? true,
    device: options.device ?? 'CPU', beamPower: options.beamPower ?? 1000, beamGlow: options.beamGlow ?? 1, lensGlow: options.lensGlow ?? 20, bloom: options.bloom ?? 0,
    viewTransform: options.viewTransform,
  });
  const blender = options.blender ?? process.env.BLENDER ?? 'blender';
  try {
    await new Promise<void>((done, failed) => {
      const child = spawn(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', file, out, settings],
        { stdio: ['ignore', 'pipe', 'pipe'] });
      let log = '';
      child.stdout.on('data', chunk => { log += chunk; });
      child.stderr.on('data', chunk => { log += chunk; });
      child.on('error', failed);
      child.on('close', code => {
        if (code !== 0) failed(new Error(`Blender exited with ${code}\n${log.slice(-4000)}`));
        else if (!existsSync(out)) failed(new Error(`Blender wrote no image to ${out}\n${log.slice(-4000)}`));
        else done();
      });
    });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
