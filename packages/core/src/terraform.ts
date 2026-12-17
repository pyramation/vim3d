import type { HeightGrid } from './heightfield.js';
import { fail } from './types.js';

export type TerrainEditOp = 'raise' | 'lower' | 'flatten' | 'smooth' | 'level';
export type TerrainBrushFalloff = 'smooth' | 'linear' | 'flat' | 'gaussian';
export type TerrainBrushShape = 'circle' | 'square';

export interface TerrainEdit {
  readonly op: TerrainEditOp;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly strength?: number;
  readonly targetHeight?: number;
  readonly falloff?: TerrainBrushFalloff;
  readonly shape?: TerrainBrushShape;
}

export interface TerrainDirtyBounds {
  readonly minRow: number;
  readonly maxRow: number;
  readonly minCol: number;
  readonly maxCol: number;
}

export interface TerrainEditResult {
  readonly grid: HeightGrid;
  readonly dirty: TerrainDirtyBounds | null;
}

export type TerrainGridMeta = Pick<HeightGrid, 'columns' | 'rows' | 'origin' | 'spacing' | 'extent'>;
type Elevations = Float64Array | Float32Array | number[];
type Mask = Uint8Array | readonly boolean[];

const invalid = (message: string): never => fail('invalid-geometry', 'Terraform: ' + message);

function coordinates(meta: TerrainGridMeta, length: number) {
  if (!meta || typeof meta !== 'object') return invalid('expected a height grid');
  const { columns, rows, origin, spacing, extent } = meta;
  if (!Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) || columns < 2 || rows < 2 ||
      columns * rows !== length) return invalid('expected at least two rows and columns and one elevation per sample');
  const tuple = (value: unknown, size: number) => Array.isArray(value) && value.length === size &&
    Array.from(value).every(Number.isFinite);
  if (extent !== undefined ? !tuple(extent, 4) || origin !== undefined || spacing !== undefined
    : !tuple(origin, 2) || !tuple(spacing, 2)) return invalid('provide either extent or origin and spacing');
  const [x0, z0] = extent ?? origin!;
  const [dx, dz] = extent ? [(extent[2] - x0) / (columns - 1), (extent[3] - z0) / (rows - 1)] : spacing!;
  const lastX = extent?.[2] ?? x0 + (columns - 1) * dx;
  const lastZ = extent?.[3] ?? z0 + (rows - 1) * dz;
  if (dx <= 0 || dz <= 0 || ![dx, dz, lastX, lastZ].every(Number.isFinite) ||
      lastX <= x0 || lastZ <= z0) return invalid('grid coordinates must be finite with positive spacing');
  return { columns, rows, x0, z0, dx, dz, lastX, lastZ };
}

function weight(falloff: TerrainBrushFalloff, t: number): number {
  switch (falloff) {
    case 'flat': return 1;
    case 'linear': return 1 - t;
    case 'gaussian': return Math.exp(-4.5 * t * t);
    case 'smooth': return (1 - t) ** 2 * (1 + 2 * t);
  }
}

function union(a: TerrainDirtyBounds | null, b: TerrainDirtyBounds): TerrainDirtyBounds {
  return a ? {
    minRow: Math.min(a.minRow, b.minRow), maxRow: Math.max(a.maxRow, b.maxRow),
    minCol: Math.min(a.minCol, b.minCol), maxCol: Math.max(a.maxCol, b.maxCol),
  } : b;
}

function addToMean(mean: number, value: number, count: number): number {
  const delta = value - mean;
  return Number.isFinite(delta) ? mean + delta / count : mean * ((count - 1) / count) + value / count;
}

