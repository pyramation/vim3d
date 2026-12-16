import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const compile = (...lines: string[]) => compileScene({ path: 'memory', text: lines.join('\n') });
const frame = (n: number, ...lines: string[]) => value(evaluateFrame(value(compile(...lines)), n));
const code = (...lines: string[]) => {
  const result = compile(...lines);
  return 'diagnostics' in result ? result.diagnostics[0].code : 'ok';
};

test('scenes without haze have none', () => {
  expect(frame(0, 'world sky on').world?.haze).toBeUndefined();
});

test('world haze fields with defaults reach every frame', () => {
  const lines = ['world haze density 0.01', 'world haze height 30'];
  expect(frame(0, ...lines).world?.haze).toEqual({ density: 0.01, color: [1, 1, 1], anisotropy: 0.7, height: 30 });
  expect(frame(5, ...lines, 'world haze color 0.9 0.95 1', 'world haze anisotropy -0.2').world?.haze)
    .toEqual({ density: 0.01, color: [0.9, 0.95, 1], anisotropy: -0.2, height: 30 });
});

test('haze survives storage', () => {
  const scene = value(compile('world haze density 0.02', 'world haze color 1 0.9 0.8'));
  const loaded = value(fromStorageGraph(toStorageGraph(scene)));
  expect(loaded.world?.haze).toEqual(scene.world?.haze);
});

test('invalid haze values are rejected', () => {
  expect(code('world haze density -1')).toBe('invalid-operands');
  expect(code('world haze anisotropy 1')).toBe('invalid-operands');
  expect(code('world haze height -5')).toBe('invalid-operands');
  expect(code('world haze color 1 -1 1')).toBe('invalid-operands');
  expect(code('world haze thickness 2')).toBe('invalid-operands');
  expect(code('world haze density 1 2')).not.toBe('ok');
});

test('beam light defaults off and toggles, also in timed events', () => {
  const beam = (n: number, ...lines: string[]) => frame(n, 'add beam', ...lines).objects.find(o => o.kind === 'beam')?.beam;
  expect(beam(0)?.light).toBe(false);
  expect(beam(0, 'beam light on')?.light).toBe(true);
  expect(beam(20, 'beam light on', 'at 10 beam light off')?.light).toBe(false);
  expect(code('add beam', 'beam light maybe')).toBe('invalid-operands');
});
