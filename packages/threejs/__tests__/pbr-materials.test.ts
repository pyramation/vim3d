import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { DataTexture, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, NoColorSpace, SRGBColorSpace } from 'three';

import { Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

describe('PBR materials and texture maps in Three.js', () => {
  it('uses MeshPhysicalMaterial for PBR fields and MeshPhongMaterial for legacy scenes', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name legacy',
        'diffuse 0.4 0.4 0.4 1',
        'specular 0.5 0.5 0.5 1',
        'shininess 64',
        'add cube',
        'name glass',
        'diffuse 0.9 0.95 1 1',
        'roughness 0.08',
        'metalness 0',
        'transmission 0.92',
        'ior 1.52',
        'add cube',
        'name chrome',
        'roughness 0.15',
        'metalness 1',
      ].join('\n'),
    }));
    const adapter = new Vim3DThreeScene();
    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));

    const legacy = adapter.getObject('/obj/legacy') as Mesh;
    expect(legacy.material).toBeInstanceOf(MeshPhongMaterial);
    expect((legacy.material as MeshPhongMaterial).shininess).toBe(64);

    const glass = adapter.getObject('/obj/glass') as Mesh;
    expect(glass.material).toBeInstanceOf(MeshPhysicalMaterial);
    const glassMat = glass.material as MeshPhysicalMaterial;
    expect(glassMat.roughness).toBeCloseTo(0.08);
    expect(glassMat.metalness).toBe(0);
    expect(glassMat.transmission).toBeCloseTo(0.92);
    expect(glassMat.ior).toBeCloseTo(1.52);

    const chrome = adapter.getObject('/obj/chrome') as Mesh;
    expect(chrome.material).toBeInstanceOf(MeshPhysicalMaterial);
    const chromeMat = chrome.material as MeshPhysicalMaterial;
    expect(chromeMat.roughness).toBeCloseTo(0.15);
    expect(chromeMat.metalness).toBe(1);

    adapter.dispose();
  });

  it('binds base-color, normal and roughness textures with linear color space for data maps', () => {
    const loaded: string[] = [];
    const adapter = new Vim3DThreeScene({
      loadTexture: asset => {
        loaded.push(asset);
        const tex = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
        tex.colorSpace = SRGBColorSpace;
        return tex;
      },
    });
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name wall',
        'texture wall_albedo.png',
        'texture normal wall_normal.png',
        'texture roughness wall_rough.png',
        'texture repeat 2 3',
      ].join('\n'),
    }));
    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
    const wall = adapter.getObject('/obj/wall') as Mesh;
    expect(wall.material).toBeInstanceOf(MeshPhysicalMaterial);
    const mat = wall.material as MeshPhysicalMaterial;
    expect(mat.roughness).toBe(1);
    expect(mat.map?.colorSpace).toBe(SRGBColorSpace);
    expect(mat.normalMap?.colorSpace).toBe(NoColorSpace);
    expect(mat.roughnessMap?.colorSpace).toBe(NoColorSpace);
    expect(mat.map?.repeat.toArray()).toEqual([2, 3]);
    expect(mat.normalMap?.repeat.toArray()).toEqual([2, 3]);
    expect(mat.roughnessMap?.repeat.toArray()).toEqual([2, 3]);
    expect(loaded).toEqual(['wall_albedo.png', 'wall_normal.png', 'wall_rough.png']);
    adapter.dispose();
  });

  it('upgrades a mesh material from Phong to Physical on a timed PBR edit', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name box',
        'diffuse 0.5 0.5 0.5 1',
        'at 1 s box',
        'at 1 roughness 0.2',
      ].join('\n'),
    }));
    const adapter = new Vim3DThreeScene();
    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
    const box = adapter.getObject('/obj/box') as Mesh;
    expect(box.material).toBeInstanceOf(MeshPhongMaterial);

    adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
    expect(adapter.getObject('/obj/box')).toBe(box);
    expect(box.material).toBeInstanceOf(MeshPhysicalMaterial);
    expect((box.material as MeshPhysicalMaterial).roughness).toBeCloseTo(0.2);
    adapter.dispose();
  });
});
