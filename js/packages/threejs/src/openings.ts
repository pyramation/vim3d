import { Box3, Mesh, Vector3 } from 'three';

export interface OpeningLayout {
  floors: number;
  floor_height: number;
  width: number;
  height: number;
  sill: number;
  spacing: number;
  margin: number;
  depth?: number;
  min_facet_width: number;
  mode: 'cut' | 'inset';
}

interface Triangle {
  vertices: [number, number, number];
  edges: string[];
  normal: Vector3;
}

interface Opening {
  position: Vector3;
  normal: Vector3;
  depth: number;
}

type Point = readonly [number, number];
const side = (a: Point, b: Point, [x, y]: Point) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);

function crossesInterior([ax, ay]: Point, [bx, by]: Point, left: number, right: number, bottom: number, top: number): boolean {
  if (Math.max(ax, bx) <= left || Math.min(ax, bx) >= right) return false;
  if (ax === bx) return Math.max(ay, by) > bottom && Math.min(ay, by) < top;
  const y = (x: number) => ay + (x - ax) * (by - ay) / (bx - ax);
  const lo = y(Math.max(Math.min(ax, bx), left)), hi = y(Math.min(Math.max(ax, bx), right));
  return Math.max(lo, hi) > bottom && Math.min(lo, hi) < top;
}

export function planOpenings(mesh: Mesh, layout: OpeningLayout): Opening[] {
  const { floors, floor_height, width, height, sill, spacing, margin, min_facet_width, mode } = layout;
  if (!floors) return [];
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const draw = geometry.drawRange;
  const end = Math.min(draw.start + draw.count, index?.count ?? positions.count);
  const points = Array.from({ length: positions.count }, (_, i) =>
    new Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld));
  const bounds = new Box3().setFromPoints(points);
  const epsilon = Math.max(1, bounds.getSize(new Vector3()).length()) * 1e-7;
  const keys = points.map(point => point.clone().sub(bounds.min).toArray().map(n => Math.round(n / epsilon)).join(','));
  const edgeKey = (a: number, b: number) => keys[a] < keys[b] ? keys[a] + '/' + keys[b] : keys[b] + '/' + keys[a];
  const edgeEnds = new Map<string, [number, number]>();
  const neighbors = new Map<string, Triangle[]>();
  const triangles: Triangle[] = [];
  const ab = new Vector3(), ac = new Vector3();
  const mirrored = mesh.matrixWorld.determinant() < 0;
  for (let i = draw.start; i + 2 < end; i += 3) {
    const vertices: [number, number, number] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
    const [a, b, c] = vertices;
    ab.subVectors(points[b], points[a]);
    ac.subVectors(points[c], points[a]);
    const normal = ab.cross(ac);
    if (normal.lengthSq() <= epsilon ** 4) continue;
    normal.normalize();
    if (Math.abs(normal.y) > 1e-6) continue;
    const triangle: Triangle = { vertices, edges: [], normal: normal.clone().multiplyScalar(mirrored ? -1 : 1) };
    triangles.push(triangle);
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const edge = edgeKey(from, to);
      triangle.edges.push(edge);
      edgeEnds.set(edge, [from, to]);
      const adjacent = neighbors.get(edge) ?? [];
      adjacent.push(triangle);
      neighbors.set(edge, adjacent);
    }
  }

  const openings: Opening[] = [];
  const visited = new Set<Triangle>();
  for (const seed of triangles) {
    if (visited.has(seed)) continue;
    const normal = seed.normal.clone().setY(0).normalize();
    const plane = points[seed.vertices[0]].dot(normal);
    const tangent = new Vector3(normal.z, 0, -normal.x);
    const facet = [seed];
    visited.add(seed);
    const edges = new Map<string, number>();
    for (let i = 0; i < facet.length; i++) {
      for (const edge of facet[i].edges) {
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
        for (const next of neighbors.get(edge)) {
          if (visited.has(next) || next.normal.dot(normal) < 1 - 1e-8 ||
              !next.vertices.every(v => Math.abs(points[v].dot(normal) - plane) <= epsilon)) continue;
          visited.add(next);
          facet.push(next);
        }
      }
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const horizontal = points[seed.vertices[0]].dot(tangent);
    const project = (vertex: number): Point => [points[vertex].dot(tangent) - horizontal, points[vertex].y];
    const projected = facet.map(triangle => triangle.vertices.map(project));
    for (const triangle of projected) {
      for (const [x, y] of triangle) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    if (maxX - minX + epsilon < min_facet_width || maxX - minX + epsilon < width + 2 * margin) continue;
    const count = 1 + Math.floor((maxX - minX - width - 2 * margin + epsilon) / spacing);
    const startX = (minX + maxX - (count - 1) * spacing) / 2;
    const startY = bounds.min.y + sill;
    const firstFloor = Math.max(0, Math.ceil((minY - startY - epsilon) / floor_height));
    const lastFloor = Math.min(floors - 1, Math.floor((maxY - startY - height + epsilon) / floor_height));
    const boundary = [...edges].filter(([, count]) => count === 1).map(([edge]) => edgeEnds.get(edge).map(project));
    let depth = layout.depth ?? (mode === 'inset' ? 0.15 : undefined);
    for (let floor = firstFloor; floor <= lastFloor; floor++) {
      const y = startY + floor * floor_height + height / 2;
      for (let column = 0; column < count; column++) {
        const x = startX + column * spacing;
        const center: Point = [x, y];
        if (!projected.some(([a, b, c]) => {
          const signs = [side(a, b, center), side(b, c, center), side(c, a, center)];
          return signs.every(n => n >= -epsilon) || signs.every(n => n <= epsilon);
        }) || boundary.some(([a, b]) => crossesInterior(a, b, x - width / 2 + epsilon, x + width / 2 - epsilon,
          y - height / 2 + epsilon, y + height / 2 - epsilon))) continue;
        depth ??= points.reduce((farthest, point) => Math.max(farthest, plane - point.dot(normal)), 0);
        const position = tangent.clone().multiplyScalar(horizontal + x).addScaledVector(normal, plane - depth / 2).setY(y);
        openings.push({ position, normal, depth: depth + 4 * epsilon });
      }
    }
  }
  return openings;
}
