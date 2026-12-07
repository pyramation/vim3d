import { BUILTIN_CONTEXTS, type CompiledScene, type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, type GraphPort } from '@vim3d/core';
import type { Feature } from '@vim3d/geojson';
import type { Object3D } from 'three';

import { DetailBudget, type DetailBudgetOptions } from './detail-budget.js';
import type { TileOrigin } from './manifest.js';

export { DetailBudget, type DetailBudgetOptions, type DetailRank,detailRank } from './detail-budget.js';

export type TileBuilder = (
  tile: {
    readonly id: string;
    readonly source: string;
    readonly features: readonly Feature[];
    readonly sources?: Readonly<Partial<Record<string, readonly Feature[]>>>;
  },
  ctx: { readonly origin: TileOrigin; readonly props: ContextValues; readonly budget?: DetailBudget },
) => Object3D | Promise<Object3D>;

export interface TileBuilderRegistration {
  readonly type: string;
  readonly build: TileBuilder;
  readonly props?: readonly ExtensionPropDefinition[];
  readonly sourcePorts?: readonly string[];
  /** Detail budget shared by all tiles of a binding, fixed or derived from the builder node's props. */
  readonly detailBudget?: DetailBudgetOptions | ((props: ContextValues) => DetailBudgetOptions | undefined);
}

function extraProps(props: readonly ExtensionPropDefinition[], existing: readonly ExtensionPropDefinition[]) {
  return props.filter(prop => !existing.some(base => base.name === prop.name))
    .map(prop => prop.required ? { ...prop, required: false } : prop);
}

function additionalInputs(type: string, names: readonly string[], existing: readonly GraphPort[]): GraphPort[] {
  return names.flatMap(name => {
    const input = existing.find(port => port.name === name);
    if (input && input.type !== 'object') throw new Error('Tile source port must be an object: ' + type + '/' + name);
    return input ? [] : [{ name, type: 'object' }];
  });
}

export class TileBuilders {
  private readonly builders = new Map<string, TileBuilderRegistration>();

  constructor(registrations: readonly TileBuilderRegistration[] = []) {
    for (const { type, build, props, sourcePorts, detailBudget } of registrations) {
      this.register(type, build, props, sourcePorts, detailBudget);
    }
  }

  register(
    type: string, build: TileBuilder, props: readonly ExtensionPropDefinition[] = [], sourcePorts: readonly string[] = [],
    detailBudget?: TileBuilderRegistration['detailBudget'],
  ): void {
    if (typeof build !== 'function') throw new TypeError('Missing tile builder for ' + type);
    if (this.builders.has(type)) throw new Error('Duplicate tile builder: ' + type);
    if (!Array.isArray(sourcePorts) || sourcePorts.includes('source') || new Set(sourcePorts).size !== sourcePorts.length) {
      throw new TypeError('Expected unique secondary tile source ports for ' + type);
    }
    if (detailBudget !== undefined && typeof detailBudget !== 'function') void new DetailBudget(detailBudget);
    this.builders.set(type, { type, build, props, sourcePorts: [...sourcePorts], ...(detailBudget && { detailBudget }) });
  }

  contexts(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
    if (!this.builders.size) return base;
    const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
    const builtinGeo = BUILTIN_CONTEXTS.find(context => context.name === 'geo')!;
    const types = new Map(geo?.nodeTypes.map(node => [node.type, node]));
    const augmentNodeTypes = new Map(geo?.augmentNodeTypes?.map(node => [node.type, node]));
    for (const { type, props, sourcePorts } of this.builders.values()) {
      const node = types.get(type);
      const names = ['source', ...sourcePorts];
      const builtin = builtinGeo.nodeTypes.find(node => node.type === type);
      if (builtin) {
        const extra = augmentNodeTypes.get(type);
        const inputs = extra?.inputs ?? [];
        const existingProps = [...builtin.props, ...extra?.props ?? []];
        augmentNodeTypes.set(type, {
          type,
          inputs: [...inputs, ...additionalInputs(type, names, [...builtin.inputs, ...inputs])],
          props: [...extra?.props ?? [], ...extraProps(props, existingProps)],
          tileSourcePorts: sourcePorts,
        });
        continue;
      }
      const inputs = node?.inputs.filter(port => port.name !== 'source') ?? [];
      types.set(type, {
        type, props: node ? [...node.props, ...extraProps(props, node.props)] : props,
        inputs: [...inputs, ...additionalInputs(type, names, inputs)],
        outputs: node?.outputs ?? [],
        evaluate: node?.evaluate ?? (() => ({})),
        tileSourcePorts: sourcePorts,
      } satisfies ExtensionNodeType);
    }
    return [...base.filter(context => context !== geo), {
      name: 'geo', stage: 'geo', nodeTypes: [...types.values()], augmentNodeTypes: [...augmentNodeTypes.values()],
    }];
  }

  bindings({ graph }: CompiledScene) {
    const nodes = new Map(graph.nodes.map(node => [node.name, node]));
    const bound = new Map<string, Map<string, unknown>>();
    for (const { src, dst } of graph.edges) {
      if (src.port !== 'source') continue;
      const source = nodes.get(src.node);
      if (source?.type !== 'source:tiles') continue;
      const builder = nodes.get(dst.node)!;
      if (builder.type === 'geo:terrarium') continue;
      const registration = this.builders.get(builder.type);
      if (dst.port !== 'source' && !registration?.sourcePorts.includes(dst.port)) continue;
      const config = source.props.find(prop => prop.name === 'config')?.value;
      const ports = bound.get(dst.node) ?? new Map<string, unknown>();
      ports.set(dst.port, config);
      bound.set(dst.node, ports);
    }
    return [...bound].map(([path, ports]) => {
      const builder = nodes.get(path)!;
      const registration = this.builders.get(builder.type);
      if (!registration) throw new Error('No tile builder registered for ' + builder.type);
      if (!ports.has('source')) throw new Error('Missing primary tile source for ' + path);
      const props = Object.fromEntries(builder.props.map(({ name, value }) => [name, value])) as ContextValues;
      for (const prop of registration.props ?? []) {
        if (prop.required && !Object.hasOwn(props, prop.name)) {
          throw new Error('Missing required tile builder prop: ' + builder.type + '/' + prop.name);
        }
      }
      const sources = [...ports].filter(([name]) => name !== 'source');
      const { detailBudget } = registration;
      const budget = typeof detailBudget === 'function' ? detailBudget(props) : detailBudget;
      return {
        config: ports.get('source'), props, build: registration.build,
        ...(budget && { budget: new DetailBudget(budget) }),
        ...(sources.length && { sources: Object.fromEntries(sources) as Readonly<Record<string, unknown>> }),
      };
    });
  }
}
