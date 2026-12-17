import { type PartKinds, setUp } from './furniture.js';
import { type Made, made, type Props, shade, tube, type Vec3 } from './kit.js';
import { written } from './paint.js';

export const shelterKinds: PartKinds = {
  glass: { about: 'A bus shelter of glass on a steel frame: a back wall, one end closed by a lit panel, a bench inside.', numbers: { length: 3.8, depth: 1.5, height: 2.5, bench: 1, panel: 1, back: 1 } },
  canopy: { about: 'A roof on two posts with a bench under it, and no walls.', numbers: { length: 3.4, depth: 1.6, height: 2.6, bench: 1, panel: 0, back: 0 } },
  classic: { about: 'An older shelter: a solid back, a roof that slopes to the back, a bench along the wall.', numbers: { length: 3.2, depth: 1.4, height: 2.4, bench: 1, panel: 0, back: 2 }, colors: { color: '#2f4a3a', roofColor: '#3a3f44' } },
};
export const shelterColors = { color: '#3a3f44', roofColor: '#c9ced2', glassColor: '#8fa6b0', seatColor: '#7b5433', panelColor: '#f1ead2' };

/** `geo:shelter`: a bus shelter at the origin, open toward +z, its back wall at z = 0. */
export function shelterMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, shelterKinds, shelterColors);
  const length = read('length', 1, 20), depth = read('depth', 0.6, 6), height = read('height', 1.8, 6), bench = read('bench', 0, 1), panel = read('panel', 0, 1), back = read('back', 0, 2);
  const frame = tone('color'), roof = tone('roofColor'), glass = tone('glassColor'), x = length / 2, post = 0.07;
  if (kind === 'canopy') {
    // Two posts at the back, each with an arm out under the roof.
    for (const side of [-1, 1]) {
      mesh.box([side * (x - 0.5) - post, 0, 0.1], [side * (x - 0.5) + post, height, 0.1 + post * 2], frame, false, 'd');
      mesh.beam([side * (x - 0.5), height - 0.05, 0.1], [side * (x - 0.5), height + 0.12, depth], post, post * 1.4, frame);
    }
    mesh.face([[-x, height + 0.06, 0], [-x, height + 0.26, depth + 0.1], [x, height + 0.26, depth + 0.1], [x, height + 0.06, 0]], roof, [0, 1, -0.1]);
    mesh.face([[-x, height + 0.05, 0], [x, height + 0.05, 0], [x, height + 0.25, depth + 0.1], [-x, height + 0.25, depth + 0.1]], shade(roof, 0.6), [0, -1, 0.1]);
  } else {
    for (const side of [-1, 1]) for (const z of [0, depth - post]) mesh.box([side * x - (side > 0 ? post : 0), 0, z], [side * x + (side < 0 ? post : 0), height, z + post], frame, false, 'd');
    // The roof: a slab that sails a little past the posts, lower at the back on the older kind.
    const fall = kind === 'classic' ? 0.3 : 0.06, over = 0.15;
    const top: Vec3[] = [[-x - over, height + 0.08, -over], [-x - over, height + 0.08 + fall, depth + over], [x + over, height + 0.08 + fall, depth + over], [x + over, height + 0.08, -over]];
    mesh.face(top, roof, [0, 1, 0]);
    mesh.face(top.map(([px, py, pz]): Vec3 => [px, py - 0.08, pz]).reverse(), shade(roof, 0.6), [0, -1, 0]);
    const rim = top.map(([px, py, pz]): Vec3 => [px, py - 0.08, pz]);
    top.forEach((corner, i) => { const next = (i + 1) % 4; mesh.face([rim[i], rim[next], top[next], corner], shade(frame, 1.1), [corner[0] + top[next][0], 0, corner[2] + top[next][2] - depth]); });
    // The back: glass between rails, or boards.
    if (back > 1.5) mesh.box([-x + post, 0.12, 0], [x - post, height, 0.04], frame);
    else if (back > 0.5) {
      mesh.box([-x + post, 0.3, 0.02], [x - post, height - 0.12, 0.035], glass);
      for (const y of [0.24, height - 0.12]) mesh.box([-x + post, y, 0], [x - post, y + 0.06, post], frame);
      mesh.box([-post / 2, 0.3, 0], [post / 2, height - 0.12, post], frame);
    }
    // One end closed: a panel with a poster in a frame, lit from inside. The other end is half a pane of glass.
    if (panel > 0.5) {
      mesh.box([-x, 0.25, post], [-x + 0.12, height - 0.1, depth - post], frame);
      for (const side of [-1, 1]) {
        const px = side > 0 ? -x + 0.124 : -x - 0.004;
        mesh.face([[px, 0.4, post + 0.1], [px, 0.4, depth - post - 0.1], [px, height - 0.25, depth - post - 0.1], [px, height - 0.25, post + 0.1]], tone('panelColor'), [side, 0, 0]);
      }
    } else if (back > 0.5) mesh.box([-x + 0.02, 0.3, post], [-x + 0.035, height - 0.12, depth * 0.6], back > 1.5 ? frame : glass);
    if (back > 0.5) mesh.box([x - 0.035, 0.3, post], [x - 0.02, height - 0.12, depth * 0.6], back > 1.5 ? frame : glass);
  }
  if (bench > 0.5) {
    const seat = tone('seatColor'), wide = Math.min(length - 0.8, 2.2), z0 = kind === 'canopy' ? 0.3 : 0.14;
    mesh.box([-wide / 2, 0.42, z0], [wide / 2, 0.47, z0 + 0.4], seat);
    for (const side of [-1, 1]) mesh.box([side * (wide / 2 - 0.2) - 0.03, 0, z0 + 0.12], [side * (wide / 2 - 0.2) + 0.03, 0.42, z0 + 0.28], frame, false, 'dt');
  }
  return made(mesh);
}

