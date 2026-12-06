import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { Group, Mesh, Vector3 } from 'three';

import { Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const compile = (text: string) => value(compileScene({ path: 'architecture.vim3d', text }));

test.each([
  ['gable 4 6 2 0.5', [-2.5, 0, -3.5], [2.5, 2, 3.5], [[0, 2, -3.5], [0, 2, 3.5]], [0, 0.5, 0], 24],
  ['hip 4 6 2 0.5', [-2.5, 0, -3.5], [2.5, 2, 3.5], [[0, 2, -1], [0, 2, 1]], [0, 0.5, 0], 24],
  ['hip 6 4 2 0.5', [-3.5, 0, -2.5], [3.5, 2, 2.5], [[-1, 2, 0], [1, 2, 0]], [0, 0.5, 0], 24],
  ['hip 4 4 2 0.5', [-2.5, 0, -2.5], [2.5, 2, 2.5], [[0, 2, 0]], [0, 0.5, 0], 18],
  ['baywindow 4 1 2 45', [-2, 0, 0], [2, 2, 1], [[-1, 2, 1], [1, 2, 1]], [0, 1, 0.5], 36],
] as const)('renders %s with the specified bounds and outward triangles', (command, min, max, corners, inside, count) => {
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(compile('add ' + command), 0)));
  const mesh = adapter.getObject('/obj/geo1') as Mesh;
  expect(mesh).toBeInstanceOf(Mesh);
  expect(mesh.castShadow).toBe(true);
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const cleanZero = (point: number[]) => point.map(n => n || 0);
  expect(cleanZero(geometry.boundingBox.min.toArray())).toEqual(min);
  expect(cleanZero(geometry.boundingBox.max.toArray())).toEqual(max);
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const uvs = geometry.getAttribute('uv');
  expect(positions.count).toBe(count);
  expect(uvs.count).toBe(count);
  expect(Array.from(uvs.array).every(Number.isFinite)).toBe(true);
  const vertices = Array.from({ length: count }, (_, i) => new Vector3().fromBufferAttribute(positions, i));
  for (const corner of corners) {
    expect(vertices.some(vertex => vertex.distanceTo(new Vector3(...corner)) < 1e-6)).toBe(true);
  }
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = vertices.slice(i, i + 3);
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    expect(normal.dot(a.clone().sub(new Vector3(...inside)))).toBeGreaterThan(0);
    expect(normal.normalize().dot(new Vector3().fromBufferAttribute(normals, i))).toBeCloseTo(1);
  }
  adapter.dispose();
});

test.each(['gable', 'hip', 'baywindow'])('reuses the procedural %s mesh until its arguments change', (primitive) => {
  const scene = compile(`add geo\nnode /geo/shape geo:${primitive}\nconnect /geo/shape/geometry /obj/geo1/geometry`);
  const changed = compile(`add geo\nnode /geo/shape geo:${primitive}\nset width 6\nconnect /geo/shape/geometry /obj/geo1/geometry`);
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const group = adapter.getObject('/obj/geo1') as Group;
  expect(group).toBeInstanceOf(Group);
  const mesh = group.children[0] as Mesh;
  expect(mesh).toBeInstanceOf(Mesh);
  expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
  const dispose = jest.spyOn(mesh.geometry, 'dispose');
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  expect(group.children[0]).toBe(mesh);
  adapter.applyFrameSnapshot(value(evaluateFrame(changed, 0)));
  expect(group.children[0]).not.toBe(mesh);
  expect(dispose).toHaveBeenCalledTimes(1);
  adapter.dispose();
});
