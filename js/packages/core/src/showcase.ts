import type { ContextValues } from './types.js';

/**
 * Scenes that show things: a row of nodes on the ground with a camera that just takes them all in. For a
 * catalogue of what a package makes, where each picture is rendered from a scene the package writes.
 */

/** A value as a scene writes it: a number bare, anything else as JSON. */
export const sceneValue = (value: unknown): string => (typeof value === 'number' ? String(+value.toFixed(4)) : JSON.stringify(value));
const settings = (props: Readonly<Record<string, unknown>>): string => Object.entries(props).map(([name, value]) => `set ${name} ${sceneValue(value)}\n`).join('');

/** The least and greatest x, y and z. */
export type Bounds = [number, number, number, number, number, number];
/** The box round a geometry value, and how many triangles it holds: as drawn, and as stored. */
export function measureGeometry(value: unknown, box: Bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]): { box: Bounds; drawn: number; stored: number } {
  let drawn = 0, stored = 0;
  const walk = (at: unknown, places?: readonly number[]): void => {
    if (at === null || typeof at !== 'object') return;
    const { kind, positions, indices, geometries, geometry, matrices, levels } = at as Record<string, unknown>;
    if (kind === 'merge' && Array.isArray(geometries)) for (const each of geometries) walk(each, places);
    else if (kind === 'instances' && Array.isArray(matrices)) walk(Array.isArray(levels) ? (levels[0] as { geometry?: unknown } | undefined)?.geometry : geometry, matrices as number[]);
    else if (kind === 'lod' && Array.isArray(levels)) walk((levels[0] as { geometry?: unknown }).geometry, places);
    else if (Array.isArray(positions) && Array.isArray(indices)) {
      const count = places ? places.length / 16 : 1;
      drawn += indices.length / 3 * count;
      stored += indices.length / 3;
      for (let place = 0; place < count; place++) {
        const m = places?.slice(place * 16, place * 16 + 16);
        for (let i = 0; i < positions.length; i += 3) {
          const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]] as number[];
          const p = m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z];
          for (let axis = 0; axis < 3; axis++) {
            box[axis] = Math.min(box[axis], p[axis]);
            box[axis + 3] = Math.max(box[axis + 3], p[axis]);
          }
        }
      }
    }
  };
  walk(value);
  return { box, drawn, stored };
}

/** One thing to show: a node, the props that make it, and what it gives when evaluated, to measure it by. */
export interface Shown {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  /** Its `geometry` output, and its `glass` if it has one. */
  readonly outputs: ContextValues;
  /** Whether it has a `glass` output to draw as well. */
  readonly glass?: boolean;
}
/** How a showcase is taken. */
export interface ShowcaseOptions {
  /** The way from the row to the camera. As it comes: from in front, a little to the left and above. */
  readonly from?: readonly [number, number, number];
  /** Rest each thing on the ground, whatever its own height: for things made lying down or hanging. */
  readonly rest?: boolean;
  /** Turn each thing about the upright axis by so many degrees: for things made facing along the row. */
  readonly turn?: number;
  /** The time of day, as `HH:MM`: 10:30 as it comes. Near 13:00 the sun is overhead, for things that lie flat. */
  readonly at?: string;
}
/** A scene, and the size to render it at. */
export interface Showcase { readonly scene: string; readonly size: readonly [number, number] }

