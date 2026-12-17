import { type PartKinds, type PartMesh, type Props, setUp, tube, type Vec3 } from '@vim3d/kit';

const TAU = Math.PI * 2;
const CODE = 'invalid-park';

/** Swings: a beam on a splayed frame at each end, and seats hung from it. */
export const swingKinds: PartKinds = {
  pair: { about: 'Two swings on a steel frame, as in most playgrounds.', numbers: { seats: 2, height: 2.4, bay: 1.5, swing: 0 } },
  row: { about: 'A long frame of four swings, with a frame in the middle too.', numbers: { seats: 4, height: 2.5, bay: 1.5, swing: 0 } },
  tot: { about: 'A low frame of two bucket seats for small children.', numbers: { seats: 2, height: 1.9, bay: 1.3, swing: 0 }, choices: { seat: 'bucket' } },
};
export const swingChoices = { seat: ['belt', 'bucket'] } as const;
export const swingColors = { color: '#bac2bf', seatColor: '#2f3a44', chain: '#6d7478' };

export function swings(props: Props, node: string, kinds: PartKinds = swingKinds): PartMesh {
  const { read, tone, pick, mesh } = setUp(props, node, kinds, swingColors, CODE);
  const seats = Math.round(read('seats', 1, 12)), height = read('height', 1.2, 6), bay = read('bay', 0.8, 4), angle = read('swing', -80, 80) * Math.PI / 180;
  const bucket = pick('seat', swingChoices.seat) === 'bucket', steel = tone('color'), length = seats * bay, half = length / 2, splay = height * 0.36, bar = 0.045;
  // The beam, and a frame of two legs at each end; a long one has a frame every two seats.
  tube(mesh, [[-half, height, 0], [half, height, 0]], bar * 1.15, steel, 8);
  const frames = [-half, half];
  for (let i = 2; i < seats; i += 2) frames.push(-half + i * bay);
  for (const x of frames) for (const way of [-1, 1]) tube(mesh, [[x, height, 0], [x, 0.02, way * splay]], bar, steel, 6);
  // Each seat hangs on two chains, `swing` degrees forward of straight down, turned about the beam.
  const drop = height - (bucket ? 0.42 : 0.5), sin = Math.sin(angle), cos = Math.cos(angle);
  const at = (x: number, down: number, out: number): Vec3 => [x, height - down * cos + out * sin, down * sin + out * cos];
  for (let i = 0; i < seats; i++) {
    const x = -half + (i + 0.5) * bay, wide = bucket ? 0.17 : 0.23;
    for (const side of [-1, 1]) tube(mesh, [at(x + side * wide, 0, 0), at(x + side * wide, drop, 0)], 0.012, tone('chain'), 4);
    if (bucket) {
      // A bucket: a seat with a back and a front, and a bar between the legs.
      tube(mesh, [at(x - wide, drop, 0), at(x + wide, drop, 0)], 0.03, tone('seatColor'), 6);
      for (const out of [-0.14, 0.14]) tube(mesh, [at(x - wide, drop - 0.2, out), at(x - wide, drop, out * 0.6), at(x + wide, drop, out * 0.6), at(x + wide, drop - 0.2, out)], 0.035, tone('seatColor'), 6);
      tube(mesh, [at(x - wide, drop - 0.2, -0.14), at(x - wide, drop - 0.2, 0.14)], 0.03, tone('seatColor'), 6);
      tube(mesh, [at(x + wide, drop - 0.2, -0.14), at(x + wide, drop - 0.2, 0.14)], 0.03, tone('seatColor'), 6);
    } else {
      // A belt: a strap that sags between its chains.
      tube(mesh, [at(x - wide, drop, 0), at(x - wide * 0.5, drop + 0.05, 0), at(x + wide * 0.5, drop + 0.05, 0), at(x + wide, drop, 0)], 0.045, tone('seatColor'), 6);
    }
  }
  return mesh.mesh;
}

/** Things to climb: a dome of bars, a mast with a net of rope, a ramp of bars that winds upward. */
export const climberKinds: PartKinds = {
  dome: { about: 'A dome of steel bars to climb over, open underneath.', numbers: { radius: 2, height: 1.8, bars: 10, rings: 3 } },
  net: { about: 'A mast with a net of rope from its top to the ground all round.', numbers: { radius: 2.6, height: 4.2, bars: 8, rings: 4 }, choices: { form: 'net' }, colors: { net: '#c2452f' } },
  helix: { about: 'Two rails that wind upward round an open middle, with rungs between them.', numbers: { radius: 2.2, height: 2.2, bars: 24, rings: 1 }, choices: { form: 'helix' } },
};
export const climberChoices = { form: ['dome', 'net', 'helix'] } as const;
export const climberColors = { color: '#bac2bf', net: '#417185' };

