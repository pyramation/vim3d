import {
  BoxGeometry, BufferGeometry, CircleGeometry, PlaneGeometry, RingGeometry, SphereGeometry, Vector3,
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
