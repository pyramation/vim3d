import { beamHeight } from '@vim3d/core';
import { DoubleSide, Mesh, MeshDepthMaterial, type Object3D, type PerspectiveCamera, Plane, type Scene, ShaderMaterial, Vector2, Vector3, type WebGLRenderer } from 'three';

import { beamPhotoFar } from '../src/photo-fit.js';
import { retouchPhoto } from '../src/photo-retouch.js';
import { wideBeamFov, wideBeamRetreat, wideBeamView } from '../src/photo-wide.js';
import type { RenderData } from '../src/render-data.js';

type Beam = NonNullable<RenderData['beam']>;

export function cleanedProjection(image: HTMLImageElement, mask: readonly number[]) {
  const plate = document.createElement('canvas');
  const width = 1440, height = Math.round(width * image.naturalHeight / image.naturalWidth);
  plate.width = width;
  plate.height = height;
  const context = plate.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, width, height);
  const plateData = context.getImageData(0, 0, width, height);
  plateData.data.set(retouchPhoto(plateData.data, width, height, mask));
  context.putImageData(plateData, 0, 0);
  return plate;
}

function drawProfile(canvas: HTMLCanvasElement, beam: Beam) {
  const context = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const left = 90, right = width - 66, top = 106, bottom = height - 82;
  const distance = beam.profile[beam.profile.length - 1].distance;
  const ray = (d: number) => beamHeight(beam.origin[1], beam.angle, d);
  const maximum = Math.max(ray(0), ray(distance), ...beam.profile.map(p => p.obstacle));
  const minimum = Math.min(0, ray(0), ray(distance), ...beam.profile.map(p => p.terrain));
  const x = (metres: number) => left + metres / distance * (right - left);
  const y = (metres: number) => bottom - (metres - minimum) / (maximum - minimum + 10) * (bottom - top);
  context.fillStyle = '#111b2c';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fff';
  context.font = 'bold 26px sans-serif';
  context.fillText('Simulated beam corridor • side elevation', left, 47);
  context.font = '16px sans-serif';
  const gapLabel = `${(beam.targetGap / 0.3048).toFixed(0)} ft / ${beam.targetGap.toFixed(1)} m`;
  context.fillText(`Centerline elevation ${beam.angle.toFixed(2)}°  ·  Gap at ${beam.targetLabel ?? 'target'}: ${gapLabel}`, left, 75);
  context.strokeStyle = '#8f9bb0';
  context.beginPath();
  context.moveTo(left, top);
  context.lineTo(left, bottom);
  context.lineTo(right, bottom);
  context.stroke();
  for (let i = 0; i <= 5; i++) {
    const d = distance * i / 5, h = minimum + (maximum - minimum) * i / 5;
    context.fillText((d / 1000).toFixed(1) + ' km', x(d) - 20, bottom + 25);
    context.fillText(h.toFixed(0) + ' m', 18, y(h) + 5);
  }
  const line = (color: string, value: (p: Beam['profile'][number]) => number, width: number) => {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    beam.profile.forEach((p, i) => {
      if (i) context.lineTo(x(p.distance), y(value(p)));
      else context.moveTo(x(p.distance), y(value(p)));
    });
    context.stroke();
  };
  line('#70d99d', p => p.terrain, 3);
  line('#d9bf98', p => p.obstacle, 2);
  line('#ff73cb', p => ray(p.distance), 3);
  const endY = y(ray(distance)), groundY = y(beam.target[1]);
  context.strokeStyle = '#f3f7ff';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(right + 4, endY);
  context.lineTo(right + 15, endY);
  context.lineTo(right + 15, groundY);
  context.lineTo(right + 4, groundY);
  context.stroke();
  context.fillStyle = '#70d99d';
  context.fillText('Terrain', left, height - 24);
  context.fillStyle = '#d9bf98';
  context.fillText('Mapped roofs', left + 94, height - 24);
  context.fillStyle = '#ff73cb';
  context.fillText('Beam', left + 245, height - 24);
  context.fillStyle = '#b7c2d9';
  context.fillText('Illustrative simulation, not surveyed or cleared for operation.', left + 324, height - 24);
}

