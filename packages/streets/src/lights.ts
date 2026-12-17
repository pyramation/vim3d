import { type PartKinds, setUp, sphere } from './furniture.js';
import { arc, type Made, made, Mesh, oneOf, type Places, type Props, type Rgb, shade, tube, type Vec3 } from './kit.js';

export const lampKinds: PartKinds = {
  acorn: { about: 'An old street lamp: a fluted iron post with an acorn-shaped lantern on top.', numbers: { height: 4.2, arm: 0, arms: 1, base: 0.2 } },
  lantern: { about: 'A gas lamp: a four-sided glass lantern with a little roof, on an iron post.', numbers: { height: 3.4, arm: 0, arms: 1, base: 0.18 } },
  globe: { about: 'A post with a round white globe: a park or a promenade.', numbers: { height: 3.6, arm: 0, arms: 1, base: 0.16 } },
  twin: { about: 'An iron post with globes on curved brackets: two as it comes, or three or four round it.', numbers: { height: 4.4, arm: 0.5, arms: 2, base: 0.22 } },
  triple: { about: 'A tall ornate standard for a grand street: a lantern at its top and one on a bracket each side, or three or four round it.', numbers: { height: 7.6, arm: 0.6, arms: 2, base: 0.26 }, colors: { color: '#5c5935', lightColor: '#f1dda9' } },
  crook: { about: 'A post that bends over at the top like a shepherd\'s crook, with a lantern hanging from the end.', numbers: { height: 5, arm: 1.1, arms: 1, base: 0.18 } },
  cobra: { about: 'A highway light: a tall steel pole with an arm reaching over the road and a flat head. With two arms it stands in the middle of a road.', numbers: { height: 9, arm: 2.2, arms: 1, base: 0.16 }, colors: { color: '#8c9196' } },
  modern: { about: 'A square post with a flat head cantilevered from its top.', numbers: { height: 6, arm: 0.9, arms: 1, base: 0.14 }, colors: { color: '#3a3f44' } },
  path: { about: 'A low light beside a path: a short post with a lit band under its cap.', numbers: { height: 1, arm: 0, arms: 1, base: 0.07 }, colors: { color: '#3a3f44' } },
};
export const lampColors = { color: '#1f2b27', lightColor: '#fff1c8' };

/**
 * A street lamp standing at the origin. An arm reaches toward +z; more arms are set evenly round the post.
 * `geometry` is its post and `lantern` the part that is lit, for a scene to make glow; `points` are where its
 * lights are.
 */
