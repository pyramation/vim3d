// The cars themselves: a hull lofted from tail to nose, a cabin of glass, lamps, wheels and what is painted on.
// From san-francisco-data/vim3d-sf-starter (packages/sf-scenes/src/vehicles/vehicle.mjs and car-wheel-layout.mjs),
// under The San Francisco License: the notice is in this package's README.
import { convertibleCabin } from './convertible.js';
import { buildFastbackArch, buildFastbackGreenhouse, buildFastbackInterior, buildFastbackStripes, buildFastbackTrim } from './fastback.js';
import { SENSOR_RIGS } from './sensors.js';
import {
  applyMat4, box, compactBox, facetedBox, facetedPrism, loftPoints, type M4, mat4FromTRS, mat4Multiply, mat4RotateY, mat4Translate, orient, type P,
  quadSlab, type Solid, strut, transformMesh, xDisc,
} from './solid.js';
import { highRoofVan } from './van.js';

const DEG = Math.PI / 180;

/** Where the cabin stands on the body, each a share of the length from the back bumper. */
export interface Cabin { rearBase: number; rearTop: number; frontTop: number; frontBase: number; fastback?: P[] }
/** A body by its sizes, in metres. */
export interface Body {
  kind: 'car' | 'bike'; lengthM: number; widthM: number; heightM: number; wheelbaseM: number; wheelRadiusM: number; wheelWidthM: number; clearanceM: number;
  hoodM?: number; beltM?: number; deckM?: number; cabin?: Cabin; noseTaper?: number; tailTaper?: number; roofInset?: number;
  /** How its sides are glazed: full, coupe, panel, row, cargo, open. */
  windows?: string;
  rearWheelScale?: number; wheelOutsetM?: number; rimRadiusM?: number; fascia?: string; noseM?: number; bed?: boolean;
  rakeDeg?: number; seatM?: number; barRiseM?: number;
}
export interface Spec { body: Body; wheels: string; livery: string; roof: string; spoiler: string; sensors: string; hoodScoop: boolean; rideHeightM: number; steerDeg: number; surfboard: boolean }
/** Takes a solid, with the name of the colour it is painted in. */
export type Add = (slot: string, mesh: Solid, part?: string) => void;
/** The heights and stations a car is drawn between. */
export interface Frame {
  b: Body; halfW: number; y0: number; hood: number; belt: number; deck: number; top: number; zR: number; zF: number; sillY: number;
  z1: number; zr0: number; zr1: number; zf1: number; zf0: number; z4: number; noseTop: number; bx: number; tx: number;
  roofZ: number; tailW: number; frontZ: number; fastback: boolean;
}

/** Where the axles are along the car, front then back. */
export function carAxles({ lengthM, wheelbaseM, wheelRadiusM, windows }: Body): [number, number] {
  const offset = windows === 'cargo' ? Math.min(0.04 * lengthM, (lengthM - wheelbaseM) / 2 - wheelRadiusM) : 0.04 * lengthM;
  const front = wheelbaseM / 2 + offset;
  return [front, front - wheelbaseM];
}
const carHalfTrack = (body: Body, width = body.wheelWidthM): number => body.widthM / 2 - width / 2 + (body.wheelOutsetM ?? 0.03);

/* ---------- wheels ---------- */

