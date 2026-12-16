import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildings } from '@vim3d/buildings';
import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { patterns, withSkies } from '@vim3d/patterns';
import { plants } from '@vim3d/plants';

import {
  arc, armNames, aside, barrierKinds, carChoices, carKinds, coneKinds, coverKinds, gridOf, junctionKinds, junctionOf,
  laneTypes, lettering, lineKinds, type Made, markingKinds, motorcycleKinds, newsboxKinds, patchKinds, pavingKinds, pavingMost, type Places, poleKinds, roadKinds, roadTraffic, roadWidth,
  shelterKinds, signKinds,
  streetCatalog, streetCatalogMarkdown, streetKinds, streetNodeTypes, streetOf, streetParts, streets, tramKinds, tube, written,
} from '../dist/index.js';

const contexts = buildings(streets(plants(patterns())));
function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const build = (text: string) => value(evaluateFrame(value(compileScene({ path: '/s/s.vim3d', text }, { contexts, readFile: withSkies() })), 0));
const refused = (text: string): string => {
  const compiled = compileScene({ path: '/s/s.vim3d', text }, { contexts });
  if ('diagnostics' in compiled) return compiled.diagnostics[0].message;
  const made = evaluateFrame(compiled.value, 0);
  return 'diagnostics' in made ? made.diagnostics[0].message : 'built';
};
const part = (type: string) => streetParts.find(one => one.type === type)!;
const make = <T = { geometry: Made }>(type: string, props: Record<string, unknown> = {}) => part(type).make(props, '/geo/p') as T;
const ys = (mesh: Made) => mesh.positions.filter((_, i) => i % 3 === 1);
const span = (mesh: Made, axis: number) => { const all = mesh.positions.filter((_, i) => i % 3 === axis); return [Math.min(...all), Math.max(...all)]; };
type Instances = { kind: 'instances'; matrices: number[]; geometry: Made };
type Merge = { kind: 'merge'; geometries: (Made | Instances)[] };
const sound = (mesh: Made): void => {
  expect(mesh.indices.length % 3).toBe(0);
  expect(mesh.positions.length).toBe(mesh.normals.length);
  expect(mesh.positions.length).toBe(mesh.colors.length);
  expect(mesh.positions.every(Number.isFinite) && mesh.colors.every(c => c >= 0 && c <= 4)).toBe(true);
  for (const index of mesh.indices) expect(index).toBeLessThan(mesh.positions.length / 3);
  for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 4);
};

test('every part is a node, and every kind of every part is a sound mesh standing on the ground', () => {
  const nodes = streetNodeTypes();
  expect(nodes.map(node => node.type)).toEqual([...streetParts.map(one => one.type), 'geo:street', 'geo:junction', 'geo:grid']);
  expect(streetParts.map(one => one.type)).toEqual(['geo:road', 'geo:curb', 'geo:sidewalk', 'geo:line', 'geo:marking', 'geo:cover', 'geo:patch', 'geo:bench', 'geo:lamp', 'geo:signal', 'geo:bollard', 'geo:bin', 'geo:hydrant',
    'geo:bike-rack', 'geo:planter', 'geo:meter', 'geo:sign', 'geo:mailbox', 'geo:tree-grate', 'geo:shelter', 'geo:pole', 'geo:cone', 'geo:barrier', 'geo:newsbox', 'geo:car', 'geo:motorcycle', 'geo:tram']);
  for (const one of streetParts) {
    const node = nodes.find(each => each.type === one.type)!, props = node.props ?? [];
    expect(node.outputs!.map(output => output.name)).toEqual(['geometry', ...Object.keys(one.gives ?? {})]);
    // A part with kinds takes a kind, and its numbers have no value of their own: the kind's stands unless one is set.
    expect(props.some(prop => prop.name === 'kind')).toBe(Boolean(one.kinds));
    for (const prop of props.filter(each => each.type === 'number')) expect([one.type, prop.name, prop.default === undefined]).toEqual([one.type, prop.name, Boolean(one.kinds)]);
    for (const kind of Object.keys(one.kinds ?? { '': 0 })) {
      const built = make<Record<string, Made>>(one.type, kind ? { kind } : {});
      sound(built.geometry);
      // Paint can be as little as one stripe.
      expect([one.type, kind, built.geometry.indices.length > (one.group === 'paint' ? 5 : 29)]).toEqual([one.type, kind, true]);
      expect(Math.min(...ys(built.geometry))).toBeGreaterThanOrEqual(one.type === 'geo:road' ? -0.26 : -1e-9);
      expect(Math.max(...ys(built.geometry))).toBeLessThan(13);
      if (built.lantern) sound(built.lantern);
    }
  }
});

test('a kind is the numbers it comes with: one that is set is used, and what is wrong is said by name', () => {
  const park = make('geo:bench').geometry, long = make('geo:bench', { length: 3 }).geometry;
  expect(span(park, 0)).toEqual([-0.9, 0.9]);
  expect(span(long, 0)).toEqual([-1.5, 1.5]);
  // A long bench has a third pair of legs.
  expect(long.indices.length).toBeGreaterThan(park.indices.length);
  expect(Math.max(...ys(make('geo:bench', { kind: 'backless' }).geometry))).toBeCloseTo(0.45, 9);
  expect(Math.max(...ys(park))).toBeCloseTo(0.87, 9);
  // Colours are the part's, or a kind's own, or the scene's.
  const red = make('geo:hydrant').geometry.colors.slice(0, 3), blue = make('geo:hydrant', { color: '#0000ff' }).geometry.colors.slice(0, 3);
  expect(red[0]).toBeGreaterThan(red[2] * 5);
  expect(blue).toEqual([0, 0, 1]);
  expect(make('geo:lamp', { kind: 'cobra' }).geometry.colors.slice(0, 3)).not.toEqual(make('geo:lamp', { kind: 'acorn' }).geometry.colors.slice(0, 3));
  expect(refused('node /geo/b geo:bench\nset kind sofa')).toContain('/geo/b: kind must be one of park, backless, modern, slab');
  expect(refused('node /geo/b geo:bench\nset length 0')).toContain('length must be a number from 0.4 to 20');
  expect(refused('node /geo/b geo:bin\nset color "green"')).toContain('color must be a colour such as "#a0522d"');
  expect(refused('node /geo/r geo:road\nset centre "wavy"')).toContain('centre must be one of double, solid, dashed, solid-dashed, dashed-solid, none');
  expect(refused('node /geo/r geo:road\nset width 4\nset parking 2')).toContain('width must leave room for traffic');
  expect(refused('node /geo/w geo:sidewalk\nset drives {"at": 1}')).toContain('drives must be a list of numbers');
});

test('a lamp gives its post, its lantern and where its lights are', () => {
  type Lamp = { geometry: Made; lantern: Made; points: Places };
  for (const kind of ['acorn', 'lantern', 'globe', 'twin', 'crook', 'cobra', 'modern', 'path']) {
    const lamp = make<Lamp>('geo:lamp', { kind });
    expect([kind, lamp.lantern.indices.length > 0]).toEqual([kind, true]);
    expect(lamp.points.points).toHaveLength(kind === 'twin' ? 2 : 1);
    // Each light is inside the lantern it is the light of, and the post is as tall as it says.
    const [low, high] = span(lamp.lantern, 1);
    for (const light of lamp.points.points) {
      expect(light.position[1]).toBeGreaterThanOrEqual(low - 0.15);
      expect(light.position[1]).toBeLessThanOrEqual(high + 0.01);
    }
  }
  expect(Math.max(...ys(make('geo:lamp', { kind: 'acorn', height: 5 }).geometry))).toBeCloseTo(5, 6);
  // More arms: lanterns set evenly round the post; a highway light with two reaches both ways.
  const four = make<Lamp>('geo:lamp', { kind: 'twin', arms: 4 }).points.points.map(point => point.position.map(v => Math.round(v * 1000) / 1000 + 0));
  expect(four).toEqual([[0, 3.9, 0.5], [-0.5, 3.9, 0], [0, 3.9, -0.5], [0.5, 3.9, 0]]);
  const both = make<Lamp>('geo:lamp', { kind: 'cobra', arms: 2 });
  expect(both.points.points.map(point => Math.sign(point.position[2]))).toEqual([1, -1]);
  expect(span(both.geometry, 2)[0]).toBeCloseTo(-span(both.geometry, 2)[1], 6);
  // A signal: the light that is on is the lantern, and with none on there is none.
  type Signal = { lantern: Made; points: Places };
  const green = make<Signal>('geo:signal', { kind: 'mast' }), red = make<Signal>('geo:signal', { kind: 'mast', lit: 'red' }), off = make<Signal>('geo:signal', { lit: 'none' });
  expect(green.points.points).toHaveLength(3);
  expect(green.lantern.colors[1]).toBeGreaterThan(green.lantern.colors[0]);
  expect(red.lantern.colors[0]).toBeGreaterThan(red.lantern.colors[1]);
  expect(red.points.points[0].position[1]).toBeGreaterThan(green.points.points[0].position[1]);
  expect(off.lantern.indices).toHaveLength(0);
  expect(refused('node /geo/s geo:signal\nset lit "blue"')).toContain('lit must be one of red, amber, green, none');
});

test('a sidewalk has its curb, its paving in slabs, and pits, a strip and driveways as asked', () => {
  type Walk = { geometry: Made; trees: Places };
  const plain = make<Walk>('geo:sidewalk'), top = Math.max(...ys(plain.geometry));
  expect(top).toBeCloseTo(0.15, 9);
  expect([span(plain.geometry, 0), span(plain.geometry, 2)]).toEqual([[-20, 20], [-0.45, 3]]);
  expect(plain.trees.points).toHaveLength(0);
  // Tree pits every so far, just behind the curb, each with a place for its tree.
  const pits = make<Walk>('geo:sidewalk', { pits: 8 });
  expect(pits.trees.points.map(point => point.position[0])).toEqual([-16, -8, 0, 8, 16]);
  for (const tree of pits.trees.points) expect(tree.position[2]).toBeCloseTo(0.15 + 0.12 + 0.6, 9);
  // A driveway takes the pit it would cross, and the curb drops there.
  const drive = make<Walk>('geo:sidewalk', { pits: 8, drives: [0.5] });
  expect(drive.trees.points.map(point => point.position[0])).toEqual([-16, -8, 8, 16]);
  const dropped = (mesh: Made) => mesh.positions.some((y, i) => i % 3 === 1 && Math.abs(y - 0.025) < 1e-9
    && mesh.positions[i - 1] >= -1 && mesh.positions[i - 1] <= 2 && mesh.positions[i + 1] >= 0 && mesh.positions[i + 1] <= 0.15);
  expect([dropped(drive.geometry), dropped(plain.geometry)]).toEqual([true, false]);
  // A planted strip, with trees along it.
  const strip = make<Walk>('geo:sidewalk', { strip: 1.2 });
  expect(strip.trees.points.length).toBeGreaterThan(3);
  for (const tree of strip.trees.points) expect(tree.position[2]).toBeCloseTo(0.75, 9);
  expect(refused('node /geo/w geo:sidewalk\nset width 1\nset strip 0.9')).toContain('width must leave room for paving');
  // A road's paint: more lanes, more lines; a crossing at an end.
  const count = (props: Record<string, unknown>) => make('geo:road', props).geometry.indices.length;
  expect(count({ lanes: 4, width: 18 })).toBeGreaterThan(count({ width: 18 }));
  expect(count({ crosswalks: 'both' })).toBeGreaterThan(count({ crosswalks: 'start' }));
  expect(count({ line: 0 })).toBe(30);
});

