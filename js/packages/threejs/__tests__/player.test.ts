import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileScene, type CompiledScene, type FrameSnapshot } from '@vim3d/core';
import { Camera, PerspectiveCamera, Vector2, Vector3 } from 'three';
import { Vim3DPlayer, type FrameScheduler, Vim3DPresentation } from '../dist/index.js';

function compiled(text: string, frameCount = 4): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 10, frameCount });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test('the haze beam example selects its framing camera without a host override', () => {
  const scene = compiled(readFileSync(join(__dirname, '../../../../docs/examples/haze-beam.vim3d'), 'utf8'));
  const player = new Vim3DPlayer(scene, { renderer: { render: jest.fn() } });
  player.seek(0);
  expect(scene.view?.camera).toBe('/obj/hazeShot');
  expect(player.getSceneCamera()?.name).toBe('/obj/hazeShot');
  player.dispose();
});

function manualClock() {
  let handle = 0;
  const pending = new Map<number, (time: number) => void>();
  const scheduler: FrameScheduler = {
    request: callback => {
      pending.set(++handle, callback);
      return handle;
    },
    cancel: id => { pending.delete(id); },
  };
  return {
    scheduler, pending,
    tick: (time: number) => {
      const scheduled = [...pending.values()];
      pending.clear();
      for (const callback of scheduled) callback(time);
    },
  };
}

test('passes authored AO to presentation and preserves it when redrawing', () => {
  const present = jest.spyOn(Vim3DPresentation.prototype, 'render');
  const player = new Vim3DPlayer(compiled('add cube\nao on\nao radius 1.25\nao strength 0.8'),
    { renderer: { render: jest.fn() } });
  try {
    player.seek(0);
    player.redraw();
    const options = { enabled: true, radius: 1.25, strength: 0.8 };
    expect(present.mock.calls.map(([, ao]) => ao)).toEqual([options, options]);
  } finally {
    player.dispose();
    present.mockRestore();
  }
});

test('renders evaluated frames, adjusts viewport aspect, and preserves snapshot time', () => {
  const snapshots: FrameSnapshot[] = [];
  const renderer = { render: jest.fn(), getSize: (target: Vector2) => target.set(800, 400) };
  const player = new Vim3DPlayer(compiled('add cube\nexpr /obj/geo1/tx "$F + $T"'), {
    renderer, onFrame: frame => snapshots.push(frame), fps: 60,
  });
  expect(player.seek(2)).toEqual({ value: snapshots[0] });
  expect(player.getFrame()).toBe(2);
  expect(snapshots[0].time).toBe(0.2);
  expect(snapshots[0].fps).toBe(10);
  expect(Object.isFrozen(snapshots[0].objects)).toBe(true);
  expect(player.adapter.getObject('/obj/geo1').matrix.elements[12]).toBeCloseTo(2.2);
  expect(renderer.render).toHaveBeenCalledWith(player.adapter.scene, player.adapter.getCamera('/obj/Cam0'));
  expect(player.adapter.getCamera('/obj/Cam0').aspect).toBe(2);
  player.step(-1);
  expect(player.getFrame()).toBe(1);
  player.stop();
  expect(player.getFrame()).toBe(0);
  player.dispose();
  expect(player.adapter.scene.children).toHaveLength(0);
});

test('renders through an authored path camera or a named host override', () => {
  const scene = compiled([
    'begin', '0 0 0', '0 0 -2', '2 0 -2', 'end', 'name Rail', 'add camera', 'name Tour',
    'camera follow Tour Rail "$F / 2" 0 1 0', 'view camera Tour',
  ].join('\n'));
  const renderer = { render: jest.fn() };
  const player = new Vim3DPlayer(scene, { renderer });
  player.seek(0);
  const camera = player.adapter.getCamera('/obj/Tour')!;
  expect(renderer.render).toHaveBeenLastCalledWith(player.adapter.scene, camera);
  expect(camera.position.toArray()).toEqual([0, 1, 0]);
  player.seek(1);
  expect(camera.position.toArray()).toEqual([0, 1, -2]);
  expect(camera.getWorldDirection(new Vector3()).x).toBeCloseTo(1);
  const override = new Vim3DPlayer(scene, { renderer, camera: 'Cam0' });
  override.seek(1);
  expect(renderer.render).toHaveBeenLastCalledWith(override.adapter.scene, override.adapter.getCamera('/obj/Cam0'));
  player.dispose();
  override.dispose();
});

