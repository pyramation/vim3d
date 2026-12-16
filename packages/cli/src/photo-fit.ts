export function beamPhotoFar(far: number, bounds: readonly { depth: number; radius: number }[]): number {
  return bounds.reduce((limit, { depth, radius }) => Math.max(limit, depth + radius + 1), far);
}

export interface PhotoCameraPose {
  readonly heading: number;
  readonly pitch: number;
  readonly east: number;
  readonly north: number;
}

export interface PhotoSearch extends PhotoCameraPose {
  readonly headingSpan: number;
  readonly pitchSpan: number;
  readonly positionRadius: number;
}

export interface PhotoFit extends PhotoCameraPose {
  readonly score: number;
}

export interface SkylineMesh {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
}

interface Lens {
  aspect: number;
  fovy: number;
  eye: number;
  near: number;
  far: number;
}

const radians = Math.PI / 180;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const wrapHeading = (value: number) => ((value % 360) + 360) % 360;

export function cameraBasis({ heading, pitch }: Pick<PhotoCameraPose, 'heading' | 'pitch'>) {
  const s = Math.sin(heading * radians), c = Math.cos(heading * radians);
  const p = Math.sin(pitch * radians), q = Math.cos(pitch * radians);
  return { forward: [s * q, p, -c * q] as const, right: [c, 0, s] as const, up: [-s * p, q, c * p] as const };
}

const moveSide = 40, moveUp = 14, targetDepth = 100;

export function movedPhotoCamera(pose: PhotoCameraPose, eye: number) {
  const { forward, right } = cameraBasis(pose);
  const position = [pose.east + moveSide * right[0], eye + moveUp, -pose.north + moveSide * right[2]] as const;
  const target = [pose.east + targetDepth * forward[0], eye + targetDepth * forward[1],
    -pose.north + targetDepth * forward[2]] as const;
  const dx = target[0] - position[0], dy = target[1] - position[1], dz = target[2] - position[2];
  const direction = { heading: Math.atan2(dx, -dz) / radians, pitch: Math.atan2(dy, Math.hypot(dx, dz)) / radians };
  return { position, target, ...cameraBasis(direction) };
}

export function movedPhotoBounds(search: PhotoSearch, range: number, x: number, y: number) {
  const minPitch = Math.max(-90, search.pitch - search.pitchSpan);
  const maxPitch = Math.min(90, search.pitch + search.pitchSpan);
  const steps = Math.max(1, Math.ceil(maxPitch - minPitch));
  const step = (maxPitch - minPitch) / steps;
  // Bound corner motion between pitch samples. The general lower bound on both look-vector lengths is moveSide.
  const rotationRate = targetDepth / moveSide;
  const pad = search.positionRadius + range * rotationRate * (1 + x + 2 * y) * step * radians / 2;
  const angles = (center: number) => {
    const span = search.headingSpan * radians;
    const lo = center - span, hi = center + span;
    const result = [lo, hi];
    for (let i = Math.ceil(lo / (Math.PI / 2)); i <= Math.floor(hi / (Math.PI / 2)); i++) {
      result.push(i * Math.PI / 2);
    }
    return result;
  };
  const offsets: (readonly [number, number, number])[] = [];
  for (let i = 0; i <= steps; i++) {
    const { position, forward, right, up } = movedPhotoCamera({ heading: 0, pitch: minPitch + i * step, east: 0, north: 0 }, 0);
    const corners = [position, ...[-1, 1].flatMap(u => [-1, 1].map(v => {
      const horizontal = (axis: 0 | 2) => position[axis] + range * (forward[axis] + u * x * right[axis] + v * y * up[axis]);
      return [horizontal(0), 0, horizontal(2)] as const;
    }))];
    for (const [east, , south] of corners) {
      const radius = Math.hypot(east, south);
      for (const angle of angles(search.heading * radians + Math.atan2(east, -south))) {
        const e = radius * Math.sin(angle), s = -radius * Math.cos(angle);
        offsets.push([e - pad, 0, s - pad], [e + pad, 0, s + pad]);
      }
    }
  }
  return offsets;
}

