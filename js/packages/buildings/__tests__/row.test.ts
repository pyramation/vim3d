import { compileScene, type ContextValues, evaluateFrame, measureGeometry, type Result } from '@vim3d/core';

import { buildingNodeTypes, buildings, evaluateRow, rowDefaults, rowKinds, rowMost, rowNotes } from '../dist/index.js';

type Mesh = { positions: number[]; indices: number[] };
type Placed = { kind: 'instances'; matrices: number[]; cell?: number; geometry?: Mesh; levels?: { distance: number; geometry: Mesh | null }[] };
const row = (props: Record<string, unknown> = {}, points?: unknown) => evaluateRow({ path: '/geo/row', props: props as ContextValues, inputs: (points === undefined ? {} : { points }) as ContextValues }) as unknown as
  { geometry: { kind: 'merge'; geometries: Placed[] }; glass: { kind: 'merge'; geometries: Placed[] } };
const places = (placed: Placed) => Array.from({ length: placed.matrices.length / 16 }, (_, i) => placed.matrices.slice(i * 16, i * 16 + 16));
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const refused = (text: string): string => {
  const compiled = compileScene({ path: '/s/s.vim3d', text }, { contexts: buildings() });
  if ('diagnostics' in compiled) return compiled.diagnostics[0].message;
  const made = evaluateFrame(compiled.value, 0);
  return 'diagnostics' in made ? made.diagnostics[0].message : 'built';
};

test('a row is a building on every lot, a few made and each drawn where it is given, no two neighbours alike', () => {
  const built = row({ count: 40 });
  // Every different building is one thing drawn at its lots, with its three levels of detail.
  expect(built.geometry.geometries).toHaveLength(rowDefaults.variety);
  expect(built.geometry.geometries.reduce((sum, one) => sum + one.matrices.length / 16, 0)).toBe(40);
  for (const one of built.geometry.geometries) {
    expect([one.kind, one.cell, one.levels!.map(level => level.distance)]).toEqual(['instances', rowDefaults.cell, [0, rowDefaults.near, rowDefaults.far]]);
    const [full, panels, mass] = one.levels!.map(level => level.geometry!.indices.length / 3);
    expect(full).toBeGreaterThan(panels * 5);
    expect(mass).toBe(12);
  }
  // Beyond `far` there is no glass.
  expect(built.glass.geometries.every(one => one.levels![2].geometry === null && one.levels![0].geometry!.indices.length > 0)).toBe(true);
  // Lots 8 wide, side by side along x about the origin, and no building is the same one as the one beside it.
  const stands = built.geometry.geometries.flatMap((one, which) => places(one).map(place => ({ x: place[12], z: place[14], which }))).sort((a, b) => a.x - b.x);
  expect(stands.map(each => +each.x.toFixed(6))).toEqual(Array.from({ length: 40 }, (_, i) => (i + 0.5 - 20) * 8));
  expect(stands.filter((each, i) => i > 0 && each.which === stands[i - 1].which)).toEqual([]);
  // In one line: every front wall as far back as the longest steps of the row reach, and no step past the lots' fronts.
  expect(new Set(stands.map(each => +each.z.toFixed(6))).size).toBe(1);
  const reach = Math.max(...built.geometry.geometries.map(one => Math.max(...one.levels![0].geometry!.positions.filter((_, i) => i % 3 === 2)) + one.matrices[14]));
  expect(reach).toBeCloseTo(0, 6);
  expect(stands[0].z).toBeLessThan(-rowDefaults.depth / 2 - 2);
  // A longer row stores no more, and draws more.
  const long = measureGeometry(row({ count: 400 }).geometry), short = measureGeometry(built.geometry);
  expect(long.stored).toBe(short.stored);
  expect(long.drawn).toBeGreaterThan(short.drawn * 8);
  // The same seed is the same row; another is another.
  expect(row({ count: 40 })).toEqual(built);
  expect(row({ count: 40, seed: 2 })).not.toEqual(built);
});

