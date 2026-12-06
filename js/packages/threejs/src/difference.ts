import { Box3, BufferGeometry, Float32BufferAttribute, Mesh, MeshPhongMaterial } from 'three';
import { ADDITION, Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';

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

function overlappingGroups(boxes: readonly Box3[]): number[][] {
  const bounds = new Box3();
  for (const box of boxes) bounds.union(box);
  const { x, y, z } = bounds.max.clone().sub(bounds.min);
  const axis = x >= y && x >= z ? 'x' : y >= z ? 'y' : 'z';
  const sorted = boxes.map((_, index) => index).sort((a, b) => boxes[a].min[axis] - boxes[b].min[axis]);
  const parent = boxes.map((_, index) => index);
  const root = (index: number) => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  for (let i = 0; i < sorted.length; i++) {
    const a = boxes[sorted[i]];
    for (let j = i + 1; j < sorted.length && boxes[sorted[j]].min[axis] <= a.max[axis]; j++) {
      if (a.intersectsBox(boxes[sorted[j]])) parent[root(sorted[j])] = root(sorted[i]);
    }
  }
  const groups = new Map<number, number[]>();
  for (let index = 0; index < boxes.length; index++) {
    const key = root(index);
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function subtractMeshes(base: Mesh, cutters: readonly Mesh[], material: MeshPhongMaterial): BufferGeometry {
  const asBrush = (mesh: Mesh) => {
    const brush = new Brush(mesh.geometry, material);
    brush.matrixWorld.copy(mesh.matrixWorld);
    return brush;
  };
  const baseBrush = asBrush(base);
  const bounds = new Box3().setFromObject(base);
  const intersecting = cutters.map(mesh => ({ mesh, box: new Box3().setFromObject(mesh) }))
    .filter(({ box }) => bounds.intersectsBox(box));
  const brushes = intersecting.map(({ mesh }) => asBrush(mesh));
  if (!brushes.length || base.geometry.drawRange.count === 0) return combine([baseBrush], material).geometry;
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  const target = () => new Brush(new BufferGeometry(), material);
  const temporary = new Set<Brush>();
  const dispose = (brush: Brush) => {
    brush.disposeCacheData();
    brush.geometry.dispose();
    temporary.delete(brush);
  };
  try {
    // Union overlapping cutters before touching the wall, so a later cut never has to split an earlier cut's coplanar faces.
    const groups = overlappingGroups(intersecting.map(({ box }) => box)).map(([first, ...rest]) => {
      let union = brushes[first];
      for (const index of rest) {
        const next = target();
        temporary.add(next);
        evaluator.evaluate(union, brushes[index], ADDITION, next);
        if (temporary.has(union)) dispose(union);
        union = next;
      }
      return union;
    });
    const cutter = groups.length === 1 ? groups[0] : combine(groups, material);
    if (groups.length > 1) temporary.add(cutter);
    const result = target();
    temporary.add(result);
    evaluator.evaluate(baseBrush, cutter, SUBTRACTION, result);
    result.geometry.clearGroups();
    temporary.delete(result);
    return result.geometry;
  } finally {
    baseBrush.disposeCacheData();
    for (const brush of temporary) dispose(brush);
    for (const cutter of brushes) cutter.disposeCacheData();
  }
}
