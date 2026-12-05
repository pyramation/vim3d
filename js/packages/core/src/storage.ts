import type { EvaluationGraph, GraphEdge, GraphPort, GraphPortType } from './types.js';

interface StorageProp {
  readonly name: string;
  readonly value?: unknown;
}

interface StorageNode {
  readonly name: string;
  readonly context: string;
  readonly type: string;
  readonly props: readonly StorageProp[];
}

interface StoragePortDefinition {
  readonly name: string;
  readonly type?: GraphPortType;
  readonly multi?: boolean;
}

interface StorageNodeDefinition {
  readonly context: string;
  readonly name: string;
  readonly category: string;
  readonly inputs: readonly StoragePortDefinition[];
  readonly outputs: readonly StoragePortDefinition[];
  readonly props: readonly Omit<StoragePortDefinition, 'multi'>[];
}

export interface StorageGraph {
  readonly name: string;
  readonly nodes: readonly StorageNode[];
  readonly edges: readonly GraphEdge[];
  readonly definitions: readonly StorageNodeDefinition[];
}

function declare(ports: Map<string, StoragePortDefinition>, { name, type }: GraphPort, multi = false): void {
  const previous = ports.get(name);
  ports.set(name, {
    name,
    ...((!previous || previous.type === type) && { type }),
    ...((multi || previous?.multi) && { multi: true }),
  });
}

export function toStorageGraph(graph: EvaluationGraph): StorageGraph {
  const connectionCounts = new Map<string, number>();
  const portKey = (node: string, port: string) => JSON.stringify([node, port]);
  for (const { dst } of graph.edges) {
    const key = portKey(dst.node, dst.port);
    connectionCounts.set(key, (connectionCounts.get(key) ?? 0) + 1);
  }

  const definitions = new Map<string, {
    context: string;
    name: string;
    category: string;
    inputs: Map<string, StoragePortDefinition>;
    outputs: Map<string, StoragePortDefinition>;
    props: Map<string, StoragePortDefinition>;
  }>();
  const nodes = graph.nodes.map(({ name, context, type, inputs, outputs, props }) => {
    const key = JSON.stringify([context, type]);
    const definition = definitions.get(key) ?? {
      context,
      name: type,
      category: type.split(':', 1)[0],
      inputs: new Map<string, StoragePortDefinition>(),
      outputs: new Map<string, StoragePortDefinition>(),
      props: new Map<string, StoragePortDefinition>(),
    };
    definitions.set(key, definition);
    for (const port of inputs) {
      declare(definition.inputs, port, (connectionCounts.get(portKey(name, port.name)) ?? 0) > 1);
    }
    for (const port of outputs) declare(definition.outputs, port);
    for (const prop of props) declare(definition.props, prop);
    return {
      name, context, type,
      props: props.map(({ name, value }) => ({ name, ...(value !== undefined && { value }) })),
    };
  });

  return {
    name: graph.name,
    nodes,
    edges: graph.edges,
    definitions: [...definitions.values()].map(({ inputs, outputs, props, ...identity }) => ({
      ...identity, inputs: [...inputs.values()], outputs: [...outputs.values()], props: [...props.values()],
    })),
  };
}
