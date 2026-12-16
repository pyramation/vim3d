// From san-francisco-data/vim3d-sf-starter (packages/sf-scenes/src/vehicles/convertible.mjs), under The San Francisco License:
// the notice is in this package's README.
import { type Add, type Frame, type Spec } from './build.js';
import { box, chamferedRectRing, loftPoints, type P, quadSlab, strut } from './solid.js';

/** An open cabin: a tub with two seats and a wheel in it, behind a windscreen in a chrome frame. */
export function convertibleCabin(add: Add, { halfW, y0, belt, top, zr0, zf0, zf1, bx, tx }: Partial<Frame>, spec: Spec): void {
  const center = (zr0 + zf0) / 2;
  const depth = zf0 - zr0;
  const floor = y0 + (belt - y0) * 0.39;
  add('trim', box(halfW * 1.86, floor - y0, depth, [0, (floor + y0) / 2, center]));
  for (const s of [-1, 1]) {
    const wall = [[s * halfW * 0.9, y0], [s * halfW, floor], [s * halfW * 0.985, belt - 0.05],
      [s * (halfW * 0.985 - 0.05), belt], [s * halfW * 0.83, belt], [s * halfW * 0.83, y0]];
    add('paint', loftPoints([zr0, zf0].map(z => wall.map(([x, y]) => [x, y, z]))));
    add('interior', box(0.045, 0.14, depth * 0.89, [s * halfW * 0.813, belt - 0.09, center]));
  }

  const glass = [[-bx, belt, zf0], [bx, belt, zf0], [tx, top, zf1], [-tx, top, zf1]];
  add('glass', quadSlab(glass, [0, 0.3, 1], { thickness: 0.004 }));
  for (let i = 0; i < glass.length; i++) add('chrome', strut(glass[i], glass[(i + 1) % glass.length], 0.023, 4));
  add('trim', box(bx * 1.83, 0.12, 0.17, [0, belt - 0.05, zf0 - 0.09]));
  const seatZ = zr0 + depth * 0.45;
  const seatY = floor + 0.14;
  const seatX = halfW * 0.45;
  const wheelY = belt + 0.035;
  const wheelZ = zf0 - 0.29;
  const wheel = Array.from({ length: 10 }, (_, i): P => {
    const a = i * Math.PI / 5;
    return [seatX + 0.145 * Math.cos(a), wheelY + 0.137 * Math.sin(a), wheelZ - 0.047 * Math.sin(a)];
  });
  for (let i = 0; i < wheel.length; i++) add('trim', strut(wheel[i], wheel[(i + 1) % wheel.length], 0.015, 4));
  for (const i of [0, 3, 6]) add('trim', strut([seatX, wheelY, wheelZ], wheel[i], 0.013, 4));

  for (const s of [-1, 1]) {
    const x = s * seatX;
    add('interior', box(halfW * 0.63, 0.17, 0.56, [x, seatY - 0.06, seatZ]));
    add('interior', box(halfW * 0.65, belt - seatY + 0.2, 0.14, [x, (belt + seatY) / 2 + 0.06, seatZ - 0.27], [-12, 0, 0]));
  }
  if (spec.surfboard) {
    const tipZ = seatZ + 0.31;
    const rings = [[0.115, 0.035], [0.226, 0.045], [0.242, 0.044], [0.128, 0.029], [0.014, 0.01]]
      .map(([width, thickness], i) => {
        const t = i / 4;
        const y = floor + t * (belt + 0.57 - floor);
        const z = tipZ - (1 - t) * 0.78;
        return chamferedRectRing(width, thickness / 2, 0.35).map(([x, dz]) => [x - t * 0.12, y, z + dz]);
      });
    add('board', loftPoints(rings));
    for (let i = 0; i < rings.length - 1; i++) {
      const rear = (ring: P[]): P => [(ring[0][0] + ring[1][0]) / 2, ring[0][1], Math.min(...ring.map(p => p[2])) - 0.003];
      const a = rear(rings[i]);
      const b = rear(rings[i + 1]);
      add('stringer', strut(a, b, 0.008, 4));
    }
  }
}
