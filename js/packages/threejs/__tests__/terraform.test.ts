/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TextDecoder, TextEncoder } from 'node:util';

import type { HeightGrid, Result, TerrainEdit } from '@vim3d/core';
import { type BufferAttribute, OrthographicCamera, Raycaster, Vector3 } from 'three';

Object.assign(globalThis, { TextDecoder, TextEncoder });
const { applyTerrainEdits, compileScene, evaluateFrame, Heightfield } = require('@vim3d/core') as typeof import('@vim3d/core');
const { createIsometricCamera, updateIsometricCameraAspect, TerraformBrushController, TerraformHeightfieldSurface,
  Vim3DPlayer, Vim3DViewControls } = require('../dist/index.js') as typeof import('../dist/index.js');

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function floatsMatch(actual: ArrayLike<number>, expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < actual.length; i++) expect(Math.abs(actual[i] - expected[i])).toBeLessThan(1e-5);
}

const grid: HeightGrid = {
  columns: 7, rows: 6, extent: [0.5, -3, 6.5, 7],
  heights: Array.from({ length: 42 }, (_, i) => ((i * i) % 23) / 8),
  window: [1, 1, 5, 4],
  noData: Array.from({ length: 42 }, (_, i) => i === 0 || i === 9 || i === 24),
  nodata: Array.from({ length: 42 }, (_, i) => i === 10),
};
const brush = { x: 3.5, z: 2, radius: 3 };
const edits: readonly TerrainEdit[] = [
  { ...brush, op: 'raise', falloff: 'flat', x: 1.5, z: -3, radius: 0.5 },
  { ...brush, op: 'lower', strength: 2, falloff: 'gaussian' },
  { ...brush, op: 'flatten', shape: 'square', falloff: 'linear' },
  { ...brush, op: 'smooth', z: 4 },
  { ...brush, op: 'level', targetHeight: 1.25, falloff: 'flat', radius: 1.1 },
];

test('matches full rebuilds across edits, including window halos, both masks, and compacted vertices', () => {
  const surface = new TerraformHeightfieldSurface(grid);
  const geometry = surface.geometry;
  const attributes = ['position', 'normal', 'uv'];
  const buffers = attributes.map(name => geometry.getAttribute(name).array);
  const index = geometry.index!.array;
  const elevations = surface.elevations;
  const initial = new Heightfield(grid).mesh();
  const check = (next: HeightGrid) => {
    const expected = new Heightfield(next).mesh();
    floatsMatch(geometry.getAttribute('position').array, expected.positions);
    floatsMatch(geometry.getAttribute('normal').array, expected.normals);
    floatsMatch(geometry.getAttribute('uv').array, initial.uvs);
    expect(Array.from(index)).toEqual(expected.indices);
    const field = new Heightfield(next);
    for (const x of [0.5, 1.5, 2, 3, 3.5, 5.5, 6.5]) {
      for (const z of [-3, -1, 0, 1, 2, 4, 5, 7]) {
        const height = field.sampleHeight(x, z);
        if (height === null) expect(surface.sampleHeight(x, z)).toBeNull();
        else expect(Math.abs(surface.sampleHeight(x, z)! - height)).toBeLessThan(1e-5);
      }
    }
  };
  check(grid);
  for (const [i, edit] of edits.entries()) {
    expect(surface.applyEdit(edit)).not.toBeNull();
    check(applyTerrainEdits(grid, edits.slice(0, i + 1)));
  }
  expect(surface.mesh.geometry).toBe(geometry);
  attributes.forEach((name, i) => expect(geometry.getAttribute(name).array).toBe(buffers[i]));
  expect(geometry.index!.array).toBe(index);
  expect(surface.elevations).toBe(elevations);
  expect(surface.toHeightGrid().heights).not.toBe(grid.heights);
  surface.reset();
  check(grid);
  expect(geometry.getAttribute('position').array).toBe(buffers[0]);
  expect(surface.applyEdits(edits)).toEqual({ minRow: 0, maxRow: 4, minCol: 1, maxCol: 5 });
  check(applyTerrainEdits(grid, edits));
  surface.dispose();
});

function plane(size: number, height: (col: number) => number = () => 0): HeightGrid {
  return { columns: size, rows: size, origin: [0, 0], spacing: [1, 1],
    heights: Array.from({ length: size * size }, (_, i) => height(i % size)) };
}

