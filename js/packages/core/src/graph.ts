import { fail, type EvaluationGraph, type GraphNode, type GraphPort, type SourceLocation } from './types.js';

interface Step {
  node: GraphNode;
  dependencies: Set<string>;
  source?: SourceLocation;
}

const encoder = new TextEncoder();
const graphName = (path: string) => path.replaceAll('%', '%25').replaceAll('/', '%2F');
export function comparePaths(a: string, b: string): number {
  if (a === b) return 0;
  const x = encoder.encode(a), y = encoder.encode(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return x.length - y.length;
}

export class GraphBuilder {
  private steps = new Map<string, Step>();

  add(path: string, type: string, portType: GraphPort['type'], props: GraphNode['props'], source?: SourceLocation): void {
    const context = path.startsWith('/ch/') ? 'ch' : 'obj';
    this.steps.set(path, { node: { name: graphName(path), context, type, props, inputs: [],
      outputs: [{ name: 'value', type: portType }] }, dependencies: new Set(), source });
  }

  depend(to: string, on: string): void {
    this.steps.get(to).dependencies.add(on);
  }

  finish(): { order: string[]; graph: EvaluationGraph } {
    const paths = [...this.steps.keys()].sort(comparePaths);
    const counts = new Map<string, number>();
    const readers = new Map<string, string[]>();
    for (const path of paths) {
      const { dependencies } = this.steps.get(path);
      counts.set(path, dependencies.size);
      for (const dependency of dependencies) {
        const list = readers.get(dependency) ?? [];
        list.push(path);
        readers.set(dependency, list);
      }
    }
    const ready = paths.filter(path => !counts.get(path)).reverse();
    const order: string[] = [];
    while (ready.length) {
      const path = ready.pop();
      order.push(path);
      for (const reader of readers.get(path) ?? []) {
        const count = counts.get(reader) - 1;
        counts.set(reader, count);
        if (!count) {
          let left = 0, right = ready.length;
          while (left < right) {
            const mid = (left + right) >>> 1;
            if (comparePaths(ready[mid], reader) > 0) left = mid + 1;
            else right = mid;
          }
          ready.splice(left, 0, reader);
        }
      }
    }
    if (order.length !== paths.length) {
      const chain: string[] = [];
      const indices = new Map<string, number>();
      let path = paths.find(path => counts.get(path) > 0);
      while (!indices.has(path)) {
        indices.set(path, chain.length);
        chain.push(path);
        path = [...this.steps.get(path).dependencies].filter(dep => counts.get(dep) > 0).sort(comparePaths)[0];
      }
      const cycle = [...chain.slice(indices.get(path)), path];
      fail('dependency-cycle', 'Dependency cycle: ' + cycle.join(' -> '), this.steps.get(path).source, cycle);
    }
    const edges: EvaluationGraph['edges'][number][] = [];
    const nodes = paths.map(path => {
      const { node, dependencies } = this.steps.get(path);
      const inputs = [...dependencies].sort(comparePaths).map(dep => {
        const source = this.steps.get(dep).node;
        const output = source.outputs[0];
        edges.push({ src: { node: source.name, port: output.name }, dst: { node: node.name, port: source.name } });
        return { name: source.name, type: output.type };
      });
      return { ...node, inputs };
    });
    return { order, graph: { name: 'scene', nodes, edges } };
  }
}
