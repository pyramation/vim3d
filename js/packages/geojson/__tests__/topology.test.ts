import { borders, countPositions, type FeatureCollection, type Polygon, type Position, resampleGeoJSON } from '../dist/index.js';

const key = (p: Position) => `${p[0]},${p[1]}`;

// A wiggly border along x = 1, from (1, 0) up to (1, 2).
const border: Position[] = [];
for (let i = 1; i < 40; i++) border.push([1 + 0.02 * Math.sin(i * 1.7) * (i % 3), (2 * i) / 40]);

const left: Position[] = [[0, 0], [1, 0], ...border, [1, 2], [0, 2], [0, 0]];
const down = border.slice().reverse();
// Starts mid-border, so plain per-ring resampling pins a different point.
const right: Position[] = [...down.slice(20), [1, 0], [2, 0], [2, 2], [1, 2], ...down.slice(0, 20), down[20]];

const pair = (): FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'left', properties: null, geometry: { type: 'Polygon', coordinates: [left] } },
    { type: 'Feature', id: 'right', properties: null, geometry: { type: 'Polygon', coordinates: [right] } },
  ],
});

const onBorder = (ring: Position[]) => new Set(ring.filter(([x, y]) => x > 0.5 && x < 1.5 && y > 0 && y < 2).map(key));
const ring = (fc: FeatureCollection, i: number) => (fc.features[i].geometry as Polygon).coordinates[0];

const wobble = (cx: number, cy: number, r: number, n: number, start: number): Position[] => {
  const out: Position[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * ((i + start) % n)) / n;
    const rr = r * (1 + 0.05 * Math.sin(((i + start) % n) * 2.3));
    out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  out.push(out[0]);
  return out;
};

describe('resampleGeoJSON with topology', () => {
  test('keeps a shared border identical in both polygons', () => {
    const out = resampleGeoJSON(pair(), { tolerance: 0.015, topology: true })!;
    const [a, b] = [onBorder(ring(out, 0)), onBorder(ring(out, 1))];
    expect(a.size).toBeGreaterThan(0);
    expect(a.size).toBeLessThan(border.length);
    expect([...a].sort()).toEqual([...b].sort());
    for (const r of [ring(out, 0), ring(out, 1)]) expect(key(r[0])).toBe(key(r[r.length - 1]));
  });

  test('without topology the same border comes out different', () => {
    const out = resampleGeoJSON(pair(), { tolerance: 0.015 })!;
    expect([...onBorder(ring(out, 0))].sort()).not.toEqual([...onBorder(ring(out, 1))].sort());
  });

  test('keeps the corners where borders meet', () => {
    const out = resampleGeoJSON(pair(), { tolerance: 0.5, topology: true })!;
    for (const corner of ['1,0', '1,2']) {
      expect(ring(out, 0).map(key)).toContain(corner);
      expect(ring(out, 1).map(key)).toContain(corner);
    }
  });

  test('matches an enclave to the hole it fills', () => {
    const outer: Position[] = [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]];
    const hole = wobble(0, 0, 1, 200, 0);
    const island = wobble(0, 0, 1, 200, 77).reverse();
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [outer, hole] } },
        { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [island] } },
      ],
    };
    const out = resampleGeoJSON(fc, { tolerance: 0.01, topology: true })!;
    const kept = (out.features[0].geometry as Polygon).coordinates[1];
    const filled = (out.features[1].geometry as Polygon).coordinates[0];
    expect(kept.length).toBeLessThan(hole.length);
    expect(new Set(kept.map(key))).toEqual(new Set(filled.map(key)));
  });

  test('fits maxPositions and keeps borders shared', () => {
    const out = resampleGeoJSON(pair(), { maxPositions: 20, topology: true })!;
    expect(countPositions(out)).toBeLessThanOrEqual(20);
    expect(out.features).toHaveLength(2);
    expect([...onBorder(ring(out, 0))].sort()).toEqual([...onBorder(ring(out, 1))].sort());
  });

  test('drops polygons that collapse and keeps points and short lines', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [wobble(9, 9, 0.0001, 30, 0)] } },
        { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [1, 1] } },
        { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[0, 0], [0, 0]] } },
      ],
    };
    const out = resampleGeoJSON(fc, { tolerance: 0.1, topology: true })!;
    expect(out.features.map(f => f.geometry!.type)).toEqual(['Point', 'LineString']);
  });
});

test('handles arcs longer than the argument limit', () => {
  const n = 300000;
  const line: Position[] = Array.from({ length: n }, (_, i) => [i / n, Math.sin(i)]);
  const out = resampleGeoJSON({ type: 'LineString', coordinates: line }, { topology: true })!;
  expect(out.coordinates).toHaveLength(n);
});

test('drops rings that collapse to collinear junctions', () => {
  // Three squares meet the middle one at (0, 0), (1, 0) and (2, 0) on its flat side.
  const flat: Position[] = [[0, 0], [1, 0.001], [1, 0], [2, 0], [1, -0.001], [0, 0]];
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [flat] } },
      { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[0, 0], [0, 1]] } },
      { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[1, 0], [1, 1]] } },
      { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[2, 0], [2, 1]] } },
    ],
  };
  const out = resampleGeoJSON(fc, { tolerance: 0.01, topology: true })!;
  expect(out.features.map(f => f.geometry!.type)).toEqual(['LineString', 'LineString', 'LineString']);
});

test('keeps tiny rings far from the origin', () => {
  const [x, y] = [-122.4194155, 37.7749295];
  const d = 1e-7;
  const ring: Position[] = [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
  const out = resampleGeoJSON({ type: 'Polygon', coordinates: [ring] }, { topology: true });
  expect(out).toEqual({ type: 'Polygon', coordinates: [ring] });
});

describe('borders', () => {
  test('returns a shared border once', () => {
    const lines = borders(pair()).coordinates;
    expect(lines).toHaveLength(3);
    expect(lines.reduce((n, line) => n + line.length, 0)).toBe(border.length + 2 + 4 + 4);
  });

  test('returns an enclave ring once', () => {
    const outer: Position[] = [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]];
    const lines = borders({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [outer, wobble(0, 0, 1, 50, 0)] } },
        { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [wobble(0, 0, 1, 50, 13)] } },
      ],
    }).coordinates;
    expect(lines).toHaveLength(2);
  });

  test('dedupes lines that overlap', () => {
    const lines = borders({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0], [2, 0]] } },
        { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[2, 0], [1, 0], [0, 0]] } },
      ],
    }).coordinates;
    expect(lines).toEqual([[[0, 0], [1, 0], [2, 0]]]);
  });
});
