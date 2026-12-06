import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { constants, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Diagnostic, FrameSnapshot, Result } from '@vim3d/core';

import type { PhotoFit } from './photo-fit.js';
import type { RenderData } from './render-data.js';
import { viewerDirectory } from './view.js';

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

function checkOutput(output: string): void {
  let entries: string[];
  try {
    entries = readdirSync(output);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  const shot = entries.find(name => /^shot-\d+\.png$/.test(name));
  if (shot !== undefined) {
    throw new Error(`Output directory already contains ${shot}: ${output}. Choose an empty directory or remove the old shots first.`);
  }
}

export async function renderPngs(
  data: RenderData, frameAt: (index: number) => Result<FrameSnapshot>,
  sceneDirectory: string, output: string, browser = 'google-chrome', digits = 1,
  photo?: { path: string; onFit: (fit: PhotoFit) => void },
): Promise<readonly Diagnostic[] | undefined> {
  let first: Result<FrameSnapshot> | undefined = frameAt(0);
  if ('diagnostics' in first) return first.diagnostics;
  checkOutput(output);
  const assets = realpathSync(sceneDirectory);
  const bundle = readFileSync(join(viewerDirectory, 'threejs.js'));
  const payload = JSON.stringify(data);
  const photoType = photo && imageTypes.get(extname(photo.path).toLowerCase());
  if (photo && !photoType) throw new Error('Photo must be an image supported by Chrome (for example JPEG or PNG)');
  const photoImage = photo && readFileSync(photo.path);
  const profile = mkdtempSync(join(tmpdir(), 'vim3d-render-'));
  const prefix = '/' + randomBytes(32).toString('hex');
  const shotName = (index: number) => 'shot-' + String(index + 1).padStart(digits, '0') + '.png';
  let captured = 0;
  let fitted = false;
  let origin: string;
  let finish: (diagnostics?: readonly Diagnostic[]) => void;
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
      if (path === '/photo' && photoImage) return send(200, photoType, photoImage);
      if (captured < data.count && path === '/frames/' + captured + '.json') {
        try {
          const result = first ?? frameAt(captured);
          first = undefined;
          if ('diagnostics' in result) {
            send(422);
            finish(result.diagnostics);
            return;
          }
          return send(200, 'application/json', JSON.stringify(result.value));
        } catch (error) {
          send(500);
          fail(error instanceof Error ? error : new Error(String(error)));
          return;
        }
      }
      if (path.startsWith('/assets/')) {
        const image = imageIn(assets, path.slice('/assets/'.length));
        return image ? send(200, image.type, image.body) : send(404);
      }
    }
    const fit = path === '/photo-fit' && photo && !fitted;
    if (request.method !== 'POST' || request.headers.origin !== origin ||
      (!fit && path !== '/error' && (captured >= data.count || path !== '/capture/' + captured))) return send(404);
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > (fit ? 1024 : 8 * 1024 * 1024)) throw new Error('Chrome returned an oversized capture');
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      if (path === '/error') throw new Error('Chrome render failed: ' + body.toString());
      if (fit) {
        const { heading, pitch, east, north, score } = JSON.parse(body.toString()) as PhotoFit;
        if (![heading, pitch, east, north, score].every(Number.isFinite) || heading < 0 || heading >= 360 || Math.abs(pitch) >= 90) {
          throw new Error('Chrome returned an invalid photo pose');
        }
        fitted = true;
        photo.onFit({ heading, pitch, east, north, score });
        return send(204);
      }
      if (!body.subarray(0, pngHeader.length).equals(pngHeader)) throw new Error('Chrome did not return a PNG');
      writeFileSync(join(profile, shotName(captured)), body);
      captured++;
      send(204);
      if (captured === data.count) finish();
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
    const done = new Promise<readonly Diagnostic[] | undefined>((resolve, reject) => { finish = resolve; fail = reject; });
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
    const diagnostics = await done;
    if (diagnostics) return diagnostics;
    mkdirSync(output, { recursive: true });
    checkOutput(output);
    for (let index = 0; index < captured; index++) {
      const name = shotName(index);
      const path = join(output, name);
      copyFileSync(join(profile, name), path, constants.COPYFILE_EXCL);
      console.log(path);
    }
  } finally {
    clearTimeout(timeout);
    server.close();
    server.closeAllConnections();
    child?.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
