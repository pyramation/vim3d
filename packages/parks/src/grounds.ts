import { chance, colorOf, Mesh, type PartKinds, type PartMesh, type Props, setUp, tube, type Vec3 } from '@vim3d/kit';
import { personColors, personMesh } from '@vim3d/people';

import { climber, fence, slide, swings } from './play.js';

const TAU = Math.PI * 2;
const CODE = 'invalid-park';

/** A playground: a soft floor with a fence round it and a gate, and things to play on set out on it. */
export const playgroundKinds: PartKinds = {
  neighbourhood: { about: 'A playground for a block: swings, a slide, something to climb and a few stepping pods.', numbers: { width: 22, depth: 15, swings: 1, slides: 1, climbers: 1, pods: 5, fence: 1, gate: 1.6, seed: 0 } },
  pocket: { about: 'A small playground in a corner of a park: swings and a slide.', numbers: { width: 12, depth: 9, swings: 1, slides: 1, climbers: 0, pods: 3, fence: 1, gate: 1.4, seed: 0 } },
  adventure: { about: 'A large playground with two of everything and room to run.', numbers: { width: 34, depth: 22, swings: 2, slides: 2, climbers: 3, pods: 9, fence: 1.1, gate: 2.4, seed: 0 }, choices: { surface: 'bark' } },
};
export const playgroundChoices = { surface: ['rubber', 'sand', 'bark'] } as const;
export const playgroundColors = { floor: '#758660', track: '#728f9e', podColor: '#c7b996', color: '#bac2bf', fenceColor: '#626763' };
const floors: Readonly<Record<string, string>> = { rubber: '#758660', sand: '#d9c9a0', bark: '#7a5a3c' };

export function playground(props: Props, node: string, kinds: PartKinds = playgroundKinds): PartMesh {
  const { read, tone, pick, mesh, invalid } = setUp(props, node, kinds, playgroundColors, CODE);
  const width = read('width', 4, 200), depth = read('depth', 4, 200), seed = read('seed', 0, 1e9), high = read('fence', 0, 4), gate = read('gate', 0, 10);
  const counts = { swings: Math.round(read('swings', 0, 8)), slides: Math.round(read('slides', 0, 8)), climbers: Math.round(read('climbers', 0, 8)) }, pods = Math.round(read('pods', 0, 40));
  if (gate >= width) return invalid('gate must be less than width');
  const surface = pick('surface', playgroundChoices.surface), hw = width / 2, hd = depth / 2;
  // The floor: the colour of what it is made of, unless one is set.
  mesh.box([-hw, 0, -hd], [hw, 0.04, hd], typeof props.floor === 'string' ? tone('floor') : colorOf({}, 'floor', floors[surface], invalid), false, 'd');
  // The fence on all four sides, its gate in the middle of the front (+z).
  if (high > 0) {
    const side = (length: number, origin: Vec3, x: Vec3, z: Vec3, gap: number): void => mesh.place(fence({ kind: 'bars', length, height: high, gate: gap, color: props.fenceColor ?? playgroundColors.fenceColor }, node), origin, x, [0, 1, 0], z);
    // Set in by half a post, so that nothing is outside the floor.
    const fw = hw - 0.04, fd = hd - 0.04;
    side(fw * 2, [-fw, 0.04, fd], [1, 0, 0], [0, 0, 1], gate);
    side(fw * 2, [fw, 0.04, -fd], [-1, 0, 0], [0, 0, -1], 0);
    side(fd * 2, [-fw, 0.04, -fd], [0, 0, 1], [-1, 0, 0], 0);
    side(fd * 2, [fw, 0.04, fd], [0, 0, -1], [1, 0, 0], 0);
  }
  // What there is to play on, in an order the seed chooses, set out from left to right with a pad under each.
  const things = (Object.keys(counts) as (keyof typeof counts)[]).flatMap(name => Array.from({ length: counts[name] }, () => name)).map((name, i) => ({ name, at: chance(i, 11, seed) })).sort((a, b) => a.at - b.at);
  const room = (width - 2) / Math.max(1, things.length), reach = Math.min(room, depth - 2) / 2;
  if (things.length && reach < 1.1) return invalid(`width and depth are too small for ${things.length} things to play on: each needs about 2.5 by 2.5`);
  const steel = props.color ?? playgroundColors.color;
  things.forEach(({ name }, i) => {
    const x = -hw + 1 + room * (i + 0.5), z = (chance(i, 13, seed) - 0.5) * Math.max(0, depth - 2 - reach * 2) - Math.min(1, depth * 0.06), turn = (chance(i, 17, seed) - 0.5) * 0.5;
    const cos = Math.cos(turn), sin = Math.sin(turn), frame: [Vec3, Vec3, Vec3] = [[cos, 0, -sin], [0, 1, 0], [sin, 0, cos]];
    const size = Math.min(1, reach / 2.6);
    const part = name === 'swings' ? swings({ kind: 'pair', color: steel, bay: 1.5 * Math.min(1, reach / 1.6) }, node)
      : name === 'slides' ? slide({ kind: chance(i, 19, seed) < 0.5 ? 'straight' : 'wave', color: steel, length: Math.min(3.4, reach * 1.5), height: Math.min(1.8, reach * 0.9) }, node)
        : climber({ kind: (['dome', 'net', 'helix'] as const)[Math.floor(chance(i, 23, seed) * 3)], color: steel, radius: 2 * size, height: 2.2 * size }, node);
    plateOn(mesh, x, z, reach * 0.98, tone('track'));
    mesh.place(part, [x - (name === 'slides' ? cos * reach * 0.3 : 0), 0.05, z], ...frame);
  });
  // Stepping pods: low rounded stumps of several heights, scattered along the front.
  for (let i = 0; i < pods; i++) {
    const x = (chance(i, 29, seed) - 0.5) * (width - 2.4), z = hd - 1.4 - chance(i, 31, seed) * Math.min(2.2, depth * 0.2), h = 0.2 + (i % 3) * 0.14;
    mesh.lathe(x, z, [[0.04, 0.3], [h * 0.8, 0.3], [h, 0.24], [h, 0]], 10, tone('podColor'));
  }
  return mesh.mesh;
}
/** A round pad on the floor. */
function plateOn(mesh: Mesh, x: number, z: number, radius: number, color: [number, number, number]): void {
  mesh.lathe(x, z, [[0.04, radius], [0.052, radius], [0.052, 0]], 28, color);
}

