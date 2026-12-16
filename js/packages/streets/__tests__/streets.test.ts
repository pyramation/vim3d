import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { patterns, withSkies } from '@vim3d/patterns';
import { plants } from '@vim3d/plants';

import { arc, type Made, type Places, streetCatalog, streetCatalogMarkdown, streetKinds, streetNodeTypes, streetOf, streetParts, streets, tube } from '../dist/index.js';

const contexts = streets(plants(patterns()));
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
  expect(nodes.map(node => node.type)).toEqual([...streetParts.map(one => one.type), 'geo:street']);
  expect(streetParts.map(one => one.type)).toEqual(['geo:road', 'geo:curb', 'geo:sidewalk', 'geo:bench', 'geo:lamp', 'geo:signal', 'geo:bollard', 'geo:bin', 'geo:hydrant',
    'geo:bike-rack', 'geo:planter', 'geo:meter', 'geo:sign', 'geo:mailbox', 'geo:tree-grate']);
  for (const one of streetParts) {
    const node = nodes.find(each => each.type === one.type)!, props = node.props ?? [];
    expect(node.outputs!.map(output => output.name)).toEqual(['geometry', ...Object.keys(one.gives ?? {})]);
    // A part with kinds takes a kind, and its numbers have no value of their own: the kind's stands unless one is set.
    expect(props.some(prop => prop.name === 'kind')).toBe(Boolean(one.kinds));
    for (const prop of props.filter(each => each.type === 'number')) expect([one.type, prop.name, prop.default === undefined]).toEqual([one.type, prop.name, Boolean(one.kinds)]);
    for (const kind of Object.keys(one.kinds ?? { '': 0 })) {
      const built = make<Record<string, Made>>(one.type, kind ? { kind } : {});
      sound(built.geometry);
      expect([one.type, kind, built.geometry.indices.length > 30]).toEqual([one.type, kind, true]);
      expect(Math.min(...ys(built.geometry))).toBeGreaterThanOrEqual(one.type === 'geo:road' ? -0.26 : -1e-9);
      expect(Math.max(...ys(built.geometry))).toBeLessThan(11);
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
  expect(refused('node /geo/r geo:road\nset centre "wavy"')).toContain('centre must be one of double, solid, dashed, none');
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
  const main = streetOf({ kind: 'main', length: 90 }, '/geo/s') as { geometry: Merge; lanterns: Merge; trees: Places; lamps: Places };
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
  expect(streetOf({ kind: 'main', length: 90 }, '/geo/s')).toEqual(main);
  const longer = streetOf({ kind: 'main', length: 180 }, '/geo/s') as { geometry: Merge };
  expect((longer.geometry.geometries[2] as Instances).matrices.length).toBeGreaterThan(lamps.matrices.length * 1.8);
  expect((longer.geometry.geometries[2] as Instances).geometry).toEqual(lamps.geometry);
});

test('in a scene: a kind by name, changed, written out, and seen from far off', () => {
  const street = (more = '') => build(`node /geo/s geo:street\n${more}add geo\nname street\nconnect /geo/s/geometry /obj/street/geometry`).contexts.geo[0].outputs as unknown as { geometry: Merge; trees: Places; lamps: Places };
  expect(Object.keys(streetKinds)).toEqual(['residential', 'main', 'avenue', 'alley', 'path']);
  for (const kind of Object.keys(streetKinds)) expect((street(`set kind ${kind}\n`).geometry.geometries[0] as Made).indices.length).toBeGreaterThan(20);
  // Trees: as the kind has them, further apart, or none.
  expect(street().trees.points).toHaveLength(14);
  expect(street('set trees 20\n').trees.points).toHaveLength(6);
  expect(street('set trees 0\n').trees.points).toHaveLength(0);
  // The road and the walk are the kind's with what is set laid over them.
  const narrow = street('set road {"width": 8, "parking": 0}\nset walk {"width": 2}\n').geometry.geometries[0] as Made;
  expect(span(narrow, 2)).toEqual([-6, 6]);
  // Its own furniture, in place of the kind's; and an avenue has an island with trees and lights down its middle.
  const benches = street('set furniture [{"type": "geo:bench", "every": 10, "start": 5, "sides": "right", "back": 1}]\n').geometry.geometries;
  expect(benches).toHaveLength(2);
  expect((benches[1] as Instances).matrices.length / 16).toBe(6);
  const avenue = street('set kind avenue\nset length 100\n');
  expect(avenue.trees.points.filter(tree => tree.position[2] === 0).length).toBeGreaterThan(5);
  expect(avenue.lamps.points.filter(light => Math.abs(light.position[2]) < 4).length).toBeGreaterThan(3);
  // An alley and a path have no sidewalk: what stands along them stands on the ground.
  expect(Math.max(...ys(street('set kind alley\n').geometry.geometries[0] as Made))).toBeLessThan(0.02);
  // Written out in the scene.
  const own = street('set length 40\nset definition {"road": {"width": 7, "parking": 0}, "walk": {"width": 2.4}, "furniture": [{"type": "geo:lamp", "props": {"kind": "crook"}, "every": 12, "start": 3, "sides": "alternate"}]}\n');
  expect((own.geometry.geometries[1] as Instances).matrices.length / 16).toBe(4);
  expect(own.lamps.points.map(light => Math.sign(light.position[2]))).toEqual([1, -1, 1, -1]);
  // From far off only the ground and what stands tall is drawn.
  const far = street('set kind main\nset far 150\n').geometry as unknown as { kind: string; levels: { distance: number; geometry: Merge }[] };
  expect([far.kind, far.levels.map(level => level.distance)]).toEqual(['lod', [0, 150]]);
  expect(far.levels[0].geometry.geometries).toHaveLength(2 + streetKinds.main.furniture!.length);
  expect(far.levels[1].geometry.geometries).toHaveLength(5);
  expect(refused('node /geo/s geo:street\nset kind boulevard')).toContain('/geo/s: kind must be one of residential, main, avenue, alley, path');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:fountain", "every": 5}]')).toContain('there is no part geo:fountain');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:bench"}]')).toContain('furniture 1: every must be a number from 0.5 up');
  expect(refused('node /geo/s geo:street\nset furniture [{"type": "geo:bench", "every": 5, "sides": "top"}]')).toContain('sides must be one of both, left, right, alternate, middle');
  expect(refused('node /geo/s geo:street\nset road [4]')).toContain('road must be an object of settings');
  // A host adds streets of its own, and the nodes cannot be installed twice.
  const mine = streetNodeTypes({ kinds: { lane: { road: { width: 4, parking: 0, lanes: 1 } } } }).find(node => node.type === 'geo:street')!;
  expect(((mine.evaluate({ path: '/geo/l', props: { kind: 'lane', length: 20 }, inputs: {} } as never) as unknown as { geometry: Merge }).geometry.geometries[0] as Made).indices.length).toBeGreaterThan(5);
  expect(() => streets(streets())).toThrow('Duplicate node type: geo:road');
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
  const pictures = [...catalog.streets.map(street => street.picture), catalog.night, ...catalog.parts.map(one => one.picture)];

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
      for (const kind of one.kinds) expect([kind.name, kind.about.length > 20, Object.keys(kind.numbers)]).toEqual([kind.name, true, one.numbers.map(number => number.name)]);
      expect(one.colors.length).toBeGreaterThan(0);
    }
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
