import earcut from 'earcut';

import { architecturalPositions } from './architectural-geometry.js';
import { add, identity, matrix, multiply, point } from './math.js';
import { fail, type Matrix4, type Vec3 } from './types.js';

const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
const numbers = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite);

export function forEachSurfaceTriangle(target: unknown, path: string, emit: (a: Vec3, b: Vec3, c: Vec3) => void): void {
  const invalid = () => fail('invalid-geometry', path + ': expected a procedural surface target');

  function visit(value: unknown, transform: Matrix4): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
    const { kind, primitive, args, geometry, geometries, translate, scale, positions, indices, footprint, height, base } =
      value as Record<string, unknown>;
    if (kind === 'merge' && Array.isArray(geometries)) {
      for (const child of geometries) visit(child, transform);
      return;
    }
    if (kind === 'transform' && numbers(translate, 3) && numbers(scale, 3)) {
      if (geometry === null) return;
      visit(geometry, multiply(transform, matrix(translate as unknown as Vec3, axes, scale as unknown as Vec3)));
      return;
    }
    const triangle = (a: Vec3, b: Vec3, c: Vec3) => emit(point(transform, a), point(transform, b), point(transform, c));
    const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => { triangle(a, b, d); triangle(b, c, d); };
    const mesh = (xyz: readonly number[], indexed?: readonly number[]) => {
      const vertex = (i: number): Vec3 => [xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]];
      for (let i = 0; i < (indexed?.length ?? xyz.length / 3); i += 3) {
        triangle(vertex(indexed?.[i] ?? i), vertex(indexed?.[i + 1] ?? i + 1), vertex(indexed?.[i + 2] ?? i + 2));
      }
    };
    if (primitive === 'curve' || primitive === 'points') return;
    if (primitive === 'mesh' && Array.isArray(positions) && (indices === undefined || Array.isArray(indices))) {
      mesh(positions, Array.isArray(indices) ? indices : undefined);
    } else if ((primitive === 'gable' || primitive === 'hip' || primitive === 'baywindow') && numbers(args, 4)) {
      mesh(architecturalPositions(primitive, args));
    } else if (primitive === 'box' && numbers(args, 3)) {
      const [x, y, z] = args.map(n => n / 2);
      const a: Vec3 = [-x, -y, -z], b: Vec3 = [x, -y, -z], c: Vec3 = [x, -y, z], d: Vec3 = [-x, -y, z];
      const up: Vec3 = [0, 2 * y, 0];
      const e = add(a, up), f = add(b, up), g = add(c, up), h = add(d, up);
      quad(a, b, c, d); quad(e, f, g, h); quad(a, b, f, e); quad(b, c, g, f); quad(c, d, h, g); quad(d, a, e, h);
    } else if (primitive === 'sphere' && numbers(args, 3)) {
      const [radius, , detail] = args;
      const w = Math.min(256, Math.max(3, Math.floor(detail)));
      const h = Math.min(256, Math.max(2, Math.floor(detail / 2)));
      const rows = Array.from({ length: h + 1 }, (_, i) => {
        const y = Math.cos(i / h * Math.PI);
        const ring = Math.sqrt(1 - y * y);
        return Array.from({ length: w }, (_, j): Vec3 => {
          const phi = j / w * Math.PI * 2;
          return [-radius * ring * Math.cos(phi), radius * y, radius * ring * Math.sin(phi)];
        });
      });
      for (let i = 0; i < h; i++) {
        for (let j = 0; j < w; j++) {
          const k = (j + 1) % w;
          const [a, b, c, d] = [rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]];
          if (i > 0) triangle(a, b, d);
          if (i < h - 1) triangle(b, c, d);
        }
      }
    } else if (primitive === 'extrude' && Array.isArray(footprint) && typeof height === 'number' && typeof base === 'number') {
      const ring = footprint.slice();
      const [x, z] = ring[0];
      if (ring.length > 3 && ring.at(-1)[0] === x && ring.at(-1)[1] === z) ring.pop();
      const roof = ring.map(([px, pz]): Vec3 => [px, base + height, pz]);
      const floor = ring.map(([px, pz]): Vec3 => [px, base, pz]);
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        quad(floor[i], roof[i], roof[j], floor[j]);
      }
      const faces = earcut(ring.flat());
      for (let i = 0; i < faces.length; i += 3) triangle(roof[faces[i]], roof[faces[i + 1]], roof[faces[i + 2]]);
    } else {
      invalid();
    }
  }
  visit(target, identity);
}
