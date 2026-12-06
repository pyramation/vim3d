/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TextDecoder, TextEncoder } from 'node:util';

import type { ExtensionContextDefinition, FrameSnapshot } from '@vim3d/core';
import { act, createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Color, PerspectiveCamera, type Scene, type Vector2 } from 'three';

import type { Vim3DViewerHandle, Vim3DViewerProps } from '../dist/index.js';

Object.assign(globalThis, { TextDecoder, TextEncoder });
const { Vim3DPlayer } = require('@vim3d/threejs') as typeof import('@vim3d/threejs');
const { compileScene, toStorageGraph } = require('@vim3d/core') as typeof import('@vim3d/core');
const { Vim3DViewer, blockDefinitions, blockRegistry, createBlockRegistry } = require('../dist/index.js') as typeof import('../dist/index.js');

const fixtures = join(__dirname, '../../../../conformance/v2');
const source = (name: string) => ({
  path: name + '.vim3d',
  text: readFileSync(join(fixtures, 'cases', name + '.vim3d'), 'utf8'),
});
const readFile = (file: string) => readFileSync(join(fixtures, 'cases', file), 'utf8');
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.restoreAllMocks();
});

function harness() {
  const rootRef = createRef<Vim3DViewerHandle>();
  let width = 0, height = 0;
  const renderer = {
    render: jest.fn((_scene: Scene, _camera: PerspectiveCamera) => {}),
    setSize: jest.fn((w: number, h: number) => { width = w; height = h; }),
    getSize: (size: Vector2) => size.set(width, height),
    setPixelRatio: jest.fn(),
    dispose: jest.fn(),
  };
  const createRenderer = jest.fn(() => renderer);
  const render = (props: Vim3DViewerProps) => {
    act(() => root.render(createElement(Vim3DViewer, { ref: rootRef, createRenderer, ...props })));
  };
  return { rootRef, renderer, createRenderer, render };
}

function clock() {
  const scheduled = new Map<number, FrameRequestCallback>();
  let handle = 0;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    scheduled.set(++handle, callback);
    return handle;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { scheduled.delete(id); });
  return {
    scheduled,
    tick(time: number) {
      const pending = [...scheduled.values()];
      scheduled.clear();
      act(() => { for (const callback of pending) callback(time); });
    },
  };
}

test.each(['vim3d:Scene', 'scene:*'] as const)('draws a stored scene and seeks on a frame prop change via %s', type => {
  const compiled = compileScene({
    path: 'slider.vim3d', text: 'add cube\nname slider\nexpr /obj/slider/tx "$F"',
  }, { frameCount: 4 });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const graph = toStorageGraph(compiled.value);
  const data = type === 'vim3d:Scene' ? { scene: graph } : { definition: { graph } };
  const draw = jest.fn((scene: Scene) => scene.getObjectByName('/obj/slider')?.matrixWorld.elements[12]);
  const renderer = { render: draw, setSize: jest.fn(), dispose: jest.fn() };
  const createRenderer = jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => renderer);
  const SceneBlock = blockRegistry[type];

  expect(blockDefinitions[0]).toMatchObject({ context: 'web', category: 'vim3d', name: 'Scene' });
  act(() => root.render(createElement(SceneBlock, { props: { ...data, playing: false, frame: 1, width: '100%' } })));
  expect(draw.mock.results.at(-1)?.value).toBe(1);
  expect(host.querySelector('canvas').parentElement.style.width).toBe('100%');
  act(() => root.render(createElement(SceneBlock, { props: { ...data, playing: false, frame: 3 } })));
  expect(draw.mock.results.at(-1)?.value).toBe(3);
  expect(createRenderer).toHaveBeenCalledTimes(1);
});

test('renders an authored scene with extension contexts supplied by the host', () => {
  const evaluate = jest.fn(() => ({ value: 3 }));
  const contexts: ExtensionContextDefinition[] = [{
    name: 'rig', stage: 'evaluate',
    nodeTypes: [{ type: 'fixture:driver', props: [], inputs: [], outputs: [{ name: 'value', type: 'number' }], evaluate }],
  }];
  const compiled = compileScene({
    path: 'rig.vim3d', text: 'add cube\nnode /rig/driver fixture:driver',
  }, { contexts });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const props = { definition: { graph: toStorageGraph(compiled.value) }, playing: false };
  const draw = jest.fn();
  jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => ({
    render: draw, setSize: jest.fn(), dispose: jest.fn(),
  }));

  act(() => root.render(createElement(blockRegistry['scene:*'], { props })));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Missing host context /rig');
  act(() => root.render(createElement(createBlockRegistry({ contexts })['scene:*'], { props })));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(evaluate).toHaveBeenCalled();
  expect(draw).toHaveBeenCalledTimes(1);
});

