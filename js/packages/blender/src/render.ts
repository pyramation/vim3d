import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { RenderScene } from './export.js';

export interface BlenderRenderOptions {
  /** Blender executable (default `$BLENDER` or `blender` on PATH). */
  readonly blender?: string;
  readonly width?: number;
  readonly height?: number;
  /** Cycles samples per pixel (default 128). */
  readonly samples?: number;
  readonly denoise?: boolean;
  /** Keep the exported scene JSON here instead of a temp file. */
  readonly sceneFile?: string;
  /** Path to `vim3d_cycles.py` (default: the copy beside the CommonJS build). */
  readonly script?: string;
}

/** The Cycles scene builder shipped beside this module. */
export const cyclesScript = typeof __dirname === 'string' ? resolve(__dirname, 'python', 'vim3d_cycles.py') : 'vim3d_cycles.py';

/** Renders `scene` to a PNG at `output` with Blender in background mode. */
export async function renderWithBlender(scene: RenderScene, output: string, options: BlenderRenderOptions = {}): Promise<void> {
  const temp = options.sceneFile ? undefined : mkdtempSync(join(tmpdir(), 'vim3d-blender-'));
  const file = options.sceneFile ?? join(temp as string, 'scene.json');
  writeFileSync(file, JSON.stringify(scene));
  const settings = JSON.stringify({
    width: options.width ?? 1280, height: options.height ?? 720, samples: options.samples ?? 128, denoise: options.denoise ?? true,
  });
  const blender = options.blender ?? process.env.BLENDER ?? 'blender';
  try {
    await new Promise<void>((done, failed) => {
      const child = spawn(blender, ['--background', '--factory-startup', '--python', options.script ?? cyclesScript, '--', file, resolve(output), settings],
        { stdio: ['ignore', 'pipe', 'pipe'] });
      let log = '';
      child.stdout.on('data', chunk => { log += chunk; });
      child.stderr.on('data', chunk => { log += chunk; });
      child.on('error', failed);
      child.on('close', code => code === 0 ? done() : failed(new Error(`Blender exited with ${code}\n${log.slice(-4000)}`)));
    });
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}
