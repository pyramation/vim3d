import { evaluate, type NodeDefinitionWithImpl } from '@fbp/evaluator';
import {
  findDefinition, GRAPH_INPUT, GRAPH_OUTPUT, hoistDefinitions, isRef, resolveRef, SUBNET,
  type Edge, type Graph, type Node,
} from '@fbp/spec';
import { compileScene, toStorageGraph } from '@vim3d/core';
import { blockDefinitions as sceneDefinitions } from '@vim3d/react';
import { createDocument, type UINode } from 'blocks-schema';
import { blockDefinitions as texDefinitions } from 'latex2react';

const compiled = compileScene({
  path: 'orbit.vim3d',
  text: [
    'position 3 4 11',
    'camera lookat 0 0 0',
    'add cube',
    'name moving-cube',
    'scale 0.2 0.2 0.2',
    'diffuse 0.16 0.48 0.94 1',
    'ambient 0.03 0.07 0.18 1',
    'expr /obj/moving-cube/tx "($F - 5) / 2"',
    'add cube',
    'name origin',
    'scale 0.06 0.06 0.06',
    'ambient 0.6 0.7 0.9 1',
    'add light',
    'position -3 6 5',
    'light dir',
  ].join('\n'),
}, { frameCount: 11 });
if ('diagnostics' in compiled) throw new Error(compiled.diagnostics.map(d => d.message).join('; '));

const sceneGraph = toStorageGraph(compiled.value);
const scene = {
  context: 'web',
  category: 'scene',
  name: 'orbit',
  graph: sceneGraph as unknown as Graph,
  props: sceneDefinitions[0].props.filter(prop => prop.name !== 'scene'),
};

const input = (name: string, portName: string): Node => ({
  name, type: GRAPH_INPUT, props: [{ name: 'portName', value: portName }, { name: 'dataType', value: 'number' }],
});
const output = (name: string, dataType: string): Node => ({
  name, type: GRAPH_OUTPUT, props: [{ name: 'portName', value: name }, { name: 'dataType', value: dataType }],
});
const edge = (node: string, port: string, target: string, inputPort: string): Edge => ({
  src: { node, port }, dst: { node: target, port: inputPort },
});

const presentation: NodeDefinitionWithImpl = {
  context: 'web',
  category: 'demo',
  name: 'Presentation',
  inputs: [{ name: 'a', type: 'number' }],
  outputs: [{ name: 'value', type: 'string' }, { name: 'values', type: 'object' }],
  impl: ({ a }) => {
    const x = (a - 5) / 2;
    const formula = `$$x = \\frac{${a} - 5}{2} = ${x}$$`;
    const plot = [
      '\\psset{unit=0.85cm}',
      '\\begin{pspicture}(-3.5,-0.75)(3.5,3.75)',
      '\\psaxes[labels=none]{->}(0,0)(-3,-0.5)(3,3.5)',
      `\\psplot[algebraic,linecolor=blue,plotpoints=80]{${Math.max(-3, x - 3)}}{${Math.min(3, x + 3)}}{(x-(${x}))^2/3}`,
      `\\psdots[linecolor=blue](${x},0)`,
      '\\end{pspicture}',
    ].join('\n');
    return { value: formula, values: { a, formula, plot } };
  },
};

const paper: Node = {
  name: 'paper', type: SUBNET, context: 'web',
  nodes: [
    input('localA', 'a'),
    { name: 'presentation', type: 'demo:Presentation' },
    output('values', 'object'),
    { name: 'equation', type: 'latex2js:Tex', props: [{ name: 'content', value: { ref: './presentation' } }] },
    { name: 'plot', type: 'latex2js:Tex', props: [{ name: 'content', value: { ref: './values.plot' } }] },
    { name: 'figure', type: 'scene:orbit', props: [
      { name: 'frame', value: { ref: './localA' } }, { name: 'playing', value: false },
      { name: 'width', value: '100%' }, { name: 'height', value: 280 },
    ] },
  ],
  edges: [edge('localA', 'value', 'presentation', 'a'), edge('presentation', 'values', 'values', 'value')],
};

const graph: Graph = hoistDefinitions({
  name: 'interactive-paper',
  context: 'web',
  nodes: [
    input('slider', 'a'),
    {
      name: 'controls', type: SUBNET, context: 'js',
      nodes: [input('input', 'a'), output('a', 'number')],
      edges: [edge('input', 'value', 'a', 'value')],
    },
    paper,
  ],
  edges: [edge('slider', 'value', 'controls', 'a'), edge('controls', 'a', 'paper', 'a')],
  definitions: [...texDefinitions, ...sceneDefinitions, scene, {
    context: presentation.context, category: presentation.category, name: presentation.name,
    inputs: presentation.inputs, outputs: presentation.outputs,
  }],
});

function sceneStorage(body: Graph): Graph {
  const definitions = new Set<NonNullable<Graph['definitions']>[number]>();
  function visit(nodes: Node[], context: string | undefined) {
    for (const node of nodes) {
      const definition = findDefinition(graph, node, context);
      if (definition) definitions.add(definition);
      if (node.nodes) visit(node.nodes, node.context ?? context);
    }
  }
  visit(body.nodes, body.context);
  return { ...body, definitions: [...definitions] };
}

const renderDefinitions = new Map(
  graph.definitions?.flatMap(definition =>
    definition.graph ? [[definition, { ...definition, graph: sceneStorage(definition.graph) }] as const] : []),
);

export async function demoDocument(a: number) {
  const values: { a: number; formula: string; plot: string } = await evaluate(
    graph,
    { definitions: [presentation], inputs: { a }, outputNode: paper.name, outputPort: 'values' },
  );
  const localValues = new Map<string, unknown>([
    ['/paper/localA', values.a],
    ['/paper/presentation', values.formula],
    ['/paper/values.plot', values.plot],
  ]);
  const children: UINode[] = (paper.nodes ?? [])
    .filter(node => node.type === 'latex2js:Tex' || node.type.startsWith('scene:'))
    .map(node => {
      const definition = findDefinition(graph, node, paper.context);
      if (!definition) throw new Error(`No definition for ${node.type}`);
      const renderDefinition = renderDefinitions.get(definition);
      const props = Object.fromEntries((node.props ?? []).map(({ name, value }) => {
        if (!isRef(value)) return [name, value];
        const { path, prop } = resolveRef('/paper', value.ref);
        return [name, localValues.get(prop === undefined ? path : `${path}.${prop}`)];
      }));
      return {
        key: node.name, type: node.type, children: [],
        props: { ...props, ...(renderDefinition ? { definition: renderDefinition } : {}) },
      };
    });
  return createDocument({
    key: paper.name, type: 'demo:Layout', props: { plotRevision: values.a }, children,
  }, { id: 'interactive-paper' });
}
