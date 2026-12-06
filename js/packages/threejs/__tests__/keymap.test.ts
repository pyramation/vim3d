/** @jest-environment jsdom */
import { TextDecoder, TextEncoder } from 'node:util';

import type { CompiledScene } from '@vim3d/core';
import type { Camera, PerspectiveCamera, Scene } from 'three';

import type { FrameScheduler, ViewControlsOptions, Vim3DEditRequest } from '../dist/index.js';

Object.assign(globalThis, { TextDecoder, TextEncoder });
const { compileScene } = require('@vim3d/core') as typeof import('@vim3d/core');
const { mountVim3DOverlay, Vim3DCommandPalette, Vim3DPlayer, Vim3DViewControls, VI_KEYMAP, VIM3D_COMMANDS } =
  require('../dist/index.js') as typeof import('../dist/index.js');

function compiled(text: string): CompiledScene {
  const result = compileScene({ path: 'memory', text }, { fps: 10, frameCount: 4 });
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const SCENE = 'add cube\nadd cube\nexpr /obj/geo2/tx "6"\n'
  + 'add camera\nname shot\nexpr /obj/shot/tz "20"\nview camera shot\n';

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
  Object.defineProperty(canvas, 'clientWidth', { value: 800 });
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 } as DOMRect);
  document.body.append(canvas);
  const controls = new Vim3DViewControls(player, canvas, { scheduler, ...options });
  player.renderFrame(0);
  const camera = () => cameras.at(-1) as PerspectiveCamera;
  const key = (key: string, code = '', init: KeyboardEventInit = {}, type = 'keydown') => {
    const event = new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, ...init });
    canvas.dispatchEvent(event);
    return event;
  };
  const pointer = (type: string, x: number, y: number, init: MouseEventInit = {}) =>
    canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...init }));
  const tick = (time: number) => {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(time);
  };
  return { player, canvas, controls, camera, key, pointer, tick };
}

afterEach(() => { document.body.replaceChildren(); localStorage.clear(); });

test('the native command table is exported, and vi is the default keymap', () => {
  expect(VIM3D_COMMANDS.find(row => row.name === 'm')).toMatchObject({ aliases: ['translate', 'mv'], edits: true });
  const { controls } = setup();
  expect(controls.preset).toBe('vi');
  expect(controls.keymap).toEqual(VI_KEYMAP);
});

test('vi keys toggle viewer-only display and leave WASD to fly mode', () => {
  const { controls, key, camera, tick } = setup();
  const displays: unknown[] = [];
  controls.on('display', ({ display }) => displays.push(display));
  expect(key('w', 'KeyW').defaultPrevented).toBe(true);
  expect(controls.display.state.wireframe).toBe(true);
  expect(displays).toHaveLength(1);
  key('0', 'Digit0');
  expect(controls.display.state.wireframe).toBe(false);
  expect(controls.mode).toBe('normal');
  key('w', 'KeyW', { repeat: true });
  expect(controls.display.state.wireframe).toBe(false);

  const modes: string[] = [];
  controls.on('mode', ({ mode }) => modes.push(mode));
  key('g', 'KeyG');
  expect(controls.mode).toBe('fly');
  const before = camera().position.clone();
  key('w', 'KeyW');
  tick(0);
  tick(100);
  expect(camera().position.distanceTo(before)).toBeGreaterThan(0);
  expect(controls.display.state.wireframe).toBe(false);
  key('Escape', 'Escape');
  expect(modes).toEqual(['fly', 'normal']);
});

