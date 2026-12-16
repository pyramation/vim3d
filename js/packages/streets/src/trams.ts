import { type PartKinds, setUp } from './furniture.js';
import { type Made, made, type Props, shade, tube, type Vec3 } from './kit.js';
import { written } from './paint.js';

/** The cars that run on rails in a street. Each is its numbers: change any of them and it is another car. */
export const tramKinds: PartKinds = {
  cablecar: {
    about: 'A cable car: open at the front, with benches that face the street and a running board to stand on, a closed cabin behind, and a raised strip of small windows along its roof.',
    numbers: { length: 8.4, width: 2.4, height: 3.2, floor: 0.75, open: 0.48, windows: 4, clerestory: 1, pole: 0, taper: 0 },
    words: { text: 'HILL ST' },
  },
  streetcar: {
    about: 'An old streetcar, closed from end to end and rounded at both: two colours of paint, a row of windows, a pole to the wire.',
    numbers: { length: 14, width: 2.6, height: 3.1, floor: 0.85, open: 0, windows: 11, clerestory: 0, pole: 1, taper: 1.3 },
    colors: { color: '#2f6b4f', trimColor: '#e9dfc4', roofColor: '#c9c6bd' }, words: { text: 'MARKET' },
  },
  tram: {
    about: 'A modern tram: a long low car of glass, square at its ends, with an arm folded up to the wire.',
    numbers: { length: 22, width: 2.65, height: 3.4, floor: 0.4, open: 0, windows: 14, clerestory: 0, pole: 2, taper: 0.5 },
    colors: { color: '#d9dcdf', trimColor: '#b3382c', roofColor: '#5c6166' }, words: { text: 'CENTRAL' },
  },
};
export const tramColors = {
  color: '#7a1f24', trimColor: '#e9dfc4', roofColor: '#b9a98a', glassColor: '#1a232d', frameColor: '#26282b', seatColor: '#7b5433', lightColor: '#f4f0dc', signColor: '#17181a', textColor: '#f2e9c9',
};

/**
 * `geo:tram`: a car that runs on rails, standing on the road about the origin, its front toward +x. `open` is the
 * share of its length, at the front, that has no walls: posts, benches that face outward and a running board.
 */