test('a street makes each thing once and draws it at every place it stands', () => {
  const main = streetOf({ kind: 'main', length: 90, cars: 0, traffic: 0 }, '/geo/s') as { geometry: Merge; lanterns: Merge; trees: Places; lamps: Places };
  const [ground, ...standing] = main.geometry.geometries as [Made, ...Instances[]];
  sound(ground);
  expect([span(ground, 0), span(ground, 2)]).toEqual([[-45, 45], [-11.5, 11.5]]);
  expect(standing.every(one => one.kind === 'instances' && one.matrices.length % 16 === 0)).toBe(true);
  // The grates first, one for each tree; then its furniture, in the order the kind lists it.
  expect(standing).toHaveLength(1 + streetKinds.main.furniture!.length);
  expect(standing[0].matrices.length / 16).toBe(main.trees.points.length);
  expect(main.trees.points).toHaveLength(22);
  const lamps = standing[1];
  expect(lamps.matrices.length / 16).toBe(12);
  expect(lamps.geometry).toEqual(make('geo:lamp', { kind: 'twin' }).geometry);
  // Every place is on a sidewalk, upright, on top of the curb.
  for (let i = 0; i < lamps.matrices.length; i += 16) {
    const [, , , , ux, uy, uz, , , , , , x, y, z] = lamps.matrices.slice(i);
    expect([ux, uy, uz, y]).toEqual([0, 1, 0, 0.15]);
    expect(Math.abs(x)).toBeLessThan(45);
    expect(Math.abs(z)).toBeCloseTo(7.5, 9);
  }
  // Lanterns: those of the lamps and of the signals, at the same places as their posts; and a place for every light.
  expect(main.lanterns.geometries).toHaveLength(3);
  expect((main.lanterns.geometries[0] as Instances).matrices).toEqual(lamps.matrices);
  expect(main.lamps.points).toHaveLength(12 * 2 + 2 * 3 + 2);
  // The same street twice is the same; longer has more on it.
  expect(streetOf({ kind: 'main', length: 90, cars: 0, traffic: 0 }, '/geo/s')).toEqual(main);
  const longer = streetOf({ kind: 'main', length: 180, cars: 0, traffic: 0 }, '/geo/s') as { geometry: Merge };
  expect((longer.geometry.geometries[2] as Instances).matrices.length).toBeGreaterThan(lamps.matrices.length * 1.8);
  expect((longer.geometry.geometries[2] as Instances).geometry).toEqual(lamps.geometry);
});

test('in a scene: a kind by name, changed, written out, and seen from far off', () => {
  const street = (more = '') => build(`node /geo/s geo:street\n${more}add geo\nname street\nconnect /geo/s/geometry /obj/street/geometry`).contexts.geo[0].outputs as unknown as { geometry: Merge; trees: Places; lamps: Places };
  expect(Object.keys(streetKinds)).toEqual(['residential', 'main', 'avenue', 'bikeway', 'transit', 'cable', 'streetcar', 'alley', 'path']);
  for (const kind of Object.keys(streetKinds)) expect((street(`set kind ${kind}\n`).geometry.geometries[0] as Made).indices.length).toBeGreaterThan(20);
  // Trees: as the kind has them, further apart, or none.
  expect(street().trees.points).toHaveLength(14);
  expect(street('set trees 20\n').trees.points).toHaveLength(6);
  expect(street('set trees 0\n').trees.points).toHaveLength(0);
  // The road and the walk are the kind's with what is set laid over them.
  const narrow = street('set road {"width": 8, "parking": 0}\nset walk {"width": 2}\n').geometry.geometries[0] as Made;
  expect(span(narrow, 2)).toEqual([-6, 6]);
  // Its own furniture, in place of the kind's; and an avenue has an island with trees and lights down its middle.
  const benches = street('set cars 0\nset furniture [{"type": "geo:bench", "every": 10, "start": 5, "sides": "right", "back": 1}]\n').geometry.geometries;
  expect(benches).toHaveLength(2);
  expect((benches[1] as Instances).matrices.length / 16).toBe(6);
  const avenue = street('set kind avenue\nset length 100\n');
  expect(avenue.trees.points.filter(tree => tree.position[2] === 0).length).toBeGreaterThan(5);
  expect(avenue.lamps.points.filter(light => Math.abs(light.position[2]) < 4).length).toBeGreaterThan(3);
  // An alley and a path have no sidewalk: what stands along them stands on the ground.
  expect(Math.max(...ys(street('set kind alley\n').geometry.geometries[0] as Made))).toBeLessThan(0.03);
  // Written out in the scene.
  const own = street('set length 40\nset definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}]}\n');
  expect((own.geometry.geometries[1] as Instances).matrices.length / 16).toBe(4);
  expect(own.lamps.points.map(light => Math.sign(light.position[2]))).toEqual([1, -1, 1, -1]);
  // From far off only the ground and what stands tall is drawn.
  const far = street('set kind main\nset far 150\nset cars 0\nset traffic 0\n').geometry as unknown as { kind: string; levels: { distance: number; geometry: Merge }[] };
  expect([far.kind, far.levels.map(level => level.distance)]).toEqual(['lod', [0, 150]]);
  expect(far.levels[0].geometry.geometries).toHaveLength(2 + streetKinds.main.furniture!.length);
  expect(far.levels[1].geometry.geometries).toHaveLength(5);
  expect(refused('node /geo/s geo:street\nset kind boulevard')).toContain('/geo/s: kind must be one of residential, main, avenue, bikeway, transit, cable, streetcar, alley, path');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:fountain", "every": 5}]')).toContain('there is no part geo:fountain');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:bench"}]')).toContain('furniture 1: every must be a number from 0.5 up');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:bench", "every": 5, "sides": "top"}]')).toContain('sides must be one of both, left, right, alternate, middle');
  expect(refused('node /geo/s geo:street\nset road [4]')).toContain('road must be an object of settings');
  // A host adds streets of its own, and the nodes cannot be installed twice.
  const mine = streetNodeTypes({ kinds: { lane: { road: { width: 4, parking: 0, lanes: 1 } } } }).find(node => node.type === 'geo:street')!;
  expect(((mine.evaluate({ path: '/geo/l', props: { kind: 'lane', length: 20 }, inputs: {} } as never) as unknown as { geometry: Merge }).geometry.geometries[0] as Made).indices.length).toBeGreaterThan(5);
  expect(() => streets(streets())).toThrow('Duplicate node type: geo:road');
});

test('cars: every kind stands on its wheels, a street parks them in its spaces and drives them in its lanes', () => {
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
  const clear = car({ glass: 'clear', glassColor: RED.hex });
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

  // Where they go on a road: a space between each two ticks of a parking lane, facing the way of its side.
  const road = { width: 14, lanes: 2, parking: 2.4, length: 60 }, { stalls, lanes } = roadTraffic(road, '/geo/r');
  expect(lanes.map(lane => [lane.type, lane.way])).toEqual([['parking', -1], ['drive', -1], ['drive', 1], ['parking', 1]]);
  expect(stalls).toHaveLength(2 * 9);
  expect(stalls.every(stall => Math.abs(stall.z) === 5.8 && stall.way === Math.sign(stall.z) && Math.abs(stall.x) <= 24)).toBe(true);
  expect(roadTraffic({ ...road, crosswalks: 'both' }, '/geo/r').stalls).toHaveLength(2 * 7);
  expect(roadTraffic({ ...road, parking: 0 }, '/geo/r').stalls).toHaveLength(0);
  expect(roadTraffic({ kind: 'transit', length: 60 }, '/geo/r').lanes.filter(lane => lane.type === 'bus').map(lane => lane.way)).toEqual([-1, 1]);

  // On a street: none, every space full, and the same for the same seed. A car is one mesh, drawn wherever one stands.
  const cars = (props: Record<string, unknown>) => {
    const all = drawn(streetOf({ kind: 'main', length: 90, ...props }, '/geo/s')), bare = drawn(streetOf({ kind: 'main', length: 90, ...props, cars: 0, traffic: 0 }, '/geo/s'));
    return all.slice(bare.length);
  };
  const places = (which: Instances[]) => which.flatMap(one => Array.from({ length: one.matrices.length / 16 }, (_, i) => one.matrices.slice(i * 16, i * 16 + 16)));
  expect(cars({ cars: 0, traffic: 0 })).toHaveLength(0);
  const full = cars({ cars: 1, traffic: 0 });
  // 90 long with a crossing at each end: eleven spaces a side.
  expect(places(full)).toHaveLength(2 * 12);
  expect(full.length).toBeGreaterThan(5);
  expect(full.length).toBeLessThanOrEqual(18);
  for (const one of full) sound(one.geometry);
  // Parked: in the parking lane, facing the way of that side, clear of the curb and of the lane of traffic.
  for (const [way, , , , , , , , , , , , , y, z] of places(full)) expect([way, y, +Math.abs(z).toFixed(6)]).toEqual([Math.sign(z), 0, 5.8]);
  const xs = places(full).filter(place => place[14] > 0).map(place => place[12]).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(5.4);
  expect(cars({ cars: 1, traffic: 0 })).toEqual(full);
  expect(places(cars({ cars: 0.5, traffic: 0 })).length).toBeLessThan(20);
  expect(places(cars({ cars: 0.5, traffic: 0, seed: 3 }))).not.toEqual(places(cars({ cars: 0.5, traffic: 0 })));
  // Traffic: in the lanes, each going the way of its lane.
  const moving = places(cars({ cars: 0, traffic: 1 }));
  expect(moving.length).toBeGreaterThan(5);
  for (const [way, , , , , , , , , , , , , , z] of moving) expect([way, +Math.abs(z).toFixed(6)]).toEqual([Math.sign(z), 2.3]);
  // As the kind has them when nothing is said; a path has none.
  expect(cars({}).length).toBeGreaterThan(3);
  expect(drawn(streetOf({ kind: 'path' }, '/geo/s')).length).toBe(drawn(streetOf({ kind: 'path', cars: 0, traffic: 0 }, '/geo/s')).length);
  expect(() => streetOf({ cars: 2 }, '/geo/s')).toThrow('/geo/s: cars must be a number from 0 to 1');

  // A grid: each stretch of street has cars of its own, of the same few meshes.
  const town = (props: Record<string, unknown>) => drawn(gridOf(props, '/geo/g')), empty = town({ cars: 0, traffic: 0 }).length;
  const small = town({}).slice(empty), large = town({ columns: 4, rows: 4 }).slice(empty);
  expect(small.length).toBeGreaterThan(5);
  expect(large.length).toBeLessThanOrEqual(26);
  expect(places(large).length).toBeGreaterThan(places(small).length * 2);
  // Not one stretch repeated: the cars along one street differ from block to block.
  const row = (from: number) => places(small).filter(place => Math.abs(place[14] - 4.4) < 0.5 && place[12] > from && place[12] < from + 100).map(place => +(place[12] - from).toFixed(2)).sort();
  expect(row(-100)).not.toEqual(row(0));
});

