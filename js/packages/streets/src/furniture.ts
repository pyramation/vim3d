import { fail } from '@vim3d/core';

import { arc, colorOf, type Invalid, type Made, made, Mesh, oneOf, type Places, plate, type Props, reader, type Rgb, shade, tube, type Vec3 } from './kit.js';
import { written } from './paint.js';

/** A kind of a part: what it is, and the numbers it comes with. A scene changes any of them by name. */
export interface PartKind { readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors?: Readonly<Record<string, string>>; readonly words?: Readonly<Record<string, string>>; readonly choices?: Readonly<Record<string, string>> }
export type PartKinds = Readonly<Record<string, PartKind>>;

/** The kind a part is asked to be, a reader of its numbers (the kind's own unless set) and of its colours. */
export function setUp(props: Props, node: string, kinds: PartKinds, colors: Readonly<Record<string, string>>) {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const kind = props.kind ?? Object.keys(kinds)[0];
  if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  const read = reader(props, kinds[kind].numbers, invalid);
  const tone = (name: string): Rgb => colorOf(props, name, kinds[kind].colors?.[name] ?? colors[name], invalid);
  /** What is written on it: as set, or as the kind has it. */
  const word = (name: string, otherwise = ''): string => {
    const value = props[name] ?? kinds[kind].words?.[name] ?? otherwise;
    return typeof value === 'string' && value.length <= 60 ? value : invalid(`${name} must be text, no more than 60 letters`);
  };
  /** One of the words a setting may be: as set, or as the kind has it, or the first of them. */
  const pick = <T extends string>(name: string, from: readonly T[]): T => oneOf(props, name, from, (kinds[kind].choices?.[name] ?? from[0]) as T, invalid);
  return { kind, read, tone, word, pick, invalid, mesh: new Mesh() };
}
export const sphere = (y: number, radius: number, from = -90, to = 90, steps = 6): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const angle = (from + (to - from) * i / steps) * Math.PI / 180;
    return [y + Math.sin(angle) * radius, Math.max(0, Math.cos(angle) * radius)];
  });

export const benchKinds: PartKinds = {
  park: { about: 'A park bench: wooden slats for a seat and a back, on iron ends with arms.', numbers: { length: 1.8, height: 0.45, depth: 0.55, back: 0.42, slats: 5 } },
  backless: { about: 'A bench with no back: slats on iron legs, to sit on from either side.', numbers: { length: 1.8, height: 0.45, depth: 0.45, back: 0, slats: 5 } },
  modern: { about: 'A plain modern bench: planks on two flat legs, with one board for a back.', numbers: { length: 2, height: 0.45, depth: 0.5, back: 0.36, slats: 6 } },
  slab: { about: 'A block of stone to sit on, on a recessed foot.', numbers: { length: 2, height: 0.45, depth: 0.5, back: 0, slats: 0 } },
};
export const benchColors = { color: '#7b5433', frameColor: '#23272b', stoneColor: '#b5b2aa' };

