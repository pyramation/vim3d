import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { type Made } from '@vim3d/kit';
import { patterns, withSkies } from '@vim3d/patterns';

import { carChoices, carKinds, motorcycleKinds, tramKinds, vehicleCatalog, vehicleCatalogMarkdown, vehicleNodeTypes, vehicleParts, vehicles } from '../dist/index.js';

// Pictures are in the gallery (github.com/vim3d/gallery). Where a checkout of it is at hand ($VIM3D_GALLERY, or a
// folder named gallery beside this repository) each picture the page shows is looked for in it; CI has one.
const pictureBase = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles';
const gallery = [process.env.VIM3D_GALLERY, resolve(__dirname, '../../../../gallery')].map(dir => dir && resolve(dir, 'catalog/vehicles')).find(dir => dir && existsSync(dir));
const missingPictures = (shown: readonly string[]): string[] => (gallery ? shown.filter(link => !existsSync(resolve(gallery, link.slice(pictureBase.length + 1)))) : []);

const contexts = vehicles(patterns());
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
const part = (type: string) => vehicleParts.find(one => one.type === type)!;
const make = <T = { geometry: Made }>(type: string, props: Record<string, unknown> = {}) => part(type).make(props, '/geo/p') as T;
const span = (mesh: Made, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [Math.min(...all), Math.max(...all)]; };
const sound = (mesh: Made): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.positions.length).toBe(mesh.normals.length);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 4)).toBe(true);
  for (const index of mesh.indices) expect(index).toBeLessThan(mesh.positions.length / 3);
  for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 4);
};
/** How many corners of a mesh are of one colour, given as it was set. */
const painted = (mesh: Made, [r, g, b]: number[]) => mesh.colors.filter((c, i) => i % 3 === 0 && c === r && mesh.colors[i + 1] === g && mesh.colors[i + 2] === b).length;
const RED = { hex: '#ff0000', rgb: [1, 0, 0] };

test('people aboard: a driver first, as many as there are seats for, and only where they show', () => {
  const car = (props: Record<string, unknown>) => make<{ geometry: Made; glass: Made }>('geo:car', props).geometry;
  const corners = (props: Record<string, unknown>) => car(props).positions.length / 3;
  // Behind tinted glass nobody is made; with clear glass each one aboard adds to the mesh.
  expect(corners({ kind: 'sedan', people: 4 })).toBe(corners({ kind: 'sedan' }));
  const empty = corners({ kind: 'sedan', glass: 'clear' }), one = corners({ kind: 'sedan', glass: 'clear', people: 1 }), four = corners({ kind: 'sedan', glass: 'clear', people: 4 });
  expect(one).toBeGreaterThan(empty + 300);
  expect(four).toBeGreaterThan(one * 2 - empty);
  // An open car shows its people as it comes, and seats two; so do a van and a pickup.
  expect(corners({ kind: 'convertible', people: 2 })).toBeGreaterThan(corners({ kind: 'convertible' }) + 600);
  for (const kind of ['convertible', 'van', 'pickup']) expect([kind, corners({ kind, glass: 'clear', people: 4 })]).toEqual([kind, corners({ kind, glass: 'clear', people: 2 })]);
  // The same seed gives the same people; another gives others.
  expect(car({ kind: 'sedan', glass: 'clear', people: 4, seed: 3 })).toEqual(car({ kind: 'sedan', glass: 'clear', people: 4, seed: 3 }));
  expect(car({ kind: 'sedan', glass: 'clear', people: 4, seed: 3 }).colors).not.toEqual(car({ kind: 'sedan', glass: 'clear', people: 4, seed: 8 }).colors);
  // They are inside it: no wider, no longer and no taller than the car, and nothing under its floor.
  for (const kind of Object.keys(carKinds)) {
    const bare = car({ kind, glass: 'clear' }), full = car({ kind, glass: 'clear', people: 4 });
    sound(full);
    for (const axis of [0, 1, 2]) {
      expect([kind, axis, span(full, axis)[0]]).toEqual([kind, axis, span(bare, axis)[0]]);
      // Only in an open car does anybody stand above it.
      if (axis !== 1 || kind !== 'convertible') expect([kind, axis, span(full, axis)[1]]).toEqual([kind, axis, span(bare, axis)[1]]);
    }
  }
  expect(refused('vim3d 2\nnode /geo/c geo:car\nset people 9\n')).toMatchObject({ code: 'invalid-vehicle', message: '/geo/c: people must be a number from 0 to 4' });
});

