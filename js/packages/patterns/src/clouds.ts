import { type ContextValues, type ExtensionNodeType, fail, freeze } from '@vim3d/core';

import { cloudKinds } from './cloud-kinds.js';
import { type Baked, bakePattern, type PatternDefinition, type PatternKinds } from './pattern.js';

/** How high each kind of cloud floats, in scene units, where `height` is left as it comes. */
export const cloudHeights: Readonly<Record<string, number>> = { cumulus: 1500, stratocumulus: 1800, altocumulus: 4500, cirrus: 9000, stratus: 700, overcast: 1200 };
/** How much of each kind holds to the horizon, where `horizon` is left as it comes: a sheet of cloud does, scattered cloud thins away. */
export const cloudHorizons: Readonly<Record<string, number>> = { stratus: 1, overcast: 1 };
export const cloudDefaults = { height: -1, reach: 14, softness: -1, coverage: -1, scale: 1, seed: 0, resolution: 256, wind: 270, speed: 0, opacity: 1, horizon: -1 };
/** Past its reach a layer that holds to the horizon goes on, level, by these multiples of its reach; then it drops below the horizon. */
const rings = [1.6, 2.5, 12, 150];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const bakes = new WeakMap<PatternKinds, Map<string, Baked>>();
/** How finely the layer is cut: a renderer may bend it, and each piece of it must stay small. */
const cuts = 24;

