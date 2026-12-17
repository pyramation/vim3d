import { spawn } from 'node:child_process';
import { type FSWatcher, readFileSync, realpathSync, watch } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { assets } from '@vim3d/assets';
import { type CompiledScene, compileScene, type Diagnostic, type SceneMediaAsset, sceneMediaAssets, sceneTextureAssets, type StorageGraph, toStorageGraph } from '@vim3d/core';
import { ElevationSources } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/builders.js';
import { createDocument, type UIDocument } from 'blocks-schema';

import { assetIn, environmentTypes, imageTypes, resolveLocalAsset, sendVideo, videoTypes } from './assets.js';
import { sceneReader } from './read-scene.js';
import { loadUsed, type Used } from './use.js';

export interface ViewOptions {
  scene: string;
  blocks?: boolean;
  builders?: string;
  /** A project's own asset packages: modules whose default export adds node types (see `used.ts`). */
  use?: readonly string[];
  tex?: string;
  host?: string;
  port?: number;
  open?: boolean;
  controls?: boolean;
  fps?: number;
  frameCount?: number;
  report(diagnostics: readonly Diagnostic[]): number;
}

export type ViewedScene =
  | { name: string; fps: number; frameCount?: number; view?: CompiledScene['view']; graph: StorageGraph }
  | { diagnostics: readonly Diagnostic[] };

export const viewerDirectory = join(typeof __dirname === 'string' ? __dirname : dirname(process.argv[1]), 'viewer');
const viewerAssetTypes = new Map([...environmentTypes, ...imageTypes, ...videoTypes]);

