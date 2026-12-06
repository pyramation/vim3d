import {
  Box3, type BufferGeometry, type Camera, OrthographicCamera, PerspectiveCamera, Quaternion, Raycaster, Sphere, Spherical,
  Vector2, Vector3,
} from 'three';

import { DEFAULT_DISPLAY, isDisplayHelper, Vim3DDisplay, type Vim3DDisplayState, type Vim3DDisplayToggle } from './display.js';
import { isometricTarget } from './isometric.js';
import { GAME_KEYMAP, rebindKeymap, VI_KEYMAP, type Vim3DKeyBinding, type Vim3DKeymapPreset, type Vim3DMode } from './keymap.js';
import type { FrameScheduler, Vim3DPlayer } from './player.js';

export type ViewAction = 'forward' | 'back' | 'left' | 'right' | 'down' | 'up' | 'frame' | 'reset';
export type DragMode = 'orbit' | 'pan' | 'zoom';

/** A mouse button (0 left, 1 middle, 2 right) with the modifiers that must be held; unlisted modifiers must be up. */
export interface DragBinding {
  readonly button: 0 | 1 | 2;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly ctrl?: boolean;
  readonly meta?: boolean;
}

export interface ViewBindings {
  /** `KeyboardEvent.code` values per action; `[]` unbinds an action. */
  readonly keys?: Partial<Record<ViewAction, readonly string[]>>;
  /** Mouse drags per mode; `[]` unbinds a mode. */
  readonly drag?: Partial<Record<DragMode, readonly DragBinding[]>>;
}

export interface ViewControlsOptions {
  /** Dragging to orbit around the focus point. */
  readonly orbit?: boolean;
  /** Dragging, or a two-finger drag, to pan. */
  readonly pan?: boolean;
  /** Dragging, the wheel, a trackpad pinch or a two-finger pinch to zoom. */
  readonly zoom?: boolean;
  /** Fly keys (W/A/S/D, Q/E). */
  readonly fly?: boolean;
  /** The frame key (F). */
  readonly frame?: boolean;
  /** The reset key (R). */
  readonly reset?: boolean;
  /** Replaces the default keys or drags of the listed actions and modes. */
  readonly bindings?: ViewBindings;
  /** Receives keys. Defaults to the element, which is made focusable. */
  /** Where keys are heard; defaults to `element` (focusable), so only the focused viewer gets keys. */
  readonly keyTarget?: EventTarget;
  readonly scheduler?: FrameScheduler;
  /** `vi` (default): the original Vim3D keys, WASD flies only with the right mouse held or in fly mode (`g`). */
  readonly preset?: Vim3DKeymapPreset;
  /** Rebinds hotkeys by id (see {@link VI_KEYMAP}); `[]` unbinds. */
  readonly keymap?: Readonly<Record<string, readonly string[]>>;
  /** False ignores every key until {@link Vim3DViewControls.setEnabled}, e.g. while another pane is selected. */
  readonly enabled?: boolean;
  /** Receives m/r/i, undo/redo and nudges; without it editing keys are disabled (the player). */
  readonly onEdit?: Vim3DEditHandler;
}

export interface ViewState {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly near?: number;
  readonly far?: number;
  readonly zoom?: number;
}

export const DEFAULT_VIEW_BINDINGS: { readonly keys: Readonly<Record<ViewAction, readonly string[]>>;
  readonly drag: Readonly<Record<DragMode, readonly DragBinding[]>> } = {
    keys: {
      forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], down: ['KeyQ'], up: ['KeyE'],
      frame: ['KeyF'], reset: ['KeyR'],
    },
    drag: {
      orbit: [{ button: 0 }, { button: 0, alt: true }],
      pan: [{ button: 2 }, { button: 1 }, { button: 0, shift: true }, { button: 0, alt: true, shift: true }],
      zoom: [{ button: 0, alt: true, meta: true }, { button: 0, alt: true, ctrl: true }],
    },
  };

/** An edit the viewer asks its host to make; the host changes the scene and re-renders. */
export type Vim3DEditRequest =
  | { readonly action: 'move' | 'rotate' | 'insert' | 'undo' | 'redo' | 'reseed'; readonly path?: string }
  | { readonly action: 'nudge'; readonly mode: 'move' | 'rotate'; readonly path: string; readonly delta: readonly [number, number, number] };

/** What the host reports back for an edit, e.g. a Workspace dispatch's `{ ok, error }`. */
export interface Vim3DEditResult {
  readonly ok: boolean;
  readonly error?: string;
}

/** Makes an edit; return (or resolve) `{ ok: false, error }` to show the error on the mode line. */
export type Vim3DEditHandler = (request: Vim3DEditRequest) => Vim3DEditResult | void | Promise<Vim3DEditResult | void>;

/** A right-click on the canvas: the object under the pointer, if any, and where to open a menu. */
export interface Vim3DMenuRequest {
  readonly path?: string;
  readonly clientX: number;
  readonly clientY: number;
}

