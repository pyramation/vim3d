import { type PartKinds, setUp } from './furniture.js';
import { chance, type Made, made, type Mesh, type Props, type Rgb, shade, type Vec3 } from './kit.js';
import { type Flat, layer, stroke } from './paint.js';

/** Where a thing lies on the ground: its middle, and the way its length runs. */
type Lie = { at: Flat; along: Flat; y: number };
const put = ({ at, along, y }: Lie) => (a: number, c: number): Vec3 => [at[0] + along[0] * a - along[1] * c, y, at[1] + along[1] * a + along[0] * c];
const quad = (mesh: Mesh, corners: Vec3[], color: Rgb): void => mesh.face(corners, color, [0, 1, 0]);

/** A flat shape whose colour runs from one at its middle to another at its rim. */
function fan(mesh: Mesh, middle: Vec3, rim: readonly Vec3[], inner: Rgb, outer: Rgb): void {
  const first = mesh.positions.length / 3;
  for (const [point, color] of [[middle, inner] as const, ...rim.map(point => [point, outer] as const)]) {
    mesh.positions.push(...point);
    mesh.normals.push(0, 1, 0);
    mesh.colors.push(...color);
  }
  // Wound to face up, whichever way round the rim was given.
  let turn = 0;
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length];
    turn += (a[2] - middle[2]) * (b[0] - middle[0]) - (a[0] - middle[0]) * (b[2] - middle[2]);
  }
  for (let i = 0; i < rim.length; i++) {
    const a = first + 1 + i, b = first + 1 + (i + 1) % rim.length;
    mesh.indices.push(first, turn > 0 ? a : b, turn > 0 ? b : a);
  }
}

export const coverKinds: PartKinds = {
  manhole: { about: 'A round iron cover in its frame, over a sewer or a vault.', numbers: { length: 0.68, width: 0.68, bars: 3 } },
  drain: { about: 'A storm drain: a grate of bars for the gutter.', numbers: { length: 0.75, width: 0.45, bars: 8 } },
  utility: { about: 'A small lid of chequered plate over a valve box or a meter.', numbers: { length: 0.6, width: 0.4, bars: 4 } },
  valve: { about: 'A hand-sized round cap over a water or gas valve.', numbers: { length: 0.2, width: 0.2, bars: 1 } },
  vault: { about: 'Two steel doors over a vault under the pavement.', numbers: { length: 1.5, width: 0.8, bars: 6 } },
};
export const coverColors = { color: '#4d4a46', frameColor: '#3a3836', holeColor: '#0e0e10' };

