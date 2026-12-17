import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { type Made } from '@vim3d/kit';
import { patterns, withSkies } from '@vim3d/patterns';

import { parkCatalog, parkCatalogMarkdown, parkNodeTypes, parkParts, parks } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/parks';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/parks')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = parks(patterns());
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: '/s/s.vim3d', text }, { contexts, readFile: withSkies() })), 0));
const refused = (text: string) => {
  const compiled = compileScene({ path: '/s/s.vim3d', text }, { contexts });
  if ('diagnostics' in compiled) return compiled.diagnostics[0];
  const made = evaluateFrame(compiled.value, 0);
  return 'diagnostics' in made ? made.diagnostics[0] : undefined;
};
const part = (type: string) => parkParts.find(one => one.type === type)!;
const make = (type: string, props: Record<string, unknown> = {}) => part(type).make(props, '/geo/p').geometry as Made;
const span = (mesh: Made, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))]; };
const sound = (mesh: Made): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.indices.length).toBeGreaterThan(0);
  expect(mesh.positions.length).toBe(mesh.normals.length);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.normals.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 1)).toBe(true);
  expect(mesh.indices.every(index => index < mesh.positions.length / 3)).toBe(true);
};
const painted = (mesh: Made, [r, g, b]: number[]) => mesh.colors.filter((c, i) => i % 3 === 0 && c === r && mesh.colors[i + 1] === g && mesh.colors[i + 2] === b).length;
const triangles = (mesh: Made) => mesh.indices.length / 3;

test('every part is a node, and every kind of it a sound mesh that stands on the ground', () => {
  expect(parkNodeTypes().map(node => node.type)).toEqual(['geo:playground', 'geo:swings', 'geo:slide', 'geo:climber', 'geo:fountain', 'geo:monument', 'geo:steps', 'geo:plaza']);
  for (const one of parkParts) {
    for (const kind of Object.keys(one.kinds!)) {
      const mesh = make(one.type, { kind });
      sound(mesh);
      expect([one.type, kind, span(mesh, 1)[0] >= -1e-9, span(mesh, 1)[0] < 0.2]).toEqual([one.type, kind, true, true]);
    }
    // Its first colour, set, is used.
    expect([one.type, make(one.type, { color: '#ff0000' }).colors.join() !== make(one.type).colors.join()]).toEqual([one.type, true]);
    expect(() => make(one.type, { kind: 'nothing' })).toThrow('/geo/p: kind must be one of ' + Object.keys(one.kinds!).join(', '));
  }
});

