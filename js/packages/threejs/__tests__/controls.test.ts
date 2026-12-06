/** @jest-environment jsdom */
import { TextDecoder, TextEncoder } from 'node:util';

import type { CompiledScene } from '@vim3d/core';
import { type Camera, PerspectiveCamera, type Scene, Vector3 } from 'three';

import type { FrameScheduler, ViewControlsOptions } from '../dist/index.js';

Object.assign(globalThis, { TextDecoder, TextEncoder });
const { compileScene } = require('@vim3d/core') as typeof import('@vim3d/core');
const { Vim3DPlayer, Vim3DViewControls } = require('../dist/index.js') as typeof import('../dist/index.js');

function compiled(text: string): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 10, frameCount: 4 });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const SCENE = 'add cube\nadd cube\nexpr /obj/geo2/tx "6"\nexpr /obj/geo2/tz "$F"\n'
  + 'add camera\nname shot\nexpr /obj/shot/tx "3"\nexpr /obj/shot/tz "20"\nview camera shot\n';

function setup(options: Omit<ViewControlsOptions, 'scheduler'> = {}) {
  const scene = compiled(SCENE);
  const cameras: Camera[] = [];
  const renderer = {
    render: jest.fn((_scene: Scene, camera: Camera) => { cameras.push(camera); }),
    getSize: (size: { set(x: number, y: number): unknown }) => size.set(800, 400),
  };
  const pending = new Map<number, (time: number) => void>();
  let handle = 0;
  const scheduler: FrameScheduler = {
    request: callback => { pending.set(++handle, callback); return handle; },
    cancel: id => { pending.delete(id); },
  };
  const player = new Vim3DPlayer(scene, { renderer, camera: scene.view?.camera });
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientHeight', { value: 400 });
  document.body.append(canvas);
  const controls = new Vim3DViewControls(player, canvas, { scheduler, preset: 'game', ...options });
  player.renderFrame(0);
  const sceneCamera = player.adapter.getCamera('/obj/shot');
  const view = () => {
    const camera = cameras.at(-1) as PerspectiveCamera;
    return { camera, position: camera.position.clone(), direction: camera.getWorldDirection(new Vector3()) };
  };
  const pointer = (type: string, x: number, y: number, init: MouseEventInit = {}) =>
    canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...init }));
  const drag = (dx: number, dy: number, init: MouseEventInit = {}) => {
    pointer('pointerdown', 100, 100, init);
    pointer('pointermove', 100 + dx, 100 + dy, init);
    pointer('pointerup', 100 + dx, 100 + dy, init);
  };
  const key = (type: 'keydown' | 'keyup', code: string, target: EventTarget = canvas) => {
    const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  const tick = (time: number) => {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(time);
  };
  return { player, canvas, controls, renderer, sceneCamera, view, drag, key, tick, pending };
}

afterEach(() => { document.body.replaceChildren(); });

test('left drag orbits around the focus point without moving the scene camera, and playback keeps the view', () => {
  const { player, controls, sceneCamera, view, drag } = setup();
  const before = view();
  expect(before.camera).toBe(sceneCamera);
  const authored = sceneCamera.matrixWorld.clone();

  drag(100, 0);
  const after = view();
  const target = controls.getTarget();
  expect(after.camera).not.toBe(sceneCamera);
  expect(after.position.distanceTo(target)).toBeCloseTo(before.position.distanceTo(target));
  expect(after.position.distanceTo(before.position)).toBeGreaterThan(1);
  expect(after.direction.dot(target.clone().sub(after.position).normalize())).toBeCloseTo(1);

  player.renderFrame(2);
  expect(view().camera).toBe(after.camera);
  expect(view().position.toArray()).toEqual(after.position.toArray());
  expect(sceneCamera.matrixWorld.equals(authored)).toBe(true);

  controls.reset();
  expect(view().camera).toBe(sceneCamera);
});

test('right drag and Shift+drag pan the camera and its focus point without turning', () => {
  for (const init of [{ button: 2 }, { button: 0, shiftKey: true }]) {
    const { controls, view, drag } = setup();
    const before = view();
    drag(50, 0, init);
    const after = view();
    expect(after.direction.toArray().map(n => +n.toFixed(6))).toEqual(before.direction.toArray().map(n => +n.toFixed(6)));
    const moved = after.position.clone().sub(before.position);
    expect(moved.length()).toBeGreaterThan(0.1);
    expect(moved.dot(before.direction)).toBeCloseTo(0);
    expect(controls.getTarget().sub(after.position).dot(after.direction)).toBeGreaterThan(0);
  }
});

test('the wheel zooms toward and away from the focus point', () => {
  const { controls, canvas, view } = setup();
  const start = view().position.distanceTo(new Vector3(3, 0, 0));
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  const closer = view().position.distanceTo(controls.getTarget());
  expect(closer).toBeLessThan(start);
  const event = new WheelEvent('wheel', { deltaY: 200, cancelable: true });
  canvas.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(view().position.distanceTo(controls.getTarget())).toBeGreaterThan(closer);
});

