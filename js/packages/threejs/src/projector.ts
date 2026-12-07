import { frameProjectors, type FrameSnapshot, type MediaSample, projectorRay, type ProjectorSnapshot } from '@vim3d/core';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DefaultLoadingManager, DoubleSide, Group, LineBasicMaterial,
  LineSegments, Mesh, type Object3D, type Scene, ShaderMaterial, SRGBColorSpace, type Texture, TextureLoader,
  Vector2, Vector3, VideoTexture,
} from 'three';

import type { TextureLoaderFunction } from './textures.js';

function projectionMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      media: { value: null }, video: { value: false }, origin: { value: new Vector3() },
      forward: { value: new Vector3() }, right: { value: new Vector3() }, up: { value: new Vector3() },
      spread: { value: new Vector2() }, keystone: { value: new Vector2() },
      brightness: { value: 0 }, throwDistance: { value: 0 },
    },
    vertexShader: `
      varying vec3 worldPosition;
      void main() {
        worldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D media;
      uniform bool video;
      uniform vec3 origin, forward, right, up;
      uniform vec2 spread, keystone;
      uniform float brightness, throwDistance;
      varying vec3 worldPosition;
      void main() {
        vec3 ray = worldPosition - origin;
        float depth = dot(ray, forward);
        if (depth <= 0.0 || length(ray) > throwDistance) discard;
        vec2 xy = vec2(dot(ray, right), dot(ray, up)) / (depth * spread);
        float w = 1.0 - dot(xy, keystone);
        if (w <= 0.0) discard;
        vec2 uv = xy / w;
        if (any(greaterThan(abs(uv), vec2(1.0)))) discard;
        vec4 sampleColor = texture2D(media, uv * 0.5 + 0.5);
        if (video) sampleColor = sRGBTransferEOTF(sampleColor);
        gl_FragColor = vec4(sampleColor.rgb * brightness, sampleColor.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

class ProjectorPreview {
  readonly group = new Group();
  private readonly material = projectionMaterial();
  private readonly overlays = new Map<Mesh, Mesh>();
  private readonly frustum = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0x72c9ff }));
  private asset?: string;
  private kind?: MediaSample['kind'];
  private texture?: Texture;
  private video?: HTMLVideoElement;
  private time = 0;
  private readonly videoWaiters = new Set<{ resolve: () => void; reject: (error: Error) => void }>();

  constructor(private readonly loadTexture?: TextureLoaderFunction, private readonly redraw?: () => void) {
    this.frustum.name = 'Projector frustum';
    this.frustum.geometry.setAttribute('position', new BufferAttribute(new Float32Array(16 * 3), 3));
    this.frustum.frustumCulled = false;
    this.group.add(this.frustum);
  }

  private clearMedia(): void {
    if (this.video) {
      this.video.removeEventListener('loadedmetadata', this.seek);
      this.video.removeEventListener('loadeddata', this.mediaChanged);
      this.video.removeEventListener('seeked', this.mediaChanged);
      this.video.removeEventListener('error', this.mediaChanged);
      this.video.removeAttribute('src');
      this.video.load();
      this.video = undefined;
    }
    this.settleVideoWaiters();
    this.texture?.dispose();
    this.texture = undefined;
  }

  private videoTarget(video: HTMLVideoElement): number {
    return Math.min(this.time, Number.isFinite(video.duration) ? video.duration : this.time);
  }

  private atVideoTarget(video: HTMLVideoElement): boolean {
    return Math.abs(video.currentTime - this.videoTarget(video)) <= 1e-5;
  }

  private readonly seek = () => {
    const video = this.video;
    if (video && video.readyState >= 1 && !this.atVideoTarget(video)) video.currentTime = this.videoTarget(video);
  };

  private videoReady(): boolean {
    const video = this.video;
    return !video || (!video.error && video.readyState >= 2 && !video.seeking && this.atVideoTarget(video));
  }

  private settleVideoWaiters(): void {
    const error = this.video?.error && new Error('Failed to load projector video ' + this.asset + ': ' + this.video.error.message);
    if (!error && !this.videoReady()) return;
    for (const waiter of this.videoWaiters) {
      if (error) waiter.reject(error);
      else waiter.resolve();
    }
    this.videoWaiters.clear();
  }

  whenMediaReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.videoWaiters.add({ resolve, reject });
      this.settleVideoWaiters();
    });
  }

  private readonly mediaChanged = () => {
    if (this.texture && this.videoReady()) this.texture.needsUpdate = true;
    this.setMediaVisible();
    this.settleVideoWaiters();
    this.redraw?.();
  };

  private setMediaVisible(): void {
    const ready = !!this.texture && this.videoReady();
    for (const overlay of this.overlays.values()) overlay.visible = ready && this.material.uniforms.brightness.value > 0;
  }

  private applyMedia({ asset, kind, time }: MediaSample): void {
    this.time = time;
    if (this.asset !== asset || this.kind !== kind) {
      this.clearMedia();
      this.asset = asset;
      this.kind = kind;
      if (kind !== 'video') this.texture = this.loadTexture ? this.loadTexture(asset)
        : typeof document !== 'undefined' ? new TextureLoader().load(asset, () => {
          if (this.asset === asset) this.redraw?.();
        }) : undefined;
      else if (typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.addEventListener('loadedmetadata', this.seek);
        video.addEventListener('loadeddata', this.mediaChanged);
        video.addEventListener('seeked', this.mediaChanged);
        video.addEventListener('error', this.mediaChanged);
        this.video = video;
        this.texture = new VideoTexture(video);
        video.src = DefaultLoadingManager.resolveURL(asset);
      }
      if (this.texture) this.texture.colorSpace = SRGBColorSpace;
    }
    this.seek();
    this.material.uniforms.media.value = this.texture ?? null;
    this.material.uniforms.video.value = kind === 'video';
  }

  apply(projector: ProjectorSnapshot, receivers: ReadonlySet<Mesh>): void {
    this.group.name = projector.path;
    this.applyMedia(projector.source);
    const { uniforms } = this.material;
    uniforms.origin.value.fromArray(projector.position);
    uniforms.forward.value.fromArray(projector.direction);
    uniforms.right.value.fromArray(projector.right);
    uniforms.up.value.fromArray(projector.up);
    uniforms.spread.value.set(Math.tan(projector.fovX * Math.PI / 360), Math.tan(projector.fovY * Math.PI / 360));
    uniforms.keystone.value.set(projector.keystoneX, projector.keystoneY);
    uniforms.brightness.value = projector.brightness;
    uniforms.throwDistance.value = projector.range;

    const origin = new Vector3(...projector.position);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
      new Vector3(...projectorRay(projector, u, v)).multiplyScalar(projector.range).add(origin));
    const positions = this.frustum.geometry.getAttribute('position');
    for (let i = 0; i < corners.length; i++) {
      positions.setXYZ(i * 4, ...origin.toArray());
      positions.setXYZ(i * 4 + 1, ...corners[i].toArray());
      positions.setXYZ(i * 4 + 2, ...corners[i].toArray());
      positions.setXYZ(i * 4 + 3, ...corners[(i + 1) % 4].toArray());
    }
    positions.needsUpdate = true;

    for (const [mesh, overlay] of this.overlays) {
      if (receivers.has(mesh)) continue;
      overlay.removeFromParent();
      this.overlays.delete(mesh);
    }
    for (const mesh of receivers) {
      let overlay = this.overlays.get(mesh);
      if (!overlay) {
        overlay = new Mesh(mesh.geometry, this.material);
        overlay.name = 'Projector surface preview';
        overlay.renderOrder = 1;
        overlay.raycast = () => undefined;
        this.overlays.set(mesh, overlay);
        mesh.add(overlay);
      } else overlay.geometry = mesh.geometry;
    }
    this.setMediaVisible();
  }

  dispose(): void {
    this.clearMedia();
    for (const overlay of this.overlays.values()) overlay.removeFromParent();
    this.overlays.clear();
    this.group.removeFromParent();
    this.frustum.geometry.dispose();
    this.frustum.material.dispose();
    this.material.dispose();
  }
}

export class ProjectorPreviews {
  private readonly entries = new Map<string, ProjectorPreview>();

  constructor(private readonly loadTexture?: TextureLoaderFunction, private readonly redraw?: () => void) {}

  apply(snapshot: FrameSnapshot, scene: Scene, roots: Iterable<Object3D>): void {
    const projectors = frameProjectors(snapshot);
    const seen = new Set(projectors.map(projector => projector.path));
    for (const [path, entry] of this.entries) {
      if (seen.has(path)) continue;
      entry.dispose();
      this.entries.delete(path);
    }
    if (!projectors.length) return;
    const receivers = new Set<Mesh>();
    for (const root of roots) root.traverse(node => {
      if (node instanceof Mesh && !(node.material instanceof ShaderMaterial)) receivers.add(node);
    });
    for (const projector of projectors) {
      let preview = this.entries.get(projector.path);
      if (!preview) {
        preview = new ProjectorPreview(this.loadTexture, this.redraw);
        this.entries.set(projector.path, preview);
        scene.add(preview.group);
      }
      preview.apply(projector, receivers);
    }
  }

  get(path: string): Group | undefined {
    return this.entries.get(path)?.group;
  }

  async whenMediaReady(): Promise<void> {
    await Promise.all([...this.entries.values()].map(entry => entry.whenMediaReady()));
  }

  dispose(): void {
    for (const entry of this.entries.values()) entry.dispose();
    this.entries.clear();
  }
}