export const poleKinds: PartKinds = {
  wood: { about: 'A timber pole with a cross arm of three wires, a transformer, and lower cables for telephones.', numbers: { height: 10.5, arms: 1, arm: 2.4, wires: 3, lines: 2, transformer: 1, span: 30, ahead: -1, back: -1, sag: 0.7, light: 0 } },
  double: { about: 'A taller pole with two cross arms, as on a street that carries a feeder.', numbers: { height: 12.5, arms: 2, arm: 2.6, wires: 3, lines: 3, transformer: 0, span: 30, ahead: -1, back: -1, sag: 0.8, light: 0 } },
  service: { about: 'A short pole with no cross arm: cables for telephones only, and a street light on an arm.', numbers: { height: 8, arms: 0, arm: 0, wires: 0, lines: 3, transformer: 0, span: 30, ahead: -1, back: -1, sag: 0.6, light: 1 } },
};
export const poleColors = { color: '#5b4635', armColor: '#6a5440', wireColor: '#141414', ironColor: '#70757a', insulatorColor: '#b9c0c4' };

/**
 * `geo:pole`: a utility pole at the origin. Its wires run along x, half a `span` each way, sagging to the middle
 * between two poles: poles a `span` apart along x are joined by them.
 */
export function poleParts(props: Props, node: string): { geometry: Made; lantern: Made; points: { points: { position: Vec3; color: Vec3; intensity: number }[] } } {
  const { read, tone, mesh } = setUp(props, node, poleKinds, poleColors);
  const height = read('height', 3, 40), arms = Math.round(read('arms', 0, 4)), arm = read('arm', 0, 8), wires = Math.round(read('wires', 0, 8)), lines = Math.round(read('lines', 0, 8));
  const span = read('span', 0, 200), sag = read('sag', 0, 10), wood = tone('color'), wire = tone('wireColor'), iron = tone('ironColor');
  const lantern = setUp(props, node, poleKinds, poleColors).mesh;
  mesh.lathe(0, 0, [[0, 0.16], [height * 0.5, 0.135], [height, 0.105], [height, 0]], 8, side => shade(wood, 0.85 + 0.15 * ((side * 7) % 3) / 2));
  // A wire from here half a span each way: lowest at the middle between two poles. It reaches a little past the
  // middle, so that a pole moved a step along its street still meets the next.
  const each = [read('back', -1, 400), read('ahead', -1, 400)].map(one => (one < 0 ? span : one));
  const hung = (y: number, z: number, drop: number, radius: number): void => {
    for (const way of [-1, 1]) {
      const reach = each[way < 0 ? 0 : 1];
      if (!(reach > 0)) continue;
      // A shorter span hangs less.
      const low = drop * (span > 0 ? Math.min(2, (reach / span) ** 2) : 1);
      const path = Array.from({ length: 7 }, (_, i): Vec3 => { const t = i / 6 * (1 + 2.2 / reach); return [way * t * reach / 2, y - low * (1 - (1 - t) ** 2), z]; });
      tube(mesh, path, radius, wire, 3);
    }
  };
  for (let i = 0; i < arms; i++) {
    const y = height - 0.35 - i * 1.1;
    mesh.box([-0.06, y - 0.06, -arm / 2], [0.06, y + 0.06, arm / 2], tone('armColor'));
    // Braces from the arm down to the pole.
    for (const side of [-1, 1]) mesh.beam([0, y - 0.55, side * 0.1], [0, y - 0.05, side * arm * 0.3], 0.025, 0.04, iron);
    for (let w = 0; w < wires; w++) {
      const z = wires > 1 ? (w / (wires - 1) - 0.5) * (arm - 0.3) : 0, clear = Math.abs(z) < 0.2 ? (w % 2 ? 0.22 : -0.22) : 0;
      mesh.lathe(0, z + clear, [[y + 0.06, 0.03], [y + 0.12, 0.05], [y + 0.2, 0.03], [y + 0.2, 0]], 6, tone('insulatorColor'));
      hung(y + 0.2, z + clear, sag, 0.014);
    }
  }
  if (read('transformer', 0, 1) > 0.5) {
    const y = height - 0.35 - Math.max(arms, 1) * 1.1 - 0.5;
    mesh.lathe(0, 0.42, [[y - 0.9, 0], [y - 0.9, 0.24], [y, 0.24], [y + 0.05, 0.2], [y + 0.05, 0]], 10, iron);
    mesh.box([-0.04, y - 0.7, 0.1], [0.04, y - 0.1, 0.2], iron);
    for (const side of [-1, 1]) mesh.lathe(side * 0.1, 0.42, [[y + 0.05, 0.03], [y + 0.2, 0.035], [y + 0.2, 0]], 6, tone('insulatorColor'));
  }
  // Lower down, the thicker cables of the telephone company, each on its own bolt.
  const low = Math.min(height * 0.62, height - 0.35 - Math.max(arms, 1) * 1.1 - (read('transformer', 0, 1) > 0.5 ? 1.9 : 0.8));
  for (let i = 0; i < lines; i++) hung(low - i * 0.32, 0.13, sag * 0.85, 0.022);
  if (read('light', 0, 1) > 0.5) {
    // A street light on an arm, out over the road toward +z.
    const y = height - 0.5, reach = 2.2;
    tube(mesh, [[0, y - 0.5, 0.1], [0, y, 0.7], [0, y + 0.12, reach]], 0.035, iron, 6);
    mesh.box([-0.13, y + 0.06, reach - 0.1], [0.13, y + 0.16, reach + 0.5], iron);
    lantern.box([-0.1, y + 0.03, reach], [0.1, y + 0.06, reach + 0.4], [1, 0.93, 0.78]);
    return { geometry: made(mesh), lantern: made(lantern), points: { points: [{ position: [0, y, reach + 0.2], color: [1, 0.9, 0.72], intensity: 1 }] } };
  }
  return { geometry: made(mesh), lantern: made(lantern), points: { points: [] } };
}

