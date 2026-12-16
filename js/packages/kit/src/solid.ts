/**
 * Low-poly solids: closed, flat-shaded meshes wound outward, lofted from rings or cut as boxes, prisms and slabs.
 * Cars and people are built from them.
 */

/** A point, a direction or a row of numbers. */
export type P = number[];
/** A mesh of triangles. */
export interface Solid { positions: number[]; indices: number[] }
/** A matrix of four rows of four. */
export type M4 = number[];
export interface Trs { translate?: P; rotate?: P; scale?: P }

const DEG = Math.PI / 180;

export function mat4Multiply(a: M4, b: M4): M4 {
  const out = new Array<number>(16).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
    }
  }
  return out;
}
export const mat4Translate = (x: number, y: number, z: number): M4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
export const mat4Identity = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const mat4Scale = (sx: number, sy: number, sz: number): M4 => [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
export function mat4RotateX(deg: number): M4 {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}
export function mat4RotateY(deg: number): M4 {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
}
export function mat4RotateZ(deg: number): M4 {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
/** A matrix that scales, then turns about z, x and y, then moves. */
export function mat4FromTRS({ translate = [0, 0, 0], rotate = [0, 0, 0], scale = [1, 1, 1] }: Trs = {}): M4 {
  let m = mat4Translate(translate[0], translate[1], translate[2]);
  if (rotate[1]) m = mat4Multiply(m, mat4RotateY(rotate[1]));
  if (rotate[0]) m = mat4Multiply(m, mat4RotateX(rotate[0]));
  if (rotate[2]) m = mat4Multiply(m, mat4RotateZ(rotate[2]));
  if (scale[0] !== 1 || scale[1] !== 1 || scale[2] !== 1) m = mat4Multiply(m, mat4Scale(scale[0], scale[1], scale[2]));
  return m;
}
const mat4Det3 = (m: M4): number => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);

/** A mesh moved by a matrix; one that mirrors it has its triangles turned round to face out again. */
export function applyMat4(mesh: Solid, m: M4): Solid {
  const src = mesh.positions, positions = new Array<number>(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    positions[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
    positions[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    positions[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  }
  const flip = mat4Det3(m) < 0;
  const indices = flip ? mesh.indices.map((_, i, all) => all[i - (i % 3) + (i % 3 === 0 ? 0 : i % 3 === 1 ? 2 : 1)]) : [...mesh.indices];
  return { positions, indices };
}
export const transformMesh = (mesh: Solid, trs: Trs): Solid => applyMat4(mesh, mat4FromTRS(trs));

/** A ring of so many sides in the ground plane, by rising angle from +x toward +z. */
export function regularRing(rx: number, rz: number, sides = 6, phaseDeg = 0, offsetX = 0, offsetZ = 0): P[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = phaseDeg * DEG + (2 * Math.PI * i) / sides;
    return [offsetX + rx * Math.cos(angle), offsetZ + rz * Math.sin(angle)];
  });
}
/** A rectangle with its corners cut off: eight points, in the order of `regularRing`. */
export function chamferedRectRing(rx: number, rz: number, chamfer = 0.25, offsetX = 0, offsetZ = 0): P[] {
  const cx = rx * (1 - chamfer), cz = rz * (1 - chamfer);
  return [[rx, cz], [cx, rz], [-cx, rz], [-rx, cz], [-rx, -cz], [-cx, -rz], [cx, -rz], [rx, -cz]].map(([x, z]) => [offsetX + x, offsetZ + z]);
}
/** Rings in the ground plane at rising heights, joined, and closed at both ends unless told not to be. Every face has corners of its own. */
export function loftRings(sections: { y: number; ring: P[] }[], { capBottom = true, capTop = true }: { capBottom?: boolean; capTop?: boolean } = {}): Solid {
  const sides = sections[0].ring.length, positions: number[] = [], indices: number[] = [];
  for (let s = 0; s < sections.length - 1; s++) {
    const a = sections[s], b = sections[s + 1];
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides, base = positions.length / 3;
      positions.push(a.ring[i][0], a.y, a.ring[i][1], a.ring[next][0], a.y, a.ring[next][1], b.ring[i][0], b.y, b.ring[i][1], b.ring[next][0], b.y, b.ring[next][1]);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  for (const [section, top] of [[sections[0], false], [sections[sections.length - 1], true]] as const) {
    if (!(top ? capTop : capBottom)) continue;
    const { y, ring } = section, center = positions.length / 3;
    positions.push(ring.reduce((sum, [x]) => sum + x, 0) / sides, y, ring.reduce((sum, [, z]) => sum + z, 0) / sides);
    for (const [x, z] of ring) positions.push(x, y, z);
    for (let i = 0; i < sides; i++) {
      const here = center + 1 + i, next = center + 1 + (i + 1) % sides;
      indices.push(center, top ? next : here, top ? here : next);
    }
  }
  return { positions, indices };
}
export interface BoxOptions { origin?: 'center' | 'bottom' | 'top'; chamfer?: number }
const low = (origin: string, height: number): number => origin === 'bottom' ? 0 : origin === 'top' ? -height : -height / 2;
/** A box about the upright through the origin, or one with its upright edges cut off. */
export function facetedBox(width: number, height: number, depth: number, { origin = 'center', chamfer = 0 }: BoxOptions = {}): Solid {
  const y0 = low(origin, height), rx = width / 2, rz = depth / 2;
  const ring = chamfer > 0 ? chamferedRectRing(rx, rz, chamfer) : [[rx, rz], [-rx, rz], [-rx, -rz], [rx, -rz]];
  return loftRings([{ y: y0, ring }, { y: y0 + height, ring }]);
}
/** A prism of so many sides along the upright, one size at the bottom and another at the top; with `chamfer`, a rectangle with its corners cut off. */
export function facetedPrism(rxBottom: number, rzBottom: number, rxTop: number, rzTop: number, height: number, { sides = 6, origin = 'bottom', phaseDeg = 0, chamfer = 0 }: { sides?: number; origin?: 'center' | 'bottom' | 'top'; phaseDeg?: number; chamfer?: number } = {}): Solid {
  const y0 = low(origin, height), ring = (rx: number, rz: number): P[] => chamfer > 0 ? chamferedRectRing(rx, rz, chamfer) : regularRing(rx, rz, sides, phaseDeg);
  return loftRings([{ y: y0, ring: ring(rxBottom, rzBottom) }, { y: y0 + height, ring: ring(rxTop, rzTop) }]);
}
/** A dome in flat bands, from its top down to `endPitch` (a quarter turn: half a ball; a half turn: a whole one). */
export function facetedDome(rx: number, ry: number, rz: number, { sides = 8, bands = 3, endPitch = Math.PI / 2, capBottom = true, phaseDeg = 0 }: { sides?: number; bands?: number; endPitch?: number; capBottom?: boolean; phaseDeg?: number } = {}): Solid {
  return loftRings(Array.from({ length: bands + 1 }, (_, b) => {
    const pitch = endPitch * (1 - b / bands), scale = Math.max(0.02, Math.sin(pitch));
    return { y: ry * Math.cos(pitch), ring: regularRing(rx * scale, rz * scale, sides, phaseDeg) };
  }), { capBottom });
}
/** The volume of a closed mesh: more than nothing when its triangles face out. */
export function signedMeshVolume({ positions, indices }: Solid): number {
  let six = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    six += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
      + positions[a + 1] * (positions[b + 2] * positions[c] - positions[b] * positions[c + 2])
      + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  }
  return six / 6;
}
/** The mesh with its triangles facing out. */
export function orient(mesh: Solid): Solid {
  if (signedMeshVolume(mesh) >= 0) return mesh;
  const indices: number[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) indices.push(mesh.indices[i], mesh.indices[i + 2], mesh.indices[i + 1]);
  return { positions: mesh.positions, indices };
}
/** Rings of points in space, each of the same count and convex, joined and closed at both ends. */
export function loftPoints(rings: P[][], compact = false): Solid {
  const sides = rings[0].length, positions: number[] = [], indices: number[] = [];
  for (const ring of rings) for (const p of ring) positions.push(p[0], p[1], p[2]);
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < sides; i++) {
      const a0 = s * sides + i, a1 = s * sides + (i + 1) % sides, b0 = a0 + sides, b1 = a1 + sides;
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }
  for (const [row, flip] of [[0, false], [rings.length - 1, true]] as const) {
    const ring = rings[row];
    if (compact) {
      const first = row * sides;
      for (let i = 1; i < sides - 1; i++) indices.push(first, first + (flip ? i + 1 : i), first + (flip ? i : i + 1));
      continue;
    }
    const center = positions.length / 3;
    positions.push(...[0, 1, 2].map(k => ring.reduce((sum, p) => sum + p[k], 0) / sides));
    for (let i = 0; i < sides; i++) {
      const a = row * sides + i, b = row * sides + ((i + 1) % sides);
      indices.push(center, flip ? b : a, flip ? a : b);
    }
  }
  return orient({ positions, indices });
}
export const box = (w: number, h: number, d: number, center: P, rotate?: P): Solid => transformMesh(facetedBox(w, h, d), { translate: center, rotate });
export const compactBox = (w: number, h: number, d: number, translate: P, rotate?: P): Solid => transformMesh(loftPoints([-h / 2, h / 2].map(y => [
  [w / 2, y, d / 2], [-w / 2, y, d / 2], [-w / 2, y, -d / 2], [w / 2, y, -d / 2],
]), true), { translate, rotate });
/** A disc of so many sides whose axle runs across the car. */
export function xDisc(radius: number, width: number, sides: number, center: P): Solid {
  return transformMesh(facetedPrism(radius, radius, radius, radius, width, { sides, origin: 'center' }), { translate: center, rotate: [0, 0, 90] });
}

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: P): P => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface SlabOptions { u?: P; v?: P; thickness?: number; compact?: boolean }
/**
 * A thin panel laid on the four corners a, b, c, d (u runs from a to b, v from a to d), standing out of the face on
 * the side of `outward`: glass, a stripe, anything painted on.
 */
