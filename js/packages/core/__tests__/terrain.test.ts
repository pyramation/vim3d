import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  compileScene, drapeFeature, evaluateFrame, fromStorageGraph, Heightfield, type HeightGrid,
  type Result, type RibbonSection, toStorageGraph, type Vec3,
} from '../dist/index.js';

const grid = {
  columns: 3, rows: 3, origin: [0, 0], spacing: [1, 1], heights: [0, 0, 0, 0, 8, 0, 0, 0, 0],
} as const satisfies HeightGrid;

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('reuses immutable heightfield meshes across playback, including grids received by wire', () => {
  const scene = value(compileScene({ path: 'terrain', text: [
    'node /geo/grid geo:heightfield', 'set grid ' + JSON.stringify(grid),
    'node /geo/wired geo:heightfield', 'connect /geo/grid/heightfield /geo/wired/grid',
  ].join('\n') }));
  const build = jest.spyOn(Heightfield.prototype, 'mesh');
  try {
    const first = value(evaluateFrame(scene, 0)).contexts.geo;
    const again = value(evaluateFrame(scene, 0)).contexts.geo;
    expect(build).toHaveBeenCalledTimes(2);
    for (let i = 0; i < first.length; i++) {
      expect(again[i].outputs.geometry).toBe(first[i].outputs.geometry);
      expect(Object.isFrozen(again[i].outputs.geometry)).toBe(true);
    }
  } finally {
    build.mockRestore();
  }
});

test('renders deterministic upward indices and samples its triangles rather than bilinear heights', () => {
  const field = new Heightfield(grid);
  const mesh = field.mesh();
  expect(mesh.indices).toEqual([0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 3, 6, 7, 3, 7, 4, 4, 7, 8, 4, 8, 5]);
  expect(mesh.normals.slice(12, 15)).toEqual([0, 1, 0]);
  for (let i = 0; i < mesh.normals.length; i += 3) {
    expect(mesh.normals[i + 1]).toBeGreaterThan(0);
    expect(Math.hypot(...mesh.normals.slice(i, i + 3))).toBeCloseTo(1);
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => mesh.positions.slice(index * 3, index * 3 + 3));
    const [x, y, z] = a.map((v, j) => v * 0.2 + b[j] * 0.3 + c[j] * 0.5);
    expect(field.sampleHeight(x, z)).toBeCloseTo(y);
  }
  expect(field.sampleHeight(0.25, 0.25)).toBe(2);
  expect(new Heightfield(grid).mesh()).toEqual(mesh);
});

test('drapes a low-edge line through the crest, and follows cell diagonals off-axis', () => {
  const field = new Heightfield(grid);
  const line = drapeFeature(field, { kind: 'curve', id: 'trail', vertices: [[0, 0, 1], [2, 0, 1]] }, { spacing: 20 });
  expect(line).toEqual({ kind: 'curve', id: 'trail', vertices: [[0, 0, 1], [1, 8, 1], [2, 0, 1]] });
  const diagonal = drapeFeature(field, { kind: 'curve', vertices: [[0, 99, 0.25], [1, 98, 0.25]] },
    { spacing: 0.3, offset: 0.4 })!.vertices;
  expect(diagonal).toContainEqual([0.25, 2.4, 0.25]);
  for (let i = 1; i < diagonal.length; i++) {
    const [x, y, z] = diagonal[i - 1];
    const [nextX, nextY, nextZ] = diagonal[i];
    expect(nextX - x).toBeLessThanOrEqual(0.3);
    expect(y).toBeCloseTo(field.sampleHeight(x, z)! + 0.4);
    expect((y + nextY) / 2).toBeCloseTo(field.sampleHeight((x + nextX) / 2, (z + nextZ) / 2)! + 0.4);
  }
});

test('drapes corresponding ribbon sections on both edges', () => {
  const field = new Heightfield(grid);
  const sections: RibbonSection[] = [[[0, 0, 0.25], [0, 0, 0.75]], [[1, 0, 0.25], [1, 0, 0.75]]];
  const strip = drapeFeature(field, { kind: 'ribbon', properties: { width: 0.5 }, sections }, { spacing: 5 });
  expect(strip?.properties).toEqual({ width: 0.5 });
  expect(strip?.sections.map(pair => pair.map(([x]) => x))).toEqual([[0, 0], [0.25, 0.25], [0.75, 0.75], [1, 1]]);
  for (const [x, y, z] of strip!.sections.flat()) expect(y).toBe(field.sampleHeight(x, z));
});

