import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { cloudHorizons, cloudKinds, type PatternImage, patternNodeTypes, patterns, patternsCatalog, skyFile, skyKinds, skyScene, withSkies } from '../dist/index.js';

const contexts = patterns();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const header = 'vim3d 2\nworld origin 37.7749 -122.4194 10\nworld datetime 2026-06-18T16:30:00-07:00\n';
const compiled = (text: string, read = withSkies()) => value(compileScene({ path: '/scenes/s.vim3d', text }, { contexts, readFile: read }));
const built = (text: string) => {
  const scene = compiled(text), frame = value(evaluateFrame(scene, 0));
  return { world: frame.world!, clouds: (frame.contexts?.geo ?? []).filter(entry => entry.type === 'geo:clouds'), objects: frame.objects.map(object => object.path) };
};
const names = Object.keys(skyKinds);
type Sheet = { positions: number[]; indices: number[]; uvs: number[]; image: PatternImage; sky: boolean; horizon?: number[]; opacity?: number };
const clouds = patternNodeTypes().find(node => node.type === 'geo:clouds')!;
const layer = (props: Record<string, unknown>) => (clouds.evaluate({
  path: '/geo/c', props: { ...Object.fromEntries((clouds.props ?? []).filter(prop => prop.default !== undefined).map(prop => [prop.name, prop.default])), resolution: 32, ...props }, inputs: {},
} as never) as { geometry: Sheet }).geometry;

test('a sky is included by name: it sets the sun, the light of the sky and the air, and brings its cloud', () => {
  expect(names).toEqual(['clear', 'fair', 'hazy', 'mackerel', 'broken', 'overcast', 'mist', 'storm']);
  for (const name of names) {
    const sky = skyKinds[name], made = built(`${header}include skies/${name}.vim3d\n`);
    expect([name, made.world.sunIntensity, made.world.skyLightIntensity]).toEqual([name, sky.sun ?? 1, sky.light ?? 1]);
    expect([made.world.sky, made.world.skyLighting, made.world.sunLight]).toEqual([true, true, true]);
    expect(made.world.haze?.density ?? 0).toBe(sky.haze?.density ?? 0);
    if (sky.haze) expect([made.world.haze!.height, made.world.haze!.color]).toEqual([sky.haze.height ?? 0, sky.haze.color ?? [1, 1, 1]]);
    // A layer of cloud for each it names, of that kind, each on an object of its own.
    expect(made.clouds.map(entry => (entry.props as { kind: string }).kind)).toEqual((sky.clouds ?? []).map(one => one.kind));
    expect(made.objects.filter(path => path.startsWith('/obj/sky-'))).toHaveLength(sky.clouds?.length ?? 0);
    for (const entry of made.clouds) expect((entry.outputs.geometry as unknown as Sheet).sky).toBe(true);
    expect((sky.about ?? '').length).toBeGreaterThan(40);
    // Every cloud it names is one there is.
    for (const one of sky.clouds ?? []) expect(Object.keys(cloudKinds)).toContain(one.kind);
  }
  // What a sky says of its cloud is what the cloud is given.
  const storm = built(`${header}include skies/storm.vim3d\n`).clouds.map(entry => entry.props as Record<string, unknown>);
  expect(storm[1]).toMatchObject({ kind: 'stratocumulus', coverage: 0.6, height: 700, horizon: 1, colors: { lit: '#5f646d', base: '#2c3037' } });
});

