import { type ContextValues, type ExtensionNodeType, fail, freeze } from '@vim3d/core';

import { type Baked, bakePattern } from './pattern.js';
import { type WaterDefinition, type WaterKinds, waterKinds, type Wave } from './water-kinds.js';

export const waterDefaults = { width: 40, depth: 40, level: 0, cuts: 64, calm: 1, seed: 0, resolution: 256, wind: 0 };

// Held once: looked up for every corner, the global is many times slower where globals are wrapped, as under a test runner.
const math = Math;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const bakes = new WeakMap<WaterKinds, Map<string, Baked>>();
const gravity = 9.81;

/** Where a corner of the level surface is carried by the waves at a time, and which way the surface faces there. */
export function waveAt(waves: readonly Wave[], x: number, z: number, time: number, calm = 1, turn = 0): { position: [number, number, number]; normal: [number, number, number] } {
  let px = x, py = 0, pz = z, nx = 0, ny = 1, nz = 0;
  for (const wave of waves) {
    const k = math.PI * 2 / wave.length, height = wave.height * calm, bearing = (wave.toward + turn) * math.PI / 180;
    // A compass bearing: north is -z and east is +x.
    const dx = math.sin(bearing), dz = -math.cos(bearing);
    // Deep water: a longer wave runs faster.
    const speed = math.sqrt(gravity / k) * (wave.speed ?? 1), phase = k * (dx * x + dz * z - speed * time);
    // How far the water is drawn toward each crest, as a share of the wave's height, which sharpens the crest: never
    // so far that the surface folds over.
    const steep = math.min(wave.steep ?? 0.7, 1 / (k * math.max(height, 1e-9) * waves.length)), sin = math.sin(phase), cos = math.cos(phase);
    px += steep * height * dx * cos; pz += steep * height * dz * cos; py += height * sin;
    nx -= dx * k * height * cos; nz -= dz * k * height * cos; ny -= steep * k * height * sin;
  }
  const length = math.hypot(nx, ny, nz);
  return { position: [px, py, pz], normal: [nx / length, ny / length, nz / length] };
}

function evaluateWater(path: string, props: ContextValues, time: number, kinds: WaterKinds): ContextValues {
  const invalid = (message: string): never => fail('invalid-water', `${path}: ${message}`);
  const { kind = 'lake', definition } = props;
  if (definition === undefined && (typeof kind !== 'string' || !Object.hasOwn(kinds, kind))) return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  const chosen = (definition ?? kinds[kind as string]) as unknown as WaterDefinition;
  if (!isRecord(chosen) || !isRecord(chosen.surface)) return invalid('definition must be an object with a surface: a pattern (see the specification)');
  const number = (name: keyof typeof waterDefaults, least: number, most: number): number => {
    const value = props[name] ?? waterDefaults[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < least || value > most) return invalid(`${name} must be a number from ${least} to ${most}`);
    return value;
  };
  const width = number('width', 0.01, 100000), depth = number('depth', 0.01, 100000), level = number('level', -100000, 100000), calm = number('calm', 0, 10);
  const cuts = math.round(number('cuts', 1, 256)), seed = number('seed', -2147483648, 2147483647), resolution = number('resolution', 4, 1024), wind = number('wind', -360, 720);
  if (!Number.isFinite(time)) return invalid('time must be a number');
  const waves = chosen.waves ?? [];
  if (!Array.isArray(waves) || !waves.every(wave => isRecord(wave) && [wave.length, wave.height, wave.toward].every(Number.isFinite) && (wave.length as number) > 0 && (wave.height as number) >= 0)) {
    return invalid('waves must each have a length above 0, a height and a bearing they run toward');
  }
  let kept = bakes.get(kinds);
  if (!kept) bakes.set(kinds, kept = new Map());
  const which = JSON.stringify([definition === undefined ? kind : chosen.surface, seed, resolution, props.params, props.colors]);
  let baked = kept.get(which);
  if (!baked) {
    baked = bakePattern(chosen.surface, {
      resolution, seed, ...(props.params !== undefined && { params: props.params as Record<string, unknown> }), ...(props.colors !== undefined && { colors: props.colors as Record<string, unknown> }),
    }, path);
    if (kept.size >= 16) kept.delete(kept.keys().next().value!);
    kept.set(which, baked);
  }
  // The ripples slide with the flow; the waves run on their own bearings. `wind` turns both.
  const flow = chosen.flow ?? { speed: 0, toward: 0 }, bearing = (flow.toward + wind) * math.PI / 180;
  const slideX = math.sin(bearing) * flow.speed * time, slideZ = -math.cos(bearing) * flow.speed * time;
  const across = math.max(1, math.round(cuts * math.min(1, width / depth))), along = math.max(1, math.round(cuts * math.min(1, depth / width)));
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= across; i++) {
      const x = (i / across - 0.5) * width, z = (j / along - 0.5) * depth;
      // The edge stays where it is, so the water meets its banks: the waves grow over the first cut in from it.
      const edge = (i === 0 || j === 0 || i === across || j === along) && waves.length ? 0 : 1;
      const { position, normal } = waveAt(waves, x, z, time, calm * edge, wind);
      positions.push(position[0], level + position[1], position[2]);
      normals.push(...normal);
      uvs.push((x - slideX) / baked.size, -(z - slideZ) / baked.size);
      colors.push(1, 1, 1);
    }
  }
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const at = j * (across + 1) + i;
      indices.push(at, at + across + 1, at + across + 2, at, at + across + 2, at + 1);
    }
  }
  const mean = baked.roughness ? baked.roughness.pixels[0] / 255 : 0.08;
  return freeze({
    geometry: {
      primitive: 'mesh', positions, indices, normals, colors, uvs, smooth: true, image: baked.image, ...(baked.normal && { normalImage: baked.normal }),
      // How sharply it mirrors: a number, since the whole surface is one.
      roughness: mean, water: true,
    },
    // Water with no ripples gives a level relief, as a pattern with none does.
    image: baked.image, normal: baked.normal ?? { width: 1, height: 1, pixels: [128, 128, 255, 255], repeat: true },
  }) as unknown as ContextValues;
}

/**
 * `geo:water`: a surface of water of a kind, `width` by `depth` at `level`, moved by the kind's waves at the node's
 * `time`. Its geometry carries the water's colour and ripples as images and how sharply it mirrors as `roughness`.
 */
export function waterNodeTypes(kinds: WaterKinds = waterKinds): ExtensionNodeType[] {
  return [{
    type: 'geo:water', inputs: [{ name: 'time', type: 'number' as const }], outputs: ['geometry', 'image', 'normal'].map(output => ({ name: output, type: 'object' as const })),
    props: [
      { name: 'kind', type: 'string', default: 'lake' }, { name: 'definition', type: 'object' }, { name: 'params', type: 'object' }, { name: 'colors', type: 'object' },
      ...Object.entries(waterDefaults).map(([name, value]) => ({ name, type: 'number' as const, default: value })),
    ],
    evaluate: ({ path, props, inputs }) => evaluateWater(path, props, typeof inputs.time === 'number' ? inputs.time : 0, kinds),
  }];
}