test('lettering: signs say what they say, and a street turns them to those who drive on their side', () => {
  const blank = (): Made => ({ primitive: 'mesh', positions: [], indices: [], normals: [], colors: [] });
  const write = (text: string, right: number[], up: number[], most?: number) => {
    const mesh = blank() as Made & { face: (corners: number[][], color: number[], toward: number[]) => void };
    // A mesh that takes flat faces, as the parts' own does.
    mesh.face = (corners, color, toward) => {
      const first = mesh.positions.length / 3;
      for (const corner of corners) { mesh.positions.push(...corner); mesh.normals.push(...toward); mesh.colors.push(...color); }
      for (let i = 1; i < corners.length - 1; i++) mesh.indices.push(first, first + i, first + i + 1);
    };
    written(mesh as never, text, [0, 1, 0], right as never, up as never, 0.6, [1, 0, 0], most);
    return mesh;
  };
  // An L is 4 wide and 6 tall on its grid: 0.4 by 0.6 here, about its middle, and half a stroke more all round.
  const letter = write('L', [1, 0, 0], [0, 1, 0]), half = 0.6 * 0.15 / 2;
  expect(span(letter, 0).map(x => +x.toFixed(6))).toEqual([-0.2 - half, 0.2 + half].map(x => +x.toFixed(6)));
  expect(span(letter, 1).map(y => +y.toFixed(6))).toEqual([0.7 - half, 1.3 + half].map(y => +y.toFixed(6)));
  expect(span(letter, 2)).toEqual([0, 0]);
  expect(quads(letter)).toBe(2);
  // It is read from the side `right` and `up` turn toward.
  expect(letter.normals.slice(0, 3)).toEqual([0, 0, 1]);
  expect(write('L', [0, 0, -1], [0, 1, 0]).normals.slice(0, 3)).toEqual([1, 0, 0]);
  // A line too long for its room is made narrower, not shorter; a `/` starts a new line; a lone I is a stroke.
  const long = write('WWWW', [1, 0, 0], [0, 1, 0], 0.5);
  expect(span(long, 0)[1] - span(long, 0)[0]).toBeGreaterThan(0.5);
  expect(span(long, 0)[1] - span(long, 0)[0]).toBeLessThan(0.5 + 3 * half);
  expect(span(long, 1)[1] - span(long, 1)[0]).toBeGreaterThan(0.6);
  expect(span(long, 1)[1] - span(long, 1)[0]).toBeLessThan(0.6 + 3 * half);
  const two = write('L/L', [1, 0, 0], [0, 1, 0]);
  expect(span(two, 1)[1] - span(two, 1)[0]).toBeCloseTo(0.6 * 2.45 + 2 * half, 9);
  expect(quads(write('I', [1, 0, 0], [0, 1, 0]))).toBe(1);
  expect(quads(write('', [1, 0, 0], [0, 1, 0]))).toBe(0);

  // Signs: each kind comes with its words, in its own ink; `text` writes others, and nothing is written for ''.
  expect(Object.keys(signKinds)).toEqual(['stop', 'yield', 'round', 'panel', 'name', 'speed', 'oneway', 'warning', 'bus']);
  const sign = (props: Record<string, unknown>) => make('geo:sign', props).geometry;
  const stop = sign({ kind: 'stop', textColor: RED.hex }), bare = sign({ kind: 'stop', text: '', textColor: RED.hex });
  expect(painted(bare, RED.rgb)).toBe(0);
  expect(painted(stop, RED.rgb)).toBeGreaterThan(40);
  expect(painted(sign({ kind: 'stop', text: 'HALT', textColor: RED.hex }), RED.rgb)).not.toBe(painted(stop, RED.rgb));
  expect(stop.indices.length).toBeGreaterThan(bare.indices.length);
  // The letters lie on the plate, within it, and face the way the sign does.
  const inked = (mesh: Made, axis: number) => mesh.positions.filter((_, i) => i % 3 === axis && mesh.colors[i - axis] === 1 && mesh.colors[i - axis + 1] === 0 && mesh.colors[i - axis + 2] === 0);
  expect(Math.max(...inked(stop, 0).map(Math.abs))).toBeLessThan(0.75 / 2);
  expect(Math.min(...inked(stop, 1))).toBeGreaterThan(2.1);
  expect(Math.max(...inked(stop, 1))).toBeLessThan(2.1 + 0.75);
  expect(new Set(inked(stop, 2))).toEqual(new Set([0.006]));
  // A speed limit has its number large; street names are read from both sides of each blade.
  const speed = sign({ kind: 'speed', text: 'SPEED/LIMIT/40', textColor: RED.hex });
  expect(painted(speed, RED.rgb)).toBeGreaterThan(painted(sign({ kind: 'speed', text: '40', textColor: RED.hex }), RED.rgb));
  const names = sign({ kind: 'name', text: 'ELM ST', cross: 'FIR AVE', textColor: RED.hex });
  const ways = new Set<string>();
  for (let i = 0; i < names.colors.length; i += 3) if (names.colors[i] === 1 && names.colors[i + 1] === 0 && names.colors[i + 2] === 0) ways.add(names.normals.slice(i, i + 3).map(n => Math.round(n)).join());
  expect(ways).toEqual(new Set(['0,0,1', '0,0,-1', '1,0,0', '-1,0,0']));
  expect(refused(`node /geo/s geo:sign\nset text "${'A'.repeat(61)}"`)).toBe('/geo/s: text must be text, no more than 60 letters');
  for (const kind of Object.keys(signKinds)) sound(sign({ kind }));

  // On a street: `face traffic` looks back at those who drive on its side, and `from end` is measured from where they leave.
  const stood = (item: Record<string, unknown>) => drawn(streetOf({ length: 60, trees: 0, cars: 0, furniture: [{ type: 'geo:sign', every: 100000, start: 1.3, back: 0.5, ...item }] }, '/geo/s'))[1].matrices;
  const at = (matrices: number[]) => Array.from({ length: matrices.length / 16 }, (_, i) => [matrices[i * 16 + 8], matrices[i * 16 + 10], matrices[i * 16 + 12], matrices[i * 16 + 14]]);
  expect(at(stood({ sides: 'right', face: 'along' }))).toEqual([[1, 0, -28.7, 6]]);
  expect(at(stood({ sides: 'right', face: 'traffic' }))).toEqual([[-1, 0, -28.7, 6]]);
  // A stop sign: at the far end on the right, facing those who come to it; and the same for the other way.
  expect(at(stood({ sides: 'both', face: 'traffic', from: 'end' }))).toEqual([[-1, 0, 28.7, 6], [1, 0, -28.7, -6]]);
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:sign", "every": 5, "from": "middle"}]')).toContain('furniture 1: from must be start or end');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:sign", "every": 5, "face": "up"}]')).toContain('face one of road, walk, along, traffic');
});