test('a row takes its kinds, its lots as points with the way each faces, and what every building of it takes', () => {
  expect(rowKinds).toEqual(['italianate', 'victorian', 'queenanne', 'edwardian']);
  // One level asked for: plain instances of that level.
  const panels = row({ detail: 'panels', kinds: ['edwardian'], variety: 3, count: 9 });
  expect(panels.geometry.geometries.map(one => [one.kind, one.levels, one.geometry!.indices.length < 1500])).toEqual(Array(3).fill(['instances', undefined, true]));
  expect(row({ detail: 'mass', count: 3 }).glass.geometries).toEqual([]);
  // Each building is a `geo:building` of one of the kinds, as wide as its lot less the gap.
  const node = buildingNodeTypes().find(one => one.type === 'geo:building')!;
  const alone = node.evaluate!({ path: '/geo/row', props: { kind: 'edwardian', seed: 1 * 131 + 1, width: 7.7, depth: 14, detail: 'panels', surfaces: 'mesh', instances: 'off', fronts: 'facing' }, inputs: {} } as never) as unknown as { geometry: Mesh };
  expect(panels.geometry.geometries.some(one => one.geometry!.positions.length === alone.geometry.positions.length && one.geometry!.positions.every((v, i) => v === alone.geometry.positions[i]))).toBe(true);
  // What is set for the row is set for every building of it.
  const low = row({ detail: 'mass', kinds: ['edwardian'], floors: 2, count: 4 }), high = row({ detail: 'mass', kinds: ['edwardian'], floors: 3, count: 4 });
  const top = (built: ReturnType<typeof row>) => measureGeometry(built.geometry).box[4];
  expect(top(high)).toBeGreaterThan(top(low) + 2);

  // Lots as points: the middle of each lot, the way its front looks, and its width and depth.
  const lots = [{ position: [0, 0.15, 0], side: [1, 0, 0], lot: [8, 20] }, { position: [0, 0.15, 30], side: [0, 0, -1], lot: [10, 20] }, [50, 0, 0]];
  const turned = row({ detail: 'mass', setback: 4, variety: 1 }, { points: lots }).geometry.geometries;
  const each = turned.flatMap(one => places(one).map(place => ({ place, box: measureGeometry(one.geometry).box })));
  expect(each).toHaveLength(3);
  const east = each.find(one => one.place[13] === 0.15 && one.place[14] === 0)!, north = each.find(one => one.place[14] > 20)!, plain = each.find(one => one.place[13] === 0)!;
  // Facing +x: its +z is turned to +x, its front wall 4 back from the lot's front at x = 10, and 14 deep.
  expect(east.place.slice(8, 11)).toEqual([1, 0, 0]);
  expect(east.place[12]).toBeCloseTo(10 - 4 - 14 / 2, 6);
  expect(east.box[3] - east.box[0]).toBeCloseTo(8 - rowDefaults.gap, 6);
  // Facing -z, on a lot 10 wide.
  expect(north.place.slice(8, 11)).toEqual([0, 0, -1]);
  expect(north.place[14]).toBeCloseTo(30 - 10 + 4 + 14 / 2, 6);
  expect(north.box[3] - north.box[0]).toBeCloseTo(10 - rowDefaults.gap, 6);
  // A bare place is the middle of a lot as deep as the building and its setback, looking toward +z.
  expect(plain.place.slice(8, 11)).toEqual([0, 0, 1]);
  expect(plain.place[14]).toBeCloseTo((14 + 4) / 2 - 4 - 14 / 2, 6);
  // A lot too shallow for the depth asked leaves a shallower building.
  const shallow = row({ detail: 'mass', setback: 2, variety: 1 }, [{ position: [0, 0, 0], lot: [8, 9] }]).geometry.geometries[0];
  // 9 deep with 2 for the steps leaves 7: its middle is 4.5 - 2 - 3.5 from the middle of the lot.
  expect(shallow.matrices[14]).toBeCloseTo(-1, 6);
});

test('in a scene, and what is wrong is said', () => {
  const scene = value(evaluateFrame(value(compileScene({
    path: '/s/s.vim3d',
    text: 'node /geo/row geo:row\nset points [[0,0,0],{"position":[20,0,0],"side":[1,0,0]}]\nset kinds ["victorian","queenanne"]\nadd geo\nname row\nconnect /geo/row/geometry /obj/row/geometry\nadd geo\nname glass\nconnect /geo/row/glass /obj/glass/geometry',
  }, { contexts: buildings() })), 0));
  expect(scene.objects.map(object => object.path)).toEqual(expect.arrayContaining(['/obj/row', '/obj/glass']));
  const node = buildingNodeTypes().find(one => one.type === 'geo:row')!;
  expect(node.props!.filter(prop => prop.type === 'number' && prop.name !== 'floors').map(prop => prop.name)).toEqual(Object.keys(rowDefaults));
  expect(Object.keys(rowNotes)).toEqual(Object.keys(rowDefaults));
  expect(rowMost).toBeGreaterThanOrEqual(32);
  expect(refused('node /geo/row geo:row\nset kinds ["castle"]')).toMatch(/^\/geo\/row: kinds must be a list of kinds of building: italianate, /);
  expect(refused('node /geo/row geo:row\nset variety 0')).toBe('/geo/row: variety must be a whole number from 1 to 32');
  expect(refused('node /geo/row geo:row\nset detail "auto"')).toBe('/geo/row: detail must be one of lod, full, panels, mass');
  expect(refused('node /geo/row geo:row\nset near 500')).toBe('/geo/row: far must be more than near');
  expect(refused('node /geo/row geo:row\nset points [[0,0]]')).toBe('/geo/row: points[0] must be a place: three numbers, or an object with a position');
  expect(refused('node /geo/row geo:row\nset points [{"position":[0,0,0],"side":[0,1,0]}]')).toBe('/geo/row: points[0].side must be a direction along the ground');
});