/** A bench along x, its front toward +z, standing on the ground at y = 0. */
export function benchMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, benchKinds, benchColors);
  const length = read('length', 0.4, 20), height = read('height', 0.2, 1.2), depth = read('depth', 0.2, 2), back = read('back', 0, 1.5), slats = Math.round(read('slats', 0, 20));
  const wood = tone('color'), iron = tone('frameColor'), half = length / 2, deep = depth / 2;
  if (kind === 'slab') {
    mesh.box([-half + 0.06, 0, -deep + 0.06], [half - 0.06, 0.08, deep - 0.06], shade(tone('stoneColor'), 0.6), false, 'dt');
    mesh.box([-half, 0.08, -deep], [half, height, deep], tone('stoneColor'));
    return made(mesh);
  }
  const seat = height - 0.03, t = 0.05;
  for (let i = 0; i < slats; i++) {
    const gap = 0.015, wide = (depth - gap * (slats - 1)) / slats, z = -deep + i * (wide + gap);
    mesh.box([-half, seat, z], [half, height, z + wide], shade(wood, i % 2 ? 0.94 : 1));
  }
  if (kind === 'modern') {
    for (const x of [-length * 0.32, length * 0.32]) {
      mesh.box([x - 0.04, 0, -depth * 0.36], [x + 0.04, seat, depth * 0.36], iron, false, 'dt');
      if (back > 0) mesh.box([x - 0.03, seat, -deep], [x + 0.03, height + back, -deep + 0.04], iron, false, 'd');
    }
    if (back > 0) mesh.box([-half, height + back - 0.17, -deep + 0.04], [half, height + back, -deep + 0.065], wood);
    return made(mesh);
  }
  // Iron ends, and one in the middle of a long bench.
  const ends = length > 2.4 ? [-half + 0.08, 0, half - 0.08] : [-half + 0.08, half - 0.08];
  for (const x of ends) {
    const arms = back > 0 && x !== 0;
    mesh.box([x - t / 2, 0, deep - t], [x + t / 2, arms ? height + 0.2 : seat, deep], iron, false, 'd');
    mesh.box([x - t / 2, 0, -deep], [x + t / 2, back > 0 ? height + back : seat, -deep + t], iron, false, 'd');
    mesh.box([x - t / 2, seat - 0.05, -deep + t], [x + t / 2, seat, deep - t], iron, false, 't');
    if (arms) mesh.box([x - t / 2 - 0.01, height + 0.2, -deep + t], [x + t / 2 + 0.01, height + 0.24, deep + 0.02], iron);
  }
  for (let i = 0; back > 0 && i < 3; i++) {
    const tall = Math.min(0.1, (back - 0.08) / 3 - 0.02), y = height + 0.08 + i * (back - 0.08) / 3;
    mesh.box([-half, y, -deep + t], [half, y + tall, -deep + t + 0.025], shade(wood, i % 2 ? 0.94 : 1));
  }
  return made(mesh);
}

export const bollardKinds: PartKinds = {
  post: { about: 'A plain steel post with a pale band near its top.', numbers: { height: 0.95, radius: 0.08 } },
  dome: { about: 'A thick round-topped post.', numbers: { height: 0.9, radius: 0.11 } },
  bell: { about: 'A low, wide cast iron bell that turns a wheel aside.', numbers: { height: 0.45, radius: 0.28 } },
  stone: { about: 'A square block of granite.', numbers: { height: 0.7, radius: 0.18 }, colors: { color: '#a9a69f' } },
};
export const bollardColors = { color: '#2a2e32', bandColor: '#d9d7cc' };

export function bollardMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, bollardKinds, bollardColors);
  const height = read('height', 0.1, 3), radius = read('radius', 0.02, 1), color = tone('color');
  if (kind === 'post') {
    mesh.lathe(0, 0, [[0, radius * 1.3], [0.05, radius * 1.3], [0.07, radius], [height - 0.03, radius], [height, radius * 0.8], [height, 0]], 12, color);
    mesh.lathe(0, 0, [[height - 0.2, radius + 0.004], [height - 0.11, radius + 0.004]], 12, tone('bandColor'));
  } else if (kind === 'dome') {
    mesh.lathe(0, 0, [[0, radius * 1.15], [0.06, radius * 1.15], [0.08, radius], ...sphere(height - radius, radius, 0, 90, 5)], 14, color);
  } else if (kind === 'bell') {
    mesh.lathe(0, 0, [[0, radius], [0.04, radius], [height * 0.45, radius * 0.6], [height * 0.8, radius * 0.34], [height * 0.93, radius * 0.3], [height, radius * 0.16], [height, 0]], 16, color);
  } else {
    mesh.box([-radius, 0, -radius], [radius, height - 0.05, radius], color, false, 'd');
    mesh.box([-radius * 0.82, height - 0.05, -radius * 0.82], [radius * 0.82, height, radius * 0.82], shade(color, 0.92), false, 'd');
  }
  return made(mesh);
}

export const binKinds: PartKinds = {
  drum: { about: 'A round litter bin with a hooded top and an opening all the way round.', numbers: { height: 0.95, radius: 0.28 } },
  slatted: { about: 'A bin in a ring of wooden slats.', numbers: { height: 0.9, radius: 0.3 } },
  box: { about: 'A square bin with a flat roof on four posts.', numbers: { height: 1.05, radius: 0.28 } },
};
export const binColors = { color: '#2f4a3a', slatColor: '#7b5433', topColor: '#1d2023' };

