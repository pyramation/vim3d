import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function sceneReader(scene: string, onRead?: (path: string) => void): (file: string) => Buffer | null {
  const directory = dirname(scene);
  return file => {
    const path = resolve(directory, file);
    onRead?.(path);
    try {
      return readFileSync(path);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') return null;
      throw error;
    }
  };
}