/** A fountain: a pool with a rim, and water in it and rising from it. */
export const fountainKinds: PartKinds = {
  basin: { about: 'A round pool with a low rim to sit on and one jet in the middle.', numbers: { radius: 3.2, rim: 0.45, wall: 0.4, tiers: 0, jets: 1, spray: 2.4 } },
  tiered: { about: 'A pool with a stem that carries two bowls, water falling from each to the next.', numbers: { radius: 2.6, rim: 0.5, wall: 0.35, tiers: 2, jets: 1, spray: 0.6 } },
  square: { about: 'A square pool in a plaza, a row of jets along it.', numbers: { radius: 4, rim: 0.4, wall: 0.5, tiers: 0, jets: 5, spray: 1.5 }, choices: { plan: 'square' } },
};
export const fountainChoices = { plan: ['round', 'square'] } as const;
export const fountainColors = { color: '#a8a195', water: '#3f7f95', sprayColor: '#dfeef2' };

export function fountain(props: Props, node: string, kinds: PartKinds = fountainKinds): { stone: PartMesh; water: PartMesh } {
  const { read, tone, pick, mesh } = setUp(props, node, kinds, fountainColors, CODE);
  const radius = read('radius', 0.5, 60), rim = read('rim', 0.1, 3), wall = read('wall', 0.08, 5), tiers = Math.round(read('tiers', 0, 4)), jets = Math.round(read('jets', 0, 40)), spray = read('spray', 0, 30);
  const square = pick('plan', fountainChoices.plan) === 'square', stone = tone('color'), water = new Mesh(), wet = tone('water'), white = tone('sprayColor'), inner = Math.max(0.1, radius - wall), level = rim * 0.78;
  if (square) {
    // Four walls round a square pool, and a floor.
    for (const [a, b] of [[[-radius, -radius], [radius, -inner]], [[-radius, inner], [radius, radius]], [[-radius, -inner], [-inner, inner]], [[inner, -inner], [radius, inner]]]) mesh.box([a[0], 0, a[1]], [b[0], rim, b[1]], stone, false, 'd');
    mesh.box([-inner, 0, -inner], [inner, 0.05, inner], stone, false, 'd');
    water.box([-inner, 0.05, -inner], [inner, level, inner], wet, false, 'dlrfb');
  } else {
    mesh.lathe(0, 0, [[0, radius], [rim, radius], [rim, inner], [0.05, inner], [0.05, 0]], 32, stone);
    water.lathe(0, 0, [[level, inner], [level, 0]], 32, wet);
  }
  // A stem with bowls, each smaller than the one below, water lying in each and falling from its lip.
  let top = level;
  if (tiers > 0) {
    const stem = Math.max(0.12, radius * 0.07);
    for (let n = 1; n <= tiers; n++) {
      const y = rim + n * radius * 0.42, bowl = inner * Math.max(0.2, 0.62 - 0.22 * (n - 1)), deep = bowl * 0.22;
      mesh.lathe(0, 0, [[top, stem], [y - deep, stem], [y - deep, stem * 1.6], [y, bowl], [y - 0.04, bowl * 0.94], [y - deep + 0.04, stem * 1.2]], 20, stone);
      water.lathe(0, 0, [[y - 0.05, bowl * 0.93], [y - 0.05, 0]], 20, wet);
      // The fall: eight thin streams from the lip down to the water below.
      for (let k = 0; k < 8; k++) { const a = (k + 0.5 * n) / 8 * TAU; tube(water, [[bowl * Math.cos(a), y - 0.03, bowl * Math.sin(a)], [bowl * 1.04 * Math.cos(a), top, bowl * 1.04 * Math.sin(a)]], Math.max(0.015, radius * 0.008), white, 4); }
      top = y - 0.05;
    }
  }
  // Jets: one in the middle, or a row (in a square pool) or a ring (in a round one), each a column that spreads at its top.
  for (let i = 0; i < jets && spray > 0; i++) {
    const t = jets === 1 ? 0 : i / (jets - 1) - 0.5, a = i / jets * TAU;
    const [x, z] = jets === 1 ? [0, 0] : square ? [t * inner * 1.5, 0] : [Math.cos(a) * inner * 0.6, Math.sin(a) * inner * 0.6];
    const base = jets === 1 ? top : level, thick = Math.max(0.03, spray * 0.03);
    water.lathe(x, z, [[base, thick], [base + spray * 0.85, thick * 0.6], [base + spray, thick * 1.3], [base + spray * 0.94, thick * 2.1], [base + spray * 0.86, thick * 1.5]], 8, white);
  }
  return { stone: mesh.mesh, water: water.mesh };
}

