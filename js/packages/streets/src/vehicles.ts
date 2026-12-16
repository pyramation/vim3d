import { type PartKinds, setUp } from './furniture.js';
import { type Made, made, type Mesh, type Props, type Rgb, shade, tube, type Vec3 } from './kit.js';

const car = { width: 1.8, clearance: 0.17, wheel: 0.32, axleFront: 0.88, axleBack: 0.85, belt: 0.92, drop: 0.2, windows: 2, glazed: 1, glass: 1, sign: 0, bed: 0, band: 0 };
/** The vehicles `geo:car` knows by name. Each is its numbers: change any of them and it is another car. */
export const carKinds: PartKinds = {
  sedan: { about: 'A saloon car: a bonnet, a cabin of four doors and a boot.', numbers: { length: 4.6, height: 1.44, hood: 1.2, deck: 0.95, rake: 0.75, rear: 0.85, ...car } },
  hatchback: { about: 'A small car with a short bonnet and a steep back.', numbers: { length: 4.05, height: 1.5, hood: 0.98, deck: 0.1, rake: 0.7, rear: 0.5, ...car, width: 1.74 } },
  suv: { about: 'A tall car on large wheels, its roof carried to the back.', numbers: { length: 4.7, height: 1.74, hood: 1.15, deck: 0.08, rake: 0.6, rear: 0.3, ...car, width: 1.9, clearance: 0.23, wheel: 0.37, belt: 1.08, drop: 0.14 } },
  pickup: { about: 'A pickup truck: a cab, and an open bed behind it.', numbers: { length: 5.4, height: 1.8, hood: 1.35, deck: 1.95, rake: 0.5, rear: 0.06, ...car, width: 1.95, clearance: 0.25, wheel: 0.39, axleFront: 0.98, axleBack: 1.25, belt: 1.12, drop: 0.12, windows: 1, bed: 1 } },
  van: { about: 'A delivery van: a short nose, glass for the driver only, and a tall box behind.', numbers: { length: 5.1, height: 2.05, hood: 0.6, deck: 0, rake: 0.55, rear: 0.05, ...car, width: 1.95, wheel: 0.35, axleFront: 0.95, axleBack: 1.1, belt: 1.05, drop: 0.3, windows: 1, glazed: 0.3 } },
  taxi: { about: 'A saloon car in a taxi\'s yellow, with a lit sign on its roof.', numbers: { length: 4.7, height: 1.46, hood: 1.2, deck: 0.98, rake: 0.75, rear: 0.85, ...car, sign: 1 }, colors: { color: '#e3b524' } },
  bus: { about: 'A city bus: a long box of windows on six wheels\' worth of tyres, flat in front.', numbers: { length: 12, height: 3.05, hood: 0, deck: 0, rake: 0.12, rear: 0.04, ...car, width: 2.55, clearance: 0.3, wheel: 0.5, axleFront: 2.6, axleBack: 3.3, belt: 1.15, drop: 0, windows: 8, glass: 0.6, band: 1 }, colors: { color: '#d6d9dc' } },
};
export const carColors = { color: '#8b9299', glassColor: '#1a232d', tyreColor: '#151618', hubColor: '#a4a7ab', trimColor: '#1f2124', lightColor: '#f4f0dc', tailColor: '#a51f1b', signColor: '#f6e9a6', bandColor: '#b3382c' };
/** Paints that cars come in, for a street to share out among its cars. */
export const carPaints: readonly string[] = ['#b9bcc0', '#e6e6e3', '#1d1e21', '#676c73', '#2c4a78', '#8a2727', '#2d473a', '#c6bca3', '#4a5560', '#7d8a94'];

const quad = (mesh: Mesh, corners: Vec3[], color: Rgb, toward: Vec3): void => mesh.face(corners, color, toward);
/** A face drawn a little smaller, and a hair proud of the surface it lies on. */
function inset(corners: readonly Vec3[], by: number, toward: Vec3, proud = 0.006): Vec3[] {
  const middle = corners.reduce((sum, corner) => [sum[0] + corner[0] / corners.length, sum[1] + corner[1] / corners.length, sum[2] + corner[2] / corners.length], [0, 0, 0]);
  return corners.map((corner): Vec3 => [0, 1, 2].map(axis => middle[axis] + (corner[axis] - middle[axis]) * (1 - by) + toward[axis] * proud) as Vec3);
}

