import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { type Made } from '@vim3d/kit';
import { patterns, withSkies } from '@vim3d/patterns';

import { figureSolids, joints, people, peopleCatalog, peopleCatalogMarkdown, peopleNodeTypes, personChoices, personColors, personKinds, personParts, poses } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/people')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = people(patterns());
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
const person = (props: Record<string, unknown> = {}) => personParts[0].make(props, '/geo/p').geometry as Made;
const span = (mesh: Made, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [Math.min(...all), Math.max(...all)]; };
const sound = (mesh: Made): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.positions.length).toBe(mesh.normals.length);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 1)).toBe(true);
  for (const index of mesh.indices) expect(index).toBeLessThan(mesh.positions.length / 3);
  for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 4);
};
/** How many corners of a mesh are of one colour, given as it was set. */
const painted = (mesh: Made, [r, g, b]: number[]) => mesh.colors.filter((c, i) => i % 3 === 0 && c === r && mesh.colors[i + 1] === g && mesh.colors[i + 2] === b).length;
const RED = { hex: '#ff0000', rgb: [1, 0, 0] };

test('a person is a node, and every kind is a sound mesh standing on the ground, about as tall as it says', () => {
  const nodes = peopleNodeTypes();
  expect(nodes.map(node => node.type)).toEqual(['geo:person']);
  expect(Object.keys(personKinds)).toEqual(['commuter', 'skater', 'professional', 'tourist', 'shopper', 'courier', 'jogger', 'child']);
  const props = nodes[0].props ?? [];
  expect(props.find(prop => prop.name === 'kind')!.default).toBe('commuter');
  for (const prop of props.filter(each => each.type === 'number')) expect([prop.name, prop.default]).toEqual([prop.name, undefined]);
  for (const [kind, { numbers }] of Object.entries(personKinds)) {
    const mesh = person({ kind });
    sound(mesh);
    expect(span(mesh, 1)[0]).toBeCloseTo(0, 9);
    // A pose bends it and a hat adds to it: within a fifth of its height.
    expect(Math.abs(span(mesh, 1)[1] - numbers.height)).toBeLessThan(numbers.height * 0.2);
    expect(span(mesh, 0)[1] - span(mesh, 0)[0]).toBeLessThan(1.4);
    // Light enough to stand by the hundred.
    expect(mesh.indices.length / 3).toBeGreaterThan(800);
    expect(mesh.indices.length / 3).toBeLessThan(2000);
  }
  expect(people(patterns()).find(context => context.name === 'geo')!.nodeTypes.length).toBe(patterns().find(context => context.name === 'geo')!.nodeTypes.length + 1);
  expect(() => people(people())).toThrow('Duplicate node type: geo:person');
});

test('a kind is the numbers, choices and colours it comes with: one that is set is used, and what is wrong is said by name', () => {
  // Its build.
  expect(span(person({ kind: 'shopper', height: 2.1 }), 1)[1]).toBeGreaterThan(span(person({ kind: 'shopper' }), 1)[1] + 0.2);
  const wide = (props: Record<string, unknown>) => { const [low, high] = span(person({ kind: 'shopper', pose: 'idle', carries: 'none', ...props }), 0); return high - low; };
  expect(wide({ shoulders: 1.5 })).toBeGreaterThan(wide({}) + 0.05);
  expect(person({ depth: 1.4 })).not.toEqual(person({}));
  expect(person({ limbs: 1.4 })).not.toEqual(person({}));
  expect(person({ head: 1.3 })).not.toEqual(person({}));
  // Every colour it has is on it somewhere, on a person who wears and carries everything.
  const dressed = { kind: 'skater', hat: 'cap', bag: 'daypack', outerwear: 'jacket' };
  for (const color of Object.keys(personColors)) expect([color, painted(person({ ...dressed, [color]: RED.hex }), RED.rgb) > 0]).toEqual([color, true]);
  // A kind's own colour stands unless one is set.
  expect(person({ kind: 'jogger' })).not.toEqual(person({ kind: 'jogger', color: '#3c4854' }));
  // Every choice of every setting is a sound mesh, and no two of a setting are the same.
  for (const [choice, from] of Object.entries(personChoices)) {
    const made = from.map(one => person({ kind: 'jogger', [choice]: one, ...(choice === 'hair' && { hat: 'none' }) }));
    for (const mesh of made) sound(mesh);
    expect([choice, new Set(made.map(mesh => mesh.positions.join())).size]).toEqual([choice, from.length]);
  }
  expect(() => person({ kind: 'giant' })).toThrow('/geo/p: kind must be one of commuter, skater, professional, tourist, shopper, courier, jogger, child');
  expect(() => person({ height: 3 })).toThrow('/geo/p: height');
  expect(() => person({ hat: 'crown' })).toThrow('/geo/p: hat must be one of none, beanie, cap, cap-backwards, bucket, helmet');
  expect(() => person({ skinColor: 'pale' })).toThrow('/geo/p: skinColor must be a colour');
});

