import { geodeticToScene } from '@vim3d/core';

import type { FeatureCollection, MeshGeometry, Position } from '../dist/index.js';
import { toSceneFills, toScenePoints, toSceneRibbons } from '../dist/index.js';

const origin = { lat: 37.7749, lon: -122.4194, elevation: 0 };
const metre = 1 / 111320;

function triangles(geometry: MeshGeometry) {
  const { positions: p, indices } = geometry;
  const out: { area: number; up: number }[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => index * 3);
    const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
    out.push({ area: Math.abs(up) / 2, up });
  }
  return out;
}

const area = (geometry: MeshGeometry) => triangles(geometry).reduce((sum, t) => sum + t.area, 0);

const square = (lon: number, lat: number, size: number): Position[] =>
  [[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]];

test('points carry their properties, labels and trees alike', () => {
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', id: 'label-1', properties: { kind: 'label', name: 'Alamo Square' }, geometry: { type: 'Point', coordinates: [-122.4346, 37.7764] } },
      { type: 'Feature', properties: { kind: 'tree', species: 'London plane' }, geometry: { type: 'MultiPoint', coordinates: [[-122.43, 37.77, 4], [-122.431, 37.771]] } },
      { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[-122.43, 37.77], [-122.431, 37.771]] } },
    ],
  };
  const points = toScenePoints(fc, origin, { elevation: 2 });
  expect(points).toHaveLength(3);
  expect(points[0]).toEqual({ id: 'label-1', properties: { kind: 'label', name: 'Alamo Square' }, position: geodeticToScene(origin, 37.7764, -122.4346, 2) });
  expect(points[1].properties).toEqual({ kind: 'tree', species: 'London plane' });
  expect(points[1].position).toEqual(geodeticToScene(origin, 37.77, -122.43, 4));
  expect(points[2].position).toEqual(geodeticToScene(origin, 37.771, -122.431, 2));
});

test('polygons fill as upward meshes with holes cut out', () => {
  const outer = square(-122.4194, 37.7749, 100 * metre);
  const hole = square(-122.4194 + 25 * metre, 37.7749 + 25 * metre, 50 * metre).reverse();
  const [fill] = toSceneFills({ type: 'Feature', id: 3, properties: { name: 'Park' }, geometry: { type: 'Polygon', coordinates: [outer, hole] } }, origin);
  expect(fill).toMatchObject({ id: 3, properties: { name: 'Park' }, geometry: { primitive: 'mesh' } });
  expect(fill.geometry.positions).toHaveLength(8 * 3);
  expect(triangles(fill.geometry).every(t => t.up > 0)).toBe(true);
  const [solid] = toSceneFills({ type: 'Polygon', coordinates: [outer] }, origin);
  const [cut] = toSceneFills({ type: 'Polygon', coordinates: [hole] }, origin);
  expect(area(fill.geometry)).toBeCloseTo(area(solid.geometry) - area(cut.geometry), 3);
});

test('each MultiPolygon part fills on its own; degenerate rings are skipped', () => {
  const fills = toSceneFills({
    type: 'MultiPolygon',
    coordinates: [[square(-122.42, 37.77, 0.001)], [square(-122.41, 37.77, 0.001)], [[[-122.4, 37.7], [-122.4, 37.7]]]],
  }, origin);
  expect(fills).toHaveLength(2);
});

test('lines become ribbons of the property width, rings do not', () => {
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'Fulton St', width: 20 }, geometry: { type: 'LineString', coordinates: [[-122.4194, 37.7749], [-122.4194 + 100 * metre, 37.7749]] } },
      { type: 'Feature', properties: { name: 'Path' }, geometry: { type: 'LineString', coordinates: [[-122.4194, 37.7749], [-122.4194, 37.7749 + 100 * metre]] } },
      { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [square(-122.42, 37.77, 0.001)] } },
    ],
  };
  const ribbons = toSceneRibbons(fc, origin, { width: 4, widthProperty: 'width' });
  expect(ribbons.map(r => r.properties!.name)).toEqual(['Fulton St', 'Path']);
  const [street, path] = ribbons.map(r => r.geometry);
  expect(triangles(street).every(t => t.up > 0)).toBe(true);
  expect(area(street) / 20).toBeCloseTo(Math.hypot(street.positions[6] - street.positions[0], street.positions[8] - street.positions[2]), 1);
  expect(area(path) / 4).toBeGreaterThan(95);
});

function sections(geometry: MeshGeometry): number[] {
  const p = geometry.positions;
  const widths: number[] = [];
  for (let i = 0; i < p.length; i += 6) widths.push(Math.hypot(p[i] - p[i + 3], p[i + 2] - p[i + 5]));
  return widths;
}

const east = (m: number) => -122.4194 + m * metre / Math.cos(37.7749 * Math.PI / 180);
const north = (m: number) => 37.7749 + m * metre;

test('ribbon corners are mitered', () => {
  const [corner] = toSceneRibbons({ type: 'LineString', coordinates: [[east(0), north(0)], [east(100), north(0)], [east(100), north(100)]] }, origin, { width: 10 });
  const widths = sections(corner.geometry);
  expect(widths).toHaveLength(3);
  expect(widths[1]).toBeCloseTo(10 * Math.SQRT2, 0);
  expect(toSceneRibbons({ type: 'LineString', coordinates: [[-122.4, 37.7], [-122.4, 37.7]] }, origin)).toEqual([]);
});

test('hairpins and bends after short segments are beveled at full width', () => {
  const hairpin: Position[] = [[east(0), north(0)], [east(100), north(0)], [east(0), north(1)]];
  const short: Position[] = [[east(0), north(0)], [east(1), north(0)], [east(1), north(100)]];
  for (const coordinates of [hairpin, short]) {
    const [strip] = toSceneRibbons({ type: 'LineString', coordinates }, origin, { width: 10 });
    const widths = sections(strip.geometry);
    expect(widths).toHaveLength(4);
    widths.forEach(width => expect(width).toBeCloseTo(10, 3));
    expect(triangles(strip.geometry).every(t => t.up >= 0)).toBe(true);
  }
});

test('a closed street joins where it starts', () => {
  const loop: Position[] = [[east(0), north(0)], [east(100), north(0)], [east(100), north(100)], [east(0), north(100)], [east(0), north(0)]];
  const [ring] = toSceneRibbons({ type: 'LineString', coordinates: loop }, origin, { width: 10 });
  const p = ring.geometry.positions;
  expect(p.slice(-6)).toEqual(p.slice(0, 6));
  expect(sections(ring.geometry)[0]).toBeCloseTo(10 * Math.SQRT2, 0);
  expect(area(ring.geometry)).toBeCloseTo(110 * 110 - 90 * 90, -1);
});
