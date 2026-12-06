import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { FrameSnapshot, Vec3 } from '@vim3d/core';

import { viewerDirectory } from './view.js';

interface RenderData {
  camera: string;
  frames: readonly FrameSnapshot[];
  background?: Vec3;
}

const pngHeader = Buffer.from('89504e470d0a1a0a', 'hex');
const imageTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'],
  ['.gif', 'image/gif'], ['.avif', 'image/avif'], ['.bmp', 'image/bmp'], ['.svg', 'image/svg+xml'],
]);

function imageIn(directory: string, url: string): { type: string; body: Buffer } | undefined {
  const within = (path: string) => {
    const tail = relative(directory, path);
    return tail && !isAbsolute(tail) && tail !== '..' && !tail.startsWith('..' + sep);
  };
  try {
    const asset = decodeURIComponent(url.split('?')[0]);
    const type = imageTypes.get(extname(asset).toLowerCase());
    if (!type || isAbsolute(asset)) return;
    const path = resolve(directory, asset);
    if (!within(path)) return;
    const real = realpathSync(path);
    if (!within(real) || !statSync(real).isFile()) return;
    return { type, body: readFileSync(real) };
  } catch {
    return undefined;
  }
}

export async function renderPngs(data: RenderData, sceneDirectory: string, output: string, browser = 'google-chrome', digits = 1): Promise<void> {
  const assets = realpathSync(sceneDirectory);
  const bundle = readFileSync(join(viewerDirectory, 'threejs.js'));
  const payload = JSON.stringify(data);
  const profile = mkdtempSync(join(tmpdir(), 'vim3d-render-'));
  const prefix = '/' + randomBytes(32).toString('hex');
  const images: Buffer[] = [];
  let origin: string;
  let finish: () => void;
  let fail: (error: Error) => void;
  let timeout: NodeJS.Timeout | undefined;
  const server = createServer(async (request, response) => {
    const send = (status: number, type = 'text/plain', body?: string | Buffer) => {
      response.writeHead(status, {
        'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      }).end(body);
    };
    if (request.headers.host !== origin?.slice('http://'.length)) return send(403);
    if (!request.url?.startsWith(prefix + '/')) return send(404);
    const path = request.url.slice(prefix.length);
    if (request.method === 'GET') {
      if (path === '/render') return send(200, 'text/html', '<!doctype html><title>Vim3D render</title><script defer src="./threejs.js"></script>');
      if (path === '/threejs.js') return send(200, 'text/javascript', bundle);
      if (path === '/render.json') return send(200, 'application/json', payload);
      if (path.startsWith('/assets/')) {
        const image = imageIn(assets, path.slice('/assets/'.length));
        return image ? send(200, image.type, image.body) : send(404);
      }
    }
    if (request.method !== 'POST' || request.headers.origin !== origin ||
      (path !== '/error' && path !== '/capture/' + images.length)) return send(404);
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) throw new Error('Chrome returned an oversized capture');
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      if (path === '/error') throw new Error('Chrome render failed: ' + body.toString());
      if (!body.subarray(0, pngHeader.length).equals(pngHeader)) throw new Error('Chrome did not return a PNG');
      images.push(body);
      send(204);
      if (images.length === data.frames.length) finish();
      else timeout?.refresh();
    } catch (error) {
      send(500);
      fail(error instanceof Error ? error : new Error(String(error)));
    }
  });
  let child: ReturnType<typeof spawn> | undefined;
  let closed: Promise<unknown> | undefined;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Could not start the render server');
    origin = 'http://127.0.0.1:' + address.port;
    const launch = join(profile, 'launch.html');
    writeFileSync(launch, '<!doctype html><script>location.replace(' + JSON.stringify(origin + prefix + '/render') + ')</script>', { mode: 0o600 });
    const done = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
    child = spawn(browser, [
      '--headless', '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--user-data-dir=' + profile, pathToFileURL(launch).href,
    ], { stdio: 'ignore' });
    child.once('error', error => fail(new Error('Could not launch Chrome (set --browser): ' + error.message)));
    closed = new Promise(resolve => child!.once('close', code => {
      fail(new Error('Chrome exited before capturing all PNGs (exit ' + code + ')'));
      resolve(code);
    }));
    timeout = setTimeout(() => fail(new Error('Timed out waiting for Chrome to capture PNGs')), 60_000);
    await done;
  } finally {
    clearTimeout(timeout);
    server.close();
    server.closeAllConnections();
    child?.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
  mkdirSync(output, { recursive: true });
  images.forEach((image, index) => {
    const path = join(output, 'shot-' + String(index + 1).padStart(digits, '0') + '.png');
    writeFileSync(path, image);
    console.log(path);
  });
}