export function quadSlab([a, b, c, d]: P[], outward: P, { u = [0, 1], v = [0, 1], thickness = 0.016, compact = false }: SlabOptions = {}): Solid {
  const at = (uu: number, vv: number): P => lerp3(lerp3(a, b, uu), lerp3(d, c, uu), vv);
  const corners = [at(u[0], v[0]), at(u[1], v[0]), at(u[1], v[1]), at(u[0], v[1])];
  let n = norm(cross(sub(corners[1], corners[0]), sub(corners[3], corners[0])));
  if (dot(n, outward) < 0) n = n.map(x => -x);
  const shift = (p: P, t: number): P => [p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t];
  return loftPoints([corners.map(p => shift(p, -thickness * 0.4)), corners.map(p => shift(p, thickness))], compact);
}
/** A straight bar of so many sides from one point to another. */
export function strut(p0: P, p1: P, radius: number, sides = 5, compact = false): Solid {
  const axis = sub(p1, p0), length = Math.hypot(axis[0], axis[1], axis[2]), v = norm(axis);
  const u = norm(cross(v, Math.abs(v[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0])), w = cross(u, v);
  const prism = compact ? loftPoints([0, length].map(y => Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides;
    return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
  })), true) : facetedPrism(radius, radius, radius, radius, length, { sides });
  return applyMat4(prism, [u[0], v[0], w[0], p0[0], u[1], v[1], w[1], p0[1], u[2], v[2], w[2], p0[2], 0, 0, 0, 1]);
}