/** Draw only the topmost projected triangle edge at each column; sky is not geometry. */
export function skylineRenderer(meshes: readonly SkylineMesh[], lens: Lens, width: number, height: number) {
  const parts = meshes.map(({ positions, indices }) => {
    const edges = new Set<number>();
    const stride = positions.length / 3;
    for (let i = 0; i < indices.length; i += 3) {
      for (let edge = 0; edge < 3; edge++) {
        const a = indices[i + edge], b = indices[i + (edge + 1) % 3];
        edges.add(Math.min(a, b) * stride + Math.max(a, b));
      }
    }
    return { positions, edges: Array.from(edges), stride, points: new Float64Array(positions.length) };
  });
  const yScale = height / (2 * Math.tan(lens.fovy * radians / 2));
  const xScale = yScale * width / (height * lens.aspect);
  return (pose: PhotoCameraPose) => {
    const { forward, right, up } = cameraBasis(pose);
    const skyline = new Float64Array(width).fill(height);
    for (const { positions, edges, stride, points } of parts) {
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i] - pose.east, y = positions[i + 1] - lens.eye, z = positions[i + 2] + pose.north;
        points[i] = x * right[0] + z * right[2];
        points[i + 1] = x * up[0] + y * up[1] + z * up[2];
        points[i + 2] = x * forward[0] + y * forward[1] + z * forward[2];
      }
      for (const edge of edges) {
        const a = Math.floor(edge / stride) * 3, b = (edge % stride) * 3;
        const d0 = points[a + 2], d1 = points[b + 2];
        if (Math.max(d0, d1) < lens.near || Math.min(d0, d1) > lens.far) continue;
        const at = (depth: number) => d0 === d1 ? 0 : (depth - d0) / (d1 - d0);
        const dA = clamp(d0, lens.near, lens.far), dB = clamp(d1, lens.near, lens.far);
        const tA = at(dA), tB = at(dB);
        const coord = (t: number, offset: number) => points[a + offset] + t * (points[b + offset] - points[a + offset]);
        const x0 = width / 2 + xScale * coord(tA, 0) / dA, x1 = width / 2 + xScale * coord(tB, 0) / dB;
        const y0 = height / 2 - yScale * coord(tA, 1) / dA, y1 = height / 2 - yScale * coord(tB, 1) / dB;
        if (Math.max(x0, x1) < 0 || Math.min(x0, x1) >= width) continue;
        const first = Math.max(0, Math.floor(Math.min(x0, x1)));
        const last = Math.min(width - 1, Math.floor(Math.max(x0, x1)));
        for (let x = first; x <= last; x++) {
          const y = first === last ? Math.min(y0, y1)
            : y0 + (y1 - y0) * clamp((x + 0.5 - x0) / (x1 - x0), 0, 1);
          skyline[x] = Math.min(skyline[x], Math.max(0, y));
        }
      }
    }
    return skyline;
  };
}

/** Estimate the first sky-to-object boundary along each photo column. */
export function photoSkyline(rgba: Uint8ClampedArray, width: number, height: number): Float64Array {
  const color = (x: number, y: number, channel: number) => rgba[(y * width + x) * 4 + channel];
  const reference = [0, 1, 2].map(channel => {
    const band: number[] = [];
    for (let x = Math.floor(width * 0.2); x < width * 0.8; x++) {
      for (let y = 0; y < Math.max(1, Math.floor(height / 18)); y++) band.push(color(x, y, channel));
    }
    return band.sort((a, b) => a - b)[Math.floor(band.length / 2)];
  });
  const sky = (x: number, y: number) => {
    const [r, g, b] = reference.map((sample, channel) => color(x, y, channel) - sample);
    return Math.min(r, g, b) > -62 && Math.abs(b - g) < 38 && Math.abs(g - r) < 40 && Math.abs(b - r) < 52;
  };
  return Float64Array.from({ length: width }, (_, x) => {
    for (let y = 0, consecutive = 0; y < height; y++) {
      consecutive = sky(x, y) ? 0 : consecutive + 1;
      if (consecutive === 3) return y - 2;
    }
    return height;
  });
}