function evaluateClouds(path: string, props: ContextValues, time: number, kinds: PatternKinds): ContextValues {
  const invalid = (message: string): never => fail('invalid-clouds', `${path}: ${message}`);
  const { kind = 'cumulus', definition } = props;
  if (definition === undefined && (typeof kind !== 'string' || !Object.hasOwn(kinds, kind))) return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  const chosen = definition ?? kinds[kind as string];
  if (!isRecord(chosen)) return invalid('definition must be an object: a pattern with an alpha (see the specification)');
  const number = (name: keyof typeof cloudDefaults, least: number, most: number): number => {
    const value = props[name] ?? cloudDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < least || value > most) return invalid(`${name} must be a number from ${least} to ${most}`);
    return value;
  };
  // -1 is "as the kind comes": each floats at its own height.
  const height = (props.height ?? -1) === -1 ? (definition === undefined ? cloudHeights[kind as string] : undefined) ?? 1500 : number('height', 1, 100000);
  const reach = number('reach', 1, 60), scale = number('scale', 0.05, 20), opacity = number('opacity', 0, 1);
  const horizon = (props.horizon ?? -1) === -1 ? (definition === undefined ? cloudHorizons[kind as string] : undefined) ?? 0 : number('horizon', 0, 1);
  const wind = number('wind', -360, 720), speed = number('speed', 0, 1000), seed = number('seed', -2147483648, 2147483647), resolution = number('resolution', 4, 1024);
  if (!Number.isFinite(time)) return invalid('time must be a number');
  // Coverage and softness are the pattern's own unless set: -1 is "as the kind comes".
  const own = isRecord(chosen.params) ? chosen.params : {}, params: Record<string, unknown> = isRecord(props.params) ? { ...props.params } : {};
  for (const name of ['coverage', 'softness'] as const) {
    const value = props[name] ?? -1;
    if (typeof value !== 'number' || (value !== -1 && !(value >= 0 && value <= 1))) return invalid(`${name} must be a number from 0 to 1`);
    if (value !== -1 && Object.hasOwn(own, name)) params[name] = value;
  }
  let kept = bakes.get(kinds);
  if (!kept) bakes.set(kinds, kept = new Map());
  const which = JSON.stringify([definition === undefined ? kind : definition, seed, resolution, params, props.colors]);
  let baked = kept.get(which);
  if (!baked) {
    baked = bakePattern(chosen as unknown as PatternDefinition, { resolution, seed, params, ...(props.colors !== undefined && { colors: props.colors as Record<string, unknown> }) }, path);
    if (kept.size >= 16) kept.delete(kept.keys().next().value!);
    kept.set(which, baked);
  }
  // A level sheet at its height, reaching `reach` heights each way, cut into squares. The wind is where it blows
  // from, as a compass bearing (north is -z, east is +x); the image slides downwind with time.
  const tile = baked.size * scale, half = reach * height, toward = (wind + 180) * Math.PI / 180;
  const slideX = Math.sin(toward) * speed * time, slideZ = -Math.cos(toward) * speed * time;
  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let j = 0; j <= cuts; j++) {
    for (let i = 0; i <= cuts; i++) {
      // Finer near the middle, where the sheet is overhead and nearest.
      const a = i / cuts * 2 - 1, b = j / cuts * 2 - 1, x = a * Math.abs(a) * half, z = b * Math.abs(b) * half;
      positions.push(x, height, z);
      uvs.push((x - slideX) / tile, -(z - slideZ) / tile);
      normals.push(0, -1, 0);
      colors.push(1, 1, 1);
    }
  }
  for (let j = 0; j < cuts; j++) {
    for (let i = 0; i < cuts; i++) {
      const at = j * (cuts + 1) + i;
      indices.push(at, at + 1, at + cuts + 2, at, at + cuts + 2, at + cuts + 1);
    }
  }
  // What it is toward the horizon, where a renderer thins the image away: nothing, or the layer seen so far off
  // that it is one colour, as solid as the layer is on the whole.
  let veil: number[] | undefined;
  if (horizon > 0) {
    const { pixels } = baked.image, sum = [0, 0, 0, 0];
    for (let at = 0; at < pixels.length; at += 4) {
      const alpha = pixels[at + 3] / 255;
      sum[0] += pixels[at] * alpha; sum[1] += pixels[at + 1] * alpha; sum[2] += pixels[at + 2] * alpha; sum[3] += alpha;
    }
    const solid = sum[3] / (pixels.length / 4);
    veil = [...sum.slice(0, 3).map(part => +(part / Math.max(sum[3], 1e-9) / 255).toFixed(4)), +(solid * horizon).toFixed(4)];
    // And it has to reach there: past its edge it goes on, level, then down below the horizon.
    const edge: number[] = [];
    for (let i = 0; i < cuts; i++) edge.push(i);
    for (let j = 0; j < cuts; j++) edge.push(j * (cuts + 1) + cuts);
    for (let i = cuts; i > 0; i--) edge.push(cuts * (cuts + 1) + i);
    for (let j = cuts; j > 0; j--) edge.push(j * (cuts + 1));
    let inner = edge;
    for (const [far, drop] of [...rings.map(ring => [ring, 0]), [rings[rings.length - 1], 0.06]]) {
      const outer = edge.map(at => {
        const x = positions[at * 3] * far, z = positions[at * 3 + 2] * far;
        positions.push(x, drop ? -drop * far * half : height, z);
        uvs.push((x - slideX) / tile, -(z - slideZ) / tile);
        normals.push(0, -1, 0);
        colors.push(1, 1, 1);
        return positions.length / 3 - 1;
      });
      for (let i = 0; i < edge.length; i++) {
        const next = (i + 1) % edge.length;
        indices.push(inner[i], inner[next], outer[next], inner[i], outer[next], outer[i]);
      }
      inner = outer;
    }
  }
  return freeze({
    geometry: { primitive: 'mesh', positions, indices, normals, colors, uvs, image: baked.image, sky: true, ...(opacity < 1 && { opacity }), ...(veil && { horizon: veil }) },
    image: baked.image,
  }) as unknown as ContextValues;
}

/**
 * `geo:clouds`: a layer of cloud at a height, of a kind or written as a pattern. Its `geometry` is a level sheet
 * that carries the cloud's image and is marked `sky`: a renderer draws it in the sky, lit by the time of day,
 * behind everything else, casting no shadow.
 */
export function cloudNodeTypes(kinds: PatternKinds = cloudKinds): ExtensionNodeType[] {
  return [{
    type: 'geo:clouds', inputs: [{ name: 'time', type: 'number' as const }], outputs: ['geometry', 'image'].map(output => ({ name: output, type: 'object' as const })),
    props: [
      { name: 'kind', type: 'string', default: 'cumulus' }, { name: 'definition', type: 'object' }, { name: 'params', type: 'object' }, { name: 'colors', type: 'object' },
      ...Object.entries(cloudDefaults).map(([name, value]) => ({ name, type: 'number' as const, default: value })),
    ],
    evaluate: ({ path, props, inputs }) => evaluateClouds(path, props, typeof inputs.time === 'number' ? inputs.time : 0, kinds),
  }];
}
