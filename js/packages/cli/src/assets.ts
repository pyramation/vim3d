import { readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

export const environmentTypes = new Map([['.hdr', 'application/octet-stream'], ['.exr', 'application/octet-stream']]);

export function assetIn(directory: string, url: string, types: ReadonlyMap<string, string>): { type: string; body: Buffer } | undefined {
  const within = (path: string) => {
    const tail = relative(directory, path);
    return tail && !isAbsolute(tail) && tail !== '..' && !tail.startsWith('..' + sep);
  };
  try {
    const asset = decodeURIComponent(url.split('?')[0]);
    const type = types.get(extname(asset).toLowerCase());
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
