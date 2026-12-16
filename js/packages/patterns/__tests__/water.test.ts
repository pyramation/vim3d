import { compileScene, evaluateFrame, type Result } from '@vim3d/core';

import { type PatternImage, patternNodeTypes, patterns, patternsCatalog, waterKinds, waveAt } from '../dist/index.js';

const contexts = patterns();
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
type Surface = { positions: number[]; indices: number[]; normals: number[]; uvs: number[]; image: PatternImage; normalImage?: PatternImage; roughness: number; water: boolean };
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: 'w.vim3d', text }, { contexts })), 0)).contexts.geo;
const refused = (text: string): string => {
  const made = evaluateFrame(value(compileScene({ path: 'w.vim3d', text }, { contexts })), 0);
  return 'diagnostics' in made ? made.diagnostics[0].message : 'built';
};
const names = Object.keys(waterKinds);
const water = patternNodeTypes().find(node => node.type === 'geo:water')!;
const made = (props: Record<string, unknown>, time?: number) => (water.evaluate({
  path: '/geo/w', props: { ...Object.fromEntries((water.props ?? []).filter(prop => prop.default !== undefined).map(prop => [prop.name, prop.default])), ...props },
  inputs: time === undefined ? {} : { time },
} as never) as { geometry: Surface }).geometry;
const heights = (surface: Surface) => surface.positions.filter((_, i) => i % 3 === 1);

test('a wave carries the surface up and down by its height, and runs toward its bearing', () => {
  const wave = [{ length: 10, height: 0.5, toward: 90, steep: 0 }];
  // With no steepness a corner only rises and falls, by the height each way.
  const seen = Array.from({ length: 200 }, (_, i) => waveAt(wave, i * 0.05, 3, 0));
  expect(Math.max(...seen.map(at => at.position[1]))).toBeCloseTo(0.5, 2);
  expect(Math.min(...seen.map(at => at.position[1]))).toBeCloseTo(-0.5, 2);
  for (const at of seen) expect([at.position[2], Math.hypot(...at.normal)].map(v => +v.toFixed(9))).toEqual([3, 1]);
  // It is the same all along its crest (here, along z), and repeats every length along its run.
  expect(waveAt(wave, 2, 0, 1).position[1]).toBeCloseTo(waveAt(wave, 2, 40, 1).position[1], 9);
  expect(waveAt(wave, 2, 0, 1).position[1]).toBeCloseTo(waveAt(wave, 12, 0, 1).position[1], 9);
  // Toward 90 is east, +x: a moment later the same height is found a little further east. In deep water a wave
  // ten long runs at about four a second.
  const speed = Math.sqrt(9.81 * 10 / (2 * Math.PI));
  expect(speed).toBeCloseTo(3.95, 2);
  expect(waveAt(wave, 2 + speed * 0.5, 0, 0.5).position[1]).toBeCloseTo(waveAt(wave, 2, 0, 0).position[1], 9);
  // Toward 0 is north, -z.
  const north = [{ length: 10, height: 0.5, toward: 0, steep: 0 }];
  expect(waveAt(north, 0, 2 - speed * 0.5, 0.5).position[1]).toBeCloseTo(waveAt(north, 0, 2, 0).position[1], 9);
  // The surface leans away from the rise: where the water climbs toward +x, it faces back toward -x.
  const rising = waveAt(wave, 0, 0, 0);
  expect(rising.normal[0]).toBeLessThan(-0.1);
  expect(rising.normal[1]).toBeGreaterThan(0.9);
  // Steepness draws the water toward the crests, and never so far that the surface folds: every normal still faces up.
  const steep = waterKinds.sea.waves!.map(each => ({ ...each, steep: 1 }));
  for (let i = 0; i < 400; i++) expect(waveAt(steep, i * 0.37, i * 0.11, 2).normal[1]).toBeGreaterThan(0);
  expect(waveAt([{ length: 10, height: 0.5, toward: 90, steep: 1 }], 0, 0, 0).position[0]).toBeCloseTo(0.5, 9);
  // Calmer is lower, and with no waves the surface is level.
  expect(waveAt(wave, 2.5, 0, 0, 0.5).position[1]).toBeCloseTo(waveAt(wave, 2.5, 0, 0).position[1] / 2, 9);
  expect(waveAt([], 4, 5, 6)).toEqual({ position: [4, 0, 5], normal: [0, 1, 0] });
});

