import { fail, finite, type Vec3 } from './types.js';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v);
  return length ? [v[0] / length, v[1] / length, v[2] / length] : v;
};
const reflect = (v: Vec3, axis: Vec3): Vec3 => sub(v, scale(axis, 2 * dot(v, axis)));
const equal = (a: readonly number[], b: readonly number[]) => a.every((value, i) => value === b[i]);
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function points<T extends readonly number[]>(value: unknown, dimension: number, name: string, node: string): T[] {
  if (!Array.isArray(value)) fail('invalid-geometry', `${node}: ${name} must provide ${dimension}D points`);
  const result: T[] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== dimension ||
        !point.every(n => typeof n === 'number' && Number.isFinite(n))) {
      fail('invalid-geometry', `${node}: ${name} must provide finite ${dimension}D points`);
    }
    const last = result[result.length - 1];
    if (!last || !equal(last, point)) result.push(point as unknown as T);
  }
  return result;
}

function mergeCloseSamples(centers: Vec3[], loop: boolean, node: string): void {
  const edges = loop ? centers.length : centers.length - 1;
  let longest = 0;
  for (let i = 0; i < edges; i++) {
    longest = Math.max(longest, distance(centers[i], centers[(i + 1) % centers.length]));
  }
  const tolerance = finite(longest, node + '/path length') * 1e-12;
  let count = 1;
  for (let i = 1; i < centers.length; i++) {
    if (distance(centers[i], centers[count - 1]) > tolerance) centers[count++] = centers[i];
  }
  while (loop && count > 1 && distance(centers[count - 1], centers[0]) <= tolerance) count--;
  centers.length = count;
}

// Double reflection transports a rotation-minimizing frame between consecutive samples.
function transport(u: Vec3, from: Vec3, to: Vec3, chord: Vec3): Vec3 {
  const reflected = reflect(u, chord);
  const axis = sub(to, reflect(from, chord));
  const next = Math.hypot(...axis) > 1e-12 ? reflect(reflected, unit(axis)) : reflected;
  return unit(sub(next, scale(to, dot(next, to))));
}

export function sweepMesh(
  path: unknown, shape: unknown, closed: boolean | undefined, profileClosed: boolean, node: string,
) {
  if (path !== null && typeof path === 'object' && !Array.isArray(path)) {
    const { kind, primitive, vertices } = path as Record<string, unknown>;
    if (kind === 'curve' || primitive === 'curve') path = vertices;
  }
  const centers = points<Vec3>(path, 3, 'path', node);
  const profile = points<readonly [number, number]>(shape, 2, 'profile', node);
  const repeatsStart = centers.length > 1 && equal(centers[0], centers[centers.length - 1]);
  const loop = closed ?? repeatsStart;
  if (centers.length > 1) mergeCloseSamples(centers, loop, node);
  if (profileClosed && profile.length > 1 && equal(profile[0], profile[profile.length - 1])) profile.pop();
  const count = centers.length, width = profile.length;
  if (count < (loop ? 3 : 2)) fail('invalid-geometry', node + ': path has too few points');
  if (width < (profileClosed ? 3 : 2)) fail('invalid-geometry', node + ': profile has too few points');

  const profileEdges = profileClosed ? width : width - 1;
  const profileDistance = [0];
  let area = 0;
  const [ox, oy] = profile[0];
  for (let i = 0; i < profileEdges; i++) {
    const [x, y] = profile[i], [nx, ny] = profile[(i + 1) % width];
    profileDistance.push(finite(profileDistance[i] + Math.hypot(nx - x, ny - y), node + '/profile length'));
    area += (x - ox) * (ny - oy) - (nx - ox) * (y - oy);
  }
  if (profileClosed && (!Number.isFinite(area) || area === 0)) {
    fail('invalid-geometry', node + ': closed profile must enclose an area');
  }

  const pathEdges = loop ? count : count - 1;
  const pathDistance = [0], chords: Vec3[] = [];
  for (let i = 0; i < pathEdges; i++) {
    const edge = sub(centers[(i + 1) % count], centers[i]);
    pathDistance.push(finite(pathDistance[i] + Math.hypot(...edge), node + '/path length'));
    chords.push(unit(edge));
  }
  const tangents = centers.map((_, i): Vec3 => {
    const before = chords[(i + count - 1) % count], after = chords[i];
    if (!loop && i === 0) return after;
    if (!after) return before;
    const sum: Vec3 = [before[0] + after[0], before[1] + after[1], before[2] + after[2]];
    if (Math.hypot(...sum) <= 1e-12) fail('invalid-geometry', node + ': path cannot reverse at a vertex');
    return unit(sum);
  });
  const start = tangents[0];
  const frames = [unit(cross(Math.abs(start[1]) < 1 - 1e-12 ? [0, 1, 0] : [0, 0, 1], start))];
  for (let i = 1; i < count; i++) frames.push(transport(frames[i - 1], tangents[i - 1], tangents[i], chords[i - 1]));
  let twist = 0;
  if (loop) {
    const end = transport(frames[count - 1], tangents[count - 1], start, chords[count - 1]);
    twist = Math.atan2(dot(start, cross(end, frames[0])), dot(end, frames[0]));
  }

  const positions: number[] = [], indices: number[] = [], uvs: number[] = [];
  const stride = profileEdges + 1;
  for (let i = 0; i <= pathEdges; i++) {
    const ring = i % count;
    const [px, py, pz] = centers[ring];
    const u = frames[ring], v = cross(tangents[ring], u);
    const angle = twist * (pathDistance[ring] / pathDistance[pathEdges]);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    for (let j = 0; j < stride; j++) {
      const [x, y] = profile[j % width];
      const uOffset = x * cos - y * sin, vOffset = x * sin + y * cos;
      positions.push(
        finite(px + u[0] * uOffset + v[0] * vOffset, node),
        finite(py + u[1] * uOffset + v[1] * vOffset, node),
        finite(pz + u[2] * uOffset + v[2] * vOffset, node),
      );
      uvs.push(profileDistance[j] / 4, pathDistance[i] / 4);
    }
  }

  // UV seams share the same normal sums as their corresponding logical vertices.
  const canonical = (i: number) => (Math.floor(i / stride) % count) * width + (i % stride) % width;
  const sums = new Float64Array(count * width * 3);
  const point = (i: number): Vec3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  const triangle = (a: number, b: number, c: number) => {
    if (profileClosed && area < 0) [b, c] = [c, b];
    indices.push(a, b, c);
    const origin = point(a);
    const [nx, ny, nz] = cross(sub(point(b), origin), sub(point(c), origin));
    for (const i of [a, b, c]) {
      const k = canonical(i) * 3;
      sums[k] += nx;
      sums[k + 1] += ny;
      sums[k + 2] += nz;
    }
  };
  for (let i = 0; i < pathEdges; i++) {
    for (let j = 0; j < profileEdges; j++) {
      const a = i * stride + j, b = a + 1, c = a + stride, d = c + 1;
      triangle(a, b, c);
      triangle(b, d, c);
    }
  }
  const normals: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const k = canonical(i) * 3;
    normals.push(...unit([sums[k], sums[k + 1], sums[k + 2]]));
  }
  return { primitive: 'mesh' as const, positions, indices, uvs, normals };
}