test('uploads local position and normal ranges, and expands raycast bounds without a full rebuild', () => {
  const surface = new TerraformHeightfieldSurface(plane(8));
  const pos = surface.geometry.getAttribute('position') as BufferAttribute;
  const normal = surface.geometry.getAttribute('normal') as BufferAttribute;
  const fullBounds = jest.spyOn(surface.geometry, 'computeBoundingBox');
  expect(surface.applyEdit({ op: 'raise', x: 3, z: 3, radius: 0.5, strength: 40 })).toEqual({
    minCol: 3, maxCol: 3, minRow: 3, maxRow: 3,
  });
  expect(pos.updateRanges).toEqual([{ start: 3 * (3 * 8 + 3), count: 3 }]);
  expect(normal.updateRanges).toEqual([2, 3, 4].map(row => ({ start: 3 * (row * 8 + 2), count: 9 })));
  expect(fullBounds).not.toHaveBeenCalled();
  expect(surface.geometry.boundingBox!.max.y).toBe(40);
  expect(surface.geometry.boundingSphere!.containsPoint(new Vector3(3, 40, 3))).toBe(true);
  const ray = new Raycaster(new Vector3(3, 50, 3), new Vector3(0, -1, 0));
  expect(ray.intersectObject(surface.mesh)[0].point.y).toBeCloseTo(40);
  surface.reset(plane(4));
  expect(surface.mesh.geometry).toBe(surface.geometry);
  expect(surface.geometry.getAttribute('position').count).toBe(16);
  expect(surface.geometry.boundingBox!.max.y).toBe(0);
});

function canvas(): HTMLCanvasElement {
  const element = document.createElement('canvas');
  Object.defineProperty(element, 'clientHeight', { value: 400 });
  jest.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, toJSON: () => ({}),
  });
  document.body.append(element);
  return element;
}

function pointer(element: HTMLElement, type: string, x: number, y: number, init?: MouseEventInit): MouseEvent {
  const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
}

afterEach(() => document.body.replaceChildren());

test('isometric camera has equal directional components and keeps orthographic projection through navigation', () => {
  const focus = new Vector3(3, 2, 4);
  const camera = createIsometricCamera({ target: focus, distance: 30, zoom: 2, frustumSize: 12 });
  const direction = camera.getWorldDirection(new Vector3());
  for (const axis of ['x', 'y', 'z'] as const) expect(direction[axis]).toBeCloseTo(-1 / Math.sqrt(3));
  expect(camera.position.distanceTo(focus)).toBeCloseTo(30);
  updateIsometricCameraAspect(camera, 2, 12);
  expect([camera.left, camera.right, camera.top, camera.bottom]).toEqual([-12, 12, 6, -6]);
  const player = new Vim3DPlayer(value(compileScene({ path: 'camera', text: 'add cube' })), {
    camera, renderer: { render: jest.fn(), getSize: size => size.set(400, 400) },
  });
  const element = canvas();
  const controls = new Vim3DViewControls(player, element);
  player.renderFrame(0);
  expect(camera.right).toBe(6);
  element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  const view = player.getRenderCamera() as OrthographicCamera;
  expect(view).toBeInstanceOf(OrthographicCamera);
  expect(view.zoom).toBeGreaterThan(2);
  expect(view.position.distanceTo(camera.position)).toBeCloseTo(0);
  expect(controls.getTarget().distanceTo(focus)).toBeCloseTo(0);
  const drag = (dx: number, init: MouseEventInit) => {
    pointer(element, 'pointerdown', 100, 100, init);
    pointer(element, 'pointermove', 100 + dx, 100, init);
    pointer(element, 'pointerup', 100 + dx, 100, init);
  };
  const old = view.position.clone();
  drag(40, { altKey: true, shiftKey: true });
  expect(view.position.distanceTo(old)).toBeCloseTo(40 * 12 / view.zoom / 400);
  expect(view.getWorldDirection(new Vector3()).dot(direction)).toBeCloseTo(1);
  drag(40, { altKey: true });
  expect(view.getWorldDirection(new Vector3()).dot(direction)).toBeLessThan(0.99);
  expect(view.position.distanceTo(controls.getTarget())).toBeCloseTo(30);
  controls.frameScene();
  const { min, max } = player.adapter.bounds();
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const ndc = new Vector3(x, y, z).project(view);
    expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z))).toBeLessThanOrEqual(1);
  }
  const saved = controls.getView()!;
  controls.reset();
  expect(player.getRenderCamera()).toBe(camera);
  controls.setView(saved);
  expect(controls.getView()).toEqual(saved);
  controls.dispose();
  player.dispose();
});

