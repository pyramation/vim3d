import { fail, type EvaluationGraph, type GraphEdge, type GraphNode, type GraphPort, type SourceLocation } from './types.js';

interface Step {
  node: GraphNode;
  dependencies: Set<string>;
  wires: { path: string; output: string; input: string }[];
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
    this.addNode(path, { context, type, props, inputs: [], outputs: [{ name: 'value', type: portType }] }, source);
  }

  addNode(path: string, node: Omit<GraphNode, 'name'>, source?: SourceLocation): void {
    this.steps.set(path, { node: { ...node, name: graphName(path) }, dependencies: new Set(), wires: [], source });
  }

  depend(to: string, on: string): void {
    this.steps.get(to).dependencies.add(on);
  }

  wire(to: string, input: string, from: string, output: string): void {
    const step = this.steps.get(to);
    step.dependencies.add(from);
    step.wires.push({ path: from, output, input });
  }

  expose(path: string, port: GraphPort): void {
    const step = this.steps.get(path);
    if (!step.node.outputs.some(output => output.name === port.name)) {
      step.node = { ...step.node, outputs: [...step.node.outputs, port] };
    }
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
    const edges: GraphEdge[] = [];
    const nodes = paths.map(path => {
      const { node, dependencies, wires } = this.steps.get(path);
      const typedInputs = wires.sort((a, b) =>
        comparePaths(a.input, b.input) || comparePaths(a.path, b.path) || comparePaths(a.output, b.output)).map(({ path: from, output, input }) => {
        const source = this.steps.get(from).node;
        edges.push({ src: { node: source.name, port: output }, dst: { node: node.name, port: input } });
        return { name: input, type: source.outputs.find(port => port.name === output).type };
      });
      if (node.context !== 'obj' && node.context !== 'ch') {
        return node;
      }
      const wired = new Set(wires.map(wire => wire.path));
      const inputs = [...dependencies].filter(dep => !wired.has(dep)).sort(comparePaths).map(dep => {
        const source = this.steps.get(dep).node;
        const output = source.outputs[0];
        edges.push({ src: { node: source.name, port: output.name }, dst: { node: node.name, port: source.name } });
        return { name: source.name, type: output.type };
      });
      return { ...node, inputs: [...new Map([...node.inputs, ...inputs, ...typedInputs].map(port => [port.name, port])).values()] };
    });
    return { order, graph: { name: 'scene', nodes, edges } };
  }
}