test('geo:water gives a surface of its size at its level, cut to follow the waves, with its edge left level', () => {
  expect(names).toEqual(['pond', 'pool', 'lake', 'river', 'harbour', 'sea']);
  const lake = made({ width: 80, depth: 40, level: 2 });
  // Cut 64 along its longer side and in proportion along the other.
  expect(lake.positions).toHaveLength(65 * 33 * 3);
  expect(lake.indices).toHaveLength(64 * 32 * 6);
  const xs = lake.positions.filter((_, i) => i % 3 === 0), zs = lake.positions.filter((_, i) => i % 3 === 2);
  expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([-40, 40, -20, 20]);
  // Its edge is at the level, and inside it the water rises and falls about it by no more than its waves together.
  const edge = heights(lake).filter((_, i) => i % 65 === 0 || i % 65 === 64 || i < 65 || i >= 65 * 32);
  expect(new Set(edge)).toEqual(new Set([2]));
  const most = waterKinds.lake.waves!.reduce((sum, wave) => sum + wave.height, 0), inside = heights(lake).map(y => y - 2);
  expect(Math.max(...inside)).toBeGreaterThan(most * 0.3);
  expect(Math.max(...inside.map(Math.abs))).toBeLessThanOrEqual(most + 1e-9);
  // Triangles face up, and it carries its colour, its ripples and how sharply it mirrors.
  const [a, b, c] = lake.indices.slice(0, 3).map(i => lake.positions.slice(i * 3, i * 3 + 3));
  expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
  expect(lake.normals.filter((_, i) => i % 3 === 1).every(y => y > 0.5)).toBe(true);
  expect([lake.image.width, lake.normalImage!.width, lake.water]).toEqual([256, 256, true]);
  expect(lake.roughness).toBeCloseTo(0.06, 2);
  // A pond has no waves at all: it is level; calm 0 levels any water.
  expect(new Set(heights(made({ kind: 'pond', level: 1 })))).toEqual(new Set([1]));
  expect(new Set(heights(made({ kind: 'sea', calm: 0 })))).toEqual(new Set([0]));
  // Rougher is higher.
  const reach = (surface: Surface) => Math.max(...heights(surface)) - Math.min(...heights(surface));
  expect(reach(made({ kind: 'sea', width: 400, depth: 400, calm: 2 }))).toBeGreaterThan(reach(made({ kind: 'sea', width: 400, depth: 400 })) * 1.5);
});

test('the water moves with time: its waves run and its ripples slide, on the one image', () => {
  const now = made({ kind: 'river', width: 60, depth: 60 }, 0), later = made({ kind: 'river', width: 60, depth: 60 }, 2);
  expect(later.image).toBe(now.image);
  expect(heights(later)).not.toEqual(heights(now));
  // A river flows toward 90, east, at 1.2 a second: after two seconds its ripples are 2.4 further east.
  expect(later.uvs[0]).toBeCloseTo(now.uvs[0] - 2.4 / 8, 9);
  expect(later.uvs[1]).toBeCloseTo(now.uvs[1], 9);
  // Wind turns the flow: at 90 more it runs south, +z.
  const turned = made({ kind: 'river', width: 60, depth: 60, wind: 90 }, 2);
  expect(turned.uvs[0]).toBeCloseTo(now.uvs[0], 9);
  expect(turned.uvs[1]).toBeCloseTo(now.uvs[1] + 2.4 / 8, 9);
  // The same time is the same water.
  expect(made({ kind: 'river', width: 60, depth: 60 }, 2).positions).toEqual(later.positions);
});

test('in a scene: a kind by name, colours changed, water written out, and what is wrong said by name', () => {
  const [bay] = build('node /geo/bay geo:water\nset kind harbour\nset width 200\nset depth 120\nset resolution 16\nadd geo\nname bay\nconnect /geo/bay/geometry /obj/bay/geometry');
  expect((bay.outputs.geometry as unknown as Surface).water).toBe(true);
  expect((bay.outputs.image as unknown as PatternImage).width).toBe(16);
  const red = made({ kind: 'pond', resolution: 4, colors: { deep: '#ff0000', shallow: '#ff0000' } });
  expect(red.image.pixels.slice(0, 3)).toEqual([255, 0, 0]);
  const [own] = build('node /geo/w geo:water\nset definition {"waves": [{"length": 8, "height": 0.2, "toward": 45}], "surface": {"color": "#204060", "roughness": "0.2"}}\nset resolution 4');
  const surface = own.outputs.geometry as unknown as Surface;
  expect(surface.roughness).toBeCloseTo(0.2, 2);
  expect(surface.normalImage).toBeUndefined();
  expect(Math.max(...heights(surface))).toBeGreaterThan(0.1);
  expect(refused('node /geo/w geo:water\nset kind ocean')).toContain('/geo/w: kind must be one of pond, pool, lake, river, harbour, sea');
  expect(refused('node /geo/w geo:water\nset width 0')).toContain('width must be a number from 0.01 to 100000');
  expect(refused('node /geo/w geo:water\nset definition {"waves": [{"length": 0, "height": 1, "toward": 0}], "surface": {"color": "#204060"}}')).toContain('waves must each have a length above 0');
  expect(refused('node /geo/w geo:water\nset definition {"waves": []}')).toContain('definition must be an object with a surface');
  expect(refused('node /geo/w geo:water\nset colors {"foam": "#ffffff"}')).toContain("this pattern has no colour 'foam': it has deep, shallow");
  // A host adds waters of its own.
  const mine = patternNodeTypes({ waters: { mud: { surface: { color: '#5a4a35' } } } }).find(node => node.type === 'geo:water')!;
  expect((mine.evaluate({ path: '/geo/m', props: { kind: 'mud', resolution: 4 }, inputs: {} } as never) as { geometry: Surface }).geometry.image.pixels.slice(0, 3)).toEqual([0x5a, 0x4a, 0x35]);
});

test('the catalogue has every kind of water, each with a scene that builds', () => {
  const catalog = patternsCatalog();
  expect(catalog.waters.map(one => one.name)).toEqual(names);
  for (const one of catalog.waters) {
    expect(one.about.length).toBeGreaterThan(50);
    expect(one.surface.colors.map(color => color.name)).toEqual(['deep', 'shallow']);
    expect(one.waves).toEqual(waterKinds[one.name].waves ?? []);
    expect(build(one.picture.scene).filter(entry => entry.type === 'geo:water')).toHaveLength(1);
  }
});