export const coneKinds: PartKinds = {
  cone: { about: 'A traffic cone on a square foot, with a white band.', numbers: { height: 0.7, radius: 0.14, bands: 1 } },
  tall: { about: 'A tall thin cone with two bands, for a lane closed a long way.', numbers: { height: 1.05, radius: 0.1, bands: 2 } },
  drum: { about: 'A traffic barrel: a broad drum with stripes round it.', numbers: { height: 1, radius: 0.28, bands: 2 } },
  post: { about: 'A thin post that bends when it is hit, on a round foot: the edge of a lane.', numbers: { height: 0.9, radius: 0.04, bands: 2 }, colors: { color: '#f0efe9', bandColor: '#d7dbe0' } },
};
export const coneColors = { color: '#e8641b', bandColor: '#f2f0ea', footColor: '#1d1e20' };

/** `geo:cone`: what stands in a road to keep traffic off part of it. */
export function coneMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, coneKinds, coneColors);
  const height = read('height', 0.2, 3), radius = read('radius', 0.02, 1), bands = Math.round(read('bands', 0, 6)), color = tone('color'), band = tone('bandColor'), foot = tone('footColor');
  // Its outline: how far out it is at each share of its height.
  const out = (t: number): number => (kind === 'drum' ? radius * (1 - 0.12 * t) : kind === 'post' ? radius : radius * (1 - 0.82 * t) + 0.004);
  const y0 = kind === 'drum' ? 0.06 : 0.03, steps = Math.max(1, bands) * 4 + 1;
  if (kind === 'drum') mesh.lathe(0, 0, [[0, radius * 1.15], [y0, radius * 1.15], [y0, radius]], 14, foot);
  else if (kind === 'post') mesh.lathe(0, 0, [[0, 0.11], [y0, 0.1], [y0 + 0.02, radius]], 10, foot);
  else mesh.box([-radius * 1.5, 0, -radius * 1.5], [radius * 1.5, y0, radius * 1.5], foot, false, 'd');
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, striped = bands > 0 && i % 4 === 2;
    mesh.lathe(0, 0, [[y0 + (height - y0) * t0, out(t0)], [y0 + (height - y0) * t1, out(t1)]], kind === 'post' ? 6 : 12, striped ? band : color);
  }
  mesh.lathe(0, 0, [[height, out(1)], [height, 0]], kind === 'post' ? 6 : 12, shade(color, 0.8));
  return made(mesh);
}

