import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { bakePattern, cloudHeights, cloudKinds, type PatternImage, patternNodeTypes, patterns, patternsCatalog } from '../dist/index.js';

const contexts = patterns();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
type Sheet = { positions: number[]; indices: number[]; uvs: number[]; image: PatternImage; sky: boolean; opacity?: number };
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: 'c.vim3d', text }, { contexts })), 0)).contexts.geo;
const refused = (text: string): string => {
  const made = evaluateFrame(value(compileScene({ path: 'c.vim3d', text }, { contexts })), 0);
  return 'diagnostics' in made ? made.diagnostics[0].message : 'built';
};
const names = Object.keys(cloudKinds);
const clouds = patternNodeTypes().find(node => node.type === 'geo:clouds')!;
const made = (props: Record<string, unknown>, time?: number) => (clouds.evaluate({
  path: '/geo/sky', props: { ...Object.fromEntries((clouds.props ?? []).filter(prop => prop.default !== undefined).map(prop => [prop.name, prop.default])), ...props },
  inputs: time === undefined ? {} : { time },
} as never) as { geometry: Sheet; image: PatternImage }).geometry;
/** How much of an image is cloud: its alpha, averaged, from 0 to 1. */
const cover = (image: PatternImage) => image.pixels.reduce((sum, byte, i) => (i % 4 === 3 ? sum + byte : sum), 0) / (image.pixels.length / 4) / 255;

test('every kind of cloud is a pattern with sky between its clouds, the same every time, repeating with no seam', () => {
  expect(names).toEqual(['cumulus', 'stratocumulus', 'altocumulus', 'cirrus', 'stratus', 'overcast']);
  for (const name of names) {
    const { image } = bakePattern(cloudKinds[name], { resolution: 64, params: { coverage: 0.5 } }, name), n = 64;
    expect(bakePattern(cloudKinds[name], { resolution: 64, params: { coverage: 0.5 } }, name).image.pixels).toEqual(image.pixels);
    expect(Object.keys(cloudHeights)).toContain(name);
    // Half covered, there is cloud and there is clear sky; overcast thins but does not break, and as it comes is cloud all over.
    const alphas = image.pixels.filter((_, i) => i % 4 === 3);
    expect([name, name === 'overcast' || Math.min(...alphas) < 40, Math.max(...alphas) > 150]).toEqual([name, true, true]);
    if (name === 'overcast') expect(Math.min(...bakePattern(cloudKinds[name], { resolution: 32 }).image.pixels.filter((_, i) => i % 4 === 3))).toBe(255);
    // Where there is cloud changes no more across the image's edge than between two lines of pixels somewhere inside.
    const step = (i: number) => {
      let across = 0, up = 0;
      for (let k = 0; k < n; k++) for (let c = 0; c < 4; c++) { across += Math.abs(image.pixels[(k * n + i % n) * 4 + c] - image.pixels[(k * n + (i + 1) % n) * 4 + c]); up += Math.abs(image.pixels[((i % n) * n + k) * 4 + c] - image.pixels[(((i + 1) % n) * n + k) * 4 + c]); }
      return Math.max(across, up);
    };
    let inside = 0;
    for (let i = 0; i < n - 1; i++) inside = Math.max(inside, step(i));
    expect([name, step(n - 1) <= inside * 1.5 + 64]).toEqual([name, true]);
  }
});

test('more coverage is more cloud, for every kind', () => {
  for (const name of names) {
    const at = (coverage: number) => cover(bakePattern(cloudKinds[name], { resolution: 48, params: { coverage } }).image);
    expect([name, at(0.1) < at(0.5), at(0.5) < at(0.9)]).toEqual([name, true, true]);
  }
  expect(cover(bakePattern(cloudKinds.cumulus, { resolution: 48, params: { coverage: 0 } }).image)).toBeLessThan(0.05);
  // Softer edges fade further: more pixels are neither clear nor solid.
  const partly = (softness: number) => bakePattern(cloudKinds.cumulus, { resolution: 48, params: { softness } }).image.pixels.filter((byte, i) => i % 4 === 3 && byte > 20 && byte < 235).length;
  expect(partly(0.4)).toBeGreaterThan(partly(0.03));
});

test('geo:clouds gives a level sheet at the height of its kind, marked for the sky', () => {
  const sheet = made({});
  expect(sheet.sky).toBe(true);
  expect(sheet.positions).toHaveLength(25 * 25 * 3);
  expect(sheet.indices).toHaveLength(24 * 24 * 6);
  // Cumulus floats at 1500 and the sheet reaches 14 heights each way.
  expect(new Set(sheet.positions.filter((_, i) => i % 3 === 1))).toEqual(new Set([1500]));
  expect([Math.min(...sheet.positions), Math.max(...sheet.positions)]).toEqual([-21000, 21000]);
  expect(made({ kind: 'cirrus' }).positions[1]).toBe(9000);
  expect(made({ kind: 'cirrus', height: 6000, reach: 5 }).positions.slice(0, 3)).toEqual([-30000, 6000, -30000]);
  // A cloud is laid at its true size: one tile of cumulus is 6000 across, and twice that at scale 2.
  const span = (one: Sheet) => Math.max(...one.uvs.filter((_, i) => i % 2 === 0)) - Math.min(...one.uvs.filter((_, i) => i % 2 === 0));
  expect(span(sheet)).toBeCloseTo(42000 / 6000, 9);
  expect(span(made({ scale: 2 }))).toBeCloseTo(42000 / 12000, 9);
  // Settings reach the pattern: more coverage, another seed, other colours.
  expect(cover(made({ coverage: 0.9 }).image)).toBeGreaterThan(cover(sheet.image));
  expect(made({ seed: 3 }).image.pixels).not.toEqual(sheet.image.pixels);
  expect(made({ colors: { lit: '#ff0000', base: '#ff0000' } }).image.pixels.slice(0, 3)).toEqual([255, 0, 0]);
  expect(made({}).image).toBe(sheet.image);
  expect(made({ opacity: 0.5 }).opacity).toBe(0.5);
  expect(sheet.opacity).toBeUndefined();
});

