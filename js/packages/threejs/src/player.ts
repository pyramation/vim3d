import { type CompiledScene, type Diagnostic, evaluateFrame, type FrameSnapshot,
  type LiveChannelInput, type Result } from '@vim3d/core';
import { type Camera, OrthographicCamera, PerspectiveCamera, Vector2, WebGLRenderer } from 'three';

import { isometricTarget } from './isometric.js';
import { pluginsNeedPipeline, pluginsNeedReversedDepth, type Vim3DRenderPlugin } from './plugins.js';
import { type FrameRenderer, type PresentationOptions, Vim3DPresentation } from './presentation.js';
import { type TagVisibility, Vim3DThreeScene } from './scene.js';
import type { TextureLoaderFunction } from './textures.js';
import type { EnvironmentLoader } from './world.js';

export type { FrameRenderer } from './presentation.js';

export interface FrameScheduler {
  request(callback: (timestamp: number) => void): number;
  cancel(handle: number): void;
}

export interface LiveChannelProvider {
  readonly ports?: readonly string[];
  sample(frame: number, time: number): LiveChannelInput;
}

export interface PlayerRenderHook {
  readonly beforeRender: () => void;
  readonly dispose?: () => void;
}

export interface PlayerOptions extends PresentationOptions {
  readonly canvas?: HTMLCanvasElement | OffscreenCanvas;
  readonly renderer?: FrameRenderer;
  readonly camera?: string | Camera;
  readonly scheduler?: FrameScheduler;
  readonly fps?: number;
  readonly loop?: boolean;
  readonly liveChannels?: Readonly<Record<string, LiveChannelProvider>>;
  readonly onFrame?: (snapshot: FrameSnapshot) => void;
  readonly onDiagnostics?: (diagnostics: readonly Diagnostic[]) => void;
  /** Loads non-builtin texture assets; defaults to three's TextureLoader in browsers. */
  readonly loadTexture?: TextureLoaderFunction;
  readonly loadEnvironment?: EnvironmentLoader;
  /** Enable WebGL2 reversed depth buffer when creating the owned WebGLRenderer. */
  readonly reversedDepthBuffer?: boolean;
  /** Tags to show or hide over what the scene authored (`hide`, `show`); see `Vim3DThreeScene.setTagVisibility`. */
  readonly tagVisibility?: TagVisibility;
}

const browserScheduler: FrameScheduler = {
  request: callback => globalThis.requestAnimationFrame(callback),
  cancel: handle => globalThis.cancelAnimationFrame(handle),
};

function assertFps(fps: number): void {
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('Playback FPS must be finite and positive');
}

export class Vim3DPlayer {
  readonly adapter: Vim3DThreeScene;
  readonly renderer: FrameRenderer;
  private readonly presentation: Vim3DPresentation;
  private readonly ownedRenderer?: WebGLRenderer;
  private readonly scheduler: FrameScheduler;
  private readonly rendererSize = new Vector2();
  private readonly liveChannels = new Map<string, LiveChannelProvider>();
  private readonly renderHooks = new Set<PlayerRenderHook>();
  private fps: number;
  private loop: boolean;
  private frame = 0;
  private rendered = false;
  private playing = false;
  private disposed = false;
  private handle?: number;
  private startTime?: number;
  private startFrame = 0;
  private viewCamera?: PerspectiveCamera | OrthographicCamera;
  private sceneAO?: FrameSnapshot['ambientOcclusion'];
  private lastSnapshot?: FrameSnapshot;