export function binMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, binKinds, binColors);
  const height = read('height', 0.2, 3), radius = read('radius', 0.1, 2), color = tone('color'), dark = tone('topColor');
  if (kind === 'drum') {
    mesh.lathe(0, 0, [[0, radius * 0.92], [0.03, radius], [height * 0.72, radius]], 16, color);
    mesh.lathe(0, 0, [[height * 0.72, radius * 0.9], [height * 0.86, radius * 0.9]], 16, dark);
    mesh.lathe(0, 0, [[height * 0.72, radius], [height * 0.72, radius * 0.9]], 16, color);
    mesh.lathe(0, 0, [[height * 0.86, radius * 0.9], [height * 0.86, radius * 1.04], [height * 0.9, radius * 1.04], ...sphere(height * 0.9, Math.min(radius, height * 0.1), 0, 90, 4).map(([y, r]): [number, number] => [y, r * radius / Math.min(radius, height * 0.1)])], 16, color);
  } else if (kind === 'slatted') {
    const slat = tone('slatColor'), count = 16;
    mesh.lathe(0, 0, [[0, radius * 0.9], [height * 0.93, radius * 0.9], [height * 0.93, 0]], 16, dark);
    for (let i = 0; i < count; i++) {
      const a = (i - 0.36) / count * 2 * Math.PI, b = (i + 0.36) / count * 2 * Math.PI, mid = i / count * 2 * Math.PI;
      const p = (angle: number, y: number): Vec3 => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
      mesh.face([p(a, 0.05), p(b, 0.05), p(b, height * 0.9), p(a, height * 0.9)], shade(slat, i % 2 ? 0.92 : 1), [Math.cos(mid), 0, Math.sin(mid)]);
    }
    mesh.lathe(0, 0, [[height * 0.9, radius * 1.03], [height * 0.96, radius * 1.03], [height * 0.96, radius * 0.75]], 16, dark);
  } else {
    mesh.box([-radius, 0.05, -radius], [radius, height * 0.68, radius], color, false, 'd');
    mesh.box([-radius * 0.9, height * 0.68, -radius * 0.9], [radius * 0.9, height * 0.9, radius * 0.9], dark, false, 'dt');
    for (const x of [-1, 1]) for (const z of [-1, 1]) mesh.box([x * radius - 0.03, 0, z * radius - 0.03], [x * radius + 0.03, height * 0.9, z * radius + 0.03], color, false, 'd');
    mesh.box([-radius * 1.12, height * 0.9, -radius * 1.12], [radius * 1.12, height, radius * 1.12], color);
  }
  return made(mesh);
}

export const hydrantKinds: PartKinds = {
  pillar: { about: 'A fire hydrant: a barrel with a domed top, a hose outlet each side and a larger one in front.', numbers: { height: 0.75, radius: 0.11 } },
};
export const hydrantColors = { color: '#c63a2e', capColor: '#d8d6cf' };

export function hydrantMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, hydrantKinds, hydrantColors);
  const h = read('height', 0.2, 3), r = read('radius', 0.03, 1), color = tone('color'), cap = tone('capColor');
  mesh.lathe(0, 0, [[0, r * 1.5], [0.04, r * 1.5], [0.06, r], [h * 0.62, r], [h * 0.64, r * 1.25], [h * 0.7, r * 1.25], [h * 0.72, r * 1.02],
    ...sphere(h * 0.72, r * 1.02, 0, 70, 4).map(([y, radius]): [number, number] => [h * 0.72 + (y - h * 0.72) * (h * 0.2) / (r * 1.02), radius])], 14, color);
  mesh.lathe(0, 0, [[h * 0.9, r * 0.32], [h, r * 0.32], [h, 0]], 6, cap);
  for (const side of [-1, 1]) tube(mesh, [[side * r * 0.8, h * 0.5, 0], [side * (r + 0.09), h * 0.5, 0]], r * 0.42, cap, 8);
  tube(mesh, [[0, h * 0.45, r * 0.8], [0, h * 0.45, r + 0.1]], r * 0.6, cap, 10);
  return made(mesh);
}

