import { architecturalDefaults, architecturalGeometry, isArchitecturalPrimitive } from './architectural-geometry.js';
import { randomAttributes, setAttributes } from './attributes.js';
import { channelOperators } from './ch-operators.js';
import { type DrapeFeature, drapeFeature, drapePoints, ribbonMesh } from './drape.js';
import { Heightfield, type HeightGrid } from './heightfield.js';
import { jitterDefaults, jitterPoints } from './jitter.js';
import { lsystem } from './lsystem.js';
import { projectMesh } from './mesh-projection.js';
import { displaceMeshWithNoise, noiseDefaults, sampleNoise2D, type NoiseDisplacementOptions, type NoiseMesh } from './noise.js';
import { offsetCurve, offsetDefaults } from './offset.js';
import { type BarkPattern } from './bark-image.js';
import { evaluateCopy, evaluatePlace } from './place.js';
import {
  evaluatePlant, evaluateStamp, flowerDefaults, flowerMesh, fruitDefaults, fruitMesh, leafDefaults, leafMesh, tubeColors,
  tubeMesh,
} from './plant.js';
import { tintMesh } from './point-cloud.js';
import { filterPoints } from './point-filter.js';
import { placeDrawing } from './projection-map.js';
import { evaluateProjector, projectorDefaults, sampleMedia } from './projector.js';
import { resampleCurve } from './resample.js';
import { stackGeometry } from './stack.js';
import { sweepMesh } from './sweep.js';
import { applyTerrainEdits, type TerrainEdit } from './terraform.js';
import {
  fail, finite, freeze, type AudioFrameData, type ContextValue, type ContextValues, type ExtensionContextDefinition,
  type ExtensionNodeType, type ExtensionPropDefinition,
} from './types.js';

const ports = <T extends 'number' | 'object' | 'string'>(type: T, ...names: string[]) => names.map(name => ({ name, type }));
const numeric = (defaults: Record<string, number>): ExtensionPropDefinition[] => Object.entries(defaults)
  .map(([name, value]) => ({ name, type: 'number', default: value }));

interface BuiltinNodeType extends ExtensionNodeType {
  readonly evaluate: (ctx: Parameters<ExtensionNodeType['evaluate']>[0], audio?: AudioFrameData) => ContextValues;
}

const audioSource = (type: 'file' | 'mic'): BuiltinNodeType => ({
  type: 'audio:' + type,
  inputs: [],
  outputs: [...ports('object', 'signal'), ...ports('number', 'rms', 'peak')],
  props: type === 'file' ? [{ name: 'asset', type: 'string', required: true }, ...numeric({ gain: 1 })]
    : [{ name: 'device', type: 'string' }, ...numeric({ gain: 1 })],
  evaluate: ({ path, props }, audio) => {
    const gain = Math.abs(props.gain as number);
    const rms = finite((audio?.rms ?? 0) * gain, path + '/rms');
    const peak = finite((audio?.peak ?? 0) * gain, path + '/peak');
    return { signal: { rms, peak }, rms, peak };
  },
});

const audio: BuiltinNodeType[] = [
  audioSource('file'), audioSource('mic'),
  {
    type: 'audio:fft',
    inputs: ports('object', 'signal'),
    outputs: [...ports('number', 'bass', 'mid', 'high', 'centroid', 'flux'), ...ports('object', 'spectrum')],
    props: numeric({ fftSize: 2048, smoothing: 0.8 }),
    evaluate: (_, data) => ({
      bass: data?.bass ?? 0, mid: data?.mid ?? 0, high: data?.high ?? 0, centroid: data?.centroid ?? 0,
      flux: data?.flux ?? 0, spectrum: data?.spectrum ?? [],
    }),
  },
  {
    type: 'audio:envelope',
    inputs: ports('number', 'value'), outputs: ports('number', 'value'),
    props: numeric({ attack: 0.01, release: 0.1 }),
    evaluate: ({ inputs }, data) => ({ value: data?.rms ?? inputs.value ?? 0 }),
  },
];