test('at the roadside: shelters, poles joined by their wires, cones, barriers and newspaper boxes', () => {
  expect([shelterKinds, poleKinds, coneKinds, barrierKinds, newsboxKinds].map(kinds => Object.keys(kinds))).toEqual([
    ['glass', 'canopy', 'classic'], ['wood', 'double', 'service'], ['cone', 'tall', 'drum', 'post'], ['sawhorse', 'jersey', 'water', 'rail', 'fence'], ['box', 'rack', 'cabinet']]);
  // A shelter: its back wall on the line z = 0, open toward +z, as long as it says (its roof a little more).
  for (const kind of Object.keys(shelterKinds)) {
    const { geometry } = make('geo:shelter', { kind, length: 5 });
    expect(span(geometry, 0)[1]).toBeGreaterThanOrEqual(2.5);
    expect(span(geometry, 0)[1]).toBeLessThan(2.7);
    expect(span(geometry, 2)[0]).toBeGreaterThan(-0.2);
    expect(span(geometry, 1)[1]).toBeGreaterThan(shelterKinds[kind].numbers.height);
  }
  expect(make('geo:shelter', { bench: 0 }).geometry.indices.length).toBeLessThan(make('geo:shelter').geometry.indices.length);

  // A pole: as tall as it says, its wires half a span each way and a little more, lowest where two poles' wires meet.
  type Pole = { geometry: Made; lantern: Made; points: Places };
  const pole = make<Pole>('geo:pole', { kind: 'wood', span: 40, wireColor: RED.hex });
  expect(span(pole.geometry, 1)[1]).toBeCloseTo(10.5, 1);
  expect(span(pole.geometry, 0).map(x => +x.toFixed(2))).toEqual([-21.1, 21.1]);
  const wire = (mesh: Made) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => i).filter(i => mesh.colors[i * 3] === 1 && mesh.colors[i * 3 + 1] === 0 && mesh.colors[i * 3 + 2] === 0).map(i => mesh.positions.slice(i * 3, i * 3 + 3));
  const top = (x: number) => Math.max(...wire(pole.geometry).filter(point => Math.abs(point[0] - x) < 0.5).map(point => point[1]));
  // The highest wire sags 0.7 from the pole to the middle of the span.
  expect(top(0) - top(21.1)).toBeCloseTo(0.7, 1);
  // Three wires on the arm and two cables under it, each two ways.
  expect(new Set(wire(pole.geometry).filter(point => Math.abs(point[0]) < 1e-9).map(point => `${point[1].toFixed(0)} ${point[2].toFixed(0)}`)).size).toBeGreaterThanOrEqual(4);
  expect(wire(make<Pole>('geo:pole', { span: 0, wireColor: RED.hex }).geometry)).toHaveLength(0);
  expect(span(make<Pole>('geo:pole', { span: 0 }).geometry, 0)[1]).toBeLessThan(0.5);
  expect(pole.points.points).toHaveLength(0);
  expect(pole.lantern.indices).toHaveLength(0);
  // One with a street light gives its lantern and a place for a light, out over the road.
  const lit = make<Pole>('geo:pole', { kind: 'service' });
  sound(lit.lantern);
  expect(lit.lantern.indices.length).toBeGreaterThan(5);
  expect(lit.points.points.map(light => light.position.map(n => +n.toFixed(2)))).toEqual([[0, 7.5, 2.4]]);
  // One way can be another length: the wires that way reach half of it.
  expect(span(make<Pole>('geo:pole', { span: 40, ahead: 10 }).geometry, 0).map(x => +x.toFixed(2))).toEqual([-21.1, 6.1]);
  expect(span(make<Pole>('geo:pole', { span: 40, back: 0 }).geometry, 0).map(x => +x.toFixed(2))[1]).toBe(21.1);

  // On a street, poles stand evenly from end to end, whatever its length: their wires run the whole of it and no
  // further, and their lights are lights of the street.
  const alley = streetOf({ kind: 'alley', length: 100 }, '/geo/s') as { geometry: Merge; lamps: Places };
  expect(alley.lamps.points.map(light => +light.position[0].toFixed(3))).toEqual([-33.333, 0, 33.333]);
  // Where each mesh of poles reaches along a street that lies along x, for every place it stands.
  const reaches = (which: Instances[], tall: number) => which.filter(one => one.geometry && Math.abs(span(one.geometry, 1)[1] - tall) < 0.01 && Math.abs(one.matrices[0]) === 1).flatMap(one => {
    const [low, high] = span(one.geometry, 0);
    return Array.from({ length: one.matrices.length / 16 }, (_, i) => { const a = one.matrices[i * 16], x = one.matrices[i * 16 + 12]; return { x, z: one.matrices[i * 16 + 14], from: x + Math.min(a * low, a * high), to: x + Math.max(a * low, a * high) }; });
  }).sort((a, b) => a.from - b.from);
  const unbroken = (all: { from: number; to: number }[]) => all.every((one, i) => i === 0 || one.from <= all[i - 1].to);
  const lane = reaches(drawn(alley), 8);
  expect(lane).toHaveLength(3);
  expect(unbroken(lane)).toBe(true);
  expect([lane[0].from, lane[2].to].map(x => Math.round(x))).toEqual([-51, 51]);

  // At a junction the poles keep to one side of their street on every way in, a pole stands at each corner, and
  // the wires of the two corner poles meet over the middle: one line, from the end of one street to the end of the other.
  const crossing = reaches(drawn(junctionOf({ length: 60, cars: 0, traffic: 0 }, '/geo/j')), 10.5);
  // (Each within a step of its place: one that would stand in a tree pit is moved clear of it.)
  expect(crossing).toHaveLength(4);
  crossing.forEach((pole, i) => expect(Math.abs(pole.x - [-48.9, -9.7, 9.7, 48.9][i])).toBeLessThan(1.1));
  expect(new Set(crossing.map(pole => +pole.z.toFixed(2)))).toEqual(new Set([-5.95]));
  expect(unbroken(crossing)).toBe(true);
  // The streets end 68.5 from the middle.
  expect(crossing[0].from).toBeLessThan(-68.5);
  expect(crossing[3].to).toBeGreaterThan(68.5);
  // In a grid the same poles are drawn at every block: a larger one makes no more.
  const wired = (props: Record<string, unknown>) => drawn(gridOf({ cars: 0, traffic: 0, ...props }, '/geo/g')).filter(one => Math.abs(span(one.geometry, 1)[1] - 10.5) < 0.01);
  expect(wired({ columns: 5, rows: 5 }).length).toBe(wired({}).length);
  expect(unbroken(reaches(wired({}), 10.5).filter(pole => Math.abs(pole.z - reaches(wired({}), 10.5)[0].z) < 1e-6))).toBe(true);

  // Cones stand on the road; a barrier is as long as it says, about its middle.
  for (const [kind, { numbers }] of Object.entries(coneKinds)) expect(span(make('geo:cone', { kind }).geometry, 1)).toEqual([0, numbers.height]);
  for (const kind of Object.keys(barrierKinds)) {
    const { geometry } = make('geo:barrier', { kind, length: 4 });
    expect(span(geometry, 0).map(x => +x.toFixed(1))).toEqual([-2, 2]);
    expect(span(geometry, 1)[0]).toBeCloseTo(0, 9);
  }
  expect(painted(make('geo:barrier', { kind: 'sawhorse', stripeColor: RED.hex }).geometry, RED.rgb)).toBeGreaterThan(8);
  // Newspaper boxes: so many side by side, each with the paper's name.
  const boxes = (count: number) => make('geo:newsbox', { kind: 'rack', count, text: 'POST', textColor: RED.hex }).geometry;
  expect(span(boxes(4), 0)[1] - span(boxes(4), 0)[0]).toBeCloseTo(4 * 0.46 + 3 * 0.03, 9);
  expect(painted(boxes(4), RED.rgb)).toBe(2 * painted(boxes(2), RED.rgb));
  expect(painted(make('geo:newsbox', { text: '', textColor: RED.hex }).geometry, RED.rgb)).toBe(0);
});

test('rails: a lane with tracks or a cable in it, and the cars that run on them', () => {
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

  // In a road: a lane of traffic of the kind `tracks` or `cable` has two rails, a cable line a slot between them.
  const rails = (props: Record<string, unknown>) => {
    const mesh = make('geo:road', { length: 30, railColor: RED.hex, ...props }).geometry;
    return [...new Set(mesh.positions.filter((_, i) => i % 3 === 2 && mesh.colors[i - 2] === 1 && mesh.colors[i - 1] === 0 && mesh.colors[i] === 0).map(z => +z.toFixed(3)))].sort((a, b) => a - b);
  };
  expect(rails({})).toEqual([]);
  // Lanes 3.3 wide either side of the middle: rails 1.07 apart about 1.65, each 0.07 wide.
  expect(rails({ kind: 'cable' })).toEqual([-2.22, -2.15, -1.15, -1.08, 1.08, 1.15, 2.15, 2.22]);
  expect(rails({ section: ['drive tracks'] })).toEqual([-0.753, -0.682, 0.682, 0.753]);
  expect(roadTraffic({ kind: 'streetcar' }, '/geo/r').lanes.map(lane => `${lane.type} ${lane.kind} ${lane.way}`)).toEqual([
    'parking parallel -1', 'drive plain -1', 'drive tracks -1', 'drive tracks 1', 'drive plain 1', 'parking parallel 1']);

  // In a junction the rails run on from each way in to the middle: steel from one side of it to the other.
  const colours = (mesh: Made) => new Set(Array.from({ length: mesh.colors.length / 3 }, (_, i) => mesh.colors.slice(i * 3, i * 3 + 3).join()));
  const plain = colours(make('geo:road', {}).geometry), steel = [...colours(make('geo:road', { section: ['drive tracks'] }).geometry)].filter(colour => !plain.has(colour));
  expect(steel.length).toBeGreaterThanOrEqual(2);
  const middle = (props: Record<string, unknown>) => drawn(junctionOf(props, '/geo/j'))[0].geometry;
  const railed = (mesh: Made, axis: number) => mesh.positions.filter((_, i) => i % 3 === axis && steel.includes(mesh.colors.slice(i - axis, i - axis + 3).join()));
  expect(railed(middle({}), 0)).toHaveLength(0);
  // A streetcar street is 18 wide with sidewalks of 4: its junction with itself reaches 13 each way.
  const crossed = middle({ street: 'streetcar' });
  expect([Math.min(...railed(crossed, 0)), Math.max(...railed(crossed, 0)), Math.min(...railed(crossed, 2)), Math.max(...railed(crossed, 2))]).toEqual([-13, 13, -13, 13]);
  // Only where there is a way in: at a tee with no street to the north, the rails of the one that ends stop at the middle.
  const tee = middle({ street: 'residential', cross: 'streetcar', kind: 'tee' });
  expect(Math.min(...railed(tee, 2))).toBeCloseTo(0, 9);
  expect(Math.max(...railed(tee, 2))).toBeGreaterThan(8);

  // On a street: a lane with rails has the cars that run on rails and nothing else; the other lanes have traffic.
  const moving = (kind: string) => {
    const all = drawn(streetOf({ kind, length: 300, cars: 0, traffic: 1 }, '/geo/s')), bare = drawn(streetOf({ kind, length: 300, cars: 0, traffic: 0 }, '/geo/s'));
    return all.slice(bare.length).flatMap(one => Array.from({ length: one.matrices.length / 16 }, (_, i) => ({ long: span(one.geometry, 0)[1] * 2, way: one.matrices[i * 16], z: +one.matrices[i * 16 + 14].toFixed(2), geometry: one.geometry })));
  };
  const cable = moving('cable');
  expect(cable.length).toBeGreaterThan(4);
  expect(cable.every(one => one.long > 8 && Math.abs(one.z) === 1.65 && one.way === Math.sign(one.z))).toBe(true);
  expect(cable[0].geometry).toEqual(make('geo:tram', { kind: 'cablecar' }).geometry);
  const mixed = moving('streetcar');
  expect(mixed.filter(one => Math.abs(one.z) === 1.65).every(one => one.long > 13.9)).toBe(true);
  expect(mixed.filter(one => Math.abs(one.z) === 4.95).every(one => one.long < 7.2)).toBe(true);
  expect(mixed.filter(one => Math.abs(one.z) === 1.65).length).toBeGreaterThan(3);
  expect(mixed.filter(one => Math.abs(one.z) === 4.95).length).toBeGreaterThan(20);
});

