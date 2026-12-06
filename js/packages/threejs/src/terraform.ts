import { applyTerrainEditInPlace, Heightfield, type HeightGrid, type TerrainDirtyBounds, type TerrainEdit } from '@vim3d/core';
import { BufferGeometry, type Camera, DynamicDrawUsage, Float32BufferAttribute, LineBasicMaterial, LineSegments,
  Mesh, MeshPhongMaterial, type Material, Raycaster, Sphere, Vector2, Vector3 } from 'three';

import type { Vim3DViewControls } from './controls.js';

const EPSILON = 8 * Number.EPSILON;

function axis(start: number, step: number, count: number, end?: number): number[] {
  return Array.from({ length: count }, (_, i) => i === count - 1 && end !== undefined ? end : start + i * step);
}

function cell(axis: readonly number[], coordinate: number): number {
  let low = 0, high = axis.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (axis[mid] > coordinate) high = mid;
    else low = mid;
  }
  return low;
}

function hits(mask: Uint8Array | null, a: number, b: number, c: number): boolean {
  return !!mask && !!(mask[a] || mask[b] || mask[c]);
}

function union(a: TerrainDirtyBounds | null, b: TerrainDirtyBounds): TerrainDirtyBounds {
  return a ? {
    minRow: Math.min(a.minRow, b.minRow), maxRow: Math.max(a.maxRow, b.maxRow),
    minCol: Math.min(a.minCol, b.minCol), maxCol: Math.max(a.maxCol, b.maxCol),
  } : b;
}

/** A mutable preview of a HeightGrid. Stamps retain the same mesh, topology and buffer storage. */
export class TerraformHeightfieldSurface {
  readonly geometry = new BufferGeometry();
  readonly mesh: Mesh<BufferGeometry, Material>;
  private readonly ownedMaterial?: Material;
  private grid!: HeightGrid;
  private heights!: Float32Array;
  private mask: Uint8Array | null = null;
  private x!: number[];
  private z!: number[];
  private vertices!: Int32Array;
  private window!: NonNullable<HeightGrid['window']>;

  constructor(grid: HeightGrid, material?: Material) {
    this.ownedMaterial = material ? undefined : new MeshPhongMaterial({ color: 0x709758 });
    this.mesh = new Mesh(this.geometry, material ?? this.ownedMaterial!);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.reset(grid);
  }

  get elevations(): Float32Array { return this.heights; }

  get cellSpacing(): number {
    const { columns, rows, extent, spacing } = this.grid;
    return spacing ? Math.min(...spacing) : Math.min(
      (extent![2] - extent![0]) / (columns - 1), (extent![3] - extent![1]) / (rows - 1));
  }

  toHeightGrid(): HeightGrid {
    return { ...this.grid, heights: Array.from(this.heights) };
  }

  reset(grid?: HeightGrid): void {
    if (grid === undefined) {
      this.heights.set(this.grid.heights);
      this.update({ minRow: 0, maxRow: this.grid.rows - 1, minCol: 0, maxCol: this.grid.columns - 1 });
    } else {
      const baseline = { ...grid, heights: [...grid.heights] };
      const heights = new Float32Array(baseline.heights);
      const field = new Heightfield({ ...baseline, heights: Array.from(heights) });
      const descriptor = field.mesh();
      const { columns, rows, extent, origin, window, noData, nodata } = baseline;
      const [x0, z0] = extent ?? origin!;
      this.x = axis(x0, field.spacing[0], columns, extent?.[2]);
      this.z = axis(z0, field.spacing[1], rows, extent?.[3]);
      this.window = window ?? [0, 0, columns - 1, rows - 1];
      this.mask = noData || nodata ? Uint8Array.from(heights, (_, i) => Number(!!noData?.[i] || !!nodata?.[i])) : null;
      this.vertices = new Int32Array(heights.length).fill(-1);
      const cols = new Map(this.x.map((x, i) => [x, i]));
      const rowIndices = new Map(this.z.map((z, i) => [z, i]));
      for (let vertex = 0; vertex < descriptor.positions.length / 3; vertex++) {
        const col = cols.get(descriptor.positions[vertex * 3])!;
        const row = rowIndices.get(descriptor.positions[vertex * 3 + 2])!;
        this.vertices[row * columns + col] = vertex;
      }
      this.grid = baseline;
      this.heights = heights;
      if (this.geometry.hasAttribute('position')) this.geometry.dispose();
      this.geometry.setAttribute('position', new Float32BufferAttribute(descriptor.positions, 3).setUsage(DynamicDrawUsage));
      this.geometry.setAttribute('normal', new Float32BufferAttribute(descriptor.normals, 3).setUsage(DynamicDrawUsage));
      this.geometry.setAttribute('uv', new Float32BufferAttribute(descriptor.uvs, 2));
      this.geometry.setIndex([...descriptor.indices]);
    }
    this.geometry.computeBoundingBox();
    this.geometry.boundingSphere ??= new Sphere();
    this.geometry.boundingBox!.getBoundingSphere(this.geometry.boundingSphere);
  }