/** A cover of a kind lying on the ground. `bars` is how many bars, rings or squares pattern it. */
export function coverInto(mesh: Mesh, kind: string, lie: Lie, length: number, width: number, bars: number, iron: Rgb, frame: Rgb, hole: Rgb): void {
  const to = put(lie), count = Math.max(1, Math.round(bars));
  if (kind === 'manhole' || kind === 'valve') {
    const radius = width / 2, steps = kind === 'valve' ? 10 : 20;
    const round = (share: number, i: number): Vec3 => to(Math.cos(i / steps * 2 * Math.PI) * radius * share, Math.sin(i / steps * 2 * Math.PI) * radius * share);
    const band = (inner: number, outer: number, color: (i: number) => Rgb): void => {
      for (let i = 0; i < steps; i++) quad(mesh, [round(inner, i), round(outer, i), round(outer, i + 1), round(inner, i + 1)], color(i));
    };
    band(0.87, 1, () => frame);
    band(0.83, 0.87, () => hole);
    // Rings of raised squares, each ring a half step round from the last.
    const core = kind === 'valve' ? 0.83 : 0.2;
    for (let ring = 0; ring < count && kind === 'manhole'; ring++) {
      band(core + (0.83 - core) * ring / count, core + (0.83 - core) * (ring + 1) / count, i => shade(iron, (i + ring) % 2 ? 0.6 : 1.15));
    }
    fan(mesh, to(0, 0), Array.from({ length: steps }, (_, i) => round(core, i)), iron, iron);
    if (kind === 'valve') quad(mesh, [to(-radius * 0.45, -radius * 0.1), to(radius * 0.45, -radius * 0.1), to(radius * 0.45, radius * 0.1), to(-radius * 0.45, radius * 0.1)].map(([x, y, z]): Vec3 => [x, y + 0.002, z]), shade(iron, 0.6));
    return;
  }
  const box = (a0: number, a1: number, c0: number, c1: number, color: Rgb, up = 0): void =>
    quad(mesh, [to(a0, c0), to(a1, c0), to(a1, c1), to(a0, c1)].map(([x, y, z]): Vec3 => [x, y + up, z]), color);
  const a = length / 2, c = width / 2, rim = Math.min(0.05, width * 0.1);
  box(-a, a, -c, c, frame);
  if (kind === 'drain') {
    // Bars across, with the dark of the drain between them, and one spine down the middle.
    box(-a + rim, a - rim, -c + rim, c - rim, hole, 0.002);
    const pitch = (length - 2 * rim) / (count * 2 - 1);
    for (let i = 0; i < count; i++) box(-a + rim + i * 2 * pitch, -a + rim + (i * 2 + 1) * pitch, -c + rim, c - rim, iron, 0.004);
    box(-a + rim, a - rim, -rim / 2, rim / 2, iron, 0.004);
    return;
  }
  // A lid or a pair of doors, of chequered plate: squares by turns lighter and darker.
  const leaves = kind === 'vault' ? 2 : 1, rows = Math.max(1, Math.round(count * (width - 2 * rim) / (length - 2 * rim) * leaves));
  for (let leaf = 0; leaf < leaves; leaf++) {
    const c0 = -c + rim + (width - 2 * rim) * leaf / leaves + (leaf ? 0.008 : 0), c1 = -c + rim + (width - 2 * rim) * (leaf + 1) / leaves - (leaf < leaves - 1 ? 0.008 : 0);
    const down = Math.max(1, Math.round(rows / leaves));
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < down; j++) {
        box(-a + rim + (length - 2 * rim) * i / count, -a + rim + (length - 2 * rim) * (i + 1) / count, c0 + (c1 - c0) * j / down, c0 + (c1 - c0) * (j + 1) / down, shade(iron, (i + j + leaf) % 2 ? 0.8 : 1.06), 0.002);
      }
    }
  }
  // Holes to lift it by.
  for (const side of [-1, 1]) box(side * (a - rim * 2.6) - rim * 0.5, side * (a - rim * 2.6) + rim * 0.5, -rim * 0.9, rim * 0.9, hole, 0.004);
}

/** `geo:cover`: an iron cover of a kind, lying at the origin with its length along x. */
export function coverMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, coverKinds, coverColors);
  coverInto(mesh, kind, { at: [0, 0], along: [1, 0], y: layer.cover }, read('length', 0.05, 5), read('width', 0.05, 5), read('bars', 1, 40), tone('color'), tone('frameColor'), tone('holeColor'));
  return made(mesh);
}

export const patchKinds: PartKinds = {
  patch: { about: 'A square of newer, darker asphalt where the road was dug up and mended, sealed round its edge.', numbers: { length: 2.4, width: 1.6, seed: 0 } },
  trench: { about: 'A long narrow mend where a pipe or a cable was laid.', numbers: { length: 8, width: 0.7, seed: 0 } },
  crack: { about: 'Cracks sealed with tar: dark lines that wander and fork.', numbers: { length: 5, width: 1.4, seed: 0 } },
  pothole: { about: 'A pothole: broken asphalt round a dark hollow. It is drawn on the road, not sunk into it.', numbers: { length: 0.9, width: 0.7, seed: 0 } },
  stain: { about: 'A dark stain that fades at its edge: oil where cars stand.', numbers: { length: 1.3, width: 0.9, seed: 0 } },
};
export const patchColors = { color: '#2b2c2f', sealColor: '#141415', rubbleColor: '#6d6a64', roadColor: '#3b3d40' };