function buildWheel(add: Add, spec: Spec, { radius, width, side, hubOffset }: { radius: number; width: number; side: number; hubOffset?: number }): void {
  const s = side || 1;
  add('tire', xDisc(radius, width, 10, [0, 0, 0]));
  const faces = side === 0 ? [-1, 1] : [s];
  for (const f of faces) {
    const x = f * (hubOffset ?? width / 2);
    if (spec.wheels === 'turbine') {
      const rim = spec.body.rimRadiusM ?? radius * 0.66;
      add('trim', xDisc(rim, 0.016, 12, [x + f * 0.010, 0, 0]));
      const point = (r: number, a: number): P => [x + f * 0.022, r * Math.cos(a), r * Math.sin(a)];
      for (let i = 0; i < 10; i++) {
        const a = 2 * Math.PI * i / 10;
        const end = a + f * 0.11;
        add('hub', orient({
          positions: [...point(rim * 0.30, a), ...point(rim * 0.96, end - 0.065), ...point(rim * 0.96, end + 0.065),
            x + f * 0.010, rim * 0.56 * Math.cos(a), rim * 0.56 * Math.sin(a)],
          indices: [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0],
        }));
      }
      add('chrome', xDisc(rim * 0.34, 0.02, 8, [x + f * 0.024, 0, 0]));
      continue;
    }
    if (spec.wheels === 'whitewall' || spec.wheels === 'wire') {
      add('whitewall', xDisc(radius * 0.84, 0.014, 10, [x + f * 0.005, 0, 0]));
    }
    const hubR = ({ steel: 0.56, wire: 0.66, mag: 0.68, whitewall: 0.58 } as Record<string, number>)[spec.wheels];
    add(spec.wheels === 'wire' ? 'chrome' : 'hub', xDisc(spec.body.rimRadiusM ?? radius * hubR, 0.02, 8, [x + f * 0.014, 0, 0]));
    const capSlot = ({ steel: 'chrome', wire: 'accent', mag: 'trim', whitewall: 'chrome' } as Record<string, string>)[spec.wheels];
    const capR = ({ steel: 0.3, wire: 0.17, mag: 0.26, whitewall: 0.34 } as Record<string, number>)[spec.wheels];
    add(capSlot, xDisc(radius * capR, 0.02, 6, [x + f * 0.026, 0, 0]));
  }
}

/* ---------- four-wheel bodies ---------- */

function buildStockCarBody(add: Add, { b, halfW, y0, hood, belt, deck, top, zR, zF, sillY,
  z1, zr0, zr1, zf1, zf0, z4, noseTop, bx, tx }: Partial<Frame>, spec: Spec): void {
  // Hull: 8-point cross-sections from tail to nose, with the classic angular shoulder chamfer.
  const fastback = b.cabin.fastback;
  const section = (z: number, w: number, yb: number, yt: number, floor = yt): P[] => {
    const ch = 0.05;
    const wb = w * 0.9;
    const wt = w * 0.985;
    return [
      [-wb, yb, z], [wb, yb, z], [w, sillY, z], [wt, yt - ch, z],
      [wt - ch, yt, z],
      ...(fastback ? [[wt * 0.84, floor, z], [-wt * 0.84, floor, z]] : []),
      [-(wt - ch), yt, z], [-wt, yt - ch, z], [-w, sillY, z],
    ];
  };
  const aft = [section(zR, halfW * b.tailTaper, y0 + 0.1, deck - (fastback ? 0.035 : 0.1)),
    section(z1, halfW * 0.995, y0, deck)];
  const fore = [section(z4, halfW * 0.995, y0, noseTop), section(zF, halfW * b.noseTaper, y0 + 0.1, hood - 0.14)];
  const open = b.windows === 'open';
  if (open) {
    add('paint', loftPoints([...aft, section(zr0, halfW, y0, belt)]));
    add('paint', loftPoints([section(zf0, halfW, y0, belt), ...fore]));
    convertibleCabin(add, { halfW, y0, belt, top, zr0, zf0, zf1, bx, tx }, spec);
  } else {
    const floor = fastback ? belt - 0.34 : belt;
    add('paint', loftPoints([...aft, section(zr0, halfW, y0, fastback ? deck - 0.016 : belt, floor),
      section(zf0, halfW, y0, belt, floor), ...fore]));
    if (fastback && spec.livery === 'racing-stripes') {
      buildFastbackStripes(add, [[zf0, floor], [z4, noseTop]], 0);
      buildFastbackStripes(add, [[zR, deck - 0.035], [z1, deck]], 0);
    }
  }

  // Baked lower-body shade band painted onto the rocker panels.
  for (const s of [-1, 1]) {
    add('paintShade', quadSlab([
      [s * halfW * 0.9, y0, z1], [s * halfW * 0.9, y0, z4], [s * halfW, sillY, z4], [s * halfW, sillY, z1],
    ], [s, 0, 0], { thickness: 0.012 }));
  }

  if (fastback) {
    const roofSlope = buildFastbackGreenhouse(add, { b, belt, deck, top, bx, tx, zR, zF, zr0, zf0 }, spec.roof, spec.livery);
    buildFastbackInterior(add, { belt, top, bx, zf1 }, roofSlope);
  } else if (!open) buildGreenhouse(add, { b, belt, top, zr0, zr1, zf0, zf1, bx, tx });
  for (const s of [-1, 1]) {
    if (!fastback) add('paint', box(0.1, 0.09, 0.07, [s * (bx + 0.06), belt + 0.07, zf0 - 0.1]));
    const seams = b.windows === 'panel' ? [zf0 - 0.04, zf0 - 1.05] : open ? [zf0 - 0.04, zr0 + 0.06] : [zf0 - 0.04, (zf0 + zr0) / 2, zr0 + 0.06];
    const detailBox = fastback ? compactBox : box;
    for (const z of seams) add('trim', detailBox(0.02, belt - sillY - 0.05, 0.016, [s * halfW * 0.992, (belt + sillY) / 2 - 0.02, z]));
    for (const z of seams.slice(0, -1)) add('chrome', detailBox(0.024, 0.03, 0.13, [s * halfW * 0.995, belt - 0.12, z - 0.16]));
  }
  if (b.fascia === 'ev-fastback') {
    buildFastbackTrim(add, { halfW, hood, deck, belt, y0, zR, zF, noseW: halfW * b.noseTaper, tailW: halfW * b.tailTaper });
  } else {
    buildCarLamps(add, { b, halfW, y0, hood, deck, zR, zF }, open);
  }
}

