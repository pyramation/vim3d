import { type ContextValues, measureGeometry } from '@vim3d/core';

import { blockChoices, blockDefaults, blockHouses, blockKinds, blockNotes, blockTowers, buildingKinds, buildingNodeTypes, evaluateBlocks, litGlass } from '../dist/index.js';

type Mesh = { primitive: 'mesh'; positions: number[]; indices: number[]; colors: number[] };
type Lod = { kind: 'lod'; levels: { distance: number; geometry: Mesh | null }[] };
type Built = { geometry: { kind: 'merge'; geometries: (Mesh | Lod)[] }; glass: { kind: 'merge'; geometries: (Mesh | Lod)[] } };
const blocks = (props: Record<string, unknown>, inputs: Record<string, unknown> = {}) => evaluateBlocks({ path: '/geo/town', props: props as ContextValues, inputs: inputs as ContextValues }) as unknown as Built;
const refused = (props: Record<string, unknown>): string => {
  try { blocks(props); return 'built'; } catch (error) { return (error as { diagnostics?: { message: string }[] }).diagnostics?.[0].message ?? String(error); }
};
const span = (mesh: Mesh, axis: number): [number, number] => {
  const values = mesh.positions.filter((_, i) => i % 3 === axis);
  return [Math.min(...values), Math.max(...values)];
};
const square = (x: number, z: number, size = 24): number[][] => [[x, z], [x + size, z], [x + size, z + size], [x, z + size]];
const triangles = (mesh: Mesh): number => mesh.indices.length / 3;

test('every setting has a note, the node takes them all, and the kinds it uses are kinds of building', () => {
  expect(Object.keys(blockNotes).sort()).toEqual(Object.keys(blockDefaults).sort());
  const node = buildingNodeTypes().find(one => one.type === 'geo:blocks')!;
  expect(node.props!.map(prop => prop.name)).toEqual(expect.arrayContaining([...Object.keys(blockDefaults), ...Object.keys(blockChoices), 'lots', 'eye', 'kinds', 'towers', 'houses', 'params', 'parts', 'colors', 'paint']));
  expect(node.inputs!.map(input => input.name)).toEqual(['lots', 'eye']);
  for (const kind of [...blockKinds, ...blockTowers, ...blockHouses]) expect(Object.keys(buildingKinds)).toContain(kind);
});

test('a building stands on every outline, inside it and as tall as it is said to be', () => {
  const lots = [square(0, 0), { footprint: square(40, 0), height: 33 }, { footprint: [[100, 0], [130, 4], [126, 30], [104, 22]], floors: 2 }];
  const built = blocks({ lots });
  expect(built.geometry.geometries).toHaveLength(3);
  expect(built.glass.geometries).toHaveLength(3);
  const [plain, tall, low] = built.geometry.geometries as Mesh[];
  // Each is where its outline is: within a little of it, for sills and cornices.
  expect(span(plain, 0)[0]).toBeGreaterThan(-2);
  expect(span(plain, 0)[1]).toBeLessThan(26);
  expect(span(tall, 0)[0]).toBeGreaterThan(38);
  expect(span(low, 0)[0]).toBeGreaterThan(98);
  expect(span(low, 2)[1]).toBeLessThan(32);
  // A height is kept to within a floor, whatever the floors of the kind are.
  expect(Math.abs(span(tall, 1)[1] - 33)).toBeLessThan(2.6);
  for (const height of [9, 18, 47, 120]) expect(Math.abs(span(blocks({ detail: 'mass', lots: [{ footprint: square(0, 0), height }] }).geometry.geometries[0] as Mesh, 1)[1] - height)).toBeLessThan(2.6);
  expect(span(tall, 1)[1]).toBeGreaterThan(span(plain, 1)[1] * 1.4);
  expect(span(plain, 1)[1]).toBeGreaterThan(span(low, 1)[1]);
  expect(span(low, 1)[0]).toBeCloseTo(0, 6);
  // The whole is geometry a scene can draw and measure.
  expect('diagnostics' in measureGeometry(built.geometry as never)).toBe(false);
});

