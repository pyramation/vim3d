import { type Made, made, Mesh, type PartKinds, type Props, setUp, tube, type Vec3 } from '@vim3d/kit';

/**
 * Kinds of suspension bridge. Every one is the same bridge with other numbers: two towers, a main span between them
 * hung from two cables, and a side span beyond each tower down to where the cables are held.
 */
export const bridgeKinds: PartKinds = {
  suspension: {
    about: 'A steel suspension bridge over a strait: a road of two lanes each way, a walkway each side.',
    numbers: { span: 420, side: 130, width: 21, height: 34, tower: 62, clear: 3, lanes: 2, lane: 3.5, walk: 2.2, depth: 3.2, leg: 4.6, tiers: 3, crossbars: 3, cable: 0.42, hanger: 0.09, hangers: 12, far: 0 },
  },
  grand: {
    about: 'A great bridge at a harbour mouth: tall stepped towers, three lanes each way, painted red.',
    numbers: { span: 760, side: 210, width: 27, height: 60, tower: 132, clear: 4, lanes: 3, lane: 3.5, walk: 3, depth: 7, leg: 7.5, tiers: 4, crossbars: 4, cable: 0.9, hanger: 0.14, hangers: 15, far: 0 },
    choices: { deck: 'truss' }, colors: { color: '#b3452c', pier: '#8d8377' },
  },
  footbridge: {
    about: 'A light bridge for people over a river or a road: no cars, a deck of boards.',
    numbers: { span: 64, side: 16, width: 3.4, height: 7, tower: 11, clear: 1.3, lanes: 0, lane: 3.5, walk: 1.7, depth: 0.5, leg: 0.6, tiers: 1, crossbars: 1, cable: 0.07, hanger: 0.025, hangers: 2.5, far: 0 },
    choices: { ends: 'open' }, colors: { color: '#e9e6df', paving: '#9a7b55', slab: '#6f6a63' },
  },
};

export const bridgeChoices = {
  deck: ['girder', 'truss'], ends: ['blocks', 'open'], railing: ['bars', 'none'],
} as const;

export const bridgeColors = { color: '#8f979c', slab: '#5b5f63', road: '#464344', line: '#e6dfcc', center: '#e0b34b', paving: '#a79587', pier: '#a8a39a' };

/** What a bridge is made as: all of it, and (for `far`) what of it is seen from far off. */
export interface BuiltBridge { full: Made; plain: Made; far: number; length: number; height: number; lamps: { points: { position: Vec3 }[] } }

/** Where a cable hangs at `x`, between a point it is held at each end: a parabola that sags `sag` below the straight line. */
const hung = (x: number, x0: number, y0: number, x1: number, y1: number, sag: number): number => {
  const t = (x - x0) / (x1 - x0);
  return y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);
};

/**
 * A suspension bridge along x with the middle of its main span at the origin, the water (or the ground) at y = 0
 * and the top of its deck at `height`.
 */