export function climber(props: Props, node: string, kinds: PartKinds = climberKinds): PartMesh {
  const { read, tone, pick, mesh } = setUp(props, node, kinds, climberColors, CODE);
  const radius = read('radius', 0.6, 12), height = read('height', 0.6, 14), bars = Math.round(read('bars', 4, 48)), rings = Math.round(read('rings', 1, 10));
  const steel = tone('color'), rope = tone('net'), form = pick('form', climberChoices.form);
  const round = (r: number, y: number, turn = 0): Vec3[] => Array.from({ length: bars + 1 }, (_, i): Vec3 => [r * Math.cos(i / bars * TAU + turn), y, r * Math.sin(i / bars * TAU + turn)]);
  if (form === 'dome') {
    // Rings at even heights on a half ball squashed to `height`, and a bar down from the top through each corner.
    const level = (n: number): [number, number] => [radius * Math.cos(n / (rings + 1) * Math.PI / 2), 0.03 + (height - 0.03) * Math.sin(n / (rings + 1) * Math.PI / 2)];
    for (let n = 0; n <= rings; n++) tube(mesh, round(...level(n)), 0.028, steel, 5);
    for (let i = 0; i < bars; i++) tube(mesh, Array.from({ length: rings + 2 }, (_, n): Vec3 => { const [r, y] = level(n); return [r * Math.cos(i / bars * TAU), y, r * Math.sin(i / bars * TAU)]; }), 0.028, steel, 5);
  } else if (form === 'net') {
    tube(mesh, [[0, 0, 0], [0, height, 0]], 0.09, steel, 8);
    tube(mesh, round(radius, 0.12), 0.04, steel, 5);
    for (let i = 0; i < bars; i++) tube(mesh, [[0, height * 0.97, 0], [radius * Math.cos(i / bars * TAU), 0.12, radius * Math.sin(i / bars * TAU)]], 0.02, rope, 4);
    // Rope rings between the ropes, each a little lower where it hangs.
    for (let n = 1; n <= rings; n++) { const t = n / (rings + 1); tube(mesh, round(radius * t, 0.12 + (height * 0.97 - 0.12) * (1 - t)), 0.014, rope, 4); }
  } else {
    // One turn and a half: the outer rail, an inner one lower down, a rung at each step and a post every fourth.
    const turns = 1.5, point = (i: number, outer: boolean): Vec3 => { const a = i / bars * TAU * turns; return [(outer ? radius : radius * 0.5) * Math.cos(a), Math.max(0.1, 0.15 + height * i / bars - (outer ? 0 : 0.2)), (outer ? radius : radius * 0.5) * Math.sin(a)]; };
    for (const outer of [true, false]) tube(mesh, Array.from({ length: bars + 1 }, (_, i) => point(i, outer)), outer ? 0.05 : 0.04, steel, 6);
    for (let i = 0; i <= bars; i++) {
      tube(mesh, [point(i, true), point(i, false)], 0.02, rope, 4);
      if (i % 4 === 0) { const [x, y, z] = point(i, true); tube(mesh, [[x * 0.92, 0.05, z * 0.92], [x, y, z]], 0.045, steel, 6); }
    }
  }
  return mesh.mesh;
}

/** A slide: a platform on posts, a ladder up to it and a chute down from it toward +x. */
export const slideKinds: PartKinds = {
  straight: { about: 'A straight slide from a platform, with a ladder behind.', numbers: { height: 1.8, length: 3.4, width: 0.6, bumps: 0 } },
  wave: { about: 'A long slide with a bump halfway down.', numbers: { height: 2.2, length: 4.6, width: 0.6, bumps: 1 } },
  tot: { about: 'A low, wide slide for small children.', numbers: { height: 0.9, length: 1.8, width: 0.8, bumps: 0 } },
};
export const slideColors = { color: '#bac2bf', chute: '#d8a03a', deck: '#aaa999' };

