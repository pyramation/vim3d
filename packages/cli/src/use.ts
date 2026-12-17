import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { ExtensionContextDefinition } from '@vim3d/core';

import { withUsed } from './used.js';

type Contexts = readonly ExtensionContextDefinition[];

/** A project's packages, as `--use <module.mjs>` named them. `refresh` loads again any whose file has changed. */
export interface Used {
  readonly paths: readonly string[];
  /** A number that changes whenever a package is loaded again. */
  readonly version: number;
  contexts(base: Contexts): Contexts;
  refresh(): Promise<void>;
}

export async function loadUsed(given: readonly string[] = []): Promise<Used> {
  const paths = given.map(path => resolve(path));
  const stamps = paths.map(() => -1), modules = new Array<unknown>(paths.length);
  let version = 0;
  const refresh = async (): Promise<void> => {
    for (const [index, path] of paths.entries()) {
      const stamp = statSync(path).mtimeMs;
      if (stamp === stamps[index]) continue;
      // Node keeps a module by its address, so a changed file is asked for at another.
      modules[index] = await (import(pathToFileURL(path).href + (stamps[index] < 0 ? '' : `?changed=${stamp}`)) as Promise<unknown>);
      stamps[index] = stamp;
      version++;
    }
  };
  await refresh();
  return { paths, get version() { return version; }, contexts: base => withUsed(base, modules, paths), refresh };
}
