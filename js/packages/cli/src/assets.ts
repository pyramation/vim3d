import { readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

export const environmentTypes = new Map([['.hdr', 'application/octet-stream'], ['.exr', 'application/octet-stream']]);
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
  allowed?: ReadonlyMap<string, string>): { type: string; body: Buffer } | undefined {
  try {
    const asset = resolveLocalAsset(directory, decodeURIComponent(url.split('?')[0]), types);
    if (!asset || (allowed && allowed.get(asset.path) !== asset.real)) return;
    return { type: asset.type, body: readFileSync(asset.real) };
  } catch {
    return undefined;
  }
}