test('Option-drag orbits, Option-Shift-drag pans and Option-Cmd-drag zooms', () => {
  const orbit = setup();
  const start = orbit.view();
  orbit.drag(100, 0, { altKey: true });
  expect(orbit.view().direction.dot(start.direction)).toBeLessThan(0.99);
  expect(orbit.view().position.distanceTo(orbit.controls.getTarget()))
    .toBeCloseTo(start.position.distanceTo(orbit.controls.getTarget()));

  const pan = setup();
  pan.drag(50, 0, { altKey: true, shiftKey: true });
  expect(pan.view().direction.dot(start.direction)).toBeCloseTo(1);
  expect(pan.view().position.clone().sub(start.position).dot(start.direction)).toBeCloseTo(0);
  expect(pan.view().position.distanceTo(start.position)).toBeGreaterThan(0.1);

  const zoom = setup();
  zoom.drag(0, -60, { altKey: true, metaKey: true });
  expect(zoom.view().direction.dot(start.direction)).toBeCloseTo(1);
  expect(zoom.view().position.distanceTo(zoom.controls.getTarget()))
    .toBeLessThan(start.position.distanceTo(zoom.controls.getTarget()));
});

test('R returns to the scene camera', () => {
  const { sceneCamera, view, drag, key } = setup();
  drag(100, 0);
  expect(view().camera).not.toBe(sceneCamera);
  expect(key('keydown', 'KeyR').defaultPrevented).toBe(true);
  expect(view().camera).toBe(sceneCamera);
});

test('rebinding keys and drags replaces the defaults, and [] unbinds', () => {
  const { sceneCamera, view, drag, key, tick } = setup({
    bindings: { keys: { forward: ['ArrowUp'], frame: [] }, drag: { orbit: [{ button: 2 }], pan: [] } },
  });
  expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
  expect(key('keydown', 'KeyF').defaultPrevented).toBe(false);
  drag(50, 0, { button: 0, shiftKey: true });
  expect(view().camera).toBe(sceneCamera);
  const start = view();
  drag(100, 0, { button: 2 });
  expect(view().direction.dot(start.direction)).toBeLessThan(0.99);
  const turned = view();
  expect(key('keydown', 'ArrowUp').defaultPrevented).toBe(true);
  tick(0);
  tick(100);
  expect(view().position.clone().sub(turned.position).normalize().dot(turned.direction)).toBeCloseTo(1);
});

test('W/A/S/D fly and Q/E go down and up while held, and stop on release', () => {
  const { view, key, tick, pending } = setup();
  const start = view();
  expect(key('keydown', 'KeyW').defaultPrevented).toBe(true);
  tick(0);
  tick(100);
  const forward = view().position.clone().sub(start.position);
  expect(forward.normalize().dot(start.direction)).toBeCloseTo(1);

  key('keyup', 'KeyW');
  tick(200);
  expect(pending.size).toBe(0);
  const stopped = view().position.clone();
  key('keydown', 'KeyD');
  tick(300);
  tick(400);
  const right = view().position.clone().sub(stopped);
  expect(right.dot(start.direction)).toBeCloseTo(0);
  expect(right.length()).toBeGreaterThan(0);

  key('keyup', 'KeyD');
  const level = view().position.clone();
  key('keydown', 'KeyE');
  tick(500);
  tick(600);
  expect(view().position.y).toBeGreaterThan(level.y);
  key('keyup', 'KeyE');
  key('keydown', 'KeyQ');
  for (const time of [700, 800, 900, 1000]) tick(time);
  expect(view().position.y).toBeLessThan(level.y);
});

test('F frames every visible object', () => {
  const { player, view, key } = setup();
  key('keydown', 'KeyF');
  const { camera } = view();
  camera.updateMatrixWorld();
  const box = player.adapter.bounds();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const ndc = new Vector3(x, y, z).project(camera);
    expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(ndc.z)).toBeLessThanOrEqual(1);
  }
});

test('orbiting a camera aimed down with lookat keeps the horizon level', () => {
  const lines = compiled('add cube\nadd camera\nname shot\nposition 60 580 330\ncamera lookat 10 0 10\nview camera shot\n');
  const renderer = { render: jest.fn(), getSize: (size: { set(x: number, y: number): unknown }) => size.set(800, 400) };
  const player = new Vim3DPlayer(lines, { renderer, camera: '/obj/shot' });
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientHeight', { value: 400 });
  document.body.append(canvas);
  const controls = new Vim3DViewControls(player, canvas);
  player.renderFrame(0);
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 300], ['pointerup', 300]] as const) {
    canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100 }));
  }
  controls.camera.updateMatrixWorld();
  expect(new Vector3().setFromMatrixColumn(controls.camera.matrixWorld, 0).y).toBeCloseTo(0);
  controls.dispose();
});

