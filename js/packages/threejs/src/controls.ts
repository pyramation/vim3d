import { Box3, type BufferGeometry, OrthographicCamera, PerspectiveCamera, Quaternion, Sphere, Spherical, Vector3 } from 'three';

import { isometricTarget } from './isometric.js';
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
  readonly keyTarget?: EventTarget;
  readonly scheduler?: FrameScheduler;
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
export class Vim3DViewControls {
  private viewCamera: PerspectiveCamera | OrthographicCamera = new PerspectiveCamera();
  get camera(): PerspectiveCamera | OrthographicCamera { return this.viewCamera; }
  private readonly target = new Vector3();
  private readonly keyTarget: EventTarget;
  private readonly scheduler: FrameScheduler;
  private readonly settings: Required<Pick<ViewControlsOptions, DragMode | 'fly' | 'frame' | 'reset'>>;
  private readonly keyMap = new Map<string, ViewAction>();
  private readonly drags: readonly (readonly [DragMode, DragBinding])[];
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly keys = new Set<string>();
  private readonly removers: (() => void)[] = [];
  private drag?: { id: number; mode: DragMode; x: number; y: number };
  private flyHandle?: number;
  private flyTime?: number;
  private active = false;
  private disposed = false;

  constructor(private readonly player: Vim3DPlayer, private readonly element: HTMLElement, options: ViewControlsOptions = {}) {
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
    if (!this.takeOver()) return;
    const box = this.bounds();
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
  }

  dispose(): void {
    if (this.disposed) return;
    this.stopFlying();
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
      if (object === sky) return;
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
    const mode = this.drags.find(([, binding]) => binding.button === event.button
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
    if (this.element.hasPointerCapture?.(id)) this.element.releasePointerCapture(id);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.settings.zoom) return;
    event.preventDefault();
    if (!event.deltaY || !this.takeOver()) return;
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.height() : 1);
    this.dolly(Math.exp(Math.max(-100, Math.min(100, pixels)) * 0.002));
    this.update();
  };

  private readonly onContextMenu = (event: Event): void => {
    if (this.settings.pan) event.preventDefault();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || editable(event.target)) return;
    const action = this.keyMap.get(event.code);
    if (!action) return;
    event.preventDefault();
    if (action === 'frame') this.frameScene();
    else if (action === 'reset') this.reset();
    else {
      this.keys.add(event.code);
      if (this.flyHandle === undefined && this.takeOver()) {
        this.flyTime = undefined;
        this.flyHandle = this.scheduler.request(this.fly);
      }
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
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
      const speed = Math.max(this.camera.position.distanceTo(this.target), 1) * 0.75;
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
