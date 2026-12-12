import type { Vec3 } from '@vim3d/core';
import {
  BackSide, Color, type IUniform, type Material, Matrix4, Mesh, MeshPhongMaterial, MeshPhysicalMaterial,
  OrthographicCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture,
  type TextureDataType, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget,
} from 'three';

import { hazeOpticalDepth } from './haze.js';
import { patchMaterialShader } from './material-shader.js';
import type { RenderPassContext, Vim3DRenderPlugin } from './plugins.js';

function check(name: string, value: number, min: number, max = Infinity): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(max === Infinity ? `${name} must be finite and at least ${min}` : `${name} must be between ${min} and ${max}`);
  }
  return value;
}

const fullscreenVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Draws one full-screen shader into a target; shared by the built-in post passes. */
class Fullscreen {
  private readonly geometry = new PlaneGeometry(2, 2);
  private readonly mesh = new Mesh<PlaneGeometry, Material>(this.geometry);
  private readonly scene = new Scene().add(this.mesh);
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.mesh.frustumCulled = false;
  }

  material(fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: fullscreenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    });
  }

  render(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget | null): void {
    this.mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Water

export interface WaterPluginOptions {
  /** Material tag that marks a water surface (`tag water` in the scene). Default `water`. */
  readonly tag?: string;
  /** Water body colour; defaults to the material's authored diffuse. */
  readonly color?: Vec3;
  /** Sky colour mirrored at grazing angles, scaled by the world's daylight. Default `[0.55, 0.7, 0.9]`. */
  readonly reflection?: Vec3;
  /** Strength of the grazing-angle reflection, 0 to disable. Default 0.35. */
  readonly reflectivity?: number;
  /** Wavelength of the largest ripple in scene units. Default 12. */
  readonly waveLength?: number;
  /** Ripple steepness, 0 for a flat mirror. Default 0.06. */
  readonly waveStrength?: number;
  /** Ripple travel speed in scene units per second. Default 1.5. */
  readonly waveSpeed?: number;
  /** Surface roughness on PBR materials. Default 0.08. */
  readonly roughness?: number;
  /** Clock in seconds; defaults to the frame snapshot's scene time so renders are repeatable. */
  readonly time?: () => number;
}

const waterNormal = /* glsl */ `
uniform float vim3dWaterTime;
uniform vec3 vim3dWaterWave;
uniform vec4 vim3dWaterReflection;
varying vec3 vim3dWaterPosition;
vec2 vim3dWaterSlope(vec2 p, float t) {
  vec2 slope = vec2(0.0);
  float k = 6.2831853 / vim3dWaterWave.x, amp = 1.0;
  vec2 dir = vec2(0.8, 0.6);
  for (int i = 0; i < 5; i++) {
    float phase = dot(p, dir) * k + t * vim3dWaterWave.z * k * (1.0 + 0.23 * float(i));
    slope += dir * cos(phase) * amp;
    dir = mat2(0.5403, -0.8415, 0.8415, 0.5403) * dir;
    k *= 1.87;
    amp *= 0.62;
  }
  return slope * vim3dWaterWave.y;
}`;

/**
 * Animated water for every surface tagged `water`: travelling ripple normals, a glossy surface and a
 * grazing-angle sky reflection, composed onto the scene's own Phong or physical material.
 */
export function createWaterPlugin(options: WaterPluginOptions = {}): Vim3DRenderPlugin {
  const {
    tag = 'water', color, reflection = [0.55, 0.7, 0.9], reflectivity = 0.35, waveLength = 12, waveStrength = 0.06,
    waveSpeed = 1.5, roughness = 0.08, time,
  } = options;
  check('Water reflectivity', reflectivity, 0);
  check('Water wave length', waveLength, Number.MIN_VALUE);
  check('Water wave strength', waveStrength, 0);
  check('Water wave speed', waveSpeed, -Infinity);
  check('Water roughness', roughness, 0, 1);
  const clock = { value: 0 };
  const wave = { value: new Vector3(waveLength, waveStrength, waveSpeed) };
  const mirror = { value: new Color(...reflection).toArray().concat(reflectivity) };
  const restores = new Map<Material, () => void>();

  return {
    name: 'vim3d-water',
    onMaterial(material, { tags }) {
      if (!(material instanceof MeshPhysicalMaterial || material instanceof MeshPhongMaterial)) return;
      if (!tags.includes(tag)) {
        restores.get(material)?.();
        restores.delete(material);
        return;
      }
      if (color) material.color.setRGB(...color);
      if (material instanceof MeshPhysicalMaterial) {
        material.roughness = roughness;
        material.metalness = 0;
      } else {
        material.specular.setScalar(0.9);
        material.shininess = Math.max(material.shininess, 2 / Math.max(roughness * roughness, 1e-3));
      }
      if (restores.has(material)) return;
      restores.set(material, patchMaterialShader(material, 'vim3d-water', shader => {
        Object.assign(shader.uniforms, { vim3dWaterTime: clock, vim3dWaterWave: wave, vim3dWaterReflection: mirror });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vim3dWaterPosition;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 vim3dWaterWorld = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              vim3dWaterWorld = instanceMatrix * vim3dWaterWorld;
            #endif
            vim3dWaterPosition = (modelMatrix * vim3dWaterWorld).xyz;`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + waterNormal)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            vec3 vim3dWaterUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            float vim3dWaterFlat = smoothstep(0.6, 0.95, abs(dot(normal, vim3dWaterUp)));
            // Fade ripples out where they shrink below a pixel, so the distance does not shimmer.
            float vim3dWaterPixel = length(fwidth(vim3dWaterPosition.xz));
            vim3dWaterFlat *= 1.0 - smoothstep(0.1, 0.6, vim3dWaterPixel / vim3dWaterWave.x);
            vec2 vim3dWaterTilt = vim3dWaterSlope(vim3dWaterPosition.xz, vim3dWaterTime) * vim3dWaterFlat;
            normal = normalize(normal - (viewMatrix * vec4(vim3dWaterTilt.x, 0.0, vim3dWaterTilt.y, 0.0)).xyz * sign(dot(normal, vim3dWaterUp)));`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            vec3 vim3dWaterView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
            float vim3dWaterFresnel = pow(1.0 - clamp(dot(normal, vim3dWaterView), 0.0, 1.0), 5.0);
            totalEmissiveRadiance += vim3dWaterReflection.rgb * vim3dWaterReflection.a * mix(0.02, 1.0, vim3dWaterFresnel);`);
      }));
    },
    beforeScene({ snapshot, world }) {
      clock.value = time ? time() : snapshot?.time ?? 0;
      mirror.value[3] = reflectivity * (world?.daylight ?? 1);
    },
    dispose() {
      for (const restore of restores.values()) restore();
      restores.clear();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Physical sky

export interface PhysicalSkyPluginOptions {
  /** Atmospheric haziness; 2 is a clear day, 10 is thick haze. Default 2.5. */
  readonly turbidity?: number;
  /** Rayleigh scattering strength (how blue the sky is). Default 1.5. */
  readonly rayleigh?: number;
  /** Mie scattering strength (the glow around the sun). Default 0.005. */
  readonly mieCoefficient?: number;
  /** Mie scattering direction, 0 to under 1. Default 0.8. */
  readonly mieDirectionalG?: number;
  /** Radiance multiplier. Default 0.6. */
  readonly intensity?: number;
  /** Sun disc size as a multiple of the real sun's half-degree. Default 3. */
  readonly sunSize?: number;
  /** Sun direction used when the scene has no `world datetime` sun. Default 45 degrees up in the south-east. */
  readonly sunDirection?: Vec3;
  /**
   * Light the scene with the sky (`scene.environment`), re-baked only when the sun moves.
   * Defaults to the scene's `world sky lighting` setting, and on when the scene has no world.
   */
  readonly environment?: boolean;
  /** Strength of that environment light; defaults to the scene's sky light intensity, else 1. */
  readonly environmentIntensity?: number;
}

export interface PhysicalSkyPlugin extends Vim3DRenderPlugin {
  /** The sky dome, added to the scene while the plugin is active. */
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
}

const skyVertex = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 clip = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
  gl_Position = vec4(clip.xy, clip.w * 0.99999, clip.w);
}`;

// Preetham analytic daylight model, after Three.js' Sky example (MIT), with coefficients evaluated per fragment.
const skyFragment = /* glsl */ `
uniform vec3 sunDirection;
uniform float turbidity;
uniform float rayleigh;
uniform float mieCoefficient;
uniform float mieDirectionalG;
uniform float intensity;
uniform float sunCos;
varying vec3 vDirection;
const float PI_SKY = 3.141592653589793;
const vec3 totalRayleigh = vec3(5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5);
const vec3 mieConst = vec3(1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14);
float sunIntensity(float zenithCos) {
  return 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(clamp(zenithCos, -1.0, 1.0))) / 1.5)));
}
void main() {
  vec3 dir = normalize(vDirection);
  vec3 sun = normalize(sunDirection);
  float sunE = sunIntensity(sun.y);
  float sunFade = 1.0 - clamp(1.0 - exp(sun.y), 0.0, 1.0);
  vec3 betaR = totalRayleigh * (rayleigh - 1.0 + sunFade);
  vec3 betaM = 0.434 * (0.2 * turbidity) * 1e-17 * mieConst * mieCoefficient;
  float zenith = acos(max(0.0, dir.y));
  float inverse = 1.0 / (cos(zenith) + 0.15 * pow(93.885 - degrees(zenith), -1.253));
  vec3 Fex = exp(-(betaR * 8.4e3 * inverse + betaM * 1.25e3 * inverse));
  float cosTheta = dot(dir, sun);
  float rPhase = (3.0 / (16.0 * PI_SKY)) * (1.0 + pow(cosTheta * 0.5 + 0.5, 2.0));
  float g2 = mieDirectionalG * mieDirectionalG;
  float mPhase = (1.0 / (4.0 * PI_SKY)) * (1.0 - g2) / pow(1.0 - 2.0 * mieDirectionalG * cosTheta + g2, 1.5);
  vec3 scatter = (betaR * rPhase + betaM * mPhase) / (betaR + betaM);
  vec3 Lin = pow(sunE * scatter * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(sunE * scatter * Fex, vec3(0.5)), clamp(pow(1.0 - sun.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  L0 += sunE * 19000.0 * Fex * smoothstep(sunCos, sunCos + 2e-5, cosTheta) * step(sunCos, 1.0);
  vec3 radiance = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  radiance = pow(radiance, vec3(1.0 / (1.2 + 1.2 * sunFade)));
  gl_FragColor = vec4(radiance * intensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Physically based daylight sky (Preetham scattering) driven by the scene's `world` sun. It replaces the
 * default `@world` sky dome and its environment light, and keeps the world's sun and fill lights.
 */
export function createPhysicalSkyPlugin(options: PhysicalSkyPluginOptions = {}): PhysicalSkyPlugin {
  const {
    turbidity = 2.5, rayleigh = 1.5, mieCoefficient = 0.005, mieDirectionalG = 0.8, intensity = 0.6, sunSize = 3,
    sunDirection = [0.5, 0.7071, 0.5], environment, environmentIntensity,
  } = options;
  check('Sky turbidity', turbidity, 0);
  check('Sky rayleigh', rayleigh, 0);
  check('Sky mie coefficient', mieCoefficient, 0);
  check('Sky mie directional g', mieDirectionalG, 0, 0.999);
  check('Sky intensity', intensity, 0);
  check('Sky sun size', sunSize, 0);
  if (environmentIntensity !== undefined) check('Sky environment intensity', environmentIntensity, 0);
  const sun = new Vector3(...sunDirection).normalize();
  const sky = new Mesh(new SphereGeometry(1, 32, 16), new ShaderMaterial({
    vertexShader: skyVertex, fragmentShader: skyFragment, side: BackSide, depthWrite: false, depthTest: false,
    uniforms: {
      sunDirection: { value: sun.clone() }, turbidity: { value: turbidity }, rayleigh: { value: rayleigh },
      mieCoefficient: { value: mieCoefficient }, mieDirectionalG: { value: mieDirectionalG }, intensity: { value: intensity },
      sunCos: { value: Math.cos(sunSize * 0.00465) },
    },
  }));
  sky.name = '@plugin/physical-sky';
  sky.frustumCulled = false;
  sky.renderOrder = -Infinity;
  let host: Scene | undefined;
  let pmrem: PMREMGenerator | undefined;
  let baked: WebGLRenderTarget | undefined;
  let bakedSun: Vector3 | undefined;
  let previous: { texture: Texture | null; intensity: number } | undefined;

  const releaseEnvironment = () => {
    if (host && baked && host.environment === baked.texture) {
      host.environment = previous?.texture ?? null;
      host.environmentIntensity = previous?.intensity ?? 1;
    }
    baked?.dispose();
    baked = bakedSun = previous = undefined;
  };

  const release = () => {
    releaseEnvironment();
    sky.removeFromParent();
    pmrem?.dispose();
    host = pmrem = undefined;
  };

  return {
    name: 'vim3d-physical-sky',
    overrides: { sky: true },
    sky,
    beforeScene({ renderer, scene, world }) {
      if (host !== scene) {
        release();
        host = scene;
      }
      const direction = sky.material.uniforms.sunDirection.value as Vector3;
      if (world?.sun) direction.set(...world.sun.direction).normalize();
      else direction.copy(sun);
      if (sky.parent !== scene) scene.add(sky);
      if (!(environment ?? (world ? world.skyLighting || Boolean(world.environment) : true))) {
        releaseEnvironment();
        return;
      }
      // Re-bake the environment light only after the sun has moved about half a degree.
      if (!baked || !bakedSun || bakedSun.angleTo(direction) > 0.01) {
        const target = renderer.getRenderTarget();
        const cubeFace = renderer.getActiveCubeFace();
        const mipLevel = renderer.getActiveMipmapLevel();
        const stage = new Scene().add(sky);
        const { sunCos } = sky.material.uniforms;
        const disc = sunCos.value;
        try {
          // The directional sun already lights the scene, so bake the sky without its disc.
          sunCos.value = 2;
          pmrem ??= new PMREMGenerator(renderer);
          const next = pmrem.fromScene(stage, 0, 0.1, 10);
          if (baked && scene.environment === baked.texture) scene.environment = next.texture;
          baked?.dispose();
          baked = next;
          bakedSun = direction.clone();
        } finally {
          sunCos.value = disc;
          scene.add(sky);
          renderer.setRenderTarget(target, cubeFace, mipLevel);
        }
      }
      if (scene.environment !== baked.texture) {
        previous = { texture: scene.environment, intensity: scene.environmentIntensity };
        scene.environment = baked.texture;
      }
      scene.environmentIntensity = environmentIntensity ?? world?.environment?.intensity ?? world?.skyLightIntensity ?? 1;
    },
    dispose: release,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Depth fog

export interface DepthFogPluginOptions {
  /** Fog colour; defaults to the scene's `world haze color`, else a pale horizon grey. */
  readonly color?: Vec3;
  /** Extinction per scene unit; defaults to the scene's `world haze density`. */
  readonly density?: number;
  /** Scale height: fog thins by 1/e every `height` units up, 0 for uniform fog. Defaults to `world haze height`. */
  readonly height?: number;
  /** How much fog covers the sky background, 0 to 1. Default 0. */
  readonly sky?: number;
}

const fogFragment = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform mat4 inverseProjection;
uniform mat4 cameraWorld;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
uniform float fogSky;
uniform bool reversedDepth;
varying vec2 vUv;
${hazeOpticalDepth}
void main() {
  vec4 color = texture2D(tColor, vUv);
  float depth = texture2D(tDepth, vUv).r;
  // A reversed depth buffer stores 1 at the near plane and 0 at the far plane, and the camera's projection maps
  // clip z to that 0..1 range directly; a conventional one stores 0..1 for clip z -1..1.
  bool background = reversedDepth ? depth <= 0.0 : depth >= 1.0;
  float amount = fogSky;
  if (!background) {
    vec4 view = inverseProjection * vec4(vUv * 2.0 - 1.0, reversedDepth ? depth : depth * 2.0 - 1.0, 1.0);
    vec3 world = (cameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
    vec4 eye = inverseProjection * vec4(vUv * 2.0 - 1.0, reversedDepth ? 1.0 : -1.0, 1.0);
    vec3 start = (cameraWorld * vec4(eye.xyz / eye.w, 1.0)).xyz;
    amount = 1.0 - exp(-hazeOpticalDepth(start, world, fogDensity, fogHeight));
  }
  gl_FragColor = vec4(mix(color.rgb, fogColor, clamp(amount, 0.0, 1.0)), color.a);
}`;

/**
 * Screen-space distance and height fog computed from the shared depth buffer in one pass. It replaces the
 * per-material `world haze` shader, so it also fogs materials that plugins or hosts supply themselves.
 */
export function createDepthFogPlugin(options: DepthFogPluginOptions = {}): Vim3DRenderPlugin {
  if (options.density !== undefined) check('Fog density', options.density, 0);
  if (options.height !== undefined) check('Fog height', options.height, 0);
  const skyAmount = check('Fog sky', options.sky ?? 0, 0, 1);
  const quad = new Fullscreen();
  const uniforms = {
    tColor: { value: null as Texture | null }, tDepth: { value: null as Texture | null },
    inverseProjection: { value: new Matrix4() }, cameraWorld: { value: new Matrix4() },
    fogColor: { value: new Color() }, fogDensity: { value: 0 }, fogHeight: { value: 0 }, fogSky: { value: 0 },
    reversedDepth: { value: false },
  };
  const material = quad.material(fogFragment, uniforms);

  return {
    name: 'vim3d-depth-fog',
    overrides: { haze: true },
    needsDepth: true,
    passes: [{
      name: 'vim3d-depth-fog',
      stage: 'hdr',
      writesHdr: true,
      render({ renderer, camera, world, hdrIn, hdrOut, depth, reversedDepth }) {
        const haze = world?.haze;
        const density = options.density ?? haze?.density ?? 0;
        uniforms.tColor.value = hdrIn.texture;
        uniforms.tDepth.value = depth;
        uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
        uniforms.cameraWorld.value.copy(camera.matrixWorld);
        uniforms.fogColor.value.setRGB(...(options.color ?? haze?.color ?? [0.78, 0.84, 0.9]));
        uniforms.fogDensity.value = density;
        uniforms.fogHeight.value = options.height ?? haze?.height ?? 0;
        uniforms.fogSky.value = density > 0 ? skyAmount : 0;
        uniforms.reversedDepth.value = reversedDepth;
        quad.render(renderer, material, hdrOut);
      },
    }],
    dispose() {
      material.dispose();
      quad.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Bloom

export interface BloomPluginOptions {
  /** Scene-linear luminance above which pixels glow. Default 1. */
  readonly threshold?: number;
  /** Softness of the threshold, 0 (hard) to 1. Default 0.5. */
  readonly knee?: number;
  /** Glow strength added back to the image. Default 0.6. */
  readonly intensity?: number;
  /** Glow spread, 0 to 1: how much each wider blur level contributes. Default 0.65. */
  readonly radius?: number;
  /** Number of half-resolution blur levels, 1 to 8. Default 5. */
  readonly levels?: number;
}

const bloomDown = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 texel;
uniform vec3 curve;
uniform bool prefilter;
varying vec2 vUv;
vec3 bright(vec3 c) {
  // Guard against NaN/Inf fireflies before they spread through the blur chain.
  c = min(max(c, 0.0), 64.0);
  if (!prefilter) return c;
  float luma = max(c.r, max(c.g, c.b));
  float soft = clamp(luma - curve.x + curve.y, 0.0, 2.0 * curve.y);
  soft = soft * soft / (4.0 * curve.y + 1e-5);
  return c * max(soft, luma - curve.x) / max(luma, 1e-5);
}
void main() {
  vec4 o = texel.xyxy * vec4(-1.0, -1.0, 1.0, 1.0);
  vec3 sum = bright(texture2D(tColor, vUv + o.xy).rgb) + bright(texture2D(tColor, vUv + o.zy).rgb)
    + bright(texture2D(tColor, vUv + o.xw).rgb) + bright(texture2D(tColor, vUv + o.zw).rgb);
  gl_FragColor = vec4(sum * 0.25, 1.0);
}`;

const bloomUp = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tBase;
uniform vec2 texel;
uniform float weight;
uniform float baseWeight;
varying vec2 vUv;
void main() {
  vec4 o = texel.xyxy * vec4(1.0, 1.0, -1.0, 0.0);
  vec3 blur = texture2D(tColor, vUv).rgb * 4.0;
  blur += (texture2D(tColor, vUv - o.xw).rgb + texture2D(tColor, vUv + o.xw).rgb
    + texture2D(tColor, vUv - o.wy).rgb + texture2D(tColor, vUv + o.wy).rgb) * 2.0;
  blur += texture2D(tColor, vUv - o.xy).rgb + texture2D(tColor, vUv + o.xy).rgb
    + texture2D(tColor, vUv - o.zy).rgb + texture2D(tColor, vUv + o.zy).rgb;
  vec4 base = texture2D(tBase, vUv);
  gl_FragColor = vec4(base.rgb * baseWeight + blur * (weight / 16.0), base.a);
}`;

/** HDR bloom: bright pixels are thresholded, blurred down a mip chain and added back before tone mapping. */
export function createBloomPlugin(options: BloomPluginOptions = {}): Vim3DRenderPlugin {
  const { threshold = 1, knee = 0.5, intensity = 0.6, radius = 0.65, levels = 5 } = options;
  check('Bloom threshold', threshold, 0);
  check('Bloom knee', knee, 0, 1);
  check('Bloom intensity', intensity, 0);
  check('Bloom radius', radius, 0, 1);
  if (!Number.isInteger(levels) || levels < 1 || levels > 8) throw new RangeError('Bloom levels must be an integer from 1 to 8');
  const quad = new Fullscreen();
  const down = quad.material(bloomDown, {
    tColor: { value: null }, texel: { value: new Vector2() }, curve: { value: new Vector3(threshold, threshold * knee, 0) },
    prefilter: { value: false },
  });
  const up = quad.material(bloomUp, {
    tColor: { value: null }, tBase: { value: null }, texel: { value: new Vector2() }, weight: { value: 1 }, baseWeight: { value: 1 },
  });
  let mips: WebGLRenderTarget[] = [];
  let blends: WebGLRenderTarget[] = [];
  let type: TextureDataType | undefined;

  const releaseTargets = () => {
    for (const target of [...mips, ...blends]) target.dispose();
    mips = [];
    blends = [];
  };

  const ensureTargets = ({ width, height, hdrIn }: RenderPassContext) => {
    const first = mips[0];
    const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
    if (first && first.width === w && first.height === h && type === hdrIn.texture.type) return;
    releaseTargets();
    type = hdrIn.texture.type;
    for (let level = 0; level < levels; level++) {
      const size = [Math.max(1, width >> (level + 1)), Math.max(1, height >> (level + 1))] as const;
      mips.push(new WebGLRenderTarget(...size, { type, depthBuffer: false }));
      if (level < levels - 1) blends.push(new WebGLRenderTarget(...size, { type, depthBuffer: false }));
      if (size[0] === 1 && size[1] === 1) break;
    }
  };

  return {
    name: 'vim3d-bloom',
    needsHdr: true,
    passes: [{
      name: 'vim3d-bloom',
      stage: 'hdr',
      writesHdr: true,
      render(context) {
        const { renderer, hdrIn, hdrOut } = context;
        ensureTargets(context);
        let source: WebGLRenderTarget = hdrIn;
        mips.forEach((mip, level) => {
          down.uniforms.tColor.value = source.texture;
          down.uniforms.texel.value.set(0.5 / mip.width, 0.5 / mip.height);
          down.uniforms.prefilter.value = level === 0;
          quad.render(renderer, down, mip);
          source = mip;
        });
        // Walk back up, adding each wider blur onto the next sharper level.
        for (let level = mips.length - 2; level >= 0; level--) {
          up.uniforms.tColor.value = source.texture;
          up.uniforms.tBase.value = mips[level].texture;
          up.uniforms.texel.value.set(1 / source.width, 1 / source.height);
          up.uniforms.weight.value = radius;
          up.uniforms.baseWeight.value = 1;
          quad.render(renderer, up, blends[level]);
          source = blends[level];
        }
        up.uniforms.tColor.value = source.texture;
        up.uniforms.tBase.value = hdrIn.texture;
        up.uniforms.texel.value.set(1 / source.width, 1 / source.height);
        up.uniforms.weight.value = intensity;
        up.uniforms.baseWeight.value = 1;
        quad.render(renderer, up, hdrOut);
      },
    }],
    resize: releaseTargets,
    dispose() {
      releaseTargets();
      down.dispose();
      up.dispose();
      quad.dispose();
    },
  };
}