const quads = (mesh: Made) => mesh.indices.length / 6;
/** How many corners of a mesh are of one colour, given as it was set. */
const painted = (mesh: Made, [r, g, b]: number[]) => mesh.colors.filter((c, i) => i % 3 === 0 && c === r && mesh.colors[i + 1] === g && mesh.colors[i + 2] === b).length;
const RED = { hex: '#ff0000', rgb: [1, 0, 0] }, GREEN = { hex: '#00ff00', rgb: [0, 1, 0] }, BLUE = { hex: '#0000ff', rgb: [0, 0, 1] };

test('a painted line is its stripes, whole or dashed, in any paint, and keeps its width round a corner', () => {
  expect(Object.keys(lineKinds)).toEqual(['solid', 'dashed', 'dotted', 'double', 'solid-dashed', 'dashed-solid', 'double-dashed', 'wide']);
  const line = (props: Record<string, unknown> = {}) => make('geo:line', props).geometry;
  // 24 long: one stripe; three dashes of 3 with 6 between; and so on for each kind.
  expect(Object.keys(lineKinds).map(kind => quads(line({ kind })))).toEqual([1, 3, 13, 2, 4, 4, 6, 1]);
  expect([span(line(), 0), span(line(), 2)]).toEqual([[-12, 12], [-0.06, 0.06]]);
  expect(span(line({ kind: 'wide' }), 2)).toEqual([-0.12, 0.12]);
  // Two stripes lie a stripe's width apart; the dashes of a solid-dashed line are on the right, toward +z.
  expect(span(line({ kind: 'double' }), 2).map(z => +z.toFixed(6))).toEqual([-0.18, 0.18]);
  const mixed = line({ kind: 'solid-dashed' }), dashes = mixed.positions.filter((x, i) => i % 3 === 0 && mixed.positions[i + 2] > 0);
  expect([Math.min(...dashes), Math.max(...dashes)]).toEqual([-9, 12]);
  expect(quads(line({ kind: 'dashed', dash: 1, gap: 1 }))).toBe(12);
  // Paint by name or any colour.
  const yellow = line({ color: 'yellow' }).colors, own = line({ color: RED.hex }).colors;
  expect(yellow[0]).toBeGreaterThan(yellow[2] * 3);
  expect(own.slice(0, 3)).toEqual(RED.rgb);
  // Along a path: the corner is mitred, so the stripe is as wide after it as before; a path that closes goes all round.
  const bent = line({ width: 0.2, path: [[0, 0], [10, 0], [10, 10]] }), corners: string[] = [];
  for (let i = 0; i < bent.positions.length; i += 3) corners.push(`${+bent.positions[i].toFixed(6)},${+bent.positions[i + 2].toFixed(6)}`);
  expect(corners).toEqual(expect.arrayContaining(['10.1,-0.1', '9.9,0.1', '0,-0.1', '0,0.1', '10.1,10', '9.9,10']));
  expect(quads(line({ path: [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]] }))).toBe(4);
  expect(quads(line({ kind: 'dashed', dash: 1, gap: 1, path: [[0, 0], [4, 0], [4, 4]] }))).toBe(4);
  expect(refused('node /geo/l geo:line\nset kind wavy')).toContain('kind must be one of solid, dashed, dotted, double');
  expect(refused('node /geo/l geo:line\nset color pink')).toContain('color must be a paint (white, yellow, green, red, blue, black) or a colour such as "#a0522d"');
  expect(refused('node /geo/l geo:line\nset path [[0, 0]]')).toContain('path must be a list of 2 to 512 places, each [x, z]');
});

test('a marking is drawn in its box for traffic along +x, and a word is written in strokes', () => {
  const marking = (props: Record<string, unknown> = {}) => make('geo:marking', props).geometry;
  for (const [name, kind] of Object.entries(markingKinds)) {
    const mesh = marking({ kind: name }), { length, width } = kind.numbers;
    // Each lies within its length and width, flat, just above the road.
    expect([name, span(mesh, 0)[0] >= -length / 2 - 0.08, span(mesh, 0)[1] <= length / 2 + 0.08]).toEqual([name, true, true]);
    expect([name, span(mesh, 2)[0] >= -width / 2 - 0.08, span(mesh, 2)[1] <= width / 2 + 0.08]).toEqual([name, true, true]);
    expect(new Set(ys(mesh)).size).toBe(1);
    expect(ys(mesh)[0]).toBeCloseTo(0.012, 9);
  }
  // An arrow points along +x: its head, the widest part, is ahead of its foot. A left arrow's head is to the left, toward -z.
  const arrow = marking(), wide = arrow.positions.filter((_, i) => i % 3 === 0 && Math.abs(arrow.positions[i + 2]) > 0.3);
  expect(Math.min(...wide)).toBeGreaterThan(0);
  expect(span(marking({ kind: 'left' }), 2)[0]).toBeCloseTo(-0.65, 9);
  expect(span(marking({ kind: 'right' }), 2)[1]).toBeCloseTo(0.65, 9);
  // A crossing has a bar every so far across its width; a longer hatch has more bars.
  expect(quads(marking({ kind: 'zebra', width: 9 }))).toBe(10);
  expect(quads(marking({ kind: 'zebra', width: 4.5 }))).toBe(5);
  expect(quads(marking({ kind: 'hatch', length: 24 }))).toBeGreaterThan(quads(marking({ kind: 'hatch' })));
  // Words: each letter a few strokes, each word a row; letters it has not got are left as gaps.
  expect(lettering('STOP').wide).toBe(4 * 4 + 3 * 1.5);
  expect(lettering('I').strokes).toEqual([[[0, 0], [0, 6]]]);
  expect(lettering('a?b').strokes).toHaveLength(lettering('AB').strokes.length);
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-') expect([letter, lettering(letter).strokes.length > 0]).toEqual([letter, true]);
  const stop = marking({ kind: 'word' }), two = marking({ kind: 'word', text: 'BUS ONLY', length: 5 });
  expect(quads(two)).toBeGreaterThan(quads(stop));
  // The rows fill the length; a sharp corner of a letter may run a little past it.
  expect(span(two, 0)[0]).toBeCloseTo(-2.5, 9);
  expect(Math.abs(span(two, 0)[1] - 2.5)).toBeLessThan(0.1);
  // Only a word takes text.
  expect(marking({ text: 'HELLO' })).toEqual(arrow);
  expect(refused('node /geo/m geo:marking\nset kind word\nset text "' + 'A'.repeat(41) + '"')).toContain('text must be a word or a few, up to 40 letters');
  expect(refused('node /geo/m geo:marking\nset kind star')).toContain('kind must be one of arrow, left, right');
});

test('a road is its lanes: each kind a section, the lines between lanes following from them', () => {
  const road = (props: Record<string, unknown> = {}) => make('geo:road', { centreColor: RED.hex, lineColor: GREEN.hex, bikeColor: BLUE.hex, busColor: BLUE.hex, ...props }).geometry;
  expect(Object.keys(roadKinds)).toEqual(['two-way', 'one-way', 'four-lane', 'turn-lane', 'country', 'bike-lanes', 'green-lanes', 'protected', 'transit', 'boulevard', 'cable', 'streetcar']);
  // As wide as its lanes come to.
  expect(Object.keys(roadKinds).map(kind => +roadWidth({ kind }, '/geo/r').toFixed(2))).toEqual([11, 11.4, 13.2, 14.7, 9.4, 14.6, 11.6, 16.8, 18.4, 21, 11.4, 18]);
  for (const kind of Object.keys(roadKinds)) expect(span(road({ kind }), 2).map(z => +z.toFixed(2))).toEqual([-roadWidth({ kind }, '/geo/r') / 2, roadWidth({ kind }, '/geo/r') / 2].map(z => +z.toFixed(2)));
  // Yellow between opposite ways, white between lanes that go the same way: a one-way road has no yellow.
  expect(painted(road({ kind: 'four-lane' }), RED.rgb)).toBe(8);
  expect(painted(road({ kind: 'four-lane', centre: 'none' }), RED.rgb)).toBe(0);
  expect(painted(road({ kind: 'four-lane', centre: 'solid' }), RED.rgb)).toBe(4);
  expect(painted(road({ kind: 'one-way' }), RED.rgb)).toBe(0);
  expect(painted(road({ kind: 'one-way' }), GREEN.rgb)).toBeGreaterThan(20);
  expect(painted(road({ section: ['drive', 'drive'] }), RED.rgb)).toBe(8);
  expect(painted(road({ section: ['drive', 'drive'], ways: 'one' }), RED.rgb)).toBe(0);
  expect(painted(road({ section: ['drive back', 'drive back'] }), RED.rgb)).toBe(0);
  // A line named between two lanes is painted in place of the one they call for; one named at an edge runs along it.
  expect(painted(road({ section: ['drive', 'white dashed', 'drive'] }), RED.rgb)).toBe(0);
  expect(painted(road({ section: ['drive', 'none', 'drive'], symbols: 0 }), GREEN.rgb)).toBe(0);
  expect(painted(road({ section: ['drive', 'yellow solid-dashed', 'drive'] }), RED.rgb)).toBe(4 + 4 * 5);
  expect(painted(road({ section: ['white solid', 'drive', 'none', 'drive', 'white solid'] }), GREEN.rgb)).toBe(8);
  expect(painted(road({ section: [{ type: 'drive' }, { line: 'double', color: 'blue' }, { type: 'drive', way: 'forward', width: 4 }] }), RED.rgb)).toBe(0);
  expect(roadWidth({ section: [{ type: 'drive' }, { type: 'drive', way: 'forward', width: 4 }] }, '/geo/r')).toBeCloseTo(7.3, 9);
  // A turning lane has a solid and a dashed yellow line each side, the dashes on its own side.
  const turn = road({ kind: 'turn-lane', symbols: 0 }), dashedAt = new Set<number>();
  for (let i = 0; i < turn.positions.length; i += 12) {
    const yellow = turn.colors[i] === 1 && turn.colors[i + 1] === 0, long = Math.abs(turn.positions[i + 3] - turn.positions[i]) > 30;
    if (yellow && !long) dashedAt.add(+((turn.positions[i + 2] + turn.positions[i + 8]) / 2).toFixed(2));
  }
  expect([...dashedAt].sort()).toEqual([-1.53, 1.53]);
  // Bike lanes and bus lanes: painted all over where asked, with a low curb or posts beside them.
  expect(painted(road({ kind: 'green-lanes', symbols: 0 }), BLUE.rgb)).toBe(8);
  expect(painted(road({ kind: 'bike-lanes', symbols: 0 }), BLUE.rgb)).toBe(0);
  expect(painted(road({ kind: 'transit', symbols: 0 }), BLUE.rgb)).toBe(8);
  expect(Math.max(...ys(road({ kind: 'green-lanes' })))).toBeCloseTo(0.85, 9);
  expect(Math.max(...ys(road({ kind: 'protected' })))).toBeCloseTo(0.14, 9);
  expect(Math.max(...ys(road({ kind: 'boulevard' })))).toBeCloseTo(0.144, 9);
  expect(Math.max(...ys(road({ kind: 'bike-lanes' })))).toBeLessThan(0.02);
  // Bicycles are painted along a bike lane every so far; none with symbols 0.
  expect(quads(road({ kind: 'bike-lanes' }))).toBeGreaterThan(quads(road({ kind: 'bike-lanes', symbols: 0 })) + 100);
  expect(quads(road({ kind: 'bike-lanes', length: 100, symbols: 15 }))).toBeGreaterThan(quads(road({ kind: 'bike-lanes', length: 100 })) + 200);
  // A width set as well is made up by the lanes of traffic.
  expect(span(road({ kind: 'bike-lanes', width: 16 }), 2)).toEqual([-8, 8]);
  expect(refused('node /geo/r geo:road\nset kind bike-lanes\nset width 10')).toContain('width must leave each lane of traffic 2 wide: the other lanes of the section take 8');
  // Stop lines lie across the lanes that come to that end: with traffic on the right, the left half of the start.
  const stopped = road({ kind: 'four-lane', stops: 'start', lineColor: '#010203' }), plain = road({ kind: 'four-lane', lineColor: '#010203' });
  expect(span(plain, 0)).toEqual(span(stopped, 0));
  expect(stopped.positions.slice(-12).filter((_, i) => i % 3 === 0).sort((a, b) => a - b)).toEqual([-19.2, -19.2, -18.8, -18.8]);
  const bar = stopped.positions.slice(-12).filter((_, i) => i % 3 === 2);
  expect([Math.min(...bar), Math.max(...bar)].map(z => +z.toFixed(2))).toEqual([-6.35, -0.25]);
  const kept = road({ kind: 'four-lane', stops: 'start', traffic: 'left' }).positions.slice(-12).filter((_, i) => i % 3 === 2);
  expect(Math.min(...kept)).toBeCloseTo(0.25, 9);
  // A crossing of each kind: bars, bars between two lines, or the two lines alone.
  expect(['zebra', 'ladder', 'lines'].map(crossing => painted(road({ crosswalks: 'end', crossing, crossingColor: '#00ffff' }), [0, 1, 1]) / 4)).toEqual([12, 14, 2]);
  expect(refused('node /geo/r geo:road\nset kind motorway')).toContain('kind must be one of two-way, one-way, four-lane');
  expect(refused('node /geo/r geo:road\nset section ["tram"]')).toContain('section 1: must start with a lane (drive, parking, bike, bus, turn, buffer, median, shoulder) or the paint of a line');
  expect(refused('node /geo/r geo:road\nset section ["drive", "bike purple"]')).toContain('section 2: "purple" is not a width from 0.2 to 30, a direction (forward, back, both) or a kind of bike lane (painted, green)');
  expect(refused('node /geo/r geo:road\nset section ["drive", "yellow wavy", "drive"]')).toContain('section 2: "wavy" is not a kind of line');
  expect(refused('node /geo/r geo:road\nset section ["drive", "yellow", "white", "drive"]')).toContain('section 3: two lines side by side');
  expect(refused('node /geo/r geo:road\nset section ["yellow double"]')).toContain('section must have a lane in it');
  expect(refused('node /geo/r geo:road\nset section {"a": 1}')).toContain('section must be a list of up to 40 lanes');
  expect(Object.keys(laneTypes)).toEqual(['drive', 'parking', 'bike', 'bus', 'turn', 'buffer', 'median', 'shoulder']);
});

