import { readFileSync, statSync } from 'node:fs';
import { check as checkScene, expand as expandScene } from './index.js';
import type { ExpansionResult, ParseOptions, Problem, ReadFile } from './index.js';

export * from './index.js';

export const readFile: ReadFile = (path) => {
  const bytes = Buffer.from(path, 'latin1');
  try {
    return statSync(bytes).isFile() ? readFileSync(bytes) : null;
  } catch (error) {
    if (error instanceof Error && ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EISDIR', 'ELOOP'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      return null;
    }
    throw error;
  }
};

export function expand(path: string, options: ParseOptions = { readFile }): ExpansionResult {
  return expandScene(path, options);
}

export function check(path: string, options: ParseOptions = { readFile }): Problem[] {
  return checkScene(path, options);
}
