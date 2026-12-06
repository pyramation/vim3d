import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cyclesSource } from '../src/cycles-source';
import type { RenderScene } from '../src/export';
import { renderWithBlender } from '../src/render';

const scene: RenderScene = {
  version: 1, frame: 0, meshes: [], lights: [], fill: { c0: [0, 0, 0], c1: [0, 0, 0] },
  background: { zenith: [0, 0, 0], horizon: [0, 0, 0] },
};

function fakeBlender(dir: string, code = 0, write = true): string {
  const path = join(dir, 'blender');
  writeFileSync(path, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(join(dir, 'args.json'))}, JSON.stringify({ args, scene: fs.readFileSync(args[args.indexOf('--') + 1], 'utf8') }));
if (${code}) { console.error('boom'); process.exit(${code}); }
if (${write}) fs.writeFileSync(args[args.indexOf('--') + 2], 'png');
`);
  chmodSync(path, 0o755);
  return path;
}

describe('renderWithBlender', () => {
  it('runs Blender in background with the scene, output and Cycles settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-blender-test-'));
    await renderWithBlender(scene, join(dir, 'out.png'), { blender: fakeBlender(dir), samples: 8, width: 64, height: 32, denoise: false, script: 'cycles.py' });
    const { args, scene: written } = JSON.parse(readFileSync(join(dir, 'args.json'), 'utf8'));
    expect(args.slice(0, 7)).toEqual(['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'cycles.py', '--']);
    expect(args[8]).toBe(join(dir, 'out.png'));
    expect(JSON.parse(args[9])).toEqual({ width: 64, height: 32, samples: 8, denoise: false, device: 'CPU', beamPower: 1000, beamGlow: 1, lensGlow: 20, bloom: 0 });
    expect(JSON.parse(written)).toEqual(scene);
    expect(existsSync(args[7])).toBe(false);
  });

  it('sends a display transform override separately from the authored scene', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-blender-test-'));
    await renderWithBlender({ ...scene, displayTransform: 'agx' }, join(dir, 'out.png'), {
      blender: fakeBlender(dir), viewTransform: 'standard',
    });
    const { args, scene: written } = JSON.parse(readFileSync(join(dir, 'args.json'), 'utf8'));
    expect(JSON.parse(args[9]).viewTransform).toBe('standard');
    expect(JSON.parse(written).displayTransform).toBe('agx');
  });

  it('keeps the scene file when asked and reports Blender failures with its log', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-blender-test-'));
    const sceneFile = join(dir, 'scene.json');
    await expect(renderWithBlender(scene, join(dir, 'out.png'), { blender: fakeBlender(dir, 3), sceneFile })).rejects.toThrow(/boom/);
    expect(JSON.parse(readFileSync(sceneFile, 'utf8'))).toEqual(scene);
  });

  it('rejects a zero exit that wrote no image and runs the bundled script by default', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-blender-test-'));
    await expect(renderWithBlender(scene, join(dir, 'out.png'), { blender: fakeBlender(dir, 0, false) })).rejects.toThrow(/no image/);
    const { args } = JSON.parse(readFileSync(join(dir, 'args.json'), 'utf8'));
    expect(args[5]).toMatch(/vim3d_cycles\.py$/);
  });

  it('bundles the current python/vim3d_cycles.py', () => {
    expect(cyclesSource).toBe(readFileSync(join(__dirname, '../python/vim3d_cycles.py'), 'utf8'));
  });
});
