import { readFileSync, statSync } from 'node:fs';

import type { ExpansionResult, ParseOptions, Problem, ReadFile } from './index.js';
import { check as checkScene, expand as expandScene } from './index.js';

export * from './index.js';

export const readFile: ReadFile = (path) => {
  const bytes = Buffer.from(path, 'latin1');
  try {
    return statSync(bytes).isFile() ? readFileSync(bytes) : null;
  } catch {
    return null;
  }
};

export function expand(path: string, options: ParseOptions = { readFile }): ExpansionResult {
  return expandScene(path, options);
}

export function check(path: string, options: ParseOptions = { readFile }): Problem[] {
  return checkScene(path, options);
}
