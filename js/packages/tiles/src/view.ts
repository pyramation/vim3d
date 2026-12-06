import type { TileBounds, TileNode, Vec3 } from './manifest.js';

export type FrustumPlane = readonly [number, number, number, number];

export type TileProjection =
  | { readonly type: 'perspective'; readonly position: Vec3; readonly pixelsPerMetreAtUnitDistance: number }
  | { readonly type: 'orthographic'; readonly pixelsPerMetre: number };

export interface TileView {
  /** Inward-facing planes [a, b, c, d]; points with ax + by + cz + d >= 0 are inside. */
  readonly frustum: readonly FrustumPlane[];
  readonly projection: TileProjection;
  readonly maxScreenSpaceError: number;
}

export interface TilePlan {
  readonly tile: TileNode;
  readonly children: readonly TilePlan[];
  readonly depth: number;
}

export function intersects(bounds: TileBounds, planes: readonly FrustumPlane[]): boolean {
  return planes.every(([a, b, c, d]) => a * bounds[a < 0 ? 0 : 3] + b * bounds[b < 0 ? 1 : 4]
    + c * bounds[c < 0 ? 2 : 5] + d >= 0);
}

export function screenSpaceError(tile: TileNode, projection: TileProjection): number {
  if (tile.geometricError === 0) return 0;
  if (projection.type === 'orthographic') return tile.geometricError * projection.pixelsPerMetre;
  const [x, y, z] = projection.position;
  const [minX, minY, minZ, maxX, maxY, maxZ] = tile.bounds;
  const distance = Math.hypot(
    Math.max(minX - x, 0, x - maxX),
    Math.max(minY - y, 0, y - maxY),
    Math.max(minZ - z, 0, z - maxZ),
  );
  return tile.geometricError * projection.pixelsPerMetreAtUnitDistance / distance;
}

export function planView(tile: TileNode, view: TileView, depth = 0): TilePlan | undefined {
  if (!intersects(tile.bounds, view.frustum)) return undefined;
  const children: TilePlan[] = [];
  if (tile.children?.length && (!tile.url || screenSpaceError(tile, view.projection) > view.maxScreenSpaceError)) {
    for (const child of tile.children) {
      const visible = planView(child, view, depth + 1);
      if (visible) children.push(visible);
    }
    if (children.length === 0) return undefined;
  }
  if (tile.url || children.length > 0) return { tile, children, depth };
}
