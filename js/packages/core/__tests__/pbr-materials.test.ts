import {
  compileScene, evaluateFrame, fromStorageGraph,   type Result,
  serializeStorageGraph, toStorageGraph,
} from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

describe('PBR material fields and texture bindings', () => {
  it('authors roughness, metalness, transmission and ior and omits them when unused', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name legacy',
        'diffuse 0.4 0.4 0.4 1',
        'specular 0.5 0.5 0.5 1',
        'shininess 100',
        'add cube',
        'name glass',
        'diffuse 0.9 0.96 1 1',
        'roughness 0.05',
        'transmission 0.92',
        'ior 1.52',
        'add cube',
        'name metal',
        'roughness 0',
        'metalness 1',
        'add cube',
        'name auto_ior',
        'transmission 0.8',
      ].join('\n'),
    }));
    const snapshot = value(evaluateFrame(scene, 0));
    const mat = (name: string) => snapshot.objects.find(o => o.path === '/obj/' + name)!.material!;

    expect(mat('legacy')).toMatchObject({ shininess: 100 });
    expect(mat('legacy').roughness).toBeUndefined();
    expect(mat('legacy').metalness).toBeUndefined();
    expect(mat('legacy').transmission).toBeUndefined();
    expect(mat('legacy').ior).toBeUndefined();

    expect(mat('glass')).toMatchObject({ roughness: 0.05, transmission: 0.92, ior: 1.52 });
    expect(mat('glass').metalness).toBeUndefined();

    expect(mat('metal')).toMatchObject({ roughness: 0, metalness: 1 });
    expect(mat('metal').transmission).toBeUndefined();

    expect(mat('auto_ior')).toMatchObject({ transmission: 0.8, ior: 1.5 });
  });

  it('rejects out-of-range PBR values and non-geometry subjects', () => {
    const cases = [
      'add cube\nroughness -0.1',
      'add cube\nroughness 1.1',
      'add cube\nmetalness -0.01',
      'add cube\nmetalness 2',
      'add cube\ntransmission 1.5',
      'add cube\nior 0.9',
      'add camera\nroughness 0.5',
      'add light\nmetalness 0.5',
    ];
    for (const text of cases) {
      const result = compileScene({ path: 'memory', text });
      expect('diagnostics' in result).toBe(true);
    }
  });

  it('supports timed edits and expr drivers on PBR scalar ports', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name panel',
        'roughness 0.2',
        'at 2 s panel',
        'at 2 roughness 0.75',
        'at 2 metalness 0.8',
        'add cube',
        'name driven',
        'expr /obj/driven/roughness "0.1 + 0.5 * $F"',
        'expr /obj/driven/ior "1.2 + 0.5 * $F"',
      ].join('\n'),
    }));
    const f0 = value(evaluateFrame(scene, 0));
    const f2 = value(evaluateFrame(scene, 2));
    const f3 = value(evaluateFrame(scene, 3));

    const panel0 = f0.objects.find(o => o.path === '/obj/panel')!.material!;
    const panel2 = f2.objects.find(o => o.path === '/obj/panel')!.material!;
    expect(panel0.roughness).toBeCloseTo(0.2);
    expect(panel0.metalness).toBeUndefined();
    expect(panel2.roughness).toBeCloseTo(0.75);
    expect(panel2.metalness).toBeCloseTo(0.8);

    const driven0 = f0.objects.find(o => o.path === '/obj/driven')!.material!;
    const driven3 = f3.objects.find(o => o.path === '/obj/driven')!.material!;
    expect(driven0.roughness).toBeCloseTo(0.1);
    expect(driven0.ior).toBeCloseTo(1.2);
    expect(driven3.roughness).toBe(1); // clamped to [0, 1]
    expect(driven3.ior).toBeCloseTo(2.7);
  });

  it('binds normal and roughness texture maps with shared repeat and clears them with none', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name wall',
        'texture textures/albedo.png',
        'texture normal textures/normal.png',
        'texture roughness textures/rough.png',
        'texture repeat 3 2',
        'at 1 s wall',
        'at 1 texture normal none',
        'at 1 texture roughness none',
      ].join('\n'),
    }));
    const f0 = value(evaluateFrame(scene, 0)).objects.find(o => o.path === '/obj/wall')!.material!;
    expect(f0.texture).toEqual({ asset: 'textures/albedo.png', repeat: [3, 2] });
    expect(f0.normalMap).toEqual({ asset: 'textures/normal.png', repeat: [3, 2] });
    expect(f0.roughnessMap).toEqual({ asset: 'textures/rough.png', repeat: [3, 2] });

    const f1 = value(evaluateFrame(scene, 1)).objects.find(o => o.path === '/obj/wall')!.material!;
    expect(f1.texture).toEqual({ asset: 'textures/albedo.png', repeat: [3, 2] });
    expect(f1.normalMap).toBeUndefined();
    expect(f1.roughnessMap).toBeUndefined();
  });

  it('rejects PBR commands on curves and emits PBR fields when bounded by range', () => {
    expect(compileScene({ path: 'memory', text: 'begin\n0 0 0\n1 0 0\nend\nroughness 0.5' })).toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'invalid-subject' })],
    });
    const ranged = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name box',
        'range /obj/box/roughness 0 0.4',
      ].join('\n'),
    }));
    const mat = value(evaluateFrame(ranged, 0)).objects.find(o => o.path === '/obj/box')!.material!;
    expect(mat.roughness).toBeCloseTo(0.4);
  });

  it('round-trips PBR fields and texture maps through storage graphs', () => {
    const original = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name facade',
        'diffuse 0.8 0.8 0.8 1',
        'roughness 0.35',
        'metalness 0.1',
        'transmission 0.5',
        'ior 1.45',
        'texture builtin:concrete',
        'texture normal custom_n.png',
        'texture roughness custom_r.png',
        'texture repeat 2 4',
      ].join('\n'),
    }));
    const stored = toStorageGraph(original);
    const loaded = value(fromStorageGraph(JSON.parse(serializeStorageGraph(stored))));
    expect(value(evaluateFrame(loaded, 0)).objects.find(o => o.path === '/obj/facade')!.material)
      .toEqual(value(evaluateFrame(original, 0)).objects.find(o => o.path === '/obj/facade')!.material);
  });

  it('authors semantic material tags, edits them in timed events and round-trips them', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: [
        'add cube',
        'name bay',
        'tag water shore water',
        'at 2 s bay',
        'at 2 tag road hold',
        'at 3 tag none',
        'add cube',
        'name plain',
        'begin\n0 0 0\n1 0 0\nend',
        'name line',
        'tag route',
      ].join('\n'),
    }, { frameCount: 4 }));
    const mat = (target: typeof scene, frame: number, name: string) =>
      value(evaluateFrame(target, frame)).objects.find(o => o.path === '/obj/' + name)!.material!;
    expect(mat(scene, 0, 'bay').tags).toEqual(['shore', 'water']);
    expect(mat(scene, 2, 'bay').tags).toEqual(['hold', 'road']);
    expect(mat(scene, 3, 'bay').tags).toBeUndefined();
    expect(mat(scene, 0, 'plain').tags).toBeUndefined();
    expect(mat(scene, 0, 'line').tags).toEqual(['route']);

    const loaded = value(fromStorageGraph(JSON.parse(serializeStorageGraph(toStorageGraph(scene)))));
    for (const frame of [0, 2, 3]) expect(mat(loaded, frame, 'bay')).toEqual(mat(scene, frame, 'bay'));

    for (const text of ['add cube\ntag', 'add cube\ntag Water', 'add cube\ntag water none', 'add cube\ntag 1st', 'add light\ntag water']) {
      expect(compileScene({ path: 'memory', text })).toMatchObject({
        diagnostics: [expect.objectContaining({ code: expect.stringMatching(/^invalid-(operands|subject)$/) })],
      });
    }
  });

  it('hides and shows geometry, in timed events too, and round-trips it', () => {
    const scene = value(compileScene({
      path: 'memory',
      text: ['add cube', 'name wall', 'tag section', 'hide', 'at 2 s wall', 'at 2 show', 'at 3 hide', 'add cube', 'name plain'].join('\n'),
    }, { frameCount: 4 }));
    const visible = (target: typeof scene, frame: number, name: string) =>
      value(evaluateFrame(target, frame)).objects.find(o => o.path === '/obj/' + name)!.visible;
    expect([0, 2, 3].map(frame => visible(scene, frame, 'wall'))).toEqual([false, true, false]);
    expect(visible(scene, 0, 'plain')).toBe(true);
    expect(value(evaluateFrame(scene, 0)).objects.find(o => o.path === '/obj/wall')!.material!.tags).toEqual(['section']);

    const loaded = value(fromStorageGraph(JSON.parse(serializeStorageGraph(toStorageGraph(scene)))));
    expect([0, 2, 3].map(frame => visible(loaded, frame, 'wall'))).toEqual([false, true, false]);

    for (const text of ['add cube\nhide now', 'add cube\nshow 1', 'add light\nhide']) {
      expect(compileScene({ path: 'memory', text })).toMatchObject({
        diagnostics: [expect.objectContaining({ code: expect.stringMatching(/^invalid-(operands|subject)$/) })],
      });
    }
  });
});
