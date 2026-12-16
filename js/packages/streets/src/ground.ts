import { fail } from '@vim3d/core';

import { chance, colorOf, type Invalid, type Made, made, Mesh, oneOf, type Places, type Props, reader, type Rgb, shade, type Vec3 } from './kit.js';

/** Paint lies this far above what it is painted on, so that the two are never mistaken for each other. */
const lift = 0.012;
/** A flat rectangle lying level at a height, facing up. */
const flat = (mesh: Mesh, x0: number, x1: number, z0: number, z1: number, y: number, color: Rgb): void => {
  if (x1 - x0 > 1e-6 && z1 - z0 > 1e-6) mesh.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], color, [0, 1, 0]);
};

export const roadDefaults = { length: 40, width: 11, lanes: 2, parking: 2.2, line: 0.12, dash: 3, gap: 6, stall: 6, crosswalk: 3 };
export const roadCentres = ['double', 'solid', 'dashed', 'none'] as const;
export const roadCrosswalks = ['none', 'start', 'end', 'both'] as const;
export const roadColors = { color: '#3b3d40', lineColor: '#e4e2d8', centreColor: '#d6ad36' };

/**
 * A road: a run of asphalt along x, `width` from curb to curb about z = 0, with its paint. Lanes are shared between
 * the two ways; `parking` is a lane for standing cars along each curb, marked off with ticks.
 */
export function roadMesh(props: Props, node: string): Made {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const read = reader(props, roadDefaults, invalid);
  const length = read('length', 0.5, 5000), width = read('width', 1, 100), lanes = Math.round(read('lanes', 1, 12)), parking = read('parking', 0, 6);
  const line = read('line', 0, 1), dash = read('dash', 0.2, 50), gap = read('gap', 0, 50), stall = read('stall', 2, 20), crosswalk = read('crosswalk', 0.5, 10);
  const centre = oneOf(props, 'centre', roadCentres, 'double', invalid), walks = oneOf(props, 'crosswalks', roadCrosswalks, 'none', invalid);
  const color = colorOf(props, 'color', roadColors.color, invalid), white = colorOf(props, 'lineColor', roadColors.lineColor, invalid);
  const yellow = colorOf(props, 'centreColor', roadColors.centreColor, invalid);
  const travel = width - 2 * parking;
  if (travel < 1) return invalid('width must leave room for traffic between the parking lanes');
  const mesh = new Mesh(), x0 = -length / 2, x1 = length / 2;
  mesh.box([x0, -0.25, -width / 2], [x1, 0, width / 2], color, false, 'd');
  // Paint stops short of a crossing.
  const p0 = walks === 'start' || walks === 'both' ? x0 + 0.6 + crosswalk + 1.2 : x0, p1 = walks === 'end' || walks === 'both' ? x1 - 0.6 - crosswalk - 1.2 : x1;
  const solid = (z: number, tone: Rgb): void => flat(mesh, p0, p1, z - line / 2, z + line / 2, lift, tone);
  const dashed = (z: number, tone: Rgb): void => {
    for (let x = p0 + gap / 2; x < p1 - 0.1; x += dash + gap) flat(mesh, x, Math.min(x + dash, p1), z - line / 2, z + line / 2, lift, tone);
  };
  if (line > 0 && p1 - p0 > 1) {
    // With two ways, the middle of the road; with an odd count of lanes it is one-way and has none.
    const each = travel / lanes;
    if (lanes % 2 === 0) {
      if (centre === 'double') { solid(-line, yellow); solid(line, yellow); }
      else if (centre === 'solid') solid(0, yellow);
      else if (centre === 'dashed') dashed(0, yellow);
    }
    for (let lane = 1; lane < lanes; lane++) if (lane * 2 !== lanes) dashed(-travel / 2 + lane * each, white);
    if (parking > 0.5) {
      for (const side of [-1, 1]) {
        const edge = side * travel / 2;
        for (let x = p0 + stall / 2; x < p1 - 0.2; x += stall) {
          flat(mesh, x - line / 2, x + line / 2, Math.min(edge, side * width / 2), Math.max(edge, side * width / 2), lift, white);
          flat(mesh, x - 0.6, x + 0.6, edge - line / 2, edge + line / 2, lift, white);
        }
      }
    }
  }
  // A crossing: bars along the road, from curb to curb.
  for (const [on, from] of [[walks === 'start' || walks === 'both', x0 + 0.6], [walks === 'end' || walks === 'both', x1 - 0.6 - crosswalk]] as const) {
    if (!on) continue;
    for (let z = -width / 2 + 0.35; z + 0.45 <= width / 2 - 0.2; z += 0.9) flat(mesh, from, from + crosswalk, z, z + 0.45, lift, white);
  }
  return made(mesh);
}

