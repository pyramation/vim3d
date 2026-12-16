import { compileScene, evaluateFrame, measureGeometry, type Result } from '@vim3d/core';

import { bedKinds, bedMost, hedgeKinds, lawnKinds, lawnMost, plants } from '../dist/index.js';

const contexts = plants();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
type Mesh = { positions: number[]; normals?: number[]; colors: number[]; indices: number[] };
type Instances = { kind: 'instances'; geometry: Mesh; matrices: number[] };
type Merge = { kind: 'merge'; geometries: (Mesh | Instances)[] };
type Lod = { kind: 'lod'; levels: { distance: number; geometry: Merge }[] };
const made = <T = Merge>(type: string, ...lines: string[]) => value(evaluateFrame(value(compileScene({ path: 'g.vim3d', text: [`node /geo/g ${type}`, ...lines].join('\n') }, { contexts })), 0))
  .contexts.geo[0].outputs as unknown as { geometry: T; points?: { points: { position: number[]; kind: string }[] } };
const refused = (type: string, ...lines: string[]): string => {
  const frame = evaluateFrame(value(compileScene({ path: 'g.vim3d', text: [`node /geo/g ${type}`, ...lines].join('\n') }, { contexts })), 0);
  return 'diagnostics' in frame ? `${frame.diagnostics[0].code}: ${frame.diagnostics[0].message}` : 'built';
};
const places = (one: Instances) => Array.from({ length: one.matrices.length / 16 }, (_, i) => one.matrices.slice(i * 16 + 12, i * 16 + 15));
const span = (mesh: Mesh, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [Math.min(...all), Math.max(...all)].map(v => +v.toFixed(6)); };
const sound = (mesh: Mesh): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 2)).toBe(true);
  for (const index of mesh.indices) expect(index).toBeLessThan(mesh.positions.length / 3);
  if (mesh.normals) for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 4);
};

test('a lawn is one sheet of ground and a few tufts, each drawn all over it', () => {
  const { geometry } = made<Lod>('geo:lawn');
  // From far off, the ground alone.
  expect([geometry.kind, geometry.levels.map(level => [level.distance, level.geometry.geometries.length])]).toEqual(['lod', [[0, 5], [60, 1]]]);
  const [ground, ...tufts] = geometry.levels[0].geometry.geometries as [Mesh, ...Instances[]];
  sound(ground);
  expect([span(ground, 0), span(ground, 1), span(ground, 2)]).toEqual([[-5, 5], [0.012, 0.012], [-5, 5]]);
  // Mown in stripes: twelve bands across ten units at 0.9 each, and two shades of them.
  expect(ground.indices).toHaveLength(12 * 6);
  expect(new Set(ground.colors.filter((_, i) => i % 3 === 1).map(c => c.toFixed(4))).size).toBe(2);
  // 36 tufts to a square unit: one to each square of a grid, every one on the ground it covers.
  const all = tufts.flatMap(places);
  expect(all).toHaveLength(3600);
  for (const [x, y, z] of all) expect(Math.abs(x) <= 5 && Math.abs(z) <= 5 && y === 0.012).toBe(true);
  for (const one of tufts) {
    sound(one.geometry);
    // A tuft is five blades, each three triangles seen from both sides, and no taller than the grass. It has no normals: each side is lit as it is.
    expect(one.geometry.indices).toHaveLength(5 * 3 * 2 * 3);
    expect(one.geometry.normals).toBeUndefined();
    expect(span(one.geometry, 1)[0]).toBe(0);
    expect(span(one.geometry, 1)[1]).toBeLessThan(0.06 * 1.2);
  }
  const { drawn, stored } = measureGeometry(geometry);
  expect([drawn, stored]).toEqual([24 + 3600 * 30, 24 + 4 * 30]);
  // The same lawn twice is the same; another seed is another scattering.
  expect(made('geo:lawn').geometry).toEqual(geometry);
  expect(places((made<Lod>('geo:lawn', 'set seed 5').geometry.levels[0].geometry.geometries[1]) as Instances)[0]).not.toEqual(places(tufts[0])[0]);
});