/** `geo:car`: a vehicle of a kind, standing on the ground about the origin, its front toward +x. */
export function carMesh(props: Props, node: string): Made {
  const { read, tone, mesh } = setUp(props, node, carKinds, carColors);
  const length = read('length', 2, 30), width = read('width', 1, 4), height = read('height', 1, 5), c = read('clearance', 0.05, 1), r = read('wheel', 0.15, 1);
  const hood = read('hood', 0, 10), deck = read('deck', 0, 10), belt = Math.min(read('belt', 0.4, 4), height - 0.2), rake = read('rake', 0, 3), rear = read('rear', 0, 3), drop = read('drop', 0, 1);
  const windows = Math.round(read('windows', 0, 30)), glazed = read('glazed', 0, 1), share = read('glass', 0.2, 1), sign = read('sign', 0, 1), bed = read('bed', 0, 1), band = read('band', 0, 1);
  const axles = [length / 2 - Math.min(read('axleFront', 0.3, 10), length / 2 - r), -length / 2 + Math.min(read('axleBack', 0.3, 10), length / 2 - r)];
  const paint = tone('color'), glass = tone('glassColor'), tyre = tone('tyreColor'), hub = tone('hubColor'), trim = tone('trimColor');
  const x1 = length / 2, x0 = -x1, half = width / 2, nose = Math.max(c + 0.3, belt - drop);

  // The body: its outline from the side, carried across its width.
  const outline: [number, number][] = [[x0 + 0.1, c], [x1 - 0.12, c], [x1, c + 0.2], [x1, nose], [x1 - Math.max(hood, 0.02), belt], [x0 + Math.max(deck, 0.02), belt], [x0, belt - 0.05], [x0, c + 0.24]];
  for (const side of [1, -1]) quad(mesh, outline.map(([x, y]): Vec3 => [x, y, side * half]), shade(paint, 0.93), [0, 0, side]);
  outline.forEach(([xa, ya], i) => {
    const [xb, yb] = outline[(i + 1) % outline.length], toward: Vec3 = [yb - ya, -(xb - xa), 0];
    // Lit from above, a surface that looks up is lighter than one that looks along the road.
    quad(mesh, [[xa, ya, -half], [xb, yb, -half], [xb, yb, half], [xa, ya, half]], i === 0 ? shade(paint, 0.4) : shade(paint, 0.9 + 0.1 * Math.max(0, toward[1] / Math.hypot(toward[0], toward[1]))), toward);
  });
  // The cabin: narrower at the roof than at the belt, glass all round between its posts.
  const front = x1 - hood, back = x0 + deck, top = height, lean = Math.min(0.14, width * 0.07);
  const at = (y: number): { f: number; b: number; z: number } => {
    const t = (y - belt) / (top - belt);
    return { f: front - rake * t, b: back + rear * t, z: half - 0.03 - lean * t };
  };
  const low = at(belt), high = at(top);
  if (high.f - high.b > 0.3) {
    const corners = (side: number): Vec3[] => [[low.b, belt, side * low.z], [low.f, belt, side * low.z], [high.f, top, side * high.z], [high.b, top, side * high.z]];
    for (const side of [1, -1]) quad(mesh, corners(side), paint, [0, 0.2, side]);
    quad(mesh, [[high.b, top, -high.z], [high.f, top, -high.z], [high.f, top, high.z], [high.b, top, high.z]], shade(paint, 1.04), [0, 1, 0]);
    const screen: Vec3[] = [[low.f, belt, -low.z], [low.f, belt, low.z], [high.f, top, high.z], [high.f, top, -high.z]], out: Vec3 = [top - belt, rake, 0];
    const tail: Vec3[] = [[low.b, belt, -low.z], [low.b, belt, low.z], [high.b, top, high.z], [high.b, top, -high.z]], behind: Vec3 = [-(top - belt), rear, 0];
    const unit = (v: Vec3): Vec3 => { const size = Math.hypot(...v); return [v[0] / size, v[1] / size, v[2] / size]; };
    quad(mesh, screen, paint, out);
    quad(mesh, tail, paint, behind);
    // Glass reaches up the cabin as far as `glass` says: all the way on a car, a band on a bus.
    const sill = belt + 0.05, head = belt + (top - belt) * share - 0.07, a = at(sill), b = at(head);
    const part = (face: Vec3[], toward: Vec3, upTo: number): Vec3[] => {
      // The lower `upTo` of a face that runs from the belt to the roof.
      const [p, q, s, v] = face, mix = (from: Vec3, to: Vec3): Vec3 => [0, 1, 2].map(axis => from[axis] + (to[axis] - from[axis]) * upTo) as Vec3;
      return inset([p, q, mix(q, s), mix(p, v)], 0.08, unit(toward));
    };
    quad(mesh, part(screen, out, share), glass, out);
    if (glazed >= 1) quad(mesh, part(tail, behind, share), glass, behind);
    // Side glass: so many panes, from the windscreen back over the share of the cabin that is glazed.
    const post = 0.07, panes = Math.max(0, windows);
    for (const side of panes ? [1, -1] : []) {
      for (let i = 0; i < panes; i++) {
        const span = (line: { f: number; b: number }, t: number): number => line.f - post - (line.f - line.b - 2 * post) * glazed * t;
        const t0 = i / panes, t1 = (i + 1) / panes, gap = post / 2 / Math.max(0.5, (a.f - a.b) * glazed);
        const pane: Vec3[] = [
          [span(a, t0 + (i ? gap : 0)), sill, side * (a.z + 0.006)], [span(a, t1 - (i < panes - 1 ? gap : 0)), sill, side * (a.z + 0.006)],
          [span(b, t1 - (i < panes - 1 ? gap : 0)), head, side * (b.z + 0.006)], [span(b, t0 + (i ? gap : 0)), head, side * (b.z + 0.006)],
        ];
        quad(mesh, pane, glass, [0, 0.2, side]);
      }
    }
    // Mirrors, at the foot of the windscreen.
    for (const side of hood > 0.3 ? [1, -1] : []) mesh.box([low.f - 0.22, belt, Math.min(side * half, side * (half + 0.16))], [low.f - 0.1, belt + 0.11, Math.max(side * half, side * (half + 0.16))], trim);
    if (sign > 0.5) mesh.box([(high.f + high.b) / 2 - 0.09, top, -0.24], [(high.f + high.b) / 2 + 0.09, top + 0.14, 0.24], tone('signColor'));
  }
  // An open bed: its floor seen dark between its walls.
  if (bed > 0.5 && deck > 0.5) quad(mesh, inset([[x0, belt, -half], [x0 + deck, belt, -half], [x0 + deck, belt, half], [x0, belt, half]], 0.1, [0, 1, 0]), shade(trim, 0.8), [0, 1, 0]);
  // Lamps, a grille and bumpers.
  const lampY = Math.min(nose - 0.06, c + 0.62), lamp = Math.min(0.3, width * 0.16);
  for (const side of [1, -1]) {
    const z0 = side * (half - 0.06), z1 = side * (half - 0.06 - lamp);
    quad(mesh, [[x1 + 0.005, lampY - 0.13, z0], [x1 + 0.005, lampY - 0.13, z1], [x1 + 0.005, lampY, z1], [x1 + 0.005, lampY, z0]], tone('lightColor'), [1, 0, 0]);
    quad(mesh, [[x0 - 0.005, belt - 0.3, z0], [x0 - 0.005, belt - 0.3, z1], [x0 - 0.005, belt - 0.14, z1], [x0 - 0.005, belt - 0.14, z0]], tone('tailColor'), [-1, 0, 0]);
  }
  quad(mesh, [[x1 + 0.005, lampY - 0.12, -half + 0.1 + lamp], [x1 + 0.005, lampY - 0.12, half - 0.1 - lamp], [x1 + 0.005, lampY - 0.01, half - 0.1 - lamp], [x1 + 0.005, lampY - 0.01, -half + 0.1 + lamp]], trim, [1, 0, 0]);
  // A band of colour along each side, under the windows.
  for (const side of band > 0.5 ? [1, -1] : []) quad(mesh, [[x0 + 0.02, belt - 0.34, side * (half + 0.004)], [x1 - 0.02, belt - 0.34, side * (half + 0.004)], [x1 - 0.02, belt - 0.1, side * (half + 0.004)], [x0 + 0.02, belt - 0.1, side * (half + 0.004)]], tone('bandColor'), [0, 0, side]);
  // Door lines down each side, between the wheels.
  const doors = windows > 0 && windows < 4 ? Array.from({ length: windows + 1 }, (_, i) => front - 0.05 - (front - back - 0.1) * Math.min(1, glazed * 1.6) * i / windows) : [];
  for (const side of [1, -1]) {
    for (const x of doors) quad(mesh, [[x - 0.008, c + 0.16, side * (half + 0.004)], [x + 0.008, c + 0.16, side * (half + 0.004)], [x + 0.008, belt - 0.02, side * (half + 0.004)], [x - 0.008, belt - 0.02, side * (half + 0.004)]], shade(paint, 0.5), [0, 0, side]);
  }
  // Wheels: a tyre on each side at each axle, dark in its arch, with a hub that catches the light.
  const tread = Math.min(0.26, width * 0.13), round = (x: number, y: number, z: number, radius: number, from = 0, to = 360, steps = 14): Vec3[] =>
    Array.from({ length: steps + (to - from < 360 ? 1 : 0) }, (_, i): Vec3 => { const angle = (from + (to - from) * i / steps) * Math.PI / 180; return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z]; });
  // A tyre of fourteen sides rests on one of them.
  const axle = r * Math.cos(Math.PI / 14);
  for (const x of axles) {
    for (const side of [1, -1]) {
      quad(mesh, round(x, r, side * (half + 0.003), r + 0.07, 0, 180, 8), shade(tyre, 0.8), [0, 0, side]);
      tube(mesh, [[x, axle, side * (half + 0.03 - tread)], [x, axle, side * (half + 0.03)]], r, tyre, 14);
      quad(mesh, round(x, axle, side * (half + 0.034), r * 0.58), hub, [0, 0, side]);
    }
  }
  return made(mesh);
}
