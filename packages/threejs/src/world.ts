import type { Vec3, WorldSnapshot } from '@vim3d/core';
import {
  BackSide, Box3, Color, DataTexture, DataUtils, DefaultLoadingManager, DirectionalLight, EquirectangularReflectionMapping, Group,
  HalfFloatType, HemisphereLight, LinearFilter, LoadingManager, Mesh, RGBAFormat, type Scene, ShaderMaterial, Sphere, SphereGeometry, Vector3,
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
uniform bool hasGround;
uniform vec3 groundColor;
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
  bool useGround = hasGround && h < 0.0;
  if (useGround) {
    sky = groundColor;
  } else if (!hasGround) {
    sky = mix(sky, mix(nightHorizon, dayHorizon * 0.8, daylight), smoothstep(0.0, -0.05, h));
  }
  gl_FragColor = vec4(sky, 1.0);
  if (transformSky) {
    #include <tonemapping_fragment>
  }
  if (transformSky || useGround) {
    #include <colorspace_fragment>
  }
}`;

const SUN_DISTANCE = 1000;
const warm = new Color(1, 0.62, 0.36), white = new Color(1, 0.97, 0.92), moon = new Color(0.55, 0.62, 0.85);

export type EnvironmentLoader = (asset: string) => Promise<DataTexture>;

export function isExrEnvironment(asset: string): boolean {
  return /\.exr$/i.test(asset.split(/[?#]/, 1)[0]);
}

async function loadEnvironment(asset: string): Promise<DataTexture> {
  const url = DefaultLoadingManager.resolveURL(asset);
  const manager = new LoadingManager();
  const loader = isExrEnvironment(asset)
    ? new (await import('three/addons/loaders/EXRLoader.js')).EXRLoader(manager)
    : new (await import('three/addons/loaders/RGBELoader.js')).RGBELoader(manager);
  return loader.loadAsync(url);
}

function prepareEnvironment(texture: DataTexture): void {
  const { data, width, height } = texture.image;
  // Three's PMREM generator needs at least a 16px cube face (64px equirectangular width).
  if (width < 64 && width > 0 && height > 0 && data && texture.format === RGBAFormat) {
    const scale = Math.ceil(64 / width), w = width * scale, h = height * scale;
    const result = data.slice(0, 0);
    const resized = new (result.constructor as { new(size: number): typeof result })(4 * w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const index = 4 * (Math.floor(y / scale) * width + Math.floor(x / scale));
        resized.set(data.subarray(index, index + 4), 4 * (y * w + x));
      }
    }
    texture.image = { data: resized, width: w, height: h };
    texture.needsUpdate = true;
  }
  texture.mapping = EquirectangularReflectionMapping;
}

function skyEnvironment(daylight: number, groundColor?: Vec3): DataTexture {
  const width = 128, height = 64;
  const data = new Uint16Array(width * height * 4);
  const zenith = new Color(0.004, 0.008, 0.03).lerp(new Color(0.18, 0.42, 0.85), daylight);
  const horizon = new Color(0.02, 0.035, 0.08).lerp(new Color(0.70, 0.82, 0.95), daylight);
  const ground = groundColor ? new Color(...groundColor)
    : new Color(0.02, 0.035, 0.08).lerp(new Color(0.56, 0.656, 0.76), daylight);
  const color = new Color();
  for (let y = 0; y < height; y++) {
    const up = Math.sin(Math.PI * ((y + 0.5) / height - 0.5));
    const below = Math.min(1, Math.max(0, -up / 0.05));
    if (groundColor && up < 0) color.copy(ground);
    else color.copy(horizon).lerp(zenith, Math.pow(Math.max(0, up), 0.45)).lerp(ground, below * below * (3 - 2 * below));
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
  /** What cloud is lit by at this time of day: white by day, warm as the sun sets, dim and blue by night. */
  readonly cloudLight = new Color(1, 1, 1);
  private environment?: DataTexture;
  private environmentDaylight?: number;
  private environmentGround?: Vec3;
  private image?: DataTexture;
  private savedBackground: Scene['background'] = null;
  private savedBackgroundRotation = 0;
  private asset?: string;
  private loading?: Promise<void>;
  private currentWorld?: WorldSnapshot;

  constructor(private readonly loadImage: EnvironmentLoader | undefined = typeof document === 'undefined' ? undefined : loadEnvironment,
    private readonly onEnvironmentChange?: () => void) {
    this.group.name = '@world';
    this.group.userData.vim3dWorld = true;
    this.sky = new Mesh(new SphereGeometry(1, 32, 16), new ShaderMaterial({
      vertexShader: skyVertex, fragmentShader: skyFragment, side: BackSide, depthWrite: false, depthTest: false,
      uniforms: { sunDirection: { value: new Vector3(0, 1, 0) }, daylight: { value: 1 }, sunVisible: { value: 1 },
        transformSky: { value: false }, hasGround: { value: false }, groundColor: { value: new Color() } },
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
    // Night, then the warm light of a low sun where day and night meet, then day.
    const low = daylight * (1 - daylight) * 4;
    this.cloudLight.setRGB(0.07, 0.085, 0.14).lerp(new Color(1, 1, 1), daylight).lerp(new Color(1, 0.7, 0.5), low * low * 0.7);
    const uniforms = this.sky.material.uniforms;
    const ground = world.environment?.kind === 'nishita' ? world.environment.ground : undefined;
    uniforms.hasGround.value = ground !== undefined;
    if (ground) uniforms.groundColor.value.setRGB(...ground);
    uniforms.daylight.value = daylight;
    uniforms.sunVisible.value = sun && sun.elevation > -1 && (world.environment?.kind !== 'nishita' || world.sunLight && world.sunIntensity > 0) ? 1 : 0;
    this.sky.visible = world.sky;
    this.sun.visible = world.sunLight && Boolean(sun) && (world.environment?.kind !== 'nishita' || sun.elevation >= 0);
    this.ambient.color.setRGB(0.16, 0.2, 0.34).lerp(new Color(0.62, 0.74, 0.95), daylight);
    this.ambient.groundColor.setRGB(0.05, 0.05, 0.07).lerp(new Color(0.35, 0.32, 0.28), daylight);
    this.ambient.intensity = world.skyLighting || world.environment ? 0 : (0.6 + 0.25 * daylight) * (world.skyLightIntensity ?? 1);
    if (!sun) return;
    const direction = new Vector3(...sun.direction).normalize();
    uniforms.sunDirection.value.copy(direction);
    const above = Math.max(0, Math.min(1, (sun.elevation + 1) / 10));
    if (sun.elevation > -2) {
      this.sun.position.copy(direction).multiplyScalar(SUN_DISTANCE);
      this.sun.color.copy(warm).lerp(white, above);
      this.sun.intensity = 1.8 * above * (world.sunIntensity ?? 1) * (world.environment?.kind === 'nishita' ? world.environment.intensity : 1);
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
    this.currentWorld = world;
    const settings = world?.environment;
    const asset = settings?.kind === 'hdr' ? settings.asset : undefined;
    if (asset !== this.asset) {
      this.clearImage(scene);
      this.asset = asset;
      if (asset && this.loadImage) {
        const loading = Promise.resolve().then(() => this.loadImage(asset)).then(texture => {
          if (this.loading !== loading) {
            texture.dispose();
            return;
          }
          prepareEnvironment(texture);
          this.image = texture;
          this.applyEnvironment(scene, this.currentWorld);
          this.onEnvironmentChange?.();
        }, () => {});
        this.loading = loading;
      }
    }
    const intensity = settings?.intensity ?? (world?.skyLighting && world.sky ? world.skyLightIntensity : 0);
    const rotation = this.image && settings ? -settings.rotation * Math.PI / 180 : 0;
    this.sky.visible = Boolean(world?.sky && !this.image);
    if (this.image && world?.sky) {
      if (scene.background !== this.image) {
        this.savedBackground = scene.background;
        this.savedBackgroundRotation = scene.backgroundRotation.y;
      }
      scene.background = this.image;
      scene.backgroundRotation.y = rotation;
    } else this.restoreBackground(scene);
    if (this.image) {
      scene.environment = this.image;
      scene.environmentRotation.y = rotation;
      scene.environmentIntensity = intensity;
      this.clearSkyEnvironment(scene);
      return true;
    }
    if (!world || intensity <= 0) {
      this.clearSkyEnvironment(scene);
      return false;
    }
    const daylight = settings ? Math.round(world.daylight * 32) / 32 : world.daylight;
    const ground = settings?.kind === 'nishita' ? settings.ground : undefined;
    const previous = this.environmentGround;
    if (!this.environment || this.environmentDaylight !== daylight
      || ground?.[0] !== previous?.[0] || ground?.[1] !== previous?.[1] || ground?.[2] !== previous?.[2]) {
      this.environment?.dispose();
      this.environment = skyEnvironment(daylight, ground);
      this.environmentDaylight = daylight;
      this.environmentGround = ground;
    }
    scene.environment = this.environment;
    scene.environmentIntensity = intensity;
    return true;
  }

  clearEnvironment(scene: Scene): void {
    this.clearImage(scene);
    this.clearSkyEnvironment(scene);
    this.currentWorld = undefined;
  }

  whenEnvironmentReady(): Promise<void> | undefined {
    return this.loading;
  }

  private restoreBackground(scene: Scene): void {
    if (this.image && scene.background === this.image) {
      scene.background = this.savedBackground;
      scene.backgroundRotation.y = this.savedBackgroundRotation;
    }
  }

  private clearImage(scene: Scene): void {
    this.restoreBackground(scene);
    if (this.image && scene.environment === this.image) {
      scene.environment = null;
      scene.environmentIntensity = 1;
      scene.environmentRotation.y = 0;
    }
    this.image?.dispose();
    this.image = undefined;
    this.asset = undefined;
    this.loading = undefined;
  }

  private clearSkyEnvironment(scene: Scene): void {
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
