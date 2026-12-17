import { fail } from '@vim3d/core';

import { colorOf, type Invalid, type Props } from './mesh.js';

/** What `geo:lit` takes as it comes. */
export const litDefaults = { share: 0.4, cool: 0.2, reach: 1, dim: 0.45, seed: 0 };
export const litColors = { warmColor: '#ffcf8a', coolColor: '#cfe3ff' };
/** What each number of `geo:lit` is. */
export const litNotes: Readonly<Record<string, string>> = {
  share: 'How many of the windows are lit, from 0, none, to 1, all.',
  cool: 'How many of the lit windows are the cool white of a screen or a tube, and not the warm light of a lamp, from 0 to 1.',
  reach: 'Panes of glass whose middles are nearer than this, and that face the same way, are one window: lit or dark together. 0: each pane by itself.',
  dim: 'How much dimmer some lit windows are than others, from 0, all alike, to 1.',
  seed: 'Which windows are lit.',
};

type Glass = { primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[] };

/** A number between 0 and 1 from three whole numbers and a seed, the same each time. */
const hashed = (a: number, b: number, c: number, seed: number): number => {
  let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791) ^ Math.imul((seed | 0) + 1, 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Glass may come as one mesh, or as a row gives it: meshes drawn at many places, each with levels of detail. It is
 * gathered into one mesh, each copy where it stands, at its nearest level. False: it is not geometry of meshes.
 */
function gathered(geometry: unknown, matrix: readonly number[] | undefined, out: Glass): boolean {
  if (geometry === null || typeof geometry !== 'object') return false;
  const one = geometry as { primitive?: string; kind?: string; geometries?: unknown[]; matrices?: number[]; geometry?: unknown; levels?: { geometry: unknown }[] } & Partial<Glass>;
  if (one.primitive === 'mesh') {
    if (!Array.isArray(one.positions) || !Array.isArray(one.indices) || !Array.isArray(one.normals) || !Array.isArray(one.colors)) return false;
    const first = out.positions.length / 3, m = matrix;
    for (let i = 0; i < one.positions.length; i += 3) {
      const [x, y, z] = [one.positions[i], one.positions[i + 1], one.positions[i + 2]], [nx, ny, nz] = [one.normals[i], one.normals[i + 1], one.normals[i + 2]];
      if (!m) { out.positions.push(x, y, z); out.normals.push(nx, ny, nz); continue; }
      // A place is sixteen numbers, a column at a time: three directions and where it stands.
      out.positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      const turned = [m[0] * nx + m[4] * ny + m[8] * nz, m[1] * nx + m[5] * ny + m[9] * nz, m[2] * nx + m[6] * ny + m[10] * nz], long = Math.hypot(...turned) || 1;
      out.normals.push(turned[0] / long, turned[1] / long, turned[2] / long);
    }
    out.colors.push(...one.colors);
    for (const index of one.indices) out.indices.push(first + index);
    return true;
  }
  if (one.kind === 'merge' && Array.isArray(one.geometries)) return one.geometries.every(each => gathered(each, matrix, out));
  if (one.kind === 'lod' && Array.isArray(one.levels) && one.levels.length) return gathered(one.levels[0].geometry, matrix, out);
  if (one.kind === 'instances' && Array.isArray(one.matrices)) {
    const each = one.geometry ?? one.levels?.[0]?.geometry;
    for (let i = 0; i + 16 <= one.matrices.length; i += 16) {
      const own = one.matrices.slice(i, i + 16), a = matrix;
      // A place within a place: the one laid over the other.
      const laid = a ? Array.from({ length: 16 }, (_, k) => { const c = k >> 2, r = k & 3; return a[r] * own[c * 4] + a[4 + r] * own[c * 4 + 1] + a[8 + r] * own[c * 4 + 2] + a[12 + r] * own[c * 4 + 3]; }) : own;
      if (!gathered(each, laid, out)) return false;
    }
    return true;
  }
  return false;
}

/**
 * Glass as lit windows and dark ones. The glass of a building, a row or anything else is taken apart into its panes,
 * panes that are near each other and face the same way are put together as windows, and a share of the windows is
 * lit: `lit` is their glass in the colour of their light, to draw with `emission`, and `dark` is the rest as it was.
 * An object has one emission, so the lit glass is given in two parts as well, `warm` and `cool`, for a glow each.
 * A window is lit or not by where it is, so a street lights the same windows however many houses are added to it.
 */
export function litGlass(props: Props, node: string, glass: unknown): { lit: Glass; warm: Glass; cool: Glass; dark: Glass } {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const number = (name: keyof typeof litDefaults, least: number, most: number): number => {
    const value = props[name] ?? litDefaults[name];
    return typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most ? value : invalid(`${name} must be a number from ${least} to ${most}`);
  };
  const share = number('share', 0, 1), cool = number('cool', 0, 1), reach = number('reach', 0, 50), dim = number('dim', 0, 1), seed = number('seed', 0, 1e9);
  const warm = colorOf(props, 'warmColor', litColors.warmColor, invalid), cold = colorOf(props, 'coolColor', litColors.coolColor, invalid);
  const whole: Glass = { primitive: 'mesh', positions: [], indices: [], normals: [], colors: [] };
  if (!gathered(glass, undefined, whole)) return invalid('glass must be connected to the glass of a building, a row or a window: connect /geo/houses/glass /geo/lit/glass');
  const { positions, indices, normals, colors } = whole, corners = positions.length / 3;
  // Panes: corners joined by triangles.
  const parent = Int32Array.from({ length: corners }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a: number, b: number): void => { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); };
  for (let i = 0; i < indices.length; i += 3) { join(indices[i], indices[i + 1]); join(indices[i], indices[i + 2]); }
  // Where each pane is and which way it faces.
  const panes = new Map<number, { at: [number, number, number]; way: [number, number, number]; count: number }>();
  for (let i = 0; i < corners; i++) {
    const root = find(i);
    if (!panes.has(root)) panes.set(root, { at: [0, 0, 0], way: [0, 0, 0], count: 0 });
    const pane = panes.get(root)!;
    for (let k = 0; k < 3; k++) { pane.at[k] += positions[i * 3 + k]; pane.way[k] += normals[i * 3 + k]; }
    pane.count++;
  }
  for (const pane of panes.values()) {
    const long = Math.hypot(...pane.way) || 1;
    for (let k = 0; k < 3; k++) { pane.at[k] /= pane.count; pane.way[k] /= long; }
  }
  // Windows: panes within `reach` of each other that face the same way, found by a grid of cells `reach` wide.
  if (reach > 0) {
    const cells = new Map<string, number[]>(), cell = (at: readonly number[]): number[] => at.map(value => Math.floor(value / reach));
    for (const [root, pane] of panes) {
      const [cx, cy, cz] = cell(pane.at);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        for (const other of cells.get(`${cx + dx} ${cy + dy} ${cz + dz}`) ?? []) {
          const near = panes.get(other)!;
          if (Math.hypot(near.at[0] - pane.at[0], near.at[1] - pane.at[1], near.at[2] - pane.at[2]) < reach && near.way[0] * pane.way[0] + near.way[1] * pane.way[1] + near.way[2] * pane.way[2] > 0.9) join(root, other);
        }
      }
      const key = `${cx} ${cy} ${cz}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(root);
    }
  }
  // Each window is lit or not by where its first pane is, to the nearest tenth.
  type Light = { tone: [number, number, number]; cold: boolean };
  const light = new Map<number, Light | null>();
  const lightOf = (root: number): Light | null => {
    if (!light.has(root)) {
      const [x, y, z] = panes.get(root)!.at.map(value => Math.round(value * 10));
      if (!(hashed(x, y, z, seed) < share)) light.set(root, null);
      else {
        const chilly = hashed(x, y, z, seed + 7919) < cool, tone = chilly ? cold : warm, bright = 1 - dim * hashed(x, y, z, seed + 104729);
        light.set(root, { tone: [tone[0] * bright, tone[1] * bright, tone[2] * bright], cold: chilly });
      }
    }
    return light.get(root)!;
  };
  const empty = (): Glass => ({ primitive: 'mesh', positions: [], indices: [], normals: [], colors: [] });
  const lit = empty(), warmGlass = empty(), coolGlass = empty(), dark = empty();
  // Each corner goes into the lit glass or the dark, and a lit one into the warm or the cool as well.
  const fill = (out: Glass, placed: Int32Array, corner: number, tone: readonly number[] | null): void => {
    if (placed[corner] < 0) {
      placed[corner] = out.positions.length / 3;
      for (let k = 0; k < 3; k++) { out.positions.push(positions[corner * 3 + k]); out.normals.push(normals[corner * 3 + k]); out.colors.push(tone ? tone[k] : colors[corner * 3 + k]); }
    }
    out.indices.push(placed[corner]);
  };
  const all = new Int32Array(corners).fill(-1), part = new Int32Array(corners).fill(-1);
  for (let i = 0; i < indices.length; i++) {
    const corner = indices[i], found = lightOf(find(corner));
    fill(found ? lit : dark, all, corner, found ? found.tone : null);
    if (found) fill(found.cold ? coolGlass : warmGlass, part, corner, found.tone);
  }
  return { lit, warm: warmGlass, cool: coolGlass, dark };
}