export const barrierKinds: PartKinds = {
  sawhorse: { about: 'A striped board on two A-frames: a street closed for a day.', numbers: { length: 2.4, height: 1.05, depth: 0.55 } },
  jersey: { about: 'A concrete barrier, broad at its foot: the edge of road works, or a median.', numbers: { length: 3, height: 0.81, depth: 0.6 }, colors: { color: '#a9a69d' } },
  water: { about: 'A plastic barrier filled with water, in the shape of a concrete one.', numbers: { length: 2, height: 0.9, depth: 0.5 }, colors: { color: '#e8641b', stripeColor: '#f2f0ea' } },
  rail: { about: 'A steel crowd barrier: a frame of upright bars on two flat feet.', numbers: { length: 2.3, height: 1.1, depth: 0.5 }, colors: { color: '#9aa0a5' } },
  fence: { about: 'A panel of temporary fence round a building site, standing in two blocks.', numbers: { length: 3.4, height: 2, depth: 0.5 }, colors: { color: '#9aa0a5' } },
};
export const barrierColors = { color: '#f2f0ea', stripeColor: '#e8641b', footColor: '#4a4d50' };

/** `geo:barrier`: a barrier along x at the origin. */
export function barrierMesh(props: Props, node: string): Made {
  const { kind, read, tone, mesh } = setUp(props, node, barrierKinds, barrierColors);
  const length = read('length', 0.5, 20), height = read('height', 0.3, 5), depth = read('depth', 0.1, 3), color = tone('color'), stripe = tone('stripeColor'), foot = tone('footColor');
  const x = length / 2, z = depth / 2;
  if (kind === 'jersey' || kind === 'water') {
    // The same outline all along: a broad foot, a slope, a narrow wall.
    const outline: [number, number][] = [[z, 0], [z, height * 0.1], [z * 0.5, height * 0.4], [z * 0.32, height], [-z * 0.32, height], [-z * 0.5, height * 0.4], [-z, height * 0.1], [-z, 0]];
    outline.forEach(([za, ya], i) => {
      if (i === outline.length - 1) return;
      const [zb, yb] = outline[i + 1];
      // What looks up is lighter than what looks along the ground.
      mesh.face([[-x, ya, za], [x, ya, za], [x, yb, zb], [-x, yb, zb]], shade(color, za === zb ? 0.9 : 1), [0, za - zb, yb - ya]);
    });
    for (const side of [-1, 1]) mesh.face(outline.map(([oz, oy]): Vec3 => [side * x, oy, oz]), shade(color, 0.85), [side, 0, 0]);
    // A band along a plastic one, where the next is hooked on.
    if (kind === 'water') {
      for (const side of [-1, 1]) {
        const at = (y: number): number => side * (z * (0.5 - 0.18 * (y - 0.4) / 0.6) + 0.004);
        mesh.face([[-x * 0.86, height * 0.58, at(0.58)], [x * 0.86, height * 0.58, at(0.58)], [x * 0.86, height * 0.8, at(0.8)], [-x * 0.86, height * 0.8, at(0.8)]], stripe, [0, 0.2, side]);
      }
    }
    return made(mesh);
  }
  if (kind === 'sawhorse') {
    for (const side of [-1, 1]) for (const lean of [-1, 1]) mesh.beam([side * (x - 0.25), 0, lean * z], [side * (x - 0.25), height, lean * 0.03], 0.04, 0.07, foot);
    // The board: stripes that slope, by turns white and orange.
    const y0 = height - 0.24, y1 = height - 0.02, count = Math.max(2, Math.round(length / 0.3));
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const a = -x + length * i / count, b = -x + length * (i + 1) / count, slope = 0.12;
        const corners: Vec3[] = [[Math.max(-x, a - slope), y0, side * 0.05], [Math.min(x, b - slope), y0, side * 0.05], [Math.min(x, b + slope), y1, side * 0.05], [Math.max(-x, a + slope), y1, side * 0.05]];
        mesh.face(corners, i % 2 ? color : stripe, [0, 0, side]);
      }
    }
    mesh.box([-x, y0, -0.05], [x, y1, 0.05], color, false, 'fb');
    return made(mesh);
  }
  // A frame of round bar on two feet across it, filled with upright bars: close together on a crowd barrier, a mesh on a fence.
  const bar = kind === 'fence' ? 0.02 : 0.018, low = kind === 'fence' ? 0.18 : 0.14, pitch = kind === 'fence' ? 0.22 : 0.13;
  tube(mesh, [[-x, low, 0], [-x, height, 0], [x, height, 0], [x, low, 0], [-x, low, 0]], bar, color, 6);
  for (let at = -x + pitch; at < x - pitch / 2; at += pitch) mesh.box([at - 0.005, low, -0.005], [at + 0.005, height, 0.005], color, false, 'dt');
  if (kind === 'fence') for (let y = low + pitch; y < height - pitch / 2; y += pitch) mesh.box([-x, y - 0.005, -0.005], [x, y + 0.005, 0.005], color, false, 'lr');
  for (const side of [-1, 1]) {
    if (kind === 'fence') mesh.box([side * (x - 0.19) - 0.18, 0, -z], [side * (x - 0.19) + 0.18, 0.12, z], foot, false, 'd');
    else mesh.box([side * (x - 0.25) - 0.03, 0, -z], [side * (x - 0.25) + 0.03, 0.025, z], color, false, 'd');
    if (kind !== 'fence') mesh.box([side * (x - 0.25) - 0.012, 0.02, -0.012], [side * (x - 0.25) + 0.012, low, 0.012], color, false, 'dt');
  }
  return made(mesh);
}

