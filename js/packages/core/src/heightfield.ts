import { fail, finite, freeze, type Vec3 } from './types.js';

type XZ = readonly [number, number];
type Rectangle = readonly [number, number, number, number];
type Placement = { readonly origin: XZ; readonly spacing: XZ; readonly extent?: never }
  | { readonly extent: Rectangle; readonly origin?: never; readonly spacing?: never };

export type HeightGrid = Placement & {
  readonly columns: number;
  readonly rows: number;
  readonly heights: readonly number[];
  readonly noData?: readonly boolean[];
  readonly nodata?: readonly boolean[];
  /** Inclusive column/row bounds; samples outside this window serve as a normal halo. */
  readonly window?: Rectangle;
};

const EPSILON = 8 * Number.EPSILON;
const numbers = (value: unknown, length: number) => Array.isArray(value) && value.length === length &&
  Array.from(value).every(item => typeof item === 'number' && Number.isFinite(item));

/** Index of the first axis sample strictly greater than value. */
function upper(axis: readonly number[], value: number): number {
  let lo = 0, hi = axis.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (axis[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function cellAt(axis: readonly number[], value: number): number {
  return Math.max(0, Math.min(axis.length - 2, upper(axis, value) - 1));
}

function edgeMinimum(a: Vec3, b: Vec3, x: number, z: number, radius: number): number {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const length = Math.hypot(dx, dz);
  const ux = dx / length, uz = dz / length;
  const cx = x - a[0], cz = z - a[2];
  const distance = Math.abs(cx * uz - cz * ux);
  if (distance > radius) return Infinity;
  const along = cx * ux + cz * uz;
  const half = radius * Math.sqrt(1 - (distance / radius) ** 2);
  const start = Math.max(0, along - half), end = Math.min(length, along + half);
  if (start > end) return Infinity;
  const t = (a[1] <= b[1] ? start : end) / length;
  return a[1] * (1 - t) + b[1] * t;
}

export function interpolateXZ(a: Vec3, b: Vec3, t: number): XZ {
  if (t === 0) return [a[0], a[2]];
  if (t === 1) return [b[0], b[2]];
  return [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
}

export function orderedParameters(values: number[]): number[] {
  return values.sort((a, b) => a - b).filter((t, i) => !i || t !== values[i - 1]);
}

export class Heightfield {
  private readonly x: number[];
  private readonly z: number[];
  private readonly heights: readonly number[];
  private readonly noData?: readonly boolean[];
  private readonly window: Rectangle;
  readonly spacing: XZ;

  constructor(grid: HeightGrid, private readonly path = 'heightfield') {
    const invalid = (message: string): never => fail('invalid-geometry', path + ': ' + message);
    if (!grid || typeof grid !== 'object') invalid('grid must be an object');
    const { columns, rows, heights, noData, nodata, origin, spacing, extent, window } = grid;
    if (!Number.isSafeInteger(columns) || columns < 2 || !Number.isSafeInteger(rows) || rows < 2 ||
        !numbers(heights, columns * rows)) invalid('grid needs at least two rows and columns and one finite height per sample');
    for (const mask of [noData, nodata]) {
      if (mask !== undefined && (!Array.isArray(mask) || mask.length !== heights.length ||
          !Array.from(mask).every(value => typeof value === 'boolean'))) invalid('noData must have one boolean per sample');
    }
    if (extent !== undefined ? !numbers(extent, 4) || origin !== undefined || spacing !== undefined
      : !numbers(origin, 2) || !numbers(spacing, 2)) invalid('provide either extent or origin and spacing');
    const [x0, z0] = extent ?? origin!;
    const [dx, dz] = extent ? [(extent[2] - x0) / (columns - 1), (extent[3] - z0) / (rows - 1)] : spacing!;
    if (![dx, dz].every(value => Number.isFinite(value) && value > 0)) invalid('grid spacing must be positive and finite');
    this.spacing = [dx, dz];
    const axis = (start: number, step: number, count: number, end?: number): number[] => {
      const values = Array.from({ length: count }, (_, i) => i === count - 1 && end !== undefined ? end : start + i * step);
      if (!values.every((value, i) => Number.isFinite(value) && (!i || value > values[i - 1]))) {
        invalid('grid coordinates must be finite and strictly increasing');
      }
      return values;
    };
    this.x = axis(x0, dx, columns, extent?.[2]);
    this.z = axis(z0, dz, rows, extent?.[3]);
    const bounds = window === undefined ? [0, 0, columns - 1, rows - 1] : window;
    if (!numbers(bounds, 4) || !bounds.every(Number.isInteger)) invalid('window must be four integer sample indices');
    const [left, top, right, bottom] = bounds;
    if (
      left < 0 || top < 0 || right >= columns || bottom >= rows || left >= right || top >= bottom) {
      invalid('window must bound at least one cell inside the grid');
    }
    this.window = [left, top, right, bottom];
    this.heights = [...heights];
    const mask = noData ?? nodata;
    this.noData = mask && mask.map((value, i) => value || nodata?.[i] === true);
  }

  private triangles(col: number, row: number): readonly [readonly [number, number, number], readonly [number, number, number]] {
    const a = row * this.x.length + col, b = a + 1, c = a + this.x.length, d = c + 1;
    return [[a, c, d], [a, d, b]];
  }

  private valid(triangle: readonly number[]): boolean {
    return !triangle.some(index => this.noData?.[index]);
  }

  private vertex(index: number): Vec3 {
    return [this.x[index % this.x.length], this.heights[index], this.z[Math.floor(index / this.x.length)]];
  }

  /** An indexed geo:mesh descriptor; one planar UV pair per vertex keeps it indexed. */
  mesh() {
    const [left, top, right, bottom] = this.window;
    const width = right - left + 1;
    const positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
    for (let row = top; row < bottom; row++) {
      for (let col = left; col < right; col++) {
        const a = (row - top) * width + col - left;
        const [cd, ab] = this.triangles(col, row);
        if (this.valid(cd)) indices.push(a, a + width, a + width + 1);
        if (this.valid(ab)) indices.push(a, a + width + 1, a + 1);
      }
    }
    const remap = this.noData && new Uint32Array(width * (bottom - top + 1));
    if (remap) for (const index of indices) remap[index] = 1;
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        if (remap) {
          const index = (row - top) * width + col - left;
          if (!remap[index]) continue;
          remap[index] = positions.length / 3;
        }
        const vertex = row * this.x.length + col;
        const [x, y, z] = this.vertex(vertex);
        positions.push(x, y, z);
        uvs.push(x / 4, -z / 4);
        let nx = 0, ny = 0, nz = 0;
        for (let r = Math.max(0, row - 1); r <= Math.min(row, this.z.length - 2); r++) {
          for (let c = Math.max(0, col - 1); c <= Math.min(col, this.x.length - 2); c++) {
            for (const triangle of this.triangles(c, r)) {
              if (!triangle.includes(vertex) || !this.valid(triangle)) continue;
              const [a, b, d] = triangle.map(index => this.vertex(index));
              const [ux, uy, uz] = b.map((value, i) => value - a[i]);
              const [vx, vy, vz] = d.map((value, i) => value - a[i]);
              nx += uy * vz - uz * vy;
              ny += uz * vx - ux * vz;
              nz += ux * vy - uy * vx;
            }
          }
        }
        const length = finite(Math.hypot(nx, ny, nz), this.path + '/normal');
        normals.push(...(length ? [nx / length, ny / length, nz / length] : [0, 1, 0]));
      }
    }
    if (remap) for (let i = 0; i < indices.length; i++) indices[i] = remap[indices[i]];
    return freeze({ primitive: 'mesh' as const, positions, indices, normals, uvs });
  }

  /** Height on a rendered triangle; null outside the window or in a NoData hole. */
  sampleHeight(x: number, z: number): number | null {
    const [left, top, right, bottom] = this.window;
    if (!Number.isFinite(x) || !Number.isFinite(z) || x < this.x[left] || x > this.x[right] ||
        z < this.z[top] || z > this.z[bottom]) return null;
    const col = cellAt(this.x, x), row = cellAt(this.z, z);
    for (let r = Math.max(top, row - 1); r <= Math.min(bottom - 1, row); r++) {
      const dz = this.z[r + 1] - this.z[r];
      const v = (z - this.z[r]) / dz;
      if (v > 1 + EPSILON) continue;
      for (let c = Math.max(left, col - 1); c <= Math.min(right - 1, col); c++) {
        const dx = this.x[c + 1] - this.x[c];
        const u = (x - this.x[c]) / dx;
        if (u > 1 + EPSILON) continue;
        const [lower, upper] = this.triangles(c, r);
        const a = Math.min(1, u), b = Math.min(1, v);
        if (b >= a && this.valid(lower)) return this.blend(lower, 1 - b, b - a, a);
        if (a >= b && this.valid(upper)) return this.blend(upper, 1 - a, b, a - b);
        // Interpolating X and Z independently can round a diagonal point into a hole.
        const tolerance = EPSILON + Number.EPSILON / 2 *
          ((a > 0 && a < 1 ? Math.abs(x) / dx : 0) + (b > 0 && b < 1 ? Math.abs(z) / dz : 0));
        if (Math.abs(a - b) > tolerance) continue;
        const t = (a + b) / 2;
        if (this.valid(lower)) return this.blend(lower, 1 - t, 0, t);
        if (this.valid(upper)) return this.blend(upper, 1 - t, t, 0);
      }
    }
    return null;
  }

  /** Minimum rendered height within an XZ disk whose center lies on terrain. */
  minimumHeight(x: number, z: number, radius: number): number | null {
    let minimum = this.sampleHeight(x, z);
    if (minimum === null || radius === 0) return minimum;
    const [left, top, right, bottom] = this.window;
    for (let r = Math.max(top, upper(this.z, z - radius) - 2); r <= Math.min(bottom - 1, cellAt(this.z, z + radius)); r++) {
      const dz = this.z[r + 1] - this.z[r];
      for (let c = Math.max(left, upper(this.x, x - radius) - 2); c <= Math.min(right - 1, cellAt(this.x, x + radius)); c++) {
        const dx = this.x[c + 1] - this.x[c];
        for (const [i, triangle] of this.triangles(c, r).entries()) {
          if (!this.valid(triangle)) continue;
          const [a, b, d] = triangle.map(index => this.vertex(index));
          minimum = Math.min(minimum, edgeMinimum(a, b, x, z, radius),
            edgeMinimum(b, d, x, z, radius), edgeMinimum(d, a, x, z, radius));

          // An affine triangle reaches its interior minimum on the circle in the downhill direction.
          const gx = i === 0 ? (d[1] - b[1]) / dx : (d[1] - a[1]) / dx;
          const gz = i === 0 ? (b[1] - a[1]) / dz : (b[1] - d[1]) / dz;
          const slope = Math.hypot(gx, gz);
          if (!slope) continue;
          const u = (x - this.x[c] - radius * (gx / slope)) / dx;
          const v = (z - this.z[r] - radius * (gz / slope)) / dz;
          if (u < 0 || u > 1 || v < 0 || v > 1) continue;
          if (i === 0 && u <= v) minimum = Math.min(minimum, this.blend(triangle, 1 - v, v - u, u));
          if (i === 1 && v <= u) minimum = Math.min(minimum, this.blend(triangle, 1 - u, v, u - v));
        }
      }
    }
    return minimum;
  }

  private blend([a, b, c]: readonly number[], u: number, v: number, w: number): number {
    return finite(this.heights[a] * u + this.heights[b] * v + this.heights[c] * w, this.path + '/height');
  }

  /** Parameters at the grid edges and diagonals crossed by a scene-space segment. */
  segmentBreaks(a: Vec3, b: Vec3): number[] {
    const [left, top, right, bottom] = this.window;
    const values = [0, 1];
    const crossings = (axis: number[], start: number, end: number, lo: number, hi: number) => {
      const last = Math.max(start, end);
      for (let i = Math.max(lo, upper(axis, Math.min(start, end))); i <= hi && axis[i] < last; i++) {
        values.push((axis[i] - start) / (end - start));
      }
    };
    crossings(this.x, a[0], b[0], left, right);
    crossings(this.z, a[2], b[2], top, bottom);
    const edges = orderedParameters(values);
    const breaks = [...edges];
    for (let i = 1; i < edges.length; i++) {
      const [t0, t1] = [edges[i - 1], edges[i]];
      const [x, z] = interpolateXZ(a, b, (t0 + t1) / 2);
      if (x < this.x[left] || x > this.x[right] || z < this.z[top] || z > this.z[bottom]) continue;
      const col = Math.min(right - 1, cellAt(this.x, x)), row = Math.min(bottom - 1, cellAt(this.z, z));
      const delta = (t: number) => {
        const [x, z] = interpolateXZ(a, b, t);
        return (x - this.x[col]) / (this.x[col + 1] - this.x[col]) -
          (z - this.z[row]) / (this.z[row + 1] - this.z[row]);
      };
      const d0 = delta(t0), d1 = delta(t1);
      if ((d0 < -EPSILON && d1 > EPSILON) || (d1 < -EPSILON && d0 > EPSILON)) {
        breaks.push(t0 + (t1 - t0) * d0 / (d0 - d1));
      }
    }
    return orderedParameters(breaks);
  }
}