export const curbDefaults = { length: 40, height: 0.15, width: 0.15, gutter: 0.45 };
export const curbColors = { color: '#b3b0a8', gutterColor: '#9a9892' };

function curbInto(mesh: Mesh, x0: number, x1: number, height: number, width: number, gutter: number, color: Rgb, pan: Rgb): void {
  mesh.box([x0, 0, 0], [x1, height, width], color, false, 'd');
  if (gutter > 0) mesh.box([x0, 0, -gutter], [x1, lift, 0], pan, false, 'db');
}

/** A curb along x: its face to the road at z = 0, its top `height` above the road, and a gutter at its foot. */
export function curbMesh(props: Props, node: string): Made {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const read = reader(props, curbDefaults, invalid);
  const length = read('length', 0.1, 5000), mesh = new Mesh();
  curbInto(mesh, -length / 2, length / 2, read('height', 0.01, 1), read('width', 0.02, 2), read('gutter', 0, 3),
    colorOf(props, 'color', curbColors.color, invalid), colorOf(props, 'gutterColor', curbColors.gutterColor, invalid));
  return made(mesh);
}

export const sidewalkDefaults = { length: 40, width: 3, curb: 0.15, curbWidth: 0.15, gutter: 0.45, slab: 1.2, joint: 0.015, strip: 0, pits: 0, pit: 1.2, drive: 3, ramp: 0.9, seed: 0 };
export const sidewalkColors = { color: '#bcb9b0', jointColor: '#86837c', curbColor: '#b3b0a8', gutterColor: '#9a9892', stripColor: '#4f6f37', pitColor: '#3f3024', edgeColor: '#8f8c85' };

/**
 * A sidewalk along x beside a road: a curb with its face at z = 0, and behind it (toward +z) paving in slabs, up
 * to `width` from the curb's face. `strip` is a planted strip between curb and paving; `pits` is how far apart
 * tree pits are cut in the paving; `drives` lists where driveways cross it, each a place along x.
 */