test('covers and wear: iron in the road and the marks of age, the same for the same seed', () => {
  const road = (props: Record<string, unknown> = {}) => make('geo:road', { length: 100, ...props }).geometry;
  const bare = road(), iron = road({ covers: 20, drains: 25 }), old = road({ wear: 0.6 });
  expect(quads(iron)).toBeGreaterThan(quads(bare) + 300);
  expect(quads(old)).toBeGreaterThan(quads(bare) + 50);
  expect(quads(road({ wear: 1 }))).toBeGreaterThan(quads(old));
  // All of it lies flat on the road, inside its edges, and under nothing it should be over.
  for (const mesh of [iron, old]) {
    sound(mesh);
    expect(Math.max(...ys(mesh))).toBeLessThan(0.025);
    expect([span(mesh, 0), span(mesh, 2)]).toEqual([[-50, 50], [-5.5, 5.5]]);
  }
  expect(road({ wear: 0.6, covers: 20 })).toEqual(road({ wear: 0.6, covers: 20 }));
  expect(road({ wear: 0.6, seed: 2 }).positions).not.toEqual(old.positions);
  // One at a time: a manhole is round and as wide as it says; a grate has the bars it is given.
  const cover = (props: Record<string, unknown> = {}) => make('geo:cover', props).geometry, hole = cover();
  expect(Object.keys(coverKinds)).toEqual(['manhole', 'drain', 'utility', 'valve', 'vault']);
  for (let i = 0; i < hole.positions.length; i += 3) expect(Math.hypot(hole.positions[i], hole.positions[i + 2])).toBeLessThanOrEqual(0.34 + 1e-9);
  expect(span(cover({ width: 1 }), 2).map(z => +z.toFixed(6))).toEqual([-0.5, 0.5]);
  expect(quads(cover({ kind: 'drain', bars: 12 }))).toBe(quads(cover({ kind: 'drain' })) + 4);
  expect([span(cover({ kind: 'vault' }), 0), span(cover({ kind: 'vault' }), 2)]).toEqual([[-0.75, 0.75], [-0.4, 0.4]]);
  // Wear of each kind, of the size it is given, another shape for another seed.
  expect(Object.keys(patchKinds)).toEqual(['patch', 'trench', 'crack', 'pothole', 'stain']);
  for (const kind of Object.keys(patchKinds)) {
    const mesh = make('geo:patch', { kind }).geometry, { length, width } = patchKinds[kind].numbers;
    expect([kind, span(mesh, 0)[0] >= -length / 2 - 0.3, span(mesh, 0)[1] <= length / 2 + 0.3, span(mesh, 2)[0] >= -width / 2 - 0.3, span(mesh, 2)[1] <= width / 2 + 0.3]).toEqual([kind, true, true, true, true]);
    expect(make('geo:patch', { kind, seed: 3 }).geometry.positions).not.toEqual(mesh.positions);
    // Every part of it faces up.
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => mesh.positions.slice(mesh.indices[i + k] * 3, mesh.indices[i + k] * 3 + 3));
      expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThanOrEqual(-1e-12);
    }
  }
});

test('a sidewalk is paved as asked, and its curb is painted where a zone lies', () => {
  const walk = (props: Record<string, unknown> = {}) => make('geo:sidewalk', { length: 12, ...props }).geometry;
  expect(Object.keys(pavingKinds)).toEqual(['slabs', 'scored', 'plain', 'tinted', 'brick', 'herringbone', 'basket', 'flags', 'setts', 'checker']);
  const pieces = Object.fromEntries(Object.keys(pavingKinds).map(paving => [paving, quads(walk({ paving }))]));
  for (const paving of Object.keys(pavingKinds)) {
    const mesh = walk({ paving });
    sound(mesh);
    // Whatever the paving, the walk is the same size, and nothing of it is outside.
    expect([paving, span(mesh, 0), span(mesh, 2), Math.max(...ys(mesh))]).toEqual([paving, [-6, 6], [-0.45, 3], 0.15]);
  }
  expect(pieces.plain).toBeLessThan(pieces.slabs);
  expect(pieces.slabs).toBeLessThan(pieces.scored);
  expect(pieces.scored).toBeLessThan(pieces.flags);
  expect(pieces.flags).toBeLessThan(pieces.brick);
  // Bricks 0.22 by 0.11 on 12 by 2.85: about 1,400 of them, in a zigzag as many as in rows.
  expect(pieces.brick).toBeGreaterThan(1300);
  expect(pieces.brick).toBeLessThan(1600);
  expect(Math.abs(pieces.herringbone - pieces.brick)).toBeLessThan(200);
  expect(Math.abs(pieces.basket - pieces.brick)).toBeLessThan(200);
  // Larger pieces, fewer of them; and a long walk of small pieces is given larger ones.
  expect(quads(walk({ paving: 'brick', slab: 0.44 }))).toBeLessThan(pieces.brick / 3);
  expect(quads(make('geo:sidewalk', { paving: 'setts', length: 400, width: 8 }).geometry)).toBeLessThan(pavingMost * 1.2);
  // A paving comes with its colours: brick is red, lampblack concrete dark; a colour that is set is used.
  const top = (mesh: Made) => { const at = mesh.positions.findIndex((y, i) => i % 3 === 1 && y === 0.15 && mesh.positions[i + 1] > 1); return mesh.colors.slice(at - 1, at + 2); };
  expect(top(walk({ paving: 'brick' }))[0]).toBeGreaterThan(top(walk({ paving: 'brick' }))[2] * 2);
  expect(top(walk({ paving: 'tinted' }))[1]).toBeLessThan(top(walk())[1] / 2);
  const blue = top(walk({ paving: 'brick', color: BLUE.hex }));
  expect(blue[2]).toBeGreaterThan(blue[0] + 0.5);
  // Two colours by turns.
  const checker = walk({ paving: 'checker' }), tones = new Set<number>();
  for (let i = 1; i < checker.positions.length; i += 3) if (checker.positions[i] === 0.15 && checker.positions[i + 1] > 0.5) tones.add(Math.round(checker.colors[i] * 4));
  expect(tones.size).toBe(2);
  // A zone is a length of curb in a paint: red from -4 to 2, and none of it outside.
  const red = (mesh: Made) => mesh.positions.filter((_, i) => i % 3 === 0 && mesh.colors[i] > mesh.colors[i + 2] * 5 && mesh.colors[i] > 0.3);
  const zoned = red(walk({ zones: [[-4, 2, 'red'], [3, 5, BLUE.hex]] }));
  expect([Math.min(...zoned), Math.max(...zoned)]).toEqual([-4, 2]);
  expect(red(walk())).toHaveLength(0);
  expect(painted(walk({ zones: [[3, 5, BLUE.hex]] }), BLUE.rgb)).toBeGreaterThan(8);
  expect(red(make('geo:curb', { paint: 'red' }).geometry).length).toBeGreaterThan(8);
  expect(refused('node /geo/w geo:sidewalk\nset zones [[2, 1, "red"]]')).toContain('zones must be a list of painted lengths of curb, each [from, to, paint]');
  expect(refused('node /geo/w geo:sidewalk\nset zones [[1, 2, "pink"]]')).toContain('zones: paint must be a paint');
  expect(refused('node /geo/w geo:sidewalk\nset paving cobbles')).toContain('paving must be one of slabs, scored, plain, tinted, brick');
  expect(refused('node /geo/c geo:curb\nset paint purple')).toContain('paint must be one of none, red, yellow, white, green, blue');
});