test('renders a Scene block through its authored camera and background', () => {
  const compiled = compileScene({
    path: 'view.vim3d', text: 'add cube\nadd camera\nname closeup\nposition 0 0 9\nview camera closeup\nview bgcolor 0.1 0.2 0.3',
  });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const draw = jest.fn((_scene: Scene, _camera: PerspectiveCamera) => {});
  jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => ({
    render: draw, setSize: jest.fn(), dispose: jest.fn(),
  }));
  const { camera, backgroundColor } = compiled.value.view!;
  act(() => root.render(createElement(blockRegistry['vim3d:Scene'], {
    props: { scene: toStorageGraph(compiled.value), playing: false, camera, backgroundColor },
  })));

  expect(host.querySelector('[role="alert"]')).toBeNull();
  const [scene, view] = draw.mock.calls[0];
  expect(view.position.z).toBe(9);
  expect((scene.background as Color).getHexString()).toBe(new Color(0.1, 0.2, 0.3).getHexString());
});

test('reports malformed scene storage instead of mounting a canvas', () => {
  act(() => root.render(createElement(blockRegistry['vim3d:Scene'], {
    props: { scene: { context: 'vim3d', nodes: [], edges: [], definitions: [] } },
  })));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Missing @scene settings');
  expect(host.querySelector('canvas')).toBeNull();
});

test('shows first-frame plugin diagnostics and recovers when the frame changes', () => {
  const contexts: ExtensionContextDefinition[] = [{
    name: 'rig', stage: 'evaluate',
    nodeTypes: [{
      type: 'fixture:driver', props: [], inputs: [], outputs: [{ name: 'value', type: 'number' }],
      evaluate: ({ frame }) => {
        if (frame === 0) throw new Error('Driver unavailable');
        return { value: 3 };
      },
    }],
  }];
  const compiled = compileScene({
    path: 'rig.vim3d', text: 'add cube\nnode /rig/driver fixture:driver',
  }, { contexts });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const Scene = createBlockRegistry({ contexts })['vim3d:Scene'];
  const props = { scene: toStorageGraph(compiled.value), playing: false };
  const draw = jest.fn();
  jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => ({
    render: draw, setSize: jest.fn(), dispose: jest.fn(),
  }));

  act(() => root.render(createElement(Scene, { props: { ...props, frame: 0 } })));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('/rig/driver: Driver unavailable');
  expect(draw).not.toHaveBeenCalled();
  act(() => root.render(createElement(Scene, { props: { ...props, frame: 1 } })));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(draw).toHaveBeenCalledTimes(1);
});

test('reports unsupported geometry from stored scene data without crashing the block', () => {
  const compiled = compileScene({ path: 'cube.vim3d', text: 'add cube' });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const graph = toStorageGraph(compiled.value);
  const malformed = {
    ...graph,
    nodes: graph.nodes.map(scope => scope.name !== 'obj' ? scope : {
      ...scope,
      nodes: scope.nodes?.map(node => ({
        ...node,
        props: node.props?.map(prop => prop.name !== '/data' ? prop : {
          ...prop, value: { ...prop.value as object, geometry: { primitive: 'unsupported', args: [] } },
        }),
      })),
    }),
  };
  const dispose = jest.fn();
  jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => ({
    render: jest.fn(), setSize: jest.fn(), dispose,
  }));
  const Scene = blockRegistry['vim3d:Scene'];

  act(() => root.render(createElement(Scene, { props: { scene: malformed, playing: false } })));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Unsupported Vim3D geometry: unsupported');
  expect(host.querySelector('canvas')).toBeNull();
  expect(dispose).toHaveBeenCalledTimes(1);

  act(() => root.render(createElement(Scene, { props: { scene: graph, playing: false } })));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('canvas')).not.toBeNull();
});

