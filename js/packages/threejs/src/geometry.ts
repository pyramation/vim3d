import {
  BoxGeometry, BufferGeometry, CircleGeometry, Group, Mesh, MeshPhongMaterial, Object3D, PlaneGeometry,
  RingGeometry, SphereGeometry, Vector3,
} from 'three';
import type { GeometrySnapshot } from '@vim3d/core';

export function isLine(primitive: string): boolean {
  return primitive === 'curve' || primitive === 'ellipse' || primitive === 'circle';
}

const segments = (value: number, minimum: number) => Math.min(256, Math.max(minimum, Math.floor(value)));

function grid(args: readonly number[]): PlaneGeometry {
  const [a, b, spacing = 10, x = 0, z = 0] = args;
  if (!args.length) return new PlaneGeometry(200, 200);
  if (args.length === 2) return new PlaneGeometry(a, b);
  const cellsX = Math.max(0, Math.trunc(a) - 1);
  const cellsZ = Math.max(0, Math.trunc(b ?? a) - 1);
  const width = cellsX * spacing, depth = cellsZ * spacing;
  return new PlaneGeometry(width, depth, segments(cellsX, 1), segments(cellsZ, 1))
    .rotateX(-Math.PI / 2).translate(x + width / 2, 0, z + depth / 2);
}

function ellipse(primitive: string, args: readonly number[]): BufferGeometry {
  const face = primitive.endsWith('Face');
  const circle = primitive.startsWith('circle');
  const defaultRadii = circle ? [10, 10] : face ? [20, 10] : [10, 15];
  const countOnly = args.length === 1 && primitive === 'ellipseFace';
  const x = countOnly ? defaultRadii[0] : args[0] ?? defaultRadii[0];
  const y = countOnly || !args.length ? defaultRadii[1]
    : primitive === 'circle' && args.length === 2 ? x : args[1] ?? x;
  const count = segments(countOnly ? args[0]
    : primitive === 'circle' && args.length === 2 ? args[1] : args[2] ?? 32, 3);
  if (face) return new CircleGeometry(1, count).scale(x, y, 1);
  return new BufferGeometry().setFromPoints(Array.from({ length: count + 1 }, (_, i) => {
    const angle = i / count * Math.PI * 2;
    return new Vector3(x * Math.cos(angle), y * Math.sin(angle), 0);
  }));
}

export function createGeometry({ primitive, args, vertices }: GeometrySnapshot): BufferGeometry {
  switch (primitive) {
    case 'curve': return new BufferGeometry().setFromPoints((vertices ?? []).map(point => new Vector3(...point)));
    case 'cube': return new BoxGeometry(10, 10, 10).translate(5, 5, 5);
    case 'grid': return grid(args);
    case 'sphere': {
      const [width = 10, height = width, detail = 32] = args;
      return new SphereGeometry(1, segments(detail, 3), segments(detail / 2, 2)).scale(width, height, width);
    }
    case 'ellipse': case 'ellipseFace': case 'circle': case 'circleFace': return ellipse(primitive, args);
    case 'ring': {
      const [x = 10, b, detail = 32, width] = args;
      const y = args.length >= 3 ? b : x;
      const halfWidth = width === undefined ? 0.5 : width / 0.5;
      const geometry = new RingGeometry(1, 2, segments(args.length === 2 ? b : detail, 3));
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i), py = positions.getY(i);
        const radius = Math.hypot(px, py);
        const side = radius < 1.5 ? -1 : 1;
        positions.setXY(i, px / radius * (x + side * halfWidth), py / radius * (y + side * halfWidth));
      }
      return geometry;
    }
    default: throw new Error('Unsupported Vim3D geometry: ' + primitive);
  }
}

function numbers(value: unknown, count: number): value is number[] {
  return Array.isArray(value) && value.length === count && Array.from(value).every(Number.isFinite);
}

export function disposeProceduralGeometry(root: Object3D): void {
  root.traverse(object => {
    if (object instanceof Mesh) object.geometry.dispose();
  });
  root.clear();
}

export function updateProceduralGeometry(root: Group, descriptor: unknown, material: MeshPhongMaterial): void {
  const ancestors = new Set<object>();

  function updateChildren(group: Group, descriptors: readonly unknown[]): void {
    const previous = [...group.children];
    const next: Object3D[] = [];
    for (const child of descriptors) {
      const object = update(previous[next.length], child);
      if (object) next.push(object);
    }
    if (previous.length === next.length && previous.every((object, i) => object === next[i])) return;
    group.clear();
    for (let i = 0; i < previous.length; i++) {
      if (previous[i] !== next[i]) disposeProceduralGeometry(previous[i]);
    }
    for (const object of next) group.add(object);
  }

  function update(previous: Object3D | undefined, value: unknown): Object3D | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value) || ancestors.has(value)) return;
    const { kind, primitive, args, geometry, geometries, translate, scale } = value as Record<string, unknown>;
    if (primitive === 'box' && numbers(args, 3)) {
      const [width, height, depth] = args;
      if (previous instanceof Mesh && previous.geometry instanceof BoxGeometry) {
        const p = previous.geometry.parameters;
        if (p.width === width && p.height === height && p.depth === depth) return previous;
      }
      return new Mesh(new BoxGeometry(width, height, depth), material);
    }
    if (primitive === 'sphere' && numbers(args, 3)) {
      const [radius, , detail] = args;
      const widthSegments = segments(detail, 3), heightSegments = segments(detail / 2, 2);
      if (previous instanceof Mesh && previous.geometry instanceof SphereGeometry) {
        const p = previous.geometry.parameters;
        if (p.radius === radius && p.widthSegments === widthSegments && p.heightSegments === heightSegments) return previous;
      }
      return new Mesh(new SphereGeometry(radius, widthSegments, heightSegments), material);
    }
    const transform = kind === 'transform' && numbers(translate, 3) && numbers(scale, 3);
    const merge = kind === 'merge' && Array.isArray(geometries);
    if (!transform && !merge) return;
    const group = previous instanceof Group ? previous : new Group();
    if (transform) {
      group.position.fromArray(translate);
      group.scale.fromArray(scale);
    } else {
      group.position.set(0, 0, 0);
      group.scale.setScalar(1);
    }
    ancestors.add(value);
    updateChildren(group, transform ? [geometry] : geometries as unknown[]);
    ancestors.delete(value);
    return group;
  }

  updateChildren(root, [descriptor]);
}