test('render hooks see the final camera projection on both frame draws and camera redraws', () => {
  const calls: string[] = [];
  const renderer = { render: () => calls.push('render'), getSize: (target: Vector2) => target.set(800, 400) };
  const player = new Vim3DPlayer(compiled('add cube'), { renderer });
  const cleanup = jest.fn();
  const unsubscribe = player.addRenderHook({
    beforeRender: () => {
      expect((player.getRenderCamera() as PerspectiveCamera).aspect).toBe(2);
      calls.push('hook');
    },
    dispose: cleanup,
  });
  const dispose = jest.fn();
  player.addRenderHook({ beforeRender: () => {}, dispose });
  player.renderFrame(0);
  player.redraw();
  unsubscribe();
  player.redraw();
  expect(calls).toEqual(['hook', 'render', 'hook', 'render', 'render']);
  player.dispose();
  expect(cleanup).not.toHaveBeenCalled();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test('presents the first frame for a streamed built-in without its static geometry inputs', () => {
  const scene = compileScene({ path: 'memory', text: [
    'node /geo/tiles source:tiles', 'set config {}',
    'node /geo/streamed geo:difference', 'connect /geo/tiles/source /geo/streamed/source',
  ].join('\n') }, {
    contexts: [{ name: 'geo', stage: 'geo', nodeTypes: [],
      augmentNodeTypes: [{ type: 'geo:difference', inputs: [{ name: 'source', type: 'object' }] }] }],
  });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const render = jest.fn();
  const beforeRender = jest.fn();
  const player = new Vim3DPlayer(scene.value, { renderer: { render } });
  player.addRenderHook({ beforeRender });
  const frame = player.renderFrame(0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/streamed', inputs: { source: {} }, outputs: {},
  }));
  expect(beforeRender).toHaveBeenCalledTimes(1);
  expect(render).toHaveBeenCalledTimes(1);
  player.dispose();
});

test('play, pause, seek while playing, fps, looping, and reaching the clip end', () => {
  const clock = manualClock();
  const onFrame = jest.fn();
  const render = jest.fn();
  const player = new Vim3DPlayer(compiled(''), { scheduler: clock.scheduler, renderer: { render }, onFrame });
  player.play();
  player.play();
  expect(clock.pending.size).toBe(1);
  expect(render).toHaveBeenCalledTimes(1);
  clock.tick(0);
  clock.tick(110);
  expect(player.getFrame()).toBe(1);
  player.pause();
  expect(clock.pending.size).toBe(0);
  clock.tick(250);
  expect(player.getFrame()).toBe(1);
  player.seek(2);
  player.setFps(20);
  player.setLoop(true);
  player.play();
  clock.tick(300);
  clock.tick(350);
  expect(player.getFrame()).toBe(3);
  clock.tick(400);
  expect(player.getFrame()).toBe(0);
  player.seek(2);
  clock.tick(450);
  clock.tick(500);
  expect(player.getFrame()).toBe(3);
  player.setLoop(false);
  clock.tick(550);
  expect(clock.pending.size).toBe(0);
  expect(onFrame.mock.calls.map(([snapshot]) => snapshot.frame)).toEqual([0, 1, 2, 3, 0, 2, 3]);
  expect(() => player.setFps(0)).toThrow(RangeError);
  player.dispose();
});

test('reports core failures without drawing and leaves caller-owned objects alone on dispose', () => {
  const clock = manualClock();
  const render = jest.fn();
  const dispose = jest.fn();
  const onDiagnostics = jest.fn();
  const renderer = { render, dispose };
  const camera: Camera = new PerspectiveCamera();
  const player = new Vim3DPlayer(compiled('add cube\nexpr /obj/geo1/tx "1 / (1 - $F)"'), {
    scheduler: clock.scheduler, renderer, camera, onDiagnostics,
  });
  player.play();
  expect(render).toHaveBeenCalledWith(player.adapter.scene, camera);
  clock.tick(0);
  clock.tick(100);
  expect(render).toHaveBeenCalledTimes(1);
  expect(player.getFrame()).toBe(0);
  expect(clock.pending.size).toBe(0);
  expect(onDiagnostics).toHaveBeenCalledWith([expect.objectContaining({ code: 'non-finite' })]);
  expect(player.seek(10)).toEqual({ diagnostics: [expect.objectContaining({ code: 'invalid-frame' })] });
  player.play();
  expect(clock.pending.size).toBe(1);
  player.dispose();
  player.dispose();
  expect(clock.pending.size).toBe(0);
  expect(dispose).not.toHaveBeenCalled();
  expect(() => player.play()).toThrow('disposed');
});