/** A monument: steps, a base, and on it a figure, a column with a figure on top, or a needle of stone. */
export const monumentKinds: PartKinds = {
  statue: { about: 'A bronze figure, larger than life, on a block of stone with steps round it.', numbers: { height: 6, base: 2.6, width: 2.2, steps: 2, figure: 3 } },
  column: { about: 'A tall column on a stepped base, a figure at its top.', numbers: { height: 24, base: 3.4, width: 4.2, steps: 3, figure: 3.4 }, choices: { form: 'column' } },
  obelisk: { about: 'A four-sided needle of stone that comes to a point, on a square base.', numbers: { height: 16, base: 2.2, width: 2.6, steps: 2, figure: 0 }, choices: { form: 'obelisk' } },
};
export const monumentChoices = { form: ['block', 'column', 'obelisk'], pose: ['idle', 'wave', 'look-up', 'stroll'] } as const;
export const monumentColors = { color: '#aaa39b', bronze: '#343e35' };

export function monument(props: Props, node: string, kinds: PartKinds = monumentKinds): PartMesh {
  const { read, tone, pick, mesh, invalid } = setUp(props, node, kinds, monumentColors, CODE);
  const height = read('height', 1, 200), base = read('base', 0.2, 60), width = read('width', 0.4, 60), steps = Math.round(read('steps', 0, 8)), figure = read('figure', 0, 40);
  const form = pick('form', monumentChoices.form), pose = pick('pose', monumentChoices.pose), stone = tone('color'), half = width / 2;
  if (base + figure >= height + 1e-9 && form !== 'block') return invalid('height must be more than base and figure together');
  // Steps round the base, each a hand lower and a tread wider.
  for (let n = 0; n < steps; n++) { const out = half + (steps - n) * 0.36; mesh.box([-out, n * 0.17, -out], [out, (n + 1) * 0.17, out], stone, false, 'd'); }
  const ground = steps * 0.17;
  // The base: a block with a plinth below and a cap above.
  mesh.box([-half, ground, -half], [half, ground + base * 0.12, half], stone);
  mesh.box([-half * 0.88, ground + base * 0.12, -half * 0.88], [half * 0.88, ground + base * 0.9, half * 0.88], stone);
  mesh.box([-half * 0.96, ground + base * 0.9, -half * 0.96], [half * 0.96, ground + base, half * 0.96], stone);
  let top = ground + base;
  if (form === 'column') {
    const shaft = height - figure - top, r = Math.min(half * 0.42, shaft * 0.09);
    mesh.lathe(0, 0, [[top, r * 1.5], [top + shaft * 0.03, r * 1.5], [top + shaft * 0.05, r], [top + shaft * 0.93, r * 0.86], [top + shaft * 0.95, r * 1.35], [top + shaft, r * 1.35], [top + shaft, 0]], 18, stone);
    top += shaft;
  } else if (form === 'obelisk') {
    const shaft = height - top, a = half * 0.5, b = a * 0.62, tip = top + shaft * 0.92;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const corner = (r: number, y: number, way: number): Vec3 => (sx ? [sx * r, y, way * r] : [way * r, y, sz * r]);
      mesh.face([corner(a, top, -1), corner(a, top, 1), corner(b, tip, 1), corner(b, tip, -1)], stone, [sx, 0.1, sz]);
      mesh.face([corner(b, tip, -1), corner(b, tip, 1), [0, top + shaft, 0]], stone, [sx, 0.5, sz]);
    }
    top += shaft;
  }
  // The figure: a person of the people package, every part of it bronze.
  if (figure > 0 && form !== 'obelisk') {
    const bronze = typeof props.bronze === 'string' ? props.bronze : monumentColors.bronze;
    // A person is made life-size and enlarged: larger than life, it keeps its proportions.
    const person = personMesh({ kind: 'professional', pose, height: 1.8, carries: 'none', bag: 'none', glasses: 'none', ...Object.fromEntries(Object.keys(personColors).map(name => [name, bronze])) }, node), by = figure / 1.8;
    mesh.add({ ...person, positions: person.positions.map(value => value * by), glass: [] } as PartMesh, [0, top, 0]);
  }
  return mesh.mesh;
}

