import { assets } from '@vim3d/assets';
import { fromStorageGraph, type StorageGraph } from '@vim3d/core';
import {
  mountVim3DOverlay, Vim3DCommandPalette, Vim3DPlayer, Vim3DViewControls, type Vim3DViewerState,
} from '@vim3d/threejs';
import { ElevationSources } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/builders.js';
import { attachTileBuilders } from '@vim3d/tiles/three.js';
import { Color, WebGLRenderer } from 'three';

import { withUsed } from '../src/used';
import { capturePngs } from './render';
import { addStyle, formatDiagnostics, onSceneChange, showDiagnostics } from './shared';

type View = { camera?: string; backgroundColor?: [number, number, number] };
type Payload = { name: string; fps: number; frameCount?: number; view?: View; controls?: false; graph: StorageGraph; builders?: string; use?: string[] } | { diagnostics: { message: string }[] };

addStyle(`
  canvas { display: block; width: 100%; height: 100%; }
  .vim3d-diagnostics.overlay { position: fixed; top: 0; left: 0; right: 0; background: rgba(11, 13, 18, .85); }
  .hud { position: fixed; right: 12px; bottom: 10px; max-width: 60%; text-align: right; font: 12px ui-monospace, monospace; opacity: .75; }
`);

const root = document.getElementById('root')!;
let dispose: (() => void) | undefined;
let savedState: Vim3DViewerState | undefined;
let loading: AbortController | undefined;

async function load(): Promise<void> {
  loading?.abort();
  const controller = loading = new AbortController();
  const { signal } = controller;
  dispose?.();
  dispose = undefined;
  try {
    const payload: Payload = await (await fetch('/scene.json', { signal })).json();
    if (!signal.aborted) await present(payload, signal);
  } catch (error) {
    if (!signal.aborted) showDiagnostics(root, [{ message: String(error) }]);
  }
}

async function present(payload: Payload, signal: AbortSignal): Promise<void> {
  if ('diagnostics' in payload) return showDiagnostics(root, payload.diagnostics);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  if (signal.aborted) return;
  const elevation = new ElevationSources();
  const used = await Promise.all((payload.use ?? []).map(address => import(address)));
  if (signal.aborted) return;
  const result = fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts(withUsed(assets(), used, payload.use ?? []))) });
  if ('diagnostics' in result) return showDiagnostics(root, result.diagnostics);
  await elevation.load(result.value, { signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) });
  if (signal.aborted) return;

  const canvas = document.createElement('canvas');
  const hud = document.createElement('div');
  hud.className = 'hud';
  const overlay = document.createElement('pre');
  overlay.setAttribute('role', 'alert');
  overlay.className = 'vim3d-diagnostics overlay';
  overlay.hidden = true;
  root.replaceChildren(canvas, hud, overlay);
  root.style.position = 'relative';
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const help = (payload.controls === false ? [] : ['drag orbits', 'shift-drag pans', 'scroll zooms', 'right-drag + WASD flies', ': commands', '? keys'])
    .concat('space plays/pauses', '←/→ steps').join(' · ');
  const player = new Vim3DPlayer(result.value, {
    renderer, loop: true, camera: payload.view?.camera,
    onFrame: ({ frame }) => {
      overlay.hidden = true;
      hud.textContent = `${payload.name} · frame ${frame} · ${help}`;
    },
    onDiagnostics: diagnostics => {
      overlay.textContent = formatDiagnostics(diagnostics);
      overlay.hidden = false;
    },
  });
  const controls = payload.controls === false ? undefined : new Vim3DViewControls(player, canvas, { keyTarget: window });
  const ui = controls && mountVim3DOverlay(root, controls, new Vim3DCommandPalette({ controls }));
  const background = payload.view?.backgroundColor;
  if (background) player.adapter.scene.background = new Color(...background);
  let playing = true;
  const resize = () => {
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(root.clientWidth, root.clientHeight, false);
    player.renderFrame(player.getFrame());
  };
  const keys = (event: KeyboardEvent) => {
    if (controls) return;
    if (event.key === ' ') {
      event.preventDefault();
      playing = !playing;
      if (playing) player.play(); else player.pause();
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      playing = false;
      player.pause();
      player.step(event.key === 'ArrowRight' ? 1 : -1);
    }
  };
  window.addEventListener('resize', resize);
  window.addEventListener('keydown', keys);
  resize();
  if (savedState) controls?.setViewerState(savedState);
  player.play();
  dispose = () => {
    savedState = controls?.getViewerState();
    ui?.dispose();
    controls?.dispose();
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', keys);
    player.dispose();
    renderer.dispose();
  };
  try {
    attachTileBuilders(player, result.value, builders, { signal, onError: error => {
      overlay.textContent = String(error);
      overlay.hidden = false;
    } });
  } catch (error) {
    dispose();
    dispose = undefined;
    throw error;
  }
}

if (location.pathname.endsWith('/render')) {
  void capturePngs();
} else {
  onSceneChange(() => void load());
  void load();
}