/** Everything a host needs to restore the viewer, e.g. across Workspace commands. */
export interface Vim3DViewerState {
  readonly view?: ViewState;
  readonly display: Vim3DDisplayState;
  readonly selection?: string;
  readonly locked?: boolean;
}

export interface Vim3DControlsEvents {
  mode: { readonly mode: Vim3DMode; readonly previous: Vim3DMode };
  selection: { readonly path?: string };
  action: { readonly id: string; readonly path?: string };
  palette: { readonly open: boolean; readonly text: string };
  keys: { readonly open: boolean };
  menu: Vim3DMenuRequest;
  view: { readonly view?: ViewState };
  display: { readonly display: Vim3DDisplayState };
  edit: Vim3DEditRequest;
  'open-graph': { readonly path?: string };
  message: { readonly text: string; readonly error?: boolean };
}

/** A row of the right-click menu. */
export interface Vim3DMenuItem {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
}

const DISPLAY_ACTIONS: Record<string, Vim3DDisplayToggle> = {
  'display.wireframe': 'wireframe', 'display.smooth': 'smooth', 'display.points': 'points', 'display.lights': 'lights',
  'display.lightGizmos': 'lightGizmos', 'display.textures': 'textures', 'display.axis': 'axis', 'display.grid': 'grid',
};
const VIEWS: Record<string, readonly [readonly [number, number, number], readonly [number, number, number]]> = {
  top: [[0, 1, 0], [0, 0, -1]], front: [[0, 0, 1], [0, 1, 0]], back: [[0, 0, -1], [0, 1, 0]],
  left: [[-1, 0, 0], [0, 1, 0]], right: [[1, 0, 0], [0, 1, 0]],
};
const CLICK = 4;

const FLY: Partial<Record<ViewAction, readonly [number, number, number]>> = {
  forward: [1, 0, 0], back: [-1, 0, 0], left: [0, -1, 0], right: [0, 1, 0], down: [0, 0, -1], up: [0, 0, 1],
};
const ENABLED_BY: Record<ViewAction, 'fly' | 'frame' | 'reset'> = {
  forward: 'fly', back: 'fly', left: 'fly', right: 'fly', down: 'fly', up: 'fly', frame: 'frame', reset: 'reset',
};
const EPSILON = 1e-6;

const browserScheduler: FrameScheduler = {
  request: callback => requestAnimationFrame(callback),
  cancel: handle => cancelAnimationFrame(handle),
};

function editable(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return !!element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName ?? ''));
}

/**
 * Orbit, pan, zoom, fly and frame navigation for a {@link Vim3DPlayer}.
 *
 * The first interaction copies the scene camera into {@link camera} and renders
 * through it, so playback keeps animating the scene without moving the view.
 * {@link reset} returns to the scene camera.
 */
const REPEATABLE = new Set([
  'camera.zoomIn', 'camera.zoomOut', 'select.next', 'select.previous',
  'timeline.next', 'timeline.previous', 'edit.undo', 'edit.redo',
]);

export class Vim3DViewControls {
  private viewCamera: PerspectiveCamera | OrthographicCamera = new PerspectiveCamera();
  get camera(): PerspectiveCamera | OrthographicCamera { return this.viewCamera; }
  private readonly target = new Vector3();
  private readonly keyTarget: EventTarget;
  private readonly scheduler: FrameScheduler;
  private readonly settings: Required<Pick<ViewControlsOptions, DragMode | 'fly' | 'frame' | 'reset'>>;
  private readonly keyMap = new Map<string, ViewAction>();
  private drags: readonly (readonly [DragMode, DragBinding])[];
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly keys = new Set<string>();
  private readonly removers: (() => void)[] = [];
  private drag?: { id: number; mode: DragMode; x: number; y: number };
  private flyHandle?: number;
  private flyTime?: number;
  private active = false;
  private disposed = false;
  private enabledKeys: boolean;
  private currentMode: Vim3DMode = 'normal';
  private selected?: string;
  private locked = false;
  private leftDrag?: DragMode;
  private flySpeed = 1;
  private right?: { id: number; x: number; y: number; moved: boolean; flew: boolean };
  private readonly listeners = new Map<string, Set<(event: never) => void>>();
  private readonly onEdit?: Vim3DEditHandler;
  readonly preset: Vim3DKeymapPreset;
  /** The hotkeys in force, for key sheets and the palette. */
  readonly keymap: readonly Vim3DKeyBinding[];
  private readonly keyActions = new Map<string, Vim3DKeyBinding>();
  /** Viewer-only drawing state (wireframe, lights, hidden objects, …). */
  readonly display: Vim3DDisplay;