test('a street takes any road, and its lights are places for lights of the scene', () => {
  // The sidewalks stand at the edges of whatever road it is given.
  const wide = streetOf({ kind: 'residential', road: { kind: 'boulevard' } }, '/geo/s') as { geometry: Merge };
  expect(span(wide.geometry.geometries[0] as Made, 2)).toEqual([-13.5, 13.5]);
  const own = streetOf({ kind: 'residential', road: { section: ['bike green', 'drive', 'drive', 'bike green'] } }, '/geo/s') as { geometry: Merge };
  expect(span(own.geometry.geometries[0] as Made, 2).map(z => +z.toFixed(6))).toEqual([-7.9, 7.9]);
  for (const kind of ['bikeway', 'transit']) {
    const built = streetOf({ kind, length: 90 }, '/geo/s') as { geometry: Merge; lamps: Places };
    sound(built.geometry.geometries[0] as Made);
    expect(span(built.geometry.geometries[0] as Made, 2)[1]).toBeCloseTo(roadWidth(streetKinds[kind].road!, '/geo/s') / 2 + (streetKinds[kind].walk!.width as number), 9);
    expect(built.lamps.points.length).toBeGreaterThan(5);
  }
  // Each light has the colour of its lantern; a signal's is its own colour, and fainter.
  const main = streetOf({ kind: 'main', length: 90 }, '/geo/s') as { lamps: Places };
  expect(main.lamps.points.every(light => light.color!.length === 3 && Math.max(...light.color!) <= 1 && Math.max(...light.color!) > 0.5)).toBe(true);
  expect(main.lamps.points.filter(light => light.intensity !== undefined)).toHaveLength(2 * 3 + 2);
  // In a scene, one light given the street's lamps shines at every one of them.
  const lit = build('node /geo/s geo:street\nset kind main\nset length 90\nadd geo\nname street\nconnect /geo/s/geometry /obj/street/geometry\nadd light\nname lights\nlight point\nlight intensity 60\nconnect /geo/s/lamps /obj/lights/points');
  const lights = lit.objects.find(object => object.path === '/obj/lights') as unknown as { lightInstances: { intensity: number; color: number[] }[] };
  expect(lights.lightInstances).toHaveLength(main.lamps.points.length);
  expect(new Set(lights.lightInstances.map(light => light.intensity))).toEqual(new Set([60, 1.5]));
});

const drawn = (built: { geometry: unknown }): Instances[] => (built.geometry as { geometries: Instances[] }).geometries;
const weight = (built: { geometry: unknown }): number => drawn(built).reduce((sum, one) => sum + one.geometry.indices.length / 3, 0);

test('a junction is its ways in: a corner between two, a sidewalk across from one that ends, and a street on each', () => {
  expect(Object.keys(junctionKinds)).toEqual(['cross', 'tee', 'bend']);
  // The line beside a line keeps its distance round a corner.
  expect(aside([[0, 0], [4, 0], [4, 4]], 1)).toEqual([[0, 1], [3, 1], [3, 4]]);
  // Alone, it is the square where two streets with their sidewalks would overlap, and no more.
  const sizes: number[] = [];
  for (const kind of Object.keys(junctionKinds)) {
    const alone = junctionOf({ kind }, '/geo/j'), [middle] = drawn(alone);
    expect(drawn(alone)).toHaveLength(1);
    sound(middle.geometry);
    expect([span(middle.geometry, 0), span(middle.geometry, 2)]).toEqual([[-8.5, 8.5], [-8.5, 8.5]]);
    expect(Math.max(...ys(middle.geometry))).toBeLessThan(0.16);
    sizes.push(middle.geometry.indices.length);
  }
  // Fewer ways in, fewer rounded corners and crossings.
  expect(sizes[0]).toBeGreaterThan(sizes[1]);
  expect(sizes[1]).toBeGreaterThan(sizes[2]);
  // With a length, one street along x and one along z, each drawn on every way in of its own.
  const places = (built: { geometry: unknown }) => drawn(built).slice(0, 3).map(one => one.matrices.length / 16);
  expect(places(junctionOf({ length: 20 }, '/geo/j'))).toEqual([1, 2, 2]);
  expect(places(junctionOf({ kind: 'tee', length: 20 }, '/geo/j'))).toEqual([1, 2, 1]);
  expect(drawn(junctionOf({ arms: ['north'], length: 20 }, '/geo/j')).slice(0, 2).map(one => one.matrices.length / 16)).toEqual([1, 1]);
  // Each way in starts at the junction's edge and runs outward: an east street lies wholly beyond x = 8.5.
  const cross = junctionOf({ length: 20 }, '/geo/j'), [, east] = drawn(cross);
  const xs = [0, 16].map(from => { const [x0, x1] = span(east.geometry, 0), m = east.matrices.slice(from, from + 16); return [m[0] * x0 + m[12], m[0] * x1 + m[12]].sort((a, b) => a - b); });
  expect(xs).toEqual([[8.5, 28.5], [-28.5, -8.5]]);
  expect(cross.trees.points.every(tree => Math.max(Math.abs(tree.position[0]), Math.abs(tree.position[2])) > 8.5)).toBe(true);
  expect(cross.trees.points.length % 4).toBe(0);
  // Streets that come to a junction paint no crossings of their own: the junction does.
  expect(weight(cross)).toBeLessThan(weight(junctionOf({ length: 20, crossing: 'ladder' }, '/geo/j')));
  expect(drawn(junctionOf({ length: 20, crossing: 'none' }, '/geo/j'))[1].geometry.indices).toEqual(east.geometry.indices);

  // Stop signs: one on each way in. Signals: one on each, lit green along x and red along z, with a light at each.
  const plain = junctionOf({ street: 'main', cross: 'residential', length: 30 }, '/geo/j');
  const stops = junctionOf({ street: 'main', cross: 'residential', length: 30, control: 'stop' }, '/geo/j'), signals = junctionOf({ street: 'main', cross: 'residential', length: 30, control: 'signals' }, '/geo/j');
  expect(drawn(stops).length - drawn(plain).length).toBe(1);
  expect(drawn(stops).at(-1)!.matrices).toHaveLength(4 * 16);
  expect(drawn(signals).slice(-2).map(one => one.matrices.length / 16)).toEqual([2, 2]);
  const lights = signals.lamps.points.filter(light => !plain.lamps.points.some(other => other.position.join() === light.position.join()));
  expect(lights).toHaveLength(signals.lamps.points.length - plain.lamps.points.length);
  expect(lights.length).toBeGreaterThanOrEqual(4);
  expect(new Set(lights.map(light => (light.color![1] > light.color![0] ? 'green' : 'red')))).toEqual(new Set(['green', 'red']));
  // A stop sign stands on the corner to the right of those who arrive, facing them: from the east, the south and so on.
  const post = drawn(stops).at(-1)!.matrices;
  const stands = [0, 1, 2, 3].map(i => [Math.sign(post[i * 16 + 12]), Math.sign(post[i * 16 + 14]), +post[i * 16 + 13].toFixed(2)]);
  expect(stands).toEqual([[1, -1, 0.15], [-1, 1, 0.15], [1, 1, 0.15], [-1, -1, 0.15]]);

  // A street with no sidewalk meets one that has them: its mouth is asphalt, and the sidewalk goes on across from it.
  const mouth = junctionOf({ kind: 'tee', street: 'main', cross: 'alley' }, '/geo/j'), [ground] = drawn(mouth);
  sound(ground.geometry);
  expect(span(ground.geometry, 2)).toEqual([-11.5, 11.5]);
  expect(span(ground.geometry, 0)[1]).toBeCloseTo(roadWidth(streetKinds.alley.road!, '/geo/j') / 2, 9);
  expect(Math.max(...ys(ground.geometry))).toBeGreaterThan(0.14);
  sound(drawn(junctionOf({ street: 'alley', cross: 'main', length: 12, control: 'signals' }, '/geo/j'))[0].geometry);
  for (const street of Object.keys(streetKinds)) for (const other of ['residential', 'alley']) expect(weight(junctionOf({ street, cross: other, length: 12, control: 'stop' }, '/geo/j'))).toBeGreaterThan(200);

  // From far off, only the ground and what stands tall.
  const far = junctionOf({ street: 'main', length: 30, far: 80 }, '/geo/j').geometry as { kind: string; levels: { distance: number; geometry: { geometries: Instances[] } }[] };
  expect([far.kind, far.levels.map(level => level.distance)]).toEqual(['lod', [0, 80]]);
  expect(far.levels[1].geometry.geometries.length).toBeLessThan(far.levels[0].geometry.geometries.length);

  expect(() => junctionOf({ arms: ['east', 'east'] }, '/geo/j')).toThrow();
  expect(refused('node /geo/j geo:junction\nset arms ["up"]')).toBe(`/geo/j: arms must be a list of ways in, each once: ${armNames.join(', ')}`);
  expect(refused('node /geo/j geo:junction\nset length 1')).toBe('/geo/j: length must be 0, or 2 or more');
  expect(refused('node /geo/j geo:junction\nset street lane')).toBe(`/geo/j: street must be a kind of street: ${Object.keys(streetKinds).join(', ')}`);
  expect(refused('node /geo/j geo:junction\nset control lights')).toBe('/geo/j: control must be one of none, stop, signals');
});

