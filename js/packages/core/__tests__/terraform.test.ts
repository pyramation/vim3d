import {
  applyTerrainEdit, applyTerrainEditInPlace, applyTerrainEdits, applyTerrainEditsWithBounds, applyTerrainEditWithBounds,
  compileScene, evaluateFrame, fromStorageGraph, Heightfield, type HeightGrid, type Result, type TerrainEdit, toStorageGraph,
} from '../dist/index.js';

const grid: HeightGrid = {
  columns: 3, rows: 3, origin: [0, 0], spacing: [1, 1], heights: [0, 0, 0, 0, 0, 0, 0, 0, 0],
};
const brush = { x: 1, z: 1, radius: 2 };
const bump: HeightGrid = { ...grid, heights: [0, 0, 0, 0, 9, 0, 0, 0, 0] };

test('raises and lowers by strength in saved edit order', () => {
  const edits: readonly TerrainEdit[] = [
    { ...brush, op: 'raise', radius: 0.5 },
    { ...brush, op: 'level', radius: 0.5, targetHeight: 8 },
    { ...brush, op: 'lower', radius: 0.5, strength: 3 },
  ];
  expect(applyTerrainEdit(grid, edits[0]).heights[4]).toBe(1);
  expect(applyTerrainEdits(grid, edits).heights[4]).toBe(5);
  expect(applyTerrainEdits(grid, [...edits].reverse()).heights[4]).toBe(9);
  expect(applyTerrainEdit(grid, { ...brush, op: 'lower', radius: 0.5 }).heights[4]).toBe(-1);
});

test.each([
  ['smooth', 0.84375, 0],
  ['linear', 0.75, 0],
  ['flat', 1, 1],
  ['gaussian', Math.exp(-4.5 / 16), Math.exp(-4.5)],
] as const)('%s falloff is centered, weighted, and clipped to the radius', (falloff, middle, edge) => {
  const line: HeightGrid = { ...grid, spacing: [1, 10] };
  const edit = { op: 'raise', x: 0.75, z: 0, radius: 1, falloff } as const;
  expect(applyTerrainEdit(line, edit).heights[1]).toBeCloseTo(middle);
  expect(applyTerrainEdit(line, edit).heights[2]).toBe(0);
  const heights = applyTerrainEdit(line, { ...edit, x: 0 }).heights;
  expect(heights.slice(0, 3)).toEqual([1, edge, 0]);
});

test('circle and square brush footprints use scene distances, including unequal spacing', () => {
  const spaced: HeightGrid = { ...grid, extent: [0, 0, 2, 4], origin: undefined, spacing: undefined };
  const edit = { op: 'raise', x: 1, z: 2, radius: 2, falloff: 'flat' } as const;
  expect(applyTerrainEdit(spaced, edit).heights).toEqual([0, 1, 0, 1, 1, 1, 0, 1, 0]);
  expect(applyTerrainEdit(spaced, { ...edit, shape: 'square' }).heights).toEqual(Array(9).fill(1));
  expect(applyTerrainEdit(spaced, { ...edit, shape: 'square', falloff: 'linear' }).heights[3]).toBe(0.5);
});

test('flatten blends toward the pre-edit unweighted mean or an explicit height', () => {
  const flatten = { ...brush, op: 'flatten', falloff: 'flat' } as const;
  expect(applyTerrainEdit(bump, flatten).heights).toEqual([0.5, 0.5, 0.5, 0.5, 5, 0.5, 0.5, 0.5, 0.5]);
  expect(applyTerrainEdit(bump, { ...flatten, targetHeight: 2, strength: 8 }).heights).toEqual(Array(9).fill(2));
  expect(applyTerrainEdit(bump, { ...flatten, strength: -1 }).heights).toEqual(bump.heights);
});

test('level uses the nearest valid sample, with stable ties, or an explicit height', () => {
  const level = { ...brush, op: 'level', falloff: 'flat' } as const;
  expect(applyTerrainEdit(bump, level).heights).toEqual(Array(9).fill(9));
  expect(applyTerrainEdit(bump, { ...level, targetHeight: 2, strength: 0.25 }).heights[4]).toBe(7.25);
  const masked: HeightGrid = { ...grid, heights: [0, 4, 0, 6, 99, 8, 0, 7, 0],
    noData: [false, false, false, false, true, false, false, false, false] };
  expect(applyTerrainEdit(masked, { ...level, radius: 1 }).heights).toEqual([0, 4, 0, 4, 99, 4, 0, 4, 0]);
});

