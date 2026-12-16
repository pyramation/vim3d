import type { FrameSnapshot } from '@vim3d/core';
import { Vim3DPresentation, Vim3DThreeScene } from '@vim3d/threejs';
import { Color, DefaultLoadingManager, WebGLRenderer } from 'three';

import type { RenderData } from '../src/render-data.js';
import { capturePhoto } from './photo.js';

async function capture(canvas: HTMLCanvasElement, index: number): Promise<void> {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('Could not encode PNG')), 'image/png',
  ));
  const response = await fetch('./capture/' + index, { method: 'POST', body: blob });
  if (!response.ok) throw new Error('Could not save capture ' + (index + 1));
}

export async function capturePngs(): Promise<void> {
  try {
    const { count, camera: path, background, size: [width, height] = [960, 540], photo, beam, ...quality }: RenderData =
      await (await fetch('./render.json')).json();
    const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    const adapter = new Vim3DThreeScene();
    const presentation = new Vim3DPresentation(adapter, renderer, quality);
    if (background) adapter.scene.background = new Color(...background);
    DefaultLoadingManager.setURLModifier(asset => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(asset) ? asset : './assets/' + asset);
    try {
      for (let index = 0; index < count; index++) {
        const source = await fetch('./frames/' + index + '.json');
        if (!source.ok) throw new Error('Could not load frame ' + (index + 1));
        const frame: FrameSnapshot = await source.json();
        let loading: Promise<void> | undefined;
        DefaultLoadingManager.onStart = () => {
          loading = new Promise((resolve, reject) => {
            DefaultLoadingManager.onLoad = resolve;
            DefaultLoadingManager.onError = url => reject(new Error('Failed to load texture ' + url));
          });
        };
        adapter.applyFrameSnapshot(frame);
        await Promise.all([loading, adapter.world.whenEnvironmentReady(), adapter.whenProjectorMediaReady()]);
        const camera = adapter.getCamera(path);
        if (!camera) throw new Error('No render camera found: ' + path);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        if (photo) {
          if (adapter.toneMapping !== undefined) renderer.toneMapping = adapter.toneMapping;
          await capturePhoto(renderer, adapter.scene, camera, photo, capture, beam);
          break;
        }
        presentation.render(camera, frame.ambientOcclusion);
        await capture(renderer.domElement, index);
      }
    } finally {
      presentation.dispose();
      adapter.dispose();
      renderer.dispose();
    }
  } catch (error) {
    await fetch('./error', { method: 'POST', body: String(error) });
  }
}
