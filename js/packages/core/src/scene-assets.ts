import { copyState, plans } from './model.js';
import type { CompiledScene, ContextValue } from './types.js';

export type SceneMediaAsset = { readonly asset: string } & (
  { readonly kind: 'image' | 'video' } |
  { readonly kind: 'sequence'; readonly first: number; readonly count: number }
);

export function sceneMediaAssets(scene: CompiledScene): readonly SceneMediaAsset[] {
  const assets: SceneMediaAsset[] = [];
  for (const { definition, props } of plans.get(scene).extensions.nodes.values()) {
    const asset = props.get('asset');
    if (typeof asset !== 'string') continue;
    if (definition.type === 'img:image') assets.push({ kind: 'image', asset });
    if (definition.type === 'img:video') assets.push({ kind: 'video', asset });
    if (definition.type === 'img:sequence') assets.push({
      kind: 'sequence', asset, first: Number(props.get('first') ?? 0), count: Number(props.get('count') ?? 1),
    });
  }
  return assets;
}

export function mapGeometryTextureProp(
  type: string, key: string, value: ContextValue, map: (asset: string) => string,
): ContextValue {
  if (key === 'roof' && (type === 'geo:extrude' || type === 'geo:stack') && typeof value === 'string') return map(value);
  if (type === 'geo:stack' && key === 'storeys' && Array.isArray(value)) {
    return value.map((floor: ContextValue) =>
      floor && typeof floor === 'object' && 'material' in floor && typeof floor.material === 'string'
        ? { ...floor, material: map(floor.material) } : floor);
  }
  return value;
}

export function mapContextAssetProp(
  type: string, key: string, value: ContextValue, map: (asset: string) => string,
): ContextValue {
  if (type.startsWith('img:') && key === 'asset' && typeof value === 'string') return map(value);
  return mapGeometryTextureProp(type, key, value, map);
}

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
    for (const [key, value] of node.props) mapGeometryTextureProp(node.definition.type, key, value, asset => {
      add(asset);
      return asset;
    });
  }
  return [...assets];
}