test('the time of day stays the scene\'s own, and a line after the include changes the sky', () => {
  const noon = built(`${header}include skies/broken.vim3d\n`), night = built(`${header.replace('T16:30', 'T23:30')}include skies/broken.vim3d\n`);
  expect(noon.world.daylight).toBe(1);
  expect(night.world.daylight).toBe(0);
  expect(night.world.sunIntensity).toBe(noon.world.sunIntensity);
  const changed = built(`${header}include skies/mist.vim3d\nworld sun intensity 0.6\nworld haze density 0.002\ns /geo/sky-mist\nset coverage 0.5\n`);
  expect([changed.world.sunIntensity, changed.world.haze!.density, changed.world.haze!.height]).toEqual([0.6, 0.002, 60]);
  expect((changed.clouds[0].props as { coverage: number }).coverage).toBe(0.5);
  // One sky after another: the second is the weather, though the first one's cloud is still there to take away.
  const two = built(`${header}include skies/storm.vim3d\ninclude skies/clear.vim3d\n`);
  expect([two.world.sunIntensity, two.world.haze?.density ?? 0]).toEqual([1, 0]);
});

test('a host reads a scene\'s files through withSkies: its own file first, then the sky of that name', () => {
  const read = withSkies((file: string) => file === '/scenes/skies/fair.vim3d' ? 'vim3d 2\nworld sun intensity 0.3\n' : file === '/scenes/notes.txt' ? 'notes' : null);
  // A file that is there is the one used: a scene keeps its own copy of a sky.
  expect(read('/scenes/skies/fair.vim3d')).toBe('vim3d 2\nworld sun intensity 0.3\n');
  expect(compiled(`${header}include skies/fair.vim3d\n`, read).world!.sunIntensity).toBe(0.3);
  expect(read('/scenes/notes.txt')).toBe('notes');
  // One that is not is the sky of that name, from whatever folder it is asked for.
  expect(read('/scenes/skies/storm.vim3d')).toBe(skyScene('storm', skyKinds.storm));
  expect(withSkies()('skies/storm.vim3d')).toBe(skyScene('storm', skyKinds.storm));
  expect(skyFile('storm')).toBe('skies/storm.vim3d');
  // Nothing else is made up: not a sky there is not, nor a file of another name or in another folder.
  for (const file of ['/scenes/skies/tornado.vim3d', '/scenes/storm.vim3d', '/scenes/skies/storm.txt', '/scenes/myskies/storm.vim3d', '/scenes/skies/x/storm.vim3d', '/scenes/skies/constructor.vim3d']) {
    expect([file, read(file)]).toEqual([file, null]);
  }
  const missing = compileScene({ path: '/scenes/s.vim3d', text: `${header}include skies/tornado.vim3d\n` }, { contexts, readFile: withSkies() });
  expect('diagnostics' in missing).toBe(true);
  // A host gives skies of its own.
  const mine = { ...skyKinds, smog: { about: 'Brown air.', sun: 0.4, haze: { density: 0.003, color: [0.5, 0.4, 0.3] as const } } };
  expect(compiled(`${header}include skies/smog.vim3d\n`, withSkies(undefined, mine)).world!.haze).toMatchObject({ density: 0.003, color: [0.5, 0.4, 0.3] });
  expect(withSkies()('/scenes/skies/smog.vim3d')).toBeNull();
});

test('a sky written out is a whole scene file: a version line, the weather as world lines, then its cloud', () => {
  const text = skyScene('hazy', skyKinds.hazy).split('\n');
  expect(text.slice(0, 2)).toEqual(['vim3d 2', '# hazy: ' + skyKinds.hazy.about]);
  expect(text).toEqual(expect.arrayContaining([
    'world sun intensity 0.75', 'world sky intensity 1.1', 'world haze density 0.0012', 'world haze height 400', 'world haze color 0.86 0.87 0.88',
    'node /geo/sky-hazy geo:clouds', 'set kind cirrus', 'set coverage 0.55', 'set opacity 0.8', 'name sky-hazy', 'connect /geo/sky-hazy/geometry /obj/sky-hazy/geometry',
  ]));
  // Clear air is said too, so that a sky is the whole weather whatever came before it.
  expect(skyScene('clear', skyKinds.clear)).toContain('world haze density 0\n');
  expect(skyScene('fair', skyKinds.fair)).toContain('node /geo/sky-fair-1 geo:clouds\nset kind cumulus\n');
  expect(skyScene('fair', skyKinds.fair)).toContain('node /geo/sky-fair-2 geo:clouds\nset kind cirrus\n');
  // The files in the documentation are these.
  const folder = resolve(__dirname, '../../../../docs/patterns/skies');
  expect(readdirSync(folder).sort()).toEqual(names.map(name => name + '.vim3d').sort());
  for (const name of names) expect(readFileSync(resolve(folder, name + '.vim3d'), 'utf8')).toBe(skyScene(name, skyKinds[name]));
});