export function lampParts(props: Props, node: string): { geometry: Made; lantern: Made; points: Places } {
  const { kind, read, tone, mesh } = setUp(props, node, lampKinds, lampColors);
  const height = read('height', 0.3, 30), arm = read('arm', 0, 10), arms = Math.round(read('arms', 1, 4)), base = read('base', 0.03, 1);
  const post = tone('color'), light = tone('lightColor'), glow = new Mesh(), points: Places = { points: [] };
  // A light there takes the lantern's colour, no brighter than 1 in any part.
  const most = Math.max(1, ...light), lit = (at: Vec3): void => { points.points.push({ position: at, color: [light[0] / most, light[1] / most, light[2] / most] }); };
  // An old iron post: a fluted foot, a slender shaft, and a collar at its top.
  const iron = (top: number): void => mesh.lathe(0, 0, [[0, base], [0.12, base], [0.2, base * 0.75], [Math.min(0.7, top * 0.25), base * 0.55], [Math.min(0.85, top * 0.3), base * 0.42],
    [Math.min(0.95, top * 0.34), 0.075], [top - 0.07, 0.055], [top - 0.04, 0.1], [top, 0.1], [top, 0]], 12, post);
  // The ways its arms go, the first toward +z.
  const ways = Array.from({ length: arms }, (_, i): Vec3 => [Math.cos((90 + i * 360 / arms) * Math.PI / 180), 0, Math.sin((90 + i * 360 / arms) * Math.PI / 180)]);
  if (kind === 'acorn') {
    iron(height - 0.66);
    mesh.lathe(0, 0, [[height - 0.66, 0.07], [height - 0.55, 0.16]], 12, post);
    glow.lathe(0, 0, [[height - 0.55, 0.15], [height - 0.4, 0.21], [height - 0.25, 0.19], [height - 0.08, 0.08]], 12, light);
    mesh.lathe(0, 0, [[height - 0.08, 0.1], [height - 0.04, 0.05], [height, 0.012], [height, 0]], 12, post);
    lit([0, height - 0.35, 0]);
  } else if (kind === 'lantern') {
    iron(height - 0.78);
    // Four panes that lean out, under a roof with a finial.
    mesh.lathe(0, 0, [[height - 0.78, 0.05], [height - 0.74, 0.13]], 4, post);
    glow.lathe(0, 0, [[height - 0.74, 0.12], [height - 0.3, 0.2]], 4, light);
    mesh.lathe(0, 0, [[height - 0.3, 0.24], [height - 0.13, 0.07], [height - 0.06, 0.035], [height, 0.012], [height, 0]], 4, post);
    lit([0, height - 0.5, 0]);
  } else if (kind === 'globe') {
    mesh.lathe(0, 0, [[0, base], [0.1, base], [0.18, 0.07], [height - 0.5, 0.05], [height - 0.46, 0.09], [height - 0.42, 0.09]], 12, post);
    glow.lathe(0, 0, sphere(height - 0.22, 0.22, -80, 90, 8), 14, light);
    lit([0, height - 0.22, 0]);
  } else if (kind === 'twin') {
    const reach = Math.max(arm, 0.25), top = height - 0.2;
    iron(top - 0.55);
    mesh.lathe(0, 0, [[top - 0.55, 0.05], [top - 0.1, 0.035], [top, 0.05], [top + 0.06, 0.012], [top + 0.06, 0]], 10, post);
    for (const way of ways) {
      // A bracket that swings out and up to hold its globe.
      tube(mesh, arc([0, top - 0.55, 0], [way[0], 0, way[2]], [0, -1, 0], reach, 90, 0, 8).map(([x, y, z]): Vec3 => [x, top - 0.55 - (top - 0.55 - y) * (0.4 / reach), z]), 0.022, post, 6);
      mesh.lathe(way[0] * reach, way[2] * reach, [[top - 0.55, 0.03], [top - 0.5, 0.08], [top - 0.46, 0.08]], 10, post);
      glow.lathe(way[0] * reach, way[2] * reach, sphere(top - 0.3, 0.17, -75, 90, 7), 12, light);
      lit([way[0] * reach, top - 0.3, way[2] * reach]);
    }
  } else if (kind === 'triple') {
    const reach = Math.max(arm, 0.3), neck = height - 0.9;
    iron(neck);
    mesh.lathe(0, 0, [[neck, 0.06], [height - 0.42, 0.05]], 10, post);
    // A lantern: a cup, a glass that swells and narrows, and a finial. `y` is the foot of its glass.
    const lantern = (x: number, z: number, y: number): void => {
      mesh.lathe(x, z, [[y - 0.06, 0.03], [y, 0.1]], 10, post);
      glow.lathe(x, z, [[y, 0.12], [y + 0.14, 0.15], [y + 0.23, 0.12], [y + 0.33, 0.035]], 10, light);
      mesh.lathe(x, z, [[y + 0.33, 0.05], [y + 0.38, 0.012], [y + 0.38, 0]], 10, post);
      lit([x, y + 0.15, z]);
    };
    lantern(0, 0, height - 0.38);
    for (const way of ways) {
      // A bracket that curves out and up to a lantern lower than the one at the top.
      tube(mesh, [[0, neck - 0.32, 0], [way[0] * reach * 0.55, neck - 0.26, way[2] * reach * 0.55], [way[0] * reach, neck - 0.04, way[2] * reach]], 0.027, post, 6);
      lantern(way[0] * reach, way[2] * reach, neck + 0.02);
    }
  } else if (kind === 'crook') {
    const r = Math.max(arm, 0.3) / 2, spring = height - r;
    mesh.lathe(0, 0, [[0, base], [0.12, base], [0.25, base * 0.6], [0.6, 0.07], [spring, 0.05]], 12, post);
    for (const way of ways) {
      tube(mesh, arc([way[0] * r, spring, way[2] * r], [way[0], 0, way[2]], [0, 1, 0], r, 180, -25, 12), 0.04, post);
      const [x, y, z] = arc([way[0] * r, spring, way[2] * r], [way[0], 0, way[2]], [0, 1, 0], r, -25, -25, 1)[0];
      // A shade like a bell, and the light under it.
      mesh.lathe(x, z, [[y - 0.34, 0.21], [y - 0.16, 0.12], [y - 0.06, 0.045], [y, 0.035]], 12, post);
      glow.lathe(x, z, sphere(y - 0.34, 0.14, -90, 0, 4), 12, light);
      lit([x, y - 0.4, z]);
    }
  } else if (kind === 'cobra' || kind === 'modern') {
    const reach = Math.max(arm, 0.3);
    if (kind === 'cobra') mesh.lathe(0, 0, [[0, base], [0.5, base * 0.8], [0.55, 0.11], [height, 0.07], [height, 0]], 10, post);
    else {
      mesh.box([-base, 0, -base], [base, 0.03, base], post, false, 'd');
      mesh.box([-0.06, 0.03, -0.06], [0.06, height, 0.06], post, false, 'd');
    }
    // One arm over the road, or one each way from a post in the middle of it.
    for (const side of arms > 1 ? [1, -1] : [1]) {
      const span = (a: number, b: number): [number, number] => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
      if (kind === 'cobra') {
        const path: Vec3[] = [];
        for (let i = 0; i <= 8; i++) path.push([0, height - 0.25 + 0.75 * (1 - (1 - i / 8) ** 2), side * reach * i / 8]);
        tube(mesh, path, 0.045, post);
        const y = path[8][1], [z0, z1] = span(reach - 0.1, reach + 0.55), [l0, l1] = span(reach + 0.05, reach + 0.5);
        mesh.box([-0.14, y - 0.06, z0], [0.14, y + 0.05, z1], post);
        glow.face([[-0.11, y - 0.07, l0], [0.11, y - 0.07, l0], [0.11, y - 0.07, l1], [-0.11, y - 0.07, l1]], light, [0, -1, 0]);
        lit([0, y - 0.12, side * (reach + 0.27)]);
      } else {
        const [z0, z1] = span(0.06, reach), [l0, l1] = span(reach - 0.5, reach - 0.04);
        mesh.box([-0.09, height - 0.07, z0], [0.09, height, z1], post);
        glow.face([[-0.07, height - 0.08, l0], [0.07, height - 0.08, l0], [0.07, height - 0.08, l1], [-0.07, height - 0.08, l1]], light, [0, -1, 0]);
        lit([0, height - 0.13, side * (reach - 0.27)]);
      }
    }
  } else {
    mesh.lathe(0, 0, [[0, base * 1.3], [0.03, base * 1.3], [0.05, base], [height - 0.22, base]], 12, post);
    glow.lathe(0, 0, [[height - 0.22, base * 0.9], [height - 0.06, base * 0.9]], 12, light);
    mesh.lathe(0, 0, [[height - 0.06, base * 1.25], [height, base * 1.15], [height, 0]], 12, post);
    lit([0, height - 0.14, 0]);
  }
  return { geometry: made(mesh), lantern: made(glow), points };
}