test('a lawn takes a kind, its numbers, and ground of any shape', () => {
  expect(Object.keys(lawnKinds)).toEqual(['lawn', 'rough', 'meadow', 'dry', 'clover']);
  for (const kind of Object.keys(lawnKinds)) for (const one of made<Lod>('geo:lawn', `set kind ${kind}`, 'set width 3', 'set depth 3').geometry.levels[0].geometry.geometries.slice(1)) sound((one as Instances).geometry);
  // A meadow has flowers in it: two more things drawn, and they stand taller than a lawn.
  const meadow = made<Lod>('geo:lawn', 'set kind meadow', 'set width 4', 'set depth 4').geometry.levels[0].geometry.geometries;
  expect(meadow).toHaveLength(1 + 4 + 2);
  expect(span((meadow[1] as Instances).geometry, 1)[1]).toBeGreaterThan(0.25);
  // Its own numbers: taller, thinner, no stripes; with far 0 it is one level, and with no grass, the ground.
  const own = made('geo:lawn', 'set height 0.2', 'set density 4', 'set stripes 0', 'set far 0', 'set width 4', 'set depth 4').geometry;
  expect(own.kind).toBe('merge');
  expect((own.geometries[0] as Mesh).indices).toHaveLength(6);
  expect(own.geometries.slice(1).flatMap(one => places(one as Instances))).toHaveLength(64);
  expect(made('geo:lawn', 'set density 0').geometry.geometries).toHaveLength(1);
  // An outline: an L of ground. No tuft stands in the corner that is cut away, and the ground is the L.
  const shaped = made<Lod>('geo:lawn', 'set outline [[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]]').geometry.levels[0].geometry.geometries;
  const sheet = shaped[0] as Mesh, standing = shaped.slice(1).flatMap(one => places(one as Instances));
  expect(sheet.indices).toHaveLength(4 * 3);
  expect(standing.length).toBeGreaterThan(20 * 36 * 0.9);
  expect(standing.length).toBeLessThan(20 * 36 * 1.1);
  for (const [x, , z] of standing) expect(x > 2 && z > 2).toBe(false);
  // Its faces look up, whichever way round the outline is given.
  for (const order of ['[[0,0],[4,0],[4,4],[0,4]]', '[[0,0],[0,4],[4,4],[4,0]]']) {
    const { positions: p, indices: n } = made('geo:lawn', `set outline ${order}`, 'set density 0').geometry.geometries[0] as Mesh;
    for (let i = 0; i < n.length; i += 3) {
      const [a, b, c] = [n[i] * 3, n[i + 1] * 3, n[i + 2] * 3];
      expect((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])).toBeGreaterThan(0);
    }
  }
  // A very large lawn is thinned, not refused.
  const park = made<Lod>('geo:lawn', 'set width 200', 'set depth 200').geometry.levels[0].geometry.geometries.slice(1).flatMap(one => places(one as Instances));
  expect(park.length).toBeLessThanOrEqual(lawnMost);
  expect(park.length).toBeGreaterThan(lawnMost * 0.9);
  expect(refused('geo:lawn', 'set kind astroturf')).toBe('invalid-planting: /geo/g: kind must be one of lawn, rough, meadow, dry, clover');
  expect(refused('geo:lawn', 'set height 9')).toContain('height must be a number from 0.01 to 3');
  expect(refused('geo:lawn', 'set color "green"')).toContain('color must be a colour such as "#3f7a2c"');
  expect(refused('geo:lawn', 'set outline [[0,0],[1,1]]')).toContain('outline must be a list of 3 to 256 corners, each [x, z]');
  expect(refused('geo:lawn', 'set outline [[0,0],[4,4],[4,0],[0,4]]')).toContain('outline must not cross itself');
  expect(refused('geo:lawn', 'set outline [[0,0],[4,0],[4,4],[2,-2],[0,4]]')).toContain('outline must not cross itself');
  expect(refused('geo:lawn', 'set outline [[0,0],[1,1],[2,2]]')).toContain('outline must enclose some ground');
});

