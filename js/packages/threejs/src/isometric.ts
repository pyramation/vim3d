import { OrthographicCamera, Vector3 } from 'three';

export interface IsometricCameraOptions {
  readonly target?: Vector3 | readonly [number, number, number];
  readonly azimuth?: number;
  readonly elevation?: number;
  readonly distance?: number;
  /** Vertical frustum span at zoom 1. */
  readonly frustumSize?: number;
  readonly aspect?: number;
  readonly zoom?: number;
  readonly near?: number;
  readonly far?: number;
}

const targets = new WeakMap<OrthographicCamera, Vector3>();

export function isometricTarget(camera: OrthographicCamera): Vector3 | undefined {
  return targets.get(camera);
}

export function updateIsometricCameraAspect(camera: OrthographicCamera, aspect: number, frustumSize: number): void {
  if (!(aspect > 0 && frustumSize > 0 && Number.isFinite(aspect) && Number.isFinite(frustumSize * aspect))) {
    throw new RangeError('Isometric camera aspect and frustum size must be finite and positive');
  }
  camera.left = -frustumSize * aspect / 2;
  camera.right = -camera.left;
  camera.top = frustumSize / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
}

export function createIsometricCamera(options: IsometricCameraOptions = {}): OrthographicCamera {
  const { target = [0, 0, 0], azimuth = Math.PI / 4, elevation = Math.atan(1 / Math.sqrt(2)),
    distance = 40, frustumSize = 20, aspect = 1, zoom = 1, near = 0.1, far = 2000 } = options;
  const focus = target instanceof Vector3 ? target.clone() : new Vector3(...target);
  if (distance <= 0 || zoom <= 0 || near < 0 || far <= near ||
      ![...focus.toArray(), azimuth, elevation, distance, zoom, near, far].every(Number.isFinite)) {
    throw new RangeError('Invalid isometric camera parameters');
  }
  const camera = new OrthographicCamera(-1, 1, 1, -1, near, far);
  camera.zoom = zoom;
  updateIsometricCameraAspect(camera, aspect, frustumSize);
  const horizontal = distance * Math.cos(elevation);
  camera.position.copy(focus).add(new Vector3(horizontal * Math.sin(azimuth),
    distance * Math.sin(elevation), horizontal * Math.cos(azimuth)));
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  targets.set(camera, focus);
  return camera;
}
