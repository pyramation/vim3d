import { type ExtensionContextDefinition, type ExtensionNodeType } from '@vim3d/core';

import { evaluateGrammar } from './grammar.js';

export const name = '@vim3d/buildings';
export { derive, type GrammarOptions, type Piece, type Scope } from './grammar.js';

/** The building nodes: `geo:grammar`. */
export function buildingNodeTypes(): ExtensionNodeType[] {
  return [
    {
      type: 'geo:grammar', inputs: [], outputs: [{ name: 'geometry', type: 'object' }, { name: 'points', type: 'object' }],
      props: [
        { name: 'rules', type: 'object', required: true }, { name: 'start', type: 'string' },
        { name: 'width', type: 'number', default: 10 }, { name: 'height', type: 'number', default: 0 },
        { name: 'depth', type: 'number', default: 10 }, { name: 'params', type: 'object' }, { name: 'colors', type: 'object' },
        { name: 'seed', type: 'number', default: 1 },
      ],
      evaluate: evaluateGrammar,
    },
  ];
}

/**
 * Installs the building nodes: returns `base` (a host's other extension contexts) with the building nodes added to
 * its geometry context. Pass the result as `contexts` when compiling a scene.
 *
 *     compileScene(source, { contexts: buildings() })
 */
export function buildings(base: readonly ExtensionContextDefinition[] = []): readonly ExtensionContextDefinition[] {
  const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
  const nodes = buildingNodeTypes();
  const taken = geo?.nodeTypes.find(node => nodes.some(own => own.type === node.type));
  if (taken) throw new Error('Duplicate node type: ' + taken.type);
  const extended: ExtensionContextDefinition = geo
    ? { ...geo, nodeTypes: [...geo.nodeTypes, ...nodes] }
    : { name: 'geo', stage: 'geo', nodeTypes: nodes };
  return geo ? base.map(context => (context === geo ? extended : context)) : [...base, extended];
}
