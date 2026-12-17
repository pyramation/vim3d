import type { ExtensionContextDefinition } from '@vim3d/core';
import * as core from '@vim3d/core';
import * as kit from '@vim3d/kit';

/**
 * What a project's package is given to build with: the core and the kit, so that its module needs no imports of its
 * own and runs as it is in the tool and in the browser.
 */
export const usedTools = { core, kit } as const;

type Contexts = readonly ExtensionContextDefinition[];

/**
 * Lays a project's packages over the contexts there are. Each is a module whose default export is a function from
 * the contexts and the tools to the contexts with its own nodes added.
 */
export function withUsed(base: Contexts, modules: readonly unknown[], names: readonly string[]): Contexts {
  return modules.reduce<Contexts>((contexts, module, index) => {
    const add = (module as { default?: unknown } | null)?.default;
    if (typeof add !== 'function') throw new Error(`${names[index]}: a package for --use must export a default function (base, tools) => contexts`);
    const next: unknown = add(contexts, usedTools);
    if (!Array.isArray(next)) throw new Error(`${names[index]}: its default function must return the contexts, with its nodes added (see tools.kit.withNodes)`);
    return next as Contexts;
  }, base);
}