test('orthographic framing fits the scene after the player synchronizes a portrait aspect', () => {
  const camera = createIsometricCamera();
  let width = 400;
  const player = new Vim3DPlayer(value(compileScene({ path: 'camera', text: 'add cube' })), {
    camera, renderer: { render: jest.fn(), getSize: size => size.set(width, 400) },
  });
  const element = canvas();
  Object.defineProperty(element, 'clientWidth', { get: () => width });
  const controls = new Vim3DViewControls(player, element);
  player.renderFrame(0);
  width = 100;
  controls.frameScene();

  const view = controls.camera as OrthographicCamera;
  expect((view.right - view.left) / (view.top - view.bottom)).toBeCloseTo(0.25);
  const { min, max } = player.adapter.bounds();
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const ndc = new Vector3(x, y, z).project(view);
    expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z))).toBeLessThanOrEqual(1);
  }
  controls.dispose();
  player.dispose();
});

test('the first Frame fits the renderer even when the controls element stays square', () => {
  const camera = createIsometricCamera();
  let rendererWidth = 400;
  const render = jest.fn();
  const player = new Vim3DPlayer(value(compileScene({ path: 'camera', text: 'add cube' })), {
    camera, renderer: { render, getSize: size => size.set(rendererWidth, 400) },
  });
  const element = canvas();
  Object.defineProperty(element, 'clientWidth', { value: 400 });
  const controls = new Vim3DViewControls(player, element);
  player.renderFrame(0);
  rendererWidth = 100;
  controls.frameScene();

  const view = controls.camera as OrthographicCamera;
  expect(render).toHaveBeenCalledTimes(2);
  expect(render).toHaveBeenLastCalledWith(player.adapter.scene, view);
  expect((view.right - view.left) / (view.top - view.bottom)).toBeCloseTo(0.25);
  const { min, max } = player.adapter.bounds();
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const ndc = new Vector3(x, y, z).project(view);
    expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z))).toBeLessThanOrEqual(1);
  }
  controls.dispose();
  player.dispose();
});

test('painting emits fixed-distance stamps and locks the starting level target; modifiers pass through', () => {
  const element = canvas();
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
  camera.position.set(4, 30, 4);
  camera.up.set(0, 0, -1);
  camera.lookAt(4, 0, 4);
  const terrain = plane(9, col => col / 4);
  const surface = new TerraformHeightfieldSurface(terrain);
  const onEdit = jest.fn(), onCommit = jest.fn(), navigation = jest.fn();
  element.addEventListener('pointerdown', navigation);
  const controller = new TerraformBrushController({ domElement: element, camera, surface, spacing: 1,
    brush: { op: 'level', radius: 0.65, falloff: 'flat' }, onEdit, onCommit });
  const cursor = controller.cursor!;
  const disposeGeometry = jest.spyOn(cursor.geometry, 'dispose');
  const disposeMaterial = jest.spyOn(cursor.material, 'dispose');
  for (const init of [{ altKey: true }, { shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { button: 2 }]) {
    expect(pointer(element, 'pointerdown', 50, 200, init).defaultPrevented).toBe(false);
    pointer(element, 'pointermove', 200, 200, init);
    pointer(element, 'pointerup', 200, 200, init);
  }
  expect(navigation).toHaveBeenCalledTimes(5);
  expect(onEdit).not.toHaveBeenCalled();
  pointer(element, 'pointermove', 50, 200);
  expect(cursor.visible).toBe(true);
  expect(pointer(element, 'pointerdown', 50, 200).defaultPrevented).toBe(true);
  for (const x of [62.5, 112.5, 207.5]) pointer(element, 'pointermove', x, 200);
  pointer(element, 'pointerup', 251, 200);
  expect(navigation).toHaveBeenCalledTimes(5);
  expect(onCommit).toHaveBeenCalledTimes(1);
  const stroke = onCommit.mock.calls[0][0] as TerrainEdit[];
  expect(stroke).toEqual(onEdit.mock.calls.map(([edit]) => edit));
  expect(stroke).toHaveLength(5);
  stroke.forEach((edit, i) => {
    expect(edit.x).toBeCloseTo(i + 1);
    expect(edit.z).toBeCloseTo(4);
    expect(edit.targetHeight).toBeCloseTo(0.25);
  });
  expect(surface.sampleHeight(5, 4)).toBeCloseTo(0.25);
  controller.dispose();
  pointer(element, 'pointerdown', 50, 200);
  pointer(element, 'pointerup', 50, 200);
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposeMaterial).toHaveBeenCalledTimes(1);
  expect(cursor.parent).toBeNull();
});

