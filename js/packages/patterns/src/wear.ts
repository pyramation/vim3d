import type { Baked } from './pattern.js';

type Value = Record<string, unknown>;
const isRecord = (value: unknown): value is Value => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A box as a mesh, centred as the built-in box is. */
function boxMesh(width: number, height: number, depth: number): Value {
  const x = width / 2, y = height / 2, z = depth / 2, positions: number[] = [], indices: number[] = [];
  const side = (a: number[], b: number[], c: number[], d: number[]) => {
    const at = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  side([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]);
  side([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]);
  side([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]);
  side([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]);
  side([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]);
  side([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]);
  return { primitive: 'mesh', positions, indices };
}

/**
 * A mesh wearing a pattern. Each triangle is laid on the image from the side it most nearly faces (from above, from
 * the front or from the side), in scene units, so a brick is the same size on every wall whatever the wall's size,
 * and courses run level round a corner. Corners are no longer shared between triangles, since two faces that meet
 * lie differently on the image. The mesh's own colours stay, and tint the image.
 */
function wearMesh(mesh: Value, baked: Baked): Value {
  const from = mesh.positions as number[], order = mesh.indices as number[], tints = Array.isArray(mesh.colors) ? mesh.colors as number[] : undefined;
  const smooth = Array.isArray(mesh.normals) ? mesh.normals as number[] : undefined, size = baked.size;
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let t = 0; t + 2 < order.length; t += 3) {
    const [a, b, c] = [order[t] * 3, order[t + 1] * 3, order[t + 2] * 3];
    const ux = from[b] - from[a], uy = from[b + 1] - from[a + 1], uz = from[b + 2] - from[a + 2];
    const vx = from[c] - from[a], vy = from[c + 1] - from[a + 1], vz = from[c + 2] - from[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (!(length > 0)) continue;
    nx /= length; ny /= length; nz /= length;
    // Which way it faces most: up or down, to the front or back, or to a side.
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), facing = ay >= ax && ay >= az ? 1 : az >= ax ? 2 : 0;
    for (const at of [a, b, c]) {
      const x = from[at], y = from[at + 1], z = from[at + 2];
      indices.push(positions.length / 3);
      positions.push(x, y, z);
      if (smooth) normals.push(smooth[at], smooth[at + 1], smooth[at + 2]);
      else normals.push(nx, ny, nz);
      if (tints) colors.push(tints[at], tints[at + 1], tints[at + 2]);
      else colors.push(1, 1, 1);
      // Laid so that the image reads the right way round from outside: up the wall is up the image.
      if (facing === 1) uvs.push(x / size, (ny < 0 ? z : -z) / size);
      else if (facing === 2) uvs.push((nz < 0 ? -x : x) / size, y / size);
      else uvs.push((nx < 0 ? z : -z) / size, y / size);
    }
  }
  return {
    primitive: 'mesh', positions, indices, normals, colors, uvs, image: baked.image,
    ...(baked.normal && { normalImage: baked.normal }), ...(baked.roughness && { roughnessImage: baked.roughness }),
  };
}

/** Whatever a geometry value holds, wearing the pattern. `refuse` is told what cannot wear one. */
export function wear(value: unknown, baked: Baked, refuse: (what: string) => never): unknown {
  if (!isRecord(value)) return refuse('nothing');
  const { kind, primitive, args, geometries, geometry, levels, positions, indices } = value;
  if (kind === 'merge' && Array.isArray(geometries)) return { ...value, geometries: geometries.map(each => wear(each, baked, refuse)) };
  if (kind === 'instances' || kind === 'transform') return { ...value, geometry: wear(geometry, baked, refuse) };
  if (kind === 'lod' && Array.isArray(levels)) return { ...value, levels: levels.map(level => (isRecord(level) ? { ...level, geometry: wear(level.geometry, baked, refuse) } : level)) };
  if (primitive === 'box' && Array.isArray(args)) return wearMesh(boxMesh(args[0] as number, args[1] as number, args[2] as number), baked);
  if (primitive === 'mesh' && Array.isArray(positions) && Array.isArray(indices)) return wearMesh(value, baked);
  return refuse(typeof primitive === 'string' ? `a ${primitive}` : typeof kind === 'string' ? `a ${kind}` : 'this');
}
