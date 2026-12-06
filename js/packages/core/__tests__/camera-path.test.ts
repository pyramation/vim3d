import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, fromStorageGraph, type Result, toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const scene = (text: string) => compileScene({ path: 'camera.vim3d', text });
const setup = [
  'begin', '0 0 0', '2 0 0', '2 0 0', '2 3 0', 'end', 'name Rail', 'scale 1.5 1 1',
  'add camera', 'name Tour', 'add null', 'name Rig', 'scale -2 3 4', 'parent Tour Rig',
].join('\n');

test('follows an open curve by final world distance with a tangent and up hint', () => {
  const compiled = value(scene(setup + '\ncamera follow /obj/Tour Rail "$F / 4" 0 1 2'));
  const restored = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled)))));
  for (const [frame, position, direction, up] of [
    [0, [0, 1, 2], [1, 0, 0], [0, 1, 0]],
    [1, [1.5, 1, 2], [1, 0, 0], [0, 1, 0]],
    [2, [3, 1, 2], [0, 1, 0], [1, 0, 0]],
    [5, [3, 4, 2], [0, 1, 0], [1, 0, 0]],
  ] as const) {
    const shot = value(evaluateFrame(compiled, frame)).cameras.find(o => o.path === '/obj/Tour')!.camera!;
    shot.position.forEach((n, i) => expect(n).toBeCloseTo(position[i]));
    shot.direction.forEach((n, i) => expect(n).toBeCloseTo(direction[i]));
    shot.up.forEach((n, i) => expect(n).toBeCloseTo(up[i]));
    expect(evaluateFrame(restored, frame)).toEqual(evaluateFrame(compiled, frame));
  }
  const snapshot = value(evaluateFrame(compiled, 0, { cameraProgress: { camera: '/obj/Tour', progress: 0.75 } }));
  expect(snapshot.cameras[1].camera?.position).toEqual([3, 2.5, 2]);
  expect(evaluateFrame(compiled, 0, { cameraProgress: { camera: '/obj/Cam0', progress: 0 } }))
    .toMatchObject({ diagnostics: [{ code: 'missing-camera-path' }] });
});

test('uses the outgoing tangent when normalized distance rounds just below a corner', () => {
  const compiled = value(scene([
    'begin', '0 0 0', '13 0 0', '13 0 -10', 'end', 'name Rail',
    'camera follow Cam0 Rail "13 / 23"',
  ].join('\n')));
  const shot = value(evaluateFrame(compiled, 0)).cameras[0].camera!;
  expect(shot.position).toEqual([13, 0, 0]);
  expect(shot.direction[0]).toBeCloseTo(0);
  expect(shot.direction[2]).toBeCloseTo(-1);
});

test.each([
  ['camera follow Rig Rail 0', 'invalid-target'],
  ['camera follow Tour Rig 0', 'invalid-path-curve'],
  ['camera follow Tour Rail 0\npath Tour Rail', 'overlapping-drivers'],
  ['lookat Tour Rig\ncamera follow Tour Rail 0', 'overlapping-drivers'],
  ['camera follow Tour Rail 0\nlookat Tour Rig', 'overlapping-drivers'],
  ['camera follow Tour Rail 0\nparent Rail Tour', 'dependency-cycle'],
  ['at 1 camera follow Tour Rail 0', 'forbidden-event-command'],
])('rejects %s', (command, code) => {
  expect(scene(setup + '\n' + command)).toMatchObject({ diagnostics: [{ code }] });
});

test('compiles the inline path example', () => {
  const path = resolve(__dirname, '../../../../docs/examples/camera-path.vim3d');
  const compiled = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  expect(compiled.view?.camera).toBe('/obj/Tour');
  expect(value(evaluateFrame(compiled, 240)).cameras[1].camera?.position).toEqual([12, 1.7, 0]);
});
