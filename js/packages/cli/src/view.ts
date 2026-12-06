import { spawn } from 'node:child_process';
import { type FSWatcher,readFileSync, watch } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { basename, dirname, join, resolve } from 'node:path';

import { compileScene, type Diagnostic, type StorageGraph, toStorageGraph } from '@vim3d/core';
import { createDocument, type UIDocument } from 'blocks-schema';

export interface ViewOptions {
  scene: string;
  blocks?: boolean;
  tex?: string;
  host?: string;
  port?: number;
  open?: boolean;
  fps?: number;
  frameCount?: number;
  readFile(path: string): string | Uint8Array | null;
  report(diagnostics: readonly Diagnostic[]): number;
}

export type ViewedScene =
  | { name: string; fps: number; frameCount?: number; graph: StorageGraph }
  | { diagnostics: readonly Diagnostic[] };

const viewerDirectory = join(typeof __dirname === 'string' ? __dirname : dirname(process.argv[1]), 'viewer');

function loadScene(path: string, options: ViewOptions): ViewedScene {
  const text = new TextDecoder().decode(readFileSync(path));
  const result = compileScene({ path, text }, {
    fps: options.fps, frameCount: options.frameCount, readFile: options.readFile,
  });
  if ('diagnostics' in result) return result;
  const { fps, frameCount } = result.value;
  return { name: basename(path), fps, frameCount, graph: toStorageGraph(result.value) };
}

export function defaultCaption({ name, fps, frameCount }: { name: string; fps: number; frameCount?: number }): string {
  const frames = frameCount === undefined ? '0, 1, 2, \\dots' : `0, \\dots, ${frameCount - 1}`;
  return `$$\\text{${name.replace(/[\\{}$&#^_%~]/g, '')}}: \\quad t = \\frac{F}{${fps}}, \\quad F = ${frames}$$`;
}

export function sceneDocument(scene: Extract<ViewedScene, { graph: StorageGraph }>, caption = defaultCaption(scene)): UIDocument {
  return createDocument({
    key: 'page', type: 'vim3d-cli:Page', props: { title: scene.name }, children: [
      { key: 'caption', type: 'latex2js:Tex', props: { content: caption }, children: [] },
      { key: 'scene', type: 'vim3d:Scene', children: [], props: {
        scene: scene.graph, width: '100%', height: '100%', loop: true,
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

function openBrowser(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.error(`Could not open a browser; visit ${url}`));
  child.unref();
}

export function view(options: ViewOptions): Promise<number> {
  const path = resolve(options.scene);
  const texPath = options.tex === undefined ? undefined : resolve(options.tex);
  const first = loadScene(path, options);
  if ('diagnostics' in first) return Promise.resolve(options.report(first.diagnostics));
  if (texPath !== undefined) readFileSync(texPath);

  const mode = options.blocks ? 'blocks' : 'threejs';
  const clients = new Set<ServerResponse>();
  const json = (response: ServerResponse, value: unknown) => send(response, 200, 'application/json', JSON.stringify(value));

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(response, 405, 'text/plain', 'Method not allowed');
      if (pathname === '/') return send(response, 200, 'text/html; charset=utf-8', page(basename(path), `${mode}.js`));
      if (pathname === '/favicon.ico') return send(response, 204, 'image/x-icon', '');
      if (pathname === `/${mode}.js`) {
        return send(response, 200, 'text/javascript; charset=utf-8', readFileSync(join(viewerDirectory, `${mode}.js`)));
      }
      if (pathname === '/scene.json') return json(response, loadScene(path, options));
      if (pathname === '/document.json') {
        const scene = loadScene(path, options);
        if ('diagnostics' in scene) return json(response, scene);
        const caption = texPath === undefined ? undefined : readFileSync(texPath, 'utf8');
        return json(response, { document: sceneDocument(scene, caption) });
      }
      if (pathname === '/events') {
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        response.write(': connected\n\n');
        clients.add(response);
        request.on('close', () => clients.delete(response));
        return;
      }
      send(response, 404, 'text/plain', 'Not found');
    } catch (error) {
      send(response, 500, 'text/plain', error instanceof Error ? error.message : String(error));
    }
  });

  let timer: NodeJS.Timeout | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { for (const client of clients) client.write('data: change\n\n'); }, 50);
  };
  const watchers: FSWatcher[] = [...new Set([dirname(path), ...(texPath ? [dirname(texPath)] : [])])]
    .map(directory => watch(directory, changed));

  return new Promise((done, fail) => {
    const host = options.host ?? '127.0.0.1';
    const port = options.port ?? 3000;
    server.once('error', (error: NodeJS.ErrnoException) => {
      for (const watcher of watchers) watcher.close();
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
      for (const watcher of watchers) watcher.close();
      for (const client of clients) client.end();
      server.close(() => done(0));
      server.closeAllConnections();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}