test('a grid is blocks of streets: a few things made, drawn at every block, with lots that face their streets', () => {
  const small = gridOf({ cars: 0, traffic: 0 }, '/geo/g'), large = gridOf({ columns: 6, rows: 6, cars: 0, traffic: 0 }, '/geo/g');
  // Open at its edges, every junction is the same crossroads: one mesh, at every place two streets meet.
  expect(drawn(small)[1].matrices).toHaveLength(9 * 16);
  expect(drawn(large)[1].matrices).toHaveLength(49 * 16);
  // A larger grid is made as little as a small one. It is only drawn more.
  expect(weight(large)).toBe(weight(small));
  expect(drawn(large).map(one => one.matrices.length / 16)).toEqual([36, 49, 98, 98, 196, 98, 98, 49, 49, 49, 49, 49, 49]);
  for (const one of drawn(small)) sound(one.geometry);
  // Closed, a street stops at the outermost junctions: bends at the corners of the grid, and tees along its sides.
  const closed = drawn(gridOf({ edges: 'closed' }, '/geo/g'));
  expect(closed.slice(1, 10).map(one => one.matrices.length / 16)).toEqual(Array(9).fill(1));
  expect(closed[10].matrices).toHaveLength(12 * 16);
  // The blocks, and the lots round the edge of each: every lot faces away from the middle of its block, to its street.
  expect(small.blocks.points.map(block => block.position)).toEqual([[-50, 0.15, -30], [-50, 0.15, 30], [50, 0.15, -30], [50, 0.15, 30]]);
  const blockOf = (lot: Places['points'][number]) => small.blocks.points.reduce((near, each) => (Math.hypot(each.position[0] - lot.position[0], each.position[2] - lot.position[2]) < Math.hypot(near.position[0] - lot.position[0], near.position[2] - lot.position[2]) ? each : near));
  // A block is 83 by 43 inside its sidewalks. Lots 20 deep at its two ends face the cross streets; between them five face each street along x.
  expect(small.lots.points).toHaveLength(4 * 2 * (5 + 5));
  const ground = (lot: Places['points'][number]) => {
    const [width, deep] = lot.lot!, [sx, , sz] = lot.side!, half = sz ? [width / 2, deep / 2] : [deep / 2, width / 2];
    expect(Math.abs(sx) + Math.abs(sz)).toBe(1);
    return [lot.position[0] - half[0], lot.position[2] - half[1], lot.position[0] + half[0], lot.position[2] + half[1]];
  };
  for (const lot of small.lots.points) {
    const block = blockOf(lot), [x0, z0, x1, z1] = ground(lot), from = [lot.position[0] - block.position[0], lot.position[2] - block.position[2]];
    // Its front is on the edge of its block, at the back of the sidewalk, and it lies within the block.
    expect(lot.side![0] ? lot.side![0] * (from[0] + lot.side![0] * 10) : lot.side![2] * (from[1] + lot.side![2] * 10)).toBeCloseTo(lot.side![0] ? 41.5 : 21.5, 9);
    expect([x0 - block.position[0], x1 - block.position[0]].every(x => Math.abs(x) <= 41.5 + 1e-9) && [z0 - block.position[2], z1 - block.position[2]].every(z => Math.abs(z) <= 21.5 + 1e-9)).toBe(true);
    expect(lot.lot).toEqual([8.6, 20]);
  }
  // No two lots share ground.
  const first = small.lots.points.filter(lot => blockOf(lot) === small.blocks.points[0]).map(ground);
  for (const a of first) for (const b of first) if (a !== b) expect(Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1e-9 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1e-9).toBe(false);
  // `fronts along`: only the streets along x have lots, the whole length of the block.
  const along = gridOf({ fronts: 'along' }, '/geo/g');
  expect(along.lots.points).toHaveLength(4 * 2 * 10);
  expect(along.lots.points.every(lot => lot.side![0] === 0 && lot.lot![0] === 8.3 && lot.lot![1] === 20)).toBe(true);
  const wide = gridOf({ lot: 20, lotDepth: 500, fronts: 'along' }, '/geo/g');
  expect(wide.lots.points).toHaveLength(4 * 2 * 4);
  expect(new Set(wide.lots.points.map(lot => +Math.abs(lot.position[2]).toFixed(6)))).toEqual(new Set([30 - 21.5 / 2, 30 + 21.5 / 2]));
  // A block too short for lots at its ends and one between has none at its ends.
  expect(gridOf({ width: 70, lot: 20 }, '/geo/g').lots.points.every(lot => lot.side![0] === 0)).toBe(true);
  expect(drawn(gridOf({ ground: 'none', cars: 0, traffic: 0 }, '/geo/g'))).toHaveLength(drawn(small).length - 1);

  // In a scene: a building stood on every lot, turned to face its street, and a light at every lamp.
  const scene = build(`node /geo/town geo:grid
set street main
set cross residential
set control signals
add geo
name town
connect /geo/town/geometry /obj/town/geometry
node /geo/shed geo:bench
node /geo/sheds geo:copy
set orient horizontal
connect /geo/town/lots /geo/sheds/points
connect /geo/shed/geometry /geo/sheds/geometry
add geo
name sheds
connect /geo/sheds/geometry /obj/sheds/geometry
node /geo/houses geo:row
set detail "mass"
connect /geo/town/lots /geo/houses/points
add geo
name houses
connect /geo/houses/geometry /obj/houses/geometry
add light
name lights
light point
light intensity 60
connect /geo/town/lamps /obj/lights/points`);
  expect(scene.objects.map(object => object.path)).toEqual(expect.arrayContaining(['/obj/town', '/obj/sheds', '/obj/houses', '/obj/lights']));
  const town = gridOf({ street: 'main', cross: 'residential', control: 'signals' }, '/geo/town');
  expect((scene.objects.find(object => object.path === '/obj/lights') as unknown as { lightInstances: unknown[] }).lightInstances).toHaveLength(town.lamps.points.length);
  expect(refused('node /geo/g geo:grid\nset width 20')).toBe('/geo/g: width must be at least 21 and depth at least 21: room for the junctions and a street between them');
  expect(refused('node /geo/g geo:grid\nset columns 30\nset rows 30')).toBe('/geo/g: columns and rows must make no more than 400 junctions');
});

test('a tube is round, as thick as it says, and closed', () => {
  const { Mesh } = jest.requireActual('@vim3d/buildings') as typeof import('@vim3d/buildings');
  const mesh = new Mesh(), path = arc([0, 1, 0], [1, 0, 0], [0, 1, 0], 0.5, 180, 0, 12);
  tube(mesh, path, 0.03, [1, 1, 1], 8);
  expect(mesh.positions).toHaveLength((13 * 8 + 2 * 8) * 3);
  // Every corner of the bar is its radius from the line it follows, and faces away from it.
  for (let i = 0; i < 13 * 8; i++) {
    const at = path[Math.floor(i / 8)], p = mesh.positions.slice(i * 3, i * 3 + 3), n = mesh.normals.slice(i * 3, i * 3 + 3);
    expect(Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2])).toBeCloseTo(0.03, 9);
    expect((p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1] + (p[2] - at[2]) * n[2]).toBeCloseTo(0.03, 9);
  }
  expect(path[0].map(v => +v.toFixed(9))).toEqual([-0.5, 1, 0]);
  expect(path[12].map(v => +v.toFixed(9))).toEqual([0.5, 1, 0]);
});

describe('the catalogue', () => {
  const docs = resolve(__dirname, '../../../../docs/streets'), catalog = streetCatalog();
  const pictures = [...catalog.streets.map(street => street.picture), catalog.night, ...catalog.networks.flatMap(one => one.pictures), ...catalog.parts.flatMap(one => one.pictures)];

  test('the page is what the package writes, and every picture it shows is there', () => {
    // Out of step? `node scripts/catalog.mjs` writes it again.
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8');
    expect(page).toBe(streetCatalogMarkdown(catalog));
    const shown = [...page.matchAll(/\]\((images\/[^)]+)\)/g)].map(match => match[1]);
    expect(shown.sort()).toEqual(pictures.map(picture => `images/${picture.name}.jpg`).sort());
    expect(shown.filter(file => !existsSync(resolve(docs, file)))).toEqual([]);
  });

  test('every part and every street is described: what it is, each number, each kind', () => {
    expect(catalog.parts.map(one => one.type)).toEqual(streetParts.map(one => one.type));
    for (const one of catalog.parts) {
      expect(one.about.length).toBeGreaterThan(15);
      expect(one.numbers.filter(number => !number.note).map(number => one.type + '.' + number.name)).toEqual([]);
      // A kind is its numbers, every one of them; a kind of road is its lanes, and the road's numbers are the road's own.
      const own = one.numbers.some(number => number.value !== undefined);
      for (const kind of one.kinds) expect([kind.name, kind.about.length > 20, own || Object.keys(kind.numbers)]).toEqual([kind.name, true, own || one.numbers.map(number => number.name)]);
      for (const table of one.tables) expect(table.rows.filter(each => each.about.length < 20).map(each => each.name)).toEqual([]);
      expect(one.pictures[0]).toBe(one.picture);
      expect(one.colors.length).toBeGreaterThan(0);
    }
    expect(catalog.networks.map(one => one.type)).toEqual(['geo:junction', 'geo:grid']);
    for (const one of catalog.networks) {
      expect(one.settings.filter(setting => !setting.note || setting.note.length < 12).map(setting => setting.name)).toEqual([]);
      expect(one.weight.made).toBeLessThan(one.weight.drawn);
      expect(streetNodeTypes().find(type => type.type === one.type)!.props!.map(prop => prop.name).sort()).toEqual(one.settings.map(setting => setting.name).sort());
    }
    expect(catalog.networks[0].kinds.map(kind => kind.name)).toEqual(Object.keys(junctionKinds));
    expect(catalog.streets.map(street => street.name)).toEqual(Object.keys(streetKinds));
    for (const street of catalog.streets) {
      expect(street.about.length).toBeGreaterThan(60);
      // What is made is less than what is drawn: that is what drawing a part at many places saves.
      expect(street.weight.made).toBeLessThan(street.weight.drawn);
      expect(street.weight.things).toBeGreaterThan(5);
    }
  });

  test('every picture is a scene that builds, and so is every scene written out on the page and in the README', () => {
    expect(new Set(pictures.map(picture => picture.name)).size).toBe(pictures.length);
    for (const picture of pictures) {
      expect(build(picture.scene).objects.length).toBeGreaterThan(picture.labels.length);
      expect(picture.size[0]).toBe(1200);
    }
    const page = readFileSync(resolve(docs, 'README.md'), 'utf8'), readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
    const indented = [...page.matchAll(/(?:^ {4}\S.*\n)+/gm)].map(match => match[0].replace(/^ {4}/gm, ''));
    const fenced = [...readme.matchAll(/^```\n([\s\S]*?)^```/gm)].map(match => match[1]);
    const scenes = [...indented, ...fenced].filter(text => text.startsWith('node '));
    expect(scenes.length).toBeGreaterThanOrEqual(8);
    for (const text of scenes) expect([text, build(text).contexts.geo.length > 0]).toEqual([text, true]);
  });
});
