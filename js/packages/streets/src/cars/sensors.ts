// From san-francisco-data/vim3d-sf-starter (packages/sf-scenes/src/vehicles/sensors.mjs), under The San Francisco License:
// the notice is in this package's README.
import { type Add, type Frame } from './build.js';
import { facetedBox, facetedPrism, type Solid, transformMesh } from './solid.js';

const box = (w: number, h: number, d: number, x: number, y: number, z: number): Solid =>
  transformMesh(facetedBox(w, h, d), { translate: [x, y, z] });
const drum = (bottom: number, top: number, h: number, x: number, y: number, z: number): Solid =>
  transformMesh(facetedPrism(bottom, bottom, top, top, h, { sides: 10 }), { translate: [x, y, z] });

/** What a car that drives itself carries to see with, by the name of the rig. */
export const SENSOR_RIGS: Readonly<Record<string, (add: Add, frame: Partial<Frame>) => void>> = {
  'lidar-dome'(add, { top, roofZ, bx, belt, zf0, hood, zF, deck, zR, tailW, frontZ, halfW, fastback }) {
    const z = roofZ + (fastback ? -0.20 : 0.12);
    add('sensorShell', transformMesh(facetedBox(bx * 1.56, 0.12, 0.75, { chamfer: 0.14 }),
      { translate: [0, top + (fastback ? 0.055 : 0.008), z], rotate: [fastback ? -3 : 0, 0, 0] }));
    add('sensorShell', drum(0.26, 0.25, 0.09, 0, top + 0.063, z));
    add('sensorLens', drum(0.25, 0.22, 0.237, 0, top + 0.153, z));
    add('sensorShell', drum(0.22, 0.133, 0.104, 0, top + 0.390, z));
    add('sensorShell', box(0.12, 0.13, 0.045, 0, hood - 0.31, zF + 0.027));
    add('sensorLens', box(0.068, 0.062, 0.009, 0, hood - 0.295, zF + 0.052));
    for (const side of [-1, 1]) {
      const x = side * (bx + 0.062);
      add('sensorShell', box(0.21, 0.10, 0.19, x, belt + 0.047, zf0 - 0.13));
      add('sensorLens', box(0.081, 0.055, 0.015, x + side * 0.042, belt + 0.043, zf0 - 0.033));
      add('sensorShell', box(0.14, 0.090, 0.19, side * halfW * 0.80, hood - 0.014, frontZ + 0.28));
      add('sensorLens', box(0.066, 0.047, 0.012, side * halfW * 0.80, hood - 0.014, frontZ + 0.379));
      add('sensorShell', box(0.127, 0.079, 0.13, side * tailW * 0.91, deck - 0.265, zR + 0.013));
      add('sensorLens', box(0.068, 0.047, 0.012, side * tailW * 0.91, deck - 0.265, zR - 0.055));
    }
  },
  'corner-pods'(add, { top, tx, zr1, zf1 }) {
    for (const side of [-1, 1]) for (const z of [zr1 + 0.20, zf1 - 0.20]) {
      const x = side * tx * 0.94;
      add('sensorShell', drum(0.23, 0.19, 0.17, x, top - 0.055, z));
      add('sensorLens', drum(0.175, 0.15, 0.065, x, top + 0.115, z));
    }
  },
  'lidar-bar'(add, { top, roofZ, tx }) {
    add('sensorShell', box(tx * 1.75, 0.08, 0.40, 0, top + 0.04, roofZ));
    for (const x of [-tx * 0.71, 0, tx * 0.71]) {
      add('sensorLens', drum(0.125, 0.125, 0.115, x, top + 0.08, roofZ));
      add('sensorShell', drum(0.125, 0.095, 0.04, x, top + 0.195, roofZ));
    }
  },
};