function sequenceMatcher(directory: string, { asset, first, count }: Extract<SceneMediaAsset, { kind: 'sequence' }>) {
  if (/^(?:[a-z][a-z\d+.-]*:|[\\/]{2})/i.test(asset)) return;
  const parts = asset.split(/(#+)/);
  if (parts.length !== 3 || !Number.isSafeInteger(first) || first < 0 ||
      !Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(first + (count - 1))) return;
  const pattern = resolve(directory, decodeURIComponent(asset.split('?', 1)[0])
    .replace(/^[/\\]/, '').replaceAll('\\', '/'));
  const [prefix, marker, suffix, ...rest] = pattern.split(/(#+)/);
  if (!marker || rest.length) return;
  return (path: string) => {
    if (!path.startsWith(prefix) || !path.endsWith(suffix) || !imageTypes.has(extname(path).toLowerCase())) return false;
    const digits = path.slice(prefix.length, path.length - suffix.length);
    if (!/^\d+$/.test(digits)) return false;
    const frame = Number(digits);
    return Number.isSafeInteger(frame) && frame >= first && frame - first < count && String(frame).padStart(marker.length, '0') === digits;
  };
}

function loadScene(path: string, options: ViewOptions, builders: TileBuilders, used: Used, readFile: ReturnType<typeof sceneReader>,
  allowAsset: (asset: string, types: ReadonlyMap<string, string>) => void,
  allowSequence: (asset: Extract<SceneMediaAsset, { kind: 'sequence' }>) => void): ViewedScene {
  const text = new TextDecoder().decode(readFileSync(path));
  const result = compileScene({ path, text }, {
    fps: options.fps, frameCount: options.frameCount, readFile,
    contexts: options.blocks ? builders.contexts(assets()) : new ElevationSources().contexts(builders.contexts(used.contexts(assets()))),
  });
  if ('diagnostics' in result) return result;
  const { fps, frameCount, view, world } = result.value;
  if (world?.environment?.kind === 'hdr') allowAsset(world.environment.asset, environmentTypes);
  for (const asset of sceneTextureAssets(result.value)) allowAsset(asset, imageTypes);
  for (const media of sceneMediaAssets(result.value)) {
    if (media.kind === 'sequence') allowSequence(media);
    else allowAsset(media.asset, media.kind === 'video' ? videoTypes : imageTypes);
  }
  return { name: basename(path), fps, frameCount, ...(view && { view }), graph: toStorageGraph(result.value) };
}

export function defaultCaption({ name, fps, frameCount }: { name: string; fps: number; frameCount?: number }): string {
  const frames = frameCount === undefined ? '0, 1, 2, \\dots' : `0, \\dots, ${frameCount - 1}`;
  return `$$\\text{${name.replace(/[\\{}$&#^_%~]/g, '')}}: \\quad t = \\frac{F}{${fps}}, \\quad F = ${frames}$$`;
}

export function sceneDocument(
  scene: Extract<ViewedScene, { graph: StorageGraph }>, caption = defaultCaption(scene), { controls = true } = {},
): UIDocument {
  return createDocument({
    key: 'page', type: 'vim3d-cli:Page', props: { title: scene.name }, children: [
      { key: 'caption', type: 'latex2js:Tex', props: { content: caption }, children: [] },
      { key: 'scene', type: 'vim3d:Scene', children: [], props: {
        scene: scene.graph, width: '100%', height: '100%', loop: true,
        ...(scene.view?.camera && { camera: scene.view.camera }),
        ...(scene.view?.backgroundColor && { backgroundColor: scene.view.backgroundColor }),
        ...(!controls && { controls: false }),
      } },
    ],
  }, { id: 'vim3d-cli-view', meta: { title: scene.name } });
}

function page(title: string, script: string): string {
  const escaped = title.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped}</title>
</head>
<body>
<div id="root"></div>
<script src="/${script}"></script>
</body>
</html>
`;
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  response.end(body);
}

const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function allowedHost(header: string | undefined, host: string): boolean {
  if (host === '0.0.0.0' || host === '::') return true;
  const name = header?.toLowerCase().replace(/:\d+$/, '');
  return name !== undefined && (loopbackHosts.has(name) || name === host.toLowerCase() || name === `[${host.toLowerCase()}]`);
}

function openBrowser(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.error(`Could not open a browser; visit ${url}`));
  child.unref();
}

export async function view(options: ViewOptions): Promise<number> {
  const path = resolve(options.scene);
  const directory = realpathSync(dirname(path));
  const builderPath = options.builders === undefined ? undefined : resolve(options.builders);
  const builderModule = builderPath === undefined ? undefined : readFileSync(builderPath);
  const builders = new TileBuilders(builderPath === undefined ? [] : (await import(pathToFileURL(builderPath).href)).default);
  const used = await loadUsed(options.use);
  const texPath = options.tex === undefined ? undefined : resolve(options.tex);
  const host = options.host ?? '127.0.0.1';
  const watchers = new Map<string, FSWatcher>();
  let files = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const clients = new Set<ServerResponse>();
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { for (const client of clients) client.write('data: change\n\n'); }, 50);
  };
  const watchFiles = (read: Set<string>) => {
    const next = new Set([...read].flatMap(file => {
      try { return [file, realpathSync(file)]; } catch { return [file]; }
    }));
    files = next;
    const directories = new Set([...next].map(file => dirname(file)));
    for (const [directory, watcher] of watchers) {
      if (!directories.has(directory)) { watcher.close(); watchers.delete(directory); }
    }
    for (const directory of directories) {
      if (watchers.has(directory)) continue;
      try {
        const watcher = watch(directory, (_event, name) => {
          if (!name || files.has(join(directory, name.toString()))) changed();
        }).on('error', () => {
          watcher.close();
          watchers.delete(directory);
          changed();
        });
        watchers.set(directory, watcher);
      } catch { /* a missing include directory is reported by the compiler */ }
    }
  };
  const allowedAssets = new Map<string, string>();
  const sequences: ((path: string) => boolean)[] = [];
  const load = () => {
    allowedAssets.clear();
    sequences.length = 0;
    const read = new Set([path, ...(texPath ? [texPath] : []), ...used.paths]);
    const scene = loadScene(path, options, builders, used, sceneReader(path, file => read.add(file)), (asset, types) => {
      if (/^(?:[a-z][a-z\d+.-]*:|[\\/]{2})/i.test(asset)) return;
      try {
        const pathname = asset.split(/[?#]/, 1)[0].replace(/^[\\/]/, '');
        const local = resolveLocalAsset(directory, decodeURIComponent(pathname), types);
        if (local) allowedAssets.set(local.path, local.real);
      } catch { /* an invalid asset URL is not served */ }
    }, media => {
      try {
        const matches = sequenceMatcher(directory, media);
        if (matches) sequences.push(matches);
      } catch { /* an invalid asset URL is not served */ }
    });
    watchFiles(read);
    return scene;
  };

  if (texPath !== undefined) readFileSync(texPath);
  const first = load();
  const closeWatchers = () => { for (const watcher of watchers.values()) watcher.close(); };
  if ('diagnostics' in first) {
    closeWatchers();
    return Promise.resolve(options.report(first.diagnostics));
  }

  const mode = options.blocks ? 'blocks' : 'threejs';
  const json = (response: ServerResponse, value: unknown) => send(response, 200, 'application/json', JSON.stringify(value));

  const server = createServer(async (request, response) => {
    try {
      if (!allowedHost(request.headers.host, host)) return send(response, 403, 'text/plain', 'Forbidden host');
      const { pathname } = new URL(request.url ?? '/', 'http://localhost');
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(response, 405, 'text/plain', 'Method not allowed');
      if (pathname === '/') return send(response, 200, 'text/html; charset=utf-8', page(basename(path), `${mode}.js`));
      if (pathname === '/favicon.ico') return send(response, 204, 'image/x-icon', '');
      if (pathname === `/${mode}.js`) {
        return send(response, 200, 'text/javascript; charset=utf-8', readFileSync(join(viewerDirectory, `${mode}.js`)));
      }
      if (pathname === '/tile-builders.mjs' && builderModule) {
        return send(response, 200, 'text/javascript; charset=utf-8', builderModule);
      }
      const usedAt = /^\/use\/(\d+)\.mjs$/.exec(pathname);
      if (usedAt && used.paths[+usedAt[1]]) return send(response, 200, 'text/javascript; charset=utf-8', readFileSync(used.paths[+usedAt[1]]));
      if (pathname === '/scene.json') {
        // A package that has been saved since is loaded again, here and (by its new address) in the browser.
        let scene: ViewedScene;
        try {
          await used.refresh();
          scene = load();
        } catch (error) {
          if (!used.paths.length) throw error;
          return json(response, { diagnostics: [{ code: 'invalid-package', message: error instanceof Error ? error.message : String(error) }] });
        }
        return json(response, 'diagnostics' in scene ? scene : { ...scene,
          ...(options.controls === false && { controls: false }),
          ...(builderModule && { builders: '/tile-builders.mjs' }),
          ...(used.paths.length && { use: used.paths.map((_, index) => `/use/${index}.mjs?v=${used.version}`) }),
        });
      }
      if (pathname === '/document.json') {
        const scene = load();
        if ('diagnostics' in scene) return json(response, scene);
        const caption = texPath === undefined ? undefined : readFileSync(texPath, 'utf8');
        return json(response, { document: sceneDocument(scene, caption, { controls: options.controls !== false }) });
      }
      if (pathname === '/events') {
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        response.write(': connected\n\n');
        clients.add(response);
        request.on('close', () => clients.delete(response));
        return;
      }
      const asset = assetIn(directory, pathname.slice(1), viewerAssetTypes,
        (path, real) => allowedAssets.get(path) === real || sequences.some(matches => matches(path)));
      if (asset) return 'body' in asset ? send(response, 200, asset.type, asset.body) : sendVideo(request, response, asset);
      send(response, 404, 'text/plain', 'Not found');
    } catch (error) {
      send(response, 500, 'text/plain', error instanceof Error ? error.message : String(error));
    }
  });

  return new Promise((done, fail) => {
    const port = options.port ?? 3000;
    server.once('error', (error: NodeJS.ErrnoException) => {
      closeWatchers();
      fail(error.code === 'EADDRINUSE'
        ? new Error(`Port ${port} is in use; pass --port <port> (0 picks a free one)`)
        : error);
    });
    server.listen(port, host, () => {
      const address = server.address();
      const bound = typeof address === 'object' && address ? address.port : port;
      const url = `http://${host.includes(':') ? `[${host}]` : host}:${bound}/`;
      console.log(`Viewing ${basename(path)} with ${options.blocks ? 'Blocks' : 'Three.js'} at ${url}`);
      if (options.open) openBrowser(url);
    });
    const stop = () => {
      clearTimeout(timer);
      closeWatchers();
      for (const client of clients) client.end();
      server.close(() => done(0));
      server.closeAllConnections();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}
