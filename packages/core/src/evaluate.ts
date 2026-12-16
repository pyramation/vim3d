import { cyclic, sample } from './channels.js';
import { createChannelSampler, type ChannelHistory } from './ch-operators.js';
import { checkAudioFrame, createContextEvaluation } from './contexts.js';
import { applyRange } from './ranges.js';
import { worldSnapshot } from './world.js';
import { sampleRamp } from './ramp.js';
import { evaluateExpression, type Expression } from './expression.js';
import { instancePointLights } from './point-cloud.js';
import { add, aim, aimDirection, column, direction, euler, identity, inverseDirection, matrix, multiply, normalize,
  point, sampleOpenPath, scale, sub, worldUp, wrap } from './math.js';
import { active, channelPath, copyState, isColor, objectPath, plans, positionStep, rotations,
  scales, translations, vector, worldStep, type Channel, type ChannelPort, type SceneObject } from './model.js';
import { EvaluationError, fail, finite, freeze, type CompiledScene, type EvaluateFrameOptions, type FrameSnapshot,
  type LiveChannelInput, type LiveChannelSample, type Matrix4, type ObjectSnapshot, type Result,
  type LightKind, type LightSnapshot, type SourceLocation, type Vec3 } from './types.js';

const channelHistories = new WeakMap<CompiledScene, Map<string, ChannelHistory>>();

export function evaluateFrame(scene: CompiledScene, frame: number, options: EvaluateFrameOptions = {}): Result<FrameSnapshot> {
  try {
    if (!Number.isSafeInteger(frame) || frame < 0 || (scene.frameCount !== undefined && frame >= scene.frameCount)) {
      fail('invalid-frame', 'Frame is outside the scene: ' + frame);
    }
    return { value: evaluate(scene, frame, options) };
  } catch (error) {
    if (error instanceof EvaluationError) return { diagnostics: [error.diagnostic] };
    throw error;
  }
}

function isLiveSample(input: LiveChannelInput): input is LiveChannelSample {
  return typeof input === 'object' && input !== null && 'values' in input
    && typeof input.values === 'object' && input.values !== null;
}

function readLivePort(
  options: EvaluateFrameOptions | undefined,
  channel: Channel,
  portName: string,
  path: string,
  source: SourceLocation,
): number {
  const input = options?.liveChannels?.[channel.name] ?? options?.liveChannels?.[channelPath(channel)];
  if (!input || typeof input !== 'object') {
    fail('missing-live-channel', 'Missing live channel input for ' + path, source);
  }
  let values: Readonly<Record<string, number>>;
  if (isLiveSample(input)) {
    if (input.timestamp !== undefined) {
      finite(input.timestamp, 'Live channel timestamp for ' + channelPath(channel), source);
    }
    values = input.values;
  } else {
    values = input;
  }
  const value = values[portName];
  if (value === undefined) fail('missing-live-channel', 'Missing live channel value for ' + path, source);
  if (typeof value !== 'number') fail('non-finite', path + ' must be finite', source);
  return finite(value, path, source);
}

