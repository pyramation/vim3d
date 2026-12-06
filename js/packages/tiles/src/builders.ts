import { BUILTIN_CONTEXTS, type CompiledScene, type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition } from '@vim3d/core';
import type { Feature } from '@vim3d/geojson';
import type { Object3D } from 'three';

import type { TileOrigin } from './manifest.js';

export type TileBuilder = (
  tile: { readonly id: string; readonly source: string; readonly features: readonly Feature[] },
  ctx: { readonly origin: TileOrigin; readonly props: ContextValues },
) => Object3D | Promise<Object3D>;

export interface TileBuilderRegistration {
  readonly type: string;
  readonly build: TileBuilder;
  readonly props?: readonly ExtensionPropDefinition[];
}

export class TileBuilders {
  private readonly builders = new Map<string, TileBuilderRegistration>();

  constructor(registrations: readonly TileBuilderRegistration[] = []) {
    for (const { type, build, props } of registrations) this.register(type, build, props);
  }

  register(type: string, build: TileBuilder, props: readonly ExtensionPropDefinition[] = []): void {
    if (typeof build !== 'function') throw new TypeError('Missing tile builder for ' + type);
    if (this.builders.has(type)) throw new Error('Duplicate tile builder: ' + type);
    this.builders.set(type, { type, build, props });
  }

  contexts(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
    if (!this.builders.size) return base;
    const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
    const builtinGeo = BUILTIN_CONTEXTS.find(context => context.name === 'geo')!;
    const types = new Map(geo?.nodeTypes.map(node => [node.type, node]));
    const augmentNodeTypes = new Map(geo?.augmentNodeTypes?.map(node => [node.type, node]));
    for (const { type, props } of this.builders.values()) {
      const node = types.get(type);
      const source = { name: 'source', type: 'object' } as const;
      const builtin = builtinGeo.nodeTypes.find(node => node.type === type);
      if (builtin) {
        const extra = augmentNodeTypes.get(type);
        const inputs = extra?.inputs ?? [];
        const existingProps = [...builtin.props, ...extra?.props ?? []];
        augmentNodeTypes.set(type, {
          type,
          inputs: [...inputs, ...(![...builtin.inputs, ...inputs].some(input => input.name === source.name) ? [source] : [])],
          props: [...extra?.props ?? [], ...props.filter(prop => !existingProps.some(existing => existing.name === prop.name))],
        });
        continue;
      }
      types.set(type, {
        type, props: [...(node?.props ?? []), ...props.filter(prop => !node?.props.some(existing => existing.name === prop.name))],
        inputs: [...(node?.inputs.filter(port => port.name !== source.name) ?? []), source],
        outputs: node?.outputs ?? [],
        evaluate: node?.evaluate ?? (() => ({})),
      } satisfies ExtensionNodeType);
    }
    return [...base.filter(context => context !== geo), {
      name: 'geo', stage: 'geo', nodeTypes: [...types.values()], augmentNodeTypes: [...augmentNodeTypes.values()],
    }];
  }

  bindings({ graph }: CompiledScene) {
    const nodes = new Map(graph.nodes.map(node => [node.name, node]));
    return graph.edges.flatMap(({ src, dst }) => {
      if (src.port !== 'source' || dst.port !== 'source') return [];
      const source = nodes.get(src.node);
      if (source?.type !== 'source:tiles') return [];
      const builder = nodes.get(dst.node)!;
      const registration = this.builders.get(builder.type);
      if (!registration) throw new Error('No tile builder registered for ' + builder.type);
      const config = source.props.find(prop => prop.name === 'config')?.value;
      const props = Object.fromEntries(builder.props.map(({ name, value }) => [name, value])) as ContextValues;
      return [{ config, props, build: registration.build }];
    });
  }
}