test.each([
  ['channels', '/obj/hero'], ['audio', '/obj/speaker'], ['constraints', '/obj/follower'],
])('mounts and draws the %s fixture through the real player', (name, path) => {
  const { render, renderer, rootRef, createRenderer } = harness();
  const onFrame = jest.fn<void, [FrameSnapshot]>();
  const onCompile = jest.fn(), onReady = jest.fn();
  const { options } = JSON.parse(readFileSync(join(fixtures, 'expected', name + '.json'), 'utf8'));
  render({ source: source(name), compileOptions: { ...options, readFile }, autoPlay: false, frame: 1,
    onFrame, onCompile, onReady, className: 'preview' });

  expect(createRenderer).toHaveBeenCalledWith(host.querySelector('.preview canvas'));
  expect(onCompile).toHaveBeenCalledWith({ value: expect.anything() });
  const player = rootRef.current.getPlayer();
  expect(player).toBeInstanceOf(Vim3DPlayer);
  expect(onReady).toHaveBeenCalledWith(player);
  expect(onFrame).toHaveBeenCalledTimes(1);
  const [snapshot] = onFrame.mock.calls[0];
  const sample = snapshot.objects.find(object => object.path === path);
  expect(snapshot.frame).toBe(1);
  expect(Object.isFrozen(snapshot)).toBe(true);
  expect(player.adapter.getObject(path).matrixWorld.elements).toEqual(sample.worldMatrix);
  expect(renderer.render).toHaveBeenCalledWith(rootRef.current.getScene(), expect.any(PerspectiveCamera));
});

test('syncs frame, playing, fps, and loop without replacing the player', () => {
  const timer = clock();
  const { render, rootRef, createRenderer } = harness();
  const base = { source: 'add cube', compileOptions: { frameCount: 4 }, autoPlay: true };
  render({ ...base, playing: false, frame: 1 });
  expect(rootRef.current.getFrame()).toBe(1);
  expect(timer.scheduled.size).toBe(0);
  render({ ...base, playing: true, frame: 2, fps: 10, loop: true });
  timer.tick(100);
  timer.tick(300);
  expect(rootRef.current.getFrame()).toBe(0);
  render({ ...base, playing: false });
  expect(timer.scheduled.size).toBe(0);
  act(() => { rootRef.current.seek(3); rootRef.current.step(); });
  expect(rootRef.current.getFrame()).toBe(3);
  act(() => rootRef.current.play());
  expect(timer.scheduled.size).toBe(1);
  act(() => rootRef.current.pause());
  expect(timer.scheduled.size).toBe(0);
  act(() => { rootRef.current.stop(); });
  expect(rootRef.current.getFrame()).toBe(0);
  expect(createRenderer).toHaveBeenCalledTimes(1);
});

test.each([
  ['constraint-cycle', 'dependency-cycle'], ['channel-object', 'channel-object-reference'],
])('disposes the old scene and reports diagnostics when the source becomes %s', (name, code) => {
  const timer = clock();
  const { render, rootRef, renderer, createRenderer } = harness();
  const onDiagnostics = jest.fn(), onCompile = jest.fn();
  render({ source: 'add cube' });
  const player = rootRef.current.getPlayer();
  const dispose = jest.spyOn(player, 'dispose');
  expect(timer.scheduled.size).toBe(1);

  render({ source: source(name), onDiagnostics, onCompile });
  expect(onDiagnostics).toHaveBeenCalledWith([expect.objectContaining({ code })]);
  expect(onCompile).toHaveBeenCalledWith({ diagnostics: expect.any(Array) });
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(player.adapter.scene.children).toHaveLength(0);
  expect(renderer.dispose).toHaveBeenCalledTimes(1);
  expect(timer.scheduled.size).toBe(0);
  expect(rootRef.current.getPlayer()).toBeUndefined();
  expect(createRenderer).toHaveBeenCalledTimes(1);
});

test('hides the old canvas after an invalid edit and reveals it after a new scene renders', () => {
  const { render, createRenderer, renderer } = harness();
  render({ source: 'add cube', autoPlay: false });
  const canvas = host.querySelector('canvas');
  expect(getComputedStyle(canvas).visibility).toBe('visible');

  render({ source: source('constraint-cycle'), autoPlay: false });
  expect(getComputedStyle(canvas).visibility).toBe('hidden');
  expect(renderer.render).toHaveBeenCalledTimes(1);

  render({ source: 'add sphere', autoPlay: false });
  expect(createRenderer).toHaveBeenLastCalledWith(canvas);
  expect(renderer.render).toHaveBeenCalledTimes(2);
  expect(getComputedStyle(canvas).visibility).toBe('visible');
});

test('starts autoplay when correcting an invalid initial frame', () => {
  const timer = clock();
  const { render, rootRef, createRenderer } = harness();
  const onDiagnostics = jest.fn();
  const props = { source: 'add null\nexpr /obj/null1/tx "1 / (1 - $F)"',
    fps: 10, playing: true, onDiagnostics };
  render({ ...props, frame: 1 });
  expect(onDiagnostics).toHaveBeenCalledWith([expect.objectContaining({ code: 'non-finite' })]);
  expect(timer.scheduled.size).toBe(0);

  render({ ...props, frame: 2 });
  expect(rootRef.current.getFrame()).toBe(2);
  expect(timer.scheduled.size).toBe(1);
  timer.tick(100);
  timer.tick(200);
  expect(rootRef.current.getFrame()).toBe(3);
  expect(createRenderer).toHaveBeenCalledTimes(1);
});