  applyEdit(edit: TerrainEdit): TerrainDirtyBounds | null {
    const dirty = applyTerrainEditInPlace(this.heights, this.grid, edit, this.mask);
    if (dirty) this.update(dirty);
    return dirty;
  }

  applyEdits(edits: readonly TerrainEdit[]): TerrainDirtyBounds | null {
    let dirty: TerrainDirtyBounds | null = null;
    for (const edit of edits) {
      const changed = this.applyEdit(edit);
      if (changed) dirty = union(dirty, changed);
    }
    return dirty;
  }

  /** Samples the rendered triangles at a point in grid coordinates. */
  sampleHeight(x: number, z: number): number | null {
    const [left, top, right, bottom] = this.window;
    if (!Number.isFinite(x) || !Number.isFinite(z) || x < this.x[left] || x > this.x[right] ||
        z < this.z[top] || z > this.z[bottom]) return null;
    const cols = this.grid.columns, col = cell(this.x, x), row = cell(this.z, z);
    const height = this.heights;
    for (let r = Math.max(top, row - 1); r <= Math.min(bottom - 1, row); r++) {
      const dz = this.z[r + 1] - this.z[r], v = (z - this.z[r]) / dz;
      if (v > 1 + EPSILON) continue;
      for (let c = Math.max(left, col - 1); c <= Math.min(right - 1, col); c++) {
        const dx = this.x[c + 1] - this.x[c], u = (x - this.x[c]) / dx;
        if (u > 1 + EPSILON) continue;
        const a = r * cols + c, b = a + 1, d = a + cols + 1, e = d - 1;
        const s = Math.min(1, u), t = Math.min(1, v);
        const first = !hits(this.mask, a, e, d), second = !hits(this.mask, a, d, b);
        if (t >= s && first) return height[a] * (1 - t) + height[e] * (t - s) + height[d] * s;
        if (s >= t && second) return height[a] * (1 - s) + height[d] * t + height[b] * (s - t);
        const tolerance = EPSILON + Number.EPSILON / 2 *
          ((s > 0 && s < 1 ? Math.abs(x) / dx : 0) + (t > 0 && t < 1 ? Math.abs(z) / dz : 0));
        if ((first || second) && Math.abs(s - t) <= tolerance) {
          const diagonal = (s + t) / 2;
          return height[a] * (1 - diagonal) + height[d] * diagonal;
        }
      }
    }
    return null;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.ownedMaterial?.dispose();
  }

