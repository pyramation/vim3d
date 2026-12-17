import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';

export const environmentTypes = new Map([['.hdr', 'application/octet-stream'], ['.exr', 'application/octet-stream']]);
export const videoTypes = new Map([['.mp4', 'video/mp4']]);
export const imageTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'],
  ['.gif', 'image/gif'], ['.avif', 'image/avif'], ['.bmp', 'image/bmp'], ['.svg', 'image/svg+xml'],
]);

type LocalAsset = { path: string; real: string; type: string; size: number };

export function resolveLocalAsset(directory: string, asset: string, types: ReadonlyMap<string, string>): LocalAsset | undefined {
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
    if (!within(real)) return;
    const stats = statSync(real);
    if (!stats.isFile()) return;
    return { path, real, type, size: stats.size };
  } catch {
    return undefined;
  }
}

export function assetIn(directory: string, url: string, types: ReadonlyMap<string, string>,
  allowed?: (path: string, real: string) => boolean): { type: string; body: Buffer } | LocalAsset | undefined {
  try {
    const asset = resolveLocalAsset(directory, decodeURIComponent(url.split('?')[0]), types);
    if (!asset || (allowed && !allowed(asset.path, asset.real))) return;
    if (asset.type === 'video/mp4') return asset;
    return { type: asset.type, body: readFileSync(asset.real) };
  } catch {
    return undefined;
  }
}

export function sendVideo(request: IncomingMessage, response: ServerResponse, { real, size }: LocalAsset): void {
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  const range = request.headers.range;
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start > end) {
      response.writeHead(416, { ...headers, 'content-range': 'bytes */' + size }).end();
    } else {
      response.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': end - start + 1 });
      pipeline(createReadStream(real, { start, end }), response, () => undefined);
    }
  } else {
    response.writeHead(200, { ...headers, 'content-length': size });
    if (size === 0) response.end();
    else pipeline(createReadStream(real, { end: size - 1 }), response, () => undefined);
  }
}