test('every vehicle is a node, and every kind of it is a sound mesh standing on the ground', () => {
  const nodes = vehicleNodeTypes();
  expect(nodes.map(node => node.type)).toEqual(['geo:car', 'geo:motorcycle', 'geo:tram']);
  expect(vehicleParts.map(one => one.type)).toEqual(nodes.map(node => node.type));
  for (const one of vehicleParts) {
    const node = nodes.find(each => each.type === one.type)!, props = node.props ?? [];
    expect(node.outputs!.map(output => output.name)).toEqual(['geometry', ...Object.keys(one.gives ?? {})]);
    // Each has kinds, so its numbers have no value of their own: the kind's stands unless one is set.
    expect(props.find(prop => prop.name === 'kind')!.default).toBe(Object.keys(one.kinds!)[0]);
    for (const prop of props.filter(each => each.type === 'number')) expect([one.type, prop.name, prop.default]).toEqual([one.type, prop.name, undefined]);
    for (const kind of Object.keys(one.kinds!)) {
      const { geometry } = make(one.type, { kind });
      sound(geometry);
      expect(geometry.indices.length).toBeGreaterThan(300);
      expect(span(geometry, 1)[0]).toBeCloseTo(0, 9);
    }
  }
  // Added to another package's nodes, and not twice.
  expect(vehicles(patterns()).find(context => context.name === 'geo')!.nodeTypes.length).toBe(patterns().find(context => context.name === 'geo')!.nodeTypes.length + 3);
  expect(() => vehicles(vehicles())).toThrow('Duplicate node type: geo:car');
});

test('in a scene: a kind by name, changed, and what is wrong said as an invalid-vehicle error that names the node', () => {
  const scene = (settings: string) => `vim3d 2\nnode /geo/cab geo:car\n${settings}add geo\nname cab\nconnect /geo/cab/geometry /obj/cab/geometry\n`;
  const cabs = (settings: string) => build(scene(settings)).objects.filter(one => one.kind === 'geo').length;
  expect(cabs('set kind taxi\n')).toBe(1);
  expect(cabs('set kind taxi\nset length 5.2\nset livery stripes\nset color "#2c4a78"\n')).toBe(1);
  const wrong = refused(scene('set kind tank\n'))!;
  expect(wrong.code).toBe('invalid-vehicle');
  expect(wrong.message).toContain('/geo/cab: kind must be one of sedan, taxi');
  expect(refused(scene('set kind sedan\nset belt 1.6\n'))!.message).toContain('/geo/cab: belt must be less than height');
});

