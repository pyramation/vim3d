import { bbox, countPositions, type FeatureCollection, type Position, resampleGeoJSON, simplifyLine, simplifyRing } from '../dist/index.js';

const circle = (cx: number, cy: number, r: number, n: number): Position[] => {
  const ring: Position[] = [];
  for (let i = 0; i < n; i++) ring.push([cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
  ring.push(ring[0]);
  return ring;
};

const neighborhoods = (): FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'big', properties: { name: 'Big' }, geometry: { type: 'Polygon', coordinates: [circle(0, 0, 1, 400), circle(0, 0, 0.0001, 20)] } },
    { type: 'Feature', id: 'tiny', properties: { name: 'Tiny' }, geometry: { type: 'Polygon', coordinates: [circle(5, 5, 0.0001, 50)] } },
    { type: 'Feature', id: 'pin', properties: { name: 'Pin' }, geometry: { type: 'Point', coordinates: [1, 2] } },
    { type: 'Feature', id: 'street', properties: null, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0.0001], [2, 0], [3, 0]] } },
  ],
});

describe('simplifyLine', () => {
  test('drops points within tolerance and keeps the endpoints', () => {
    const line: Position[] = [[0, 0], [1, 0.05], [2, -0.05], [3, 0], [3, 5]];
    expect(simplifyLine(line, 0.1)).toEqual([[0, 0], [3, 0], [3, 5]]);
  });

  test('keeps every point at zero tolerance', () => {
    const line: Position[] = [[0, 0], [1, 1], [2, 0]];
    expect(simplifyLine(line, 0)).toEqual(line);
  });

  test('keeps the elevation of kept points', () => {
    expect(simplifyLine<Position>([[0, 0, 7], [1, 0, 8], [2, 0, 9]], 0.5)).toEqual([[0, 0, 7], [2, 0, 9]]);
  });
});

describe('simplifyRing', () => {
  test('stays closed', () => {
    const ring = simplifyRing(circle(0, 0, 1, 100), 0.01)!;
    expect(ring.length).toBeGreaterThanOrEqual(4);
    expect(ring.length).toBeLessThan(101);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  test('returns null when the ring collapses', () => {
    expect(simplifyRing(circle(0, 0, 0.001, 30), 1)).toBeNull();
  });
});

describe('resampleGeoJSON', () => {
  test('simplifies rings and lines, keeps points, drops collapsed polygons and holes', () => {
    const input = neighborhoods();
    const out = resampleGeoJSON(input, { tolerance: 0.001 })!;
    expect(out.features.map(feature => feature.id)).toEqual(['big', 'pin', 'street']);
    const big = out.features[0].geometry;
    expect(big?.type).toBe('Polygon');
    if (big?.type === 'Polygon') {
      expect(big.coordinates).toHaveLength(1);
      expect(big.coordinates[0].length).toBeLessThan(401);
    }
    expect(out.features[1].geometry).toEqual({ type: 'Point', coordinates: [1, 2] });
    expect(out.features[2].geometry).toEqual({ type: 'LineString', coordinates: [[0, 0], [3, 0]] });
    expect(out.features[0].properties).toEqual({ name: 'Big' });
    expect(countPositions(input)).toBe(401 + 21 + 51 + 1 + 4);
  });

  test('maxPositions finds a tolerance that fits the budget', () => {
    const out = resampleGeoJSON(neighborhoods(), { maxPositions: 40 })!;
    const count = countPositions(out);
    expect(count).toBeLessThanOrEqual(40);
    expect(count).toBeGreaterThan(20);
  });

  test('returns the input unchanged in shape when it already fits', () => {
    const input = neighborhoods();
    expect(countPositions(resampleGeoJSON(input, { maxPositions: 10_000 })!)).toBe(countPositions(input));
  });

  test('maxPositions keeps a lone polygon that fits at a lower tolerance', () => {
    const sliver: Position[] = [[0, 0], [10, 0], [10, 0.01], [5, 0.02], [0, 0.01], [0, 0]];
    const out = resampleGeoJSON({ type: 'Polygon', coordinates: [sliver] }, { maxPositions: 5 });
    expect(out?.type).toBe('Polygon');
    expect(countPositions(out!)).toBeLessThanOrEqual(5);
  });

  test('a lone geometry that collapses returns null', () => {
    expect(resampleGeoJSON({ type: 'Polygon', coordinates: [circle(0, 0, 0.001, 10)] }, { tolerance: 1 })).toBeNull();
  });

  test('bbox', () => {
    expect(bbox({ type: 'MultiPoint', coordinates: [[1, 5], [-2, 3], [4, -1]] })).toEqual([-2, -1, 4, 5]);
    expect(bbox({ type: 'FeatureCollection', features: [] })).toBeNull();
  });
});
