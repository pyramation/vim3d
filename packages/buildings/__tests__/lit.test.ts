import { compileScene, evaluateFrame } from '@vim3d/core';

import { buildings, litDefaults, litGlass, litNotes } from '../dist/index.js';

type Mesh = { primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[] };
type Lit = { lit: Mesh; warm: Mesh; cool: Mesh; dark: Mesh };
const triangles = (mesh: Mesh): number => mesh.indices.length / 3;

/** The outputs of the nodes of a scene, by path, or the first thing wrong with it. */
function built(text: string): Record<string, Record<string, unknown>> | string {
  const compiled = compileScene({ path: '/s/s.vim3d', text: `vim3d 2\n${text}` }, { contexts: buildings() });
  if ('diagnostics' in compiled) return compiled.diagnostics[0].message;
  const made = evaluateFrame(compiled.value, 0);
  if ('diagnostics' in made) return made.diagnostics[0].message;
  return Object.fromEntries((made.value.contexts.geo as { path: string; outputs: Record<string, unknown> }[]).map(node => [node.path, node.outputs]));
}
const row = 'node /geo/h geo:row\nset count 9\nset seed 4\nnode /geo/lit geo:lit\nconnect /geo/h/glass /geo/lit/glass\n';
const lit = (more = ''): Lit => {
  const all = built(row + more);
  if (typeof all === 'string') throw new Error(all);
  return all['/geo/lit'] as unknown as Lit;
};

/** A pane of glass a metre square at x, y, facing +z. */
const pane = (x: number, y: number): Mesh => ({
  primitive: 'mesh', positions: [x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0], indices: [0, 1, 2, 0, 2, 3],
  normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], colors: Array.from({ length: 12 }, () => 0.2),
});

test('every setting of geo:lit has a note', () => {
  expect(Object.keys(litNotes).sort()).toEqual(Object.keys(litDefaults).sort());
});

test('the glass of a row comes back as lit windows and dark ones, none lost', () => {
  const all = built(row) as Record<string, Record<string, unknown>>;
  const { lit: bright, warm, cool, dark } = all['/geo/lit'] as unknown as Lit;
  // A row gives its glass as a few buildings drawn at many lots: every pane of every lot is here once.
  const whole = litGlass({ share: 0 }, '/geo/lit', all['/geo/h'].glass).dark;
  expect(triangles(bright) + triangles(dark)).toBe(triangles(whole));
  expect(triangles(warm) + triangles(cool)).toBe(triangles(bright));
  expect(triangles(bright)).toBeGreaterThan(0);
  expect(triangles(dark)).toBeGreaterThan(0);
  expect(triangles(cool)).toBeGreaterThan(0);
  // Nine lots eight wide: the glass spans the row, not one house at the origin.
  const xs = whole.positions.filter((_, i) => i % 3 === 0);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(60);
  // Lit glass is the colour of its light; dark glass keeps its own.
  expect(Math.max(...bright.colors)).toBeGreaterThan(0.5);
  expect(warm.colors[0]).toBeGreaterThan(warm.colors[2]);
  expect(cool.colors[2]).toBeGreaterThan(cool.colors[0]);
});

test('share, cool and seed choose the windows', () => {
  expect(triangles(lit('set share 0\n').lit)).toBe(0);
  expect(triangles(lit('set share 1\n').dark)).toBe(0);
  expect(triangles(lit('set share 0.8\n').lit)).toBeGreaterThan(triangles(lit('set share 0.2\n').lit));
  expect(triangles(lit('set cool 0\n').cool)).toBe(0);
  expect(triangles(lit('set cool 1\n').warm)).toBe(0);
  expect(lit('set seed 5\n').lit.positions).not.toEqual(lit().lit.positions);
  expect(lit().lit.positions).toEqual(lit().lit.positions);
  // With no dimming every warm window is the one colour.
  const even = lit('set dim 0\nset cool 0\n').lit.colors;
  expect(new Set(even.filter((_, i) => i % 3 === 0).map(value => value.toFixed(4))).size).toBe(1);
});

test('panes near each other are one window; a window is lit by where it is', () => {
  // Two panes whose middles are 1.2 apart, and one far off: with reach 1.5 the pair is lit or dark together.
  const glass = { kind: 'merge', geometries: [pane(0, 0), pane(1.2, 0), pane(30, 0)] };
  for (let seed = 0; seed < 24; seed++) {
    const { lit: bright } = litGlass({ share: 0.5, reach: 1.5, seed }, '/geo/lit', glass);
    const near = bright.positions.filter((value, i) => i % 3 === 0 && value < 5).length;
    expect([0, 8]).toContain(near);
  }
  // With no reach each pane is a window of its own, and over many seeds the pair is sometimes split.
  const split = Array.from({ length: 24 }, (_, seed) => litGlass({ share: 0.5, reach: 0, seed }, '/geo/lit', glass).lit.positions.filter((value, i) => i % 3 === 0 && value < 5).length);
  expect(split).toContain(4);
  // More houses on the street: the windows that were there are lit as they were.
  const one = litGlass({ share: 0.5, seed: 3 }, '/geo/lit', pane(0, 0)).lit.indices.length;
  expect(litGlass({ share: 0.5, seed: 3 }, '/geo/lit', { kind: 'merge', geometries: [pane(0, 0), pane(30, 0), pane(60, 9)] }).lit.positions.filter((value, i) => i % 3 === 0 && value < 5).length).toBe(one ? 4 : 0);
});

test('glass that is placed is lit where it stands', () => {
  // One pane drawn at two places, the second 10 along x and turned a quarter turn about y.
  const placed = { kind: 'instances', matrices: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 10, 0, 0, 1], geometry: pane(0, 0) };
  const { lit: bright } = litGlass({ share: 1 }, '/geo/lit', placed);
  expect(bright.positions).toHaveLength(24);
  expect(bright.normals.slice(12, 15).map(value => Math.round(value) + 0)).toEqual([1, 0, 0]);
  expect(bright.positions.slice(12, 18).map(value => Math.round(value * 1000) / 1000 + 0)).toEqual([10, 0, 0, 10, 0, -1]);
});

test('what is wrong is said', () => {
  expect(built('node /geo/lit geo:lit\n')).toMatch(/\/geo\/lit: glass must be connected/);
  expect(built(row + 'set share 2\n')).toMatch(/\/geo\/lit: share must be a number from 0 to 1/);
  expect(built(row + 'set warmColor "nope"\n')).toMatch(/\/geo\/lit/);
});
