import { Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';

export type MaterialShaderPatch = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => void;

interface Installed {
  readonly baseCompile: Material['onBeforeCompile'];
  readonly baseCacheKey: Material['customProgramCacheKey'];
  readonly patches: Map<string, MaterialShaderPatch>;
  readonly removers: Map<string, () => void>;
  readonly uninstall: () => void;
}

const installed = new WeakMap<Material, Installed>();

function install(material: Material): Installed {
  const patches = new Map<string, MaterialShaderPatch>();
  const { onBeforeCompile, customProgramCacheKey } = material;
  const baseDefaultKey = customProgramCacheKey === Material.prototype.customProgramCacheKey
    ? customProgramCacheKey.call(material)
    : undefined;
  const compile: Material['onBeforeCompile'] = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    for (const patch of patches.values()) patch(shader, renderer);
  };
  const cacheKey = () => {
    const base = baseDefaultKey ?? customProgramCacheKey.call(material);
    return patches.size ? base + ':' + [...patches.keys()].join(':') : base;
  };
  material.onBeforeCompile = compile;
  material.customProgramCacheKey = cacheKey;
  const entry: Installed = {
    baseCompile: onBeforeCompile,
    baseCacheKey: customProgramCacheKey,
    patches,
    removers: new Map(),
    uninstall() {
      // If someone wrapped these hooks after us, leave ours in place: with no patches they are pass-throughs.
      if (material.onBeforeCompile !== compile || material.customProgramCacheKey !== cacheKey) return;
      material.onBeforeCompile = onBeforeCompile;
      material.customProgramCacheKey = customProgramCacheKey;
      installed.delete(material);
    },
  };
  installed.set(material, entry);
  return entry;
}

/**
 * Adds a shader patch to a material without clobbering what is already there: the material's own
 * `onBeforeCompile` runs first, then every patch in the order it was added, and the program cache key
 * gains each patch's `key`. Patching a material twice with one key is a no-op.
 * Returns a function that removes the patch; patches can be removed in any order.
 */
export function patchMaterialShader(material: Material, key: string, patch: MaterialShaderPatch): () => void {
  const entry = installed.get(material) ?? install(material);
  const existing = entry.removers.get(key);
  if (existing) return existing;
  entry.patches.set(key, patch);
  material.needsUpdate = true;
  const remove = () => {
    if (entry.removers.get(key) !== remove) return;
    entry.patches.delete(key);
    entry.removers.delete(key);
    material.needsUpdate = true;
    if (!entry.patches.size) entry.uninstall();
  };
  entry.removers.set(key, remove);
  return remove;
}

/**
 * Copies a material's `onBeforeCompile`, `customProgramCacheKey`, and registered
 * `patchMaterialShader` patches onto a cloned material so subsequent calls to
 * `patchMaterialShader` with the same keys deduplicate cleanly instead of duplicating GLSL.
 */
export function copyMaterialShaderPatches(source: Material, target: Material): void {
  const entry = installed.get(source);
  if (!entry) {
    target.onBeforeCompile = source.onBeforeCompile;
    target.customProgramCacheKey = source.customProgramCacheKey;
    return;
  }
  target.onBeforeCompile = entry.baseCompile;
  target.customProgramCacheKey = entry.baseCacheKey;
  for (const [key, patch] of entry.patches) {
    patchMaterialShader(target, key, patch);
  }
}
