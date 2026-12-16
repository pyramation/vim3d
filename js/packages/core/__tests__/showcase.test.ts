import { compileScene, type ContextValues, evaluateFrame, measureGeometry, type Result, sceneValue, showcase } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
/** A box as a mesh: its eight corners and twelve triangles. */
const mesh = (x: number, y: number, z: number, w: number, h: number, d: number) => ({
  primitive: 'mesh',
  positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap(n => [x + (n & 1 ? w : 0), y + (n & 2 ? h : 0), z + (n & 4 ? d : 0)]),
  indices: [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3],
});

test('a geometry value is measured: the box round it, and its triangles as drawn and as stored', () => {
  expect(measureGeometry(mesh(1, 2, 3, 4, 5, 6))).toEqual({ box: [1, 2, 3, 5, 7, 9], drawn: 12, stored: 12 });
  // Several merged: the box round them all.
  expect(measureGeometry({ kind: 'merge', geometries: [mesh(0, 0, 0, 1, 1, 1), mesh(4, 0, -2, 1, 3, 1)] })).toEqual({ box: [0, 0, -2, 5, 3, 1], drawn: 24, stored: 24 });
  // One mesh at three places: drawn three times, stored once, and the box is round the places.
  const at = (x: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1];
  expect(measureGeometry({ kind: 'instances', geometry: mesh(0, 0, 0, 1, 2, 1), matrices: [...at(0, 0), ...at(10, 0), ...at(0, -5)] }))
    .toEqual({ box: [0, 0, -5, 11, 2, 1], drawn: 36, stored: 12 });
  // Instances with levels of their own are measured at the nearest level.
  expect(measureGeometry({ kind: 'instances', matrices: [...at(0, 0), ...at(10, 0)], levels: [{ distance: 0, geometry: mesh(0, 0, 0, 1, 2, 1) }, { distance: 50, geometry: null }] }))
    .toEqual({ box: [0, 0, 0, 11, 2, 1], drawn: 24, stored: 12 });
  // Levels of detail: the nearest.
  expect(measureGeometry({ kind: 'lod', levels: [{ distance: 0, geometry: mesh(0, 0, 0, 2, 2, 2) }, { distance: 50, geometry: null }] }).drawn).toBe(12);
  expect(measureGeometry(null).drawn).toBe(0);
  expect([sceneValue(2.50004), sceneValue('hip'), sceneValue({ a: [1, 2] })]).toEqual(['2.5', '"hip"', '{"a":[1,2]}']);
});

test('a showcase is a scene with its things in a row and a camera that just takes them in', () => {
  const things = [[1, 1, 1], [2, 6, 2], [8, 2, 3]].map(([width, height, depth]) => ({
    type: 'geo:box', props: { width, height, depth }, outputs: { geometry: mesh(-width / 2, -height / 2, -depth / 2, width, height, depth) } as unknown as ContextValues,
  }));
  const { scene, size } = showcase('boxes', ['small', 'tall', 'wide'], things, 0.5);
  expect(scene).toContain('# boxes, from left to right: small; tall; wide.');
  const frame = value(evaluateFrame(value(compileScene({ path: 'boxes.vim3d', text: scene })), 0));
  // Left to right with the gap between, none overlapping: 1, then 2, then 8 wide.
  const placed = frame.objects.filter(object => /\/a\d$/.test(object.path)).map(object => object.worldMatrix[12]);
  expect(placed).toEqual([0.5, 2.5, 8]);
  // Every corner of every box is in the picture, and the row comes close to filling it one way or the other.
  const [m] = frame.cameras.map(camera => camera.worldMatrix), eye = [m[12], m[13], m[14]];
  const right = [m[0], m[1], m[2]], up = [m[4], m[5], m[6]], f = [-m[8], -m[9], -m[10]];
  expect(scene).toContain('fovy 30');
  const tan = Math.tan(30 * Math.PI / 360), aspect = size[0] / size[1];
  let across = 0, upward = 0;
  things.forEach((thing, i) => {
    const { width, height, depth } = thing.props;
    for (let n = 0; n < 8; n++) {
      const corner = [placed[i] + (n & 1 ? width : -width) / 2, (n & 2 ? height : -height) / 2, (n & 4 ? depth : -depth) / 2].map((v, k) => v - eye[k]);
      const along = (axis: number[]) => corner[0] * axis[0] + corner[1] * axis[1] + corner[2] * axis[2];
      across = Math.max(across, Math.abs(along(right) / along(f) / (tan * aspect)));
      upward = Math.max(upward, Math.abs(along(up) / along(f) / tan));
    }
  });
  expect(Math.max(across, upward)).toBeLessThanOrEqual(1);
  expect(Math.max(across, upward)).toBeGreaterThan(0.85);
  expect(size[0]).toBe(1200);
  expect(size[1] % 2).toBe(0);
});

test('a showcase can turn its things, rest them on the ground, and be taken from another side', () => {
  // A plank made along x, hanging below the ground: turned a quarter, it takes up its depth along the row.
  const plank = { type: 'geo:box', props: { width: 4, height: 1, depth: 1 }, outputs: { geometry: mesh(0, -3, 0, 4, 1, 1) } as unknown as ContextValues };
  const { scene } = showcase('planks', ['one', 'two'], [plank, plank], 0.5, { turn: -90, rest: true, from: [0, 1, 0.4] });
  const frame = value(evaluateFrame(value(compileScene({ path: 'planks.vim3d', text: scene })), 0));
  const [one, two] = frame.objects.filter(object => /\/a\d$/.test(object.path)).map(object => object.worldMatrix);
  // Its length now runs toward the camera: the local x axis points along z.
  expect([one[0], one[2]].map(v => +v.toFixed(6))).toEqual([0, 1]);
  // One and a half apart (a width of 1 and the gap), and lifted so that the underside is just clear of the ground.
  expect(+(two[12] - one[12]).toFixed(3)).toBe(1.5);
  expect(one[13]).toBe(3.01);
  // Taken from above.
  const [camera] = frame.cameras.map(entry => entry.worldMatrix);
  expect(-camera[9]).toBeLessThan(-0.9);
  // The time of day is 10:30 unless another is given, and anything that is not a time is left out.
  expect(scene).toContain('world datetime 2026-06-18T10:30:00-07:00');
  expect(showcase('planks', ['one'], [plank], 0.5, { at: '13:00' }).scene).toContain('world datetime 2026-06-18T13:00:00-07:00');
  expect(showcase('planks', ['one'], [plank], 0.5, { at: 'noon\nadd box' }).scene).toContain('world datetime 2026-06-18T10:30:00-07:00');
});