  private update(dirty: TerrainDirtyBounds): void {
    const [left, top, right, bottom] = this.window;
    const { columns } = this.grid;
    const position = this.geometry.getAttribute('position') as Float32BufferAttribute;
    const normal = this.geometry.getAttribute('normal') as Float32BufferAttribute;
    const box = this.geometry.boundingBox!;
    let expanded = false;
    const updateRegion = (attribute: Float32BufferAttribute, pad: number, write: (row: number, col: number,
        index: number, vertex: number) => void): void => {
      let changed = false;
      for (let row = Math.max(top, dirty.minRow - pad); row <= Math.min(bottom, dirty.maxRow + pad); row++) {
        let first = -1, last = -1;
        for (let col = Math.max(left, dirty.minCol - pad); col <= Math.min(right, dirty.maxCol + pad); col++) {
          const index = row * columns + col, vertex = this.vertices[index];
          if (vertex < 0) continue;
          write(row, col, index, vertex);
          if (first < 0) first = vertex;
          last = vertex;
        }
        if (first < 0) continue;
        attribute.addUpdateRange(first * 3, (last - first + 1) * 3);
        changed = true;
      }
      if (changed) attribute.needsUpdate = true;
    };
    updateRegion(position, 0, (_row, _col, index, vertex) => {
      const height = this.heights[index];
      if (position.getY(vertex) === height) return;
      position.setY(vertex, height);
      if (height < box.min.y) { box.min.y = height; expanded = true; }
      if (height > box.max.y) { box.max.y = height; expanded = true; }
    });
    updateRegion(normal, 1, (row, col, index, vertex) => this.updateNormal(row, col, index, vertex, normal));
    // Conservative bounds remain valid when an old extreme is edited inward.
    if (expanded) box.getBoundingSphere(this.geometry.boundingSphere!);
  }

  private updateNormal(row: number, col: number, index: number, vertex: number, normal: Float32BufferAttribute): void {
    const { columns, rows } = this.grid;
    let nx = 0, ny = 0, nz = 0;
    const add = (a: number, b: number, c: number, ux: number, uz: number, vx: number, vz: number) => {
      if ((index !== a && index !== b && index !== c) || hits(this.mask, a, b, c)) return;
      const uy = this.heights[b] - this.heights[a], vy = this.heights[c] - this.heights[a];
      nx += uy * vz - uz * vy;
      ny += uz * vx - ux * vz;
      nz += ux * vy - uy * vx;
    };
    for (let r = Math.max(0, row - 1); r <= Math.min(row, rows - 2); r++) {
      for (let c = Math.max(0, col - 1); c <= Math.min(col, columns - 2); c++) {
        const a = r * columns + c, below = a + columns, east = a + 1, diagonal = below + 1;
        const dx = this.x[c + 1] - this.x[c], dz = this.z[r + 1] - this.z[r];
        add(a, below, diagonal, 0, dz, dx, dz);
        add(a, diagonal, east, dx, dz, dx, 0);
      }
    }
    const length = Math.hypot(nx, ny, nz);
    normal.setXYZ(vertex, length ? nx / length : 0, length ? ny / length : 1, length ? nz / length : 0);
  }
}

export type TerraformBrush = Omit<TerrainEdit, 'x' | 'z'>;

export interface TerraformBrushOptions {
  readonly domElement: HTMLElement;
  readonly camera: Camera;
  readonly surface: TerraformHeightfieldSurface;
  readonly controls?: Vim3DViewControls;
  readonly brush?: TerraformBrush;
  readonly spacing?: number;
  readonly enabled?: boolean;
  readonly showCursor?: boolean;
  readonly onEdit?: (edit: TerrainEdit) => void;
  readonly onCommit?: (edits: readonly TerrainEdit[]) => void;
}

interface BrushStroke {
  readonly pointer: number;
  readonly brush: TerraformBrush;
  readonly spacing: number;
  readonly edits: TerrainEdit[];
  clientX: number;
  clientY: number;
  previous?: Vector3;
  carried: number;
}

const cursorSegments = 64;

function hasModifiers(event: PointerEvent): boolean {
  return event.altKey || event.shiftKey || event.ctrlKey || event.metaKey;
}