  constructor(readonly player: Vim3DPlayer, private readonly element: HTMLElement, options: ViewControlsOptions = {}) {
    const { orbit = true, pan = true, zoom = true, fly = true, frame = true, reset = true } = options;
    this.settings = { orbit, pan, zoom, fly, frame, reset };
    const custom = options.bindings ?? {};
    const keys = { ...DEFAULT_VIEW_BINDINGS.keys, ...custom.keys };
    const keyOrder = (Object.keys(keys) as ViewAction[]).sort((a, b) => +(a in (custom.keys ?? {})) - +(b in (custom.keys ?? {})));
    for (const action of keyOrder) {
      if (!this.settings[ENABLED_BY[action]]) continue;
      for (const code of keys[action] ?? []) this.keyMap.set(code, action);
    }
    const drag = { ...DEFAULT_VIEW_BINDINGS.drag, ...custom.drag };
    this.drags = (Object.keys(drag) as DragMode[])
      .sort((a, b) => +(b in (custom.drag ?? {})) - +(a in (custom.drag ?? {})))
      .filter(mode => this.settings[mode])
      .flatMap(mode => (drag[mode] ?? []).map(binding => [mode, binding] as const));
    this.preset = options.preset ?? 'vi';
    this.enabledKeys = options.enabled ?? true;
    this.onEdit = options.onEdit;
    this.keymap = rebindKeymap(this.preset === 'vi' ? VI_KEYMAP : GAME_KEYMAP, options.keymap);
    for (const binding of this.keymap) for (const key of binding.keys) this.keyActions.set(key, binding);
    if (this.preset === 'vi' && !custom.drag) this.drags = this.drags.filter(([, binding]) => binding.button !== 2);
    this.display = new Vim3DDisplay(player);
    this.scheduler = options.scheduler ?? browserScheduler;
    this.keyTarget = options.keyTarget ?? element;
    if (!options.keyTarget && !element.hasAttribute('tabindex')) element.tabIndex = 0;
    element.style.touchAction = 'none';
    this.listen(element, 'pointerdown', this.onPointerDown);
    this.listen(element, 'pointermove', this.onPointerMove);
    this.listen(element, 'pointerup', this.onPointerUp);
    this.listen(element, 'pointercancel', this.onPointerUp);
    this.listen(element, 'wheel', this.onWheel, { passive: false });
    this.listen(element, 'contextmenu', this.onContextMenu);
    this.listen(this.keyTarget, 'keydown', this.onKeyDown);
    this.listen(this.keyTarget, 'keyup', this.onKeyUp);
    this.listen(this.keyTarget, 'blur', this.stopFlying);
  }

  get mode(): Vim3DMode {
    return this.currentMode;
  }

  get enabled(): boolean {
    return this.enabledKeys;
  }

  /** Whether editing keys and menu rows work: true when the host passed `onEdit`. */
  get editable(): boolean {
    return !!this.onEdit;
  }

  /** Turns keyboard handling on or off (pointer navigation keeps working). */
  setEnabled(enabled: boolean): void {
    this.enabledKeys = enabled;
    if (!enabled) this.stopFlying();
  }