export function bridgeBuilt(props: Props, node: string, kinds: PartKinds = bridgeKinds): BuiltBridge {
  const { read, tone, pick, invalid } = setUp(props, node, kinds, bridgeColors, 'invalid-structure');
  const span = read('span', 10, 3000), side = read('side', 0, 1500), width = read('width', 1, 80), height = read('height', 1, 300);
  const tower = read('tower', 2, 400), clear = read('clear', 0, 100), lanes = Math.round(read('lanes', 0, 6)), lane = read('lane', 2, 6), walk = read('walk', 0, 20);
  const depth = read('depth', 0.1, 30), leg = read('leg', 0.1, 40), tiers = Math.round(read('tiers', 1, 8)), crossbars = Math.round(read('crossbars', 0, 12));
  const cable = read('cable', 0.01, 5), hanger = read('hanger', 0.005, 2), every = read('hangers', 0.5, 200), far = read('far', 0, 1e6);
  const truss = pick('deck', bridgeChoices.deck) === 'truss', blocks = pick('ends', bridgeChoices.ends) === 'blocks', bars = pick('railing', bridgeChoices.railing) === 'bars';
  if (clear >= tower) return invalid('clear must be less than tower: the cables hang from the tops of the towers');
  const road = lanes * lane * 2;
  if (road + walk * 2 > width + 1e-9) return invalid(`width must be at least ${+(road + walk * 2).toFixed(2)}: its lanes and its walkways`);
  const steel = tone('color'), half = width / 2, x0 = -span / 2 - side, x1 = span / 2 + side, top = height + tower;
  const coarse = new Mesh(), fine = new Mesh();

  // The deck: a slab from end to end, deeper as a truss, with what is on it.
  coarse.box([x0, height - (truss ? 0.5 : depth), -half], [x1, height, half], tone('slab'));
  if (truss) {
    // A truss under each edge: a chord below, posts, and a diagonal in each bay.
    const bay = Math.max(depth * 1.4, (x1 - x0) / 240), bays = Math.max(1, Math.round((x1 - x0) / bay)), step = (x1 - x0) / bays, bar = Math.max(0.18, depth * 0.07);
    for (const z of [-half + bar / 2, half - bar / 2]) {
      coarse.box([x0, height - depth, z - bar / 2], [x1, height - depth + bar, z + bar / 2], steel);
      for (let i = 0; i <= bays; i++) fine.box([Math.max(x0, x0 + i * step - bar / 2), height - depth, z - bar / 2], [Math.min(x1, x0 + i * step + bar / 2), height - 0.5, z + bar / 2], steel);
      for (let i = 0; i < bays; i++) {
        const a = x0 + i * step, b = a + step, up = i % 2 === 0;
        tube(fine, [[Math.max(a, x0 + bar), up ? height - depth + bar / 2 : height - 0.5, z], [Math.min(b, x1 - bar), up ? height - 0.5 : height - depth + bar / 2, z]], bar / 2, steel, 4);
      }
    }
    // Beams across, under the deck.
    for (let i = 0; i <= bays; i += 2) fine.box([Math.max(x0, x0 + i * step - bar / 2), height - depth, -half], [Math.min(x1, x0 + i * step + bar / 2), height - depth + bar, half], steel);
  }
  const y = height;
  if (lanes > 0) {
    coarse.box([x0, y, -road / 2], [x1, y + 0.05, road / 2], tone('road'), false, 'd');
    for (const way of [-1, 1]) {
      fine.box([x0, y + 0.05, way * 0.16 - 0.06], [x1, y + 0.058, way * 0.16 + 0.06], tone('center'), false, 'dlrfb');
      fine.box([x0, y + 0.05, way * (road / 2 - 0.16) - 0.055], [x1, y + 0.058, way * (road / 2 - 0.16) + 0.055], tone('line'), false, 'dlrfb');
      for (let n = 1; n < lanes; n++) {
        for (let s = x0; s < x1; s += 12) fine.box([s, y + 0.05, way * n * lane - 0.055], [Math.min(s + 3, x1), y + 0.058, way * n * lane + 0.055], tone('line'), false, 'dlrfb');
      }
    }
  }
  // The walkways: from the road to the edge each side, or the whole deck where there is no road.
  const curb = lanes > 0 ? 0.24 : 0.05;
  if (lanes === 0) coarse.box([x0, y, -half], [x1, y + curb, half], tone('paving'), false, 'd');
  else if (half - road / 2 > 0.05) for (const way of [-1, 1]) coarse.box([x0, y, Math.min(way * road / 2, way * half)], [x1, y + curb, Math.max(way * road / 2, way * half)], tone('paving'), false, 'd');
  if (bars) {
    const post = Math.max(0.04, Math.min(0.13, width * 0.012)), gap = Math.max(lanes > 0 ? 2 : 1.2, (x1 - x0) / 320);
    for (const way of [-1, 1]) {
      const z = way * (half - post * 1.2);
      for (const h of [0.58, 1.12]) coarse.box([x0, y + curb + h, z - post / 2], [x1, y + curb + h + post, z + post / 2], steel);
      for (let s = x0 + gap / 2; s < x1; s += gap) fine.box([s - post / 2, y + curb, z - post / 2], [Math.min(x1, s + post / 2), y + curb + 1.12, z + post / 2], steel, false, 'td');
    }
  }

  // The towers: two legs each, in tiers that step in as they rise, joined by crossbars above the deck and one below.
  const legZ = half + leg * 0.5, lamps: { position: Vec3 }[] = [];
  for (const tx of [-span / 2, span / 2]) {
    // A pier in the water under each tower.
    coarse.box([tx - leg * 1.5, -2, -legZ - leg * 1.3], [tx + leg * 1.5, Math.min(height * 0.18, 5), legZ + leg * 1.3], tone('pier'), false, 'd');
    for (const way of [-1, 1]) {
      for (let tier = 0; tier < tiers; tier++) {
        // The lowest tier reaches the deck; the rest share the height above it.
        const low = tier === 0 ? 0 : height + tower * (tier / tiers), high = height + tower * ((tier + 1) / tiers), thin = 1 - 0.13 * tier, w = leg * thin / 2, d = leg * 0.8 * thin / 2;
        coarse.box([tx - d, low, way * legZ - w], [tx + d, high, way * legZ + w], steel, false, tier === 0 ? 'd' : '');
      }
      lamps.push({ position: [tx, top + 0.6, way * legZ] });
    }
    const bar = leg * 0.55;
    coarse.box([tx - bar * 0.4, height - depth - bar, -legZ], [tx + bar * 0.4, height - depth, legZ], steel);
    for (let n = 1; n <= crossbars; n++) {
      // Spread above the traffic, the highest at the top of the tower.
      const at = height + tower * (crossbars === 1 ? 1 : 0.38 + 0.62 * (n - 1) / (crossbars - 1)), tall = bar * (n === crossbars ? 1 : 0.75);
      coarse.box([tx - bar * 0.4, at - tall, -legZ], [tx + bar * 0.4, at, legZ], steel);
    }
  }

  // The cables: one over each row of legs, from where it is held at one end, over both towers, to the other end.
  // Over the main span it hangs to `clear` above the deck; over a side span it runs nearly straight down to the deck.
  const low = height + clear, held = height + (blocks ? Math.min(tower * 0.12, 6) : 0.4), sideSag = side * side / (span * span) * (tower - clear);
  const cableAt = (x: number): number => (Math.abs(x) <= span / 2 ? hung(x, -span / 2, top, span / 2, top, top - low) : x < 0 ? hung(x, x0, held, -span / 2, top, sideSag) : hung(x, span / 2, top, x1, held, sideSag));
  const stretch = (from: number, to: number): number[] => {
    const count = Math.max(2, Math.ceil((to - from) / every));
    return Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
  };
  const stations = [...(side > 0 ? stretch(x0, -span / 2).slice(0, -1) : []), ...stretch(-span / 2, span / 2), ...(side > 0 ? stretch(span / 2, x1).slice(1) : [])];
  const thin = Math.max(hanger, 0.012);
  for (const way of [-1, 1]) {
    const z = way * legZ;
    // A cable is round: its ends are set in by its thickness, so that nothing is past the end of the deck.
    tube(coarse, stations.map((x): Vec3 => [Math.min(x1 - cable, Math.max(x0 + cable, x)), cableAt(x), z]), cable / 2, steel, 6);
    // A hanger from the cable to the edge of the deck at every station but the towers and the ends.
    for (const x of stations) {
      const cy = cableAt(x);
      if (Math.abs(Math.abs(x) - span / 2) < 1e-6 || x - x0 < 1e-6 || x1 - x < 1e-6 || cy - y < 0.6) continue;
      tube(fine, [[x, y - 0.2, way * half], [x, cy, z]], thin / 2, steel, 4);
    }
    // Where the cable is held: a block of concrete at each end.
    if (blocks && side > 0) for (const end of [x0, x1]) {
      const long = Math.min(side * 0.14, 22), inward = end < 0 ? 1 : -1;
      coarse.box([Math.min(end, end + inward * long), 0, z - leg * 0.7], [Math.max(end, end + inward * long), held + cable, z + leg * 0.7], tone('pier'), false, 'd');
    }
  }
  if (blocks && side > 0) for (const end of [x0, x1]) coarse.box([Math.max(x0, end - 2.4), 0, -half], [Math.min(x1, end + 2.4), height - depth, half], tone('pier'), false, 'd');

  const full = new Mesh();
  full.add(coarse.mesh, [0, 0, 0]);
  full.add(fine.mesh, [0, 0, 0]);
  return { full: made(full), plain: made(coarse), far, length: x1 - x0, height, lamps: { points: lamps } };
}