test('tall outlines are towers, house-sized ones houses, the rest kinds that repeat along a wall', () => {
  // One kind in each list, each with a colour of its own to tell them by.
  const only = { kinds: ['warehouse'], towers: ['modern'], houses: ['edwardian'], detail: 'mass' };
  const same = (lot: unknown, kind: string): boolean => {
    const [a] = blocks({ ...only, lots: [lot] }).geometry.geometries as Mesh[], record = typeof lot === 'object' && !Array.isArray(lot) ? lot as object : { footprint: lot };
    const [b] = blocks({ ...only, lots: [{ ...record, kind }] }).geometry.geometries as Mesh[];
    return JSON.stringify(a.colors) === JSON.stringify(b.colors) && JSON.stringify(a.positions) === JSON.stringify(b.positions);
  };
  expect(same(square(0, 0), 'warehouse')).toBe(true);
  expect(same({ footprint: square(0, 0), floors: 7 }, 'modern')).toBe(true);
  expect(same({ footprint: square(0, 0), floors: 6 }, 'warehouse')).toBe(true);
  expect(same([[0, 0], [8, 0], [8, 18], [0, 18]], 'edwardian')).toBe(true);
  // Too long for a house, or too tall for one.
  expect(same([[0, 0], [8, 0], [8, 40], [0, 40]], 'warehouse')).toBe(true);
  expect(same({ footprint: [[0, 0], [8, 0], [8, 18], [0, 18]], floors: 9 }, 'modern')).toBe(true);
  // A kind named on the outline is the kind it is.
  expect(same({ footprint: square(0, 0), kind: 'georgian' }, 'warehouse')).toBe(false);
});

test('a building is chosen by where it is: the same one when outlines are added, another with another seed', () => {
  const one = blocks({ lots: [square(0, 0)] }).geometry.geometries[0] as Mesh;
  const among = blocks({ lots: [square(-90, 50), square(0, 0), square(70, -40)] }).geometry.geometries[1] as Mesh;
  expect(among.positions).toEqual(one.positions);
  expect(among.colors).toEqual(one.colors);
  const seeds = new Set([1, 2, 3, 4, 5, 6].map(seed => JSON.stringify((blocks({ seed, lots: [square(0, 0)] }).geometry.geometries[0] as Mesh).colors.slice(0, 60))));
  expect(seeds.size).toBeGreaterThan(1);
  // A seed on the outline fixes it whatever the node's.
  const fixed = [1, 9].map(seed => (blocks({ seed, kinds: ['warehouse'], lots: [{ footprint: square(0, 0), seed: 12 }] }).geometry.geometries[0] as Mesh).positions);
  expect(fixed[0]).toEqual(fixed[1]);
});

test('detail: panels as it comes, and with auto only the level its distance from the eye asks for', () => {
  const lots = [square(0, 0), square(300, 0), square(900, 0)], count = (props: Record<string, unknown>): number[] => (blocks({ lots, kinds: ['warehouse'], ...props }).geometry.geometries as Mesh[]).map(triangles);
  const [full, panels, mass] = ['full', 'panels', 'mass'].map(detail => count({ detail })[0]);
  expect(full).toBeGreaterThan(panels * 5);
  expect(panels).toBeGreaterThan(mass * 5);
  expect(count({})[0]).toBe(panels);
  const auto = count({ detail: 'auto', eye: [12, 2, 12] });
  expect([auto[0], auto[2]]).toEqual([full, mass]);
  expect(auto[1]).toBeLessThan(full / 5);
  expect(auto[1]).toBeGreaterThan(mass);
  // The eye can be wired in, and moved: then the far one is whole.
  expect(count({ detail: 'auto' }).slice(0, 1)).toEqual([full]);
  expect((blocks({ lots, kinds: ['warehouse'], detail: 'auto' }, { eye: [912, 2, 12] }).geometry.geometries as Mesh[]).map(triangles)[2]).toBeGreaterThan(panels * 5);
  // With lod each building carries its three levels.
  const lod = blocks({ lots: [square(0, 0)], kinds: ['warehouse'], detail: 'lod', near: 50, far: 200 }).geometry.geometries[0] as Lod;
  expect(lod.levels.map(level => level.distance)).toEqual([0, 50, 200]);
});