export const newsboxKinds: PartKinds = {
  box: { about: 'A newspaper box on a post: a window in its door, and the paper\'s name over it.', numbers: { height: 1.2, width: 0.5, depth: 0.42, count: 1 } },
  rack: { about: 'Three boxes side by side on one base, each a paper of its own.', numbers: { height: 1.25, width: 0.46, depth: 0.42, count: 3 } },
  cabinet: { about: 'A low cabinet for a free paper, its door a slope of clear plastic.', numbers: { height: 0.95, width: 0.55, depth: 0.45, count: 1 }, colors: { color: '#c63a2e' } },
};
export const newsboxColors = { color: '#2a5d9f', color2: '#c63a2e', color3: '#e0a62b', glassColor: '#b8c4c9', paperColor: '#e9e6dc', textColor: '#f2f0ea', footColor: '#2a2d30' };

/** `geo:newsbox`: newspaper boxes at the origin, their doors toward +z. */
export function newsboxMesh(props: Props, node: string): Made {
  const { kind, read, tone, word, mesh } = setUp(props, node, newsboxKinds, newsboxColors);
  const height = read('height', 0.5, 2.5), width = read('width', 0.2, 2), depth = read('depth', 0.2, 2), count = Math.round(read('count', 1, 8));
  const text = word('text', 'NEWS'), foot = tone('footColor'), whole = count * width + (count - 1) * 0.03;
  for (let i = 0; i < count; i++) {
    const color = tone(['color', 'color2', 'color3'][i % 3]), x0 = -whole / 2 + i * (width + 0.03), x1 = x0 + width, z = depth / 2;
    if (kind === 'cabinet') {
      mesh.box([x0, 0.08, -z], [x1, height * 0.55, z], color);
      // The door slopes back from its foot to the top of the cabinet.
      const front: Vec3[] = [[x0, height * 0.55, z], [x1, height * 0.55, z], [x1, height, z * 0.1], [x0, height, z * 0.1]];
      mesh.face(front, tone('glassColor'), [0, 0.5, 1]);
      mesh.box([x0, height * 0.55, -z], [x1, height, z * 0.1], color);
      for (const side of [x0, x1]) mesh.face([[side, height * 0.55, z * 0.1], [side, height * 0.55, z], [side, height, z * 0.1]], color, [side === x0 ? -1 : 1, 0, 0]);
      for (const sx of [x0 + 0.06, x1 - 0.06]) mesh.box([sx - 0.03, 0, -z + 0.05], [sx + 0.03, 0.08, z - 0.05], foot, false, 'dt');
      written(mesh, text, [(x0 + x1) / 2, height * 0.32, z + 0.004], [1, 0, 0], [0, 1, 0], 0.09, tone('textColor'), width * 0.8);
      continue;
    }
    const body = height * 0.52;
    mesh.box([x0, body, -z], [x1, height, z], color);
    // The window in the door, the paper behind it, and the name over it.
    mesh.box([x0 + 0.05, body + 0.07, z], [x1 - 0.05, height - 0.2, z + 0.006], tone('glassColor'), false, 'b');
    mesh.box([x0 + 0.09, body + 0.1, z + 0.006], [x1 - 0.09, height - 0.26, z + 0.009], tone('paperColor'), false, 'b');
    written(mesh, text, [(x0 + x1) / 2, height - 0.1, z + 0.004], [1, 0, 0], [0, 1, 0], 0.075, tone('textColor'), width * 0.8);
    mesh.box([x1 - 0.1, height - 0.19, z], [x1 - 0.04, height - 0.03, z + 0.03], foot, false, 'b');
    if (count === 1) {
      mesh.box([(x0 + x1) / 2 - 0.05, 0.03, -0.05], [(x0 + x1) / 2 + 0.05, body, 0.05], foot, false, 'dt');
      mesh.box([x0 + 0.04, 0, -z + 0.04], [x1 - 0.04, 0.03, z - 0.04], foot, false, 'd');
    }
  }
  if (count > 1 && kind !== 'cabinet') {
    // One base for them all: a rail on two legs.
    mesh.box([-whole / 2, height * 0.52 - 0.05, -0.08], [whole / 2, height * 0.52, 0.08], foot, false, 't');
    for (const side of [-1, 1]) {
      mesh.box([side * (whole / 2 - 0.15) - 0.035, 0.03, -0.035], [side * (whole / 2 - 0.15) + 0.035, height * 0.52 - 0.05, 0.035], foot, false, 'dt');
      mesh.box([side * (whole / 2 - 0.15) - 0.05, 0, -depth / 2 + 0.02], [side * (whole / 2 - 0.15) + 0.05, 0.03, depth / 2 - 0.02], foot, false, 'd');
    }
  }
  return made(mesh);
}