test('reports frame diagnostics and renderer setup errors separately', () => {
  const { render, rootRef } = harness();
  const onDiagnostics = jest.fn(), onError = jest.fn();
  render({ source: 'add null\nexpr /obj/null1/tx "1 / (1 - $F)"', autoPlay: false, onDiagnostics, onError });
  act(() => { rootRef.current.seek(1); });
  expect(onDiagnostics).toHaveBeenCalledWith([expect.objectContaining({ code: 'non-finite' })]);
  expect(rootRef.current.getFrame()).toBe(0);
  expect(onError).not.toHaveBeenCalled();

  const error = new Error('no WebGL context');
  render({ source: 'add cube', onError, createRenderer: () => { throw error; } });
  expect(onError).toHaveBeenCalledWith(error);
  expect(rootRef.current.getPlayer()).toBeUndefined();
});

test('uses the canvas aspect on initial draw and resize when the renderer has no getSize', () => {
  const { render } = harness();
  let width = 320;
  jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  const aspects: number[] = [];
  const renderer = Object.freeze({
    render: (_scene: Scene, camera: PerspectiveCamera) => { aspects.push(camera.aspect); },
    setSize: jest.fn(),
    dispose: jest.fn(),
  });
  render({ source: 'add cube', autoPlay: false, createRenderer: () => renderer });
  expect(renderer.setSize).toHaveBeenLastCalledWith(320, 200, false);
  expect(aspects).toEqual([1.6]);

  width = 500;
  act(() => window.dispatchEvent(new Event('resize')));
  expect(renderer.setSize).toHaveBeenLastCalledWith(500, 200, false);
  expect(aspects).toEqual([1.6, 2.5]);
  expect(renderer).not.toHaveProperty('getSize');
});

test('updates pixel ratio, size, and background and releases playback on unmount', () => {
  const timer = clock();
  const { render, rootRef, renderer } = harness();
  let width = 320;
  jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  const base = { source: 'add cube', width: '100%', height: 200, backgroundColor: '#112233' };
  render({ ...base, pixelRatio: 2 });
  const player = rootRef.current.getPlayer();
  expect(renderer.setSize).toHaveBeenLastCalledWith(320, 200, false);
  expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(2);
  expect((player.adapter.scene.background as Color).getHexString()).toBe('112233');
  expect(player.adapter.getCamera().aspect).toBeCloseTo(1.6);

  width = 500;
  act(() => window.dispatchEvent(new Event('resize')));
  expect(renderer.setSize).toHaveBeenLastCalledWith(500, 200, false);
  expect(player.adapter.getCamera().aspect).toBe(2.5);
  render({ ...base, backgroundColor: '#334455', pixelRatio: 1 });
  expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
  expect((player.adapter.scene.background as Color).getHexString()).toBe('334455');
  expect(timer.scheduled.size).toBe(1);
  act(() => root.render(null));
  expect(renderer.dispose).toHaveBeenCalledTimes(1);
  expect(player.adapter.scene.children).toHaveLength(0);
  expect(timer.scheduled.size).toBe(0);
});

test('navigates with the mouse by default and turns navigation off or down through controls', () => {
  const { rootRef, renderer, render } = harness();
  const base = { source: 'add cube\nadd camera\nname shot\nposition 0 0 9\nview camera shot', playing: false, camera: '/obj/shot' };
  render(base);
  const sceneCamera = renderer.render.mock.calls.at(-1)![1];
  const canvas = host.querySelector('canvas')!;
  Object.defineProperty(canvas, 'clientHeight', { value: 300 });
  const drag = (init: MouseEventInit = {}) => act(() => {
    for (const [type, x] of [['pointerdown', 10], ['pointermove', 90], ['pointerup', 90]] as const) {
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 10, ...init }));
    }
  });

  drag();
  const orbiting = renderer.render.mock.calls.at(-1)![1];
  expect(orbiting).not.toBe(sceneCamera);
  expect(orbiting.position.x).not.toBeCloseTo(0);
  expect(rootRef.current!.getControls()?.isActive).toBe(true);

  const orbited = orbiting.position.toArray();
  render({ ...base, controls: { orbit: false } });
  const kept = renderer.render.mock.calls.at(-1)![1];
  expect(kept.position.toArray()).toEqual(orbited);
  drag();
  expect(renderer.render.mock.calls.at(-1)![1].position.toArray()).toEqual(orbited);
  drag({ button: 1 });
  expect(renderer.render.mock.calls.at(-1)![1].position.toArray()).not.toEqual(orbited);
  const turned = renderer.render.mock.calls.at(-1)![1].quaternion.toArray();
  drag({ button: 2 });
  expect(renderer.render.mock.calls.at(-1)![1].quaternion.toArray()).not.toEqual(turned);

  render({ ...base, controls: false });
  expect(rootRef.current!.getControls()).toBeUndefined();
  expect(renderer.render.mock.calls.at(-1)![1]).toBe(sceneCamera);
  drag({ button: 2 });
  expect(renderer.render.mock.calls.at(-1)![1]).toBe(sceneCamera);
});