const fovy = 30, lean = [-0.34, 0.2, 1] as const;
/** A scene with things in a row from left to right, on the ground, and a camera that just takes them all in. */
export function showcase(name: string, labels: readonly string[], things: readonly Shown[], gap: number, options: ShowcaseOptions = {}): Showcase {
  const from = options.from ?? lean;
  const turn = options.turn ?? 0, cos = Math.cos(turn * Math.PI / 180), sin = Math.sin(turn * Math.PI / 180);
  const boxes = things.map((thing): Bounds => {
    const { box } = measureGeometry(thing.outputs.geometry, measureGeometry(thing.outputs.glass).box);
    if (!turn) return box;
    // The box round the turned box.
    const xs = [0, 1, 2, 3].map(n => box[n & 1 ? 3 : 0] * cos + box[n & 2 ? 5 : 2] * sin), zs = [0, 1, 2, 3].map(n => box[n & 2 ? 5 : 2] * cos - box[n & 1 ? 3 : 0] * sin);
    return [Math.min(...xs), box[1], Math.min(...zs), Math.max(...xs), box[4], Math.max(...zs)];
  });
  let x = 0, body = '';
  const all: Bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  things.forEach((thing, i) => {
    const box = boxes[i], move = x - box[0], lift = options.rest ? 0.01 - box[1] : 0, place = `position ${+move.toFixed(3)} ${+lift.toFixed(3)} 0\n${turn ? `rotate ${turn} 0 1 0\n` : ''}`;
    body += `\nnode /geo/a${i} ${thing.type}\n${settings(thing.props)}add geo\nname a${i}\n${place}roughness 0.85\nconnect /geo/a${i}/geometry /obj/a${i}/geometry\n`;
    if (thing.glass) body += `add geo\nname g${i}\n${place}roughness 0.08\nmetalness 0.35\nconnect /geo/a${i}/glass /obj/g${i}/geometry\n`;
    for (let axis = 0; axis < 3; axis++) {
      all[axis] = Math.min(all[axis], box[axis] + [move, lift, 0][axis]);
      all[axis + 3] = Math.max(all[axis + 3], box[axis + 3] + [move, lift, 0][axis]);
    }
    x += box[3] - box[0] + gap;
  });
  // The camera looks at the row from in front, a little to the left and above. It is aimed and set back so that the
  // row just fills the picture, and the picture is given the row's shape, within limits.
  const length = Math.hypot(...from), away = from.map(v => v / length), forward = away.map(v => -v);
  const right = [-forward[2] / Math.hypot(forward[0], forward[2]), 0, forward[0] / Math.hypot(forward[0], forward[2])];
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const along = (corner: number[], axis: number[]) => corner[0] * axis[0] + corner[1] * axis[1] + corner[2] * axis[2];
  const tanUp = Math.tan(fovy * Math.PI / 360) * 0.94;
  let middle = [0, 1, 2].map(axis => (all[axis] + all[axis + 3]) / 2), aspect = 2, distance = 1;
  for (let turn = 0; turn < 8; turn++) {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => [all[n & 1 ? 3 : 0], all[n & 2 ? 4 : 1], all[n & 4 ? 5 : 2]].map((v, axis) => v - middle[axis]));
    const fit = (tanAcross: number) => Math.max(...corners.map(corner => Math.max(Math.abs(along(corner, right)) / tanAcross, Math.abs(along(corner, up)) / tanUp) - along(corner, forward)));
    distance = fit(tanUp * aspect);
    // Where the corners fall in the picture, as slopes from the line of sight.
    const seen = corners.map(corner => [along(corner, right), along(corner, up)].map(v => v / (distance + along(corner, forward))));
    const across = [Math.min(...seen.map(s => s[0])), Math.max(...seen.map(s => s[0]))], upward = [Math.min(...seen.map(s => s[1])), Math.max(...seen.map(s => s[1]))];
    middle = middle.map((v, axis) => v + (right[axis] * (across[0] + across[1]) + up[axis] * (upward[0] + upward[1])) / 2 * distance);
    aspect = Math.min(4, Math.max(1.25, (across[1] - across[0]) / (upward[1] - upward[0])));
  }
  const size: [number, number] = [1200, Math.round(1200 / aspect / 2) * 2];
  const eye = middle.map((v, axis) => +(v + away[axis] * distance).toFixed(3)), span = Math.ceil(Math.max(all[3] - all[0], all[5] - all[2], distance) * 6);
  const scene = `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T${/^\d\d:\d\d$/.test(options.at ?? '') ? options.at : '10:30'}:00-07:00
world sky on
world sky lighting on
world sky intensity 0.7
world sun on
view transform agx
display none

# ${name}, from left to right: ${labels.join('; ')}.

s Cam0
position ${eye.join(' ')}
camera lookat ${middle.map(v => +v.toFixed(3)).join(' ')}
fovy ${fovy}

node /geo/ground geo:box
set width ${span}
set height 0.1
set depth ${span}
add geo
name ground
position ${+((all[0] + all[3]) / 2).toFixed(3)} -0.05 0
diffuse 0.62 0.6 0.55 1
connect /geo/ground/geometry /obj/ground/geometry
${body}`;
  return { scene, size };
}

