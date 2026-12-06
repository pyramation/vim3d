import { fromStorageGraph, type StorageGraph } from '@vim3d/core';
import { Vim3DPlayer } from '@vim3d/threejs';
import { WebGLRenderer } from 'three';

import { addStyle, onSceneChange, showDiagnostics } from './shared';

type Payload = { name: string; fps: number; frameCount?: number; graph: StorageGraph } | { diagnostics: { message: string }[] };

addStyle(`
  canvas { display: block; width: 100%; height: 100%; }
  .hud { position: fixed; left: 12px; bottom: 10px; font: 12px ui-monospace, monospace; opacity: .75; }
`);

const root = document.getElementById('root')!;
let dispose: (() => void) | undefined;

async function load(): Promise<void> {
  const payload: Payload = await (await fetch('/scene.json')).json();
  dispose?.();
  dispose = undefined;
  if ('diagnostics' in payload) return showDiagnostics(root, payload.diagnostics);
  const result = fromStorageGraph(payload.graph);
  if ('diagnostics' in result) return showDiagnostics(root, result.diagnostics);

  const canvas = document.createElement('canvas');
  const hud = document.createElement('div');
  hud.className = 'hud';
  root.replaceChildren(canvas, hud);
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const player = new Vim3DPlayer(result.value, {
    renderer, loop: true,
    onFrame: ({ frame }) => { hud.textContent = `${payload.name} · frame ${frame} · space plays/pauses, ←/→ steps`; },
    onDiagnostics: diagnostics => showDiagnostics(root, diagnostics),
  });
  let playing = true;
  const resize = () => {
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(root.clientWidth, root.clientHeight, false);
    player.renderFrame(player.getFrame());
  };
  const keys = (event: KeyboardEvent) => {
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
  player.play();
  dispose = () => {
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', keys);
    player.dispose();
    renderer.dispose();
  };
}

onSceneChange(() => void load());
void load();