test('poses: each turns the thirteen joints, sitting is lower than standing, and turns of your own are laid over', () => {
  expect(Object.keys(poses)).toEqual(['idle', 'sit-ground', 'jog', 'walk', 'swagger', 'wave', 'stroll', 'carry-board', 'ride-board', 'sit', 'look-up']);
  expect(personChoices.pose).toEqual(Object.keys(poses));
  for (const [name, pose] of Object.entries(poses)) {
    for (const [joint, turn] of Object.entries(pose)) expect([name, joint, joints.includes(joint as typeof joints[number]) && turn.length === 3]).toEqual([name, joint, true]);
  }
  const top = (props: Record<string, unknown>) => span(person({ kind: 'jogger', ...props }), 1)[1];
  expect(top({ pose: 'sit' })).toBeLessThan(top({ pose: 'idle' }) - 0.3);
  expect(top({ pose: 'sit-ground' })).toBeLessThan(top({ pose: 'sit' }) - 0.2);
  // A hand above the head.
  expect(top({ pose: 'wave' })).toBeGreaterThan(top({ pose: 'idle' }) + 0.1);
  // On a board the feet are off the ground by its deck, and the board is under them.
  const riding = person({ kind: 'jogger', pose: 'ride-board', carries: 'riding' });
  expect(span(riding, 1)[0]).toBeCloseTo(0, 9);
  expect(riding.indices.length).toBeGreaterThan(person({ kind: 'jogger', pose: 'ride-board' }).indices.length);
  // Turns of your own.
  expect(top({ pose: 'idle', turns: { shoulderR: [-170, 0, 0] } })).toBeGreaterThan(top({ pose: 'idle' }) + 0.1);
  expect(person({ turns: {} })).toEqual(person({}));
  expect(() => person({ turns: { wing: [0, 0, 0] } })).toThrow('/geo/p: turns has no joint wing');
  expect(() => person({ turns: { head: [0, 40] } })).toThrow('/geo/p: turns.head must be three numbers of degrees');
  expect(() => person({ turns: 'up' })).toThrow('/geo/p: turns must be an object');
});

test('a figure is closed solids, each with a slot: glasses cover the eyes, and a face has brows, eyes and a mouth', () => {
  const figure = (over: Record<string, unknown> = {}) => figureSolids({
    build: { heightM: 1.78, shoulderScale: 1, torsoDepthScale: 1, limbScale: 1, headScale: 1 }, pose: poses.idle, outerwear: 'hoodie', hair: 'short', hat: 'none', backpack: 'none', accessory: 'none', sunglasses: false, ...over,
  });
  const slots = (solids: [string, unknown][]) => new Set(solids.map(([slot]) => slot));
  expect([...slots(figure())].sort()).toEqual(['accent', 'eye', 'face', 'hair', 'lip', 'outerwear', 'pants', 'shoes', 'skin', 'sole']);
  expect(slots(figure({ outerwear: 'jacket' })).has('shirt')).toBe(true);
  expect(slots(figure({ backpack: 'daypack' })).has('pack')).toBe(true);
  expect(slots(figure({ hat: 'cap' })).has('hat')).toBe(true);
  expect(slots(figure({ accessory: 'coffee-cup' })).has('accessory')).toBe(true);
  const eyes = (solids: [string, unknown][]) => solids.filter(([slot]) => slot === 'eye').length;
  expect(eyes(figure())).toBe(2);
  expect(eyes(figure({ sunglasses: true }))).toBe(5);
  // Every solid is closed and wound outward: its volume is more than nothing.
  for (const [slot, { positions, indices }] of figure({ backpack: 'messenger', hat: 'bucket', accessory: 'tote' })) {
    let volume = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => indices[i + k] * 3);
      volume += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1]) + positions[a + 1] * (positions[b + 2] * positions[c] - positions[b] * positions[c + 2]) + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
    }
    expect([slot, volume > 0]).toEqual([slot, true]);
  }
});

