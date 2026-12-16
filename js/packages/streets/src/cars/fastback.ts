// From san-francisco-data/vim3d-sf-starter (packages/sf-scenes/src/vehicles/ev-fastback.mjs), under The San Francisco License:
// the notice is in this package's README.
import { type Add, type Frame } from './build.js';
import { compactBox as box, loftPoints, type P, quadSlab, type SlabOptions, strut } from './solid.js';

export function buildFastbackTrim(add: Add, { halfW, hood, deck, belt, y0, zR, zF, noseW, tailW }: Partial<Frame> & { noseW: number }): void {
  const plate = (slot: string, outline: P[], z: number, depth: number): void =>
    add(slot, loftPoints([z, z + depth].map(pz => outline.map(([x, y]) => [x, y, pz])), true));
  const grilleY = hood - 0.31;
  const grille = [[-0.50, 0.10], [0.50, 0.10], [0.55, 0.03], [0.46, -0.11], [-0.46, -0.11], [-0.55, 0.03]];
  plate('vinyl', grille.map(([x, y]) => [x * 1.05, y * 1.14 + grilleY]), zF - 0.015, 0.033);
  plate('trim', grille.map(([x, y]) => [x, y + grilleY]), zF + 0.015, 0.01);
  for (const [width, y] of [[0.91, grilleY - 0.05], [0.98, grilleY], [1.0, grilleY + 0.05]]) {
    add('vinyl', box(width, 0.012, 0.012, [0, y, zF + 0.027]));
  }

  for (const [z, w, direction] of [[zF, noseW, 1], [zR, tailW, -1]]) {
    plate('trim', [[-w * 0.86, y0 + 0.12], [w * 0.86, y0 + 0.12], [w, y0 + 0.31],
      [w * 0.95, y0 + 0.37], [-w * 0.95, y0 + 0.37], [-w, y0 + 0.31]], z - direction * 0.035, direction * 0.075);
  }
  for (const side of [-1, 1]) {
    const x = side * halfW * 0.985;
    add('trim', box(0.066, 0.14, (zF - zR) * 0.45, [x, y0 + 0.065, 0]));
    const headlamp = [[0.59, -0.035], [0.95, 0.011], [0.94, -0.061], [0.64, -0.084]];
    plate('vinyl', headlamp.map(([u, y]) => [side * noseW * u, hood - 0.14 + y]), zF - 0.014, 0.045);
    add('light', strut([side * noseW * 0.63, hood - 0.185, zF + 0.033],
      [side * noseW * 0.94, hood - 0.146, zF + 0.033], 0.021, 4, true));
    add('tail', box(0.33, 0.068, 0.07, [side * tailW * 0.76, deck - 0.20, zR]));
    add('tail', strut([side * tailW * 0.90, deck - 0.20, zR - 0.022],
      [side * halfW * 0.98, deck - 0.16, zR + 0.22], 0.025, 4, true));
    add('signal', box(0.23, 0.027, 0.018, [side * tailW * 0.77, y0 + 0.29, zR - 0.041]));
  }
  add('vinyl', box(tailW * 1.82, 0.064, 0.047, [0, deck - 0.20, zR]));
  add('tail', box(tailW * 1.65, 0.026, 0.02, [0, deck - 0.20, zR - 0.026]));
  add('vinyl', box(0.31, 0.13, 0.027, [0, deck - 0.34, zR - 0.003]));
  add('trim', box(tailW * 1.60, 0.038, 0.15, [0, Math.max(deck, belt) + 0.004, zR + 0.085], [-7, 0, 0]));
}

export function buildFastbackStripes(add: Add, profile: P[], offset: number): void {
  for (let i = 1; i < profile.length; i++) {
    const [z0, y0] = profile[i - 1], [z1, y1] = profile[i];
    for (const [x0, x1] of [[-0.30, -0.06], [0.06, 0.30]]) {
      add('accent', quadSlab([
        [x0, y0 + offset, z0], [x1, y0 + offset, z0],
        [x1, y1 + offset, z1], [x0, y1 + offset, z1],
      ], [0, 1, 0], { thickness: 0.003, compact: true }));
    }
  }
}

