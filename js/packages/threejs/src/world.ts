import type { WorldSnapshot } from '@vim3d/core';
import {
  BackSide, Box3, Color, DataTexture, DataUtils, DirectionalLight, EquirectangularReflectionMapping, Group,
  HalfFloatType, HemisphereLight, LinearFilter, Mesh, RGBAFormat, type Scene, ShaderMaterial, Sphere, SphereGeometry, Vector3,
} from 'three';

const skyVertex = /* glsl */`
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  vec4 clip = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
  gl_Position = vec4(clip.xy, clip.w * 0.99999, clip.w);
}`;

const skyFragment = /* glsl */`
uniform vec3 sunDirection;
uniform float daylight;
uniform float sunVisible;
uniform bool transformSky;
varying vec3 vDirection;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec3 dir = normalize(vDirection);
  float h = clamp(dir.y, -1.0, 1.0);
  float up = pow(max(h, 0.0), 0.45);
  vec3 dayZenith = vec3(0.18, 0.42, 0.85), dayHorizon = vec3(0.70, 0.82, 0.95);
  vec3 nightZenith = vec3(0.004, 0.008, 0.03), nightHorizon = vec3(0.02, 0.035, 0.08);
  vec3 sky = mix(mix(nightHorizon, dayHorizon, daylight), mix(nightZenith, dayZenith, daylight), up);
  float twilight = daylight * (1.0 - daylight) * 4.0;
  float toward = max(dot(normalize(vec3(dir.x, 0.0, dir.z) + 1e-5), normalize(vec3(sunDirection.x, 0.0, sunDirection.z) + 1e-5)), 0.0);
  sky += vec3(1.0, 0.45, 0.15) * twilight * pow(1.0 - abs(h), 6.0) * (0.35 + 0.65 * toward);
  float cosSun = dot(dir, normalize(sunDirection));
  sky += sunVisible * vec3(1.0, 0.92, 0.75) * (smoothstep(0.9994, 0.9997, cosSun) * 4.0 + pow(max(cosSun, 0.0), 64.0) * 0.4 * daylight);
  vec3 cell = floor(dir * 300.0);
  float star = step(0.9985, hash(cell)) * (1.0 - daylight) * smoothstep(0.0, 0.15, h);
  sky += vec3(star);
  sky = mix(sky, mix(nightHorizon, dayHorizon * 0.8, daylight), smoothstep(0.0, -0.05, h));
  gl_FragColor = vec4(sky, 1.0);
  if (transformSky) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

const SUN_DISTANCE = 1000;
const warm = new Color(1, 0.62, 0.36), white = new Color(1, 0.97, 0.92), moon = new Color(0.55, 0.62, 0.85);

function skyEnvironment(daylight: number): DataTexture {
  const width = 128, height = 64;
  const data = new Uint16Array(width * height * 4);
  const zenith = new Color(0.004, 0.008, 0.03).lerp(new Color(0.18, 0.42, 0.85), daylight);
  const horizon = new Color(0.02, 0.035, 0.08).lerp(new Color(0.70, 0.82, 0.95), daylight);
  const ground = new Color(0.02, 0.035, 0.08).lerp(new Color(0.56, 0.656, 0.76), daylight);
  const color = new Color();
  for (let y = 0; y < height; y++) {
    const up = Math.sin(Math.PI * ((y + 0.5) / height - 0.5));
    const below = Math.min(1, Math.max(0, -up / 0.05));
    color.copy(horizon).lerp(zenith, Math.pow(Math.max(0, up), 0.45)).lerp(ground, below * below * (3 - 2 * below));
    const row = [color.r, color.g, color.b, 1].map(DataUtils.toHalfFloat);
    for (let x = 0; x < width; x++) data.set(row, 4 * (y * width + x));
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Sky dome, sun and ambient light driven by a frame's `world` snapshot. */
export class Vim3DWorld {
  readonly group = new Group();
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  readonly sun = new DirectionalLight();
  readonly ambient = new HemisphereLight();
  private environment?: DataTexture;
  private environmentDaylight?: number;

  constructor() {
    this.group.name = '@world';
    this.sky = new Mesh(new SphereGeometry(1, 32, 16), new ShaderMaterial({
      vertexShader: skyVertex, fragmentShader: skyFragment, side: BackSide, depthWrite: false, depthTest: false,
      uniforms: { sunDirection: { value: new Vector3(0, 1, 0) }, daylight: { value: 1 }, sunVisible: { value: 1 },
        transformSky: { value: false } },
    }));
    this.sky.name = '@world/sky';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -Infinity;
    this.sun.name = '@world/sun';
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    this.ambient.name = '@world/ambient';
    this.group.add(this.sky, this.sun, this.sun.target, this.ambient);
  }

  apply(world: WorldSnapshot | undefined): void {
    this.group.visible = Boolean(world);
    if (!world) return;
    const { daylight, sun } = world;
    const uniforms = this.sky.material.uniforms;
    uniforms.daylight.value = daylight;
    uniforms.sunVisible.value = sun && sun.elevation > -1 ? 1 : 0;
    this.sky.visible = world.sky;
    this.sun.visible = world.sunLight && Boolean(sun);
    this.ambient.color.setRGB(0.16, 0.2, 0.34).lerp(new Color(0.62, 0.74, 0.95), daylight);
    this.ambient.groundColor.setRGB(0.05, 0.05, 0.07).lerp(new Color(0.35, 0.32, 0.28), daylight);
    this.ambient.intensity = world.skyLighting ? 0 : (0.6 + 0.25 * daylight) * (world.skyLightIntensity ?? 1);
    if (!sun) return;
    const direction = new Vector3(...sun.direction).normalize();
    uniforms.sunDirection.value.copy(direction);
    const above = Math.max(0, Math.min(1, (sun.elevation + 1) / 10));
    if (sun.elevation > -2) {
      this.sun.position.copy(direction).multiplyScalar(SUN_DISTANCE);
      this.sun.color.copy(warm).lerp(white, above);
      this.sun.intensity = 1.8 * above * (world.sunIntensity ?? 1);
    } else {
      this.sun.position.set(-direction.x, Math.abs(direction.y), -direction.z).multiplyScalar(SUN_DISTANCE);
      this.sun.color.copy(moon);
      this.sun.intensity = 0.45 * (world.sunIntensity ?? 1);
    }
    this.sun.target.position.set(0, 0, 0);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
  }

  applyEnvironment(scene: Scene, world?: WorldSnapshot): boolean {
    const intensity = world?.skyLighting && world.sky ? world.skyLightIntensity : 0;
    if (!world || intensity <= 0) {
      this.clearEnvironment(scene);
      return false;
    }
    if (!this.environment || this.environmentDaylight !== world.daylight) {
      this.environment?.dispose();
      this.environment = skyEnvironment(world.daylight);
      this.environmentDaylight = world.daylight;
    }
    scene.environment = this.environment;
    scene.environmentIntensity = intensity;
    return true;
  }

  clearEnvironment(scene: Scene): void {
    if (this.environment && scene.environment === this.environment) {
      scene.environment = null;
      scene.environmentIntensity = 1;
    }
    this.environment?.dispose();
    this.environment = undefined;
  }

  /** Aims the sun's orthographic shadow camera at `bounds` along the current light direction. */
  fitShadow(bounds: Box3): void {
    if (bounds.isEmpty()) return;
    const { center, radius } = bounds.getBoundingSphere(new Sphere());
    const direction = this.sun.position.clone().sub(this.sun.target.position).normalize();
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = radius * 0.01;
    camera.far = radius * 4;
    camera.updateProjectionMatrix();
    this.sun.position.copy(direction).multiplyScalar(radius * 2).add(center);
    this.sun.target.position.copy(center);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
  }

  dispose(): void {
    this.group.removeFromParent();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.sun.dispose();
    this.ambient.dispose();
  }
}
