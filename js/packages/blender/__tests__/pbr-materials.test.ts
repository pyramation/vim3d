import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { renderWithBlender, toRenderScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

/** Minimal 2x2 RGBA PNG encoder for testing external Cycles texture bindings. */
function makePng(rgba: readonly [number, number, number, number]): Buffer {
  const width = 2, height = 2;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      raw[row + 1 + x * 4] = rgba[0];
      raw[row + 1 + x * 4 + 1] = rgba[1];
      raw[row + 1 + x * 4 + 2] = rgba[2];
      raw[row + 1 + x * 4 + 3] = rgba[3];
    }
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 4, 'ascii');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('Blender PBR export and texture bindings', () => {
  it('exports PBR fields, vertex UVs, and resolved texture bindings', () => {
    const compiled = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name legacy',
        'diffuse 0.5 0.5 0.5 1',
        'shininess 32',
        'add cube',
        'name glass',
        'diffuse 0.9 0.95 1 1',
        'roughness 0.05',
        'metalness 0',
        'transmission 0.9',
        'ior 1.52',
        'add cube',
        'name facade',
        'texture textures/albedo.png',
        'texture normal textures/normal.png',
        'texture roughness textures/rough.png',
        'texture repeat 3 2',
        'add cube',
        'name brick',
        'texture builtin:brick',
      ].join('\n'),
    }));
    const scene = toRenderScene(compiled, value(evaluateFrame(compiled, 0)), { baseDir: '/scene/dir' });
    const byName = (name: string) => scene.meshes.find(m => m.name === `/obj/${name}`);

    const legacy = byName('legacy')!;
    expect(legacy.roughness).toBeUndefined();
    expect(legacy.metalness).toBeUndefined();
    expect(legacy.transmission).toBeUndefined();
    expect(legacy.ior).toBeUndefined();
    expect(legacy.texture).toBeUndefined();
    expect(legacy.uvs).toBeDefined();
    expect(legacy.uvs!.length).toBe((legacy.positions.length / 3) * 2);

    const glass = byName('glass')!;
    expect(glass.roughness).toBeCloseTo(0.05);
    expect(glass.metalness).toBe(0);
    expect(glass.transmission).toBeCloseTo(0.9);
    expect(glass.ior).toBeCloseTo(1.52);

    const facade = byName('facade')!;
    expect(facade.texture).toEqual({ asset: '/scene/dir/textures/albedo.png', repeat: [3, 2] });
    expect(facade.normalMap).toEqual({ asset: '/scene/dir/textures/normal.png', repeat: [3, 2] });
    expect(facade.roughnessMap).toEqual({ asset: '/scene/dir/textures/rough.png', repeat: [3, 2] });

    const brick = byName('brick')!;
    expect(brick.texture).toEqual({ asset: 'builtin:brick', repeat: [1, 1] });
  });

  it('exports multi-material extruded geometry as one watertight mesh with material groups', () => {
    const compiled = value(compileScene({
      path: 'memory',
      text: [
        'add geo',
        'name building',
        'texture builtin:brick',
        'node /geo/b geo:extrude',
        'set footprint [[0,0],[4,0],[4,4],[0,4]]',
        'set height 6',
        'set roof "builtin:stone"',
        'connect /geo/b/geometry /obj/building/geometry',
      ].join('\n'),
    }));
    const scene = toRenderScene(compiled, value(evaluateFrame(compiled, 0)));
    expect(scene.meshes).toHaveLength(1);
    const mesh = scene.meshes[0]!;
    expect(mesh.materials?.map(m => m.texture?.asset).sort()).toEqual(['builtin:brick', 'builtin:stone']);
    expect(mesh.groups?.length).toBeGreaterThanOrEqual(2);
  });

  it('exports the referenced material slot when all groups share a non-zero slot', () => {
    const compiled = value(compileScene({
      path: 'memory',
      text: [
        'add geo',
        'name tower',
        'node /geo/s geo:stack',
        'set footprint [[0,0],[4,0],[4,4],[0,4]]',
        'set storeys [{"height":4,"material":"builtin:brick"}]',
        'set roof "builtin:brick"',
        'connect /geo/s/geometry /obj/tower/geometry',
      ].join('\n'),
    }));
    const scene = toRenderScene(compiled, value(evaluateFrame(compiled, 0)));
    expect(scene.meshes).toHaveLength(1);
    expect(scene.meshes[0]!.texture?.asset).toBe('builtin:brick');
  });

  it('renders PBR glass, metal, builtin and external textures in Blender Cycles when blender is installed', async () => {
    if (!process.env.BLENDER) return;
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-pbr-'));
    try {
      writeFileSync(join(dir, 'albedo.png'), makePng([210, 180, 140, 255]));
      writeFileSync(join(dir, 'normal.png'), makePng([128, 128, 255, 255]));
      writeFileSync(join(dir, 'rough.png'), makePng([180, 180, 180, 255]));

      const compiled = value(compileScene({
        path: join(dir, 'scene.vim3d'),
        text: [
          'add cam',
          'position 0 2 6',
          'camera lookat 0 0.5 0',
          'add light',
          'light dir',
          'position 4 8 4',
          'add cube',
          'name glass',
          'position -1.6 0.5 0',
          'diffuse 0.9 0.96 1 1',
          'roughness 0.05',
          'transmission 0.9',
          'ior 1.52',
          'add cube',
          'name wall',
          'position 0 0.5 0',
          'texture albedo.png',
          'texture normal normal.png',
          'texture roughness rough.png',
          'texture repeat 2 2',
          'add cube',
          'name brick',
          'position 1.6 0.5 0',
          'texture builtin:brick',
          'roughness 0.7',
          'metalness 0.1',
        ].join('\n'),
      }));
      const renderScene = toRenderScene(compiled, value(evaluateFrame(compiled, 0)), { baseDir: dir });
      const out = join(dir, 'out.png');
      await renderWithBlender(renderScene, out, { width: 160, height: 90, samples: 4, denoise: false, blender: process.env.BLENDER });
      const png = readFileSync(out);
      expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
      expect(png.length).toBeGreaterThan(500);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
