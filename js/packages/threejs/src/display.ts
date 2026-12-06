import {
  AmbientLight, AxesHelper, Box3, BoxHelper, type BufferGeometry, DirectionalLight, DirectionalLightHelper, GridHelper, type Light,
  type Material, Mesh, type Object3D, PointLight, PointLightHelper, Points, PointsMaterial, SpotLight, SpotLightHelper,
} from 'three';

import type { Vim3DPlayer } from './player.js';

/** Viewer-only drawing switches; none of them write to the scene. */
export interface Vim3DDisplayState {
  readonly wireframe: boolean;
  readonly points: boolean;
  readonly smooth: boolean;
  readonly lights: boolean;
  readonly lightGizmos: boolean;
  readonly textures: boolean;
  readonly axis: boolean;
  readonly grid: boolean;
  /** Node paths hidden in this view only. */
  readonly hidden: readonly string[];
}

export type Vim3DDisplayToggle = Exclude<keyof Vim3DDisplayState, 'hidden'>;

export const DEFAULT_DISPLAY: Vim3DDisplayState = {
  wireframe: false, points: false, smooth: true, lights: true, lightGizmos: false, textures: true,
  axis: false, grid: false, hidden: [],
};

type Shaded = Material & { wireframe?: boolean; flatShading?: boolean; map?: unknown };
const HELPER = 'vim3dHelper';

/** Marks `object` as viewer furniture: skipped by framing, picking and bounds. */
export function isDisplayHelper(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (node.userData[HELPER]) return true;
  return false;
}

/**
 * Applies a {@link Vim3DDisplayState} to a player's scene before every render, so it survives each
 * frame's snapshot, and outlines the selected object.
 */
export class Vim3DDisplay {
  private current: Vim3DDisplayState = DEFAULT_DISPLAY;
  private selection?: string;
  private readonly helpers = new Map<string, Object3D>();
  private readonly points = new WeakMap<Mesh, Points>();
  private readonly maps = new WeakMap<Material, unknown>();
  private readonly hiddenObjects = new Set<Object3D>();
  private readonly unlit = new Set<Light>();
  private readonly lightHelpers = new Map<Light, Object3D>();
  private readonly removeHook: () => void;

  constructor(private readonly player: Vim3DPlayer) {
    this.removeHook = player.addRenderHook({ beforeRender: () => this.apply() });
  }

  get state(): Vim3DDisplayState {
    return this.current;
  }

  set(state: Partial<Vim3DDisplayState>): void {
    this.current = { ...this.current, ...state };
  }

  toggle(key: Vim3DDisplayToggle): boolean {
    this.set({ [key]: !this.current[key] });
    return this.current[key];
  }

  setHidden(path: string, hidden: boolean): void {
    const rest = this.current.hidden.filter(entry => entry !== path);
    this.set({ hidden: hidden ? [...rest, path] : rest });
  }

  setSelection(path: string | undefined): void {
    this.selection = path;
  }

  dispose(): void {
    this.current = DEFAULT_DISPLAY;
    this.selection = undefined;
    this.apply();
    this.removeHook();
    for (const helper of [...this.helpers.values(), ...this.lightHelpers.values()]) helper.removeFromParent();
  }

  private helper<T extends Object3D>(name: string, show: boolean, make: () => T): T | undefined {
    let helper = this.helpers.get(name) as T | undefined;
    if (!show) {
      helper?.removeFromParent();
      return undefined;
    }
    if (!helper) {
      helper = make();
      helper.userData[HELPER] = true;
      this.helpers.set(name, helper);
    }
    if (!helper.parent) this.player.adapter.scene.add(helper);
    return helper;
  }

  private apply(): void {
    const state = this.current;
    const scene = this.player.adapter.scene;
    const hidden = new Set(state.hidden);
    const lights: Light[] = [];
    scene.traverse(object => {
      if (isDisplayHelper(object)) return;
      if (hidden.has(object.name)) {
        object.visible = false;
        this.hiddenObjects.add(object);
      } else if (this.hiddenObjects.delete(object)) object.visible = true;
      if ((object as Light).isLight) lights.push(object as Light);
      if (object instanceof Mesh) this.shade(object);
    });
    for (const light of lights) {
      if (!state.lights && light.visible) {
        light.visible = false;
        this.unlit.add(light);
      } else if (state.lights && this.unlit.delete(light)) light.visible = true;
    }
    for (const light of this.unlit) if (!lights.includes(light)) this.unlit.delete(light);
    this.helper('unlit', !state.lights, () => new AmbientLight(0xffffff, 2.5));
    this.helper('axis', state.axis, () => new AxesHelper(this.size()));
    this.helper('grid', state.grid, () => new GridHelper(this.size() * 2, 20));
    for (const [light, helper] of this.lightHelpers) {
      if (!state.lightGizmos || !lights.includes(light)) {
        helper.removeFromParent();
        this.lightHelpers.delete(light);
      }
    }
    if (state.lightGizmos) {
      for (const light of lights) {
        let helper = this.lightHelpers.get(light);
        if (!helper) {
          helper = light instanceof PointLight ? new PointLightHelper(light, 0.5)
            : light instanceof SpotLight ? new SpotLightHelper(light)
              : light instanceof DirectionalLight ? new DirectionalLightHelper(light) : undefined;
          if (!helper) continue;
          helper.userData[HELPER] = true;
          this.lightHelpers.set(light, helper);
          scene.add(helper);
        }
        (helper as { update?: () => void }).update?.();
      }
    }
    const selected = this.selection ? this.player.adapter.getObject(this.selection) : undefined;
    const box = this.helper('selection', !!selected, () => new BoxHelper(undefined, 0xffcc00));
    if (box && selected) box.setFromObject(selected);
  }

  private shade(mesh: Mesh): void {
    const state = this.current;
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Shaded[]) {
      if ('wireframe' in material && material.wireframe !== state.wireframe) material.wireframe = state.wireframe;
      if ('flatShading' in material && material.flatShading === state.smooth) {
        material.flatShading = !state.smooth;
        material.needsUpdate = true;
      }
      if ('map' in material) {
        if (!state.textures && material.map) {
          this.maps.set(material, material.map);
          material.map = null;
          material.needsUpdate = true;
        } else if (state.textures && !material.map && this.maps.has(material)) {
          material.map = this.maps.get(material);
          this.maps.delete(material);
          material.needsUpdate = true;
        }
      }
      material.visible = !state.points;
    }
    let points = this.points.get(mesh);
    if (state.points && !points) {
      points = new Points(mesh.geometry as BufferGeometry, new PointsMaterial({ size: 3, sizeAttenuation: false }));
      points.userData[HELPER] = true;
      this.points.set(mesh, points);
    }
    if (points) {
      points.geometry = mesh.geometry;
      if (state.points && points.parent !== mesh) mesh.add(points);
      if (!state.points) points.removeFromParent();
    }
  }

  private size(): number {
    const box = new Box3();
    this.player.adapter.scene.traverseVisible(object => {
      if (!isDisplayHelper(object) && (object as Mesh).geometry) box.expandByObject(object, false);
    });
    return box.isEmpty() ? 10 : Math.max(1, Math.ceil(box.getSize(box.min).length()));
  }
}
