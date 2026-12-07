import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { LineSegments, Mesh, ShaderMaterial, Texture, VideoTexture } from 'three';

import { Vim3DThreeScene } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const scene = (kind: string, asset: string) => value(compileScene({ path: 'scene.vim3d', text: [
  'add cube', 'name wall', 'position 0 0 -10',
  'node /img/media img:' + kind, 'set asset ' + asset,
  'node /obj/projector obj:projector', 'set range 18', 'set keystoneY 0.25',
  'expr /obj/projector/brightness "$T + 1"', 'connect /img/media/media /obj/projector/source',
].join('\n') }, { fps: 24 }));

test('updates the frustum and projection without replacing receiver mesh geometry', () => {
  const compiled = scene('image', 'test.png');
  const texture = new Texture();
  const loadTexture = jest.fn(() => texture);
  const adapter = new Vim3DThreeScene({ loadTexture });
  adapter.applyFrameSnapshot(value(evaluateFrame(compiled, 0)));
  const projector = adapter.getObject('/obj/projector');
  const frustum = projector.children[0] as LineSegments;
  const wall = adapter.getObject('/obj/wall') as Mesh;
  const overlay = wall.children[0] as Mesh<never, ShaderMaterial>;
  expect(frustum.geometry.getAttribute('position').count).toBe(16);
  expect(overlay.geometry).toBe(wall.geometry);
  expect(overlay.material.uniforms.media.value).toBe(texture);
  expect(overlay.material.uniforms.keystone.value.toArray()).toEqual([0, 0.25]);
  adapter.applyFrameSnapshot(value(evaluateFrame(compiled, 12)));
  expect(overlay.material.uniforms.brightness.value).toBe(1.5);
  expect(loadTexture).toHaveBeenCalledTimes(1);
  adapter.dispose();
  expect(wall.children).toHaveLength(0);
  expect(projector.parent).toBeNull();
});

test('seeks a VideoTexture in both directions by evaluated scene time', () => {
  const video = {
    readyState: 2, duration: 1, currentTime: 0, seeking: false,
    addEventListener: jest.fn(), removeEventListener: jest.fn(), removeAttribute: jest.fn(), load: jest.fn(),
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: jest.fn(() => video) } });
  const adapter = new Vim3DThreeScene();
  try {
    const compiled = scene('video', 'test.mp4');
    adapter.applyFrameSnapshot(value(evaluateFrame(compiled, 36)));
    const wall = adapter.getObject('/obj/wall');
    const material = (wall.children[0] as Mesh<never, ShaderMaterial>).material;
    expect(material.uniforms.media.value).toBeInstanceOf(VideoTexture);
    expect(video.currentTime).toBe(1);
    adapter.applyFrameSnapshot(value(evaluateFrame(compiled, 6)));
    expect(video.currentTime).toBe(0.25);
  } finally {
    adapter.dispose();
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
  expect(video.removeAttribute).toHaveBeenCalledWith('src');
});
