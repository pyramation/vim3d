import { copyState, plans } from './model.js';
import type { CompiledScene } from './types.js';

export function sceneTextureAssets(scene: CompiledScene): readonly string[] {
  const plan = plans.get(scene);
  const assets = new Set<string>();
  const add = (asset: unknown) => { if (typeof asset === 'string') assets.add(asset); };
  const textures = ({ texture, normalMap, roughnessMap }: typeof plan.objects[number]['authored']) => {
    add(texture);
    add(normalMap);
    add(roughnessMap);
  };
  for (const object of plan.objects) textures(object.authored);
  for (const event of plan.events) {
    if (event.command !== 'texture') continue;
    const state = copyState(event.object.authored);
    event.edit(state);
    textures(state);
  }
  for (const node of plan.extensions.nodes.values()) {
    if (node.definition.type === 'geo:extrude' || node.definition.type === 'geo:stack') add(node.props.get('roof'));
  }
  return [...assets];
}
