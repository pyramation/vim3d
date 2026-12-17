import type { CompiledScene, ContextValue, ExtensionContextDefinition, ExtensionNodeType } from '@vim3d/core';

import type { SourceReadOptions } from './source.js';
import { readTerrarium, type TerrariumConfig, type TerrariumElevation } from './terrarium.js';

/** One scene's bounded DEM bindings, resolved before synchronous frame evaluation. */
export class ElevationSources {
  private loaded = new Map<string, TerrariumElevation>();

  contexts(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
    const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
    const terrain: ExtensionNodeType = {
      type: 'geo:terrarium',
      props: [],
      inputs: [{ name: 'source', type: 'object' }],
      outputs: [{ name: 'grid', type: 'object' }],
      evaluate: ({ path }) => {
        const elevation = this.loaded.get(path);
        if (!elevation) throw new Error('Load the bound Terrarium elevation source before evaluating this scene');
        return { grid: elevation.grid as unknown as ContextValue };
      },
    };
    return [...base.filter(context => context !== geo), {
      name: 'geo', stage: 'geo', nodeTypes: [...geo?.nodeTypes ?? [], terrain], augmentNodeTypes: geo?.augmentNodeTypes,
    }];
  }

  async load({ graph }: CompiledScene, options: SourceReadOptions): Promise<void> {
    const nodes = new Map(graph.nodes.map(node => [node.name, node]));
    const sources = new Map(graph.edges.filter(edge => edge.dst.port === 'source').map(edge => [edge.dst.node, edge.src]));
    const requests = new Map<string, Promise<TerrariumElevation>>();
    const bindings = graph.nodes.filter(node => node.type === 'geo:terrarium').map(node => {
      const link = sources.get(node.name);
      const source = link && nodes.get(link.node);
      const config = source?.props.find(prop => prop.name === 'config')?.value;
      if (link?.port !== 'source' || source?.type !== 'source:tiles' || !config || typeof config !== 'object' ||
          !('kind' in config) || config.kind !== 'terrarium') {
        throw new TypeError(node.name + ': connect a source:tiles node with kind "terrarium"');
      }
      return { path: decodeURIComponent(node.name), source: source.name, config: config as unknown as TerrariumConfig };
    });
    this.loaded = new Map(await Promise.all(bindings.map(async ({ path, source, config }) => {
      let request = requests.get(source);
      if (!request) requests.set(source, request = readTerrarium(config, options));
      return [path, await request] as const;
    })));
  }
}