test('a hedge is a body along a path, with sprays of leaves set on it', () => {
  expect(Object.keys(hedgeKinds)).toEqual(['box', 'low', 'round', 'tall', 'loose']);
  const { geometry } = made<Lod>('geo:hedge');
  expect(geometry.levels.map(level => [level.distance, level.geometry.geometries.length])).toEqual([[0, 4], [40, 1]]);
  const [body, ...sprays] = geometry.levels[0].geometry.geometries as [Mesh, ...Instances[]];
  sound(body);
  // Six long, about 1.1 tall and 0.6 wide, give or take how far it swells; and standing on the ground.
  const [x, y, z] = [span(body, 0), span(body, 1), span(body, 2)];
  expect(x[0]).toBeGreaterThan(-3.1); expect(x[1]).toBeLessThan(3.1); expect(x[1] - x[0]).toBeGreaterThan(5.9);
  expect(y[0]).toBe(0); expect(y[1]).toBeGreaterThan(1.05); expect(y[1]).toBeLessThan(1.16);
  expect(z[1] - z[0]).toBeGreaterThan(0.56); expect(z[1] - z[0]).toBeLessThan(0.68);
  // Its faces look outward: each corner's normal points away from the line down its middle.
  for (let i = 0; i < body.positions.length; i += 3) {
    const out = [0, body.positions[i + 1] - 0.5, body.positions[i + 2]];
    if (Math.abs(body.positions[i]) < 2.8 && Math.hypot(out[1], out[2]) > 0.2) expect(out[1] * body.normals![i + 1] + out[2] * body.normals![i + 2]).toBeGreaterThan(0);
  }
  // Leaves: about 90 sprays to a square unit of it, each set on its surface.
  const on = sprays.flatMap(places), surface = 6 * (1.1 * 2 + 0.6);
  expect(on.length).toBeGreaterThan(surface * 90 * 0.8);
  expect(on.length).toBeLessThan(surface * 90 * 1.25);
  for (const [px, py, pz] of on) expect(Math.abs(px) < 3.15 && py >= 0 && py < 1.2 && Math.abs(pz) < 0.4).toBe(true);
  for (const one of sprays) {
    sound(one.geometry);
    expect(one.geometry.indices).toHaveLength(4 * 2 * 2 * 3);
    // Each is turned and scaled, never sheared: its three directions are square to each other.
    const m = one.matrices.slice(0, 16), dot = (a: number, b: number) => m[a] * m[b] + m[a + 1] * m[b + 1] + m[a + 2] * m[b + 2];
    expect([dot(0, 4), dot(0, 8), dot(4, 8)].map(v => +v.toFixed(9) + 0)).toEqual([0, 0, 0]);
  }
  // Taller, wider, with a round top and no leaves: one mesh, as tall as it is told.
  const plain = made('geo:hedge', 'set kind round', 'set height 2', 'set width 1', 'set bumps 0', 'set leaves 0', 'set far 0').geometry;
  expect(plain.geometries).toHaveLength(1);
  expect([span(plain.geometries[0] as Mesh, 1), span(plain.geometries[0] as Mesh, 2)]).toEqual([[0, 2], [-0.5, 0.5]]);
  expect(refused('geo:hedge', 'set kind yew')).toContain('kind must be one of box, low, round, tall, loose');
  expect(refused('geo:hedge', 'set round 2')).toContain('round must be a number from 0 to 1');
  expect(refused('geo:hedge', 'set path [[0,0]]')).toContain('path must be a list of 2 to 512 places, each [x, z]');
  expect(refused('geo:hedge', 'set path [[1,1],[1,1]]')).toContain('path must have two places that are apart');
});

test('a hedge follows its path round corners, and a path that closes is a ring', () => {
  const bent = made('geo:hedge', 'set path [[0,0],[4,0],[4,4]]', 'set bumps 0', 'set leaves 0', 'set far 0', 'set round 0').geometry.geometries[0] as Mesh;
  // It keeps its width round the corner: the outside of the bend reaches the corner of the square it turns in.
  expect([span(bent, 0), span(bent, 2)]).toEqual([[0, 4.3], [-0.3, 4]]);
  const corner = bent.positions.some((value, i) => i % 3 === 0 && Math.abs(value - 4.3) < 1e-6 && Math.abs(bent.positions[i + 2] + 0.3) < 1e-6);
  expect(corner).toBe(true);
  // A ring has no ends: every edge of it is shared by two faces.
  const ring = made('geo:hedge', 'set path [[0,0],[4,0],[4,4],[0,4],[0,0]]', 'set leaves 0', 'set far 0').geometry.geometries[0] as Mesh;
  const open = made('geo:hedge', 'set path [[0,0],[4,0],[4,4],[0,4]]', 'set leaves 0', 'set far 0').geometry.geometries[0] as Mesh;
  // A ring is open only along the ground: every other edge of it is shared by two faces. An open hedge is the same, its ends closed over.
  for (const mesh of [ring, open]) {
    const count = new Map<string, number>();
    for (let i = 0; i < mesh.indices.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const key = [mesh.indices[i + a], mesh.indices[i + b]].sort((p, q) => p - q).join(); count.set(key, (count.get(key) ?? 0) + 1); }
    for (const [key, times] of count) {
      expect(times).toBeLessThanOrEqual(2);
      if (times === 1) for (const index of key.split(',')) expect(mesh.positions[Number(index) * 3 + 1]).toBe(0);
    }
  }
  // The ring comes round to where it began, on the far side of its first corner; the open one stops at its last place.
  expect([span(ring, 0)[0], span(ring, 2)[0]].every(low => low < -0.25)).toBe(true);
  expect(span(open, 0)[0]).toBeGreaterThan(-0.1);
});