function buildGreenhouse(add: Add, { b, belt, top, zr0, zr1, zf0, zf1, bx, tx }: Partial<Frame>): void {
  const gy = belt - 0.02;
  add('paint', quadSlab([[-tx, top, zr1], [tx, top, zr1], [tx, top, zf1], [-tx, top, zf1]],
    [0, 1, 0], { thickness: 0.01, compact: true }));
  const glaze = (quad: P[], outward: P, panes: P[], v: P): void => {
    const panel = (slot: string, u: P, v: P): void => add(slot, quadSlab(quad, outward, { u, v, compact: true }));
    panel('paint', [0, 1], [0, v[0]]);
    panel('paint', [0, 1], [v[1], 1]);
    let edge = 0;
    for (const u of panes) {
      panel('paint', [edge, u[0]], v);
      panel('glass', u, v);
      edge = u[1];
    }
    panel('paint', [edge, 1], v);
  };
  glaze([[-bx, gy, zf0], [bx, gy, zf0], [tx, top, zf1], [-tx, top, zf1]], [0, 0, 1],
    [[0.06, 0.94]], [0.1, 0.9]);
  const rearQuad = [[-bx, gy, zr0], [bx, gy, zr0], [tx, top, zr1], [-tx, top, zr1]];
  if (b.windows === 'panel') glaze(rearQuad, [0, 0, -1], [[0.1, 0.9]], [0.42, 0.86]);
  else glaze(rearQuad, [0, 0, -1], [[0.07, 0.93]], [0.12, 0.88]);
  const count = Math.max(2, Math.round((zf0 - zr0) / 1.5));
  const panes = ({
    full: [[0.06, 0.47], [0.53, 0.95]],
    coupe: [[0.1, 0.36], [0.42, 0.95]],
    panel: [[0.8, 0.97]],
    // A row of windows, as many as fit the length: a bus.
    row: Array.from({ length: count }, (_, i) => [0.03 + (i + 0.07) * 0.94 / count, 0.03 + (i + 0.93) * 0.94 / count]),
  } as Record<string, P[]>)[b.windows] ?? [[0.06, 0.95]];
  for (const s of [-1, 1]) {
    const sideQuad = [[s * bx, gy, zr0], [s * bx, gy, zf0], [s * tx, top, zf1], [s * tx, top, zr1]];
    glaze(sideQuad, [s, 0, 0], panes, [0.14, 0.86]);
    const size = top - belt;
    const z = (zf1 + zr1) / 2;
    add('interior', compactBox(tx * 0.57, size * 0.65, 0.14, [s * tx * 0.49, belt + size * 0.28, z], [-9, 0, 0]));
    if (b.windows !== 'panel') {
      add('interior', compactBox(tx * 0.57, size * 0.59, 0.14,
        [s * tx * 0.49, belt + size * 0.24, zr0 + (z - zr0) * 0.43], [-9, 0, 0]));
    }
  }
  add('trim', compactBox(bx * 1.56, 0.06, 0.22, [0, belt + 0.026, zf0 - 0.14]));
}