export function sidewalkParts(props: Props, node: string): { geometry: Made; trees: Places } {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const read = reader(props, sidewalkDefaults, invalid);
  const length = read('length', 0.5, 5000), width = read('width', 0.5, 50), height = read('curb', 0.01, 1), curbWidth = read('curbWidth', 0.02, 2);
  const gutter = read('gutter', 0, 3), slab = read('slab', 0.2, 20), joint = read('joint', 0, 0.2), strip = read('strip', 0, 20), pits = read('pits', 0, 500);
  const pit = read('pit', 0.3, 5), drive = read('drive', 1, 20), ramp = read('ramp', 0.2, 5), seed = read('seed', -2147483648, 2147483647);
  const tone = (name: keyof typeof sidewalkColors): Rgb => colorOf(props, name, sidewalkColors[name], invalid);
  const color = tone('color'), lines = tone('jointColor'), curb = tone('curbColor'), pan = tone('gutterColor'), planted = tone('stripColor'), soil = tone('pitColor'), edging = tone('edgeColor');
  const inner = curbWidth + strip;
  if (width - inner < 0.2) return invalid('width must leave room for paving behind the curb and the strip');
  const drives = props.drives ?? [];
  if (!Array.isArray(drives) || !drives.every(at => typeof at === 'number' && Number.isFinite(at))) return invalid('drives must be a list of numbers: where along it each driveway is');
  const x0 = -length / 2, x1 = length / 2, mesh = new Mesh();
  // Where driveways cross, in order and not overlapping: the curb drops there and the ground ramps up to the paving.
  const cuts = [...drives as number[]].sort((a, b) => a - b).map(at => [Math.max(x0, at - drive / 2), Math.min(x1, at + drive / 2)] as const).filter(([a, b]) => b - a > 0.2)
    .reduce<(readonly [number, number])[]>((kept, cut) => (kept.length && cut[0] < kept[kept.length - 1][1] + 0.05 ? kept : [...kept, cut]), []);
  // Paving of one rectangle, in slabs on a grid that is the same along the whole walk.
  const rows = Math.max(1, Math.round((width - inner) / slab));
  const pave = (a: number, b: number, z0: number): void => {
    if (b - a < 1e-6 || width - z0 < 1e-6) return;
    flat(mesh, a, b, z0, width, height - 0.004, lines);
    for (let i = Math.floor((a - x0) / slab); x0 + i * slab < b; i++) {
      for (let j = 0; j < rows; j++) {
        const zA = inner + (width - inner) * j / rows, zB = inner + (width - inner) * (j + 1) / rows;
        flat(mesh, Math.max(a, x0 + i * slab) + joint / 2, Math.min(b, x0 + (i + 1) * slab) - joint / 2, Math.max(z0, zA + joint / 2), zB - joint / 2,
          height, shade(color, 0.94 + 0.1 * chance(i, j, seed)));
      }
    }
  };
  const low = 0.025;
  let from = x0;
  for (const [a, b] of [...cuts, [x1, x1] as const]) {
    // An ordinary stretch: curb, strip and paving.
    if (a - from > 1e-6) {
      curbInto(mesh, from, a, height, curbWidth, gutter, curb, pan);
      if (strip > 0) flat(mesh, from, a, curbWidth, inner, height - 0.02, planted);
      pave(from, a, inner);
    }
    if (b - a > 1e-6) {
      // A driveway: a low curb, a ramp, and cheeks where the ramp meets the walk each side.
      const top = Math.min(width, Math.max(inner, curbWidth + ramp));
      curbInto(mesh, a, b, low, curbWidth, gutter, curb, pan);
      mesh.face([[a, low, curbWidth], [b, low, curbWidth], [b, height, top], [a, height, top]], shade(color, 0.92), [0, 1, 0]);
      for (const [x, way] of [[a, 1], [b, -1]] as const) mesh.face([[x, low, curbWidth], [x, height, curbWidth], [x, height, top]] as Vec3[], shade(color, 0.8), [way, 0, 0]);
      pave(a, b, top);
    }
    from = b;
  }
  mesh.face([[x0, 0, width], [x1, 0, width], [x1, height, width], [x0, height, width]], shade(color, 0.8), [0, 0, 1]);
  for (const [x, way] of [[x0, -1], [x1, 1]] as const) mesh.face([[x, 0, curbWidth], [x, height, curbWidth], [x, height, width], [x, 0, width]], shade(color, 0.8), [way, 0, 0]);
  // Tree pits: squares of soil with an edging, set in the paving just behind the curb, clear of the driveways.
  const trees: Places = { points: [] };
  if (pits > 0) {
    const size = Math.min(pit, width - inner - 0.3), z0 = inner + 0.12;
    for (let x = x0 + pits / 2; x < x1 - size / 2; x += pits) {
      if (size < 0.3 || cuts.some(([a, b]) => x + size / 2 > a - 0.2 && x - size / 2 < b + 0.2)) continue;
      flat(mesh, x - size / 2, x + size / 2, z0, z0 + size, height + 0.008, edging);
      flat(mesh, x - size / 2 + 0.07, x + size / 2 - 0.07, z0 + 0.07, z0 + size - 0.07, height + 0.016, soil);
      trees.points.push({ position: [x, height + 0.016, z0 + size / 2] });
    }
  } else if (strip > 0.5) {
    // With a planted strip the trees stand in it.
    for (let x = x0 + 4; x < x1 - 1; x += 8) if (!cuts.some(([a, b]) => x > a - 0.6 && x < b + 0.6)) trees.points.push({ position: [x, height - 0.02, curbWidth + strip / 2] });
  }
  return { geometry: made(mesh), trees };
}