test('in a scene: a kind by name, changed, and what is wrong said as an invalid-person error that names the node', () => {
  const scene = (settings: string) => `vim3d 2\nnode /geo/someone geo:person\n${settings}add geo\nname someone\nconnect /geo/someone/geometry /obj/someone/geometry\n`;
  const drawn = (settings: string) => build(scene(settings)).objects.filter(one => one.kind === 'geo').length;
  expect(drawn('')).toBe(1);
  expect(drawn('set kind jogger\nset height 1.9\nset hat cap\nset color "#2f6fb0"\nset turns {"head": [0, 40, 0]}\n')).toBe(1);
  const wrong = refused(scene('set kind giant\n'))!;
  expect(wrong.code).toBe('invalid-person');
  expect(wrong.message).toContain('/geo/someone: kind must be one of commuter');
});

test('walking: travel turns a stride and takes a person along a path and back, and an expression drives it through time', () => {
  const centre = (mesh: Made) => [0, 2].map(axis => (span(mesh, axis)[0] + span(mesh, axis)[1]) / 2);
  // With no travel and no path a person is exactly its pose.
  expect(person({ pose: 'walk', travel: 0 })).toEqual(person({ pose: 'walk' }));
  // A stride comes round: the same after one stride, another half way, and always standing on the ground.
  const at = (travel: number, more: Record<string, unknown> = {}) => person({ kind: 'professional', pose: 'walk', carries: 'none', travel, ...more });
  expect(at(0.3).positions).not.toEqual(at(1).positions);
  const round = at(0.3 + 1.4).positions;
  at(0.3).positions.forEach((value, i) => expect(value).toBeCloseTo(round[i], 9));
  for (const travel of [0.1, 0.35, 0.7, 1.05, 1.3]) { sound(at(travel)); expect(span(at(travel), 1)[0]).toBeCloseTo(0, 9); }
  // The body rises and falls: it is lower with the legs apart than with them together.
  expect(span(at(0.001), 1)[1]).toBeLessThan(span(at(0.35), 1)[1] - 0.01);
  expect(at(0.5, { stride: 2 })).toEqual(person({ kind: 'professional', pose: 'walk', carries: 'none', travel: 0.5, stride: 2 }));
  // A pose that does not walk does not step.
  expect(person({ pose: 'idle', travel: 0.5 })).toEqual(person({ pose: 'idle' }));

  // Along a path: where it has got to, the way it faces, and back again from the end.
  const path = [[0, 0], [10, 0], [10, 5]], on = (travel: number) => centre(at(travel, { path }));
  expect(on(4)[0]).toBeCloseTo(4, 0);
  expect(on(4)[1]).toBeCloseTo(0, 0);
  expect(on(12)[0]).toBeCloseTo(10, 0);
  expect(on(12)[1]).toBeCloseTo(2, 0);
  expect(on(15 + 3)[1]).toBeCloseTo(2, 0);
  expect(on(30 + 4)[0]).toBeCloseTo(4, 0);
  // It faces the way it goes: the pack on its back is behind it on the way out and on the way back.
  const pack = (travel: number) => { const mesh = at(travel, { path, bag: 'daypack', bagColor: RED.hex }); const xs = mesh.positions.filter((_, i) => i % 3 === 0 && mesh.colors[i] === 1 && mesh.colors[i + 1] === 0); const all = mesh.positions.filter((_, i) => i % 3 === 0), mean = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length; return mean(xs) - mean(all); };
  expect(pack(4)).toBeLessThan(-0.02);
  expect(pack(30 - 4)).toBeGreaterThan(0.02);
  // Wandering is a path of its own, the same for the same seed.
  expect(centre(at(3, { wander: 4, seed: 2 }))).not.toEqual(centre(at(0.01, { wander: 4, seed: 2 })));
  expect(at(3, { wander: 4, seed: 2 })).toEqual(at(3, { wander: 4, seed: 2 }));
  expect(at(3, { wander: 4, seed: 2 }).positions).not.toEqual(at(3, { wander: 4, seed: 5 }).positions);
  expect(Math.hypot(...centre(at(3, { wander: 4, seed: 2 })))).toBeLessThan(4.5);
  expect(() => person({ path: [[0, 0]] })).toThrow('/geo/p: path must be a list of at least two [x, z] points');
  expect(() => person({ path: [[1, 1], [1, 1]] })).toThrow('/geo/p: path must go somewhere');

  // In a scene `travel` is an input: an expression drives it, and the person is somewhere else at a later frame.
  const text = 'vim3d 2\nnode /geo/w geo:person\nset pose walk\nset path [[0, 0], [20, 0]]\nexpr /geo/w/travel "$T * 1.5"\nadd geo\nname w\nconnect /geo/w/geometry /obj/w/geometry\n';
  const scene = value(compileScene({ path: '/s/s.vim3d', text }, { contexts }));
  const where = (frame: number) => centre(value(evaluateFrame(scene, frame)).contexts.geo![0].outputs.geometry as unknown as Made)[0];
  expect(where(0)).toBeCloseTo(0, 0);
  // Thirty frames a second: three seconds on, it is 4.5 further along.
  expect(Math.abs(where(90) - where(0) - 4.5)).toBeLessThan(0.3);
  expect(peopleNodeTypes()[0].inputs).toEqual([{ name: 'travel', type: 'number' }]);
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../docs/people'), catalog = peopleCatalog();
  const pictures = catalog.parts.flatMap(one => one.pictures);

  test('the page is what the package writes, and every picture it shows is there', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    expect(page).toBe(peopleCatalogMarkdown(catalog));
    const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
    expect(shown.sort()).toEqual(pictures.map(picture => `${pictureBase}/${picture.name}.jpg`).sort());
    expect(missingPictures(shown)).toEqual([]);
  });

  test('a person is described: what it is, each number, each kind, and a picture of every choice', () => {
    const [one] = catalog.parts;
    expect(one.type).toBe('geo:person');
    expect(one.numbers.filter(number => !number.note).map(number => number.name)).toEqual([]);
    for (const kind of one.kinds) expect([kind.name, kind.about.length > 40, Object.keys(kind.numbers)]).toEqual([kind.name, true, one.numbers.map(number => number.name)]);
    for (const [choice, from] of Object.entries(personChoices)) {
      expect(pictures.filter(picture => picture.name.startsWith(`person-${choice}`)).flatMap(picture => picture.labels)).toEqual([...from]);
    }
    expect(one.pictures.slice(0, 2).flatMap(picture => picture.labels)).toEqual(Object.keys(personKinds));
  });

  test('every picture is a scene that builds, and so is every scene written out on the page and in the README', () => {
    expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
    for (const picture of pictures) {
      expect(build(picture.scene).objects.length).toBeGreaterThan(picture.labels.length);
      expect(picture.size[0]).toBe(1200);
    }
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
    const scenes = [page, readme].flatMap(text => [...text.matchAll(/(?:^ {4}\S.*\n)+/gm)]).map(match => match[0].replace(/^ {4}/gm, '')).filter(text => text.startsWith('node '));
    expect(scenes.length).toBeGreaterThanOrEqual(4);
    for (const text of scenes) expect([text, build(text).contexts.geo.length > 0]).toEqual([text, true]);
  });
});