/** Steps and paving. */
export const stepsKinds: PartKinds = {
  flight: { about: 'A flight of steps up to a door or a terrace, a low wall each side.', numbers: { width: 3, rise: 1.2, steps: 7, tread: 0.32 } },
  terrace: { about: 'Wide, shallow steps across the front of a plaza, to sit on as much as to climb.', numbers: { width: 16, rise: 0.9, steps: 5, tread: 0.6 }, choices: { sides: 'open' } },
  ramp: { about: 'A ramp beside steps, for wheels.', numbers: { width: 1.6, rise: 0.9, steps: 1, tread: 10 }, choices: { sides: 'rails' } },
};
export const stepsChoices = { sides: ['walls', 'open', 'rails'] } as const;
export const stepsColors = { color: '#b0a99c', rail: '#3b4144' };

export function steps(props: Props, node: string, kinds: PartKinds = stepsKinds): PartMesh {
  const { read, tone, pick, mesh } = setUp(props, node, kinds, stepsColors, CODE);
  const width = read('width', 0.5, 200), rise = read('rise', 0.1, 30), count = Math.round(read('steps', 1, 200)), tread = read('tread', 0.15, 60);
  const sides = pick('sides', stepsChoices.sides), stone = tone('color'), half = width / 2, run = count * tread;
  // They climb toward -z: the foot is at z = 0 and the top `rise` up, `steps` treads back.
  if (count === 1) {
    // One long tread is a ramp.
    mesh.face([[-half, 0, 0], [half, 0, 0], [half, rise, -run], [-half, rise, -run]], stone, [0, 1, 0.2]);
    for (const x of [-half, half]) mesh.face([[x, 0, 0], [x, rise, -run], [x, 0, -run]], stone, [x, 0, 0]);
    mesh.face([[-half, 0, -run], [half, 0, -run], [half, rise, -run], [-half, rise, -run]], stone, [0, 0, -1]);
  } else for (let n = 0; n < count; n++) mesh.box([-half, 0, -(n + 1) * tread], [half, (n + 1) * rise / count, -n * tread], stone, false, 'd');
  if (sides === 'walls') for (const x of [-half - 0.3, half]) mesh.box([x, 0, -run], [x + 0.3, rise + 0.45, 0.25], stone, false, 'd');
  if (sides === 'rails') for (const x of [-half + 0.06, half - 0.06]) {
    tube(mesh, [[x, 0.95, 0], [x, 0.95 + rise, -run]], 0.025, tone('rail'), 6);
    for (let n = 0; n <= Math.max(1, Math.round(run / 1.5)); n++) { const t = n / Math.max(1, Math.round(run / 1.5)); tube(mesh, [[x, rise * t, -run * t], [x, 0.95 + rise * t, -run * t]], 0.02, tone('rail'), 5); }
  }
  return mesh.mesh;
}

