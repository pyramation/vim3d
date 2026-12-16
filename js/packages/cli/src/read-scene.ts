import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { withSkies } from '@vim3d/patterns';

/** Reads a scene's files from beside it. A sky it includes by name (`skies/NAME.vim3d`) and does not have is the built-in one. */
export function sceneReader(scene: string, onRead?: (path: string) => void): (file: string) => Buffer | string | null {
  const directory = dirname(scene);
  return withSkies(file => {
    const path = resolve(directory, file);
    onRead?.(path);
    try {
      return readFileSync(path);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') return null;
      throw error;
    }
  });
}