test('drapes along a diagonal beside NoData at unequal coordinate magnitudes', () => {
  const [x, z] = [262144, 524288];
  const field = new Heightfield({
    columns: 2, rows: 2, origin: [x, z], spacing: [1, 1],
    heights: [1, 2, 0, 3], noData: [false, false, true, false],
  });
  const result = drapeFeature(field, { kind: 'curve', vertices: [[x, 0, z], [x + 1, 0, z + 1]] }, { spacing: 0.5 });
  expect(result?.vertices).toHaveLength(4);
  expect(result?.vertices[1][1]).toBeCloseTo(1 + 2 / 3, 9);
  expect(result?.vertices[2][1]).toBeCloseTo(1 + 4 / 3, 9);
  expect(field.sampleHeight(x + 1 / 3, z + 1 / 3 + 1e-6)).toBeNull();
});

test('distinguishes missing triangles from zero terrain and never bridges holes', () => {
  const field = new Heightfield({
    columns: 2, rows: 2, extent: [10, 20, 12, 24], heights: [0, 0, 9, 0], noData: [false, false, true, false],
  });
  expect(field.mesh().indices).toEqual([0, 2, 1]);
  expect(field.sampleHeight(11, 22)).toBe(0);
  expect(field.sampleHeight(10, 24)).toBeNull();
  expect(field.sampleHeight(9, 20)).toBeNull();
  expect(drapeFeature(field, { kind: 'point', position: [11, 90, 22] }, { offset: 1 }))
    .toEqual({ kind: 'point', position: [11, 1, 22] });
  expect(drapeFeature(field, { kind: 'point', position: [9, 0, 20] }, { onMissing: 'omit' })).toBeNull();

  const hole = new Heightfield({ ...grid, noData: [false, false, false, false, true, false, false, false, false] });
  const curve = { kind: 'curve', vertices: [[0, 0, 1], [2, 0, 1]] } as const;
  expect(hole.sampleHeight(0, 1)).toBe(0);
  expect(hole.sampleHeight(2, 1)).toBe(0);
  expect(drapeFeature(hole, curve, { spacing: 10, onMissing: 'omit' })).toBeNull();
  expect(() => drapeFeature(hole, curve)).toThrow('no terrain triangle');
});

test.each([
  { heights: [NaN, ...grid.heights.slice(1)] }, { noData: Array(9).fill(0) }, { spacing: [0, 1] },
  { extent: [0, 0, 2, 2] }, { window: [0, 0, 3, 3] },
])('rejects malformed grid input %p', overrides => {
  expect(() => new Heightfield({ ...grid, ...overrides } as HeightGrid)).toThrow('heightfield:');
});

test('scene and storage graph wire a shared tile seam, trail and sampled scalar building base', () => {
  const path = resolve(__dirname, '../../../../docs/examples/terrain.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(scene, 0));
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
  const geometry = (name: string) => frame.objects.find(object => object.path === '/obj/' + name)?.proceduralGeometry;
  const west = geometry('west') as ReturnType<Heightfield['mesh']>;
  const east = geometry('east') as ReturnType<Heightfield['mesh']>;
  for (let row = 0; row < 3; row++) {
    for (const key of ['positions', 'normals'] as const) {
      expect(west[key].slice(3 * (3 * row + 2), 3 * (3 * row + 3))).toEqual(east[key].slice(6 * row, 6 * row + 3));
    }
  }
  const trail = geometry('trail') as { vertices: Vec3[] };
  expect(trail.vertices).toContainEqual([10, 8.13, 10]);
  expect(geometry('building')).toMatchObject({ primitive: 'extrude', height: 3, base: 0.6 });
});

test('graph sampling reports a missing-height diagnostic', () => {
  const scene = value(compileScene({ path: 'terrain', text: [
    'node /geo/hill geo:heightfield', 'set grid ' + JSON.stringify(grid),
    'node /geo/sample geo:height-sample', 'set x -1',
    'connect /geo/hill/heightfield /geo/sample/heightfield',
  ].join('\n') }));
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{ code: 'missing-height' }] });
});

