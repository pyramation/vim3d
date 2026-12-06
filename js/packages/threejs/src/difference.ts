import { Box3, BufferGeometry, Float32BufferAttribute, Mesh, MeshPhongMaterial } from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';

const attributes = ['position', 'normal', 'uv'] as const;

function combine(brushes: readonly Brush[], material: MeshPhongMaterial): Brush {
  const geometry = new BufferGeometry();
  const indices: number[] = [];
  const data = { position: [], normal: [], uv: [] } as Record<typeof attributes[number], number[]>;
  for (const brush of brushes) {
    const source = brush.geometry.clone().applyMatrix4(brush.matrixWorld);
    const offset = data.position.length / 3;
    for (const key of attributes) {
      for (const component of source.getAttribute(key).array) data[key].push(component);
    }
    const index = source.getIndex();
    const count = Math.min(source.drawRange.count, index?.count ?? source.getAttribute('position').count);
    const flipped = brush.matrixWorld.determinant() < 0;
    const vertex = (i: number) => offset + (index ? index.getX(i) : i);
    for (let i = 0; i < count; i += 3) {
      indices.push(vertex(i), vertex(i + (flipped ? 2 : 1)), vertex(i + (flipped ? 1 : 2)));
    }
    source.dispose();
  }
  for (const key of attributes) geometry.setAttribute(key, new Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3));
  geometry.setIndex(indices);
  return new Brush(geometry, material);
}

function disjoint(boxes: readonly Box3[]): boolean {
  const bounds = new Box3();
  for (const box of boxes) bounds.union(box);
  const { x, y, z } = bounds.max.clone().sub(bounds.min);
  const axis = x >= y && x >= z ? 'x' : y >= z ? 'y' : 'z';
  const sorted = [...boxes].sort((a, b) => a.min[axis] - b.min[axis]);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length && sorted[j].min[axis] <= a.max[axis]; j++) {
      if (a.intersectsBox(sorted[j])) return false;
    }
  }
  return true;
}

export function subtractMeshes(base: Mesh, cutters: readonly Mesh[], material: MeshPhongMaterial): BufferGeometry {
  const asBrush = (mesh: Mesh) => {
    const brush = new Brush(mesh.geometry, material);
    brush.matrixWorld.copy(mesh.matrixWorld);
    return brush;
  };
  let result = asBrush(base);
  const bounds = new Box3().setFromObject(base);
  const intersecting = cutters.map(mesh => ({ mesh, box: new Box3().setFromObject(mesh) }))
    .filter(({ box }) => bounds.intersectsBox(box));
  const brushes = intersecting.map(({ mesh }) => asBrush(mesh));
  // Disjoint cutters form a single solid with disconnected components.
  const batch = brushes.length > 1 && disjoint(intersecting.map(({ box }) => box)) ? combine(brushes, material) : undefined;
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  try {
    for (const cutter of batch ? [batch] : brushes) {
      if (result.geometry.drawRange.count === 0) break;
      const next = evaluator.evaluate(result, cutter, SUBTRACTION, new Brush(new BufferGeometry(), material));
      result.disposeCacheData();
      if (result.geometry !== base.geometry) result.geometry.dispose();
      result = next;
    }
    if (result.geometry === base.geometry) return combine([result], material).geometry;
    result.disposeCacheData();
    result.geometry.clearGroups();
    return result.geometry;
  } finally {
    if (batch) {
      batch.disposeCacheData();
      batch.geometry.dispose();
    }
    for (const cutter of brushes) cutter.disposeCacheData();
  }
}
