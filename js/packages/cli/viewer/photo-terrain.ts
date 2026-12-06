import { type PerspectiveCamera, type Scene, Vector3, type WebGLRenderer } from 'three';

import { retouchPhoto } from '../src/photo-retouch.js';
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
  const left = 90, right = width - 34, top = 106, bottom = height - 82;
  const distance = beam.profile[beam.profile.length - 1].distance;
  const ray = (d: number) => beam.origin[1] + d * Math.tan(beam.angle * Math.PI / 180);
  const maximum = Math.max(ray(distance), ...beam.profile.map(p => p.obstacle));
  const minimum = Math.min(0, ...beam.profile.map(p => p.terrain));
  const x = (metres: number) => left + metres / distance * (right - left);
  const y = (metres: number) => bottom - (metres - minimum) / (maximum - minimum + 10) * (bottom - top);
  context.fillStyle = '#111b2c';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fff';
  context.font = 'bold 26px sans-serif';
  context.fillText('Simulated beam corridor • side elevation', left, 47);
  context.font = '16px sans-serif';
  context.fillText(`Sampled clearance ${beam.clearance.toFixed(2)}°  ·  Rendered centerline ${beam.angle.toFixed(2)}°`, left, 75);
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
  context.fillStyle = '#70d99d';
  context.fillText('Terrain', left, height - 24);
  context.fillStyle = '#d9bf98';
  context.fillText('Mapped roofs', left + 94, height - 24);
  context.fillStyle = '#ff73cb';
  context.fillText('Beam', left + 245, height - 24);
  context.fillStyle = '#b7c2d9';
  context.fillText('Illustrative simulation, not surveyed or cleared for operation.', left + 324, height - 24);
}

export async function captureTerrainBeam(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, beam: Beam, unproject: () => void,
  capture: (canvas: HTMLCanvasElement, index: number) => Promise<void>) {
  const lights = scene.children.filter(object => object.name.startsWith('/obj/simulatedBeam'));
  for (const light of lights) light.visible = false;
  renderer.render(scene, camera);
  await capture(renderer.domElement, 0);
  for (const light of lights) light.visible = true;
  renderer.render(scene, camera);
  await capture(renderer.domElement, 1);
  unproject();
  const midpoint = new Vector3(...beam.origin).lerp(new Vector3(...beam.target), 0.5);
  const wide = camera.clone();
  const distance = beam.profile[beam.profile.length - 1].distance;
  wide.position.copy(midpoint).add(new Vector3(distance * 0.78, distance * 0.6, -distance * 0.24));
  wide.fov = 62;
  wide.far = distance * 4;
  wide.updateProjectionMatrix();
  wide.lookAt(midpoint);
  renderer.render(scene, wide);
  await capture(renderer.domElement, 2);
  const chart = document.createElement('canvas');
  chart.width = 960;
  chart.height = 600;
  drawProfile(chart, beam);
  await capture(chart, 3);
}