function pointDrapeScene(points: unknown, heightfield: HeightGrid, ...commands: string[]) {
  return value(compileScene({ path: 'terrain', text: [
    'node /geo/hill geo:heightfield', 'set grid ' + JSON.stringify(heightfield),
    'node /geo/lot geo:drape', 'set points ' + JSON.stringify(points),
    'connect /geo/hill/heightfield /geo/lot/heightfield', ...commands,
  ].join('\n') }));
}

test('drapes ordered point samples and wires the list without losing placement metadata', () => {
  const sample = {
    position: [0.5, 99, 1], tangent: [1, 0, 0], side: [0, 0, 1],
    scale: 2, attributes: { floors: 4 },
  };
  const scene = pointDrapeScene({ samples: [sample, [1, -99, 1]] }, grid,
    'set offset 0.5',
    'node /geo/wired geo:drape', 'set points [[-5,0,-5]]', 'set offset 1',
    'connect /geo/hill/heightfield /geo/wired/heightfield',
    'connect /geo/lot/points /geo/wired/points');
  const frame = value(evaluateFrame(scene, 0));
  const lot = frame.contexts.geo.find(node => node.path === '/geo/lot').outputs;
  const points = [{ ...sample, position: [0.5, 4.5, 1] }, [1, 8.5, 1]];
  expect(lot).toEqual({
    points, feature: { kind: 'points', points },
    geometry: { primitive: 'points', vertices: [[0.5, 4.5, 1], [1, 8.5, 1]] },
  });
  expect(frame.contexts.geo.find(node => node.path === '/geo/wired').outputs.points)
    .toEqual([{ ...sample, position: [0.5, 5, 1] }, [1, 9, 1]]);
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
});

test('uses the lowest interpolated height within each footprint disk, including clipped edges', () => {
  const plane = { columns: 2, rows: 2, extent: [0, 0, 1, 1], heights: [10, 11, 12, 13] } as const;
  const scene = pointDrapeScene([[0.5, 0, 0.5], [0.1, 0, 0.5]], plane, 'set footprintRadius 0.25', 'set offset 1');
  const lot = value(evaluateFrame(scene, 0)).contexts.geo.find(node => node.path === '/geo/lot');
  const [, a, , , b] = (lot.outputs.geometry as { vertices: Vec3[] }).vertices.flat();
  expect(a).toBeCloseTo(12.5 - 0.25 * Math.sqrt(5));
  expect(b).toBeCloseTo(12 - 2 * Math.sqrt(0.25 ** 2 - 0.1 ** 2));
});

test('ignores NoData triangles when finding a footprint minimum', () => {
  const scene = pointDrapeScene([[0.75, 0, 0.25]], {
    columns: 2, rows: 2, extent: [0, 0, 1, 1], heights: [10, 10, -100, 10],
    noData: [false, false, true, false],
  }, 'set footprintRadius 2');
  expect(value(evaluateFrame(scene, 0)).contexts.geo.find(node => node.path === '/geo/lot').outputs.points)
    .toEqual([[0.75, 10, 0.25]]);
});

test('accepts empty point lists', () => {
  const scene = pointDrapeScene([], grid);
  expect(value(evaluateFrame(scene, 0)).contexts.geo.find(node => node.path === '/geo/lot').outputs).toEqual({
    points: [], feature: { kind: 'points', points: [] }, geometry: { primitive: 'points', vertices: [] },
  });
});

test('reports the index of an uncovered point even if its footprint reaches the terrain', () => {
  const scene = pointDrapeScene([[1, 0, 1], [-0.1, 0, 1]], grid, 'set footprintRadius 0.5');
  expect(evaluateFrame(scene, 0)).toMatchObject({ diagnostics: [{
    code: 'missing-height', message: '/geo/lot/points[1]: no terrain triangle at [-0.1, 1]',
  }] });
});