/** Wear of a kind on a road. `seed` gives another shape of it. */
export function patchInto(mesh: Mesh, kind: string, lie: Lie, length: number, width: number, seed: number, fill: Rgb, seal: Rgb, rubble: Rgb, road: Rgb): void {
  const to = put(lie), wobble = (i: number, by: number): number => (chance(i, 31, seed) - 0.5) * 2 * by;
  if (kind === 'crack') {
    // One line that wanders from end to end, and a fork or two off it.
    const main = Array.from({ length: 10 }, (_, i): Flat => [(-0.5 + i / 9) * length, wobble(i, 0.3) * width]);
    const paths = [main, ...[3, 6].map((from, k): Flat[] => {
      const side = chance(k, 47, seed) < 0.5 ? -1 : 1;
      return [main[from], [main[from][0] + length * 0.1, main[from][1] + side * width * 0.2], [main[from][0] + length * (0.16 + wobble(k + 20, 0.05)), main[from][1] + side * width * 0.42]];
    })];
    for (const path of paths) stroke(mesh, path.map(([a, c]): Flat => { const [x, , z] = to(a, c); return [x, z]; }), 0, 0.045, seal, lie.y);
    return;
  }
  if (kind === 'patch' || kind === 'trench') {
    // A rectangle cut by saw, so nearly straight: a few points along each side, each a little out of line.
    const each = kind === 'trench' ? 5 : 2, rim: Flat[] = [];
    const sides: [Flat, Flat][] = [[[-0.5, -0.5], [0.5, -0.5]], [[0.5, -0.5], [0.5, 0.5]], [[0.5, 0.5], [-0.5, 0.5]], [[-0.5, 0.5], [-0.5, -0.5]]];
    sides.forEach(([from, to2], s) => {
      const steps = s % 2 ? 1 : each;
      for (let i = 0; i < steps; i++) rim.push([(from[0] + (to2[0] - from[0]) * i / steps) * length + wobble(s * 16 + i, 0.03), (from[1] + (to2[1] - from[1]) * i / steps) * width + wobble(s * 16 + i + 8, 0.03)]);
    });
    const ground = rim.map(([a, c]) => to(a, c));
    fan(mesh, to(0, 0), ground, shade(fill, 0.92 + 0.16 * chance(1, 5, seed)), fill);
    stroke(mesh, [...ground, ground[0]].map(([x, , z]): Flat => [x, z]), 0, 0.05, seal, lie.y + 0.002);
    return;
  }
  const blob = (share: number, salt: number, steps = 12): Vec3[] => Array.from({ length: steps }, (_, i) => {
    const radius = share * (0.78 + 0.22 * chance(i, salt, seed)) / 2, angle = i / steps * 2 * Math.PI;
    return to(Math.cos(angle) * radius * length, Math.sin(angle) * radius * width);
  });
  if (kind === 'stain') {
    fan(mesh, to(wobble(2, 0.08) * length, 0), blob(1, 3), shade(seal, 1.4), road);
    return;
  }
  // A pothole: a rim of broken asphalt, and inside it a hollow that darkens to its middle.
  const outer = blob(1, 5), inner = blob(0.78, 5).map(([x, y, z]): Vec3 => [x, y + 0.002, z]);
  outer.forEach((point, i) => quad(mesh, [point, outer[(i + 1) % outer.length], inner[(i + 1) % inner.length], inner[i]], shade(rubble, 0.75 + 0.5 * chance(i, 9, seed))));
  const [mx, my, mz] = to(wobble(4, 0.06) * length, wobble(5, 0.06) * width);
  fan(mesh, [mx, my + 0.002, mz], inner, shade(seal, 0.7), shade(fill, 0.85));
}

/** `geo:patch`: wear of a kind on a road, lying at the origin with its length along x. */
export function patchMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, patchKinds, patchColors);
  patchInto(mesh, kind, { at: [0, 0], along: [1, 0], y: layer.wear }, read('length', 0.05, 200), read('width', 0.05, 50), read('seed', -2147483648, 2147483647),
    tone('color'), tone('sealColor'), tone('rubbleColor'), tone('roadColor'));
  return made(mesh);
}
