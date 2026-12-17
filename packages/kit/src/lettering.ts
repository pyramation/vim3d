import { type Mesh, type Rgb, type Vec3 } from './mesh.js';

/** A place on the ground: x and z. */
export type Flat = readonly [number, number];

/**
 * Letters for painting on a road or a sign: each a few strokes on a grid 4 wide and 6 tall, written as pairs of
 * digits (across, then up), with a space between one stroke and the next.
 */
const glyphs: Readonly<Record<string, string>> = {
  A: '000416364440 0242', B: '00063645443303 3342413000', C: '4536160501103041', D: '00063645413000', E: '46060040 0333', F: '460600 0333',
  G: '45361605011030414323', H: '0006 4046 0343', I: '0006', J: '4641301001', K: '0006 4603 0340', L: '060040', M: '0006234640', N: '00064046',
  O: '100105163645413010', P: '00063645443303', Q: '100105163645413010 2240', R: '00063645443303 2340', S: '453616050413334241301001', T: '0646 2620',
  U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040',
  0: '100105163645413010', 1: '052620', 2: '05163645440040', 3: '05163645443323 3342413010 1001', 4: '360242 3630', 5: '460603334241301001',
  6: '4536160501103041423303', 7: '064610', 8: '1304051636454433130201103041423313', 9: '0110304145361605041343', '-': '0333',
};
const glyphWidths: Readonly<Record<string, number>> = { I: 0, 1: 2, '-': 3, ' ': 2 };

/** The strokes of a line of lettering, on the grid, and how wide the whole is. Letters it does not have are left as gaps. */
export function lettering(text: string): { strokes: Flat[][]; wide: number } {
  const strokes: Flat[][] = [];
  let wide = 0;
  for (const letter of text.toUpperCase()) {
    if (wide > 0) wide += 1.5;
    for (const run of (glyphs[letter] ?? '').split(' ').filter(Boolean)) {
      strokes.push(Array.from({ length: run.length / 2 }, (_, i): Flat => [wide + Number(run[i * 2]), Number(run[i * 2 + 1])]));
    }
    wide += glyphWidths[letter] ?? 4;
  }
  return { strokes, wide };
}

const plus = (a: Vec3, b: Vec3, by: number): Vec3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];

/**
 * Lettering on a flat face: lines of it one under another about a middle, each letter `tall`, made narrower where a
 * line would be wider than `most`. `right` and `up` are the directions of the face; it is read from the side they
 * turn toward. A `/` in the text starts a new line.
 */
export function written(mesh: Mesh, text: string, middle: Vec3, right: Vec3, up: Vec3, tall: number, color: Rgb, most = Infinity, weight = 0.15): void {
  const lines = text.split('/').map(line => line.trim()), pitch = tall * 1.45;
  const toward: Vec3 = [right[1] * up[2] - right[2] * up[1] + 0, right[2] * up[0] - right[0] * up[2] + 0, right[0] * up[1] - right[1] * up[0] + 0];
  lines.forEach((line, row) => {
    const { strokes, wide } = lettering(line);
    if (!strokes.length) return;
    const unit = tall / 6, across = wide > 0 ? Math.min(unit, most / wide) : unit, half = tall * weight / 2;
    const foot = (lines.length - 1) / 2 * pitch - row * pitch - tall / 2;
    const at = ([x, y]: readonly number[], dx = 0, dy = 0): Vec3 => plus(plus(middle, right, (x - wide / 2) * across + dx), up, foot + y * unit + dy);
    for (const run of strokes) {
      for (let i = 0; i < run.length - 1; i++) {
        const a = run[i], b = run[i + 1], x = (b[0] - a[0]) * across, y = (b[1] - a[1]) * unit, size = Math.hypot(x, y);
        if (!(size > 0)) continue;
        // Each stroke is a little longer than its line, so that two that meet at a corner close it.
        const ux = x / size * half, uy = y / size * half;
        mesh.face([at(a, -ux + uy, -uy - ux), at(b, ux + uy, uy - ux), at(b, ux - uy, uy + ux), at(a, -ux - uy, -uy + ux)], color, toward);
      }
    }
  });
}