test.each([
  [[{ position: [0, 1] }], []],
  [[[1, 0, 1]], ['set footprintRadius -1']],
  [[[1, 0, 1]], ['set feature {"kind":"point","position":[1,0,1]}']],
] as [unknown, string[]][])('rejects invalid point drape configuration %p %p', (points, commands) => {
  expect(evaluateFrame(pointDrapeScene(points, grid, ...commands), 0))
    .toMatchObject({ diagnostics: [{ code: 'invalid-geometry' }] });
});

test('projects a closed 2D scene drawing and preserves it through storage', () => {
  const path = resolve(__dirname, '../../../../docs/examples/projection-map.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const frame = value(evaluateFrame(scene, 0));
  expect(value(evaluateFrame(value(fromStorageGraph(toStorageGraph(scene))), 0))).toEqual(frame);
  const loop = frame.contexts.geo.find(node => node.path === '/geo/loop')!;
  const feature = loop.outputs.feature as { id: string; vertices: Vec3[] };
  expect(feature.id).toBe('loop');
  expect(feature.vertices[0]).toEqual([1, expect.closeTo(0.725), 1]);
  expect(feature.vertices.at(-1)).toEqual(feature.vertices[0]);
  expect(feature.vertices).toContainEqual([5, 3.125, 5]);
  expect(feature.vertices.length).toBeGreaterThan(6);
  expect(frame.objects.find(object => object.path === '/obj/loop')?.proceduralGeometry)
    .toMatchObject({ primitive: 'curve', vertices: feature.vertices });
});

function projection(drawing: object, plane?: object, heightGrid: HeightGrid = grid) {
  const scene = value(compileScene({ path: 'projection', text: [
    'node /geo/hill geo:heightfield', 'set grid ' + JSON.stringify(heightGrid),
    'node /geo/map geo:projection-map', 'set drawing ' + JSON.stringify(drawing),
    ...(plane ? ['set plane ' + JSON.stringify(plane)] : []),
    'connect /geo/hill/heightfield /geo/map/heightfield',
  ].join('\n') }));
  return evaluateFrame(scene, 0);
}

test('maps a point on an oblique plane and samples its rendered terrain triangle', () => {
  const { outputs } = value(projection({ kind: 'point', position: [0, 0.5], id: 'pin' },
    { origin: [1, 0], u: [1, 1], v: [-1, 0.5] })).contexts.geo[1];
  expect(outputs).toEqual({
    feature: { kind: 'point', position: [0.5, 2, 0.25], id: 'pin' },
    geometry: { primitive: 'points', vertices: [[0.5, 2, 0.25]] },
  });
});

test('projects a 2D ribbon, with both edges following the same terrain as drape', () => {
  const sections = [[[0, 0.75], [0, 1.25]], [[2, 0.75], [2, 1.25]]];
  const { outputs } = value(projection({ kind: 'ribbon', sections })).contexts.geo[1];
  const expected = drapeFeature(new Heightfield(grid), {
    kind: 'ribbon', sections: [[[0, 0, 0.75], [0, 0, 1.25]], [[2, 0, 0.75], [2, 0, 1.25]]],
  })!;
  expect(outputs.feature).toEqual(expected);
  expect(outputs.geometry).toMatchObject({ primitive: 'mesh', positions: expected.sections.flat(2) });
});

test('rejects malformed drawings and degenerate planes; projection never bridges NoData', () => {
  expect(projection({ kind: 'point', position: [1, 0, 1] }))
    .toMatchObject({ diagnostics: [{ code: 'invalid-geometry', message: expect.stringContaining('[u, v] pairs') }] });
  expect(projection({ kind: 'point', position: [0, 0] }, { origin: [0, 0], u: [1, 0], v: [2, 0] }))
    .toMatchObject({ diagnostics: [{ code: 'invalid-geometry', message: expect.stringContaining('independent') }] });
  expect(projection({ kind: 'curve', vertices: [[0, 1], [2, 1]] }, undefined, {
    ...grid, noData: [false, false, false, false, true, false, false, false, false],
  })).toMatchObject({ diagnostics: [{ code: 'missing-height' }] });
});