test('a stationary isometric click emits one stamp even when the terrain rises under it', () => {
  const element = canvas();
  const camera = createIsometricCamera({ target: [4, 0, 4], frustumSize: 12 });
  const surface = new TerraformHeightfieldSurface(plane(9));
  const onEdit = jest.fn(), onCommit = jest.fn();
  const controller = new TerraformBrushController({ domElement: element, camera, surface, spacing: 0.1,
    brush: { op: 'raise', radius: 2.5, strength: 3, falloff: 'flat' }, onEdit, onCommit });

  pointer(element, 'pointerdown', 200, 200);
  expect(surface.sampleHeight(4, 4)).toBe(3);
  pointer(element, 'pointerup', 200, 200);
  expect(onEdit).toHaveBeenCalledTimes(1);
  expect(onCommit).toHaveBeenCalledWith([onEdit.mock.calls[0][0]]);
  controller.dispose();
  surface.dispose();
});

test('default stamp spacing follows a brush narrower than a grid cell', () => {
  const element = canvas();
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
  camera.position.set(4, 30, 4);
  camera.up.set(0, 0, -1);
  camera.lookAt(4, 0, 4);
  const surface = new TerraformHeightfieldSurface(plane(9));
  const radius = surface.cellSpacing / 10;
  const onCommit = jest.fn();
  const controller = new TerraformBrushController({ domElement: element, camera, surface,
    brush: { op: 'raise', radius }, showCursor: false, onCommit });

  pointer(element, 'pointerdown', 50, 200);
  pointer(element, 'pointermove', 100, 200);
  pointer(element, 'pointerup', 100, 200);
  const edits = onCommit.mock.calls[0][0] as TerrainEdit[];
  expect(edits.length).toBeGreaterThan(2);
  for (let i = 1; i < edits.length; i++) {
    expect(Math.hypot(edits[i].x - edits[i - 1].x, edits[i].z - edits[i - 1].z)).toBeLessThanOrEqual(radius * 0.5);
  }
  expect(edits.at(-1)!.x).toBeGreaterThan(2 - radius * 0.5);
  controller.dispose();
  surface.dispose();
});

test('painting focuses the canvas without scrolling', () => {
  const element = canvas();
  element.tabIndex = 0;
  const focus = jest.spyOn(element, 'focus');
  const camera = createIsometricCamera({ target: new Vector3(4, 0, 4) });
  const surface = new TerraformHeightfieldSurface(plane(9));
  const controller = new TerraformBrushController({ domElement: element, camera, surface });

  pointer(element, 'pointerdown', 200, 200, { altKey: true });
  expect(focus).not.toHaveBeenCalled();
  pointer(element, 'pointerdown', 200, 200);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(document.activeElement).toBe(element);
  controller.dispose();
  surface.dispose();
});

test('replaying a multi-stamp stroke matches live elevations exactly', () => {
  const element = canvas();
  const camera = createIsometricCamera({ target: [4, 0, 4], frustumSize: 12 });
  const baseline = plane(9, col => col / 10);
  const surface = new TerraformHeightfieldSurface(baseline);
  const onCommit = jest.fn();
  const controller = new TerraformBrushController({ domElement: element, camera, surface,
    brush: { op: 'raise', radius: 2, strength: 0.023 }, onCommit });

  pointer(element, 'pointerdown', 160, 200);
  pointer(element, 'pointermove', 240, 200);
  pointer(element, 'pointerup', 240, 200);
  const edits = onCommit.mock.calls[0][0] as TerrainEdit[];
  expect(edits.length).toBeGreaterThan(2);
  const replay = applyTerrainEdits(baseline, edits);
  expect(replay.heights).not.toEqual(baseline.heights);
  expect(surface.toHeightGrid().heights).toEqual(replay.heights);
  expect(surface.geometry.getAttribute('position').array).toBeInstanceOf(Float32Array);
  controller.dispose();
  surface.dispose();
});

test('the Spec 2 example evaluates to edited terrain with a draped trail', () => {
  const path = resolve(__dirname, '../../../../docs/examples/terraform.vim3d');
  const scene = value(compileScene({ path, text: readFileSync(path, 'utf8') }));
  const snapshot = value(evaluateFrame(scene, 0));
  const outputs = Object.fromEntries(snapshot.contexts.geo.map(node => [node.path, node.outputs]));
  expect(outputs['/geo/sculpt'].grid).not.toEqual(outputs['/geo/base'].heightfield);
  expect(outputs['/geo/path'].feature).toMatchObject({ kind: 'curve' });
  expect(snapshot.objects.find(object => object.path === '/obj/terrain')?.proceduralGeometry).toMatchObject({
    primitive: 'mesh',
  });
});