export const plazaKinds: PartKinds = {
  square: { about: 'A paved square: panels of stone between darker bands, a border all round.', numbers: { width: 30, depth: 24, panel: 3, band: 0.25, border: 0.6, raised: 0, seed: 0 } },
  court: { about: 'A court paved in two stones, like a chessboard.', numbers: { width: 18, depth: 18, panel: 1.5, band: 0, border: 0.5, raised: 0, seed: 0 }, choices: { paving: 'checker' } },
  terrace: { about: 'A terrace raised above the ground, steps down across its whole front.', numbers: { width: 30, depth: 16, panel: 2.4, band: 0.2, border: 0.5, raised: 0.9, seed: 0 } },
};
export const plazaChoices = { paving: ['panels', 'checker', 'plain'] } as const;
export const plazaColors = { color: '#b9b2a4', bandColor: '#7d776c', borderColor: '#8f897d' };

export function plaza(props: Props, node: string, kinds: PartKinds = plazaKinds): PartMesh {
  const { read, tone, pick, mesh, invalid } = setUp(props, node, kinds, plazaColors, CODE);
  const width = read('width', 2, 1000), depth = read('depth', 2, 1000), panel = read('panel', 0.3, 50), band = read('band', 0, 5), border = read('border', 0, 20), raised = read('raised', 0, 20), seed = read('seed', 0, 1e9);
  const paving = pick('paving', plazaChoices.paving), hw = width / 2, hd = depth / 2, y = raised, stone = tone('color'), dark = tone('bandColor');
  if (border * 2 >= Math.min(width, depth)) return invalid('border must be less than half its width and its depth');
  if (band >= panel) return invalid('band must be less than panel');
  // The slab it lies on, and the border round it.
  mesh.box([-hw, 0, -hd], [hw, y + 0.06, hd], tone('borderColor'), false, 'd');
  const iw = hw - border, id = hd - border, cols = Math.max(1, Math.round(iw * 2 / panel)), rows = Math.max(1, Math.round(id * 2 / panel)), cw = iw * 2 / cols, cd = id * 2 / rows;
  if (paving === 'plain') mesh.box([-iw, y + 0.06, -id], [iw, y + 0.07, id], stone, false, 'dlrfb');
  else {
    // A darker ground under the panels shows between them as bands.
    if (paving === 'panels' && band > 0) mesh.box([-iw, y + 0.06, -id], [iw, y + 0.064, id], dark, false, 'dlrfb');
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const gap = paving === 'panels' ? band / 2 : 0, shade = paving === 'checker' ? ((c + r) % 2 ? dark : stone) : stone.map(v => v * (0.94 + chance(c, r, seed) * 0.1)) as [number, number, number];
      mesh.box([-iw + c * cw + gap, y + 0.06, -id + r * cd + gap], [-iw + (c + 1) * cw - gap, y + 0.07, -id + (r + 1) * cd - gap], shade, false, 'dlrfb');
    }
  }
  // Raised, it has steps down across its front (+z).
  if (raised > 0) {
    const count = Math.max(1, Math.round(raised / 0.16));
    mesh.add(steps({ kind: 'terrace', width, rise: raised, steps: count, tread: 0.4, color: props.borderColor ?? plazaColors.borderColor }, node), [0, 0, hd + count * 0.4]);
  }
  return mesh.mesh;
}