test('a bed is soil, an edging and plants, each kind grown a few times and drawn where it stands', () => {
  expect(Object.keys(bedKinds)).toEqual(['border', 'roses', 'shade', 'dry', 'flowers']);
  const { geometry, points } = made('geo:bed', 'set width 8', 'set depth 3');
  const [soil, ...standing] = geometry.geometries as [Mesh, ...Instances[]];
  sound(soil);
  // Soil a little proud of the ground, and an edging 0.07 thick round it, 0.1 high.
  expect([span(soil, 0), span(soil, 1), span(soil, 2)]).toEqual([[-4.07, 4.07], [0, 0.1], [-1.57, 1.57]]);
  // One point for each plant, saying which; most are lavender, some boxwood.
  const kinds = points!.points.map(point => point.kind);
  expect(new Set(kinds)).toEqual(new Set(['lavender', 'boxwood']));
  expect(kinds.filter(kind => kind === 'lavender').length).toBeGreaterThan(kinds.filter(kind => kind === 'boxwood').length);
  for (const { position: [x, y, z] } of points!.points) expect(Math.abs(x) < 4 && Math.abs(z) < 1.5 && y === 0.06).toBe(true);
  // Every plant is drawn once: the places of the first mesh of each grown plant, together, are the points.
  const first = standing.filter((one, i) => i === 0 || one.matrices !== standing[i - 1].matrices);
  expect(first.flatMap(places).map(place => place.join()).sort()).toEqual(points!.points.map(point => point.position.join()).sort());
  // Two of each kind are grown (two sorts), each of them stems and leaves.
  expect(first.length).toBeLessThanOrEqual(4);
  const { drawn, stored } = measureGeometry(geometry);
  expect(stored).toBeLessThan(drawn * 0.6);
  // Its own plants, by share, with settings; closer together; of any shape; with no edging.
  const own = made('geo:bed', 'set plants ["fern", {"kind": "agave", "share": 0.2, "props": {"height": 0.4}}]', 'set spacing 0.6', 'set edge 0', 'set sorts 1', 'set detail image',
    'set outline [[0,0],[5,0],[5,2],[0,4]]');
  expect(new Set(own.points!.points.map(point => point.kind))).toEqual(new Set(['fern', 'agave']));
  expect(span(own.geometry.geometries[0] as Mesh, 1)).toEqual([0.02, 0.02]);
  expect(own.points!.points.length).toBeGreaterThan(made('geo:bed', 'set kind shade', 'set outline [[0,0],[5,0],[5,2],[0,4]]').points!.points.length);
  // From far off, with far set, only the soil.
  const far = made<Lod>('geo:bed', 'set far 30').geometry;
  expect(far.levels.map(level => [level.distance, level.geometry.geometries.length > 1])).toEqual([[0, true], [30, false]]);
  expect(refused('geo:bed', 'set kind rockery')).toContain('kind must be one of border, roses, shade, dry, flowers');
  expect(refused('geo:bed', 'set plants ["triffid"]')).toContain('invalid-plant');
  expect(refused('geo:bed', 'set plants []')).toContain('plants must be a list of 1 to 12 kinds of plant');
  expect(refused('geo:bed', 'set plants [{"kind": "fern", "share": 0}]')).toContain('plant 1: share must be a number above 0');
  expect(refused('geo:bed', 'set detail "sketch"')).toContain('detail must be mesh or image');
  expect(refused('geo:bed', 'set width 100', 'set depth 100', 'set spacing 0.1')).toContain(`at most ${bedMost} plants`);
});

test('the bushes are plants by name, each standing on the ground at its own size', () => {
  const sizes: Record<string, [number, number]> = { boxwood: [0.9, 1], lavender: [0.6, 0.7], hydrangea: [1.2, 1.5], fern: [0.7, 1.3], agave: [0.8, 1.3], rose: [1.1, 1.1], fountain: [1.1, 1.2] };
  for (const [kind, [height, spread]] of Object.entries(sizes)) {
    for (const detail of ['mesh', 'image']) {
      const { box, drawn } = measureGeometry(made('geo:plant', `set kind ${kind}`, `set detail ${detail}`).geometry);
      // Light enough to plant in numbers, no deeper than a hand in the ground, and about as tall and wide as it says.
      expect([kind, detail, drawn < 20000 && drawn > 300]).toEqual([kind, detail, true]);
      expect([kind, box[1] > -0.1, box[4] > height * 0.6 && box[4] < height * 1.4]).toEqual([kind, true, true]);
      expect([kind, box[3] - box[0] > spread * 0.6 && box[3] - box[0] < spread * 1.8]).toEqual([kind, true]);
    }
    // Another seed is another bush; a taller one is taller.
    const one = measureGeometry(made('geo:plant', `set kind ${kind}`).geometry).box, tall = measureGeometry(made('geo:plant', `set kind ${kind}`, `set height ${height * 1.6}`).geometry).box;
    expect(tall[4]).toBeGreaterThan(one[4] * 1.3);
  }
});