export const bikeRackKinds: PartKinds = {
  hoop: { about: 'A bike rack: a steel hoop, an upside-down U, to lean a bicycle on and lock it to.', numbers: { width: 0.6, height: 0.85, tube: 0.025, count: 1, spacing: 0.9 } },
  wave: { about: 'A rack in one bent tube that goes up and over and under, with room for a bicycle in each bend.', numbers: { width: 0.4, height: 0.85, tube: 0.03, count: 3, spacing: 0.9 } },
  ring: { about: 'A post with a ring through it.', numbers: { width: 0.45, height: 0.9, tube: 0.02, count: 1, spacing: 0.9 } },
};
export const bikeRackColors = { color: '#8e9499' };

/** A bike rack across x, standing at y = 0. `count` hoops or rings stand one behind another, `spacing` apart. */
export function bikeRackMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, bikeRackKinds, bikeRackColors);
  const width = read('width', 0.1, 5), height = read('height', 0.2, 3), bar = read('tube', 0.005, 0.2), count = Math.round(read('count', 1, 40)), spacing = read('spacing', 0.2, 5);
  const color = tone('color'), X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0], r = Math.min(width / 2, height * 0.8);
  if (kind === 'wave') {
    const low = Math.min(0.3, height / 3), start = -count * width + width / 2, path: Vec3[] = [[start, 0, 0]];
    for (let i = 0; i < count; i++) {
      const x = start + i * 2 * width;
      path.push(...arc([x + r, height - r, 0], X, Y, r, 180, 0, 8));
      if (i < count - 1) path.push(...arc([x + width + r, low + r, 0], X, Y, r, 180, 360, 8));
    }
    path.push([start + (count - 1) * 2 * width + width, 0, 0]);
    tube(mesh, path, bar, color);
    return made(mesh);
  }
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) / 2) * spacing;
    if (kind === 'hoop') tube(mesh, [[-r, 0, z], ...arc([0, height - r, z], X, Y, r, 180, 0, 10), [r, 0, z]], bar, color);
    else {
      mesh.lathe(0, z, [[0, 0.07], [0.02, 0.07], [0.03, 0.04], [height, 0.04], [height, 0]], 10, color);
      tube(mesh, arc([0, height * 0.66, z], X, Y, r, 0, 360, 20), bar, color);
    }
  }
  return made(mesh);
}

export const planterKinds: PartKinds = {
  box: { about: 'A long box of concrete filled with soil.', numbers: { length: 1.2, width: 0.5, height: 0.5 } },
  trough: { about: 'A tall planter that parts a pavement from a road or a terrace from a walk.', numbers: { length: 2, width: 0.6, height: 0.75 } },
  round: { about: 'A round bowl, wider at the rim.', numbers: { length: 0.9, width: 0.9, height: 0.55 } },
  timber: { about: 'A raised bed in a frame of timber.', numbers: { length: 1.8, width: 0.9, height: 0.4 }, colors: { color: '#7b5433' } },
};
export const planterColors = { color: '#8c8f92', soilColor: '#3b2d21' };

/** A planter standing at y = 0 with soil in it. `points` are places on its soil for plants. */
export function planterParts(props: Props, node: string): { geometry: Made; points: Places } {
  const { kind, read, tone, mesh } = setUp(props, node, planterKinds, planterColors);
  const length = read('length', 0.2, 30), width = read('width', 0.2, 30), height = read('height', 0.1, 3), color = tone('color'), soil = tone('soilColor');
  const top = height - 0.05, points: Places = { points: [] };
  if (kind === 'round') {
    const r = length / 2;
    mesh.lathe(0, 0, [[0, r * 0.72], [height, r], [height, r - 0.06]], 18, color);
    mesh.lathe(0, 0, [[top, r - 0.06], [top, 0]], 18, soil);
    points.points.push({ position: [0, top, 0] });
    return { geometry: made(mesh), points };
  }
  const wall = kind === 'timber' ? 0.08 : 0.06, x = length / 2, z = width / 2;
  mesh.box([-x, 0, -z], [x, height, -z + wall], color, false, 'd');
  mesh.box([-x, 0, z - wall], [x, height, z], shade(color, 0.96), false, 'd');
  mesh.box([-x, 0, -z + wall], [-x + wall, height, z - wall], shade(color, 0.92), false, 'dfb');
  mesh.box([x - wall, 0, -z + wall], [x, height, z - wall], shade(color, 0.92), false, 'dfb');
  mesh.face([[-x + wall, top, -z + wall], [x - wall, top, -z + wall], [x - wall, top, z - wall], [-x + wall, top, z - wall]], soil, [0, 1, 0]);
  const places = Math.max(1, Math.round((length - 0.3) / 0.45));
  for (let i = 0; i < places; i++) points.points.push({ position: [(i + 0.5) / places * (length - 0.3) - (length - 0.3) / 2, top, 0] });
  return { geometry: made(mesh), points };
}

