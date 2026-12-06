import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const compile = (...lines: string[]) => compileScene({ path: 'memory', text: lines.join('\n') });
const frame = (n: number, ...lines: string[]) => value(evaluateFrame(value(compile(...lines)), n));
const beamOf = (n: number, ...lines: string[]) => frame(n, ...lines).objects.find(o => o.kind === 'beam');

test('add beam creates a beam firing along -Z with defaults', () => {
  const beam = beamOf(0, 'add beam', 'position 1 2 3');
  expect(beam.path).toBe('/obj/beam1');
  expect(beam.beam.direction.map(v => v || 0)).toEqual([0, 0, -1]);
  expect({ ...beam.beam, direction: undefined }).toEqual({
    origin: [1, 2, 3], direction: undefined, length: 100, width: 0.1, spread: 0.1,
    color: [1, 1, 1], intensity: 1, haze: 0.5, enabled: true, light: false,
  });
  expect(beam.light).toBeUndefined();
});

test('beam settings, aim, color and on/off', () => {
  const { beam } = beamOf(0, 'add beam', 'diffuse 0 1 0 1', 'beam aim 0 1 0', 'beam length 250',
    'beam width 0.3', 'beam spread 0.5', 'beam intensity 2', 'beam haze 0', 'beam off');
  expect(beam.direction.map(v => Math.round(v * 1e9) / 1e9 || 0)).toEqual([0, 1, 0]);
  expect(beam).toMatchObject({ length: 250, width: 0.3, spread: 0.5, color: [0, 1, 0], intensity: 2, haze: 0, enabled: false });
});

test('beams follow a parent fixture and animate from channels and events', () => {
  const lines = ['add geo', 'name head', 'position 10 5 0', 'rotate 90 0 1 0', 'add beam', 'name laser',
    'parent laser head', 'expr /obj/laser/diffr "$F / 10"', 'expr /obj/laser/intensity "$F"',
    'at 2 s laser', 'at 2 beam off'];
  const one = beamOf(1, ...lines).beam;
  expect(one.origin).toEqual([10, 5, 0]);
  expect(one.direction.map(v => Math.round(v * 1e9) / 1e9 || 0)).toEqual([-1, 0, 0]);
  expect(one.color[0]).toBeCloseTo(0.1);
  expect(one.intensity).toBe(1);
  expect(one.enabled).toBe(true);
  expect(beamOf(2, ...lines).beam.enabled).toBe(false);
});

test('beams can lookat a target', () => {
  const { beam } = beamOf(0, 'add null', 'name target', 'position 0 10 0', 'add beam', 'lookat beam1 target');
  expect(beam.direction.map(v => Math.round(v * 1e9) / 1e9 || 0)).toEqual([0, 1, 0]);
});

test('beam rejects bad settings and non-beam subjects', () => {
  const code = (...lines: string[]) => {
    const result = compile(...lines);
    return 'diagnostics' in result ? result.diagnostics[0].code : 'ok';
  };
  expect(code('add beam', 'beam length 0')).toBe('invalid-operands');
  expect(code('add beam', 'beam haze 2')).toBe('invalid-operands');
  expect(code('add beam', 'beam spread 90')).toBe('invalid-operands');
  expect(code('add beam', 'beam aim 0 0 0')).toBe('invalid-operands');
  expect(code('add beam', 'beam glow 1')).toBe('invalid-operands');
  expect(code('add cube', 'beam length 5')).toBe('invalid-subject');
  expect(code('add beam', 'shininess 3')).toBe('unsupported-parameter');
});

test('the beams example compiles and fires five beams from their frames', () => {
  const text = readFileSync(join(__dirname, '../../../../docs/examples/beams.vim3d'), 'utf8');
  const snapshot = value(evaluateFrame(value(compileScene({ path: 'beams.vim3d', text })), 30));
  const beams = snapshot.objects.filter(o => o.beam);
  expect(beams).toHaveLength(5);
  expect(beams[2].beam.origin).toEqual([0, 12, 0]);
  expect(beams.every(b => b.beam.direction[1] > 0 && b.beam.enabled)).toBe(true);
});