/** Owns plain primary-pointer strokes; modified drags remain available to view navigation. */
export class TerraformBrushController {
  readonly cursor?: LineSegments<BufferGeometry, LineBasicMaterial>;
  brush: TerraformBrush;
  private active: boolean;
  private stroke?: BrushStroke;
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private disposed = false;

  constructor(private readonly options: TerraformBrushOptions) {
    const { domElement, surface, brush, spacing, enabled = true, showCursor = true } = options;
    if (spacing !== undefined && !(spacing > 0 && Number.isFinite(spacing))) {
      throw new RangeError('Terraform brush spacing must be finite and positive');
    }
    this.brush = brush ?? { op: 'raise', radius: surface.cellSpacing * 2 };
    this.active = enabled;
    if (showCursor) {
      const geometry = new BufferGeometry().setAttribute('position',
        new Float32BufferAttribute(new Float32Array(cursorSegments * 6), 3).setUsage(DynamicDrawUsage));
      this.cursor = new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, depthTest: false }));
      this.cursor.visible = false;
      this.cursor.frustumCulled = false;
      this.cursor.renderOrder = 10;
      surface.mesh.add(this.cursor);
    }
    domElement.addEventListener('pointerdown', this.down, true);
    domElement.addEventListener('pointermove', this.move, true);
    domElement.addEventListener('pointerup', this.up, true);
    domElement.addEventListener('pointercancel', this.cancel, true);
    domElement.addEventListener('lostpointercapture', this.cancel, true);
    domElement.addEventListener('pointerleave', this.leave);
  }

  get enabled(): boolean { return this.active; }
  set enabled(value: boolean) {
    if (this.disposed) return;
    this.active = value;
    if (!value) {
      this.finish();
      this.updateCursor(null);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const { domElement } = this.options;
    domElement.removeEventListener('pointerdown', this.down, true);
    domElement.removeEventListener('pointermove', this.move, true);
    domElement.removeEventListener('pointerup', this.up, true);
    domElement.removeEventListener('pointercancel', this.cancel, true);
    domElement.removeEventListener('lostpointercapture', this.cancel, true);
    domElement.removeEventListener('pointerleave', this.leave);
    this.finish();
    this.cursor?.removeFromParent();
    this.cursor?.geometry.dispose();
    this.cursor?.material.dispose();
    this.options.controls?.redraw();
  }

  private pick(event: PointerEvent): Vector3 | null {
    const { domElement, surface, controls } = this.options;
    const rect = domElement.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    const camera = controls?.isActive ? controls.camera : this.options.camera;
    camera.updateWorldMatrix(true, false);
    surface.mesh.updateWorldMatrix(true, false);
    this.ndc.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    this.raycaster.setFromCamera(this.ndc, camera);
    const hit = this.raycaster.intersectObject(surface.mesh, false)[0];
    return hit ? surface.mesh.worldToLocal(hit.point) : null;
  }

  private stamp(stroke: BrushStroke, x: number, z: number): void {
    const edit: TerrainEdit = { ...stroke.brush, x, z };
    this.options.surface.applyEdit(edit);
    stroke.edits.push(edit);
    this.options.onEdit?.(edit);
  }

  private extend(stroke: BrushStroke, hit: Vector3 | null): void {
    if (!hit) {
      stroke.previous = undefined;
      stroke.carried = 0;
      return;
    }
    const from = stroke.previous;
    stroke.previous = hit;
    if (!from) {
      this.stamp(stroke, hit.x, hit.z);
      return;
    }
    const dx = hit.x - from.x, dz = hit.z - from.z, length = Math.hypot(dx, dz);
    if (!length) return;
    let offset = stroke.spacing - stroke.carried;
    for (; offset <= length; offset += stroke.spacing) {
      this.stamp(stroke, from.x + dx * (offset / length), from.z + dz * (offset / length));
    }
    stroke.carried = length - (offset - stroke.spacing);
  }

  private consume(event: PointerEvent): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  private readonly down = (event: PointerEvent): void => {
    if (!this.enabled || this.stroke || event.button !== 0 || event.isPrimary === false || hasModifiers(event) ||
        !(this.brush.radius > 0 && Number.isFinite(this.brush.radius))) return;
    const spacing = this.options.spacing ?? this.brush.radius * 0.25;
    if (spacing === 0) return;
    const hit = this.pick(event);
    if (!hit) return;
    this.options.domElement.focus?.({ preventScroll: true });
    this.consume(event);
    const pointer = event.pointerId ?? 0;
    this.options.domElement.setPointerCapture?.(pointer);
    const brush = { ...this.brush };
    this.stroke = { pointer, brush: brush.op === 'level' && brush.targetHeight === undefined
      ? { ...brush, targetHeight: hit.y } : brush,
    spacing,
    edits: [], carried: 0, clientX: event.clientX, clientY: event.clientY };
    this.extend(this.stroke, hit);
    this.updateCursor(hit);
  };

  private readonly move = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (this.stroke && this.stroke.pointer !== (event.pointerId ?? 0)) return;
    const hit = hasModifiers(event) ? null : this.pick(event);
    if (this.stroke) {
      this.consume(event);
      if (!hit || this.stroke.clientX !== event.clientX || this.stroke.clientY !== event.clientY) {
        this.stroke.clientX = event.clientX;
        this.stroke.clientY = event.clientY;
        this.extend(this.stroke, hit);
      }
    }
    this.updateCursor(hit);
  };

  private readonly up = (event: PointerEvent): void => {
    if (!this.stroke || this.stroke.pointer !== (event.pointerId ?? 0)) return;
    this.consume(event);
    const hit = hasModifiers(event) ? null : this.pick(event);
    if (hit && this.stroke.previous && (this.stroke.clientX !== event.clientX || this.stroke.clientY !== event.clientY)) {
      this.extend(this.stroke, hit);
    }
    this.finish();
    this.updateCursor(hit);
  };

  private readonly cancel = (event: PointerEvent): void => {
    if (!this.stroke || this.stroke.pointer !== (event.pointerId ?? 0)) return;
    this.consume(event);
    this.finish();
    this.updateCursor(null);
  };

  private readonly leave = (): void => { this.updateCursor(null); };

  private finish(): void {
    const stroke = this.stroke;
    this.stroke = undefined;
    if (!stroke) return;
    const { domElement, onCommit } = this.options;
    if (domElement.hasPointerCapture?.(stroke.pointer)) domElement.releasePointerCapture(stroke.pointer);
    if (stroke.edits.length) onCommit?.(stroke.edits);
  }

  private updateCursor(hit: Vector3 | null): void {
    const { cursor } = this;
    const brush = this.stroke?.brush ?? this.brush;
    if (cursor) {
      cursor.visible = false;
      if (hit && brush.radius > 0 && Number.isFinite(brush.radius)) {
        const position = cursor.geometry.getAttribute('position') as Float32BufferAttribute;
        const point = (i: number) => {
          const angle = i * 2 * Math.PI / cursorSegments;
          const dx = Math.cos(angle), dz = Math.sin(angle);
          const radius = brush.radius / (brush.shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dz)) : 1);
          const x = hit.x + dx * radius, z = hit.z + dz * radius;
          const y = this.options.surface.sampleHeight(x, z);
          return y === null ? null : new Vector3(x, y + Math.max(0.001, brush.radius * 0.001), z);
        };
        const first = point(0);
        let from = first, count = 0;
        for (let i = 1; i <= cursorSegments; i++) {
          const to = i === cursorSegments ? first : point(i);
          if (from && to) {
            position.setXYZ(count++, from.x, from.y, from.z);
            position.setXYZ(count++, to.x, to.y, to.z);
          }
          from = to;
        }
        cursor.geometry.setDrawRange(0, count);
        if (count) position.needsUpdate = cursor.visible = true;
      }
    }
    this.options.controls?.redraw();
  }
}
