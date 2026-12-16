import { colorOf, type Invalid, Mesh, oneOf, type Props, reader, type Rgb, shade, type Vec3 } from '@vim3d/buildings';

export { colorOf, type Invalid, Mesh, oneOf, type Props, reader, type Rgb, shade, type Vec3 };

/** What a part of a street is made as: a mesh with a colour at every corner. Lengths are in scene units. */
export type Made = { primitive: 'mesh'; positions: number[]; indices: number[]; normals: number[]; colors: number[] };
/** Places to put things: plants on a planter, lights in a lamp, trees along a street. `geo:copy` takes them. */
/** Places: each a position; for a light its colour (linear) and, where it is not the scene's light's own, how bright; for a lot the way its front looks (`side`) and its width and depth (`lot`). */
export type Places = { points: { position: Vec3; tangent?: Vec3; side?: Vec3; lot?: [number, number]; color?: Vec3; intensity?: number }[] };

export const made = (mesh: Mesh): Made => ({ primitive: 'mesh', positions: mesh.positions, indices: mesh.indices, normals: mesh.normals, colors: mesh.colors });

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** A round bar along a line of points: smooth round it, with its ends closed. */
export function tube(mesh: Mesh, path: readonly Vec3[], radius: number, color: Rgb, sides = 8): void {
  const count = path.length;
  if (count < 2 || !(radius > 0)) return;
  const tangents = path.map((_, i) => unit(sub(path[Math.min(i + 1, count - 1)], path[Math.max(i - 1, 0)])));
  let across = unit(cross(tangents[0], Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const first = mesh.positions.length / 3, rings: Vec3[][] = [];
  for (let i = 0; i < count; i++) {
    // The ring is carried along the bar, never spun about it.
    const along = tangents[i], lean = dot(across, along);
    across = unit([across[0] - along[0] * lean, across[1] - along[1] * lean, across[2] - along[2] * lean]);
    const other = cross(along, across), ring: Vec3[] = [];
    for (let j = 0; j < sides; j++) {
      const c = Math.cos(j / sides * 2 * Math.PI), s = Math.sin(j / sides * 2 * Math.PI);
      const out: Vec3 = [across[0] * c + other[0] * s, across[1] * c + other[1] * s, across[2] * c + other[2] * s];
      const at: Vec3 = [path[i][0] + out[0] * radius, path[i][1] + out[1] * radius, path[i][2] + out[2] * radius];
      mesh.positions.push(...at);
      mesh.normals.push(...out);
      mesh.colors.push(...color);
      ring.push(at);
    }
    rings.push(ring);
  }
  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = first + i * sides + j, b = first + i * sides + (j + 1) % sides;
      mesh.indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  mesh.face(rings[0], color, [-tangents[0][0], -tangents[0][1], -tangents[0][2]]);
  mesh.face(rings[count - 1], color, tangents[count - 1]);
}

/** Points round part of a circle that stands in the plane of two directions, from one angle to another in degrees. */
export function arc(center: Vec3, x: Vec3, y: Vec3, radius: number, from: number, to: number, steps: number): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (from + (to - from) * i / steps) * Math.PI / 180, c = Math.cos(angle) * radius, s = Math.sin(angle) * radius;
    points.push([center[0] + x[0] * c + y[0] * s, center[1] + x[1] * c + y[1] * s, center[2] + x[2] * c + y[2] * s]);
  }
  return points;
}

/** A flat plate with `sides` corners standing upright and facing +z, with its middle at a point: a sign's face. */
export function plate(mesh: Mesh, center: Vec3, radius: number, sides: number, turn: number, color: Rgb, squash = 1): void {
  const corners: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (turn + i * 360 / sides) * Math.PI / 180;
    corners.push([center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius * squash, center[2]]);
  }
  mesh.face(corners, color, [0, 0, 1]);
  mesh.face(corners.map(([x, y, z]): Vec3 => [x, y, z - 0.004]), shade(color, 0.45), [0, 0, -1]);
}

/** A number from 0 to 1 that is always the same for the same whole numbers. */
export function chance(a: number, b = 0, seed = 0): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
