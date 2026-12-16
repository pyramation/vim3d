import {
  DepthTexture, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshPhongMaterial, NearestFilter,
  type Object3D, type PerspectiveCamera, type Scene, SRGBColorSpace, Texture, Vector3, type WebGLRenderer, WebGLRenderTarget,
} from 'three';

import { cameraBasis, fitPhotoSkyline, movedPhotoCamera, type PhotoSearch, photoSkyline, skylineRenderer } from '../src/photo-fit.js';
import type { RenderData } from '../src/render-data.js';
import { captureTerrainBeam, cleanedProjection } from './photo-terrain.js';

function landmarks(scene: Scene) {
  const geometry: { positions: number[]; indices: number[] }[] = [];
  const point = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    let owner: Object3D = object;
    while (owner.parent && !owner.name) owner = owner.parent;
    if (!/^\/obj\/building\d+$/.test(owner.name)) return;
    const attributes = object.geometry.getAttribute('position');
    const positions: number[] = [];
    for (let i = 0; i < attributes.count; i++) {
      point.fromBufferAttribute(attributes, i).applyMatrix4(object.matrixWorld).toArray(positions, i * 3);
    }
    const index = object.geometry.getIndex();
    const indices = Array.from({ length: index?.count ?? attributes.count }, (_, i) => index?.getX(i) ?? i);
    geometry.push({ positions, indices });
  });
  return geometry;
}

function projectPhoto(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, image: HTMLImageElement | HTMLCanvasElement) {
  const { width, height } = renderer.domElement;
  const depth = new WebGLRenderTarget(width, height, {
    depthTexture: new DepthTexture(width, height), minFilter: NearestFilter, magFilter: NearestFilter,
  });
  const depthMaterial = new MeshDepthMaterial({ side: DoubleSide });
  const sky = scene.getObjectByName('@world/sky');
  const excluded = scene.children.filter(object => object.name.startsWith('/obj/simulatedBeam'));
  if (sky) excluded.push(sky);
  const visibility = excluded.map(object => object.visible);
  excluded.forEach(object => { object.visible = false; });
  scene.overrideMaterial = depthMaterial;
  renderer.setRenderTarget(depth);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  scene.overrideMaterial = null;
  excluded.forEach((object, index) => { object.visible = visibility[index]; });
  depthMaterial.dispose();

  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  const restore: (() => void)[] = [];
  const projected = new Map<MeshPhongMaterial, MeshBasicMaterial>();
  const projectMaterial = (original: MeshPhongMaterial) => {
    const existing = projected.get(original);
    if (existing) return existing;
    const material = new MeshBasicMaterial({ color: original.color, side: original.side });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        photoVP: { value: matrix }, photoImage: { value: texture }, photoDepth: { value: depth.depthTexture },
        photoNear: { value: camera.near }, photoFar: { value: camera.far },
      });
      shader.vertexShader = 'uniform mat4 photoVP; varying vec4 photoClip;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\nphotoClip = photoVP * modelMatrix * vec4(transformed, 1.0);',
      );
      shader.fragmentShader = `
        uniform sampler2D photoImage, photoDepth;
        uniform float photoNear, photoFar;
        varying vec4 photoClip;
        float photoDistance(float z) {
          return photoNear * photoFar / (photoFar + z * (photoNear - photoFar));
        }
        float photoVisible(vec3 coord, vec2 uv, vec2 gradient) {
          float surface = photoDistance(coord.z + dot(uv - coord.xy, gradient));
          float z = texture2D(photoDepth, uv).r;
          float closest = photoDistance(z);
          return z < 1.0 && surface <= closest + 0.05 + surface * 0.002 ? 1.0 : 0.0;
        }
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 coord = photoClip.xyz / photoClip.w * 0.5 + 0.5;
        vec3 dx = dFdx(coord);
        vec3 dy = dFdy(coord);
        float determinant = dx.x * dy.y - dx.y * dy.x;
        if (photoClip.w > 0.0 && all(greaterThanEqual(coord, vec3(0.0))) && all(lessThanEqual(coord, vec3(1.0)))) {
          vec2 size = vec2(textureSize(photoDepth, 0));
          vec2 pixel = coord.xy * size - 0.5;
          vec2 corner = (floor(pixel) + 0.5) / size;
          vec2 weight = fract(pixel);
          vec2 gradient = vec2(0.0);
          if (abs(determinant) > 1e-12) {
            gradient = vec2(dx.z * dy.y - dy.z * dx.y, dy.z * dx.x - dx.z * dy.x) / determinant;
          }
          float a = photoVisible(coord, corner, gradient);
          float b = photoVisible(coord, corner + vec2(1.0, 0.0) / size, gradient);
          float c = photoVisible(coord, corner + vec2(0.0, 1.0) / size, gradient);
          float d = photoVisible(coord, corner + 1.0 / size, gradient);
          float coverage = mix(mix(a, b, weight.x), mix(c, d, weight.x), weight.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(photoImage, coord.xy).rgb, coverage);
        }
      `);
    };
    projected.set(original, material);
    return material;
  };
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const original = object.material;
    if (Array.isArray(original) && original.every(value => value instanceof MeshPhongMaterial)) {
      object.material = original.map(projectMaterial);
    } else if (original instanceof MeshPhongMaterial) {
      object.material = projectMaterial(original);
    } else return;
    restore.push(() => { object.material = original; });
  });
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    restore.forEach(cleanup => cleanup());
    projected.forEach(material => material.dispose());
    texture.dispose();
    depth.dispose();
  };
}

