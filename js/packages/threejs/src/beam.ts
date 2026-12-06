import type { BeamSnapshot } from '@vim3d/core';
import {
  AdditiveBlending, Box3, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Sphere, Vector3,
} from 'three';

const SEGMENTS = 24;
const forward = new Vector3(0, 0, -1);

const vertexShader = /* glsl */ `
uniform float startRadius;
uniform float endRadius;
uniform float beamLength;
varying float along;
varying float facing;
void main() {
  along = uv.y;
  vec3 local = vec3(position.xy * mix(startRadius, endRadius, along), -along * beamLength);
  vec4 view = modelViewMatrix * vec4(local, 1.0);
  vec3 normal = normalize(normalMatrix * vec3(position.xy, 0.0));
  facing = abs(dot(normal, normalize(-view.xyz)));
  gl_Position = projectionMatrix * view;
}`;

const fragmentShader = /* glsl */ `
uniform vec3 color;
uniform float intensity;
uniform float haze;
varying float along;
varying float facing;
void main() {
  float glow = intensity * (1.0 - haze * along) * facing * facing;
  gl_FragColor = vec4(color * glow, 1.0);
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

export type BeamMesh = Mesh<BufferGeometry, ShaderMaterial>;

/** An additive, unlit cone for a `beam` object: it glows but does not light or shadow the scene. */
export function createBeam(): BeamMesh {
  const material = new ShaderMaterial({
    vertexShader, fragmentShader, side: DoubleSide, transparent: true, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
    uniforms: {
      startRadius: { value: 0.05 }, endRadius: { value: 0.05 }, beamLength: { value: 1 },
      color: { value: new Color(1, 1, 1) }, intensity: { value: 1 }, haze: { value: 0 },
    },
  });
  const mesh = new Mesh(createBeamGeometry(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

export function applyBeam(mesh: BeamMesh, beam: BeamSnapshot, visible: boolean): void {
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
  mesh.visible = visible && enabled && intensity > 0 && length > 0;
}
