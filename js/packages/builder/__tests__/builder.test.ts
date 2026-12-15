import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compileScene, evaluateFrame } from '@vim3d/core';

import { formatNumber, SceneBuilder } from '../src';

const cases = join(__dirname, '../../../../conformance/builder');

type Call = [keyof SceneBuilder, object];

test('writes the shared cases exactly, and they compile', () => {
  const names = readdirSync(cases).filter(name => name.endsWith('.json'));
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    const spec = JSON.parse(readFileSync(join(cases, name), 'utf8')) as { options?: object; calls: Call[] };
    const scene = new SceneBuilder(spec.options);
    for (const [call, args] of spec.calls) {
      // Python takes every argument by name; here the three one-argument calls take theirs bare.
      const only = (args as { text?: string; path?: string });
      const argument = call === 'comment' || call === 'raw' ? only.text : call === 'include' ? only.path : args;
      (scene[call] as (argument: unknown) => unknown)(argument);
    }
    const expected = readFileSync(join(cases, name.replace(/\.json$/, '.vim3d')), 'utf8');
    expect(scene.text()).toBe(expected);

    const compiled = compileScene({ path: name, text: expected });
    if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
    const frame = evaluateFrame(compiled.value, 0);
    if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
    const object = (path: string) => frame.value.objects.find(o => o.path === path)!;
    expect(object('/obj/post').proceduralGeometry).toEqual({ primitive: 'box', args: [0.3, 2.4, 0.3] });
    expect(object('/obj/slab').proceduralGeometry).toMatchObject({ primitive: 'extrude', height: 0.3, base: 2.7 });
    expect(object('/obj/wall-fill')).toMatchObject({ visible: false, material: { tags: ['section', 'wall'] } });
    expect(object('/obj/slab').visible).toBe(true);
    expect(object('/obj/Front').camera).toMatchObject({ fovy: 40, znear: 0.2, zfar: 400 });
  }
});

test('formats numbers the way the Python builder does', () => {
  const pairs: [number, string][] = [[0, '0'], [-0, '0'], [-0.0004, '0'], [0.0005, '0.001'], [-0.0005, '-0.001'], [1.0005, '1.001'],
    [2.5, '2.5'], [-12.340, '-12.34'], [1e-9, '0'], [1234567.891, '1234567.891'], [3, '3']];
  for (const [value, text] of pairs) expect(formatNumber(value)).toBe(text);
  expect(formatNumber(2.5, 0)).toBe('3');
  expect(formatNumber(0.125, 2)).toBe('0.13');
  expect(() => formatNumber(NaN)).toThrow(RangeError);
});

test('refuses what would not compile', () => {
  const scene = new SceneBuilder().box({ name: 'a', size: [1, 1, 1] });
  expect(() => scene.box({ name: 'a', size: [1, 1, 1] })).toThrow(/Two objects/);
  expect(() => scene.box({ name: 'two words', size: [1, 1, 1] })).toThrow(/Not a name/);
  expect(() => scene.box({ name: 'b', size: [1, 1, 1], tags: ['Wall'] })).toThrow(/not a tag/);
  expect(() => scene.extrude({ name: 'd', footprint: [[0, 0], [1, 0]], height: 1 })).toThrow(/three points/);
  expect(() => scene.extrude({ name: 'e', footprint: [[0, 0], [1, 0], [1, 1]], height: 0 })).toThrow(/positive/);
  expect(() => scene.mesh({ name: 'f', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 3] })).toThrow(/no vertex/);
  expect(() => scene.mesh({ name: 'g', positions: [0, 0] })).toThrow(/threes/);
});