function annotateBeamView(frame: HTMLCanvasElement, camera: PerspectiveCamera, beam: Beam, wide: boolean): HTMLCanvasElement {
  if (!(wide && (beam.targetLabel || beam.landmark)) && !beam.markers?.length) return frame;
  const annotated = document.createElement('canvas');
  annotated.width = frame.width;
  annotated.height = frame.height;
  const context = annotated.getContext('2d')!;
  context.drawImage(frame, 0, 0);
  if (wide && beam.targetLabel) drawMarker(context, new Vector3(...beam.target).project(camera), beam.targetLabel);
  if (wide && beam.landmark) drawMarker(context, new Vector3(...beam.landmark.position).project(camera), beam.landmark.label);
  const drawn: number[][] = [];
  const markers = [...beam.markers ?? []].sort((a, b) => Number(b.hit) - Number(a.hit));
  for (const { point, hit } of markers) {
    const projected = new Vector3(...point).project(camera);
    if (Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) > 1) continue;
    const x = (1 + projected.x) * frame.width / 2, y = (1 - projected.y) * frame.height / 2;
    if (drawn.some(([px, py]) => Math.hypot(px - x, py - y) < 12)) continue;
    drawn.push([x, y]);
    context.beginPath();
    context.arc(x, y, 6, 0, 2 * Math.PI);
    context.strokeStyle = '#ff6565';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#ff3232';
    if (hit) context.fill();
  }
  if (drawn.length) {
    context.fillStyle = '#111b2c';
    context.fillRect(12, frame.height - 38, 266, 26);
    context.font = '14px sans-serif';
    context.fillStyle = '#fff';
    context.fillText('● Sampled hit     ○ Near miss (<10 m)', 22, frame.height - 20);
  }
  return annotated;
}

function drawMarker(context: CanvasRenderingContext2D, point: Vector3, label: string) {
  if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) return;
  const frame = context.canvas;
  const x = (point.x + 1) * frame.width / 2, y = (1 - point.y) * frame.height / 2;
  context.font = 'bold 22px sans-serif';
  const width = Math.min(context.measureText(label).width + 20, frame.width - 16);
  const left = Math.min(Math.max(8, x - width / 2), frame.width - width - 8);
  const top = Math.max(8, y - 70);
  context.strokeStyle = context.fillStyle = '#f3f7ff';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x, top + 34);
  context.stroke();
  context.beginPath();
  context.arc(x, y, 4, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = '#111b2c';
  context.fillRect(left, top, width, 34);
  context.fillStyle = '#f3f7ff';
  context.fillText(label, left + 10, top + 25, width - 20);
}

function beamEndpoints(light: Object3D): { center: Vector3; radius: number }[] {
  if (!(light instanceof Mesh) || !(light.material instanceof ShaderMaterial)) return [];
  const { beamLength, startRadius, endRadius } = light.material.uniforms;
  if (!beamLength || !startRadius || !endRadius) return [];
  return [
    { center: light.localToWorld(new Vector3()), radius: startRadius.value },
    { center: light.localToWorld(new Vector3(0, 0, -beamLength.value)), radius: endRadius.value },
  ];
}