test('smooth uses a pre-edit neighborhood, including its halo and excluding masked samples', () => {
  const smooth = { ...brush, op: 'smooth', falloff: 'flat' } as const;
  expect(applyTerrainEdit(bump, smooth).heights).toEqual([1.125, 0.75, 1.125, 0.75, 5, 0.75, 1.125, 0.75, 1.125]);
  const masked: HeightGrid = { ...bump, heights: [20, 0, 0, 0, 9, 0, 0, 0, 0],
    nodata: [true, false, false, false, false, false, false, false, false] };
  const result = applyTerrainEditWithBounds(masked, { ...smooth, radius: 0.5, strength: 1 });
  expect(result.grid.heights).toEqual([20, 0, 0, 0, 9 / 8, 0, 0, 0, 0]);
  expect(result.dirty).toEqual({ minRow: 1, maxRow: 1, minCol: 1, maxCol: 1 });
});

test('pure edits preserve input, placement, window, both masks and non-finite samples', () => {
  const masked: HeightGrid = Object.freeze({
    ...grid, window: [0, 0, 1, 1] as const,
    heights: Object.freeze([50, 60, NaN, Infinity, 0, 0, 0, 0, 0]),
    noData: Object.freeze([true, false, false, false, false, false, false, false, false]),
    nodata: Object.freeze([false, true, false, false, false, false, false, false, false]),
  });
  const result = applyTerrainEdit(masked, { ...brush, op: 'raise', falloff: 'flat' });
  expect(result.heights).toEqual([50, 60, NaN, Infinity, 1, 1, 1, 1, 1]);
  expect(masked.heights).toEqual([50, 60, NaN, Infinity, 0, 0, 0, 0, 0]);
  expect(result.window).toBe(masked.window);
  expect(result.origin).toBe(masked.origin);
  expect(result.spacing).toBe(masked.spacing);
  expect(result.noData).toBe(masked.noData);
  expect(result.nodata).toBe(masked.nodata);
});

test('heightfield sampling honors both masks on a terraformed grid', () => {
  const result = applyTerrainEdit({
    ...grid, noData: [true, false, false, false, false, false, false, false, false],
    nodata: [false, false, false, false, false, false, false, false, true],
  }, { ...brush, op: 'raise', falloff: 'flat' });
  const field = new Heightfield(result);
  expect(field.sampleHeight(0, 0)).toBeNull();
  expect(field.sampleHeight(2, 2)).toBeNull();
  expect(field.sampleHeight(1, 1)).toBe(1);
});

test('empty, off-grid, nonpositive-radius, masked and unchanged edits have no dirty bounds', () => {
  expect(applyTerrainEditsWithBounds(grid, [])).toEqual({ grid, dirty: null });
  for (const edit of [
    { ...brush, op: 'raise', x: 1000 },
    { ...brush, op: 'raise', radius: 0 },
    { ...brush, op: 'raise', radius: -1 },
    { ...brush, op: 'smooth' },
  ] as const) {
    expect(applyTerrainEditWithBounds(grid, edit)).toEqual({ grid, dirty: null });
  }
  const masked: HeightGrid = { ...grid, nodata: Array(9).fill(true) };
  expect(applyTerrainEditWithBounds(masked, { ...brush, op: 'level' })).toEqual({ grid: masked, dirty: null });
  expect(() => applyTerrainEdit(grid, { ...brush, op: 'unknown' } as unknown as TerrainEdit))
    .toThrow('unknown terrain edit op: unknown');
});

test('dirty bounds union the truly changed indices across the ordered edits', () => {
  const left: TerrainEdit = { op: 'raise', x: 0, z: 1, radius: 1 };
  const right: TerrainEdit = { op: 'lower', x: 2, z: 2, radius: 0.5 };
  const { grid: updated, dirty } = applyTerrainEditsWithBounds(grid, [left, { ...left, op: 'lower' }, right]);
  expect(dirty).toEqual({ minRow: 1, maxRow: 2, minCol: 0, maxCol: 2 });
  expect(updated.heights).toEqual([0, 0, 0, 0, 0, 0, 0, 0, -1]);
});