export const meterKinds: PartKinds = {
  single: { about: 'A parking meter: a post with one head.', numbers: { height: 1.25, heads: 1 } },
  double: { about: 'A post with two heads, for the two spaces it stands between.', numbers: { height: 1.25, heads: 2 } },
};
export const meterColors = { color: '#70757a', headColor: '#3d4347' };

export function meterMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, meterKinds, meterColors);
  const height = read('height', 0.4, 3), heads = Math.round(read('heads', 1, 2)), color = tone('color'), head = tone('headColor');
  mesh.lathe(0, 0, [[0, 0.05], [0.02, 0.05], [0.03, 0.03], [height - 0.26, 0.03]], 8, color);
  if (heads === 2) mesh.box([-0.16, height - 0.3, -0.03], [0.16, height - 0.25, 0.03], color);
  for (const x of heads === 2 ? [-0.1, 0.1] : [0]) {
    mesh.box([x - 0.07, height - 0.26, -0.05], [x + 0.07, height - 0.07, 0.05], head, false, 't');
    mesh.lathe(x, 0, [[height - 0.07, 0.075], [height - 0.03, 0.06], [height, 0.03], [height, 0]], 10, head);
    mesh.face([[x - 0.045, height - 0.2, 0.052], [x + 0.045, height - 0.2, 0.052], [x + 0.045, height - 0.12, 0.052], [x - 0.045, height - 0.12, 0.052]], shade(head, 2.4), [0, 0, 1]);
  }
  return made(mesh);
}

export const signKinds: PartKinds = {
  stop: { about: 'A stop sign: a red octagon with a white edge.', numbers: { height: 2.1, size: 0.75 }, colors: { color: '#b3261e', borderColor: '#f2f0ea', textColor: '#f2f0ea' }, words: { text: 'STOP' } },
  yield: { about: 'A give-way sign: a white triangle, point down, with a red edge.', numbers: { height: 2.1, size: 0.9 }, colors: { color: '#f2f0ea', borderColor: '#b3261e', textColor: '#b3261e' } },
  round: { about: 'A round sign with a red ring: a limit or a ban.', numbers: { height: 2.1, size: 0.6 }, colors: { color: '#f2f0ea', borderColor: '#b3261e' }, words: { text: '30' } },
  panel: { about: 'An upright panel: parking rules, a notice.', numbers: { height: 2.1, size: 0.45 }, colors: { color: '#f2f0ea', borderColor: '#2c6e3f', textColor: '#2c6e3f' }, words: { text: '2 HOUR/PARKING/9AM-6PM' } },
  name: { about: 'Street names: two green blades crossed at the top of a post, one for each street.', numbers: { height: 2.7, size: 0.9 }, colors: { color: '#2c6e3f', borderColor: '#f2f0ea', textColor: '#f2f0ea' }, words: { text: 'MAIN ST', cross: 'OAK AVE' } },
  speed: { about: 'A speed limit: a white panel with a black edge, the number large under the words.', numbers: { height: 2.1, size: 0.6 }, colors: { color: '#f2f0ea', borderColor: '#17181a' }, words: { text: 'SPEED/LIMIT/25' } },
  oneway: { about: 'One way: a white arrow on a black board, pointing toward +x.', numbers: { height: 2.3, size: 0.9 }, colors: { color: '#17181a', borderColor: '#f2f0ea' }, words: { text: 'ONE WAY' } },
  warning: { about: 'A warning: a yellow diamond with a black edge.', numbers: { height: 2.1, size: 0.85 }, colors: { color: '#f0c419', borderColor: '#17181a' }, words: { text: 'SLOW' } },
  bus: { about: 'A bus stop: a blue flag with the stop\'s name or the lines that call.', numbers: { height: 2.3, size: 0.5 }, colors: { color: '#1f5aa8', borderColor: '#f2f0ea', textColor: '#f2f0ea' }, words: { text: 'BUS/STOP' } },
};
export const signColors = { color: '#b3261e', borderColor: '#f2f0ea', poleColor: '#8a8f94', textColor: '#17181a' };
/** The plate of each kind of sign: its corners, how it is turned, its height for its width, how far its corners reach, and how large its letters are for its width. */
const signPlates: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
  stop: [8, 22.5, 1, 1 / Math.cos(Math.PI / 8), 0.27, 0.72], yield: [3, 30, 1, 1.15, 0.09, 0.3], round: [24, 0, 1, 1, 0.3, 0.5], panel: [4, 45, 1.35, Math.SQRT2, 0.17, 0.78],
  speed: [4, 45, 1.25, Math.SQRT2, 0.15, 0.74], oneway: [4, 45, 0.34, Math.SQRT2, 0.085, 0.42], warning: [4, 0, 1, 1, 0.17, 0.5], bus: [4, 45, 1.3, Math.SQRT2, 0.2, 0.74],
};