function evaluate(scene: CompiledScene, frame: number, options: EvaluateFrameOptions): FrameSnapshot {
  const plan = plans.get(scene);
  if (!plan) fail('invalid-scene', 'Scene was not created by compileScene');
  if (options?.deterministic && scene.liveChannels.length) {
    fail('non-deterministic-live-channel', 'Deterministic evaluation cannot run a scene with live channels');
  }
  const { fps, frameCount } = scene;
  const time = finite(frame / fps, 'Scene time');
  const state = new Map(plan.objects.map(object => [object, copyState(object.authored)]));
  for (const event of plan.events) {
    if (event.frame > frame) break;
    event.edit(state.get(event.object));
  }

  const parameters = new Map<string, { object: SceneObject; name: string }>();
  const positions = new Map<string, SceneObject>();
  const worlds = new Map<string, SceneObject>();
  for (const object of plan.objects) {
    const path = objectPath(object);
    for (const name of Object.keys(object.authored.parameters)) parameters.set(path + '/' + name, { object, name });
    positions.set(positionStep(object), object);
    worlds.set(worldStep(object), object);
  }
  const outputs = new Map<string, { channel: Channel; name: string; port: ChannelPort; cache: Map<number, number> }>();
  const operators = new Map<string, ReturnType<typeof createChannelSampler>>();
  let histories: Map<string, ChannelHistory>;
  if (!scene.liveChannels.length && !options?.liveChannels && !options?.audio) {
    histories = channelHistories.get(scene);
    if (!histories) {
      histories = new Map();
      channelHistories.set(scene, histories);
    }
  }
  for (const channel of plan.channels) {
    for (const [name, port] of channel.ports) {
      const path = channelPath(channel) + '/' + name;
      outputs.set(path, { channel, name, port, cache: new Map() });
      if (channel.operator) operators.set(path, createChannelSampler(q =>
        applyRange(scene.ranges, channelPath(channel) + '/input/value', expr(port.expression, q, port.source)),
      frameCount, port.source, histories && (() => {
        const history = histories.get(path) ?? [];
        histories.set(path, history);
        return history;
      })));
    }
  }
  const contexts = createContextEvaluation(plan.extensions, plan.order, frame, time, fps, frameCount, options, read, scene.ranges);
  const expr = (ast: Expression, q: number, source: SourceLocation) =>
    evaluateExpression(ast, { frame: q, fps, frameCount, source, read });
  function read(path: string, q: number, rampPosition?: number): number {
    if (path.startsWith('/audio/')) return contexts.read(path, q) as number;
    if (path.startsWith('/obj/')) {
      const { object, name } = parameters.get(path);
      return state.get(object).parameters[name];
    }
    if (plan.audioChannels.has(path)) {
      checkAudioFrame(path, q, frame);
      q = frame;
    }
    const { channel, name, port, cache } = outputs.get(path);
    if (channel.extend) q = cyclic(channel.extend) ? wrap(q, frameCount) : Math.max(0, Math.min(frameCount === undefined ? Infinity : frameCount - 1, q));
    if (channel.ramp) return applyRange(scene.ranges, path, sampleRamp(channel.ramp, rampPosition ?? 0));
    const value = cache.get(q);
    if (value !== undefined) return value;
    let result: number;
    if (port.live) {
      if (q !== frame) fail('off-time-live-channel', 'Live channel does not support off-time reads: ' + path, port.source);
      result = readLivePort(options, channel, name, path, port.source);
    } else if (channel.operator) {
      const { definition, props } = channel.operator;
      const sampler = operators.get(path);
      const sampleOperator = (at: number) => finite(definition.sample(props, at, fps, port.source, sampler), path, port.source);
      if (channel.extend && cyclic(channel.extend) && !Number.isInteger(q) && definition.usesHistory?.(props, fps)) {
        const left = Math.floor(q), t = q - left;
        result = finite((1 - t) * sampleOperator(left) + t * sampleOperator(wrap(left + 1, frameCount)), path, port.source);
      } else result = sampleOperator(q);
    } else {
      result = channel.table ? sample(channel.table, port, q, fps) : expr(port.expression, q, port.source);
    }
    result = applyRange(scene.ranges, path, result);
    cache.set(q, result);
    return result;
  }

  const channels: Record<string, number> = Object.create(null);
  contexts.run('audio');
  for (const path of plan.order) {
    if (outputs.has(path)) channels[path] = read(path, frame);
  }
  contexts.run('geo');

  for (const path of plan.order) {
    const target = parameters.get(path);
    if (!target) continue;
    const { object, name } = target;
    const values = state.get(object).parameters;
    const binding = plan.drivers.get(path)?.find(range => active(frame, range));
    let value = values[name];
    if (binding?.kind === 'expr') value = expr(binding.expression, frame, binding.source);
    else if (binding?.kind === 'ref') value = binding.scale * read(binding.input, frame) + binding.offset;
    else if (binding?.kind === 'register') {
      const at = (f: number) => read(binding.input, finite(binding.freq * f + binding.shift, 'Registration sample frame', binding.source));
      if (name === 'rx' || name === 'ry' || name === 'rz') {
        if (frame !== binding.start) value += binding.scale * (at(binding.start) - at(frame));
      } else value = binding.scale * at(frame) + binding.offset;
    }
    finite(value, path, binding?.source ?? object.source);
    values[name] = isColor(name) && !scene.ranges?.[path]
      ? Math.min(1, Math.max(0, value)) : applyRange(scene.ranges, path, value);
  }

  const worldPositions = new Map<SceneObject, Vec3>();
  const cameraTangents = new Map<SceneObject, Vec3>();
  const localMatrices = new Map<SceneObject, Matrix4>();
  const worldMatrices = new Map<SceneObject, Matrix4>();
  const override = options.cameraProgress;
  let overrideUsed = false;
  for (const path of plan.order) {
    const positioned = positions.get(path);
    if (positioned) {
      const authored = state.get(positioned);
      const binding = positioned.pathBindings.find(range => active(frame, range));
      const offset = binding?.offsetSpace ? direction(worldMatrices.get(binding.offsetSpace), binding.offset) : binding?.offset;
      let worldPosition: Vec3;
      if (binding?.follow) {
        const overridden = override?.camera === objectPath(positioned);
        const progress = overridden ? override.progress : expr(binding.position, frame, binding.source);
        if (overridden) overrideUsed = true;
        const sample = sampleOpenPath(binding.curve.geometry.vertices, worldMatrices.get(binding.curve),
          finite(progress, 'Camera path progress', binding.source), binding.source);
        worldPosition = add(sample.position, offset);
        cameraTangents.set(positioned, sample.tangent);
      } else if (binding) {
        const vertices = binding.curve.geometry.vertices;
        const sample = binding.position ? expr(binding.position, frame, binding.source) : binding.freq * frame;
        const coordinate = finite(sample + binding.shift, 'Path vertex index', binding.source);
        const left = Math.floor(coordinate);
        const index = wrap(left, vertices.length);
        const weight = coordinate - left;
        const vertex = !weight || vertices.length === 1 ? vertices[index]
          : add(scale(vertices[index], 1 - weight), scale(vertices[(index + 1) % vertices.length], weight));
        worldPosition = add(point(worldMatrices.get(binding.curve), vertex), offset);
      } else {
        const parent = positioned.parent ? worldMatrices.get(positioned.parent) : identity;
        worldPosition = point(parent, vector(authored.parameters, translations));
      }
      for (const coordinate of worldPosition) finite(coordinate, 'Final position', binding?.source ?? positioned.source);
      worldPositions.set(positioned, worldPosition);
    }
    const object = worlds.get(path);
    if (!object) continue;
    const authored = state.get(object);
    const parent = object.parent ? worldMatrices.get(object.parent) : identity;
    const sizes = vector(authored.parameters, scales);
    const binding = object.aimBindings.find(range => active(frame, range));
    let axes = euler(vector(authored.parameters, rotations));
    if (binding) {
      if (object.kind === 'light' && authored.light !== 'spot' && authored.light !== 'area') {
        fail('invalid-lookat-subject', 'Only spot and area lights may use lookat', binding.source);
      }
      const up = object.kind === 'camera' ? authored.up : worldUp;
      const forward = object.kind === 'geo' || object.kind === 'curve' || object.kind === 'null' ? 1 : -1;
      axes = aim(parent, worldPositions.get(object), worldPositions.get(binding.target), up, forward, sizes, binding.source) ?? axes;
    }
    const pathBinding = object.pathBindings.find(range => active(frame, range));
    if (pathBinding?.follow) {
      axes = aimDirection(parent, cameraTangents.get(object), authored.up, -1, sizes, pathBinding.source) ?? axes;
    }
    const localPosition = pathBinding
      ? inverseDirection(parent, sub(worldPositions.get(object), column(parent, 3)), pathBinding.source)
      : vector(authored.parameters, translations);
    const local = authored.matrix
      ? [...authored.matrix.slice(0, 12), ...localPosition, 1]
      : matrix(localPosition, axes, sizes);
    const world = multiply(parent, local);
    for (const component of [...local, ...world]) finite(component, 'Final matrix component', binding?.source ?? object.source);
    localMatrices.set(object, local);
    worldMatrices.set(object, world);
  }

  if (override && !overrideUsed) fail('missing-camera-path', 'No active camera follow path for ' + override.camera);
  const objects = plan.objects.map(object => {
    const authored = state.get(object);
    const p = authored.parameters;
    const path = objectPath(object);
    const localMatrix = localMatrices.get(object), worldMatrix = worldMatrices.get(object);
    const driven = (param: string) => (plan.drivers.get(path + '/' + param) ?? []).some(driver => active(frame, driver));
    const ranged = (param: string) => Boolean(scene.ranges?.[path + '/' + param]);
    const hasRoughness = Boolean(authored.pbr?.roughness || driven('roughness') || ranged('roughness'));
    const hasMetalness = Boolean(authored.pbr?.metalness || driven('metalness') || ranged('metalness'));
    const hasTransmission = Boolean(authored.pbr?.transmission || driven('transmission') || ranged('transmission'));
    const hasIor = Boolean(authored.pbr?.ior || driven('ior') || ranged('ior') || hasTransmission);
    const repeat = authored.textureRepeat ?? [1, 1] as const;
    const light: LightSnapshot | undefined = object.kind === 'light' ? {
      kind: authored.light, enabled: authored.enabled, position: column(worldMatrix, 3),
      direction: normalize(scale(column(worldMatrix, 2), -1)), ...lightSnapshot(authored.light, p, authored.shadow),
    } : undefined;
    const snapshot: ObjectSnapshot = {
      path, kind: object.kind, ...(object.parent && { parent: objectPath(object.parent) }),
      localMatrix, worldMatrix, parameters: p, visible: authored.visible,
      ...(object.geometry && { geometry: object.geometry }),
      ...(object.geometrySource && { proceduralGeometry: contexts.read(object.geometrySource, frame) }),
      ...(Object.hasOwn(p, 'diffr') && { material: {
        diffuse: [p.diffr, p.diffg, p.diffb, p.diffa], ambient: [p.ambr, p.ambg, p.ambb, p.amba],
        specular: [p.specr, p.specg, p.specb, p.speca], ...(p.shine !== undefined && { shininess: p.shine }),
        ...((p.emisr || p.emisg || p.emisb) && { emission: [p.emisr, p.emisg, p.emisb, p.emisa] }),
        ...(hasRoughness && { roughness: Math.min(Math.max(p.roughness, 0), 1) }),
        ...(hasMetalness && { metalness: Math.min(Math.max(p.metalness, 0), 1) }),
        ...(hasTransmission && { transmission: Math.min(Math.max(p.transmission, 0), 1) }),
        ...(hasIor && { ior: Math.max(1, p.ior) }),
        ...(authored.texture && { texture: { asset: authored.texture, repeat } }),
        ...(authored.normalMap && { normalMap: { asset: authored.normalMap, repeat } }),
        ...(authored.roughnessMap && { roughnessMap: { asset: authored.roughnessMap, repeat } }),
        ...(authored.tags && { tags: authored.tags }),
      } }),
      ...(object.kind === 'camera' && { camera: {
        position: column(worldMatrix, 3), direction: normalize(scale(column(worldMatrix, 2), -1)),
        up: normalize(column(worldMatrix, 1)), fovy: p.fovy, znear: p.znear, zfar: p.zfar,
      } }),
      ...(light && { light }),
      ...(object.lightPointsSource && { lightInstances: instancePointLights(
        contexts.read(object.lightPointsSource, frame), light, worldMatrix, path,
      ) }),
      ...(object.kind === 'beam' && { beam: {
        origin: column(worldMatrix, 3), direction: normalize(scale(column(worldMatrix, 2), -1)),
        length: Math.max(0, p.length), width: Math.max(0, p.width), spread: Math.min(Math.max(0, p.spread), 89.999),
        color: [p.diffr, p.diffg, p.diffb] as Vec3, intensity: Math.max(0, p.intensity),
        haze: Math.min(Math.max(0, p.haze), 1), enabled: authored.enabled, light: authored.castsLight,
      } }),
    };
    return snapshot;
  });
  const cameras = objects.filter(object => object.kind === 'camera');
  const importedCamera = ({ path }: ObjectSnapshot) => Number(path.indexOf('/', '/obj/'.length) !== -1);
  cameras.sort((a, b) => importedCamera(a) - importedCamera(b));
  const snapshot = freeze({ frame, time, fps, objects, channels, cameras,
    lights: objects.filter(o => o.kind === 'light'), ...(scene.world && { world: worldSnapshot(scene.world, time) }),
    ...(scene.view?.transform && { displayTransform: scene.view.transform }),
    ...(scene.pathTracing && { pathTracing: scene.pathTracing }),
    ...(scene.ambientOcclusion && { ambientOcclusion: scene.ambientOcclusion }) });
  return contexts.finish(snapshot);
}

const minimumExtent = 1e-3;

function lightSnapshot(kind: LightKind, p: Record<string, number>, shadow: boolean) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return {
    color: [p.diffr, p.diffg, p.diffb] as Vec3, intensity: Math.max(0, p.intensity),
    ...(kind === 'hemisphere' && { groundColor: [p.groundr, p.groundg, p.groundb] as Vec3 }),
    ...((kind === 'point' || kind === 'spot') && { range: Math.max(0, p.range) }),
    ...(kind === 'spot' && { coneAngle: clamp(p.cone, minimumExtent, 90), penumbra: clamp(p.penumbra, 0, 1) }),
    ...(kind === 'area' && { size: [Math.max(minimumExtent, p.width), Math.max(minimumExtent, p.height)] as const }),
    ...(kind !== 'ambient' && kind !== 'hemisphere' && { shadow: { enabled: shadow, softness: Math.max(0, p.softness) } }),
  };
}
