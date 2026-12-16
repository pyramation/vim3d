import type { BeamSnapshot, WorldSnapshot } from '@vim3d/core';
import {
  AdditiveBlending, Box3, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, ShaderMaterial,
  Sphere, SpotLight, Vector3,
} from 'three';
import { hazeOpticalDepth } from './haze.js';

const SEGMENTS = 24;
const forward = new Vector3(0, 0, -1);

const vertexShader = /* glsl */ `
uniform float startRadius;
uniform float endRadius;
uniform float beamLength;
varying float along;
varying float facing;
varying vec3 worldPosition;
varying vec3 beamAxis;
void main() {
  along = uv.y;
  vec3 local = vec3(position.xy * mix(startRadius, endRadius, along), -along * beamLength);
  vec4 view = modelViewMatrix * vec4(local, 1.0);
  vec3 normal = normalize(normalMatrix * vec3(position.xy, 0.0));
  facing = abs(dot(normal, normalize(-view.xyz)));
  worldPosition = (modelMatrix * vec4(local, 1.0)).xyz;
  beamAxis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, -1.0));
  gl_Position = projectionMatrix * view;
}`;

const fragmentShader = /* glsl */ `
uniform vec3 color;
uniform float intensity;
uniform float haze;
uniform vec3 hazeColor;
uniform float hazeDensity;
uniform float hazeAnisotropy;
uniform float hazeHeight;
uniform float beamLength;
uniform float startRadius;
uniform float endRadius;
varying float along;
varying float facing;
varying vec3 worldPosition;
varying vec3 beamAxis;
${hazeOpticalDepth}
void main() {
  if (hazeDensity > 0.0) {
    vec3 toEye = normalize(cameraPosition - worldPosition);
    float mu = dot(beamAxis, toEye);
    float g = hazeAnisotropy;
    float phase = (1.0 - g * g) / pow(max(0.0001, 1.0 + g * g - 2.0 * g * mu), 1.5);
    float radius = mix(startRadius, endRadius, along);
    float chord = min(beamLength, 2.0 * radius * facing / sqrt(max(0.0001, 1.0 - mu * mu)));
    float density = hazeDensity;
    if (hazeHeight > 0.0) density *= exp(clamp(-worldPosition.y / hazeHeight, -40.0, 40.0));
    float tau = hazeOpticalDepth(cameraPosition, worldPosition, hazeDensity, hazeHeight);
    float glow = 0.5 * intensity * (1.0 - exp(-density * chord)) * phase * exp(-tau);
    gl_FragColor = vec4(color * hazeColor * glow, 1.0);
  } else {
    float glow = intensity * (1.0 - haze * along) * facing * facing;
    gl_FragColor = vec4(color * glow, 1.0);
  }
  #include <colorspace_fragment>
}`;

/** A unit open tube along −Z: x, y on the unit circle, uv.y from 0 at the origin to 1 at the far end. */
function createBeamGeometry(): BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    for (const t of [0, 1]) {
      positions.push(Math.cos(a), Math.sin(a), 0);
      uvs.push(i / SEGMENTS, t);
    }
  }
  for (let i = 0; i < SEGMENTS; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export type BeamMesh = Mesh<BufferGeometry, ShaderMaterial> & { spotlight?: SpotLight };
const requestedShadowMapSizes = new WeakMap<SpotLight, number>();

export function createBeam(): BeamMesh {
  const material = new ShaderMaterial({
    vertexShader, fragmentShader, side: DoubleSide, transparent: true, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
    uniforms: {
      startRadius: { value: 0.05 }, endRadius: { value: 0.05 }, beamLength: { value: 1 },
      color: { value: new Color(1, 1, 1) }, intensity: { value: 1 }, haze: { value: 0 },
      hazeDensity: { value: 0 }, hazeColor: { value: new Color(1, 1, 1) },
      hazeAnisotropy: { value: 0 }, hazeHeight: { value: 0 },
    },
  });
  const mesh = new Mesh(createBeamGeometry(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

export function applyBeam(mesh: BeamMesh, beam: BeamSnapshot, visible: boolean, medium?: WorldSnapshot['haze'],
  shadows = true, mapSize?: number): void {
  const { origin, direction, length, width, spread, color, intensity, haze, enabled } = beam;
  const aim = new Vector3(...direction);
  if (aim.lengthSq() === 0) aim.copy(forward);
  mesh.position.fromArray(origin);
  mesh.quaternion.setFromUnitVectors(forward, aim.normalize());
  mesh.scale.setScalar(1);
  mesh.updateMatrix();
  mesh.matrixWorld.copy(mesh.matrix);
  const start = width / 2;
  const end = start + length * Math.tan(spread * Math.PI / 180);
  const radius = Math.max(start, end);
  const { geometry } = mesh;
  geometry.boundingBox = new Box3(new Vector3(-radius, -radius, -length), new Vector3(radius, radius, 0));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  const u = mesh.material.uniforms;
  u.startRadius.value = start;
  u.endRadius.value = end;
  u.beamLength.value = length;
  (u.color.value as Color).setRGB(color[0], color[1], color[2]);
  u.intensity.value = intensity;
  u.haze.value = haze;
  u.hazeDensity.value = medium?.density ?? 0;
  (u.hazeColor.value as Color).setRGB(...(medium?.color ?? [1, 1, 1]));
  u.hazeAnisotropy.value = medium?.anisotropy ?? 0;
  u.hazeHeight.value = medium?.height ?? 0;
  mesh.visible = visible && enabled && intensity > 0 && length > 0;

  if (beam.light && !mesh.spotlight) {
    const spot = mesh.spotlight = new SpotLight();
    spot.position.set(0, 0, 0);
    spot.target.position.copy(forward);
    mesh.add(spot, spot.target);
  }
  const spot = mesh.spotlight;
  if (!spot) return;
  spot.visible = mesh.visible && beam.light;
  if (!spot.visible) {
    spot.castShadow = false;
    return;
  }
  spot.color.setRGB(...color);
  spot.intensity = intensity;
  spot.angle = Math.max(MathUtils.degToRad(spread), 0.0001);
  spot.distance = length;
  spot.shadow.camera.near = Math.min(0.05, length / 10);
  spot.shadow.camera.far = length;
  spot.shadow.camera.updateProjectionMatrix();
  const halfFov = Math.min(spot.angle, MathUtils.degToRad(89.9));
  spot.shadow.focus = halfFov / spot.angle;
  spot.shadow.bias = -1e-7;
  configureBeamLightShadow(spot, shadows, mapSize);
  mesh.updateMatrixWorld(true);
}

export function configureBeamLightShadow(spot: SpotLight, shadows: boolean, mapSize?: number): void {
  spot.castShadow = spot.visible && shadows;
  if (!spot.visible) return;
  if (mapSize !== undefined && requestedShadowMapSizes.get(spot) !== mapSize) {
    requestedShadowMapSizes.set(spot, mapSize);
    if (spot.shadow.mapSize.x !== mapSize || spot.shadow.mapSize.y !== mapSize) {
      spot.shadow.map?.dispose();
      spot.shadow.map = null;
      spot.shadow.mapSize.setScalar(mapSize);
      spot.shadow.needsUpdate = true;
    }
  }
  const { distance, angle, shadow } = spot;
  shadow.normalBias = Math.min(5 * distance * Math.tan(angle * shadow.focus) / shadow.mapSize.x, 0.01 * distance);
}