/**
 * A sign on a post at the origin, facing +z. `height` is how high its lower edge is; `size` is how wide it is.
 * `text` is what is written on it, a `/` starting a new line; a `name` has `cross` as well, for its second blade.
 */
export function signMesh(props: Props, node: string): Made {
  const { kind, read, tone, word, mesh } = setUp(props, node, signKinds, signColors);
  const height = read('height', 0.3, 10), size = read('size', 0.1, 4), color = tone('color'), border = tone('borderColor'), pole = tone('poleColor'), ink = tone('textColor'), r = size / 2;
  const text = word('text');
  if (kind === 'name') {
    // The blades sit on top of the post, one over the other.
    mesh.lathe(0, 0, [[0, 0.03], [height, 0.03], [height, 0]], 8, pole);
    mesh.box([-0.02, height + 0.16, -0.02], [0.02, height + 0.18, 0.02], pole);
    mesh.box([-r, height, -0.012], [r, height + 0.16, 0.012], color);
    mesh.box([-0.012, height + 0.18, -r], [0.012, height + 0.34, r], color);
    // Each blade is read from both its sides.
    for (const way of [1, -1]) {
      written(mesh, text, [0, height + 0.08, way * 0.016], [way, 0, 0], [0, 1, 0], 0.085, ink, size * 0.86);
      written(mesh, word('cross'), [way * 0.016, height + 0.26, 0], [0, 0, -way], [0, 1, 0], 0.085, ink, size * 0.86);
    }
    return made(mesh);
  }
  const [sides, turn, squash, reach, letters, room] = signPlates[kind];
  // The plate is as wide as `size`; its middle is where that puts its lower edge at `height`.
  const radius = r * reach, low = kind === 'yield' || kind === 'round' || kind === 'warning' ? radius : r * squash, middle = height + low;
  mesh.lathe(0, -0.035, [[0, 0.03], [middle + low * 0.6, 0.03], [middle + low * 0.6, 0]], 8, pole);
  plate(mesh, [0, middle, 0], radius, sides, turn, border, squash);
  plate(mesh, [0, middle, 0.003], radius * (kind === 'yield' ? 0.7 : sides === 4 ? 0.9 : 0.86), sides, turn, color, squash);
  const lines = text.split('/'), across: Vec3 = [1, 0, 0], up: Vec3 = [0, 1, 0];
  if (kind === 'oneway') {
    // The arrow: a white bar that ends in a point, and the words on it in the board's own colour.
    const y = low * 0.56, tip = r * 0.9, neck = r * 0.42, z = 0.006;
    mesh.face([[-r * 0.86, middle - y, z], [neck, middle - y, z], [neck, middle + y, z], [-r * 0.86, middle + y, z]], border, [0, 0, 1]);
    mesh.face([[neck, middle - low * 0.82, z], [tip, middle, z], [neck, middle + low * 0.82, z]], border, [0, 0, 1]);
    written(mesh, text, [(neck - r * 0.86) / 2, middle, 0.009], across, up, size * letters, color, size * room * 1.4);
  } else if (kind === 'speed' && lines.length > 1) {
    // The last line is the number, written large.
    written(mesh, lines.slice(0, -1).join('/'), [0, middle + low * 0.44, 0.006], across, up, Math.min(size * letters, low * 0.9 / ((lines.length - 1) * 1.45)), ink, size * room);
    written(mesh, lines[lines.length - 1], [0, middle - low * 0.4, 0.006], across, up, low * 0.62, ink, size * room, 0.2);
  } else {
    written(mesh, text, [0, middle + (kind === 'yield' ? low * 0.12 : 0), 0.006], across, up, Math.min(size * letters, low * 1.5 / (lines.length * 1.45)), ink, size * room, kind === 'stop' || kind === 'round' ? 0.2 : 0.16);
  }
  return made(mesh);
}