test('a layer of cloud that holds to the horizon says what it is there, and reaches it', () => {
  expect(cloudHorizons).toEqual({ stratus: 1, overcast: 1 });
  // Scattered cloud thins to nothing: its sheet is all there is.
  const cumulus = layer({ kind: 'cumulus' });
  expect(cumulus.horizon).toBeUndefined();
  expect(cumulus.positions).toHaveLength(25 * 25 * 3);
  // A sheet of cloud is one colour at the horizon, nearly solid: its own colour and cover, taken together.
  const overcast = layer({ kind: 'overcast' }), [r, g, b, solid] = overcast.horizon!;
  expect(solid).toBeGreaterThan(0.85);
  for (const part of [r, g, b]) {
    expect(part).toBeGreaterThan(0.4);
    expect(part).toBeLessThan(0.9);
  }
  const { pixels } = overcast.image;
  let alpha = 0;
  for (let at = 3; at < pixels.length; at += 4) alpha += pixels[at] / 255;
  expect(solid).toBeCloseTo(alpha / (pixels.length / 4), 3);
  // Past its edge it goes on level, far enough to be on the horizon, and then down below it.
  const ys = overcast.positions.filter((_, i) => i % 3 === 1), far = Math.max(...overcast.positions.map(Math.abs));
  expect(overcast.positions).toHaveLength((25 * 25 + 5 * 96) * 3);
  expect(overcast.indices).toHaveLength((24 * 24 * 2 + 5 * 96 * 2) * 3);
  expect(far / 1200).toBeGreaterThan(1000);
  expect(Math.min(...ys)).toBeLessThan(-far * 0.05);
  expect(ys.filter(y => y === 1200)).toHaveLength(25 * 25 + 4 * 96);
  expect(overcast.uvs).toHaveLength(overcast.positions.length / 3 * 2);
  for (const at of overcast.indices) expect(at).toBeLessThan(overcast.positions.length / 3);
  // Any layer can be told to, by as much as is asked; and a sheet can be told not to.
  const held = layer({ kind: 'cumulus', coverage: 0.5, horizon: 1 }), half = layer({ kind: 'cumulus', coverage: 0.5, horizon: 0.5 });
  expect(held.horizon![3]).toBeGreaterThan(0.15);
  expect(held.horizon![3]).toBeLessThan(0.8);
  expect(half.horizon![3]).toBeCloseTo(held.horizon![3] / 2, 3);
  expect(layer({ kind: 'overcast', horizon: 0 }).horizon).toBeUndefined();
  expect(() => layer({ kind: 'cumulus', horizon: 2 })).toThrow('horizon must be a number from 0 to 1');
});

test('the catalogue has every sky, each with its file and a scene that builds', () => {
  const catalog = patternsCatalog();
  expect(catalog.skies.map(sky => sky.name)).toEqual(names);
  for (const sky of [...catalog.skies.map(one => one.picture), ...catalog.skiesByDay]) {
    const made = built(sky.scene);
    expect(made.objects.filter(path => !path.startsWith('/obj/sky-')).length).toBeGreaterThan(5);
    expect(sky.size).toEqual([1200, 460]);
  }
  for (const sky of catalog.skies) expect([sky.file, sky.text]).toEqual([`skies/${sky.name}.vim3d`, skyScene(sky.name, skyKinds[sky.name])]);
  expect(catalog.skiesByDay.map(one => one.name)).toEqual(['sky-broken-at-dawn', 'sky-mackerel-at-dusk', 'sky-fair-at-night']);
});