export function buildFastbackGreenhouse(add: Add, { b, belt, deck, top, bx, tx, zR, zF, zr0, zf0 }: Partial<Frame>, roof: string, livery: string): number {
  const rows: P[] = [[zr0, deck - 0.015, bx * 0.94], ...b.cabin.fastback.map(([along, rise, inset]) => [
    zR + along * (zF - zR), belt + (top - belt) * rise, tx * inset,
  ]), [zf0, belt - 0.017, bx]];
  const crossSection = ([z, y, w]: P, side: number): P => [side * w, y, z];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], next = rows[i + 1];
    const quad = [crossSection(a, -1), crossSection(a, 1), crossSection(next, 1), crossSection(next, -1)];
    const panel = (slot: string, options: SlabOptions): void => add(slot, quadSlab(quad, [0, 1, 0], { compact: true, ...options }));
    if (i === rows.length - 2) {
      panel('glass', { u: [0.076, 0.924], v: [0.065, 1], thickness: 0.007 });
      panel('paint', { u: [0, 0.076], thickness: 0.014 });
      panel('paint', { u: [0.924, 1], thickness: 0.014 });
      panel('paint', { u: [0.076, 0.924], v: [0, 0.065], thickness: 0.014 });
    } else if (i === 0) {
      panel('glass', { thickness: 0.007 });
    } else {
      panel(roof === 'vinyl' ? 'vinyl' : 'paint', { thickness: 0.012 });
    }
  }
  if (livery === 'racing-stripes') buildFastbackStripes(add, rows.slice(1, -1), 0.014);
  for (const side of [-1, 1]) {
    add('paint', loftPoints(rows.slice(1, -1).map(([z, y, w]) => [
      [side * (w - 0.035), y + 0.012, z],
      [side * (w + 0.044), y + 0.012, z],
      [side * (w + 0.061), y - 0.075, z],
      [side * (w - 0.035), y - 0.075, z],
    ]), true));
    const base = ([z, y, w]: P): P => [side * w, y, z];
    const middle = [zR + (zF - zR) * 0.485, belt - 0.013, bx];
    const lerp = (a: P, b: P, t: number): P => a.map((value, axis) => value + (b[axis] - value) * t);
    const lowerC = lerp(rows[0], middle, 0.47);
    const upperC = lerp(rows[1], rows[2], 0.14);
    const panel = (slot: string, rows: P[], options: SlabOptions = {}): void => add(slot, quadSlab(rows.map(base), [side, 0, 0],
      { thickness: 0.007, compact: true, ...options }));
    panel('paint', [rows[0], lowerC, upperC, rows[1]], { thickness: 0.012 });
    panel('glass', [lowerC, middle, rows[2], upperC]);
    const frontSide = [middle, rows.at(-1), rows[3], rows[2]];
    panel('glass', frontSide, { u: [0, 0.88] });
    panel('paint', frontSide, { u: [0.88, 1], thickness: 0.012 });
    panel('trim', [lowerC, middle, rows[2], upperC], { u: [0.91, 1], thickness: 0.022 });
  }
  return (rows[3][1] - rows[2][1]) / (rows[3][0] - rows[2][0]);
}

export function buildFastbackArch(add: Add, side: number, { halfW, y0, z, radius }: { halfW: number; y0: number; z: number; radius: number }): void {
  const radiusAt = radius + 0.071;
  const sections = Array.from({ length: 7 }, (_, i) => {
    const angle = Math.PI * i / 6;
    const archPoint = (r: number, x: number): P => [side * x, radius + r * Math.sin(angle), z + r * Math.cos(angle)];
    return [archPoint(radius - 0.02, halfW + 0.037), archPoint(radiusAt, halfW + 0.048),
      archPoint(radiusAt + 0.022, halfW - 0.018)];
  });
  for (const end of [sections[0], sections.at(-1)]) for (const p of end) p[1] = y0 - 0.022;
  add('trim', loftPoints(sections, true));
}

export function buildFastbackInterior(add: Add, { belt, top, bx, zf1 }: Partial<Frame>, roofSlope: number): void {
  add('interior', box(bx * 1.64, 0.045, 2.56, [0, belt - 0.29, -0.08]));
  add('trim', box(bx * 1.83, 0.085, 0.39, [0, belt - 0.07, 1.02]));
  add('interior', box(0.23, 0.16, 1.30, [0, belt - 0.17, 0.13]));
  for (const x of [-0.39, 0.39]) for (const z of [-1.09, -0.52]) {
    add('seat', box(0.41, 0.428, 0.14, [x, belt + 0.12, z], [-9, 0, 0]));
    add('seatLight', box(0.39, 0.105, 0.32, [x, belt - 0.076, z + 0.14]));
    add('seatLight', box(0.23, 0.095, 0.104, [x, belt + 0.351, z - 0.024]));
  }
  add('vinyl', box(0.19, 0.105, 0.028, [0, belt + 0.022, 0.83]));
  const ring = Array.from({ length: 9 }, (_, i) => {
    const angle = Math.PI * 2 * i / 8;
    const point = (r: number, y: number): P => {
      const z = -0.12 + Math.sin(angle) * r * 0.69;
      return [Math.cos(angle) * r, top + z * roofSlope - 0.011 + y, zf1 + z];
    };
    return [point(0.101, 0), point(0.119, 0), point(0.119, 0.007), point(0.101, 0.007)];
  });
  add('cabinLight', loftPoints(ring, true));
}