export const signalKinds: PartKinds = {
  post: { about: 'A traffic light on a post at the side of the road.', numbers: { height: 3.2, arm: 0, heads: 1 } },
  mast: { about: 'A tall pole with an arm over the road that carries the lights above the lanes, and one more on the pole.', numbers: { height: 6, arm: 6, heads: 2 } },
  walk: { about: 'A signal for people on foot: one box on a short post.', numbers: { height: 2.6, arm: 0, heads: 1 } },
};
export const signalLit = ['red', 'amber', 'green', 'none'] as const;
export const signalColors = { color: '#2b2f33', housingColor: '#c9a21c', redColor: '#e03a2a', amberColor: '#f0b428', greenColor: '#2fc46a', walkColor: '#f2f0e6' };

/**
 * A traffic signal standing at the origin. Its lights face +x, toward traffic coming along the street from that
 * side, and the arm of a `mast` reaches toward +z, over the road. `lit` names the light that is on: it is in
 * `lantern`, for a scene to make glow, and the others are dark.
 */
export function signalParts(props: Props, node: string): { geometry: Made; lantern: Made; points: Places } {
  const { kind, read, tone, invalid, mesh } = setUp(props, node, signalKinds, signalColors);
  const height = read('height', 1, 20), arm = read('arm', 0, 30), heads = Math.round(read('heads', 1, 6));
  const on = oneOf(props, 'lit', signalLit, 'green', invalid), pole = tone('color'), housing = tone('housingColor');
  const glow = new Mesh(), points: Places = { points: [] };
  // A head, made facing +z with the foot of its box at the origin, then turned to face +x and set where it hangs.
  const head = (at: Vec3): void => {
    const box = new Mesh(), lamp = new Mesh(), walk = kind === 'walk';
    const lights: [string, Rgb][] = walk ? [['green', tone('walkColor')]] : [['green', tone('greenColor')], ['amber', tone('amberColor')], ['red', tone('redColor')]];
    const tall = walk ? 0.42 : 1.02, wide = walk ? 0.42 : 0.34;
    box.box([-wide / 2, 0, -0.1], [wide / 2, tall, 0.1], housing);
    lights.forEach(([name, color], i) => {
      const y = walk ? tall / 2 : 0.19 + i * 0.32, shown = walk ? on !== 'none' : on === name, radius = walk ? 0.15 : 0.105;
      const corners = Array.from({ length: walk ? 4 : 14 }, (_, k): Vec3 => {
        const angle = (walk ? 45 : 0) * Math.PI / 180 + k / (walk ? 4 : 14) * 2 * Math.PI;
        return [Math.cos(angle) * radius, y + Math.sin(angle) * radius, 0.104];
      });
      (shown ? lamp : box).face(corners, shown ? color : shade(color, 0.07), [0, 0, 1]);
      // A hood over each light keeps the sun off it.
      if (!walk) box.box([-radius - 0.02, y + radius, 0.1], [radius + 0.02, y + radius + 0.015, 0.24], shade(housing, 0.5));
      // A signal's light is its own colour, and faint beside a street lamp's.
      if (shown) points.points.push({ position: [at[0] + 0.12, at[1] + y, at[2]], color: color.map(part => part / Math.max(1, ...color)) as Vec3, intensity: 1.5 });
    });
    for (const [part, into] of [[box, mesh], [lamp, glow]] as const) into.place({ ...made(part), glass: [] }, at, [0, 0, -1], [0, 1, 0], [1, 0, 0]);
  };
  if (kind === 'mast') {
    mesh.lathe(0, 0, [[0, 0.2], [0.3, 0.2], [0.34, 0.13], [height, 0.09], [height, 0]], 12, pole);
    tube(mesh, [[0, height - 0.5, 0], [0, height - 0.32, arm * 0.3], [0, height - 0.25, arm]], 0.06, pole);
    for (let i = 0; i < heads; i++) {
      const z = arm * (heads === 1 ? 0.85 : 0.45 + 0.5 * i / (heads - 1));
      mesh.box([-0.02, height - 0.42, z - 0.02], [0.02, height - 0.26, z + 0.02], pole);
      head([0.1, height - 0.42 - 1.02, z]);
    }
    head([0.12, Math.min(3, height * 0.5), 0.26]);
    mesh.box([0, Math.min(3, height * 0.5) + 0.4, 0.05], [0.06, Math.min(3, height * 0.5) + 0.46, 0.26], pole);
  } else {
    const tall = kind === 'walk' ? 0.42 : 1.02;
    mesh.lathe(0, 0, [[0, 0.1], [0.04, 0.1], [0.08, 0.05], [height, 0.05], [height, 0]], 10, pole);
    for (let i = 0; i < heads; i++) head([0.11, height - tall - 0.05 - i * (tall + 0.08), 0]);
  }
  return { geometry: made(mesh), lantern: made(glow), points };
}