export async function capturePhoto(
  renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, search: PhotoSearch,
  capture: (canvas: HTMLCanvasElement, index: number) => Promise<void>, beam?: RenderData['beam'],
): Promise<void> {
  const image = new Image();
  image.src = './photo';
  await image.decode();
  const overlay = document.createElement('canvas');
  const { width, height } = renderer.domElement;
  const sampleWidth = 240, sampleHeight = Math.max(1, Math.round(sampleWidth * height / width));
  overlay.width = sampleWidth;
  overlay.height = sampleHeight;
  const context = overlay.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not create photo analysis canvas');
  context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
  const observed = photoSkyline(context.getImageData(0, 0, sampleWidth, sampleHeight).data, sampleWidth, sampleHeight);
  const render = skylineRenderer(landmarks(scene), {
    aspect: camera.aspect, fovy: camera.fov, eye: camera.position.y, near: camera.near, far: camera.far,
  }, sampleWidth, sampleHeight);
  const fit = fitPhotoSkyline(observed, sampleHeight, render, search);
  const response = await fetch('./photo-fit', { method: 'POST', body: JSON.stringify(fit) });
  if (!response.ok) throw new Error('Could not save refined photo pose');
  const { forward } = cameraBasis(fit);
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = true;
  camera.position.x = fit.east;
  camera.position.z = -fit.north;
  camera.lookAt(camera.position.clone().add(new Vector3(...forward)));
  camera.updateMatrixWorld();
  const dispose = projectPhoto(renderer, scene, camera, beam?.mask ? cleanedProjection(image, beam.mask) : image);
  try {
    if (beam) {
      await captureTerrainBeam(renderer, scene, camera, beam, dispose, capture);
      return;
    }
    renderer.render(scene, camera);
    await capture(renderer.domElement, 0);
    const { position, target } = movedPhotoCamera(fit, camera.position.y);
    const moved = camera.clone();
    moved.position.set(...position);
    moved.lookAt(...target);
    renderer.render(scene, moved);
    await capture(renderer.domElement, 1);
    renderer.render(scene, camera);
    overlay.width = width * 2;
    overlay.height = height;
    context.drawImage(image, 0, 0, width, height);
    context.drawImage(renderer.domElement, width, 0);
    const draw = (rows: Float64Array, offset: number, color: string) => {
      context.beginPath();
      context.strokeStyle = color;
      context.lineWidth = 3;
      let started = false;
      rows.forEach((row, x) => {
        if (row >= sampleHeight || row < sampleHeight * 0.08) {
          started = false;
          return;
        }
        const u = offset + (x + 0.5) * width / sampleWidth, v = row * height / sampleHeight;
        if (started) context.lineTo(u, v);
        else context.moveTo(u, v);
        started = true;
      });
      context.stroke();
    };
    const predicted = render(fit);
    for (const offset of [0, width]) {
      draw(observed, offset, '#50f6ff');
      draw(predicted, offset, '#ffcd4d');
    }
    await capture(overlay, 2);
  } finally {
    dispose();
  }
}
