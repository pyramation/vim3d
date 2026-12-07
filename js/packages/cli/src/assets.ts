import { readFileSync, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

export const environmentTypes = new Map([['.hdr', 'application/octet-stream'], ['.exr', 'application/octet-stream']]);
export const videoTypes = new Map([['.mp4', 'video/mp4']]);
export const imageTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'],
  ['.gif', 'image/gif'], ['.avif', 'image/avif'], ['.bmp', 'image/bmp'], ['.svg', 'image/svg+xml'],
]);

export function resolveLocalAsset(directory: string, asset: string, types: ReadonlyMap<string, string>): { path: string; real: string; type: string } | undefined {
  const within = (path: string) => {
    const tail = relative(directory, path);
    return tail && !isAbsolute(tail) && tail !== '..' && !tail.startsWith('..' + sep);
  };
  try {
    const pathname = asset.replace(/\\/g, '/');
    const type = types.get(extname(pathname).toLowerCase());
    if (!type || isAbsolute(pathname)) return;
    const path = resolve(directory, pathname);
    if (!within(path)) return;
    const real = realpathSync(path);
    if (!within(real) || !statSync(real).isFile()) return;
    return { path, real, type };
  } catch {
    return undefined;
  }
}

export function assetIn(directory: string, url: string, types: ReadonlyMap<string, string>,
  allowed?: (path: string, real: string) => boolean): { type: string; body: Buffer } | undefined {
  try {
    const asset = resolveLocalAsset(directory, decodeURIComponent(url.split('?')[0]), types);
    if (!asset || (allowed && !allowed(asset.path, asset.real))) return;
    return { type: asset.type, body: readFileSync(asset.real) };
  } catch {
    return undefined;
  }
}

export function sendVideo(request: IncomingMessage, response: ServerResponse, body: Buffer): void {
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  const range = request.headers.range;
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : Math.max(0, body.length - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), body.length - 1) : body.length - 1;
    if (start > end) {
      response.writeHead(416, { ...headers, 'content-range': 'bytes */' + body.length }).end();
    } else {
      response.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}`,
        'content-length': end - start + 1 }).end(body.subarray(start, end + 1));
    }
  } else response.writeHead(200, { ...headers, 'content-length': body.length }).end(body);
}
