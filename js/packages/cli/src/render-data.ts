import type { Vec3 } from '@vim3d/core';
import type { PresentationOptions } from '@vim3d/threejs';

export interface RenderData extends PresentationOptions {
  camera: string;
  count: number;
  background?: Vec3;
  size?: readonly [width: number, height: number];
}