test('play: swings by the seat and by how far they have swung, slides by their height, climbers by their form', () => {
  expect(span(make('geo:swings', { seats: 6 }), 0)).toEqual([-4.5 - 0.045 * 1.15, 4.5 + 0.045 * 1.15].map(x => expect.closeTo(x, 1)));
  expect(span(make('geo:swings'), 1)[1]).toBeCloseTo(2.45, 1);
  // Swung forward, the seats are toward +z and higher; an expression drives it.
  const still = make('geo:swings', { color: '#ff0000' }), swung = make('geo:swings', { color: '#ff0000', swing: 40 });
  expect(span(swung, 2)[1]).toBeGreaterThan(span(still, 2)[1] + 0.3);
  expect(parkNodeTypes().find(node => node.type === 'geo:swings')!.inputs).toEqual([{ name: 'swing', type: 'number' }]);
  const scene = value(compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\nnode /geo/s geo:swings\nexpr /geo/s/swing "sin($T * 2.4) * 30"\n' }, { contexts }));
  const at = (frame: number) => JSON.stringify(value(evaluateFrame(scene, frame)).contexts.geo![0].outputs.geometry);
  expect(at(0)).not.toBe(at(8));
  expect(triangles(make('geo:swings', { seat: 'bucket' }))).toBeGreaterThan(triangles(make('geo:swings')));

  expect(span(make('geo:slide', { height: 3, length: 6 }), 0)[1]).toBeCloseTo(6, 6);
  expect(span(make('geo:slide', { height: 3 }), 1)[1]).toBeCloseTo(3.85, 1);
  expect(triangles(make('geo:slide', { bumps: 2 }))).toBeGreaterThan(triangles(make('geo:slide')));
  for (const form of ['dome', 'net', 'helix']) {
    const mesh = make('geo:climber', { form, radius: 3, height: 2.5 });
    expect([form, span(mesh, 0)[1] > 2.9 && span(mesh, 0)[1] < 3.2, span(mesh, 1)[1] > 2.3 && span(mesh, 1)[1] < 2.8]).toEqual([form, true, true]);
  }
  expect(() => make('geo:climber', { form: 'wall' })).toThrow('/geo/p: form must be one of dome, net, helix');
  expect(() => make('geo:swings', { seats: 0 })).toThrow('/geo/p: seats must be');
});

test('a playground: what is asked for is in it, inside its fence, set out by its seed', () => {
  const play = (props: Record<string, unknown> = {}) => make('geo:playground', props);
  const whole = play();
  expect(span(whole, 0)).toEqual([-11, 11]);
  expect(span(whole, 2)[0]).toBeCloseTo(-7.5, 6);
  expect(span(whole, 2)[1]).toBeLessThan(7.6);
  // More in it is more to draw; nothing in it is its floor and fence; no fence is less again.
  expect(triangles(play({ climbers: 3 }))).toBeGreaterThan(triangles(whole));
  const bare = play({ swings: 0, slides: 0, climbers: 0, pods: 0 });
  expect(triangles(bare)).toBeLessThan(triangles(whole) * 0.8);
  expect(triangles(play({ swings: 0, slides: 0, climbers: 0, pods: 0, fence: 0 }))).toBe(10);
  // Another seed, another setting out; the same seed, the same.
  expect(play({ seed: 4 }).positions).not.toEqual(whole.positions);
  expect(play({ seed: 4 }).positions).toEqual(play({ seed: 4 }).positions);
  // Its floor is the colour of what it is made of, or one of its own.
  expect(painted(play({ floor: '#ff0000' }), [1, 0, 0])).toBeGreaterThan(0);
  expect(play({ surface: 'sand' }).colors).not.toEqual(whole.colors);
  expect(() => play({ width: 5, depth: 5, climbers: 4 })).toThrow('/geo/p: width and depth are too small for 6 things to play on');
  expect(() => play({ width: 8, gate: 9, swings: 0, slides: 0, climbers: 0 })).toThrow('/geo/p: gate must be less than width');
});

test('squares: a fountain gives its stone and water apart, a monument carries a bronze figure, a plaza is paved and may be raised', () => {
  const fountain = part('geo:fountain').make({}, '/geo/f') as unknown as { geometry: Made; stone: Made; water: Made };
  sound(fountain.stone);
  sound(fountain.water);
  expect(triangles(fountain.geometry)).toBe(triangles(fountain.stone) + triangles(fountain.water));
  expect(span(fountain.stone, 0)).toEqual([-3.2, 3.2].map(x => expect.closeTo(x, 6)));
  // Still water has no jet; bowls and jets are more to draw.
  const waterOf = (props: Record<string, unknown>) => (part('geo:fountain').make(props, '/geo/f') as unknown as { water: Made }).water;
  expect(span(waterOf({ spray: 0 }), 1)[1]).toBeLessThan(0.45);
  expect(span(waterOf({ spray: 5 }), 1)[1]).toBeGreaterThan(5);
  expect(triangles(waterOf({ jets: 6 }))).toBeGreaterThan(triangles(fountain.water));
  expect(triangles(make('geo:fountain', { tiers: 3 }))).toBeGreaterThan(triangles(fountain.geometry));
  expect(span(make('geo:fountain', { plan: 'square', radius: 5 }), 2)).toEqual([-5, 5]);

  // A statue is as high as its steps, its base and its figure; a column and an obelisk are as high as they say.
  expect(span(make('geo:monument'), 1)[1]).toBeCloseTo(2 * 0.17 + 2.6 + 3, 1);
  expect(span(make('geo:monument', { kind: 'column' }), 1)[1]).toBeCloseTo(24, 0);
  expect(span(make('geo:monument', { kind: 'obelisk' }), 1)[1]).toBeCloseTo(16, 6);
  expect(painted(make('geo:monument', { bronze: '#ff0000' }), [1, 0, 0])).toBeGreaterThan(300);
  expect(painted(make('geo:monument', { bronze: '#ff0000', figure: 0 }), [1, 0, 0])).toBe(0);
  expect(make('geo:monument', { pose: 'wave' }).positions).not.toEqual(make('geo:monument').positions);
  expect(() => make('geo:monument', { kind: 'column', figure: 30 })).toThrow('/geo/p: height must be more than base and figure together');

  expect(span(make('geo:steps'), 1)[1]).toBeCloseTo(1.2 + 0.45, 6);
  expect(span(make('geo:steps', { sides: 'open' }), 1)[1]).toBeCloseTo(1.2, 6);
  expect(span(make('geo:steps', { sides: 'open' }), 2)).toEqual([-7 * 0.32, 0].map(z => expect.closeTo(z, 6)));
  expect(triangles(make('geo:steps', { kind: 'ramp' }))).toBeGreaterThan(4);

  expect(span(make('geo:plaza'), 0)).toEqual([-15, 15]);
  expect(triangles(make('geo:plaza', { panel: 1.5 }))).toBeGreaterThan(triangles(make('geo:plaza')) * 2);
  expect(triangles(make('geo:plaza', { paving: 'plain' }))).toBeLessThan(40);
  // Raised, its top is that much higher and steps reach out in front of it.
  expect(span(make('geo:plaza', { raised: 0.8 }), 1)[1]).toBeCloseTo(0.87, 6);
  expect(span(make('geo:plaza', { raised: 0.8 }), 2)[1]).toBeGreaterThan(12.5);
  expect(() => make('geo:plaza', { border: 14 })).toThrow('/geo/p: border must be less than half its width and its depth');
  expect(() => make('geo:plaza', { band: 4 })).toThrow('/geo/p: band must be less than panel');
});

test('in a scene: a kind by name, a definition, a host\'s kind, and what is wrong as an invalid-park error', () => {
  const made = build('vim3d 2\nnode /geo/a geo:fountain\nset kind tiered\nnode /geo/b geo:monument\nset definition {"from": "column", "numbers": {"height": 40, "figure": 5}, "choices": {"pose": "wave"}}\n');
  const [fountain, monument] = [...made.contexts.geo!].sort((a, b) => (a.path < b.path ? -1 : 1)).map(node => node.outputs as unknown as { geometry: Made; water?: Made });
  expect(triangles(fountain.water!)).toBeGreaterThan(40);
  // A figure that waves reaches a little above its own height.
  expect(Math.abs(span(monument.geometry, 1)[1] - 40)).toBeLessThan(1);
  expect(refused('vim3d 2\nnode /geo/s geo:slide\nset height 40\n')).toMatchObject({ code: 'invalid-park', message: expect.stringContaining('/geo/s: height must be') });
  const mine = parks([], { kinds: { 'geo:fountain': { pond: { from: 'basin', numbers: { radius: 8, jets: 0 } } } } });
  const pond = value(evaluateFrame(value(compileScene({ path: '/s/s.vim3d', text: 'vim3d 2\nnode /geo/p geo:fountain\nset kind pond\n' }, { contexts: mine })), 0));
  expect(span(pond.contexts.geo![0].outputs.geometry as unknown as Made, 0)).toEqual([-8, 8].map(x => expect.closeTo(x, 6)));
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../docs/parks'), catalog = parkCatalog();
  const pictures = catalog.parts.flatMap(one => one.pictures);

  test('the page is what the package writes, and every picture it shows is there', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    expect(page).toBe(parkCatalogMarkdown(catalog));
    const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
    expect(shown.sort()).toEqual(pictures.map(picture => `${pictureBase}/${picture.name}.jpg`).sort());
    expect(missingPictures(shown)).toEqual([]);
  });

  test('each part is described: what it is, each number, each kind, and a picture of every kind', () => {
    expect(catalog.parts.map(one => one.type)).toEqual(parkParts.map(one => one.type));
    for (const one of catalog.parts) {
      expect([one.type, one.numbers.filter(number => !number.note).map(number => number.name)]).toEqual([one.type, []]);
      for (const kind of one.kinds) expect([kind.name, kind.about.length > 30, Object.keys(kind.numbers)]).toEqual([kind.name, true, one.numbers.map(number => number.name)]);
      expect(one.pictures.flatMap(picture => picture.labels)).toEqual(one.kinds.map(kind => kind.name));
    }
  });

  test('every picture is a scene that builds, and so is every scene written out on the page and in the README', () => {
    expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
    for (const picture of pictures) {
      expect(build(picture.scene).objects.length).toBeGreaterThan(picture.labels.length);
      expect(picture.size[0]).toBe(1200);
    }
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
    const scenes = [page, readme].flatMap(text => [...text.matchAll(/(?:^ {4}\S.*\n)+/gm)]).map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.startsWith('node '));
    expect(scenes.length).toBeGreaterThanOrEqual(5);
    for (const text of scenes) expect([text, build(text).contexts.geo!.length > 0]).toEqual([text, true]);
  });
});