test('cars: every kind stands on its wheels, as long, wide and tall as it says, with its choices and its glass', () => {
  expect(Object.keys(carKinds)).toEqual(['sedan', 'taxi', 'hatchback', 'suv', 'crossover', 'robotaxi', 'shuttle', 'convertible', 'lowrider', 'muscle', 'pickup', 'van', 'cargo-van', 'bus']);
  const car = (props: Record<string, unknown> = {}) => make<{ geometry: Made; glass: Made }>('geo:car', props);
  for (const [kind, { numbers }] of Object.entries(carKinds)) {
    const { geometry, glass } = car({ kind });
    sound(geometry);
    // As long as it says and its bumpers more, on its wheels, as tall as it says and what it carries on its roof, as wide and its mirrors.
    for (const end of span(geometry, 0)) {
      expect(Math.abs(end)).toBeGreaterThanOrEqual(numbers.length / 2);
      expect(Math.abs(end)).toBeLessThan(numbers.length / 2 + 0.12);
    }
    expect(span(geometry, 1)[0]).toBeCloseTo(0, 9);
    expect(span(geometry, 1)[1]).toBeGreaterThan(numbers.height + numbers.ride - 0.01);
    expect(span(geometry, 1)[1]).toBeLessThan(numbers.height + 0.6);
    expect(span(geometry, 2)[1]).toBeGreaterThanOrEqual(numbers.width / 2 - 0.02);
    expect(span(geometry, 2)[1]).toBeLessThan(numbers.width / 2 + 0.22);
    expect(span(geometry, 2)[0]).toBeCloseTo(-span(geometry, 2)[1], 9);
    // Its glass is tinted and part of it, unless asked for clear.
    expect(glass.indices).toHaveLength(0);
    // Light enough to park by the hundred.
    expect(geometry.indices.length / 3).toBeLessThan(2400);
  }
  // A number of the kind set makes another car; a paint is a colour.
  expect(span(car({ kind: 'sedan', length: 5.2 }).geometry, 0)[1]).toBeGreaterThan(2.6);
  expect(span(car({ ride: 0.2 }).geometry, 1)[1] - span(car().geometry, 1)[1]).toBeCloseTo(0.2, 9);
  const red = (props: Record<string, unknown>, name = 'color') => painted(car({ [name]: RED.hex, ...props }).geometry, RED.rgb);
  expect(red({})).toBeGreaterThan(100);
  expect(() => car({ kind: 'tank' })).toThrow('kind must be one of sedan, taxi, hatchback, suv, crossover, robotaxi, shuttle, convertible, lowrider, muscle, pickup, van, cargo-van, bus');
  expect(() => car({ wheelbase: 4.4 })).toThrow('/geo/p: wheelbase and two wheels must fit in length');
  expect(() => car({ roofFront: 0.2 })).toThrow('/geo/p: cabinBack, roofBack, roofFront and cabinFront must rise in that order');
  expect(() => car({ belt: 1.6 })).toThrow('/geo/p: belt must be less than height');

  // Each choice is the kind's own unless set. What is painted on it is in its band colour.
  expect(Object.keys(carChoices)).toEqual(['body', 'windows', 'wheels', 'livery', 'top', 'spoiler', 'sensors', 'glass']);
  expect(red({}, 'bandColor')).toBe(0);
  for (const livery of carChoices.livery.slice(1)) expect(red({ livery }, 'bandColor')).toBeGreaterThan(8);
  expect(red({ kind: 'taxi' }, 'bandColor')).toBe(red({ livery: 'checker', top: 'sign' }, 'bandColor'));
  expect(red({ kind: 'taxi', livery: 'none', top: 'none' }, 'bandColor')).toBe(0);
  expect(() => car({ livery: 'flames' })).toThrow('/geo/p: livery must be one of none, stripes, pinstripe, two-tone, checker, band');
  // On its roof: a cab's sign, a rack, a cover; behind: a lip or a wing; what it sees with, if it drives itself.
  const top = (props: Record<string, unknown>) => span(car(props).geometry, 1)[1];
  expect(top({ top: 'sign' })).toBeGreaterThan(top({}) + 0.1);
  expect(top({ top: 'rack' })).toBeGreaterThan(top({}) + 0.05);
  expect(red({ top: 'vinyl' }, 'vinylColor')).toBeGreaterThan(red({}, 'vinylColor'));
  for (const spoiler of ['ducktail', 'wing']) expect(car({ spoiler }).geometry.indices.length).toBeGreaterThan(car().geometry.indices.length);
  expect(red({}, 'sensorColor')).toBe(0);
  for (const sensors of carChoices.sensors.slice(1)) {
    expect(red({ sensors }, 'sensorColor')).toBeGreaterThan(20);
    expect(red({ sensors }, 'lensColor')).toBeGreaterThan(10);
  }
  expect(top({ sensors: 'dome' })).toBeGreaterThan(top({}) + 0.4);
  // Wheels: each style has its own hub; white walls are white.
  const hubs = carChoices.wheels.map(wheels => car({ wheels }).geometry.indices.length);
  expect(new Set(hubs).size).toBeGreaterThan(2);
  expect(red({ wheels: 'whitewall' }, 'whitewallColor')).toBeGreaterThan(red({}, 'whitewallColor'));
  expect(red({ wheels: 'steel' }, 'tyreColor')).toBeGreaterThan(100);
  // Wheels stand where the wheelbase puts them, and turn with `steer`.
  const tyres = (props: Record<string, unknown>) => {
    const mesh = car({ tyreColor: RED.hex, ...props }).geometry;
    return mesh.positions.filter((_, i) => i % 3 === 0 && mesh.colors[i] === 1 && mesh.colors[i + 1] === 0 && mesh.colors[i + 2] === 0);
  };
  const reach = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  expect(reach(tyres({}))).toBeCloseTo(2.75 + 2 * 0.33, 1);
  expect(reach(tyres({ wheelbase: 3.2 })) - reach(tyres({}))).toBeCloseTo(0.45, 2);
  expect(reach(tyres({ steer: 30 }))).not.toBeCloseTo(reach(tyres({})), 3);
  // Glass: how many panes a side has is its `windows`; asked for clear, it is a mesh of its own and the seats are drawn.
  const panes = (props: Record<string, unknown>) => red(props, 'glassColor');
  expect(panes({ windows: 'one' })).toBeLessThan(panes({ windows: 'full' }));
  expect(panes({ kind: 'bus' })).toBeGreaterThan(panes({ kind: 'bus', windows: 'full' }));
  const clear = car({ glass: 'clear', clearColor: RED.hex });
  expect(painted(clear.glass, RED.rgb)).toBe(panes({}));
  expect(painted(clear.geometry, RED.rgb)).toBe(0);
  sound(clear.glass);
  expect(painted(car({ glass: 'clear', interiorColor: RED.hex }).geometry, RED.rgb)).toBeGreaterThan(painted(car({ interiorColor: RED.hex }).geometry, RED.rgb));
  // Bodies: an open one has no roof, a cargo van is one hull, a fastback's roof falls to its tail, a pickup has a bed.
  expect(top({ body: 'open' })).toBeGreaterThan(1.4);
  expect(red({ body: 'open' }, 'interiorColor')).toBeGreaterThan(20);
  expect(red({ body: 'open', board: 1 }, 'boardColor')).toBeGreaterThan(8);
  for (const body of carChoices.body) sound(car({ body }).geometry);
  expect(car({ kind: 'cargo-van' }).geometry).not.toEqual(car({ kind: 'cargo-van', body: 'car' }).geometry);
  expect(red({ kind: 'pickup' }, 'shadowColor')).toBeGreaterThan(red({ kind: 'pickup', bed: 0 }, 'shadowColor'));
  expect(red({ scoop: 1 }, 'bandColor')).toBeGreaterThan(8);

});