test('a rolled scene camera is levelled on takeover, so a restored view matches the live one', () => {
  const lines = compiled('add cube\nadd camera\nname shot\nexpr /obj/shot/tz "20"\nexpr /obj/shot/rz "30"\nview camera shot\n');
  const renderer = { render: jest.fn(), getSize: (size: { set(x: number, y: number): unknown }) => size.set(800, 400) };
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientHeight', { value: 400 });
  document.body.append(canvas);
  const player = new Vim3DPlayer(lines, { renderer, camera: '/obj/shot' });
  const controls = new Vim3DViewControls(player, canvas);
  player.renderFrame(0);
  canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));
  controls.camera.updateMatrixWorld();
  expect(new Vector3().setFromMatrixColumn(controls.camera.matrixWorld, 0).y).toBeCloseTo(0);
  const view = controls.getView()!;
  const live = controls.camera.quaternion.clone();
  controls.dispose();
  const next = new Vim3DPlayer(lines, { renderer, camera: '/obj/shot' });
  const restored = new Vim3DViewControls(next, canvas);
  next.renderFrame(0);
  restored.setView(view);
  expect(restored.camera.quaternion.angleTo(live)).toBeCloseTo(0);
  restored.dispose();
});

test('a custom binding wins over a default that uses the same key or drag', () => {
  const { view, drag, key, tick } = setup({
    bindings: { keys: { forward: ['KeyS'] }, drag: { pan: [{ button: 0 }] } },
  });
  const start = view();
  drag(50, 0);
  expect(view().direction.dot(start.direction)).toBeCloseTo(1);
  expect(view().position.distanceTo(start.position)).toBeGreaterThan(0.1);
  const panned = view();
  key('keydown', 'KeyS');
  tick(0);
  tick(100);
  expect(view().position.clone().sub(panned.position).dot(panned.direction)).toBeGreaterThan(0);
});

test('a disabled group never takes a key from an enabled one', () => {
  const { sceneCamera, view, key } = setup({ fly: false, bindings: { keys: { forward: ['KeyF'] } } });
  expect(key('keydown', 'KeyF').defaultPrevented).toBe(true);
  expect(view().camera).not.toBe(sceneCamera);
});

test('F ignores the sky dome when framing a model far from the origin', () => {
  const lines = compiled('world sky on\nadd cube\nname far\nposition 500 0 0\nadd camera\nname shot\nexpr /obj/shot/tz "20"\nview camera shot\n');
  const renderer = { render: jest.fn(), getSize: (size: { set(x: number, y: number): unknown }) => size.set(800, 400) };
  const player = new Vim3DPlayer(lines, { renderer, camera: '/obj/shot' });
  const controls = new Vim3DViewControls(player, document.createElement('canvas'));
  player.renderFrame(0);
  controls.frameScene();
  expect(controls.getTarget().x).toBeGreaterThan(490);
  expect(controls.camera.position.distanceTo(controls.getTarget())).toBeLessThan(100);
});

test('F frames line-only scenes, moves the near plane in for small ones, and getView keeps the planes', () => {
  const lines = compiled('add circle\nname ring\nadd camera\nname far\nexpr /obj/far/tz "50"\nview camera far\n');
  const renderer = { render: jest.fn(), getSize: (size: { set(x: number, y: number): unknown }) => size.set(800, 400) };
  const player = new Vim3DPlayer(lines, { renderer, camera: '/obj/far' });
  const canvas = document.createElement('canvas');
  const controls = new Vim3DViewControls(player, canvas);
  player.renderFrame(0);
  player.adapter.getCamera('/obj/far').near = 45;
  controls.frameScene();
  const distance = controls.camera.position.distanceTo(controls.getTarget());
  expect(distance).toBeLessThan(45);
  expect(controls.camera.near).toBeLessThan(distance / 2);
  const saved = controls.getView()!;
  const replacement = new Vim3DPlayer(lines, { renderer, camera: '/obj/far' });
  replacement.renderFrame(0);
  const next = new Vim3DViewControls(replacement, canvas);
  next.setView(saved);
  expect([next.camera.near, next.camera.far]).toEqual([saved.near, saved.far]);
});

test('leaves playback keys, typing and disabled gestures alone, and dispose removes every binding', () => {
  const { canvas, sceneCamera, view, drag, key, controls } = setup({ orbit: false, frame: false });
  expect(key('keydown', 'Space').defaultPrevented).toBe(false);
  expect(key('keydown', 'ArrowRight').defaultPrevented).toBe(false);
  expect(key('keydown', 'KeyF').defaultPrevented).toBe(false);
  drag(100, 0);
  expect(view().camera).toBe(sceneCamera);

  const input = document.createElement('input');
  canvas.append(input);
  expect(key('keydown', 'KeyW', input).defaultPrevented).toBe(false);

  controls.dispose();
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  drag(50, 0, { button: 2 });
  expect(view().camera).toBe(sceneCamera);
});

test('restores a saved view after the player is replaced', () => {
  const first = setup();
  first.drag(80, 30);
  const saved = first.controls.getView()!;
  const second = setup();
  second.controls.setView(saved);
  expect(second.view().position.toArray()).toEqual(first.view().position.toArray());
  expect(second.controls.getTarget().toArray()).toEqual(first.controls.getTarget().toArray());
});
