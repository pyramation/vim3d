import { type Made, made, Mesh, type PartKinds, type Props, setUp, type Vec3 } from '@vim3d/kit';

/** Kinds of viaduct: a deck carried over the ground on piers or on arches, with a road, rails or a path on it. */
export const viaductKinds: PartKinds = {
  road: {
    about: 'A concrete road viaduct on piers: a lane each way between low walls.',
    numbers: { length: 120, width: 10.5, height: 9, piers: 24, pier: 1.6, depth: 1.3, lanes: 1, lane: 3.5, tracks: 0, far: 0 },
  },
  rail: {
    about: 'A railway viaduct on piers: two tracks on a bed of stone.',
    numbers: { length: 120, width: 9.6, height: 10.5, piers: 24, pier: 1.8, depth: 1.35, lanes: 0, lane: 3.5, tracks: 2, far: 0 },
    choices: { parapet: 'bars' },
  },
  arches: {
    about: 'A viaduct of stone arches, a path along its top.',
    numbers: { length: 120, width: 6, height: 14, piers: 15, pier: 2.4, depth: 1, lanes: 0, lane: 3.5, tracks: 0, far: 0 },
    choices: { form: 'arches' }, colors: { color: '#a59a88', paving: '#8f8676' },
  },
};

export const viaductChoices = { form: ['beams', 'arches'], parapet: ['wall', 'bars', 'none'] } as const;
export const viaductColors = { color: '#b4b0a8', road: '#464344', line: '#e6dfcc', center: '#e0b34b', paving: '#9c958a', ballast: '#6e675f', rail: '#5a5550', sleeper: '#4a3f36' };

export interface BuiltViaduct { full: Made; plain: Made; far: number }