function buildCarLamps(add: Add, { b, halfW, y0, hood, deck, zR, zF }: Partial<Frame>, open: boolean): void {
  const noseW = halfW * b.noseTaper;
  const tailW = halfW * b.tailTaper;
  add('chrome', box(noseW * 2.04, 0.13, 0.14, [0, y0 + 0.16, zF + 0.02]));
  add('chrome', box(tailW * 2.04, 0.13, 0.14, [0, y0 + 0.16, zR - 0.02]));
  if (open) add('chrome', box(tailW * 1.99, 0.045, 0.03, [0, deck - 0.31, zR - 0.014]));
  const lampY = hood - 0.25;
  add('trim', box(noseW * 1.16, 0.15, 0.03, [0, lampY, zF + 0.004]));
  const quadLamps = b.lengthM > 5.2;
  for (const s of [-1, 1]) {
    if (quadLamps) {
      for (const k of [0.6, 0.84]) add('light', box(0.17, 0.13, 0.04, [s * noseW * k, lampY, zF + 0.012]));
    } else {
      add('light', box(0.3, 0.14, 0.04, [s * noseW * 0.74, lampY, zF + 0.012]));
    }
    add('signal', box(0.16, 0.05, 0.03, [s * noseW * 0.74, y0 + 0.16, zF + 0.085]));
    if (open) {
      for (const k of [0.60, 0.84]) {
        const center = [s * tailW * k, deck - 0.23, zR - 0.02];
        add('chrome', transformMesh(xDisc(0.108, 0.042, 8, [0, 0, 0]), {
          translate: center, rotate: [0, 90, 0],
        }));
        add('tail', transformMesh(xDisc(0.084, 0.026, 8, [0, 0, 0]), {
          translate: [center[0], center[1], center[2] - 0.023], rotate: [0, 90, 0],
        }));
      }
    } else {
      add('tail', box(0.36, 0.12, 0.04, [s * tailW * 0.7, deck - 0.23, zR - 0.012]));
      add('signal', box(0.1, 0.12, 0.04, [s * (tailW * 0.7 - 0.25), deck - 0.23, zR - 0.011]));
    }
    add('chrome', strut([s * halfW * 0.55, y0 + 0.02, zR + 0.3], [s * halfW * 0.55, y0 + 0.02, zR - 0.06], 0.035, 5));
  }
  add('plate', box(0.32, 0.13, 0.02, [0, y0 + 0.16, zF + 0.095]));
  add('plate', box(0.32, 0.13, 0.02, [0, deck - 0.24, zR - 0.012]));
}