export function tramMesh(props: Props, node: string): Made {
  const { read, tone, word, mesh } = setUp(props, node, tramKinds, tramColors);
  const length = read('length', 3, 60), width = read('width', 1.5, 4), height = read('height', 2.2, 6), floor = read('floor', 0.2, 2), open = read('open', 0, 1);
  const windows = Math.round(read('windows', 0, 60)), clerestory = read('clerestory', 0, 1), pole = Math.round(read('pole', 0, 2)), taper = Math.min(read('taper', 0, 5), length / 4);
  const paint = tone('color'), trim = tone('trimColor'), roof = tone('roofColor'), glass = tone('glassColor'), frame = tone('frameColor');
  const x1 = length / 2, x0 = -x1, half = width / 2, eave = height - (clerestory > 0.5 ? 0.42 : 0.16), belt = floor + 0.85, head = eave - 0.28;
  // How wide it is at a place along it: narrower toward a rounded end.
  const wide = (x: number): number => { const from = Math.min(x1 - x, x - x0); return taper > 0 && from < taper ? half * (0.62 + 0.38 * Math.sin(from / taper * Math.PI / 2)) : half; };
  // A length of wall on both sides, from one height to another, following the taper.
  const wall = (xa: number, xb: number, ya: number, yb: number, color: typeof paint, out = 0): void => {
    const cuts = [xa, ...[x0 + taper * 0.33, x0 + taper * 0.66, x0 + taper, x1 - taper, x1 - taper * 0.66, x1 - taper * 0.33].filter(x => taper > 0 && x > xa + 1e-6 && x < xb - 1e-6), xb];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], za = wide(a) + out, zb = wide(b) + out;
      for (const side of [1, -1]) mesh.face([[a, ya, side * za], [b, ya, side * zb], [b, yb, side * zb], [a, yb, side * za]], color, [(za - zb) * 0.5, 0, side * (b - a)]);
    }
  };
  // An end: a wall across, with a window in it.
  const end = (x: number, way: number, ya: number, yb: number, color: typeof paint): void => {
    const z = wide(x);
    mesh.face([[x, ya, -z], [x, ya, z], [x, yb, z], [x, yb, -z]], color, [way, 0, 0]);
  };

  // Under the floor: a dark frame, two trucks, and wheels that show under it.
  mesh.box([x0 + 0.3, floor - 0.3, -half + 0.12], [x1 - 0.3, floor, half - 0.12], shade(frame, 0.8));
  for (const at of [x0 + length * 0.22, x1 - length * 0.22]) {
    mesh.box([at - 0.95, 0.12, -half + 0.2], [at + 0.95, floor - 0.3, half - 0.2], frame);
    const r = Math.min(0.36, floor * 0.52), axle = r;
    for (const x of [at - 0.6, at + 0.6]) for (const side of [1, -1]) tube(mesh, [[x, axle, side * (half - 0.32)], [x, axle, side * (half - 0.2)]], r, shade(frame, 0.6), 12);
  }
  for (const [x, way] of [[x0, -1], [x1, 1]] as const) mesh.box([Math.min(x, x - way * 0.14), floor - 0.26, -wide(x) + 0.1], [Math.max(x, x - way * 0.14), floor - 0.08, wide(x) - 0.1], frame);

  // The closed part: paint to the belt, glass between posts to the head of the windows, and a band under the eave.
  const split = x1 - length * open, closed = split - x0;
  if (closed > 0.5) {
    wall(x0, split, floor - 0.12, belt, paint);
    wall(x0, split, head, eave, trim);
    wall(x0, split, belt, head, trim);
    wall(x0, split, belt - 0.05, belt + 0.03, shade(trim, 0.92), 0.012);
    const panes = Math.max(1, open > 0 ? Math.round(windows) : windows), post = 0.09, from = x0 + Math.max(taper * 0.5, 0.18), to = split - 0.18;
    for (let i = 0; i < panes; i++) {
      const a = from + (to - from) * i / panes + post / 2, b = from + (to - from) * (i + 1) / panes - post / 2;
      wall(a, b, belt + 0.1, head - 0.06, glass, 0.008);
    }
    end(x0, -1, floor - 0.12, belt, paint);
    end(x0, -1, belt, eave, trim);
    const z = wide(x0) - 0.14;
    mesh.face([[x0 - 0.008, belt + 0.1, z], [x0 - 0.008, belt + 0.1, -z], [x0 - 0.008, head - 0.06, -z], [x0 - 0.008, head - 0.06, z]], glass, [-1, 0, 0]);
    if (open > 0) {
      // The wall between the cabin and the open part, with its door.
      end(split, 1, floor, eave, trim);
      mesh.face([[split + 0.008, floor + 0.05, -0.4], [split + 0.008, floor + 0.05, 0.4], [split + 0.008, head, 0.4], [split + 0.008, head, -0.4]], shade(paint, 0.8), [1, 0, 0]);
    } else {
      end(x1, 1, floor - 0.12, belt, paint);
      end(x1, 1, belt, eave, trim);
      const zf = wide(x1) - 0.14;
      mesh.face([[x1 + 0.008, belt + 0.1, -zf], [x1 + 0.008, belt + 0.1, zf], [x1 + 0.008, head - 0.06, zf], [x1 + 0.008, head - 0.06, -zf]], glass, [1, 0, 0]);
    }
  }
  // The open part: a floor, posts to the roof, a bench down the middle whose two sides face the street, a board
  // along each side to step up by, and a low wall across the front.
  if (open > 0 && length * open > 0.8) {
    const seat = tone('seatColor'), a = split, b = x1 - 0.25, posts = Math.max(2, Math.round((b - a) / 1.3) + 1);
    mesh.box([a, floor - 0.12, -half], [x1, floor, half], shade(seat, 0.75));
    for (let i = 0; i < posts; i++) {
      const x = a + (b - a) * i / (posts - 1);
      for (const side of [1, -1]) mesh.box([x - 0.035, floor, side * (half - 0.04) - 0.035], [x + 0.035, eave, side * (half - 0.04) + 0.035], trim, false, 'dt');
    }
    mesh.box([a + 0.3, floor, -0.55], [b - 0.5, floor + 0.45, 0.55], seat, false, 'd');
    mesh.box([a + 0.3, floor + 0.45, -0.06], [b - 0.5, floor + 0.95, 0.06], shade(seat, 0.85), false, 'd');
    for (const side of [1, -1]) mesh.box([a + 0.2, floor - 0.42, Math.min(side * half, side * (half + 0.28))], [b - 0.2, floor - 0.36, Math.max(side * half, side * (half + 0.28))], shade(seat, 0.6));
    mesh.box([x1 - 0.08, floor, -half], [x1, belt + 0.1, half], paint);
    // The grip and the brake: two levers that stand up through the floor.
    for (const z of [-0.18, 0.18]) mesh.box([b - 0.3, floor, z - 0.02], [b - 0.26, floor + 1.25, z + 0.02], frame, false, 'd');
  }
  // A lamp in the middle of the front, and where it is going written over it.
  const nose = x1 + 0.01, zn = wide(x1);
  mesh.face([[nose, floor + 0.28, -0.13], [nose, floor + 0.28, 0.13], [nose, floor + 0.52, 0.13], [nose, floor + 0.52, -0.13]], tone('lightColor'), [1, 0, 0]);
  const text = word('text');
  if (text) {
    const y = open > 0 ? eave - 0.2 : eave - 0.14;
    mesh.face([[nose, y - 0.11, -zn * 0.7], [nose, y - 0.11, zn * 0.7], [nose, y + 0.11, zn * 0.7], [nose, y + 0.11, -zn * 0.7]], tone('signColor'), [1, 0, 0]);
    written(mesh, text, [nose + 0.006, y, 0], [0, 0, -1], [0, 1, 0], 0.13, tone('textColor'), zn * 1.25);
  }

  // The roof: a slab that sails past the walls a little, and on some a raised strip with small windows in its sides.
  const over = 0.1, slab: Vec3[] = [];
  for (const x of [x0 - over, x0 + taper * 0.5, x0 + taper, x1 - taper, x1 - taper * 0.5, x1 + over].filter((one, i, all) => i === 0 || one > all[i - 1] + 1e-6)) slab.push([x, eave, wide(Math.max(x0, Math.min(x1, x))) + over]);
  const ring = [...slab, ...slab.map(([x, y, z]): Vec3 => [x, y, -z]).reverse()];
  mesh.face(ring.slice().reverse(), shade(roof, 0.6), [0, -1, 0]);
  mesh.face(ring.map(([x, , z]): Vec3 => [x, eave + 0.1, z]), roof, [0, 1, 0]);
  ring.forEach((corner, i) => {
    const next = ring[(i + 1) % ring.length];
    mesh.face([corner, next, [next[0], eave + 0.1, next[2]], [corner[0], eave + 0.1, corner[2]]], shade(roof, 0.85), [next[2] - corner[2], 0, -(next[0] - corner[0])]);
  });
  if (clerestory > 0.5) {
    const a = x0 + 0.5, b = x1 - 0.5, z = half * 0.55, y = eave + 0.1;
    mesh.box([a, y, -z], [b, y + 0.22, z], trim, false, 'd');
    const count = Math.max(2, Math.round((b - a) / 0.7));
    for (let i = 0; i < count; i++) {
      const pa = a + (b - a) * i / count + 0.06, pb = a + (b - a) * (i + 1) / count - 0.06;
      for (const side of [1, -1]) mesh.face([[pa, y + 0.05, side * (z + 0.006)], [pb, y + 0.05, side * (z + 0.006)], [pb, y + 0.18, side * (z + 0.006)], [pa, y + 0.18, side * (z + 0.006)]], glass, [0, 0, side]);
    }
    mesh.box([a - 0.12, y + 0.22, -z - 0.1], [b + 0.12, y + 0.3, z + 0.1], roof);
  }
  // What reaches the wire: a pole that trails behind, or an arm that folds.
  const top = eave + 0.1;
  if (pole === 1) tube(mesh, [[-length * 0.05, top, 0], [-length * 0.05 - 3.6, top + 2.3, 0]], 0.03, frame, 5);
  if (pole === 2) {
    tube(mesh, [[0.9, top, 0], [-0.3, top + 0.9, 0], [0.9, top + 1.8, 0]], 0.03, frame, 5);
    mesh.box([0.86, top + 1.78, -0.7], [0.94, top + 1.82, 0.7], frame);
    mesh.box([-1.4, top, -half * 0.6], [1.6, top + 0.22, half * 0.6], shade(roof, 0.8), false, 'd');
  }
  return made(mesh);
}