  constructor(private readonly scene: CompiledScene, private readonly options: PlayerOptions) {
    this.fps = options.fps ?? scene.fps;
    assertFps(this.fps);
    this.loop = options.loop ?? false;
    const redraw = () => { if (!this.disposed) this.redraw(); };
    this.adapter = new Vim3DThreeScene({ tagVisibility: options.tagVisibility, loadTexture: options.loadTexture, loadEnvironment: options.loadEnvironment,
      onEnvironmentChange: redraw, onMediaChange: redraw });
    this.scheduler = options.scheduler ?? browserScheduler;
    if (!options.renderer) {
      if (!options.canvas) throw new Error('A canvas or custom renderer is required');
      const plugins = options.plugins ?? [];
      const reversedDepthBuffer = options.reversedDepthBuffer ?? pluginsNeedReversedDepth(plugins);
      const usesPipeline = pluginsNeedPipeline(plugins);
      this.ownedRenderer = new WebGLRenderer({
        canvas: options.canvas,
        antialias: !usesPipeline,
        ...(reversedDepthBuffer && { reversedDepthBuffer: true }),
      });
    }
    this.renderer = options.renderer ?? this.ownedRenderer;
    this.presentation = new Vim3DPresentation(this.adapter, this.renderer, options);
    for (const [name, provider] of Object.entries(options.liveChannels ?? {})) {
      this.liveChannels.set(name, provider);
    }
  }

  setLiveChannel(name: string, provider: LiveChannelProvider | undefined): void {
    this.assertActive();
    if (provider) this.liveChannels.set(name, provider);
    else this.liveChannels.delete(name);
  }

  getFrame(): number {
    return this.frame;
  }

  setFps(fps: number): void {
    assertFps(fps);
    this.fps = fps;
    this.startTime = undefined;
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    this.startTime = undefined;
  }

  renderFrame(frame: number): Result<FrameSnapshot> {
    this.assertActive();
    const result = this.draw(frame);
    if ('value' in result) this.startTime = undefined;
    return result;
  }

  seek(frame: number): Result<FrameSnapshot> {
    return this.renderFrame(frame);
  }

  step(delta = 1): Result<FrameSnapshot> {
    if (!Number.isSafeInteger(delta)) throw new RangeError('Frame delta must be a safe integer');
    return this.renderFrame(this.boundFrame(this.frame + delta));
  }

  /** Whether playback is running. */
  get isPlaying(): boolean {
    return this.playing;
  }

  play(): void {
    this.assertActive();
    if (this.playing) return;
    this.playing = true;
    this.startTime = undefined;
    try {
      if (!this.rendered && 'diagnostics' in this.draw(this.frame)) {
        this.pause();
        return;
      }
      if (this.playing) this.handle = this.scheduler.request(this.tick);
    } catch (error) {
      this.pause();
      throw error;
    }
  }

  pause(): void {
    this.playing = false;
    if (this.handle !== undefined) {
      this.scheduler.cancel(this.handle);
      this.handle = undefined;
    }
  }

  stop(): Result<FrameSnapshot> {
    this.pause();
    return this.renderFrame(0);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pause();
    for (const hook of this.renderHooks) hook.dispose?.();
    this.renderHooks.clear();
    this.presentation.dispose();
    this.adapter.dispose();
    this.ownedRenderer?.dispose();
  }

  /** Registers a render plugin on this player's presentation pipeline. Returns an unsubscribe function. */
  addPlugin(plugin: Vim3DRenderPlugin): () => void {
    this.assertActive();
    return this.presentation.addPlugin(plugin);
  }

  /** Runs before each presentation, including camera-only redraws. Returns an unsubscribe function. */
  addRenderHook(hook: PlayerRenderHook): () => void {
    this.assertActive();
    this.renderHooks.add(hook);
    return () => { this.renderHooks.delete(hook); };
  }

  /** Renders through `camera` instead of the scene camera until cleared with `undefined`. */
  setViewCamera(camera: PerspectiveCamera | OrthographicCamera | undefined): void {
    this.assertActive();
    this.viewCamera = camera;
  }

  /** The camera the next frame renders through: the view camera, else the scene camera. */
  getRenderCamera(): Camera | undefined {
    return this.viewCamera ?? this.getSceneCamera();
  }