test('a motorcycle stands on its two wheels, as long as its wheelbase and its wheels', () => {
  // A motorcycle is a part of its own: on its two wheels, as long as its wheelbase and its wheels.
  expect(Object.keys(motorcycleKinds)).toEqual(['cruiser', 'chopper', 'standard']);
  for (const [kind, { numbers }] of Object.entries(motorcycleKinds)) {
    const { geometry } = make('geo:motorcycle', { kind });
    sound(geometry);
    expect(span(geometry, 1)[0]).toBeCloseTo(0, 9);
    expect(span(geometry, 0)[1] - span(geometry, 0)[0]).toBeGreaterThan(numbers.wheelbase + 2 * numbers.wheel - 0.01);
    expect(span(geometry, 0)[1] - span(geometry, 0)[0]).toBeLessThan(numbers.wheelbase + 2 * numbers.wheel + 0.5);
    expect(span(geometry, 1)[1]).toBeGreaterThan(numbers.seat + 0.2);
    expect(span(geometry, 2)[1]).toBeLessThan(0.5);
  }
  expect(span(make('geo:motorcycle', { bars: 0.5 }).geometry, 1)[1]).toBeGreaterThan(span(make('geo:motorcycle', {}).geometry, 1)[1] + 0.2);
  expect(() => make('geo:motorcycle', { seat: 0.45 })).toThrow('/geo/p: seat must be at least 0.2 above wheel');
});