function stamp(elevations: Elevations, meta: ReturnType<typeof coordinates>, edit: TerrainEdit,
  mask?: Mask | null, secondMask?: Mask): TerrainDirtyBounds | null {
  const { op, x, z, radius, strength = op === 'flatten' || op === 'smooth' ? 0.5 : 1,
    targetHeight, falloff = 'smooth', shape = 'circle' } =
    edit ?? invalid('expected a terrain edit');
  if (op !== 'raise' && op !== 'lower' && op !== 'flatten' && op !== 'smooth' && op !== 'level') {
    return invalid('unknown terrain edit op: ' + String(op));
  }
  if (shape !== 'circle' && shape !== 'square') return invalid('unknown brush shape: ' + String(shape));
  if (falloff !== 'smooth' && falloff !== 'linear' && falloff !== 'flat' && falloff !== 'gaussian') {
    return invalid('unknown brush falloff: ' + String(falloff));
  }
  if (![x, z, radius, strength].every(Number.isFinite) ||
      (targetHeight !== undefined && !Number.isFinite(targetHeight))) return invalid('edit values must be finite');
  if (radius <= 0 || strength === 0) return null;
  const { columns, rows, x0, z0, dx, dz, lastX, lastZ } = meta;
  // Pad the index estimates by one sample for rounding at the footprint edges.
  let minCol = Math.max(0, Math.ceil((x - radius - x0) / dx) - 1);
  let maxCol = Math.min(columns - 1, Math.floor((x + radius - x0) / dx) + 1);
  let minRow = Math.max(0, Math.ceil((z - radius - z0) / dz) - 1);
  let maxRow = Math.min(rows - 1, Math.floor((z + radius - z0) / dz) + 1);
  const sampleX = (col: number) => col === columns - 1 ? lastX : x0 + col * dx;
  const sampleZ = (row: number) => row === rows - 1 ? lastZ : z0 + row * dz;
  while (minCol <= maxCol && x - sampleX(minCol) > radius) minCol++;
  while (minCol <= maxCol && sampleX(maxCol) - x > radius) maxCol--;
  while (minRow <= maxRow && z - sampleZ(minRow) > radius) minRow++;
  while (minRow <= maxRow && sampleZ(maxRow) - z > radius) maxRow--;
  if (minCol > maxCol || minRow > maxRow) return null;
  const valid = (index: number) => !mask?.[index] && !secondMask?.[index] && Number.isFinite(elevations[index]);
  const distance = (col: number, row: number) => {
    const u = Math.abs(sampleX(col) - x);
    const v = Math.abs(sampleZ(row) - z);
    return shape === 'square' ? Math.max(u, v) : Math.hypot(u, v);
  };
  let target = targetHeight;
  if ((op === 'flatten' || op === 'level') && target === undefined) {
    let count = 0, mean = 0, closest = Infinity;
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const index = row * columns + col;
        const dist = distance(col, row);
        if (dist > radius || !valid(index)) continue;
        if (op === 'flatten') mean = addToMean(mean, elevations[index], ++count);
        else if (dist < closest) {
          closest = dist;
          target = elevations[index];
        }
      }
    }
    if (op === 'flatten' && count) target = mean;
    if (target === undefined) return null;
  }
  const additive = op === 'raise' || op === 'lower';
  const amount = additive ? (op === 'raise' ? strength : -strength) : Math.max(0, Math.min(1, strength));
  if (amount === 0) return null;
  const left = Math.max(0, minCol - 1), right = Math.min(columns - 1, maxCol + 1);
  const top = Math.max(0, minRow - 1), bottom = Math.min(rows - 1, maxRow + 1);
  const width = right - left + 1;
  const before = op === 'smooth' ? new Float64Array(width * (bottom - top + 1)) : undefined;
  if (before) {
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const index = row * columns + col;
        before[(row - top) * width + col - left] = valid(index) ? elevations[index] : NaN;
      }
    }
  }
  const float32 = elevations instanceof Float32Array;
  let firstRow = Infinity, lastRow = -1, firstCol = Infinity, lastCol = -1;
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const index = row * columns + col;
      const t = distance(col, row) / radius;
      if (t > 1 || !valid(index)) continue;
      const w = amount * weight(falloff, t);
      if (w === 0) continue;
      let end = target;
      if (before) {
        let count = 0, mean = 0;
        for (let r = Math.max(top, row - 1); r <= Math.min(bottom, row + 1); r++) {
          for (let c = Math.max(left, col - 1); c <= Math.min(right, col + 1); c++) {
            const h = before[(r - top) * width + c - left];
            if (Number.isFinite(h)) mean = addToMean(mean, h, ++count);
          }
        }
        end = mean;
      }
      const height = elevations[index];
      if (!additive && end === height) continue;
      const delta = end! - height;
      const next = additive ? height + w : w === 1 ? end! : Number.isFinite(delta) ? height + delta * w
        : height * (1 - w) + end! * w;
      const stored = float32 ? Math.fround(next) : next;
      if (!Number.isFinite(stored)) invalid('edited elevation must be finite');
      if (stored === height) continue;
      elevations[index] = stored;
      firstRow = Math.min(firstRow, row);
      lastRow = row;
      firstCol = Math.min(firstCol, col);
      lastCol = Math.max(lastCol, col);
    }
  }
  return lastRow < 0 ? null : { minRow: firstRow, maxRow: lastRow, minCol: firstCol, maxCol: lastCol };
}

/** Mutates only touched elevations. Mask entries other than zero mark missing samples. */
export function applyTerrainEditInPlace(elevations: Elevations, gridMeta: TerrainGridMeta, edit: TerrainEdit,
  nodataMask?: Uint8Array | null): TerrainDirtyBounds | null {
  if (nodataMask && nodataMask.length !== elevations.length) invalid('expected one mask entry per sample');
  return stamp(elevations, coordinates(gridMeta, elevations.length), edit, nodataMask);
}

export function applyTerrainEditsWithBounds(grid: HeightGrid, edits: readonly TerrainEdit[]): TerrainEditResult {
  if (!Array.isArray(edits)) return invalid('expected an array of terrain edits');
  if (!Array.isArray(grid?.heights)) return invalid('expected a height grid');
  const meta = coordinates(grid, grid.heights.length);
  for (const mask of [grid.noData, grid.nodata]) {
    if (mask === undefined) continue;
    if (!Array.isArray(mask) || mask.length !== grid.heights.length) return invalid('expected one boolean mask entry per sample');
    for (const value of mask) if (typeof value !== 'boolean') return invalid('expected one boolean mask entry per sample');
  }
  if (!edits.length) return { grid: { ...grid }, dirty: null };
  const heights = [...grid.heights];
  let dirty: TerrainDirtyBounds | null = null;
  for (const edit of edits) {
    const changed = stamp(heights, meta, edit, grid.noData, grid.nodata);
    if (changed) dirty = union(dirty, changed);
  }
  return { grid: { ...grid, heights }, dirty };
}

export function applyTerrainEditWithBounds(grid: HeightGrid, edit: TerrainEdit): TerrainEditResult {
  return applyTerrainEditsWithBounds(grid, [edit]);
}

export function applyTerrainEdits(grid: HeightGrid, edits: readonly TerrainEdit[]): HeightGrid {
  return applyTerrainEditsWithBounds(grid, edits).grid;
}

export function applyTerrainEdit(grid: HeightGrid, edit: TerrainEdit): HeightGrid {
  return applyTerrainEditWithBounds(grid, edit).grid;
}