/** A car of four wheels, about the origin: its front toward +z, its left toward +x, its wheels on the ground. */
export function buildCar(add: Add, spec: Spec): void {
  const b = spec.body;
  const L = b.lengthM;
  const halfW = b.widthM / 2;
  const lift = spec.rideHeightM;
  const y0 = Math.max(0.06, b.clearanceM + lift);
  const hood = b.hoodM + lift;
  const belt = b.beltM + lift;
  const deck = b.deckM + lift;
  const top = b.heightM + lift;
  const zR = -L / 2;
  const zF = L / 2;
  const sillY = y0 + 0.36 * (belt - y0);
  const at = (frac: number): number => zR + frac * L;

  const z1 = at(Math.min(0.05, b.cabin.rearBase * 0.6));
  const zr0 = at(b.cabin.rearBase);
  const zr1 = at(b.cabin.rearTop);
  const zf1 = at(b.cabin.frontTop);
  const zf0 = at(b.cabin.frontBase);
  const z4 = zF - (b.noseM ?? 0.06 * L);
  const noseTop = hood - 0.03;
  const bx = halfW * 0.93;
  const tx = halfW * b.roofInset * 0.93;
  const cargo = b.windows === 'cargo';
  const open = b.windows === 'open';
  const fastback = b.cabin.fastback;
  const [frontZ, rearZ] = carAxles(b);
  if (cargo) {
    for (const { slot, geometry } of highRoofVan({
      length: L, width: b.widthM, height: b.heightM, clearance: y0 - lift,
      axles: [rearZ, frontZ], radius: b.wheelRadiusM, lift, twoTone: spec.livery === 'two-tone',
    })) add(slot, geometry);
  } else {
    buildStockCarBody(add, { b, halfW, y0, hood, belt, deck, top, zR, zF, sillY,
      z1, zr0, zr1, zf1, zf0, z4, noseTop, bx, tx }, spec);
  }

  // Wheels with dark painted arches.
  const rearScale = b.rearWheelScale ?? 1;
  for (const [z, scale, steer] of [[frontZ, 1, spec.steerDeg], [rearZ, rearScale, 0]]) {
    const r = b.wheelRadiusM * scale;
    const width = b.wheelWidthM * scale;
    const archR = r * 1.2;
    for (const s of [-1, 1]) {
      if (fastback) {
        buildFastbackArch(add, s, { halfW, y0, z, radius: r });
      } else if (!cargo) {
        const arch: P[] = [[z + archR, y0 + 0.005]];
        for (let i = 0; i <= 5; i++) {
          const a = (Math.PI * i) / 5;
          arch.push([z + archR * Math.cos(a), r + archR * Math.sin(a)]);
        }
        arch.push([z - archR, y0 + 0.005]);
        add('shadow', loftPoints([
          arch.map(([pz, py]) => [s * (halfW - 0.3), py, pz]),
          arch.map(([pz, py]) => [s * (halfW + 0.004), py, pz]),
        ]));
      }
      const local: [string, Solid][] = [];
      buildWheel((slot, mesh) => { local.push([slot, mesh]); }, spec, { radius: r, width, side: s });
      const m = mat4FromTRS({ translate: [s * carHalfTrack(b, width), r, z], rotate: [0, steer, 0] });
      for (const [slot, mesh] of local) add(slot, applyMat4(mesh, m), 'wheels');
    }
  }

  // Livery: painted-on detail geometry.
  const stripe = (x0: number, x1: number): void => {
    add('accent', quadSlab([[x0, belt, zf0], [x1, belt, zf0], [x1, noseTop, z4], [x0, noseTop, z4]], [0, 1, 0], { thickness: 0.01 }));
    if (!open) add('accent', quadSlab([[x0, top, zr1], [x1, top, zr1], [x1, top, zf1], [x0, top, zf1]], [0, 1, 0], { thickness: 0.01 }));
    add('accent', quadSlab([[x0, deck, z1], [x1, deck, z1], [x1, belt, zr0], [x0, belt, zr0]], [0, 1, 0], { thickness: 0.01 }));
  };
  const sideBand = (slot: string, yc: number, h: number, zA: number, zB: number): void => {
    for (const s of [-1, 1]) add(slot, box(0.024, h, zB - zA, [s * halfW * 0.992, yc, (zA + zB) / 2]));
  };
  if (spec.livery === 'racing-stripes') {
    if (!fastback && !cargo) {
      stripe(-0.3, -0.06);
      stripe(0.06, 0.3);
    }
  } else if (spec.livery === 'pinstripe') {
    sideBand('accent', sillY + (belt - sillY) * 0.55, 0.035, z1 + 0.25, z4 - 0.15);
    sideBand('accent', sillY + (belt - sillY) * 0.42, 0.018, z1 + 0.45, z4 - 0.35);
  } else if (spec.livery === 'two-tone' && !cargo) {
    sideBand('accent', sillY + (belt - sillY) * 0.28, (belt - sillY) * 0.5, z1 + 0.1, z4 - 0.05);
  } else if (spec.livery === 'side-band') {
    sideBand('accent', belt - 0.2, 0.2, z1 + 0.1, z4 - 0.1);
    sideBand('accent', belt - 0.36, 0.05, z1 + 0.1, z4 - 0.1);
  } else if (spec.livery === 'checker') {
    const size = 0.2;
    const count = Math.floor((zf0 - zr0) / size);
    const start = (zf0 + zr0) / 2 - (count * size) / 2;
    for (const s of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const row = i % 2;
        add('accent', box(0.024, size / 2, size, [s * halfW * 0.992, belt - 0.16 - row * (size / 2), start + (i + 0.5) * size]));
      }
    }
  }

  if (spec.hoodScoop) {
    const zc = cargo ? L * 2.55 / 5.90 : (zf0 + z4) / 2;
    const scoopBase = cargo ? b.heightM * 1.31 / 2.60 + lift : hood;
    add('accent', loftPoints([
      [[0.26, scoopBase - 0.04, zc - 0.34], [0.26, scoopBase - 0.04, zc + 0.3], [-0.26, scoopBase - 0.04, zc + 0.3], [-0.26, scoopBase - 0.04, zc - 0.34]],
      [[0.2, scoopBase + 0.09, zc - 0.3], [0.2, scoopBase + 0.06, zc + 0.2], [-0.2, scoopBase + 0.06, zc + 0.2], [-0.2, scoopBase + 0.09, zc - 0.3]],
    ]));
  }

  const tailW = halfW * (cargo ? 0.78 : b.tailTaper);
  const spoilerBase = cargo ? top - 0.07 : deck;
  if (spec.spoiler === 'ducktail') {
    add('paint', box(tailW * 1.9, 0.05, 0.26, [0, spoilerBase + 0.035, zR + 0.13], [14, 0, 0]));
  } else if (spec.spoiler === 'wing') {
    for (const s of [-1, 1]) add('trim', box(0.04, 0.2, 0.1, [s * tailW * 0.7, spoilerBase + 0.1, zR + 0.2]));
    add('trim', box(tailW * 2, 0.035, 0.24, [0, spoilerBase + 0.21, zR + 0.18], [8, 0, 0]));
  }

  const roofZ = fastback ? zf1 : (zr1 + zf1) / 2;
  // An open bed: the deck behind the cab, sunk between its sides.
  if (b.bed) {
    const side = halfW * b.tailTaper - 0.12;
    add('shadow', quadSlab([[-side, deck, z1 + 0.12], [side, deck, z1 + 0.12], [side, deck, zr0 - 0.1], [-side, deck, zr0 - 0.1]], [0, 1, 0], { thickness: 0.012 }));
    for (const s of [-1, 1]) add('paint', box(0.09, 0.1, zr0 - z1 - 0.1, [s * (side + 0.05), deck + 0.05, (zr0 + z1) / 2 + 0.02]));
    add('paint', box(side * 2 + 0.19, 0.1, 0.09, [0, deck + 0.05, z1 + 0.06]));
  }
  if (open) return;
  if (spec.sensors !== 'none') SENSOR_RIGS[spec.sensors](add, { top, roofZ, tx, bx, belt, zr0, zr1, zf0, zf1,
    deck, hood, zR, zF, tailW, frontZ, halfW, fastback: !!fastback });
  if (spec.roof === 'vinyl' && !fastback && !cargo) {
    add('vinyl', quadSlab([[-tx, top, zr1], [tx, top, zr1], [tx, top, zf1], [-tx, top, zf1]], [0, 1, 0], { thickness: 0.02 }));
  } else if (spec.roof === 'taxi-sign') {
    add('trim', box(0.5, 0.03, 0.2, [0, top + 0.015, roofZ + 0.1]));
    add('sign', box(0.44, 0.14, 0.15, [0, top + 0.1, roofZ + 0.1]));
    add('accent', box(0.3, 0.05, 0.16, [0, top + 0.1, roofZ + 0.1]));
  } else if (spec.roof === 'rack') {
    const span = (zf1 - zr1) * 0.72;
    for (const s of [-1, 1]) add('trim', box(0.035, 0.035, span, [s * tx * 0.86, top + 0.1, roofZ]));
    for (const k of [-0.5, 0, 0.5]) {
      add('trim', box(tx * 1.8, 0.03, 0.04, [0, top + 0.1, roofZ + k * span]));
      for (const s of [-1, 1]) add('trim', box(0.035, 0.1, 0.04, [s * tx * 0.86, top + 0.04, roofZ + k * span]));
    }
  }
}