export async function captureTerrainBeam(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, beam: Beam, unproject: () => void,
  capture: (canvas: HTMLCanvasElement, index: number) => Promise<void>) {
  const lights = scene.children.filter(object => object.name.startsWith('/obj/simulatedBeam'));
  const beamCamera = camera.clone();
  beamCamera.far = beamPhotoFar(camera.far, lights.flatMap(beamEndpoints).map(({ center, radius }) => ({
    depth: -center.applyMatrix4(camera.matrixWorldInverse).z, radius,
  })));
  beamCamera.updateProjectionMatrix();
  const normal = camera.getWorldDirection(new Vector3()).negate();
  const limit = new Plane().setFromNormalAndCoplanarPoint(normal, camera.getWorldPosition(new Vector3()).addScaledVector(normal, -camera.far));
  const planes = renderer.clippingPlanes;
  const visibility = lights.map(light => light.visible);
  const background = scene.background;
  const autoClear = renderer.autoClear;
  const cameraLayers = beamCamera.layers.mask;
  const lightLayers = lights.map(light => light.layers.mask);
  const terrain = scene.getObjectByName('/obj/ground');
  const terrainLayers: { object: Object3D; mask: number }[] = [];
  const override = scene.overrideMaterial;
  const depthOnly = new MeshDepthMaterial({ colorWrite: false, side: DoubleSide });
  try {
    for (const light of lights) light.visible = false;
    renderer.clippingPlanes = [...planes, limit];
    renderer.render(scene, beamCamera);
    await capture(renderer.domElement, 0);
    renderer.clippingPlanes = planes;
    scene.background = null;
    renderer.autoClear = false;
    beamCamera.layers.set(31);
    terrain?.traverse(object => {
      terrainLayers.push({ object, mask: object.layers.mask });
      object.layers.set(31);
    });
    if (terrainLayers.length) {
      scene.overrideMaterial = depthOnly;
      renderer.render(scene, beamCamera);
      scene.overrideMaterial = override;
      terrainLayers.forEach(({ object, mask }) => { object.layers.mask = mask; });
    }
    lights.forEach((light, index) => {
      light.visible = visibility[index];
      light.layers.set(31);
    });
    renderer.render(scene, beamCamera);
  } finally {
    renderer.clippingPlanes = planes;
    scene.background = background;
    scene.overrideMaterial = override;
    depthOnly.dispose();
    terrainLayers.forEach(({ object, mask }) => { object.layers.mask = mask; });
    renderer.autoClear = autoClear;
    beamCamera.layers.mask = cameraLayers;
    lights.forEach((light, index) => {
      light.visible = visibility[index];
      light.layers.mask = lightLayers[index];
    });
  }
  await capture(annotateBeamView(renderer.domElement, beamCamera, beam, false), 1);
  unproject();
  const wide = camera.clone();
  const distance = beam.profile[beam.profile.length - 1].distance;
  const { position, focus } = wideBeamView(beam.origin, beam.target);
  wide.position.set(...position);
  wide.far = distance * 4;
  wide.lookAt(...focus);
  wide.updateMatrixWorld();
  const restore = lights.flatMap(light => {
    if (!(light instanceof Mesh) || !(light.material instanceof ShaderMaterial)) return [];
    const { startRadius, endRadius, intensity } = light.material.uniforms;
    if (!startRadius || !endRadius || !intensity) return [];
    const original = [startRadius.value, endRadius.value, intensity.value];
    startRadius.value = Math.max(startRadius.value, distance * 0.0011);
    endRadius.value = Math.max(endRadius.value, distance * 0.0018);
    intensity.value = Math.max(intensity.value, 0.34);
    return [() => { [startRadius.value, endRadius.value, intensity.value] = original; }];
  });
  const size = renderer.getSize(new Vector2());
  const width = Math.round(Math.max(size.x, size.y) * 1.5);
  const height = Math.round(Math.min(size.x, size.y) * 1.5);
  wide.aspect = width / height;
  const bounds = lights.flatMap(beamEndpoints);
  bounds.push({ center: new Vector3(...beam.target), radius: 0 });
  if (beam.landmark) bounds.push({ center: new Vector3(...beam.landmark.position), radius: 0 });
  const inCamera = () => bounds.map(({ center, radius }) => ({
    position: center.clone().applyMatrix4(wide.matrixWorldInverse).toArray(), radius,
  }));
  const retreat = wideBeamRetreat(distance, inCamera());
  if (retreat > 0) {
    wide.translateZ(retreat);
    wide.updateMatrixWorld();
  }
  const cameraBounds = inCamera();
  wide.fov = wideBeamFov(wide.aspect, cameraBounds);
  wide.far = beamPhotoFar(wide.far, cameraBounds.map(({ position, radius }) => ({ depth: -position[2], radius })));
  wide.updateProjectionMatrix();
  try {
    renderer.setSize(width, height);
    renderer.render(scene, wide);
    await capture(annotateBeamView(renderer.domElement, wide, beam, true), 2);
  } finally {
    restore.forEach(reset => reset());
    renderer.setSize(size.x, size.y);
  }
  const chart = document.createElement('canvas');
  chart.width = 960;
  chart.height = 600;
  drawProfile(chart, beam);
  await capture(chart, 3);
}
