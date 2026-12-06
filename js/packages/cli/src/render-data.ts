import type { Vec3 } from '@vim3d/core';
import type { PresentationOptions } from '@vim3d/threejs';

import type { PhotoSearch } from './photo-fit.js';
import type { BeamPlan } from './photo-terrain.js';

export interface RenderData extends PresentationOptions {
  camera: string;
  count: number;
  background?: Vec3;
  size?: readonly [width: number, height: number];
  photo?: PhotoSearch;
  beam?: BeamPlan & {
    mask?: readonly number[];
    targetLabel?: string;
    landmark?: { position: Vec3; label: string };
    markers?: { point: Vec3; hit: boolean }[];
  };
}