test('disabled controls, Ctrl chords and editing keys without a host are left alone', () => {
  const { controls, key } = setup({ enabled: false });
  expect(key('w', 'KeyW').defaultPrevented).toBe(false);
  controls.setEnabled(true);
  expect(key('w', 'KeyW', { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(key('m', 'KeyM').defaultPrevented).toBe(false);
  expect(controls.mode).toBe('normal');
  expect(controls.menuItems('/obj/geo1').find(item => item.id === 'edit.move')?.enabled).toBe(false);
});

test('j/k select objects, m enters move mode and arrows ask the host to nudge', async () => {
  const edits: Vim3DEditRequest[] = [];
  const { controls, key } = setup({ onEdit: request => { edits.push(request); return { ok: request.action !== 'undo', error: 'nothing to undo' }; } });
  const selections: (string | undefined)[] = [];
  controls.on('selection', ({ path }) => selections.push(path));
  key('k', 'KeyK');
  key('k', 'KeyK');
  key('j', 'KeyJ');
  key('k', 'KeyK', { repeat: true });
  expect(selections).toEqual(['/obj/geo1', '/obj/geo2', '/obj/geo1', '/obj/geo2']);
  key('j', 'KeyJ');
  key('m', 'KeyM');
  expect(controls.mode).toBe('move');
  key('ArrowRight', 'ArrowRight');
  expect(edits).toEqual([{ action: 'move', path: '/obj/geo1' },
    { action: 'nudge', mode: 'move', path: '/obj/geo1', delta: [1, 0, 0] }]);
  const messages: string[] = [];
  controls.on('message', ({ text }) => messages.push(text));
  key('Escape', 'Escape');
  key('u', 'KeyU');
  expect(messages).toEqual(['nothing to undo']);
  expect(controls.mode).toBe('normal');
});

test('a right click opens the object menu; a right drag looks around and returns to normal', () => {
  const { controls, pointer, camera } = setup();
  const menus: unknown[] = [];
  controls.on('menu', menu => menus.push(menu));
  controls.pick = () => '/obj/geo1';
  pointer('pointerdown', 400, 200, { button: 2 });
  pointer('pointerup', 401, 200, { button: 2 });
  expect(menus).toEqual([{ path: '/obj/geo1', clientX: 401, clientY: 200 }]);
  expect(controls.getSelection()).toBe('/obj/geo1');

  pointer('pointerdown', 400, 200, { button: 2 });
  const direction = camera().getWorldDirection(camera().position.clone());
  pointer('pointermove', 480, 200, { button: 2 });
  pointer('pointerup', 480, 200, { button: 2 });
  expect(camera().getWorldDirection(camera().position.clone()).angleTo(direction)).toBeGreaterThan(0.1);
  expect(menus).toHaveLength(1);
  expect(controls.mode).toBe('normal');
});

test('viewer state round-trips through get/set', () => {
  const { controls, key } = setup();
  key('2', 'Digit2');
  key('a', 'KeyA');
  controls.select('/obj/geo2');
  const state = controls.getViewerState();
  expect(state.view?.position[1]).toBeGreaterThan(0);
  const other = setup();
  other.controls.setViewerState(JSON.parse(JSON.stringify(state)));
  expect(other.controls.getViewerState()).toEqual(state);
});

test('the palette filters, completes, runs viewer commands and keeps history', async () => {
  const { controls } = setup();
  const palette = new Vim3DCommandPalette({ controls });
  expect(palette.filter('disp')[0].name).toBe('display');
  expect(palette.complete('disp')).toBe('display ');
  expect(palette.complete('display wire')).toBe('display wireframe ');
  expect(palette.suggestions('s ')).toEqual(['Cam0', 'geo1', 'geo2', 'shot']);
  expect(palette.filter('add')[0]).toMatchObject({ enabled: false });
  expect(await palette.run('display wireframe')).toEqual({ ok: true });
  expect(controls.display.state.wireframe).toBe(true);
  expect(await palette.run('s geo2')).toEqual({ ok: true });
  expect(controls.getSelection()).toBe('/obj/geo2');
  expect((await palette.run('pinfo')).output?.[0]).toBe('name      /obj/geo2');
  expect(await palette.run('add cube')).toMatchObject({ ok: false });
  expect(palette.recall(1)).toBe('add cube');
  expect(new Vim3DCommandPalette({ controls }).history).toEqual(['display wireframe', 's geo2', 'pinfo', 'add cube']);
});

test('modeling commands go to the edit hook with the selection', async () => {
  const { controls } = setup();
  const edit = jest.fn(() => ({ ok: false, error: 'no such parent' }));
  const palette = new Vim3DCommandPalette({ controls, edit, history: null });
  controls.select('/obj/geo1');
  expect(await palette.run(':m 1 2 3')).toEqual({ ok: false, error: 'no such parent' });
  expect(edit).toHaveBeenCalledWith('m 1 2 3', '/obj/geo1');
});

test('the overlay opens the palette on :, runs Enter, and disposes cleanly', async () => {
  const { controls, key, canvas } = setup();
  const palette = new Vim3DCommandPalette({ controls, history: null });
  const host = canvas.parentElement!;
  const overlay = mountVim3DOverlay(host, controls, palette);
  key(':', 'Semicolon', { shiftKey: true });
  const input = host.querySelector('.vim3d-palette input') as HTMLInputElement;
  expect(controls.mode).toBe('command');
  expect(input.closest('.vim3d-palette')?.hasAttribute('hidden')).toBe(false);
  input.value = 'display axis';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await Promise.resolve();
  expect(controls.display.state.axis).toBe(true);
  expect(controls.mode).toBe('normal');
  key('?', 'Slash', { shiftKey: true });
  expect(host.querySelector('.vim3d-panel')?.textContent).toContain('command palette');
  overlay.dispose();
  expect(host.querySelector('.vim3d-overlay')).toBeNull();
});