test('a building stands on the ground its outline gives, its glass with it', () => {
  const flat = blocks({ kinds: ['warehouse'], lots: [square(0, 0)] }), hill = blocks({ kinds: ['warehouse'], base: 4, lots: [square(0, 0), { footprint: square(60, 0), base: 31.5, height: 20 }] });
  const [low, high] = hill.geometry.geometries as Mesh[], [level] = flat.geometry.geometries as Mesh[];
  expect(span(low, 1)[0]).toBeCloseTo(4, 6);
  expect(span(low, 1)[1]).toBeCloseTo(span(level, 1)[1] + 4, 6);
  expect(span(high, 1)[0]).toBeCloseTo(31.5, 6);
  // A height is from the building's own ground.
  expect(Math.abs(span(high, 1)[1] - 51.5)).toBeLessThan(2.6);
  expect(span(hill.glass.geometries[0] as Mesh, 1)[0]).toBeCloseTo(span(flat.glass.geometries[0] as Mesh, 1)[0] + 4, 6);
  // Nothing else moves, and every level of detail is lifted.
  expect(low.positions.filter((_, at) => at % 3 !== 1)).toEqual(level.positions.filter((_, at) => at % 3 !== 1));
  const lod = blocks({ kinds: ['warehouse'], detail: 'lod', lots: [{ footprint: square(0, 0), base: 7 }] }).geometry.geometries[0] as Lod;
  for (const each of lod.levels) expect(span(each.geometry!, 1)[0]).toBeCloseTo(7, 6);
  // With auto, distance is from the eye to the building on its ground.
  const far = blocks({ kinds: ['warehouse'], detail: 'auto', near: 50, eye: [12, 0, 12], lots: [{ footprint: square(0, 0), base: 300 }] }).geometry.geometries[0] as Mesh;
  expect(triangles(far)).toBeLessThan(triangles(level) + 1);
  expect(refused({ lots: [{ footprint: square(0, 0), base: 'high' }] })).toMatch(/lots\[0\]\.base must be a number/);
});

test('its glass can be lit, a courtyard is left open, and lots can be wired in', () => {
  const court = [[[0, 0], [40, 0], [40, 40], [0, 40]], [[12, 12], [28, 12], [28, 28], [12, 28]]];
  const built = blocks({ kinds: ['warehouse'] }, { lots: [court, square(60, 0)] });
  const { lit, dark } = litGlass({ share: 0.5 }, '/geo/lit', built.glass);
  expect(triangles(lit as Mesh)).toBeGreaterThan(0);
  expect(triangles(dark as Mesh)).toBeGreaterThan(0);
  // Walls face into the courtyard: there is glass inside the outline, well clear of its outer walls.
  const [whole] = built.glass.geometries as Mesh[];
  const inside = Array.from({ length: whole.positions.length / 3 }, (_, i) => [whole.positions[i * 3], whole.positions[i * 3 + 2]]).filter(([x, z]) => x > 10 && x < 30 && z > 10 && z < 30);
  expect(inside.length).toBeGreaterThan(0);
});

test('what is wrong is said, with the outline it is wrong in', () => {
  expect(refused({})).toMatch(/\/geo\/town: lots must be a list of outlines/);
  expect(refused({ lots: [square(0, 0), [[0, 0], [1, 1]]] })).toMatch(/lots\[1\] must be a footprint/);
  expect(refused({ lots: [{ footprint: square(0, 0), height: -3 }] })).toMatch(/lots\[0\]\.height must be a number more than 0/);
  expect(refused({ lots: [{ footprint: square(0, 0), kind: 'castle' }] })).toMatch(/lots\[0\]\.kind must be one of/);
  expect(refused({ lots: [square(0, 0)], kinds: ['castle'] })).toMatch(/kinds must be a list of kinds of building/);
  expect(refused({ lots: [square(0, 0)], detail: 'fine' })).toMatch(/detail must be one of panels, full, mass, auto, lod/);
  expect(refused({ lots: [square(0, 0)], eye: [1, 2] })).toMatch(/eye must be a place/);
  expect(refused({ lots: [square(0, 0)], detail: 'auto', near: 500, far: 100 })).toMatch(/far must be more than near/);
  // A footprint that crosses itself is refused by the building, which says which outline.
  expect(refused({ lots: [square(0, 0), [[0, 0], [10, 10], [10, 0], [0, 10]]] })).toMatch(/\/geo\/town lots\[1\]/);
});