test.each(['raise', 'lower', 'level', 'flatten', 'smooth'] as const)(
  'in-place %s matches the pure edit and dirty bounds', op => {
    const source: HeightGrid = { ...bump, noData: [false, false, false, false, false, false, false, true, false] };
    const mask = Uint8Array.from(source.noData!, Number);
    const edit = { ...brush, op, falloff: 'flat' } as const;
    const expected = applyTerrainEditWithBounds(source, edit);
    const numbers = [...source.heights];
    expect(applyTerrainEditInPlace(numbers, source, edit, mask)).toEqual(expected.dirty);
    expect(numbers).toEqual(expected.grid.heights);
    const float32 = new Float32Array(source.heights);
    expect(applyTerrainEditInPlace(float32, source, edit, mask)).toEqual(expected.dirty);
    expect(float32).toEqual(new Float32Array(expected.grid.heights));
  },
);

test('in-place smoothing only reads the brush bounding box and one-sample halo', () => {
  const columns = 128, rows = 128;
  const heights = Array(columns * rows).fill(0);
  heights[64 * columns + 64] = 9;
  const reads = new Set<number>();
  const buffer = new Proxy(heights, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads.add(Number(key));
      return Reflect.get(target, key, receiver);
    },
  });
  expect(applyTerrainEditInPlace(buffer, { columns, rows, origin: [0, 0], spacing: [1, 1] },
    { op: 'smooth', x: 64, z: 64, radius: 0.6 })).toEqual({ minRow: 64, maxRow: 64, minCol: 64, maxCol: 64 });
  expect(reads).toEqual(new Set([63, 64, 65].flatMap(row => [63, 64, 65].map(col => row * columns + col))));
  const float32 = new Float32Array(9).fill(1);
  expect(applyTerrainEditInPlace(float32, grid, { ...brush, op: 'raise', strength: 1e-10 })).toBeNull();
});

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('saved geo:terraform edits feed the rendered mesh, sample, and draped feature', () => {
  const scene = value(compileScene({ path: 'terraform', text: [
    'node /geo/base geo:heightfield',
    'set grid ' + JSON.stringify(grid),
    'node /geo/sculpt geo:terraform',
    'set edits [{"op":"raise","x":1,"z":1,"radius":0.5,"strength":4}]',
    'connect /geo/base/heightfield /geo/sculpt/grid',
    'node /geo/passthrough geo:terraform',
    'connect /geo/sculpt/grid /geo/passthrough/grid',
    'node /geo/terrain geo:heightfield',
    'connect /geo/passthrough/grid /geo/terrain/grid',
    'node /geo/sample geo:height-sample',
    'set x 1',
    'set z 1',
    'connect /geo/terrain/heightfield /geo/sample/heightfield',
    'node /geo/track geo:drape',
    'set feature {"kind":"point","position":[1,100,1]}',
    'connect /geo/terrain/heightfield /geo/track/heightfield',
    'add geo',
    'name hill',
    'connect /geo/terrain/geometry /obj/hill/geometry',
  ].join('\n') }));
  const loaded = value(fromStorageGraph(toStorageGraph(scene)));
  const snapshot = value(evaluateFrame(loaded, 0));
  const outputs = Object.fromEntries(snapshot.contexts.geo.map(node => [node.path, node.outputs]));
  expect(outputs['/geo/base'].heightfield).toEqual(grid);
  expect(outputs['/geo/sculpt'].grid).toEqual({ ...grid, heights: [0, 0, 0, 0, 4, 0, 0, 0, 0] });
  expect(outputs['/geo/sample'].height).toBe(4);
  expect(outputs['/geo/track'].feature).toEqual({ kind: 'point', position: [1, 4, 1] });
  const mesh = snapshot.objects.find(object => object.path === '/obj/hill')?.proceduralGeometry;
  expect(mesh).toMatchObject({ primitive: 'mesh' });
  expect((mesh as { positions: number[] }).positions[13]).toBe(4);
  const again = value(evaluateFrame(loaded, 1));
  expect(again.objects.find(object => object.path === '/obj/hill')?.proceduralGeometry).toBe(mesh);
});