  /** The selected scene or host camera, ignoring the interactive view override. */
  getSceneCamera(): Camera | undefined {
    const choice = this.options.camera ?? this.scene.view?.camera;
    if (typeof choice === 'object') return choice;
    return this.adapter.getCamera(choice?.startsWith('/') || choice === undefined ? choice : '/obj/' + choice);
  }

  /** Re-renders the current frame without evaluating it, e.g. after moving the view camera. */
  redraw(): void {
    this.assertActive();
    if (!this.rendered) return;
    const camera = this.getRenderCamera();
    if (camera) this.present(camera);
  }

  /** The renderer's width-to-height ratio, if it reports a positive size. */
  getViewportAspect(): number | undefined {
    const size = this.renderer.getSize?.(this.rendererSize);
    return size && size.x > 0 && size.y > 0 ? size.x / size.y : undefined;
  }

  private present(camera: Camera): void {
    if (camera !== this.options.camera || (camera instanceof OrthographicCamera && isometricTarget(camera))) {
      const aspect = this.getViewportAspect();
      if (aspect !== undefined) {
        if (camera instanceof PerspectiveCamera && camera.aspect !== aspect) {
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
        } else if (camera instanceof OrthographicCamera) {
          const width = (camera.top - camera.bottom) * aspect;
          if (Math.abs(camera.right - camera.left - width) > Number.EPSILON * width) {
            const center = (camera.right + camera.left) / 2;
            camera.left = center - width / 2;
            camera.right = center + width / 2;
            camera.updateProjectionMatrix();
          }
        }
      }
    }
    for (const hook of this.renderHooks) hook.beforeRender();
    this.presentation.render(camera, this.sceneAO, this.lastSnapshot);
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Vim3D player has been disposed');
  }

  private boundFrame(frame: number): number {
    const count = this.scene.frameCount;
    if (!count) return Math.max(0, frame);
    if (!this.loop) return Math.max(0, Math.min(frame, count - 1));
    return ((frame % count) + count) % count;
  }

  private draw(frame: number): Result<FrameSnapshot> {
    let evaluateOptions: { liveChannels: Record<string, LiveChannelInput> } | undefined;
    const validFrame = Number.isSafeInteger(frame) && frame >= 0
      && (this.scene.frameCount === undefined || frame < this.scene.frameCount);
    if (validFrame && this.liveChannels.size) {
      const time = frame / this.scene.fps;
      const sampled: Record<string, LiveChannelInput> = {};
      for (const [name, provider] of this.liveChannels) {
        sampled[name] = provider.sample(frame, time);
      }
      evaluateOptions = { liveChannels: sampled };
    }
    const result = evaluateFrame(this.scene, frame, evaluateOptions);
    if ('diagnostics' in result) {
      this.options.onDiagnostics?.(result.diagnostics);
      return result;
    }
    const snapshot = result.value;
    this.lastSnapshot = snapshot;
    this.adapter.applyFrameSnapshot(snapshot);
    this.sceneAO = snapshot.ambientOcclusion;
    const camera = this.getRenderCamera();
    if (!camera) {
      const choice = this.options.camera;
      throw new Error('No render camera found' + (typeof choice === 'string' ? ': ' + choice : ''));
    }
    this.present(camera);
    this.frame = frame;
    this.rendered = true;
    this.options.onFrame?.(snapshot);
    return result;
  }

  private readonly tick = (timestamp: number): void => {
    this.handle = undefined;
    if (!this.playing) return;
    if (this.startTime === undefined) {
      this.startTime = timestamp;
      this.startFrame = this.frame;
    }
    const next = this.startFrame + Math.floor((timestamp - this.startTime) * this.fps / 1000);
    const frame = this.boundFrame(next);
    try {
      if (frame !== this.frame && 'diagnostics' in this.draw(frame)) this.pause();
      const count = this.scene.frameCount;
      if (!this.loop && count !== undefined && next >= count - 1) this.pause();
      if (this.playing) this.handle = this.scheduler.request(this.tick);
    } catch (error) {
      this.pause();
      throw error;
    }
  };
}