test('the layer drifts downwind with time, and its image stays the one image', () => {
  const still = made({ speed: 10 }, 0), later = made({ speed: 10 }, 60);
  expect(later.image).toBe(still.image);
  expect(later.positions).toEqual(still.positions);
  // A wind from the west (270) carries the clouds east: after a minute at 10 a second, what was overhead is 600 east.
  const overhead = (sheet: Sheet, x: number, z: number) => { const at = sheet.positions.findIndex((v, i) => i % 3 === 0 && v === x && sheet.positions[i + 2] === z) / 3; return [sheet.uvs[at * 2], sheet.uvs[at * 2 + 1]]; };
  expect(overhead(later, 0, 0)[0]).toBeCloseTo(overhead(still, 0, 0)[0] - 600 / 6000, 9);
  expect(overhead(later, 0, 0)[1]).toBeCloseTo(overhead(still, 0, 0)[1], 9);
  // From the north (0) it is carried south, which is +z.
  const south = made({ speed: 10, wind: 0 }, 60);
  expect(overhead(south, 0, 0)[0]).toBeCloseTo(overhead(still, 0, 0)[0], 9);
  expect(overhead(south, 0, 0)[1]).toBeCloseTo(overhead(still, 0, 0)[1] + 600 / 6000, 9);
  // With no wind speed, time changes nothing.
  expect(made({}, 500).uvs).toEqual(made({}, 0).uvs);
});

test('in a scene: a kind by name, a cloud written as a pattern, and what is wrong said by name', () => {
  const [sky] = build('node /geo/sky geo:clouds\nset kind altocumulus\nset coverage 0.7\nset resolution 32\nadd geo\nname clouds\nconnect /geo/sky/geometry /obj/clouds/geometry');
  expect((sky.outputs.geometry as unknown as Sheet).sky).toBe(true);
  expect((sky.outputs.image as unknown as PatternImage).width).toBe(32);
  const [own] = build('node /geo/sky geo:clouds\nset definition {"size": 3000, "color": "#ffffff", "alpha": "step(0.5, @u)"}\nset resolution 8\nset height 800');
  const sheet = own.outputs.geometry as unknown as Sheet;
  expect(sheet.positions[1]).toBe(800);
  expect(cover(sheet.image)).toBe(0.5);
  expect(refused('node /geo/sky geo:clouds\nset kind fog')).toContain('/geo/sky: kind must be one of cumulus, stratocumulus, altocumulus, cirrus, stratus, overcast');
  expect(refused('node /geo/sky geo:clouds\nset coverage 2')).toContain('coverage must be a number from 0 to 1');
  expect(refused('node /geo/sky geo:clouds\nset height 0')).toContain('height must be a number from 1 to 100000');
  expect(refused('node /geo/sky geo:clouds\nset colors {"sky": "#000000"}')).toContain("this pattern has no colour 'sky': it has lit, base");
  // A host adds kinds of cloud of its own.
  const [, mine] = patternNodeTypes({ clouds: { smoke: { size: 500, color: '#333333', alpha: '0.5' } } });
  expect((mine.evaluate({ path: '/geo/s', props: { kind: 'smoke', resolution: 4 }, inputs: {} } as never) as { geometry: Sheet }).geometry.positions[1]).toBe(1500);
});

test('the catalogue has every kind of cloud, each with a scene that builds', () => {
  const catalog = patternsCatalog();
  expect(catalog.clouds.map(cloud => cloud.name)).toEqual(names);
  for (const cloud of catalog.clouds) {
    expect(cloud.about.length).toBeGreaterThan(50);
    expect(cloud.height).toBe(cloudHeights[cloud.name]);
    expect(cloud.colors.map(color => color.name)).toEqual(['lit', 'base']);
    expect(cloud.params.map(param => param.name)).toEqual(['coverage', 'softness']);
    expect(build(cloud.picture.scene).filter(entry => entry.type === 'geo:clouds')).toHaveLength(1);
  }
  expect(catalog.cloudsByDay.map(one => one.name)).toEqual(['clouds-at-dawn', 'clouds-at-noon', 'clouds-at-dusk', 'clouds-at-night']);
  for (const one of catalog.cloudsByDay) expect(build(one.scene).filter(entry => entry.type === 'geo:clouds')).toHaveLength(1);
});