export function fitPhotoSkyline(
  photo: Float64Array, height: number, render: (pose: PhotoCameraPose) => Float64Array, search: PhotoSearch,
): PhotoFit {
  const { length: width } = photo;
  const middle = (x: number) => x >= width * 0.08 && x < width * 0.92;
  const shoulder = Math.max(2, Math.round(width * 0.06));
  const prominence = (rows: Float64Array, x: number) => {
    if (x < shoulder || x + shoulder >= width || rows[x] < height * 0.04) return 0;
    const left = Math.max(...rows.slice(x - shoulder, x - Math.floor(shoulder / 2)));
    const right = Math.max(...rows.slice(x + Math.floor(shoulder / 2), x + shoulder + 1));
    return Math.max(0, Math.min(left, right) - rows[x]) / height;
  };
  const photoProminence = photo.map((_, x) => prominence(photo, x));
  const usable = photo.some((row, x) => middle(x) && row >= height * 0.08 && row < height * 0.96);
  const score = (pose: PhotoCameraPose) => {
    const predicted = render(pose);
    let match = 0, weight = 0;
    let landmark = 0;
    for (let x = 0; x < width; x++) {
      if (!middle(x) || photo[x] < height * 0.08) continue;
      const y = predicted[x], target = photo[x];
      if (target < height * 0.96) {
        const delta = (y - target) / height;
        // Unmapped photo foreground can cross the skyline; projecting a building into open sky is stronger evidence.
        match += Math.exp(-Math.abs(delta) * (delta > 0 ? 17 : 24)) * 1.4 - 2.5 * Math.max(0, -delta);
        weight += 1.4;
        if (photoProminence[x] > 0.10 && y < height * 0.9) {
          const sharpness = prominence(predicted, x);
          landmark = Math.max(landmark,
            Math.min(sharpness, photoProminence[x]) * Math.exp(-Math.abs(delta) * 20));
        }
      } else {
        match -= Math.max(0, (target - y) / height) * 2.5;
        weight += 1;
      }
    }
    const merit = (weight ? match / weight : 0) + 2.5 * landmark;
    const movement = search.positionRadius ? Math.hypot(pose.east, pose.north) / search.positionRadius : 0;
    const angle = search.headingSpan >= 180 ? 0 : Math.abs(pose.heading - search.heading) / 30;
    return merit - 0.055 * movement - 0.025 * angle - 0.01 * Math.abs(pose.pitch - search.pitch) / 20;
  };
  let best: PhotoFit = { heading: search.heading, pitch: search.pitch, east: search.east, north: search.north, score: 0 };
  if (!usable) return { ...best, heading: wrapHeading(best.heading) };
  best = { ...best, score: score(best) };
  const tryPose = (heading: number, pitch: number, east: number, north: number) => {
    if (Math.abs(heading - search.heading) > search.headingSpan ||
        Math.abs(pitch - search.pitch) > search.pitchSpan || Math.abs(pitch) >= 90 ||
        Math.hypot(east, north) > search.positionRadius + 1e-8) return;
    const candidate = { heading, pitch, east, north };
    const merit = score(candidate);
    if (merit > best.score) best = { ...candidate, score: merit };
  };
  const grid = (center: number, span: number, step: number) => {
    const steps = Math.ceil(span / step);
    return steps ? Array.from({ length: steps * 2 + 1 }, (_, i) => center + (i - steps) * span / steps) : [center];
  };
  const jitter = search.positionRadius * 0.7;
  for (const heading of grid(search.heading, search.headingSpan, 6)) {
    for (const pitch of grid(search.pitch, search.pitchSpan, 5)) {
      for (const [east, north] of [[0, 0], [jitter, 0], [-jitter, 0], [0, jitter], [0, -jitter]]) {
        tryPose(heading, pitch, east, north);
        if (jitter === 0) break;
      }
    }
  }
  for (const step of [3, 1.5, 0.75, 0.375]) {
    const start = best, offset = search.positionRadius * step / 10;
    for (const dh of [-step, 0, step]) {
      for (const dp of [-step, 0, step]) tryPose(start.heading + dh, start.pitch + dp, start.east, start.north);
    }
    if (offset > 0) {
      for (const dx of [-offset, 0, offset]) {
        for (const dz of [-offset, 0, offset]) tryPose(best.heading, best.pitch, start.east + dx, start.north + dz);
      }
    }
  }
  return { ...best, heading: wrapHeading(best.heading) };
}