/** A viaduct along x, centred on the origin, the ground at y = 0 and the top of its deck at `height`. */
export function viaductBuilt(props: Props, node: string, kinds: PartKinds = viaductKinds): BuiltViaduct {
  const { read, tone, pick, invalid } = setUp(props, node, kinds, viaductColors, 'invalid-structure');
  const length = read('length', 4, 5000), width = read('width', 1, 80), height = read('height', 1, 200), spacing = read('piers', 2, 400), thick = read('pier', 0.2, 30);
  const depth = read('depth', 0.1, 20), lanes = Math.round(read('lanes', 0, 6)), lane = read('lane', 2, 6), tracks = Math.round(read('tracks', 0, 4)), far = read('far', 0, 1e6);
  const arched = pick('form', viaductChoices.form) === 'arches', parapet = pick('parapet', viaductChoices.parapet);
  if (depth >= height) return invalid('depth must be less than height');
  if (lanes > 0 && tracks > 0) return invalid('a viaduct carries lanes or tracks, not both: set one of them to 0');
  if (thick >= spacing) return invalid('pier must be less than piers: a pier is thinner than the piers are apart');
  const carried = lanes > 0 ? lanes * lane * 2 : tracks * 4.2;
  if (carried > width + 1e-9) return invalid(`width must be at least ${+carried.toFixed(2)}: its ${lanes > 0 ? 'lanes' : 'tracks'}`);
  const stone = tone('color'), half = width / 2, x0 = -length / 2, x1 = length / 2, y = height, under = height - depth;
  const coarse = new Mesh(), fine = new Mesh();

  // The deck, and the piers under it: one every `piers`, set evenly so that an end falls halfway between two.
  coarse.box([x0, under, -half], [x1, y, half], stone);
  const count = Math.max(1, Math.round(length / spacing)), step = length / count;
  const at = Array.from({ length: count }, (_, i) => x0 + (i + 0.5) * step);
  if (!arched) {
    for (const x of at) {
      // A pier with a wider head under the deck and a footing in the ground.
      coarse.box([x - thick / 2, 0, -half * 0.55], [x + thick / 2, under - depth * 0.5, half * 0.55], stone, false, 'd');
      coarse.box([x - thick * 0.75, under - depth * 0.5, -half * 0.92], [x + thick * 0.75, under, half * 0.92], stone);
      fine.box([x - thick, -0.3, -half * 0.7], [x + thick, 0.35, half * 0.7], stone, false, 'd');
    }
    // Two beams from end to end under the deck.
    for (const z of [-half * 0.5, half * 0.5]) fine.box([x0, under - depth * 0.45, z - 0.35], [x1, under, z + 0.35], stone);
  } else {
    // Arches: a pier at each end and between each pair of openings, and a round arch over every opening.
    const edges = Array.from({ length: count + 1 }, (_, i) => x0 + i * step);
    for (const x of edges) coarse.box([Math.max(x0, x - thick / 2), 0, -half], [Math.min(x1, x + thick / 2), under, half], stone, false, 'd');
    const open = step - thick, rise = Math.min(open / 2, under * 0.75), spring = under - rise - Math.min(0.6, depth * 0.5), crown = spring + rise, sides = 10;
    for (let i = 0; i < count; i++) {
      const a = edges[i] + thick / 2, curve = Array.from({ length: sides + 1 }, (_, k): [number, number] => {
        const angle = Math.PI * k / sides;
        return [a + open / 2 - Math.cos(angle) * open / 2, spring + Math.sin(angle) * rise];
      });
      for (let k = 0; k < sides; k++) {
        const [ax, ay] = curve[k], [bx, by] = curve[k + 1];
        // The wall above the arch on each face, and the underside of the arch.
        for (const z of [-half, half]) coarse.face([[ax, ay, z], [bx, by, z], [bx, under, z], [ax, under, z]], stone, [0, 0, z]);
        coarse.face([[ax, ay, -half], [bx, by, -half], [bx, by, half], [ax, ay, half]], [stone[0] * 0.8, stone[1] * 0.8, stone[2] * 0.8], [a + open / 2 - (ax + bx) / 2, crown - rise * 1.2 - (ay + by) / 2, 0]);
      }
      // A course of stone standing out along the foot of the deck.
      fine.box([edges[i], under - 0.25, -half - 0.12], [edges[i + 1], under, half + 0.12], stone);
    }
  }

  // What it carries.
  if (lanes > 0) {
    const road = lanes * lane * 2;
    coarse.box([x0, y, -road / 2], [x1, y + 0.05, road / 2], tone('road'), false, 'd');
    for (const way of [-1, 1]) {
      fine.box([x0, y + 0.05, way * 0.16 - 0.06], [x1, y + 0.058, way * 0.16 + 0.06], tone('center'), false, 'dlrfb');
      fine.box([x0, y + 0.05, way * (road / 2 - 0.16) - 0.055], [x1, y + 0.058, way * (road / 2 - 0.16) + 0.055], tone('line'), false, 'dlrfb');
      for (let n = 1; n < lanes; n++) for (let s = x0; s < x1; s += 12) fine.box([s, y + 0.05, way * n * lane - 0.055], [Math.min(s + 3, x1), y + 0.058, way * n * lane + 0.055], tone('line'), false, 'dlrfb');
    }
  } else if (tracks > 0) {
    // A bed of stone, and on it each track: sleepers and two rails 1.435 apart.
    const bed = tracks * 4.2;
    coarse.box([x0, y, -bed / 2], [x1, y + 0.3, bed / 2], tone('ballast'), false, 'd');
    for (let n = 0; n < tracks; n++) {
      const z = (n - (tracks - 1) / 2) * 4.2;
      for (const way of [-1, 1]) coarse.box([x0, y + 0.36, z + way * 0.7175 - 0.035], [x1, y + 0.52, z + way * 0.7175 + 0.035], tone('rail'), false, 'd');
      for (let s = x0 + 0.3; s < x1; s += 0.65) fine.box([s - 0.11, y + 0.3, z - 1.25], [Math.min(x1, s + 0.11), y + 0.38, z + 1.25], tone('sleeper'), false, 'd');
    }
  } else {
    coarse.box([x0, y, -half + 0.3], [x1, y + 0.04, half - 0.3], tone('paving'), false, 'd');
  }
  if (parapet === 'wall') for (const way of [-1, 1]) coarse.box([x0, y, Math.min(way * half, way * (half - 0.3))], [x1, y + 0.95, Math.max(way * half, way * (half - 0.3))], stone, false, 'd');
  else if (parapet === 'bars') for (const way of [-1, 1]) {
    const z = way * (half - 0.1);
    for (const h of [0.55, 1.1]) coarse.box([x0, y + h, z - 0.04], [x1, y + h + 0.07, z + 0.04], tone('rail'));
    for (let s = x0 + 1; s < x1; s += 2) fine.box([s - 0.04, y, z - 0.04], [Math.min(x1, s + 0.04), y + 1.1, z + 0.04], tone('rail'), false, 'td');
  }

  const full = new Mesh(), none: Vec3 = [0, 0, 0];
  full.add(coarse.mesh, none);
  full.add(fine.mesh, none);
  return { full: made(full), plain: made(coarse), far };
}