  /** Subscribes to a controls event; returns the unsubscribe function. */
  on<K extends keyof Vim3DControlsEvents>(type: K, listener: (event: Vim3DControlsEvents[K]) => void): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, set = new Set());
    set.add(listener as (event: never) => void);
    return () => { set.delete(listener as (event: never) => void); };
  }

  emit<K extends keyof Vim3DControlsEvents>(type: K, event: Vim3DControlsEvents[K]): void {
    for (const listener of [...this.listeners.get(type) ?? []]) (listener as (event: Vim3DControlsEvents[K]) => void)(event);
  }

  /** Enters `mode`; editing modes need `onEdit`, and Escape (normal) always works. */
  setMode(mode: Vim3DMode): boolean {
    if ((mode === 'move' || mode === 'rotate' || mode === 'insert') && !this.onEdit) return false;
    const previous = this.currentMode;
    if (previous === mode) return true;
    if (previous === 'fly') this.stopFlying();
    this.currentMode = mode;
    if (previous === 'command') this.emit('palette', { open: false, text: '' });
    if (mode === 'command') this.emit('palette', { open: true, text: '' });
    this.emit('mode', { mode, previous });
    return true;
  }

  getSelection(): string | undefined {
    return this.selected;
  }

  /** Selects the object at `path` (a node path such as `/obj/geo1`), or clears the selection. */
  select(path: string | undefined): void {
    if (path === this.selected) return;
    this.selected = path;
    this.display.setSelection(path);
    this.emit('selection', { path });
    this.redraw();
  }

  /** Node paths of the scene's objects, in scene order, for j/k and completion. */
  objects(): string[] {
    const paths: string[] = [];
    this.player.adapter.scene.traverse(object => {
      if (object.name.startsWith('/obj/') && !paths.includes(object.name)) paths.push(object.name);
    });
    return paths;
  }

  /** Paths of the scene's cameras. */
  cameras(): string[] {
    return this.objects().filter(path => (this.player.adapter.getObject(path) as Camera | undefined)?.isCamera);
  }

  /** The object under a client-space point, if any. */
  pick(clientX: number, clientY: number): string | undefined {
    const camera = this.player.getRenderCamera();
    if (!camera) return undefined;
    const rect = this.element.getBoundingClientRect();
    const width = rect.width || this.element.clientWidth || 1, height = rect.height || this.height();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((clientX - rect.left) / width * 2 - 1, -(clientY - rect.top) / height * 2 + 1), camera);
    const { sky } = this.player.adapter.world;
    for (const hit of ray.intersectObject(this.player.adapter.scene, true)) {
      if (hit.object === sky || isDisplayHelper(hit.object)) continue;
      let path: string | undefined, visible = true;
      for (let node: typeof hit.object | null = hit.object; node; node = node.parent) {
        visible &&= node.visible;
        if (!path && node.name.startsWith('/obj/')) path = node.name;
      }
      if (path && visible) return path;
    }
    return undefined;
  }

  /** The right-click menu rows for `path` (the selection by default). */
  menuItems(path = this.selected): Vim3DMenuItem[] {
    const object = path ? this.player.adapter.getObject(path) : undefined;
    const hidden = !!path && this.display.state.hidden.includes(path);
    const has = !!path, edit = has && !!this.onEdit;
    return [
      { id: 'view.frame', label: has ? 'Frame' : 'Frame scene', enabled: true },
      { id: 'object.visible', label: hidden ? 'Show' : 'Hide', enabled: has },
      { id: 'object.attributes', label: 'Attributes', enabled: has },
      { id: 'object.copyPath', label: 'Copy path', enabled: has },
      { id: 'camera.lookThrough', label: 'Look through camera', enabled: !!(object as Camera | undefined)?.isCamera },
      { id: 'edit.move', label: 'Move', enabled: edit },
      { id: 'edit.rotate', label: 'Rotate', enabled: edit },
      { id: 'edit.reseed', label: 'Reseed', enabled: edit },
      { id: 'open-graph', label: 'Open graph', enabled: true },
    ];
  }

  /** Whether {@link runAction} would do something for `id` now. */
  canRun(id: string): boolean {
    const binding = this.keymap.find(entry => entry.id === id);
    return !(binding?.editing || id.startsWith('edit.')) || !!this.onEdit;
  }

  /** Runs a hotkey or menu action by id (see {@link VI_KEYMAP}); returns false if it is disabled or unknown. */
  runAction(id: string, path = this.selected): boolean {
    if (this.disposed || !this.canRun(id)) return false;
    const toggle = DISPLAY_ACTIONS[id];
    if (toggle) {
      this.display.toggle(toggle);
      this.displayChanged();
    } else if (!this.runOther(id, path)) {
      return false;
    }
    this.emit('action', { id, path });
    return true;
  }

  /** Sets viewer-only display switches and redraws. */
  setDisplay(state: Partial<Vim3DDisplayState>): void {
    this.display.set(state);
    this.displayChanged();
  }

  /** Looks from one of the axis views (`top`, `front`, `back`, `left`, `right`) at the target. */
  setAxisView(name: string): boolean {
    const view = VIEWS[name];
    if (!view || !this.takeOver()) return false;
    const distance = Math.max(this.camera.position.distanceTo(this.target), EPSILON);
    this.camera.position.copy(this.target).addScaledVector(new Vector3(...view[0]), distance);
    this.camera.up.set(...view[1]);
    this.camera.lookAt(this.target);
    this.update();
    return true;
  }

  /** Renders through a copy of the scene camera at `path`, leaving the scene untouched. */
  lookThrough(path: string): boolean {
    const camera = this.player.adapter.getObject(path) as Camera | undefined;
    if (!camera?.isCamera) return false;
    this.reset();
    const before = this.player.getRenderCamera;
    this.player.getRenderCamera = () => camera;
    try { this.takeOver(); } finally { this.player.getRenderCamera = before; }
    this.update();
    return true;
  }

  /** Frames the object at `path`, or the scene. */
  frame(path = this.selected): void {
    const object = path ? this.player.adapter.getObject(path) : undefined;
    if (!object) return this.frameScene();
    if (!this.takeOver()) return;
    this.player.adapter.scene.updateMatrixWorld();
    const box = new Box3().setFromObject(object);
    this.frameBox(box.isEmpty() ? new Box3().setFromCenterAndSize(object.getWorldPosition(new Vector3()), new Vector3(1, 1, 1)) : box);
  }

  /** A PNG of the current view as a data URL, if the renderer draws to a canvas. */
  screenshot(): string | undefined {
    const canvas = (this.player.renderer as { domElement?: HTMLCanvasElement }).domElement
      ?? (this.element instanceof HTMLCanvasElement ? this.element : undefined);
    this.player.redraw();
    try { return canvas?.toDataURL('image/png'); } catch { return undefined; }
  }

  getViewerState(): Vim3DViewerState {
    return { view: this.getView(), display: this.display.state, selection: this.selected, locked: this.locked };
  }

  setViewerState(state: Vim3DViewerState): void {
    this.display.set({ ...DEFAULT_DISPLAY, ...state.display });
    this.locked = !!state.locked;
    this.select(state.selection);
    if (state.view) this.setView(state.view);
    else this.reset();
    this.displayChanged();
  }

  /** Whether the view has left the scene camera. */
  get isActive(): boolean {
    return this.active;
  }

  /** The point orbit and zoom move around. */
  getTarget(): Vector3 {
    return this.target.clone();
  }

  redraw(): void {
    if (!this.disposed) this.player.redraw();
  }

  /** The current view, if it has left the scene camera; pass it to {@link setView} to restore it. */
  getView(): ViewState | undefined {
    if (!this.active) return undefined;
    const { near, far } = this.camera;
    return { position: this.camera.position.toArray(), target: this.target.toArray(), near, far,
      ...(this.camera instanceof OrthographicCamera && { zoom: this.camera.zoom }) };
  }

  /** Moves the view to look from `position` at `target`. */
  setView(view: ViewState): void {
    if (!this.takeOver()) return;
    this.camera.position.set(...view.position);
    this.target.set(...view.target);
    if (view.near !== undefined) this.camera.near = view.near;
    if (view.far !== undefined) this.camera.far = view.far;
    if (this.camera instanceof OrthographicCamera && view.zoom !== undefined) this.camera.zoom = view.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
    this.update();
  }

  /** Frames the visible scene from the current view direction. */
  frameScene(): void {
    if (this.takeOver()) this.frameBox(this.bounds());
  }

  private frameBox(box: Box3): void {
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new Sphere());
    const radius = Math.max(sphere.radius, EPSILON);
    const camera = this.camera;
    let distance: number;
    if (camera instanceof OrthographicCamera) {
      const height = camera.top - camera.bottom;
      const { clientWidth, clientHeight } = this.element;
      const aspect = this.player.getViewportAspect() ?? (clientWidth > 0 && clientHeight > 0 ? clientWidth / clientHeight
        : this.element instanceof HTMLCanvasElement && this.element.width > 0 && this.element.height > 0
          ? this.element.width / this.element.height : undefined);
      const width = aspect === undefined ? camera.right - camera.left : height * aspect;
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.bottom = -height / 2;
      camera.top = height / 2;
      camera.zoom = Math.min(width, height) / (2 * radius * 1.05);
      distance = Math.max(camera.position.distanceTo(this.target), radius * 2);
    } else {
      const vertical = camera.fov * Math.PI / 180;
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
      distance = radius / Math.sin(Math.min(vertical, horizontal) / 2);
    }
    const forward = this.camera.getWorldDirection(new Vector3());
    this.target.copy(sphere.center);
    this.camera.position.copy(sphere.center).addScaledVector(forward, -distance);
    if (this.camera.far < distance + radius) this.camera.far = (distance + radius) * 2;
    if (this.camera.near > (distance - radius) / 2) this.camera.near = Math.max((distance - radius) / 2, distance / 1000);
    this.camera.updateProjectionMatrix();
    this.update();
  }

  /** Returns to the scene camera (R). */
  reset(): void {
    this.stopFlying();
    this.drag = undefined;
    if (!this.active || this.disposed) return;
    this.active = false;
    this.player.setViewCamera(undefined);
    this.player.redraw();
    this.emit('view', { view: undefined });
  }

  dispose(): void {
    if (this.disposed) return;
    this.stopFlying();
    this.display.dispose();
    this.listeners.clear();
    for (const remove of this.removers) remove();
    this.removers.length = 0;
    this.disposed = true;
  }

  private listen<E extends Event>(target: EventTarget, type: string, handler: (event: E) => void,
    options?: AddEventListenerOptions): void {
    const listener = handler as EventListener;
    target.addEventListener(type, listener, options);
    this.removers.push(() => target.removeEventListener(type, listener, options));
  }

  private takeOver(): boolean {
    if (this.active) return true;
    const source = this.player.getRenderCamera();
    if (!source) return false;
    const position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
    source.updateWorldMatrix(true, false);
    source.matrixWorld.decompose(position, rotation, scale);
    if (source instanceof OrthographicCamera) {
      if (!(this.viewCamera instanceof OrthographicCamera)) this.viewCamera = new OrthographicCamera();
      this.viewCamera.copy(source);
    } else if (!(this.viewCamera instanceof PerspectiveCamera)) {
      this.viewCamera = new PerspectiveCamera();
    }
    const camera = this.viewCamera;
    if (source instanceof PerspectiveCamera && camera instanceof PerspectiveCamera) {
      camera.fov = source.fov;
      camera.near = source.near;
      camera.far = source.far;
      camera.zoom = source.zoom;
      camera.aspect = source.aspect;
    }
    camera.up.set(0, 1, 0);
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
    camera.updateProjectionMatrix();
    const forward = new Vector3(0, 0, -1).applyQuaternion(rotation);
    const box = this.bounds();
    let distance = 0;
    if (!box.isEmpty()) {
      const center = box.getCenter(new Vector3());
      distance = center.clone().sub(position).dot(forward);
      if (distance <= EPSILON) distance = center.distanceTo(position);
    }
    this.target.copy(position).addScaledVector(forward, distance > EPSILON ? distance : 10);
    if (source instanceof OrthographicCamera) {
      const focus = isometricTarget(source);
      if (focus) this.target.copy(focus);
    }
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
    this.player.setViewCamera(camera);
    this.active = true;
    return true;
  }

  /** World bounds of every visible drawable, including lines and curves. */
  private bounds(): Box3 {
    const box = new Box3(), part = new Box3();
    const { sky } = this.player.adapter.world;
    this.player.adapter.scene.updateMatrixWorld();
    this.player.adapter.scene.traverseVisible(object => {
      if (object === sky || isDisplayHelper(object)) return;
      const geometry = (object as { geometry?: BufferGeometry }).geometry;
      if (!geometry?.attributes?.position) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.union(part.copy(geometry.boundingBox!).applyMatrix4(object.matrixWorld));
    });
    return box;
  }

  private update(): void {
    this.camera.updateMatrixWorld();
    this.player.redraw();
    this.emit('view', { view: this.getView() });
  }

  private displayChanged(): void {
    this.emit('display', { display: this.display.state });
    this.redraw();
  }

  private edit(request: Vim3DEditRequest): boolean {
    if (!this.onEdit) return false;
    this.emit('edit', request);
    const report = (result: Vim3DEditResult | void) => {
      if (result && !result.ok) this.emit('message', { text: result.error ?? `${request.action} failed`, error: true });
    };
    const fail = (error: unknown) => report({ ok: false, error: error instanceof Error ? error.message : String(error) });
    try {
      const result = this.onEdit(request);
      if (result instanceof Promise) result.then(report, fail);
      else report(result as Vim3DEditResult | void);
    } catch (error) {
      fail(error);
    }
    return true;
  }

  private step(delta: number): void {
    this.player.pause();
    this.player.step(delta);
  }

  private runOther(id: string, path: string | undefined): boolean {
    const objects = () => this.objects().filter(entry => !this.cameras().includes(entry));
    const cycle = (delta: number) => {
      const list = objects();
      if (!list.length) return;
      const index = this.selected ? list.indexOf(this.selected) : -1;
      this.select(list[(index + delta + list.length) % list.length] ?? list[0]);
    };
    switch (id) {
    case 'palette.open': return this.setMode('command');
    case 'mode.normal': return this.setMode('normal');
    case 'keys.show': this.emit('keys', { open: true }); return true;
    case 'select.previous': cycle(-1); return true;
    case 'select.next': cycle(1); return true;
    case 'select.mode': return this.setMode(this.currentMode === 'select' ? 'normal' : 'select');
    case 'fly.toggle': return this.setMode(this.currentMode === 'fly' ? 'normal' : 'fly');
    case 'view.frame': this.frame(path); return true;
    case 'camera.reset': this.reset(); return true;
    case 'camera.top': return this.setAxisView('top');
    case 'camera.lock': this.locked = !this.locked; this.emit('message', { text: this.locked ? 'camera locked' : 'camera unlocked' }); return true;
    case 'camera.resetUp':
      if (!this.takeOver()) return false;
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.target);
      this.update();
      return true;
    case 'camera.zoomIn': case 'camera.zoomOut':
      if (!this.takeOver()) return false;
      this.dolly(id === 'camera.zoomIn' ? 0.8 : 1.25);
      this.update();
      return true;
    case 'camera.lookThrough': return !!path && this.lookThrough(path);
    case 'drag.zoom': case 'drag.pan': {
      const mode = id === 'drag.zoom' ? 'zoom' : 'pan';
      this.leftDrag = this.leftDrag === mode ? undefined : mode;
      this.emit('message', { text: `left drag ${this.leftDrag ?? 'orbits'}` });
      return true;
    }
    case 'display.default': this.setDisplay({ ...DEFAULT_DISPLAY, hidden: this.display.state.hidden }); return true;
    case 'timeline.toggle': if (this.player.isPlaying) this.player.pause(); else this.player.play(); return true;
    case 'timeline.previous': this.step(-1); return true;
    case 'timeline.next': this.step(1); return true;
    case 'screenshot': {
      const url = this.screenshot();
      if (!url) return false;
      const link = Object.assign(document.createElement('a'), { href: url, download: `vim3d-${this.player.getFrame()}.png` });
      link.click();
      return true;
    }
    case 'object.visible':
      if (!path) return false;
      this.display.setHidden(path, !this.display.state.hidden.includes(path));
      this.displayChanged();
      return true;
    case 'object.attributes': return !!path;
    case 'object.copyPath':
      if (!path) return false;
      void globalThis.navigator?.clipboard?.writeText(path).catch((): undefined => undefined);
      return true;
    case 'open-graph': this.emit('open-graph', { path }); return true;
    case 'edit.move': case 'edit.rotate': case 'edit.insert': {
      const mode = id.slice(5) as 'move' | 'rotate' | 'insert';
      this.edit({ action: mode, path });
      return this.setMode(this.currentMode === mode ? 'normal' : mode);
    }
    case 'edit.undo': return this.edit({ action: 'undo' });
    case 'edit.redo': return this.edit({ action: 'redo' });
    case 'edit.reseed': return this.edit({ action: 'reseed', path });
    default: return false;
    }
  }

  /** Arrow/PageUp/PageDown in move or rotate mode: asks the host to nudge the selection. */
  private nudge(event: KeyboardEvent): boolean {
    const mode = this.currentMode;
    if ((mode !== 'move' && mode !== 'rotate') || !this.selected) return false;
    const axis = ({ ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0],
      PageUp: [0, 0, -1], PageDown: [0, 0, 1] } as Record<string, [number, number, number]>)[event.key];
    if (!axis) return false;
    const step = (mode === 'rotate' ? 15 : 1) * (event.shiftKey ? 0.1 : 1);
    return this.edit({ action: 'nudge', mode, path: this.selected,
      delta: axis.map(value => value * step) as [number, number, number] });
  }

  private flying(): boolean {
    return this.preset === 'game' || this.currentMode === 'fly' || !!this.right;
  }

  private look(dx: number, dy: number): void {
    const distance = Math.max(this.camera.position.distanceTo(this.target), EPSILON);
    const forward = this.target.clone().sub(this.camera.position).normalize();
    const up = new Vector3(0, 1, 0);
    const side = forward.clone().cross(up).normalize();
    forward.applyAxisAngle(up, -Math.PI * dx / this.height());
    const pitched = forward.clone().applyAxisAngle(side, -Math.PI * dy / this.height());
    if (Math.abs(pitched.dot(up)) < 0.99) forward.copy(pitched);
    this.target.copy(this.camera.position).addScaledVector(forward, distance);
    this.camera.lookAt(this.target);
  }

  private height(): number {
    return this.element.clientHeight || 1;
  }

  private orbit(dx: number, dy: number): void {
    const up = this.camera.up.clone().normalize();
    const toYUp = new Quaternion().setFromUnitVectors(up, new Vector3(0, 1, 0));
    const offset = this.camera.position.clone().sub(this.target).applyQuaternion(toYUp);
    const spherical = new Spherical().setFromVector3(offset);
    spherical.theta -= 2 * Math.PI * dx / this.height();
    spherical.phi = Math.min(Math.PI - EPSILON, Math.max(EPSILON, spherical.phi - 2 * Math.PI * dy / this.height()));
    offset.setFromSpherical(spherical).applyQuaternion(toYUp.invert());
    this.camera.position.copy(this.target).add(offset);
    this.camera.lookAt(this.target);
  }

  private pan(dx: number, dy: number): void {
    const camera = this.camera;
    const span = camera instanceof OrthographicCamera ? camera.top - camera.bottom :
      2 * camera.position.distanceTo(this.target) * Math.tan(camera.fov * Math.PI / 360);
    const scale = span / camera.zoom / this.height();
    this.camera.updateMatrix();
    const right = new Vector3().setFromMatrixColumn(this.camera.matrix, 0).multiplyScalar(-dx * scale);
    const up = new Vector3().setFromMatrixColumn(this.camera.matrix, 1).multiplyScalar(dy * scale);
    const move = right.add(up);
    this.camera.position.add(move);
    this.target.add(move);
  }

  private dolly(factor: number): void {
    if (this.camera instanceof OrthographicCamera) {
      this.camera.zoom = Math.min(1 / EPSILON, Math.max(EPSILON, this.camera.zoom / factor));
      this.camera.updateProjectionMatrix();
      return;
    }
    const offset = this.camera.position.clone().sub(this.target);
    const length = Math.max(offset.length() * factor, this.camera.near, EPSILON);
    this.camera.position.copy(this.target).add(offset.setLength(length));
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    const id = event.pointerId ?? 0;
    this.pointers.set(id, { x: event.clientX, y: event.clientY });
    if (this.keyTarget === this.element) this.element.focus({ preventScroll: true });
    if (this.pointers.size > 1) {
      this.drag = undefined;
      return;
    }
    if (this.preset === 'vi' && event.button === 2 && !this.drags.some(([, binding]) => binding.button === 2)) {
      this.right = { id, x: event.clientX, y: event.clientY, moved: false, flew: false };
      this.element.setPointerCapture?.(id);
      event.preventDefault();
      return;
    }
    if (event.button === 0 && this.currentMode === 'select' && !event.shiftKey && !event.altKey) {
      this.select(this.pick(event.clientX, event.clientY));
      return;
    }
    const plain = event.button === 0 && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
    const mode = plain && this.leftDrag ? this.leftDrag : this.drags.find(([, binding]) => binding.button === event.button
      && !!binding.shift === event.shiftKey && !!binding.alt === event.altKey
      && !!binding.ctrl === event.ctrlKey && !!binding.meta === event.metaKey)?.[0];
    if (!mode) return;
    this.drag = { id, mode, x: event.clientX, y: event.clientY };
    this.element.setPointerCapture?.(id);
    event.preventDefault();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const id = event.pointerId ?? 0;
    const previous = this.pointers.get(id);
    if (!previous) return;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const other = a === previous ? b : a;
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      this.pointers.set(id, { x: event.clientX, y: event.clientY });
      if ((!this.settings.zoom && !this.settings.pan) || !this.takeOver()) return;
      if (this.settings.zoom && before > 0 && after > 0) this.dolly(before / after);
      if (this.settings.pan) this.pan((event.clientX - previous.x) / 2, (event.clientY - previous.y) / 2);
      this.update();
      return;
    }
    this.pointers.set(id, { x: event.clientX, y: event.clientY });
    const right = this.right;
    if (right?.id === id) {
      const dx = event.clientX - right.x, dy = event.clientY - right.y;
      if (!right.moved && Math.hypot(dx, dy) < CLICK) return;
      right.moved = true;
      right.x = event.clientX;
      right.y = event.clientY;
      if (this.locked || !this.takeOver()) return;
      this.look(dx, dy);
      this.update();
      return;
    }
    if (this.locked) return;
    const drag = this.drag;
    if (!drag || drag.id !== id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if ((!dx && !dy) || !this.takeOver()) return;
    if (drag.mode === 'orbit') this.orbit(dx, dy);
    else if (drag.mode === 'pan') this.pan(dx, dy);
    else this.dolly(Math.exp((dy - dx) * 4 / this.height()));
    this.update();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const id = event.pointerId ?? 0;
    this.pointers.delete(id);
    if (this.drag?.id === id) this.drag = undefined;
    const right = this.right;
    if (right?.id === id) {
      this.right = undefined;
      if (this.currentMode !== 'fly') this.stopFlying();
      if (!right.moved && !right.flew && event.type === 'pointerup') {
        const path = this.pick(event.clientX, event.clientY);
        if (path) this.select(path);
        this.emit('menu', { path, clientX: event.clientX, clientY: event.clientY });
      }
    }
    if (this.element.hasPointerCapture?.(id)) this.element.releasePointerCapture(id);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.right || (this.currentMode === 'fly' && this.preset === 'vi')) {
      event.preventDefault();
      this.flySpeed = Math.min(64, Math.max(1 / 64, this.flySpeed * Math.exp(-Math.sign(event.deltaY) * 0.2)));
      return;
    }
    if (!this.settings.zoom || this.locked) return;
    event.preventDefault();
    if (!event.deltaY || !this.takeOver()) return;
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.height() : 1);
    this.dolly(Math.exp(Math.max(-100, Math.min(100, pixels)) * 0.002));
    this.update();
  };

  private readonly onContextMenu = (event: Event): void => {
    if (this.settings.pan || this.preset === 'vi') event.preventDefault();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabledKeys || event.ctrlKey || event.metaKey || event.altKey || editable(event.target)) return;
    if (event.key === 'Escape') {
      if (this.currentMode === 'normal') {
        this.emit('keys', { open: false });
        return;
      }
      event.preventDefault();
      this.runAction('mode.normal');
      return;
    }
    if (this.currentMode === 'command') return;
    const action = this.keyMap.get(event.code);
    const binding = this.keyActions.get(event.key ?? '');
    if (this.nudge(event)) {
      event.preventDefault();
      return;
    }
    if (!action || (FLY[action] ? !this.flying() : this.preset === 'vi')) {
      if (binding && this.canRun(binding.id)) {
        event.preventDefault();
        if (!event.repeat || REPEATABLE.has(binding.id)) this.runAction(binding.id);
      }
      return;
    }
    event.preventDefault();
    if (action === 'frame') this.frame();
    else if (action === 'reset') this.reset();
    else if (this.locked) return;
    else {
      if (this.right) this.right.flew = this.right.moved = true;
      this.keys.add(event.code);
      if (this.flyHandle === undefined && this.takeOver()) {
        this.flyTime = undefined;
        this.flyHandle = this.scheduler.request(this.fly);
      }
    }
  };

  private shift = false;

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.shift = event.shiftKey;
    this.keys.delete(event.code);
  };

  private readonly stopFlying = (): void => {
    this.keys.clear();
    if (this.flyHandle !== undefined) this.scheduler.cancel(this.flyHandle);
    this.flyHandle = undefined;
  };

  private readonly fly = (time: number): void => {
    this.flyHandle = undefined;
    if (!this.keys.size || this.disposed) return;
    const elapsed = this.flyTime === undefined ? 1 / 60 : Math.min((time - this.flyTime) / 1000, 0.1);
    this.flyTime = time;
    let forward = 0, right = 0, up = 0;
    for (const key of this.keys) {
      const [f, r, u] = FLY[this.keyMap.get(key)!] ?? [0, 0, 0];
      forward += f;
      right += r;
      up += u;
    }
    if (forward || right || up) {
      const fast = [...this.keys].some(key => key.startsWith('Shift')) || this.shift ? 4 : 1;
      const speed = Math.max(this.camera.position.distanceTo(this.target), 1) * 0.75 * this.flySpeed * fast;
      this.camera.updateMatrix();
      const move = this.camera.getWorldDirection(new Vector3()).multiplyScalar(forward)
        .add(new Vector3().setFromMatrixColumn(this.camera.matrix, 0).multiplyScalar(right))
        .addScaledVector(this.camera.up, up)
        .setLength(speed * elapsed);
      this.camera.position.add(move);
      this.target.add(move);
      this.update();
    }
    this.flyHandle = this.scheduler.request(this.fly);
  };
}
