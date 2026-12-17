import type { LightSnapshot } from '@vim3d/core';
import {
  AmbientLight, Box3, DirectionalLight, Group, HemisphereLight, MathUtils, Matrix4, PointLight, Sphere, SpotLight,
  Vector3,
} from 'three';

export type AuthoredLight = AmbientLight | HemisphereLight | DirectionalLight | PointLight | SpotLight | AreaLight;
type ShadowLight = DirectionalLight | PointLight | SpotLight;

export class AreaLight extends Group {
  readonly samples = Array.from({ length: 4 }, () => new SpotLight());

  constructor() {
    super();
    for (const sample of this.samples) {
      sample.angle = Math.PI / 2 - 0.001;
      sample.penumbra = 1;
      this.add(sample, sample.target);
    }
  }

  dispose(): void {
    for (const sample of this.samples) sample.dispose();
  }
}

export function isAuthoredLight(object: unknown): object is AuthoredLight {
  return object instanceof AmbientLight || object instanceof HemisphereLight || object instanceof DirectionalLight ||
    object instanceof PointLight || object instanceof SpotLight || object instanceof AreaLight;
}

export function applyLight(light: AuthoredLight, sample: LightSnapshot, worldMatrix: Matrix4): void {
  light.position.fromArray(sample.position);
  light.visible &&= sample.enabled;
  if (light instanceof AreaLight) {
    const z = new Vector3(...sample.direction).negate().normalize();
    if (!z.lengthSq()) z.set(0, 0, 1);
    const x = new Vector3().setFromMatrixColumn(worldMatrix, 1).cross(z).normalize();
    if (!x.lengthSq()) x.set(Math.abs(z.x) < 0.9 ? 1 : 0, Math.abs(z.x) < 0.9 ? 0 : 1, 0).cross(z).normalize();
    const y = z.clone().cross(x);
    light.matrixWorld.makeBasis(x, y, z).setPosition(light.position);
    return;
  }
  light.color.setRGB(...sample.color);
  light.intensity = sample.intensity;
  if (light instanceof HemisphereLight) {
    light.groundColor.setRGB(...(sample.groundColor ?? [0, 0, 0]));
    light.matrixWorld.setPosition(0, 1, 0);
  }
  if (light instanceof PointLight || light instanceof SpotLight) light.distance = sample.range ?? 0;
  if (light instanceof SpotLight) {
    light.angle = MathUtils.degToRad(Math.max(0.001, sample.coneAngle ?? 60));
    light.penumbra = sample.penumbra ?? 0;
  }
  if (light instanceof SpotLight || light instanceof DirectionalLight) {
    light.target.position.fromArray(sample.direction).add(light.position);
    light.target.updateMatrixWorld();
  }
}

export function applyLightShadow(light: AuthoredLight, sample: LightSnapshot, bounds: Sphere | undefined,
  enabled: boolean, mapSize?: number): void {
  const casts = enabled && light.visible && !!sample.shadow?.enabled;
  const softness = sample.shadow?.softness ?? 0;
  if (light instanceof AreaLight) {
    const [width, height] = sample.size ?? [1, 1];
    for (const [i, emitter] of light.samples.entries()) {
      if (casts && i !== 0) {
        if (emitter.parent) light.remove(emitter, emitter.target);
        continue;
      }
      if (!emitter.parent) light.add(emitter, emitter.target);
      emitter.position.set(casts ? 0 : (i % 2 ? 1 : -1) * width / 4,
        casts ? 0 : (i < 2 ? 1 : -1) * height / 4, 0);
      emitter.target.position.copy(emitter.position).z = -1;
      emitter.color.setRGB(...sample.color);
      emitter.intensity = sample.intensity * width * height / (casts ? 1 : light.samples.length);
    }
    light.updateMatrixWorld(true);
    fitShadow(light.samples[0], casts, Math.min(width, height) / 4, bounds, mapSize, true);
  } else if (light instanceof DirectionalLight || light instanceof SpotLight || light instanceof PointLight) {
    if (casts && bounds && light instanceof DirectionalLight) light.target.position.fromArray(sample.direction).add(light.position);
    fitShadow(light, casts, softness, bounds, mapSize);
  }
}

function fitShadow(light: ShadowLight, casts: boolean, softness: number, bounds: Sphere | undefined,
  mapSize?: number, areaSample = false): void {
  light.castShadow = casts;
  if (!casts || !bounds) return;
  const { shadow } = light;
  if (mapSize !== undefined && shadow.mapSize.x !== mapSize) {
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.setScalar(mapSize);
  }
  const radius = Math.max(0.01, bounds.radius);
  shadow.bias = -0.0005;
  shadow.normalBias = 0.002 * radius;
  if (light instanceof DirectionalLight) {
    const direction = light.target.position.clone().sub(light.position).normalize();
    const camera = light.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = radius * 0.01;
    camera.far = radius * 4;
    const eye = bounds.center.clone().addScaledVector(direction, -radius * 2);
    light.matrixWorld.setPosition(eye);
    light.target.position.copy(bounds.center);
    light.target.updateMatrixWorld();
    shadow.radius = Math.tan(MathUtils.degToRad(Math.min(softness, 179) / 2)) * shadow.mapSize.x / 2;
    camera.updateProjectionMatrix();
  } else {
    const position = new Vector3().setFromMatrixPosition(light.matrixWorld);
    const distance = Math.max(position.distanceTo(bounds.center), 0.05);
    shadow.camera.far = light.distance || distance + radius;
    shadow.camera.near = Math.min(0.05, shadow.camera.far / 10);
    if (light instanceof SpotLight) {
      light.shadow.focus = Math.min(1, 89.9 / MathUtils.radToDeg(light.angle));
      const frustumWidthPerMetre = 2 * Math.tan(light.angle * light.shadow.focus);
      const texel = distance * frustumWidthPerMetre / shadow.mapSize.x;
      const referenceMapSize = 512;
      const referenceTexel = distance * frustumWidthPerMetre / referenceMapSize;
      const { far } = shadow.camera;
      const biasMapSize = softness === 0 ? Math.max(referenceMapSize, shadow.mapSize.x) : referenceMapSize;
      shadow.normalBias = Math.min(2 * far * frustumWidthPerMetre / biasMapSize, 0.01 * far);
      shadow.bias = -1e-7;
      const referenceBlur = Math.max(referenceTexel, shadow.normalBias - 2 * referenceTexel);
      const bilinearMargin = 2 * texel;
      const maxSoftness = areaSample ? referenceBlur : Math.max(0, Math.min(referenceBlur, shadow.normalBias - bilinearMargin));
      shadow.radius = Math.min(softness, maxSoftness) / texel;
    } else {
      shadow.radius = softness * shadow.mapSize.x / distance;
    }
    shadow.camera.updateProjectionMatrix();
  }
}
