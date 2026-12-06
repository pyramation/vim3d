import type { FrameSnapshot, Vec3 } from '@vim3d/core';
import { Vim3DThreeScene } from '@vim3d/threejs';
import { Color, DefaultLoadingManager, PCFSoftShadowMap, WebGLRenderer } from 'three';

export async function capturePngs(): Promise<void> {
  try {
    const { frames, camera: path, background }: {
      frames: FrameSnapshot[]; camera: string; background?: Vec3;
    } = await (await fetch('./render.json')).json();
    const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(960, 540);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    const adapter = new Vim3DThreeScene();
    if (background) adapter.scene.background = new Color(...background);
    DefaultLoadingManager.setURLModifier(asset => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(asset) ? asset : './assets/' + asset);
    try {
      for (const [index, frame] of frames.entries()) {
        let loading: Promise<void> | undefined;
        DefaultLoadingManager.onStart = () => {
          loading = new Promise((resolve, reject) => {
            DefaultLoadingManager.onLoad = resolve;
            DefaultLoadingManager.onError = url => reject(new Error('Failed to load texture ' + url));
          });
        };
        adapter.applyFrameSnapshot(frame);
        await loading;
        const camera = adapter.getCamera(path);
        if (!camera) throw new Error('No render camera found: ' + path);
        camera.aspect = 960 / 540;
        camera.updateProjectionMatrix();
        renderer.render(adapter.scene, camera);
        const blob = await new Promise<Blob>((resolve, reject) => renderer.domElement.toBlob(
          value => value ? resolve(value) : reject(new Error('Could not encode PNG')), 'image/png',
        ));
        const response = await fetch('./capture/' + index, { method: 'POST', body: blob });
        if (!response.ok) throw new Error('Could not save capture ' + (index + 1));
      }
    } finally {
      adapter.dispose();
      renderer.dispose();
    }
  } catch (error) {
    await fetch('./error', { method: 'POST', body: String(error) });
  }
}