/* ---------- motorcycle ---------- */

/** A motorcycle, about the origin as a car is. */
export function buildBike(add: Add, spec: Spec): void {
  const b = spec.body;
  const r = b.wheelRadiusM;
  const zf = b.wheelbaseM / 2;
  const zr = -zf;
  const rake = b.rakeDeg * DEG;
  const forkLen = 0.82;
  const head = [0, r + forkLen * Math.cos(rake), zf - forkLen * Math.sin(rake)];
  const seatY = b.seatM;

  // Rear wheel, swingarm and fender.
  const wheel = (z: number, steerM: M4): void => {
    const local: [string, Solid][] = [];
    buildWheel((slot, mesh) => { local.push([slot, mesh]); }, spec, { radius: r, width: b.wheelWidthM, side: 0 });
    const m = mat4Multiply(steerM, mat4Translate(0, r, z));
    for (const [slot, mesh] of local) add(slot, applyMat4(mesh, m));
  };
  const identity = mat4Translate(0, 0, 0);
  wheel(zr, identity);
  for (const s of [-1, 1]) {
    add('trim', strut([s * 0.1, 0.36, -0.12], [s * 0.1, r, zr], 0.028, 4));
    add('chrome', strut([s * 0.1, r, zr], [s * 0.11, seatY - 0.02, zr + 0.28], 0.016, 4));
    add('chrome', strut([s * 0.16, 0.3, 0.2], [s * 0.18, 0.3, zr - 0.12], 0.042, 6));
    add('chrome', strut([s * 0.09, seatY, zr + 0.1], [s * 0.09, seatY + 0.36, zr - 0.02], 0.014, 4));
  }
  add('chrome', box(0.2, 0.02, 0.03, [0, seatY + 0.35, zr - 0.02]));
  add('paint', box(0.18, 0.035, 0.5, [0, 2 * r + 0.05, zr + 0.02], [-6, 0, 0]));
  add('paint', box(0.18, 0.035, 0.26, [0, 2 * r - 0.03, zr - 0.3], [-48, 0, 0]));
  add('tail', box(0.1, 0.06, 0.04, [0, 2 * r - 0.1, zr - 0.41]));
  add('plate', box(0.2, 0.11, 0.015, [0, 2 * r - 0.21, zr - 0.4]));

  // Frame, engine, tank and seat.
  add('trim', strut(head, [0, 0.26, 0.3], 0.03, 5));
  add('trim', strut(head, [0, seatY - 0.06, -0.3], 0.035, 5));
  add('trim', strut([0, 0.26, 0.3], [0, 0.26, -0.2], 0.03, 5));
  add('trim', transformMesh(facetedBox(0.3, 0.3, 0.42, { chamfer: 0.2 }), { translate: [0, 0.4, 0.04] }));
  for (const k of [-1, 1]) {
    add('chrome', strut([0, 0.5, 0.04], [0, 0.78, 0.04 + k * 0.17], 0.085, 6));
  }
  add('hub', xDisc(0.12, 0.36, 8, [0, 0.4, 0.04]));
  const tankY = head[1] - 0.2;
  const tankRing = (z: number, w: number, h: number, y: number): P[] => [
    [w, y, z], [w * 0.55, y + h, z], [-w * 0.55, y + h, z], [-w, y, z], [-w * 0.6, y - h * 0.7, z], [w * 0.6, y - h * 0.7, z],
  ];
  add('paint', loftPoints([
    tankRing(-0.2, 0.08, 0.05, tankY - 0.06),
    tankRing(0.02, 0.17, 0.11, tankY),
    tankRing(0.3, 0.16, 0.11, tankY + 0.04),
    tankRing(0.46, 0.07, 0.06, tankY + 0.06),
  ]));
  if (spec.livery !== 'none') {
    add('accent', quadSlab([[-0.04, tankY + 0.11, 0.02], [0.04, tankY + 0.11, 0.02], [0.04, tankY + 0.15, 0.3], [-0.04, tankY + 0.15, 0.3]],
      [0, 1, 0], { thickness: 0.012 }));
  }
  add('interior', transformMesh(facetedBox(0.3, 0.09, 0.62, { chamfer: 0.25 }), { translate: [0, seatY + 0.02, -0.42], rotate: [4, 0, 0] }));
  for (const s of [-1, 1]) add('chrome', box(0.16, 0.025, 0.07, [s * 0.2, 0.24, 0.22]));

  // Steered front end: raked forks, wheel, fender, headlight and bars.
  const steerM = mat4Multiply(mat4Translate(0, 0, head[2]), mat4Multiply(mat4RotateY(spec.steerDeg), mat4Translate(0, 0, -head[2])));
  const front = (slot: string, mesh: Solid): void => add(slot, applyMat4(mesh, steerM));
  wheel(zf, steerM);
  for (const s of [-1, 1]) {
    front('chrome', strut([s * 0.1, r, zf], [s * 0.1, head[1] + 0.06, head[2] - 0.04], 0.024, 5));
    front('chrome', strut([s * 0.07, head[1] + 0.04, head[2] - 0.02], [s * 0.2, head[1] + b.barRiseM, head[2] - 0.12], 0.016, 4));
    front('trim', strut([s * 0.2, head[1] + b.barRiseM, head[2] - 0.12], [s * 0.4, head[1] + b.barRiseM - 0.02, head[2] - 0.2], 0.02, 5));
    front('chrome', box(0.07, 0.05, 0.02, [s * 0.3, head[1] + b.barRiseM + 0.07, head[2] - 0.15]));
  }
  front('trim', box(0.24, 0.04, 0.07, [0, head[1] + 0.03, head[2] - 0.02]));
  front('paint', box(0.16, 0.03, 0.4, [0, 2 * r + 0.04, zf - 0.02], [8, 0, 0]));
  front('chrome', transformMesh(facetedPrism(0.06, 0.06, 0.1, 0.1, 0.15, { sides: 6 }), {
    translate: [0, head[1] - 0.08, head[2] + 0.1], rotate: [90, 0, 0],
  }));
  front('light', transformMesh(facetedPrism(0.085, 0.085, 0.085, 0.085, 0.02, { sides: 6 }), {
    translate: [0, head[1] - 0.08, head[2] + 0.25], rotate: [90, 0, 0],
  }));

}