export function slide(props: Props, node: string, kinds: PartKinds = slideKinds): PartMesh {
  const { read, tone, mesh } = setUp(props, node, kinds, slideColors, CODE);
  const height = read('height', 0.4, 8), length = read('length', 0.8, 30), width = read('width', 0.3, 3), bumps = Math.round(read('bumps', 0, 4));
  const steel = tone('color'), chute = tone('chute'), half = width / 2, deck = 0.9;
  // The platform at the top, on four posts that rise into a rail round it.
  mesh.box([-deck, height - 0.06, -half - 0.05], [0, height, half + 0.05], tone('deck'));
  for (const x of [-deck + 0.04, -0.04]) for (const z of [-half - 0.02, half + 0.02]) tube(mesh, [[x, 0, z], [x, height + 0.85, z]], 0.035, steel, 6);
  for (const z of [-half - 0.02, half + 0.02]) tube(mesh, [[-deck + 0.04, height + 0.85, z], [-0.04, height + 0.85, z]], 0.03, steel, 6);
  // A ladder up the back.
  const foot = -deck - height * 0.28;
  for (const z of [-half * 0.7, half * 0.7]) tube(mesh, [[foot, 0.02, z], [-deck, height, z]], 0.03, steel, 6);
  for (let n = 1; n * 0.28 < height; n++) { const t = n * 0.28 / height; tube(mesh, [[foot + (-deck - foot) * t, n * 0.28, -half * 0.7], [foot + (-deck - foot) * t, n * 0.28, half * 0.7]], 0.022, steel, 5); }
  // The chute: its floor and a wall each side, down to a flat run-out, with `bumps` rises on the way.
  const steps = 14 + bumps * 8, run = length * 0.14;
  const floor = (t: number): [number, number] => { const x = t * length, fall = Math.min(1, x / (length - run)); return [x, 0.28 + (height - 0.28) * (1 - fall) ** 1.15 + Math.sin(fall * TAU * bumps) * 0.09 * Math.sin(fall * Math.PI)]; };
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = floor(i / steps), [bx, by] = floor((i + 1) / steps);
    mesh.face([[ax, ay, -half], [bx, by, -half], [bx, by, half], [ax, ay, half]], chute, [0, 1, 0]);
    mesh.face([[ax, ay - 0.03, -half], [bx, by - 0.03, -half], [bx, by - 0.03, half], [ax, ay - 0.03, half]], chute, [0, -1, 0]);
    for (const z of [-half, half]) {
      mesh.face([[ax, ay - 0.03, z], [bx, by - 0.03, z], [bx, by + 0.16, z], [ax, ay + 0.16, z]], chute, [0, 0, z]);
      mesh.face([[ax, ay - 0.03, z * 0.94], [bx, by - 0.03, z * 0.94], [bx, by + 0.16, z * 0.94], [ax, ay + 0.16, z * 0.94]], chute, [0, 0, -z]);
    }
  }
  // A leg under the run-out.
  for (const z of [-half * 0.8, half * 0.8]) tube(mesh, [[length - run * 0.5, 0, z], [length - run * 0.5, 0.26, z]], 0.03, steel, 6);
  return mesh.mesh;
}

/** The fence round a playground: along x from the origin, with a gap for a gate. A scene's own fences are `geo:fence` of `@vim3d/buildings`. */
export const fenceKinds: PartKinds = {
  bars: { about: 'A fence of upright steel bars between two rails, a stouter post every so often.', numbers: { length: 8, height: 1, every: 0.2, post: 1.8, gate: 0, gateAt: 0.5 } },
  rails: { about: 'A fence of timber posts and two rails, as round a paddock or a park.', numbers: { length: 8, height: 1.1, every: 0, post: 2.2, gate: 0, gateAt: 0.5 }, colors: { color: '#8a6f4d' } },
  low: { about: 'A low hoop rail along the edge of a lawn or a bed.', numbers: { length: 8, height: 0.45, every: 0, post: 1.2, gate: 0, gateAt: 0.5 } },
};
export const fenceColors = { color: '#626763' };

export function fence(props: Props, node: string, kinds: PartKinds = fenceKinds): PartMesh {
  const { read, tone, mesh, invalid } = setUp(props, node, kinds, fenceColors, CODE);
  const length = read('length', 0.5, 2000), height = read('height', 0.2, 6), every = read('every', 0, 5), post = read('post', 0.5, 20), gate = read('gate', 0, 20), gateAt = read('gateAt', 0, 1);
  if (gate >= length) return invalid('gate must be less than length');
  const color = tone('color'), from = (length - gate) * gateAt;
  // What stands either side of the gate.
  const spans: [number, number][] = gate > 0 ? [[0, from], [from + gate, length]] : [[0, length]];
  for (const [a, b] of spans) {
    if (b - a < 0.05) continue;
    const posts = Math.max(1, Math.round((b - a) / post));
    for (let n = 0; n <= posts; n++) { const x = a + (b - a) * n / posts; mesh.box([Math.max(0, x - 0.035), 0, -0.035], [Math.min(length, x + 0.035), height + 0.03, 0.035], color, false, 'd'); }
    for (const h of [height * 0.94, height * 0.16]) mesh.box([a, h - 0.02, -0.02], [b, h + 0.02, 0.02], color);
    if (every > 0) {
      const count = Math.max(1, Math.round((b - a) / every));
      for (let k = 1; k < count; k++) { const x = a + (b - a) * k / count; mesh.box([x - 0.009, height * 0.16, -0.009], [x + 0.009, height * 0.94, 0.009], color, false, 'td'); }
    }
  }
  return mesh.mesh;
}
