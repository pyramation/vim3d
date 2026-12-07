import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compileScene, evaluateFrame } from '@vim3d/core';

import { cyclesSource } from '../src/cycles-source';
import { toRenderScene, type RenderScene } from '../src/export';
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

function pngImageData(path: string): Buffer {
  const png = readFileSync(path);
  const data: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const size = png.readUInt32BE(offset);
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      data.push(png.subarray(offset + 8, offset + 8 + size));
    }
    offset += size + 12;
  }
  return Buffer.concat(data);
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

  it('exports the evaluated media sample and projector optics separately from meshes and beams', () => {
    const compiled = compileScene({ path: 'scene.vim3d', text: [
      'add cube',
      'node /img/media img:sequence', 'set asset "frames/slide-###.png"', 'set count 48',
      'node /obj/projector obj:projector', 'set ty 4', 'set fovY 35', 'set keystoneY 0.2',
      'connect /img/media/media /obj/projector/source',
    ].join('\n') }, { fps: 24 });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const snapshot = evaluateFrame(compiled.value, 12);
    if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
    const baseDir = join(__dirname, 'assets');
    const exported = toRenderScene(compiled.value, snapshot.value, { baseDir });
    expect(exported.meshes).toHaveLength(1);
    expect(exported.beams).toEqual([]);
    expect(exported.projectors).toEqual([expect.objectContaining({
      path: '/obj/projector', position: [0, 4, 0], fovY: 35, keystoneY: 0.2,
      source: { kind: 'sequence', asset: join(baseDir, 'frames/slide-012.png'), time: 0.5, frame: 12 },
    })]);
  });

  it('lights a surface in Cycles with an image, only within the projector throw', async () => {
    const blender = process.env.BLENDER;
    if (!blender) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-projector-'));
    try {
      writeFileSync(join(dir, 'pattern.png'), Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4r6Cg8F+BAUgAAQAmbga7NW0sEQAAAABJRU5ErkJggg==', 'base64',
      ));
      const result = compileScene({ path: join(dir, 'scene.vim3d'), text: [
        's Cam0', 'position 0 3 5', 'camera lookat 0 3 -10',
        'add cube', 'scale 1.2 0.6 0.1', 'position -6 0 -11',
        'node /img/media img:image', 'set asset pattern.png',
        'node /obj/projector obj:projector', 'set ty 3', 'set brightness 3',
        'connect /img/media/media /obj/projector/source',
      ].join('\n') });
      if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
      const snapshot = evaluateFrame(result.value, 0);
      if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
      const exported = toRenderScene(result.value, snapshot.value, { baseDir: dir });
      const render = async (name: string, projectors: RenderScene['projectors']) => {
        const path = join(dir, name + '.png');
        await renderWithBlender({ ...exported, projectors }, path, { blender, width: 48, height: 32, samples: 4, denoise: false });
        return pngImageData(path);
      };
      const blank = await render('blank', []);
      expect((await render('lit', exported.projectors)).equals(blank)).toBe(false);
      expect((await render('short', [{ ...exported.projectors[0], range: 5 }])).equals(blank)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it.each([
    ['3', 3, 12288, 1],
    ['24', 24, 12288, 7],
    ['30000/1001', 30000 / 1001, 30000, 31],
    ['24000/1001', 24000 / 1001, 120000, 3045],
  ])('projects the frame at and just past its presentation timestamp (%s fps)', async (rate, fps, timescale, index) => {
    const blender = process.env.BLENDER;
    if (!blender || ['ffmpeg', 'ffprobe'].some(name => spawnSync(name, ['-version']).status !== 0)) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-video-projector-'));
    try {
      const clip = join(dir, 'frames.mp4'), still = join(dir, 'expected.png');
      const encode = ['-v', 'error', '-nostdin'];
      execFileSync('ffmpeg', [...encode, '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=' + rate,
        '-frames:v', String(index + 2), '-c:v', 'mpeg4', '-g', '1', '-threads', '1', '-video_track_timescale', String(timescale), clip]);
      execFileSync('ffmpeg', [...encode, '-i', clip, '-vf', `select=eq(n\\,${index})`, '-frames:v', '1', '-threads', '1', still]);
      const compiled = compileScene({ path: join(dir, 'scene.vim3d'), text: [
        's Cam0', 'position 0 3 5', 'camera lookat 0 3 -10',
        'add cube', 'scale 1.2 0.6 0.1', 'position -6 0 -11',
        'node /img/media img:video', 'set asset frames.mp4',
        'node /obj/projector obj:projector', 'set ty 3', 'set brightness 3',
        'connect /img/media/media /obj/projector/source',
      ].join('\n') }, { fps });
      if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
      const snapshot = evaluateFrame(compiled.value, index);
      if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
      const exported = toRenderScene(compiled.value, snapshot.value, { baseDir: dir });
      const projector = exported.projectors![0];
      const render = async (name: string, source: typeof projector.source) => {
        const path = join(dir, name + '.png');
        await renderWithBlender({ ...exported, projectors: [{ ...projector, source }] }, path,
          { blender, width: 48, height: 32, samples: 4, denoise: false });
        return pngImageData(path);
      };
      const first = await render('first', { ...projector.source, time: 0 });
      const exact = await render('exact', projector.source);
      expect(exact.equals(first)).toBe(false);
      expect(exact.equals(await render('still', { kind: 'image', time: 0, asset: still }))).toBe(true);
      expect(exact.equals(await render('between', { ...projector.source, time: (index + 0.5) / fps }))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('lights surfaces with HDRI and Nishita and changes indirect light with bounce limits', async () => {
    const blender = process.env.BLENDER;
    if (!blender) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-gi-'));
    try {
      const rgb = Buffer.from([220, 55, 25, 130, 30, 85, 200, 129]);
      writeFileSync(join(dir, 'studio.hdr'), Buffer.concat([
        Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n'), rgb, rgb, rgb, rgb,
      ]));
      const render = async (name: string, setup: string[]) => {
        const result = compileScene({ path: join(dir, name + '.vim3d'), text: [
          ...setup, 'world sky off', 'view transform agx',
          'add camera', 'name eye', 'position 5 4 7', 'camera lookat 0 0.7 0', 'view camera eye',
          'add grid 11 11 1 -5 -5', 'diffuse 0.45 0.45 0.45 1',
          'add cube', 'scale 0.14 0.14 0.14', 'position -1.7 0 -0.7', 'diffuse 0.55 0.15 0.1 1',
          'add cube', 'scale 0.14 0.14 0.14', 'position 0.3 0 -0.7', 'metalness 1', 'roughness 0.2',
        ].join('\n') });
        if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
        const snapshot = evaluateFrame(result.value, 0);
        if ('diagnostics' in snapshot) throw new Error(JSON.stringify(snapshot.diagnostics));
        const path = join(dir, name + '.png');
        await renderWithBlender(toRenderScene(result.value, snapshot.value, { baseDir: dir }), path,
          { width: 96, height: 64, samples: 8, blender });
        return pngImageData(path);
      };
      const hdri = ['world environment hdr studio.hdr', 'world sun off'];
      const lit = await render('hdr', hdri);
      expect(lit.equals(await render('hdr-unlit', [...hdri, 'world environment intensity 0']))).toBe(false);
      expect(lit.equals(await render('hdr-zero-bounces', [...hdri, 'pathtrace bounces max 0']))).toBe(false);
      const nishita = ['world environment nishita', 'world environment elevation 35', 'world environment rotation 45'];
      expect((await render('nishita', nishita)).equals(await render('nishita-unlit',
        [...nishita, 'world environment intensity 0']))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('adds authored contact shading under a physical sky when Blender is installed', async () => {
    const blender = process.env.BLENDER;
    if (!blender) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-sky-ao-'));
    try {
      const compiled = compileScene({ path: 'scene.vim3d', text: [
        'world sky on', 'world sun off', 'world sky lighting on', 'view transform agx',
        'ao on', 'ao radius 2', 'ao strength 1',
        'add camera', 'name eye', 'position 5 4.1 6.6',
        'camera lookat 0 0.55 0', 'fovy 36', 'view camera eye',
        'add grid 11 11 1 -5 -5', 'name ground', 'diffuse 0.56 0.54 0.51 1',
        'add cube', 'position -1.7 0 -0.9', 'scale 0.16 0.2 0.15', 'diffuse 0.65 0.46 0.27 1',
        'add cube', 'position 0.15 0 -0.95', 'scale 0.12 0.13 0.12', 'diffuse 0.67 0.46 0.29 1',
      ].join('\n') });
      if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
      const frame = evaluateFrame(compiled.value, 0);
      if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
      const physical = toRenderScene(compiled.value, frame.value);
      const options = { width: 96, height: 64, samples: 4, blender };
      const on = join(dir, 'on.png');
      const off = join(dir, 'off.png');
      await renderWithBlender(physical, on, options);
      await renderWithBlender({ ...physical, ambientOcclusion: undefined }, off, options);
      expect(pngImageData(on).equals(pngImageData(off))).toBe(false);

      const ground = physical.meshes.find(mesh => mesh.name.endsWith('/ground'))!;
      const transparentPlane = {
        ...ground, name: 'transparent plane', opacity: 0,
        positions: ground.positions.map((value, i) => i % 3 === 1 ? value + 0.5 : value),
      };
      const clear = { ...physical, meshes: [ground, transparentPlane] };
      await renderWithBlender(clear, on, options);
      await renderWithBlender({ ...clear, ambientOcclusion: undefined }, off, options);
      expect(pngImageData(on).equals(pngImageData(off))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('shows the authored Nishita ground only below the horizon, independently of lighting strength', async () => {
    const blender = process.env.BLENDER;
    if (!blender) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-nishita-ground-'));
    try {
      const render = async (name: string, y: number, ...settings: string[]) => {
        const compiled = compileScene({ path: 'ground.vim3d', text: [
          'world environment nishita', 'world sun off', 'world environment intensity 0', ...settings,
          'add camera', 'name eye', 'position 0 0 6', 'camera lookat 0 ' + y + ' 0', 'fovy 20', 'view camera eye',
        ].join('\n') });
        if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
        const frame = evaluateFrame(compiled.value, 0);
        if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
        const path = join(dir, name + '.png');
        await renderWithBlender(toRenderScene(compiled.value, frame.value), path, { width: 48, height: 32, samples: 4, blender });
        return pngImageData(path);
      };
      const ground = 'world environment ground 0.3 0.2 0.1';
      expect((await render('below', -6, ground)).equals(await render('below-original', -6))).toBe(false);
      expect((await render('above', 6, ground)).equals(await render('above-original', 6))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('shows the zero-intensity environment through refractive glass when visible', async () => {
    const blender = process.env.BLENDER;
    if (!blender) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-gi-glass-'));
    try {
      const compiled = compileScene({ path: 'glass.vim3d', text: [
        'world environment nishita', 'world environment intensity 0', 'world sun off',
        'add camera', 'name eye', 'position 0 0 6', 'camera lookat 0 0 0', 'fovy 20', 'view camera eye',
        'add cube', 'scale 1 1 0.1', 'position -5 -5 0', 'diffuse 1 1 1 1',
        'transmission 1', 'ior 1.45', 'roughness 0',
      ].join('\n') });
      if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
      const frame = evaluateFrame(compiled.value, 0);
      if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
      const visible = toRenderScene(compiled.value, frame.value);
      const options = { width: 96, height: 64, samples: 8, blender };
      const on = join(dir, 'visible.png'), off = join(dir, 'hidden.png');
      await renderWithBlender(visible, on, options);
      await renderWithBlender({ ...visible, environment: { ...visible.environment!, visible: false },
        background: { zenith: [0, 0, 0], horizon: [0, 0, 0] } }, off, options);
      expect(pngImageData(on).equals(pngImageData(off))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