test('keeps the navigated view when an edited scene replaces the player', () => {
  const { renderer, render } = harness();
  render({ source: 'add cube', playing: false });
  const canvas = host.querySelector('canvas')!;
  Object.defineProperty(canvas, 'clientHeight', { value: 300 });
  act(() => {
    for (const [type, x] of [['pointerdown', 10], ['pointermove', 90], ['pointerup', 90]] as const) {
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 10 }));
    }
  });
  const navigated = renderer.render.mock.calls.at(-1)![1].position.clone();
  render({ source: 'add cube\nadd sphere', playing: false });
  expect(renderer.render.mock.calls.at(-1)![1].position.toArray()).toEqual(navigated.toArray());
});

test('mounts the shared overlay when controls ask for it and removes it on unmount', () => {
  const { render } = harness();
  render({ source: 'add cube', playing: false, controls: { overlay: true } });
  expect(host.querySelector('.vim3d-overlay')).not.toBeNull();
  render({ source: 'add cube', playing: false, controls: {} });
  expect(host.querySelector('.vim3d-overlay')).toBeNull();
});

test('a camera switch or a reset view is not overridden by an earlier navigated view', () => {
  const { renderer, rootRef, render } = harness();
  const source = 'add camera\nname a\nexpr /obj/a/tz "10"\nadd camera\nname b\nexpr /obj/b/tz "30"\nadd cube';
  const orbit = () => act(() => {
    const canvas = host.querySelector('canvas')!;
    if (!canvas.clientHeight) Object.defineProperty(canvas, 'clientHeight', { value: 300 });
    for (const [type, x] of [['pointerdown', 10], ['pointermove', 90], ['pointerup', 90]] as const) {
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 10 }));
    }
  });
  const camera = () => renderer.render.mock.calls.at(-1)![1];
  render({ source, playing: false });
  orbit();
  const navigated = camera().position.toArray();
  render({ source, camera: '/obj/Cam0', playing: false });
  expect(camera().position.toArray()).toEqual(navigated);
  render({ source, camera: '/obj/b', playing: false });
  expect(camera().position.z).toBeCloseTo(30);

  orbit();
  act(() => rootRef.current!.getControls()!.reset());
  render({ source, camera: '/obj/b', playing: false, controls: { fly: false } });
  expect(camera().position.z).toBeCloseTo(30);

  render({ source: source + '\nview camera a', playing: false });
  expect(camera().position.z).toBeCloseTo(10);
  orbit();
  expect(camera().position.x).not.toBeCloseTo(0);
  render({ source: source + '\nview camera b', playing: false });
  expect(camera().position.z).toBeCloseTo(30);
  expect(rootRef.current!.getControls()!.isActive).toBe(false);
});

test('a Scene block passes its controls prop to the viewer', () => {
  const compiled = compileScene({ path: 'view.vim3d', text: 'add cube' });
  if ('diagnostics' in compiled) throw new Error(JSON.stringify(compiled.diagnostics));
  const draw = jest.fn((_scene: Scene, _camera: PerspectiveCamera) => {});
  jest.spyOn(require('three'), 'WebGLRenderer').mockImplementation(() => ({ render: draw, setSize: jest.fn(), dispose: jest.fn() }));
  const wheel = (controls: unknown) => {
    act(() => root.render(createElement(blockRegistry['vim3d:Scene'], {
      props: { scene: toStorageGraph(compiled.value), playing: false, controls },
    })));
    const event = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    act(() => { host.querySelector('canvas')!.dispatchEvent(event); });
    return event.defaultPrevented;
  };
  expect(wheel(undefined)).toBe(true);
  expect(wheel(false)).toBe(false);
  expect(wheel({ zoom: false })).toBe(false);
  expect(blockDefinitions[0].props.map(prop => prop.name)).toContain('controls');
});