test('trams: every kind is as long and tall as it says, with its glass, its sign and its pole', () => {
  expect(Object.keys(tramKinds)).toEqual(['cablecar', 'streetcar', 'tram']);
  for (const [kind, { numbers }] of Object.entries(tramKinds)) {
    const { geometry } = make('geo:tram', { kind });
    // As long as it says and a bumper more, on its wheels, its roof as high as it says.
    expect(span(geometry, 0)[1]).toBeGreaterThanOrEqual(numbers.length / 2);
    expect(span(geometry, 0)[1]).toBeLessThan(numbers.length / 2 + 0.2);
    expect(span(geometry, 1)[0]).toBeCloseTo(0, 9);
    expect(span(geometry, 1)[1]).toBeGreaterThan(numbers.height - 0.1);
    expect(span(geometry, 2)[1]).toBeLessThanOrEqual(numbers.width / 2 + 0.3);
  }
  // A cable car is open at the front: closed all along it has more glass. Where it goes is written on its front.
  const glassy = (props: Record<string, unknown>) => painted(make('geo:tram', { glassColor: RED.hex, ...props }).geometry, RED.rgb);
  expect(glassy({ open: 0 })).toBeGreaterThan(glassy({}));
  expect(glassy({ windows: 8 })).toBeGreaterThan(glassy({}));
  const lettered = (props: Record<string, unknown>) => painted(make('geo:tram', { textColor: RED.hex, ...props }).geometry, RED.rgb);
  expect(lettered({})).toBeGreaterThan(8);
  expect(lettered({ text: '' })).toBe(0);
  expect(make('geo:tram', { kind: 'streetcar', pole: 0 }).geometry.indices.length).toBeLessThan(make('geo:tram', { kind: 'streetcar' }).geometry.indices.length);
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../docs/vehicles'), catalog = vehicleCatalog();
  const pictures = catalog.parts.flatMap(one => one.pictures);

  test('the page is what the package writes, and every picture it shows is there', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    expect(page).toBe(vehicleCatalogMarkdown(catalog));
    const shown = [...page.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]).filter(link => link.startsWith(pictureBase));
    expect(shown.sort()).toEqual(pictures.map(picture => `${pictureBase}/${picture.name}.jpg`).sort());
    expect(missingPictures(shown)).toEqual([]);
  });

  test('every vehicle is described: what it is, each number, each kind', () => {
    expect(catalog.parts.map(one => one.type)).toEqual(vehicleParts.map(one => one.type));
    for (const one of catalog.parts) {
      expect(one.about.length).toBeGreaterThan(15);
      expect(one.numbers.filter(number => !number.note).map(number => one.type + '.' + number.name)).toEqual([]);
      for (const kind of one.kinds) expect([kind.name, kind.about.length > 20, Object.keys(kind.numbers)]).toEqual([kind.name, true, one.numbers.map(number => number.name)]);
      expect(one.pictures[0]).toBe(one.picture);
      expect(one.colors.length).toBeGreaterThan(0);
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
    expect(scenes.length).toBeGreaterThanOrEqual(4);
    for (const text of scenes) expect([text, build(text).contexts.geo.length > 0]).toEqual([text, true]);
  });
});