export const geoTransformDefaults = freeze({ tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
const { algorithm, axis, ...noiseNumericDefaults } = noiseDefaults;
const noiseNumbers = { x: 0, z: 0, ...noiseNumericDefaults };
const openingsDefaults = {
  floors: 1, floor_height: 3, width: 1.2, height: 1.5, sill: 0.8, spacing: 2, margin: 0.3, min_facet_width: 0,
};

const architecture = Object.keys(architecturalDefaults).filter(isArchitecturalPrimitive).map<BuiltinNodeType>(primitive => {
  const defaults = architecturalDefaults[primitive];
  return {
    type: 'geo:' + primitive, inputs: [], outputs: ports('object', 'geometry'), props: numeric(defaults),
    evaluate: ({ path, props }) => ({
      geometry: { ...architecturalGeometry(primitive, Object.keys(defaults).map(name => props[name] as number), path) },
    }),
  };
});

const terrainMeshes = new WeakMap<object, ReturnType<Heightfield['mesh']>>();
const terraformedGrids = new WeakMap<object, WeakMap<object, HeightGrid>>();
const terrainFields = new WeakMap<object, Heightfield>();

function terrainField(grid: unknown, path: string): Heightfield {
  if (!grid || typeof grid !== 'object' || !Object.isFrozen(grid)) return new Heightfield(grid as HeightGrid, path);
  let field = terrainFields.get(grid);
  if (!field) {
    field = new Heightfield(grid as HeightGrid, path);
    terrainFields.set(grid, field);
  }
  return field;
}

const drapeProps = [{ name: 'spacing', type: 'number' as const }, ...numeric({ offset: 0 })];

function terrainDrape(field: Heightfield, source: DrapeFeature, props: ContextValues, path: string): ContextValues {
  const feature = drapeFeature(field, source, { spacing: props.spacing as number | undefined, offset: props.offset as number }, path);
  // The graph uses strict sampling so a missing feature never silently disappears.
  if (!feature) fail('missing-height', path + ': no terrain triangle');
  const geometry = feature.kind === 'ribbon' ? ribbonMesh(feature.sections) : {
    primitive: feature.kind === 'curve' ? 'curve' : 'points',
    vertices: feature.kind === 'curve' ? feature.vertices : [feature.position],
  };
  return { feature, geometry };
}

const geo: BuiltinNodeType[] = [
  {
    type: 'source:tiles', inputs: [], outputs: ports('object', 'source'),
    props: [{ name: 'config', type: 'object', required: true }],
    evaluate: ({ props }) => ({ source: props.config }),
  },
  {
    type: 'geo:sweep', inputs: ports('object', 'path', 'profile'), outputs: ports('object', 'geometry'),
    props: [{ name: 'path', type: 'object' }, { name: 'profile', type: 'object' },
      { name: 'closed', type: 'boolean' }, { name: 'profileClosed', type: 'boolean', default: true }],
    evaluate: ({ path, props, inputs }) => ({
      geometry: sweepMesh(inputs.path ?? props.path, inputs.profile ?? props.profile,
        props.closed as boolean | undefined, props.profileClosed === true, path),
    }),
  },
  {
    type: 'geo:box', inputs: [], outputs: ports('object', 'geometry'), props: numeric({ width: 1, height: 1, depth: 1 }),
    evaluate: ({ props }) => ({ geometry: { primitive: 'box', args: [props.width, props.height, props.depth] } }),
  },
  {
    type: 'geo:sphere', inputs: [], outputs: ports('object', 'geometry'), props: numeric({ radius: 1, segments: 32 }),
    evaluate: ({ props }) => ({ geometry: { primitive: 'sphere', args: [props.radius, props.radius, props.segments] } }),
  },
  ...architecture,
  {
    type: 'geo:transform',
    inputs: [...ports('object', 'geometry'), ...ports('number', ...Object.keys(geoTransformDefaults))],
    outputs: ports('object', 'geometry'), props: [],
    evaluate: ({ inputs }) => {
      const rotate = [inputs.rx ?? 0, inputs.ry ?? 0, inputs.rz ?? 0];
      return { geometry: {
        kind: 'transform', geometry: inputs.geometry ?? null,
        translate: [inputs.tx ?? geoTransformDefaults.tx, inputs.ty ?? geoTransformDefaults.ty, inputs.tz ?? geoTransformDefaults.tz],
        ...(rotate.some(angle => angle !== 0) && { rotate }),
        scale: [inputs.sx ?? geoTransformDefaults.sx, inputs.sy ?? geoTransformDefaults.sy, inputs.sz ?? geoTransformDefaults.sz],
      } };
    },
  },
  {
    type: 'geo:merge', inputs: ports('object', 'a', 'b', 'items'), outputs: ports('object', 'geometry'), props: [],
    evaluate: ({ path, inputs }) => {
      const geometries = [inputs.a, inputs.b].filter(value => value !== undefined);
      const { items } = inputs;
      if (items !== undefined) {
        if (!Array.isArray(items)) fail('invalid-geometry', path + ': merge items must be an array of geometries');
        function append(list: readonly ContextValue[]): void {
          for (const item of list) {
            if (Array.isArray(item)) append(item);
            else geometries.push(item);
          }
        }
        append(items);
      }
      return { geometry: { kind: 'merge', geometries } };
    },
  },
  {
    type: 'geo:difference', inputs: ports('object', 'base', 'cutters'), outputs: ports('object', 'geometry'), props: [],
    evaluate: ({ path, inputs }) => {
      if (!inputs.base || !inputs.cutters) fail('invalid-geometry', path + ': difference requires base and cutters inputs');
      return { geometry: { kind: 'difference', base: inputs.base, cutters: inputs.cutters } };
    },
  },
  {
    type: 'geo:openings', inputs: ports('object', 'base', 'cutters'), outputs: ports('object', 'geometry'),
    props: [...numeric(openingsDefaults), { name: 'depth', type: 'number' }, { name: 'mode', type: 'string', default: 'cut' }],
    evaluate: ({ path, props, inputs }) => {
      if (!inputs.base) fail('invalid-geometry', path + ': openings requires a base input');
      const { floors, floor_height, width, height, sill, spacing, margin, depth, min_facet_width, mode } = props;
      if (!Number.isSafeInteger(floors) || (floors as number) < 0) {
        fail('invalid-geometry', path + ': floors must be a nonnegative integer');
      }
      for (const key of ['floor_height', 'width', 'height', 'spacing', 'depth']) {
        if (props[key] !== undefined && !(Number(props[key]) > 0)) fail('invalid-geometry', path + ': ' + key + ' must be positive');
      }
      for (const key of ['sill', 'margin', 'min_facet_width']) {
        if (Number(props[key]) < 0) fail('invalid-geometry', path + ': ' + key + ' must be nonnegative');
      }
      if (mode !== 'cut' && mode !== 'inset') fail('invalid-geometry', path + ': mode must be cut or inset');
      return { geometry: {
        kind: 'openings', base: inputs.base, ...(inputs.cutters !== undefined && { cutters: inputs.cutters }),
        floors, floor_height, width, height, sill, spacing, margin, min_facet_width, mode,
        ...(depth !== undefined && { depth }),
      } };
    },
  },
  {
    type: 'geo:footprint', inputs: [], outputs: ports('object', 'geometry', 'footprint'),
    props: [{ name: 'plan', type: 'string', default: 'rect' }, ...numeric({ width: 1, depth: 1 }),
      { name: 'wingWidth', type: 'number' }, { name: 'wingDepth', type: 'number' }],
    evaluate: ({ path, props }) => {
      const { plan, width, depth } = props;
      if (plan !== 'rect' && plan !== 'L') fail('invalid-geometry', path + ': plan must be rect or L');
      const dimension = (name: string, value: unknown, max?: number): number => {
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || (max !== undefined && value >= max)) {
          fail('invalid-geometry', path + ': ' + name + ' must be positive and finite' +
            (max === undefined ? '' : ' and smaller than the overall dimension'));
        }
        return value;
      };
      const w = dimension('width', width), d = dimension('depth', depth);
      const footprint = [[0, 0], [w, 0]];
      if (plan === 'L') {
        const x = dimension('wingWidth', props.wingWidth ?? w / 2, w);
        const z = dimension('wingDepth', props.wingDepth ?? d / 2, d);
        footprint.push([w, z], [x, z], [x, d]);
      } else footprint.push([w, d]);
      footprint.push([0, d]);
      return { footprint, geometry: { primitive: 'curve', vertices: [...footprint, footprint[0]].map(([x, z]) => [x, 0, z]) } };
    },
  },
  {
    type: 'geo:extrude', inputs: [...ports('number', 'base'), ...ports('object', 'footprint')], outputs: ports('object', 'geometry'),
    props: [{ name: 'footprint', type: 'object' }, ...numeric({ height: 1, base: 0 }), { name: 'roof', type: 'string' }],
    evaluate: ({ path, props, inputs }) => {
      const footprint = inputs.footprint ?? props.footprint;
      if (!Array.isArray(footprint) || footprint.length < 3 || !footprint.every(point => Array.isArray(point)
          && point.length === 2 && point.every(value => typeof value === 'number' && Number.isFinite(value)))) {
        fail('invalid-geometry', path + ': footprint must be at least three [x, z] points');
      }
      const points = footprint as [number, number][];
      const area = points.reduce((sum, [x, z], i) => {
        const [nx, nz] = points[(i + 1) % points.length];
        return sum + x * nz - nx * z;
      }, 0);
      if (!(Math.abs(area) > 1e-9)) fail('invalid-geometry', path + ': footprint must enclose an area');
      const height = finite(props.height as number, path + '/height');
      const base = finite((inputs.base ?? props.base) as number, path + '/base');
      if (!(height > 0)) fail('invalid-geometry', path + ': height must be positive');
      const roof = props.roof;
      if (roof !== undefined && (typeof roof !== 'string' || !roof)) fail('invalid-geometry', path + ': roof must be a texture asset');
      return { geometry: { primitive: 'extrude', footprint, height, base, ...(roof !== undefined && { roof }) } };
    },
  },
  {
    type: 'geo:stack', inputs: [...ports('number', 'base'), ...ports('object', 'footprint')], outputs: ports('object', 'geometry'),
    props: [{ name: 'footprint', type: 'object' }, { name: 'storeys', type: 'object', required: true },
      ...numeric({ base: 0 }), { name: 'roof', type: 'string' }],
    evaluate: ({ path, props, inputs }) => ({ geometry: stackGeometry(inputs.footprint ?? props.footprint, props.storeys,
      finite((inputs.base ?? props.base) as number, path + '/base'), props.roof, path) }),
  },
  {
    type: 'geo:lsystem', inputs: [], outputs: ports('object', 'geometry', 'polylines', 'polygons', 'footprint', 'points'),
    props: [{ name: 'axiom', type: 'string', required: true }, { name: 'rules', type: 'object', default: [] },
      { name: 'seed', type: 'number', required: true }, ...numeric({ generations: 1, angle: 90, step: 1 }),
      { name: 'marks', type: 'string', default: '' }, { name: 'tropism', type: 'object' }, { name: 'bend', type: 'number', default: 0 }],
    evaluate: lsystem,
  },
  {
    type: 'geo:tube', inputs: ports('object', 'paths'), outputs: ports('object', 'geometry'),
    props: [{ name: 'paths', type: 'object' }, ...numeric({ radius: 1, sides: 6, bark: 0, ridges: 0, seed: 0 }),
      { name: 'detail', type: 'string', default: 'mesh' }, { name: 'pattern', type: 'string', default: 'furrowed' },
      { name: 'color', type: 'string' }, { name: 'barkColor', type: 'string' }],
    evaluate: ({ path, props, inputs }) => ({ geometry: freeze({ ...tubeMesh(inputs.paths ?? props.paths, {
      radius: props.radius as number, sides: props.sides as number, bark: props.bark as number, ridges: props.ridges as number,
      seed: props.seed as number, detail: props.detail as string, pattern: props.pattern as BarkPattern,
      ...tubeColors(props, path),
    }, path) }) }),
  },
  {
    type: 'geo:leaf', inputs: [], outputs: ports('object', 'geometry'),
    props: [...numeric(leafDefaults), { name: 'shape', type: 'string', default: 'lance' }, { name: 'color', type: 'string' },
      { name: 'tipColor', type: 'string' }, { name: 'ribColor', type: 'string' }, { name: 'edgeColor', type: 'string' },
      { name: 'veinColor', type: 'string' }, { name: 'detail', type: 'string', default: 'mesh' },
      { name: 'venation', type: 'string', default: 'pinnate' }, { name: 'seed', type: 'number', default: 0 }],
    evaluate: ({ path, props }) => ({ geometry: freeze({ ...leafMesh(props, path) }) }),
  },
  {
    type: 'geo:flower', inputs: [], outputs: ports('object', 'geometry'),
    props: [...numeric(flowerDefaults), { name: 'shape', type: 'string', default: 'spoon' }, { name: 'color', type: 'string' },
      { name: 'tipColor', type: 'string' }, { name: 'edgeColor', type: 'string' }, { name: 'centerColor', type: 'string' }],
    evaluate: ({ path, props }) => ({ geometry: freeze({ ...flowerMesh(props, path) }) }),
  },
  {
    type: 'geo:fruit', inputs: [], outputs: ports('object', 'geometry'),
    props: [...numeric(fruitDefaults), { name: 'color', type: 'string' }, { name: 'tipColor', type: 'string' }],
    evaluate: ({ path, props }) => ({ geometry: freeze({ ...fruitMesh(props, path) }) }),
  },
  {
    type: 'geo:stamp', inputs: ports('object', 'points'), outputs: ports('object', 'geometry'),
    props: [{ name: 'type', type: 'string', required: true }, { name: 'props', type: 'object' }, { name: 'bind', type: 'object' },
      { name: 'points', type: 'object' }, { name: 'orient', type: 'string', default: 'full' }],
    evaluate: context => ({ geometry: freeze(evaluateStamp(context, type => geo.find(node => node.type === type))) }),
  },
  {
    type: 'geo:plant', inputs: [], outputs: ports('object', 'geometry', 'stems', 'leaves', 'points', 'polylines'),
    props: [{ name: 'kind', type: 'string' }, { name: 'definition', type: 'object' }, { name: 'params', type: 'object' },
      { name: 'height', type: 'number' }, { name: 'spread', type: 'number' }, { name: 'age', type: 'number' },
      { name: 'thickness', type: 'number' }, { name: 'seed', type: 'number', default: 1 }, { name: 'detail', type: 'string' }],
    evaluate: context => evaluatePlant(context, type => geo.find(node => node.type === type)),
  },
  {
    type: 'geo:mesh', inputs: [], outputs: ports('object', 'geometry'),
    props: [{ name: 'positions', type: 'object', required: true }, { name: 'indices', type: 'object' }, { name: 'uvs', type: 'object' },
      { name: 'normals', type: 'object' }, { name: 'smooth', type: 'boolean' }, { name: 'colors', type: 'object' }],
    evaluate: ({ path, props }) => {
      const { positions, indices, uvs, normals, smooth, colors } = props;
      const numbers = (value: unknown, multiple: number) => Array.isArray(value) && value.length % multiple === 0
        && value.every(item => typeof item === 'number' && Number.isFinite(item));
      if (!numbers(positions, 3) || (positions as number[]).length < 9) {
        fail('invalid-geometry', path + ': positions must be a flat array of at least three x, y, z vertices');
      }
      const count = (positions as number[]).length / 3;
      if (indices !== undefined && (!numbers(indices, 3)
          || !(indices as number[]).every(index => Number.isInteger(index) && index >= 0 && index < count))) {
        fail('invalid-geometry', path + ': indices must be vertex triples within positions');
      }
      if (indices === undefined && count % 3 !== 0) {
        fail('invalid-geometry', path + ': without indices, positions must hold whole triangles');
      }
      if (uvs !== undefined && (!numbers(uvs, 2) || (uvs as number[]).length !== count * 2)) {
        fail('invalid-geometry', path + ': uvs must hold one u, v pair per vertex');
      }
      if (normals !== undefined && (!numbers(normals, 3) || (normals as number[]).length !== count * 3)) {
        fail('invalid-geometry', path + ': normals must hold one x, y, z vector per vertex');
      }
      if (smooth !== undefined && typeof smooth !== 'boolean') fail('invalid-geometry', path + ': smooth must be true or false');
      if (colors !== undefined && (!numbers(colors, 3) || (colors as number[]).length !== count * 3
          || !(colors as number[]).every(color => color >= 0 && color <= 1))) {
        fail('invalid-geometry', path + ': colors must hold one linear RGB triple in [0, 1] per vertex');
      }
      return { geometry: { primitive: 'mesh', positions, ...(indices !== undefined && { indices }), ...(uvs !== undefined && { uvs }),
        ...(normals !== undefined && { normals }), ...(smooth === true && { smooth }), ...(colors !== undefined && { colors }) } };
    },
  },
  {
    type: 'geo:terraform', inputs: ports('object', 'grid', 'edits'), outputs: ports('object', 'grid'),
    props: [{ name: 'grid', type: 'object' }, { name: 'edits', type: 'object', default: [] }],
    evaluate: ({ props, inputs }) => {
      const grid = (inputs.grid ?? props.grid) as unknown as HeightGrid;
      const edits = (inputs.edits ?? props.edits) as unknown as readonly TerrainEdit[];
      if (!grid || typeof grid !== 'object' || !Array.isArray(edits)) {
        fail('invalid-geometry', 'Terraform expects a height grid and an array of edits');
      }
      let cached = terraformedGrids.get(grid);
      if (!cached) terraformedGrids.set(grid, cached = new WeakMap());
      let edited = cached.get(edits);
      if (!edited) {
        edited = freeze(applyTerrainEdits(grid, edits));
        cached.set(edits, edited);
      }
      return { grid: edited as unknown as ContextValue };
    },
  },
  {
    type: 'geo:heightfield', inputs: ports('object', 'grid'), outputs: ports('object', 'heightfield', 'geometry'),
    props: [{ name: 'grid', type: 'object' }],
    evaluate: ({ path, props, inputs }) => {
      const grid = inputs.grid ?? props.grid;
      const cacheKey = grid && typeof grid === 'object' && Object.isFrozen(grid) ? grid : undefined;
      let geometry = cacheKey && terrainMeshes.get(cacheKey);
      if (!geometry) {
        geometry = terrainField(grid, path).mesh();
        if (cacheKey) terrainMeshes.set(cacheKey, geometry);
      }
      return { heightfield: grid, geometry };
    },
  },
  {
    type: 'geo:height-sample', inputs: [...ports('object', 'heightfield'), ...ports('number', 'x', 'z')],
    outputs: ports('number', 'height'), props: numeric({ x: 0, z: 0 }),
    evaluate: ({ path, props, inputs }) => {
      const field = terrainField(inputs.heightfield, path);
      const x = (inputs.x ?? props.x) as number, z = (inputs.z ?? props.z) as number;
      const height = field.sampleHeight(x, z);
      if (height === null) fail('missing-height', `${path}: no terrain triangle at [${x}, ${z}]`);
      return { height };
    },
  },
  {
    type: 'geo:drape', inputs: ports('object', 'heightfield', 'feature', 'points'),
    outputs: ports('object', 'feature', 'geometry', 'points'),
    props: [{ name: 'feature', type: 'object' }, { name: 'points', type: 'object' },
      ...drapeProps, ...numeric({ footprintRadius: 0 })],
    evaluate: ({ path, props, inputs }) => {
      const feature = inputs.feature ?? props.feature;
      const points = inputs.points ?? props.points;
      if ((feature === undefined) === (points === undefined)) {
        fail('invalid-geometry', path + ': provide exactly one of feature or points');
      }
      const field = terrainField(inputs.heightfield, path);
      return points !== undefined
        ? drapePoints(field, points, props.footprintRadius as number, props.offset as number, path)
        : { ...terrainDrape(field, feature as unknown as DrapeFeature, props, path), points: [] };
    },
  },
  {
    type: 'geo:projection-map', inputs: ports('object', 'heightfield', 'target', 'drawing'), outputs: ports('object', 'feature', 'geometry'),
    props: [{ name: 'drawing', type: 'object' }, { name: 'plane', type: 'object' }, ...drapeProps],
    evaluate: ({ path, props, inputs }) => {
      const { target, heightfield } = inputs;
      const drawing = inputs.drawing ?? props.drawing;
      if ((target === undefined) === (heightfield === undefined)) {
        fail('invalid-geometry', path + ': connect exactly one of target or heightfield');
      }
      return target !== undefined
        ? projectMesh(target as object, props.plane, drawing, props.spacing as number | undefined, props.offset as number, path)
        : terrainDrape(terrainField(heightfield, path), placeDrawing(drawing, props.plane, path), props, path);
    },
  },
  {
    type: 'geo:project', inputs: ports('object', 'target', 'drawing'), outputs: ports('object', 'feature', 'geometry'),
    props: [{ name: 'drawing', type: 'object' }, { name: 'plane', type: 'object', required: true }, ...drapeProps],
    evaluate: ({ path, props, inputs }) => {
      const { target } = inputs;
      const drawing = (inputs.drawing ?? props.drawing) as { kind?: unknown } | undefined;
      const origin = (props.plane as { origin?: unknown }).origin;
      if (!target || typeof target !== 'object' || Array.isArray(target)) {
        fail('invalid-geometry', path + ': connect a geometry target');
      }
      if (!Array.isArray(origin) || origin.length !== 3) {
        fail('invalid-geometry', path + ': plane needs XYZ origin, u and v triples');
      }
      if (drawing?.kind !== 'curve') fail('invalid-geometry', path + ': drawing must be a curve');
      return projectMesh(target, props.plane, drawing, props.spacing as number | undefined, props.offset as number, path);
    },
  },
  {
    type: 'geo:offset', inputs: [...ports('object', 'curve'), ...ports('number', 'distance')],
    outputs: ports('object', 'curve', 'geometry'),
    props: [{ name: 'curve', type: 'object' }, ...numeric(offsetDefaults)],
    evaluate: ({ path, props, inputs }) => {
      const curve = offsetCurve(inputs.curve ?? props.curve, (inputs.distance ?? props.distance) as number,
        props.miterLimit as number, path);
      return { curve, geometry: { primitive: 'curve', vertices: curve.vertices } };
    },
  },
  {
    type: 'geo:noise',
    inputs: [...ports('object', 'geometry'), ...ports('number', ...Object.keys(noiseNumbers)), ...ports('string', 'algorithm', 'axis')],
    outputs: [...ports('number', 'value'), ...ports('object', 'geometry')],
    props: [...numeric(noiseNumbers), { name: 'algorithm', type: 'string', default: algorithm },
      { name: 'axis', type: 'string', default: axis }],
    evaluate: ({ inputs, props }) => {
      const { geometry, x, z, ...settings } = { ...props, ...inputs };
      const options = settings as NoiseDisplacementOptions;
      if (options.axis !== 'x' && options.axis !== 'y' && options.axis !== 'z') fail('invalid-noise', 'Noise axis must be x, y or z');
      const displaced: ContextValue = geometry === undefined
        ? { kind: 'merge', geometries: [] }
        : { ...displaceMeshWithNoise(geometry as unknown as NoiseMesh, options) };
      return { value: sampleNoise2D(x as number, z as number, options), geometry: displaced };
    },
  },
  {
    type: 'geo:copy', inputs: ports('object', 'points', 'geometry'), outputs: ports('object', 'geometry'),
    props: [{ name: 'points', type: 'object' }, { name: 'orient', type: 'string', default: 'full' }],
    evaluate: context => ({ geometry: evaluateCopy(context) }),
  },
  {
    type: 'geo:place', inputs: ports('object', 'geometry', 'point'), outputs: ports('object', 'geometry'),
    props: [{ name: 'point', type: 'object' }, { name: 'orient', type: 'string', default: 'full' }],
    evaluate: context => ({ geometry: evaluatePlace(context) }),
  },
  {
    type: 'geo:resample', inputs: [...ports('object', 'curve'), ...ports('number', 'phase')], outputs: ports('object', 'geometry', 'points'),
    props: [{ name: 'curve', type: 'object' }, { name: 'length', type: 'number' }, { name: 'count', type: 'number' },
      { name: 'loop', type: 'boolean', default: false }, ...numeric({ phase: 0 })],
    evaluate: ({ path, props, inputs }) => resampleCurve(inputs.curve ?? props.curve, props.length as number | undefined,
      props.count as number | undefined, path, props.loop === true, (inputs.phase ?? props.phase ?? 0) as number),
  },
  {
    type: 'geo:point-tint', inputs: [...ports('object', 'geometry', 'points'), ...ports('number', 'radius')],
    outputs: ports('object', 'geometry'),
    props: [{ name: 'points', type: 'object' }, { name: 'baseColor', type: 'object', default: [1, 1, 1] }, ...numeric({ radius: 1 })],
    evaluate: ({ path, props, inputs }) => ({
      geometry: tintMesh(inputs.geometry, inputs.points ?? props.points, (inputs.radius ?? props.radius) as number, props.baseColor, path),
    }),
  },
  {
    type: 'geo:jitter', inputs: [...ports('object', 'points'), ...ports('number', ...Object.keys(jitterDefaults))],
    outputs: ports('object', 'points', 'geometry'),
    props: [{ name: 'seed', type: 'number', required: true }, { name: 'points', type: 'object' }, ...numeric(jitterDefaults)],
    evaluate: ({ path, props, inputs }) => {
      const { points, seed, ...amounts } = { ...props, ...inputs };
      return jitterPoints(points, seed, amounts as Record<keyof typeof jitterDefaults, number>, path);
    },
  },
  {
    type: 'geo:attribute-random', inputs: ports('object', 'points'), outputs: ports('object', 'points', 'geometry'),
    props: [{ name: 'seed', type: 'number', required: true }, { name: 'points', type: 'object' },
      { name: 'attributes', type: 'object', required: true }],
    evaluate: randomAttributes,
  },
  {
    type: 'geo:attribute-set', inputs: ports('object', 'points'), outputs: ports('object', 'points', 'geometry'),
    props: [{ name: 'points', type: 'object' }, { name: 'attributes', type: 'object', required: true }],
    evaluate: setAttributes,
  },
  {
    type: 'geo:point-filter', inputs: ports('object', 'points', 'obstacle'), outputs: ports('object', 'points'),
    props: [{ name: 'points', type: 'object' }, { name: 'obstacle', type: 'object' },
      ...numeric({ clearance: 0, overlapRadius: 0 })],
    evaluate: ({ path, props, inputs }) => ({
      points: filterPoints(inputs.points ?? props.points, inputs.obstacle ?? props.obstacle,
        props.clearance as number, props.overlapRadius as number, path),
    }),
  },
];

const img: BuiltinNodeType[] = (['image', 'video', 'sequence'] as const).map<BuiltinNodeType>(kind => ({
  type: 'img:' + kind,
  inputs: [],
  outputs: ports('object', 'media'),
  props: [{ name: 'asset', type: 'string', required: true },
    ...numeric(kind === 'sequence' ? { start: 0, fps: 24, first: 0, count: 1 } : kind === 'video' ? { start: 0 } : {})],
  evaluate: ({ props, time, path }) => ({ media: sampleMedia(kind, props, time, path) }),
}));

const projector: BuiltinNodeType = {
  type: 'obj:projector',
  inputs: [...ports('object', 'source'), ...ports('number', ...Object.keys(projectorDefaults))],
  outputs: ports('object', 'projector'),
  props: numeric(projectorDefaults),
  evaluate: ({ path, props, inputs }) => ({ projector: { ...evaluateProjector(path, props, inputs) } }),
};

export type ContextStage = 'audio' | 'ch' | 'geo' | 'img' | 'obj' | 'evaluate' | 'output' | 'reserved';

export interface ContextDefinition {
  readonly name: string;
  readonly stage: ContextStage;
  readonly nodeTypes: readonly ExtensionNodeType[];
}

export const BUILTIN_CONTEXTS: readonly ContextDefinition[] = freeze([
  { name: 'audio', stage: 'audio', nodeTypes: audio },
  { name: 'ch', stage: 'ch', nodeTypes: channelOperators },
  { name: 'geo', stage: 'geo', nodeTypes: geo },
  { name: 'img', stage: 'img', nodeTypes: img },
  { name: 'obj', stage: 'obj', nodeTypes: [projector] },
  { name: 'sim', stage: 'reserved', nodeTypes: [] },
]);

export interface ContextRegistry {
  readonly contexts: readonly ContextDefinition[];
  readonly get: (name: string) => ContextDefinition | undefined;
}

export function createContextRegistry(extensions: readonly ExtensionContextDefinition[] = []): ContextRegistry {
  const contexts = new Map(BUILTIN_CONTEXTS.map(context => [context.name, context]));
  const builtinGeo = contexts.get('geo');
  for (const context of extensions) {
    const augmentsGeo = context.name === 'geo' && context.stage === 'geo';
    if (typeof context.name !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(context.name) ||
        (!augmentsGeo && BUILTIN_CONTEXTS.some(({ name }) => name === context.name))) {
      fail('invalid-extension-context', 'Invalid or reserved extension context: ' + context.name);
    }
    if (contexts.has(context.name) && (!augmentsGeo || contexts.get('geo') !== builtinGeo)) {
      fail('duplicate-extension-context', 'Duplicate extension context: ' + context.name);
    }
    if ((!augmentsGeo && context.stage !== 'evaluate' && context.stage !== 'output') || !Array.isArray(context.nodeTypes)) {
      fail('invalid-extension-definition', 'Invalid stage or node types for /' + context.name);
    }
    const augmentations = new Map<string, NonNullable<ExtensionContextDefinition['augmentNodeTypes']>[number]>();
    for (const augmentation of context.augmentNodeTypes ?? []) {
      if (!augmentsGeo || !builtinGeo.nodeTypes.some(node => node.type === augmentation.type)
          || augmentations.has(augmentation.type)) {
        fail('invalid-extension-definition', 'Cannot augment node type: ' + augmentation.type);
      }
      augmentations.set(augmentation.type, augmentation);
    }
    const builtins = augmentsGeo ? builtinGeo.nodeTypes.map(node => {
      const extra = augmentations.get(node.type);
      if (!extra) return node;
      return { ...node,
        inputs: [...node.inputs, ...extra.inputs ?? []],
        props: [...node.props, ...extra.props ?? []],
        tileSourcePorts: extra.tileSourcePorts ?? node.tileSourcePorts,
      };
    }) : [];
    const nodeTypes = [...builtins, ...context.nodeTypes];
    contexts.set(context.name, Object.freeze({ ...context, nodeTypes: Object.freeze(nodeTypes) }));
  }
  return Object.freeze({ contexts: Object.freeze([...contexts.values()]), get: (name: string) => contexts.get(name) });
}

export function allowedSource(target: ContextStage, source: ContextStage): boolean {
  switch (target) {
    case 'audio': return source === 'audio';
    case 'ch': return source === 'audio' || source === 'ch';
    case 'geo': return source === 'audio' || source === 'ch' || source === 'geo';
    case 'img': return false;
    case 'obj': return source === 'audio' || source === 'ch' || source === 'geo' || source === 'img' || source === 'obj';
    case 'evaluate': case 'output': return source !== 'output' && source !== 'reserved';
    case 'reserved': return false;
  }
}
