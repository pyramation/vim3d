import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cli = resolve(__dirname, '../dist/cli.js');
const run = (input: string, out: string) => spawnSync(process.execPath, [
  cli, 'tile', input, '--out', out, '--origin', '40,-75,100', '--max-features', '1',
], { encoding: 'utf8' });

test.each([['--origin', '-33.86,151.21,0'], ['--origin=-33.86,151.21,0']])(
  'accepts a negative origin with %s',
  (...origin) => {
    const dir = mkdtempSync(join(tmpdir(), 'vim3d-tiles-'));
    try {
      const input = join(dir, 'input.geojson');
      const out = join(dir, 'out');
      writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features: [
        { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [151.21, -33.86] } },
      ] }));
      expect(spawnSync(process.execPath, [cli, 'tile', input, '--out', out, ...origin], { encoding: 'utf8' }))
        .toMatchObject({ status: 0, stderr: '' });
      expect(JSON.parse(readFileSync(join(out, 'tileset.json'), 'utf8')).origin).toEqual({
        lat: -33.86, lon: 151.21, elevation: 0,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('tiles a local collection, sampling the overview and preserving whole features in bounded leaves', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-tiles-'));
  try {
    const input = join(dir, 'input.geojson');
    const out = join(dir, 'out');
    const read = (file: string) => JSON.parse(readFileSync(join(out, file), 'utf8'));
    const features = [
      { type: 'Feature', id: 'acme/west', properties: { name: 'west' },
        geometry: { type: 'LineString', coordinates: [[-75.01, 40, 110], [-75.001, 40, 120]] } },
      { type: 'Feature', id: 'acme/east', properties: { name: 'east' },
        geometry: { type: 'Point', coordinates: [-74.99, 40] } },
    ];
    writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', attribution: 'Acme', features }));
    expect(run(input, out)).toMatchObject({ status: 0, stderr: '' });
    const { version, origin, root } = read('tileset.json');
    expect(version).toBe(1);
    expect(origin).toEqual({ lat: 40, lon: -75, elevation: 100 });
    expect(root.geometricError).toBeGreaterThan(0);
    expect(root.children).toHaveLength(2);
    expect(root.bounds[0]).toBeLessThan(0);
    expect(root.bounds[3]).toBeGreaterThan(0);
    expect(root.bounds[4]).toBeGreaterThan(19);
    expect(read(root.url).features).toHaveLength(1);
    const payloads = root.children.map(({ url }) => read(url));
    expect(payloads.every(payload => payload.attribution === 'Acme' && payload.features.length === 1)).toBe(true);
    expect(payloads.flatMap(payload => payload.features)).toEqual(expect.arrayContaining(features));
    expect(run(input, out)).toMatchObject({ status: 1 });
    expect(read('tileset.json').root).toEqual(root);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects an unsplittable tile before creating the output directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-tiles-'));
  try {
    const input = join(dir, 'input.geojson');
    const out = join(dir, 'out');
    const feature = { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [-75, 40] } };
    writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features: [feature, feature] }));
    expect(run(input, out)).toMatchObject({ status: 1, stderr: expect.stringContaining('cannot fit the limits') });
    expect(existsSync(out)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('skips null geometries and reports their count on stderr', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-tiles-'));
  try {
    const input = join(dir, 'input.geojson');
    const out = join(dir, 'out');
    const feature = { type: 'Feature', id: 'acme/located', properties: null, geometry: { type: 'Point', coordinates: [-75, 40] } };
    const unlocated = { type: 'Feature', properties: null, geometry: null };
    writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features: [unlocated, feature, unlocated] }));
    expect(run(input, out)).toMatchObject({ status: 0, stderr: 'Skipped 2 feature(s) with null geometry\n' });
    const { root } = JSON.parse(readFileSync(join(out, 'tileset.json'), 'utf8'));
    expect(JSON.parse(readFileSync(join(out, root.url), 'utf8')).features).toEqual([feature]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