export const mailboxKinds: PartKinds = {
  box: { about: 'A post box on four legs with a rounded top and a flap to pull down.', numbers: { height: 1.25, width: 0.5, depth: 0.5 } },
};
export const mailboxColors = { color: '#1e4f8f' };

export function mailboxMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, mailboxKinds, mailboxColors);
  const height = read('height', 0.4, 3), width = read('width', 0.2, 2), depth = read('depth', 0.2, 2), color = tone('color');
  const x = width / 2, z = depth / 2, legs = 0.16, spring = height - x;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh.box([sx * (x - 0.05) - 0.025, 0, sz * (z - 0.05) - 0.025], [sx * (x - 0.05) + 0.025, legs, sz * (z - 0.05) + 0.025], shade(color, 0.6), false, 'dt');
  mesh.box([-x, legs, -z], [x, spring, z], color, false, 't');
  // The top: half a barrel from front to back.
  const ring = arc([0, spring, 0], [1, 0, 0], [0, 1, 0], x, 0, 180, 10);
  for (let i = 0; i < ring.length - 1; i++) {
    const [a, b] = [ring[i], ring[i + 1]];
    mesh.face([[a[0], a[1], -z], [a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], -z]], color, [a[0] + b[0], a[1] + b[1] - 2 * spring, 0]);
  }
  for (const [at, way] of [[z, 1], [-z, -1]] as const) mesh.face(ring.map(([px, py]): Vec3 => [px, py, at]), color, [0, 0, way]);
  mesh.box([-x * 0.78, spring - 0.02, z], [x * 0.78, spring + x * 0.5, z + 0.02], shade(color, 0.8), false, 'b');
  return made(mesh);
}

export const treeGrateKinds: PartKinds = {
  square: { about: 'An iron grate round the foot of a street tree: bars with slots between, and a hole for the trunk.', numbers: { size: 1.2, hole: 0.4, bars: 11 } },
};
export const treeGrateColors = { color: '#35373a' };

/** A grate lying on the ground about the origin. */
export function treeGrateMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, treeGrateKinds, treeGrateColors);
  const size = read('size', 0.4, 5), hole = read('hole', 0, 3), bars = Math.round(read('bars', 2, 60)), color = tone('color');
  const half = size / 2, open = Math.min(hole, size - 0.3) / 2, thick = 0.02, rim = 0.05;
  const bar = (x0: number, x1: number, z0: number, z1: number): void => mesh.box([x0, 0, z0], [x1, thick, z1], color, false, 'd');
  bar(-half, half, -half, -half + rim); bar(-half, half, half - rim, half); bar(-half, -half + rim, -half + rim, half - rim); bar(half - rim, half, -half + rim, half - rim);
  if (open > 0) { bar(-open - rim, open + rim, -open - rim, -open); bar(-open - rim, open + rim, open, open + rim); bar(-open - rim, -open, -open, open); bar(open, open + rim, -open, open); }
  const pitch = (size - 2 * rim) / bars, wide = pitch * 0.55;
  for (let i = 0; i < bars; i++) {
    const z0 = -half + rim + i * pitch + (pitch - wide) / 2, z1 = z0 + wide;
    if (open > 0 && z1 > -open - rim && z0 < open + rim) { bar(-half + rim, -open - rim, z0, z1); bar(open + rim, half - rim, z0, z1); } else bar(-half + rim, half - rim, z0, z1);
  }
  return made(mesh);
}
