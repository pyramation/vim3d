import { inspectBeam, type InspectBeamOptions, type InspectBeamResult } from './beam-queries.js';
import { type ContextValues, fail, type FrameSnapshot, type Vec3 } from './types.js';

export type MediaSample = {
  readonly kind: 'image' | 'video' | 'sequence';
  readonly asset: string;
  readonly time: number;
  readonly frame?: number;
};

export const projectorDefaults = {
  tx: 0, ty: 0, tz: 0, pan: 0, tilt: 0, roll: 0, fovX: 40, fovY: 25,
  keystoneX: 0, keystoneY: 0, brightness: 1, range: 100,
};

export interface ProjectorSnapshot {
  readonly path: string;
  readonly source: MediaSample;
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly pan: number;
  readonly tilt: number;
  readonly roll: number;
  readonly fovX: number;
  readonly fovY: number;
  readonly keystoneX: number;
  readonly keystoneY: number;
  readonly brightness: number;
  readonly range: number;
}

export function sampleMedia(kind: MediaSample['kind'], props: ContextValues, time: number, path: string): MediaSample {
  const asset = props.asset as string;
  if (!asset) fail('invalid-media', 'Expected a media asset at ' + path);
  if (kind === 'image') return { kind, asset, time: 0 };
  const start = props.start as number;
  if (start < 0) fail('invalid-media', 'Expected a nonnegative start time at ' + path);
  const sampledTime = time + start;
  if (kind === 'video') return { kind, asset, time: sampledTime };
  const fps = props.fps as number, first = props.first as number, count = props.count as number;
  const token = asset.match(/#+/g);
  if (!token || token.length !== 1 || fps <= 0 || !Number.isSafeInteger(first) || first < 0 ||
      !Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(first + count - 1)) {
    fail('invalid-media', 'Expected one # placeholder, positive fps and a valid frame interval at ' + path);
  }
  const index = Math.min(count - 1, Math.floor(sampledTime * fps + 1e-9));
  const frame = first + index;
  return { kind, asset: asset.replace(token[0], String(frame).padStart(token[0].length, '0')), time: index / fps, frame };
}

const radians = Math.PI / 180;
const combine = (a: Vec3, x: number, b: Vec3, y: number): Vec3 =>
  [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];

export function evaluateProjector(path: string, props: ContextValues, inputs: ContextValues): ProjectorSnapshot {
  const { tx, ty, tz, pan, tilt, roll, fovX, fovY, keystoneX, keystoneY, brightness, range } =
    { ...props, ...inputs } as typeof projectorDefaults;
  if (fovX <= 0 || fovX >= 180 || fovY <= 0 || fovY >= 180 || range <= 0 || brightness < 0 ||
      Math.abs(keystoneX) + Math.abs(keystoneY) >= 1) {
    fail('invalid-projector', 'Expected FOVs in (0, 180), positive range, nonnegative brightness and |keystoneX| + |keystoneY| < 1 at ' + path);
  }
  const p = pan * radians, t = tilt * radians, r = roll * radians;
  const direction: Vec3 = [Math.sin(p) * Math.cos(t), Math.sin(t), -Math.cos(p) * Math.cos(t)];
  const horizontal: Vec3 = [Math.cos(p), 0, Math.sin(p)];
  const vertical: Vec3 = [-Math.sin(p) * Math.sin(t), Math.cos(t), Math.cos(p) * Math.sin(t)];
  return {
    path, source: inputs.source as unknown as MediaSample, position: [tx, ty, tz], direction,
    right: combine(horizontal, Math.cos(r), vertical, Math.sin(r)),
    up: combine(vertical, Math.cos(r), horizontal, -Math.sin(r)),
    pan, tilt, roll, fovX, fovY, keystoneX, keystoneY, brightness, range,
  };
}

export function frameProjectors(snapshot: FrameSnapshot): readonly ProjectorSnapshot[] {
  return (snapshot.contexts?.obj ?? []).filter(node => node.type === 'obj:projector')
    .map(node => node.outputs.projector as unknown as ProjectorSnapshot);
}

export function projectorRay(projector: ProjectorSnapshot, u: number, v: number): Vec3 {
  const denominator = 1 + projector.keystoneX * u + projector.keystoneY * v;
  const x = u * Math.tan(projector.fovX * radians / 2) / denominator;
  const y = v * Math.tan(projector.fovY * radians / 2) / denominator;
  const ray = combine(projector.direction, 1, combine(projector.right, x, projector.up, y), 1);
  const norm = Math.hypot(...ray);
  return [ray[0] / norm, ray[1] / norm, ray[2] / norm];
}

export interface ProjectorMesh {
  readonly objectId: string;
  readonly vertices: readonly Vec3[];
  readonly triangles: readonly (readonly [number, number, number])[];
}

export interface InspectProjectorOptions extends Pick<InspectBeamOptions, 'objects' | 'stepM'> {
  readonly projector: ProjectorSnapshot;
  readonly targetIds: readonly string[];
  readonly height?: InspectBeamOptions['height'];
  readonly meshes?: readonly ProjectorMesh[];
  readonly columns?: number;
  readonly rows?: number;
}

type Hit = InspectBeamResult['intersections'][number];

export interface ProjectorRayHit {
  readonly u: number;
  readonly v: number;
  readonly hit?: Hit;
  readonly classification: 'on-target' | 'overspray' | 'obstruction' | 'miss';
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function intersect(origin: Vec3, direction: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const ab = sub(b, a), ac = sub(c, a), p = cross(direction, ac), det = dot(ab, p);
  if (Math.abs(det) < 1e-10) return Infinity;
  const offset = sub(origin, a), u = dot(offset, p) / det;
  if (u < 0 || u > 1) return Infinity;
  const q = cross(offset, ab), v = dot(direction, q) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const distance = dot(ac, q) / det;
  return distance > 0 ? distance : Infinity;
}

export function inspectProjector({ projector, targetIds, height, objects, meshes = [], stepM, columns = 16, rows = 12 }:
InspectProjectorOptions): { rays: ProjectorRayHit[]; onTarget: string[]; overspray: string[] } {
  if (!Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) || columns < 1 || rows < 1 || columns * rows > 10_000) {
    throw new Error('Expected positive grid dimensions with at most 10,000 rays');
  }
  const targets = new Set(targetIds), rays: ProjectorRayHit[] = [];
  const { position: origin, range: lengthM } = projector;
  const hits: (Hit | undefined)[] = [];
  let targetDepth = Infinity;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const u = (column + 0.5) / columns * 2 - 1, v = (row + 0.5) / rows * 2 - 1;
    const direction = projectorRay(projector, u, v);
    const forward = dot(direction, projector.direction);
    const intersections = objects?.length || height ? inspectBeam({
      origin, direction, lengthM, height: height ?? (() => null), objects, stepM,
    }).intersections : [];
    for (const { objectId, vertices, triangles } of meshes) {
      let nearest = Infinity;
      for (const [a, b, c] of triangles) nearest = Math.min(nearest, intersect(origin, direction, vertices[a], vertices[b], vertices[c]));
      if (nearest <= lengthM) intersections.push({
        objectId, kind: 'object', distanceM: nearest,
        point: combine(origin, 1, direction, nearest),
      });
    }
    intersections.sort((a, b) => a.distanceM - b.distanceM);
    const target = intersections.find(hit => hit.kind === 'object' && targets.has(hit.objectId));
    hits.push(intersections[0]);
    if (target) targetDepth = Math.min(targetDepth, target.distanceM * forward);
    rays.push({ u, v, classification: 'miss' });
  }
  const onTarget = new Set<string>(), overspray = new Set<string>();
  for (const [i, { u, v }] of rays.entries()) {
    const hit = hits[i];
    if (!hit) continue;
    let classification: ProjectorRayHit['classification'] = 'obstruction';
    if (hit.kind === 'object' && targets.has(hit.objectId)) {
      onTarget.add(hit.objectId);
      classification = 'on-target';
    } else if (hit.kind === 'object' && dot(sub(hit.point, origin), projector.direction) > targetDepth + 1e-8) {
      overspray.add(hit.objectId);
      classification = 'overspray';
    }
    rays[i] = { u, v, hit, classification };
  }
  return { rays, onTarget: [...onTarget].sort(), overspray: [...overspray].sort() };
}
