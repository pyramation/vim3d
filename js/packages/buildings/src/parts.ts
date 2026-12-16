import { fail } from '@vim3d/core';

/**
 * The parts a building is finished with: a window, a door, a roof. Each is a function of a few numbers.
 *
 * A window or a door fills an opening in a wall. It is built in the opening's own frame: x across it, y up it, and z
 * out of the wall, with the opening's lower left corner at the origin. A roof covers a rectangle: x and y along its
 * two sides and z up.
 */
import { colorOf, type Invalid, isOn, Mesh, oneOf, type PartMesh, type Props, reader, type Rgb, shade, type Vec3 } from './mesh.js';
import { balusterKinds, balusterRun, capitals, consoleBracket, friezeBand, newelPost, roundColumn } from './ornament.js';
import { area2, loopsOf, outlined, type Pt, skeleton, triangulate, within } from './skeleton.js';
import { surfaceImage } from './surface-image.js';

export { glassOf, type PartMesh } from './mesh.js';

/** The opening cut back into the wall: its sides, and the wall left above an arched top. Returns the arch's points. */
function opening(mesh: Mesh, w: number, h: number, depth: number, arch: number, wall: Rgb, inside: Rgb): Vec3[] {
  const rise = Math.min(arch * w / 2, h * 0.6), spring = h - rise;
  // The top edge of the opening, left to right: a straight line, or half an ellipse.
  const top: [number, number][] = [];
  const steps = rise > 1e-9 ? 10 : 1;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * i / steps;
    top.push(rise > 1e-9 ? [w / 2 - w / 2 * Math.cos(a), spring + rise * Math.sin(a)] : [i * w, h]);
  }
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = top[i], [bx, by] = top[i + 1];
    // The wall between the arch and the top of the piece, and the underside of the arch.
    if (rise > 1e-9) mesh.face([[ax, ay, 0], [bx, by, 0], [bx, h, 0], [ax, h, 0]], wall, [0, 0, 1]);
    mesh.face([[ax, ay, 0], [bx, by, 0], [bx, by, -depth], [ax, ay, -depth]], inside, [w / 2 - (ax + bx) / 2, -1, 0]);
  }
  mesh.face([[0, 0, 0], [0, spring, 0], [0, spring, -depth], [0, 0, -depth]], inside, [1, 0, 0]);
  mesh.face([[w, 0, 0], [w, spring, 0], [w, spring, -depth], [w, 0, -depth]], inside, [-1, 0, 0]);
  mesh.face([[0, 0, 0], [w, 0, 0], [w, 0, -depth], [0, 0, -depth]], inside, [0, 1, 0]);
  return top.map(([x, y]) => [x, y, -depth]);
}

/** A band that follows an arch over an opening `w` wide: from `inner` to `outer` beyond the opening's edge, standing `depth` out. */
function archBand(mesh: Mesh, w: number, spring: number, rise: number, inner: number, outer: number, depth: number, color: Rgb): void {
  const steps = 10, at = (i: number, by: number): [number, number] => {
    const a = Math.PI * i / steps;
    return [w / 2 - (w / 2 + by) * Math.cos(a), spring + (rise + by) * Math.sin(a)];
  };
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = at(i, inner), [bx, by] = at(i + 1, inner), [cx, cy] = at(i + 1, outer), [dx, dy] = at(i, outer);
    mesh.face([[ax, ay, depth], [bx, by, depth], [cx, cy, depth], [dx, dy, depth]], color, [0, 0, 1]);
    mesh.face([[dx, dy, 0], [cx, cy, 0], [cx, cy, depth], [dx, dy, depth]], color, [(cx + dx) / 2 - w / 2, 1, 0]);
    if (inner > 1e-9) mesh.face([[ax, ay, 0], [bx, by, 0], [bx, by, depth], [ax, ay, depth]], shade(color, 0.85), [w / 2 - (ax + bx) / 2, -1, 0]);
  }
}

interface Surround {
  arch: number; trim: number; sill: number; hood: number; color: Rgb; sillColor: Rgb;
  scroll?: boolean; keystone?: number; keyColor?: Rgb; colonnettes?: number; capitalColor?: Rgb;
}

/**
 * The casing round an opening, a sill under it and a hood over it, standing out from the wall. Over an arch the
 * casing and the hood follow the arch. A keystone sits at the top, and a slim column can stand at each side.
 */
function surround(mesh: Mesh, w: number, h: number, { arch, trim, sill, hood, color, sillColor, scroll = false, keystone = 0, keyColor = color, colonnettes = 0, capitalColor = color }: Surround): void {
  const stand = 0.04, rise = arch > 0 ? Math.min(arch * w / 2, h * 0.6) : 0, top = h - rise;
  if (trim > 0) {
    mesh.box([-trim, 0, 0], [0, top, stand], color);
    mesh.box([w, 0, 0], [w + trim, top, stand], color);
    if (rise > 0) archBand(mesh, w, top, rise, 0, trim, stand, color);
    else mesh.box([-trim, h, 0], [w + trim, h + trim, stand], color);
  }
  if (sill > 0) mesh.box([-trim - 0.04, -0.07, 0], [w + trim + 0.04, 0, sill], sillColor);
  if (hood > 0 && rise > 0) {
    // A hood that follows the arch, further out than the casing, coming down on a block each side.
    archBand(mesh, w, top, rise, trim, trim + 0.08, hood * 0.6, color);
    for (const x of [-trim - 0.09, w + trim - 0.01]) mesh.box([x, top - 0.16, 0], [x + 0.1, top, hood * 0.7], color);
  } else if (hood > 0) {
    const base = h + trim;
    mesh.box([-trim - hood * 0.6, base, 0], [w + trim + hood * 0.6, base + 0.09, hood], color);
    // Two brackets carry the hood.
    consoleBracket(mesh, -trim, -trim + 0.08, base, scroll ? 0.3 : 0.16, hood * 0.7, scroll, color);
    consoleBracket(mesh, w + trim - 0.08, w + trim, base, scroll ? 0.3 : 0.16, hood * 0.7, scroll, color);
  }
  if (keystone > 0) {
    const low = h + (rise > 0 ? -0.02 : trim * 0.15), high = h + trim + (hood > 0 ? 0.09 : 0) + keystone * 0.5, z = stand + (hood > 0 ? hood * 0.6 : 0) + 0.025;
    mesh.face([[w / 2 - keystone * 0.36, low, z], [w / 2 + keystone * 0.36, low, z], [w / 2 + keystone * 0.5, high, z], [w / 2 - keystone * 0.5, high, z]], keyColor, [0, 0, 1]);
    mesh.box([w / 2 - keystone * 0.36, low, 0], [w / 2 + keystone * 0.36, high, z - 0.001], shade(keyColor, 0.85));
  }
  if (colonnettes > 0) {
    const radius = colonnettes / 2;
    for (const x of [-Math.max(trim, colonnettes) / 2, w + Math.max(trim, colonnettes) / 2]) {
      roundColumn(mesh, x, stand + radius, 0, top, radius / 1.36, { sides: 8, capital: 'corinthian', color, capitalColor });
    }
  }
}

export const windowDefaults = {
  width: 1.1, height: 1.5, depth: 0.12, frame: 0.06, columns: 1, rows: 2, arch: 0, trim: 0.1, sill: 0.08, hood: 0, pediment: 0, scroll: 0, keystone: 0,
  colonnettes: 0,
};

/**
 * A window: the opening set back into the wall, glass, a frame with glazing bars, and its surround. The sashes can be
 * painted their own colour (`sashColor`), as can a keystone (`keyColor`) and the heads of the slim columns beside it.
 */
export function windowMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, windowDefaults, invalid);
  const w = read('width', 0.05), h = read('height', 0.05), depth = read('depth', 0, 2), frame = Math.min(read('frame', 0, 1), w / 4, h / 4);
  const columns = Math.round(read('columns', 1, 24)), rows = Math.round(read('rows', 1, 24)), arch = read('arch', 0, 1);
  const frameColor = colorOf(props, 'frameColor', '#f2efe6', invalid), glass = colorOf(props, 'glassColor', '#27384a', invalid);
  const wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const trimColor = props.trimColor === undefined ? frameColor : colorOf(props, 'trimColor', '', invalid);
  const sillColor = props.sillColor === undefined ? trimColor : colorOf(props, 'sillColor', '', invalid);
  const mesh = new Mesh();
  const top = opening(mesh, w, h, depth, arch, wall, shade(trimColor, 0.8));
  const spring = top[0][1];
  // The glass, in one piece: the upright part and whatever is under the arch.
  mesh.face([[0, 0, -depth], [w, 0, -depth], ...[...top].reverse()], glass, [0, 0, 1], true);
  // The frame and its bars stand a little proud of the glass.
  const front = -depth + 0.035, bar = frame * 0.55;
  mesh.box([0, 0, -depth], [frame, spring, front], frameColor, false, 'bld');
  mesh.box([w - frame, 0, -depth], [w, spring, front], frameColor, false, 'brd');
  mesh.box([frame, 0, -depth], [w - frame, frame, front], frameColor, false, 'bdlr');
  mesh.box([frame, spring - frame, -depth], [w - frame, spring, front], frameColor, false, 'blr');
  const sash = props.sashColor === undefined ? frameColor : colorOf(props, 'sashColor', '', invalid);
  if (props.sashColor !== undefined) {
    // The sash inside the frame, in its own colour.
    const edge = frame * 0.6, proud = front - 0.008;
    mesh.box([frame, frame, -depth], [frame + edge, spring - frame, proud], sash);
    mesh.box([w - frame - edge, frame, -depth], [w - frame, spring - frame, proud], sash);
    mesh.box([frame + edge, frame, -depth], [w - frame - edge, frame + edge, proud], sash);
    mesh.box([frame + edge, spring - frame - edge, -depth], [w - frame - edge, spring - frame, proud], sash);
  }
  for (let i = 1; i < columns; i++) {
    const x = frame + (w - 2 * frame) * i / columns;
    mesh.box([x - bar / 2, frame, -depth], [x + bar / 2, spring - frame, front], sash, false, 'btd');
  }
  for (let i = 1; i < rows; i++) {
    const y = frame + (spring - 2 * frame) * i / rows;
    // The middle bar of a sash window is the meeting rail, heavier than the rest.
    const thick = rows === 2 ? frame * 0.8 : bar;
    mesh.box([frame, y - thick / 2, -depth], [w - frame, y + thick / 2, front + (rows === 2 ? 0.015 : 0)], sash, false, 'blr');
  }
  const trim = read('trim', 0, 1), hood = read('hood', 0, 1), pediment = read('pediment', 0, 1);
  surround(mesh, w, h, {
    arch, trim, sill: read('sill', 0, 1), hood, color: trimColor, sillColor, scroll: isOn(read('scroll')), keystone: read('keystone', 0, 1),
    keyColor: props.keyColor === undefined ? trimColor : colorOf(props, 'keyColor', '', invalid), colonnettes: read('colonnettes', 0, 0.5),
    capitalColor: props.capitalColor === undefined ? trimColor : colorOf(props, 'capitalColor', '', invalid),
  });
  if (pediment > 0 && hood > 0 && !(arch > 0)) gablet(mesh, -trim - hood * 0.6, w + trim + hood * 0.6, h + trim + 0.09, pediment, hood, trimColor);
  return mesh.mesh;
}

/** A small triangular gable, as over a window or a porch: `pitch` 1 rises a quarter of its width. */
function gablet(mesh: Mesh, x0: number, x1: number, y: number, pitch: number, out: number, color: Rgb): void {
  const mid = (x0 + x1) / 2, top = y + (x1 - x0) * 0.25 * pitch, edge = 0.06;
  mesh.face([[x0, y, out], [x1, y, out], [mid, top, out]], shade(color, 0.92), [0, 0, 1]);
  mesh.face([[x0, y, 0], [x0, y, out], [mid, top, out], [mid, top, 0]], color, [-1, 1, 0]);
  mesh.face([[x1, y, 0], [x1, y, out], [mid, top, out], [mid, top, 0]], color, [1, 1, 0]);
  // A raised edge along the two slopes.
  for (const [ax, bx] of [[x0, mid], [x1, mid]]) {
    const lean = (top - y) / Math.abs(bx - ax) * edge;
    mesh.face([[ax, y, out + 0.03], [ax + Math.sign(bx - ax) * edge * 1.6, y, out + 0.03], [bx, top - lean * 1.6, out + 0.03], [bx, top, out + 0.03]], color, [0, 0, 1]);
  }
}

export const doorDefaults = {
  width: 1.1, height: 2.3, depth: 0.15, frame: 0.07, panels: 3, columns: 2, transom: 0, arch: 0, trim: 0.12, hood: 0, glazed: 0,
};

/** A door: the opening, a leaf with raised panels, a light over it, and its surround. */
export function doorMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, doorDefaults, invalid);
  const w = read('width', 0.05), h = read('height', 0.05), depth = read('depth', 0, 2), frame = Math.min(read('frame', 0, 1), w / 4, h / 4);
  const panels = Math.round(read('panels', 0, 12)), columns = Math.round(read('columns', 1, 6));
  const transom = read('transom', 0, 0.5), arch = read('arch', 0, 1), glazed = read('glazed', 0, 1);
  const leaf = colorOf(props, 'color', '#5a3a22', invalid), frameColor = colorOf(props, 'frameColor', '#f2efe6', invalid);
  const glass = colorOf(props, 'glassColor', '#27384a', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const trimColor = props.trimColor === undefined ? frameColor : colorOf(props, 'trimColor', '', invalid);
  const mesh = new Mesh();
  const top = opening(mesh, w, h, depth, arch, wall, shade(trimColor, 0.8));
  const spring = top[0][1], front = -depth + 0.04;
  // The leaf reaches up to the light over the door, if there is one; the arch, if any, is glass.
  const head = arch > 0 ? spring : h * (1 - transom);
  mesh.face([[0, 0, -depth], [w, 0, -depth], [w, head, -depth], [0, head, -depth]], leaf, [0, 0, 1]);
  if (head < h - 1e-9 || arch > 0) {
    const light: Vec3[] = [[0, head, -depth], [w, head, -depth], ...[...top].reverse()];
    mesh.face(light.filter((p, i, all) => !i || p.join() !== all[i - 1].join()), glass, [0, 0, 1], true);
    mesh.box([0, head - frame / 2, -depth], [w, head + frame / 2, front], frameColor);
  }
  mesh.box([0, 0, -depth], [frame, spring, front], frameColor);
  mesh.box([w - frame, 0, -depth], [w, spring, front], frameColor);
  if (!(arch > 0)) mesh.box([frame, h - frame, -depth], [w - frame, h, front], frameColor);
  // Raised panels, in rows; the upper `glazed` share of the rows is glass.
  const gap = 0.09, inner = [frame + gap, w - frame - gap], low = gap, high = head - frame / 2 - gap;
  for (let row = 0; row < panels; row++) {
    for (let column = 0; column < columns; column++) {
      const x0 = inner[0] + (inner[1] - inner[0]) * column / columns + (column ? gap / 2 : 0);
      const x1 = inner[0] + (inner[1] - inner[0]) * (column + 1) / columns - (column < columns - 1 ? gap / 2 : 0);
      const y0 = low + (high - low) * row / panels + (row ? gap / 2 : 0), y1 = low + (high - low) * (row + 1) / panels - (row < panels - 1 ? gap / 2 : 0);
      const isGlass = row >= panels - Math.round(glazed * panels);
      mesh.box([x0, y0, -depth], [x1, y1, -depth + (isGlass ? 0.008 : 0.022)], isGlass ? glass : shade(leaf, 1.25), isGlass);
    }
  }
  // The handle.
  mesh.box([w - frame - 0.16, head * 0.45, -depth], [w - frame - 0.1, head * 0.45 + 0.14, -depth + 0.06], [0.6, 0.5, 0.2]);
  surround(mesh, w, h, { arch, trim: read('trim', 0, 1), sill: 0, hood: read('hood', 0, 1), color: trimColor, sillColor: trimColor });
  return mesh.mesh;
}

export const roofKinds = ['flat', 'hip', 'gable', 'shed', 'mansard'] as const;
export const roofDefaults = { width: 8, depth: 10, pitch: 30, overhang: 0.3, parapet: 0.5, rise: 2.4, dormers: 0, dormerWidth: 1.3, dormerHeight: 1.4 };

/**
 * A roof over a rectangle `width` by `depth`.
 *
 * - `flat`: a deck with a low wall (`parapet`) round it.
 * - `hip`: four slopes at `pitch`, meeting in a ridge along the longer side. Its height is half the shorter side
 *   times tan(pitch).
 * - `gable`: two slopes and an upright triangle of wall at each end. `ridge` (`x` or `y`) says which way it runs.
 * - `shed`: one slope, rising along y.
 * - `mansard`: steep slopes `rise` high, then a flat top.
 *
 * `dormers` puts that many windows in small gabled boxes along each of the two slopes beside the ridge of a hip or
 * a gable, or along the front and back of a mansard. Over an outline they go on every slope that looks out of the
 * building and has the room.
 */
/** The edges of an outline that stand as gable ends: the short ends of its wings, or those across the ridge. */
function gableEnds(points: readonly Pt[], ridge: unknown): boolean[] {
  const n = points.length;
  const edge = (i: number) => [points[(i + 1) % n][0] - points[i % n][0], points[(i + 1) % n][1] - points[i % n][1]];
  const length = (i: number) => Math.hypot(...edge((i + n) % n) as [number, number]);
  const convex = (i: number) => {
    const [ax, ay] = edge((i + n - 1) % n), [bx, by] = edge(i % n);
    return ax * by - ay * bx > 0;
  };
  const ends = (test: (i: number) => boolean) => points.map((_, i) => convex(i) && convex(i + 1) && test(i));
  // Across the ridge: an edge that runs more the other way than along it.
  const across = (axis: number) => ends(i => Math.abs(edge(i)[axis]) < length(i) * 0.5);
  let found = ridge === 'x' ? across(0) : ridge === 'y' ? across(1) : ends(i => length(i) < length(i - 1) - 1e-9 && length(i) < length(i + 1) - 1e-9);
  if (!found.some(Boolean)) found = across(0);
  // With every edge standing nothing would slope: then it is a hip.
  return found.every(Boolean) ? found.map(() => false) : found;
}

/** A roof over any outline, with any courtyards left open, from its straight skeleton. */
function outlineRoof(mesh: Mesh, kind: string, points: Pt[], holes: Pt[][], read: (name: string, min?: number, max?: number) => number,
  ridge: unknown, color: Rgb, wall: Rgb, gableColor: Rgb, rakeColor: Rgb | undefined, paneOf: (width: number, height: number) => PartMesh): void {
  const loops = [points, ...holes], tan = Math.tan(read('pitch', 0, 85) * Math.PI / 180);
  // The way an edge faces, out of the building: for a courtyard's edge, into the courtyard.
  const out = (i: number, loop = 0): [number, number] => {
    const ring = loops[loop], [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], length = Math.hypot(bx - ax, by - ay);
    return [(by - ay) / length, -(bx - ax) / length];
  };
  const cap = (ring: readonly Pt[], open: readonly (readonly Pt[])[], lift: (p: Pt) => number, tone: Rgb, toward: Vec3 = [0, 0, 1]) => {
    const all = [...ring, ...open.flat()], cut = triangulate(ring, open);
    for (let i = 0; i < cut.length; i += 3) mesh.face([0, 1, 2].map(k => [all[cut[i + k]][0], all[cut[i + k]][1], lift(all[cut[i + k]])] as Vec3), tone, toward);
  };
  // What a shrinking outline has left: each piece that runs anticlockwise, with the courtyards inside it.
  const left = (rings: readonly (readonly Pt[])[]) => rings.filter(ring => area2(ring) > 0)
    .map(ring => ({ ring, open: rings.filter(other => area2(other) < 0 && within(other[0], ring)) }));
  const walls = (top: (p: Pt) => number) => loops.forEach((ring, loop) => ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], above = [[b[0], b[1], top(b)] as Vec3, [a[0], a[1], top(a)] as Vec3].filter(corner => corner[2] > 1e-9);
    if (above.length) mesh.face([[a[0], a[1], 0], [b[0], b[1], 0], ...above], wall, [...out(i, loop), 0]);
  }));
  // Dormers on the slopes that look out of the building: on each slope with the room, as many as fit, up to the
  // number asked for. A slope is one face of the skeleton, measured along its wall (`s`) and in from it (`t`).
  const dormers = (faces: readonly { corners: readonly (readonly number[])[]; edge: number; loop: number }[], steep: number, top?: number) => {
    const count = Math.round(read('dormers', 0, 40));
    if (!(count > 0) || !(steep > 0.05)) return;
    const wd = read('dormerWidth', 0.3), hd = read('dormerHeight', 0.3), paneWide = wd * 0.62;
    let pane: PartMesh | undefined;
    for (const face of faces) {
      if (face.loop !== 0) continue;
      const a = points[face.edge], b = points[(face.edge + 1) % points.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u: Pt = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], o = out(face.edge), flat = face.corners.map(([x, y, time]): Pt => [(x - a[0]) * u[0] + (y - a[1]) * u[1], time]);
      const limit = top ?? Math.max(...flat.map(corner => corner[1])) * steep;
      const foot = top === undefined ? Math.max(0.35, limit * 0.14) : limit * 0.12, eave = foot + hd, peak = Math.min(eave + wd * 0.32, limit * 0.98);
      if (!(eave < limit * 0.92)) continue;
      const tf = foot / steep, te = eave / steep, tr = peak / steep;
      // Where the slope is, along the wall, at every depth the dormer reaches: the widest stretch they share.
      let free: [number, number][] = [[-Infinity, Infinity]];
      for (let k = 0; k <= 4; k++) {
        const level = tf + (tr - tf) * k / 4 + (k === 4 ? -1e-6 : 1e-6), cuts: number[] = [];
        flat.forEach((p, i) => { const q = flat[(i + 1) % flat.length]; if ((p[1] > level) !== (q[1] > level)) cuts.push(p[0] + (level - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); });
        cuts.sort((x, y) => x - y);
        const next: [number, number][] = [];
        for (let i = 0; i + 1 < cuts.length; i += 2) for (const [lo, hi] of free) if (Math.min(hi, cuts[i + 1]) > Math.max(lo, cuts[i])) next.push([Math.max(lo, cuts[i]), Math.min(hi, cuts[i + 1])]);
        free = next;
      }
      const [lo, hi] = free.reduce((best, span) => (span[1] - span[0] > best[1] - best[0] ? span : best), [0, 0] as [number, number]), room = hi - lo - wd - 0.4;
      if (!(room >= 0)) continue;
      const fit = Math.min(count, Math.floor(room / (wd * 1.6)) + 1);
      const at = (s: number, time: number, z: number): Vec3 => [a[0] + u[0] * s - o[0] * time, a[1] + u[1] * s - o[1] * time, z];
      const outward: Vec3 = [o[0], o[1], 0];
      pane ??= paneOf(paneWide, hd);
      for (let i = 0; i < fit; i++) {
        const xc = (lo + hi) / 2 + (fit > 1 ? (i / (fit - 1) - 0.5) * room : 0), xa = xc - wd / 2, xb = xc + wd / 2;
        // A wall with a window standing on the slope, a triangle of wall each side back to the slope, and a small
        // roof of two slopes running back into it.
        mesh.face([at(xa, tf, foot), at(xb, tf, foot), at(xb, tf, eave), at(xa, tf, eave)], wall, outward);
        mesh.face([at(xa, tf, eave), at(xb, tf, eave), at(xc, tf, peak)], gableColor, outward);
        for (const [x, way] of [[xa, -1], [xb, 1]] as const) {
          const side: Vec3 = [u[0] * way, u[1] * way, 0], edge = x + way * 0.06;
          mesh.face([at(x, tf, foot), at(x, tf, eave), at(x, te, eave)], wall, side);
          mesh.face([at(edge, tf - 0.1, eave - 0.03), at(xc, tf - 0.1, peak), at(xc, tr, peak), at(edge, te, eave - 0.03)], color, [side[0], side[1], 1]);
          if (rakeColor) mesh.face([at(edge, tf - 0.1, eave - 0.03), at(xc, tf - 0.1, peak), at(xc, tf - 0.1, peak - 0.1), at(edge, tf - 0.1, eave - 0.13)], rakeColor, outward);
        }
        mesh.place(pane, at(xc - paneWide / 2, tf - 0.02, foot + hd * 0.13), [u[0], u[1], 0], [0, 0, 1], outward);
      }
    }
  };
  if (kind === 'flat') {
    const p = read('parapet', 0, 5);
    cap(points, holes, () => 0, color);
    if (!(p > 0)) return;
    // The low wall round each edge: its top is the strip the outline sweeps in moving in by its thickness.
    const inner = skeleton(loops, { until: 0.22 });
    for (const face of inner.faces) mesh.face(face.corners.map(([x, y]) => [x, y, p] as Vec3), wall, [0, 0, 1]);
    walls(() => p);
    for (const ring of inner.loops) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        mesh.face([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], p], [a[0], a[1], p]], wall, [-(b[1] - a[1]), b[0] - a[0], 0]);
      });
    }
    return;
  }
  if (kind === 'mansard') {
    const steep = Math.tan(70 * Math.PI / 180), rise = read('rise', 0.05);
    const made = skeleton(loops, { until: rise / steep });
    for (const face of made.faces) mesh.face(face.corners.map(([x, y, t]) => [x, y, t * steep] as Vec3), color, [...out(face.edge, face.loop), 0.3]);
    for (const { ring, open } of left(made.loops)) cap(ring, open, () => made.end * steep, shade(color, 0.85));
    dormers(made.faces, steep, made.end * steep);
    return;
  }
  if (kind === 'shed') {
    // One plane over the whole outline. It climbs away from the edge that most faces the front, y = 0, starting
    // at the outline's furthest point that way, and each wall goes up to meet it.
    let low = 0;
    points.forEach((_, i) => { if (out(i)[1] < out(low)[1] - 1e-9) low = i; });
    const [ox, oy] = out(low), base = Math.max(...points.map(p => p[0] * ox + p[1] * oy));
    const over = read('overhang', 0, 5), lifted = (p: Pt) => (base + over - (p[0] * ox + p[1] * oy)) * tan;
    cap(points, holes, lifted, color, [ox, oy, 1]);
    walls(lifted);
    // The eaves: the same plane carried on past every wall, and into a courtyard, by the overhang. Its low edge is
    // level with the wall top, as it is on a rectangular roof.
    if (over > 0) {
      for (const face of skeleton(loops, { from: -over, until: 0 }).faces) mesh.face(face.corners.map(([x, y]) => [x, y, lifted([x, y])] as Vec3), color, [ox, oy, 1]);
    }
    return;
  }
  const over = read('overhang', 0, 5), stands = kind === 'gable' ? gableEnds(points, ridge) : points.map(() => false);
  // A courtyard's edges all slope: its eaves run round it.
  const made = skeleton(loops, { weights: [stands.map(still => (still ? 0 : 1)), ...holes.map(hole => hole.map(() => 1))], from: -over });
  for (const face of made.faces) {
    const still = face.loop === 0 && stands[face.edge];
    mesh.face(face.corners.map(([x, y, t]) => [x, y, t * tan] as Vec3), still ? gableColor : color, [...out(face.edge, face.loop), still ? 0 : 1]);
  }
  dormers(made.faces.filter(face => !(face.loop === 0 && stands[face.edge])), tan);
}

export function roofMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, roofDefaults, invalid);
  const kind = props.kind ?? 'hip';
  if (typeof kind !== 'string' || !(roofKinds as readonly string[]).includes(kind)) return invalid('kind must be one of ' + roofKinds.join(', '));
  const w = read('width', 0.05), d = read('depth', 0.05), tan = Math.tan(read('pitch', 0, 85) * Math.PI / 180);
  const over = kind === 'flat' || kind === 'mansard' ? 0 : read('overhang', 0, 5);
  const color = colorOf(props, 'color', '#5c5148', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const gableColor = props.gableColor === undefined ? wall : colorOf(props, 'gableColor', '', invalid);
  const rakeColor = props.trimColor === undefined ? undefined : colorOf(props, 'trimColor', '', invalid);
  /** The window of a dormer. */
  const paneOf = (width: number, height: number) => windowMesh({
    width, height: height * 0.74, depth: 0, trim: 0.07, sill: 0.05, rows: 2, columns: 1, wallColor: props.wallColor ?? '#c9b79a',
    ...(props.glassColor !== undefined && { glassColor: props.glassColor }), ...(props.trimColor !== undefined && { frameColor: props.trimColor, trimColor: props.trimColor }),
  }, node);
  if (props.footprint !== undefined) {
    // Over an outline: its corners in order, `[x, y]` each, or the outline and then its courtyards.
    const loops = loopsOf(props.footprint, 400);
    if (!loops) return invalid('footprint must be a list of three or more [x, y] corners, or a list of such lists: the outline, then up to 16 courtyards');
    const made = outlined(loops);
    if (typeof made === 'string') return invalid(made);
    if (props.ridge !== undefined && props.ridge !== 'x' && props.ridge !== 'y') return invalid('ridge must be x or y');
    const mesh = new Mesh();
    outlineRoof(mesh, kind, made.outline, made.holes, read, props.ridge, color, wall, gableColor, rakeColor, paneOf);
    return mesh.mesh;
  }
  const mesh = new Mesh();
  const ridge = props.ridge ?? (w >= d ? 'x' : 'y');
  if (ridge !== 'x' && ridge !== 'y') return invalid('ridge must be x or y');
  // Built with the ridge along x, then turned if it runs along y.
  const turned = ridge === 'y' && (kind === 'hip' || kind === 'gable');
  const [long, short] = turned ? [d, w] : [w, d];
  const at = (x: number, y: number, z: number): Vec3 => (turned ? [y, x, z] : [x, y, z]);
  const face = (corners: [number, number, number][], tone: Rgb, toward: [number, number, number]) => mesh.face(corners.map(c => at(...c)), tone, at(...toward));
  const x0 = -over, x1 = long + over, y0 = -over, y1 = short + over, mid = short / 2;
  if (kind === 'flat') {
    const p = read('parapet', 0, 5), t = Math.min(0.22, w / 4, d / 4);
    mesh.face([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], color, [0, 0, 1]);
    if (p > 0) {
      mesh.box([0, 0, 0], [w, t, p], wall);
      mesh.box([0, d - t, 0], [w, d, p], wall);
      mesh.box([0, t, 0], [t, d - t, p], wall);
      mesh.box([w - t, t, 0], [w, d - t, p], wall);
    }
  } else if (kind === 'shed') {
    const top = (y1 - y0) * tan;
    mesh.face([[-over, y0, 0], [w + over, y0, 0], [w + over, y1, top], [-over, y1, top]], color, [0, 0, 1]);
    // The wall under the high edge and the two triangles at the sides.
    mesh.face([[0, d, 0], [w, d, 0], [w, d, (d + over) * tan], [0, d, (d + over) * tan]], wall, [0, 1, 0]);
    mesh.face([[0, 0, over * tan], [0, d, (d + over) * tan], [0, d, 0], [0, 0, 0]], wall, [-1, 0, 0]);
    mesh.face([[w, 0, over * tan], [w, d, (d + over) * tan], [w, d, 0], [w, 0, 0]], wall, [1, 0, 0]);
  } else if (kind === 'mansard') {
    const rise = read('rise', 0.05), inset = Math.min(rise / Math.tan(70 * Math.PI / 180), w / 2 - 0.05, d / 2 - 0.05);
    const a: Vec3[] = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]];
    const b: Vec3[] = [[inset, inset, rise], [w - inset, inset, rise], [w - inset, d - inset, rise], [inset, d - inset, rise]];
    const out: Vec3[] = [[0, -1, 0.3], [1, 0, 0.3], [0, 1, 0.3], [-1, 0, 0.3]];
    for (let i = 0; i < 4; i++) mesh.face([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], color, out[i]);
    mesh.face(b, shade(color, 0.85), [0, 0, 1]);
  } else {
    // The ridge is as high as the slope climbs over half the shorter side. The eaves hang below the wall top.
    const height = (mid + over) * tan, drop = -over * tan;
    if (kind === 'gable') {
      face([[x0, y0, drop], [x1, y0, drop], [x1, mid, mid * tan], [x0, mid, mid * tan]], color, [0, -1, 1]);
      face([[x0, y1, drop], [x1, y1, drop], [x1, mid, mid * tan], [x0, mid, mid * tan]], color, [0, 1, 1]);
      face([[0, 0, 0], [0, short, 0], [0, mid, mid * tan]], gableColor, [-1, 0, 0]);
      face([[long, 0, 0], [long, short, 0], [long, mid, mid * tan]], gableColor, [1, 0, 0]);
      if (rakeColor) {
        // Boards along the two slopes of each gable, and one across its foot.
        const board = 0.24, top = mid * tan;
        for (const [x, way] of [[-over - 0.02, -1], [long + over + 0.02, 1]] as const) {
          face([[x, y0, drop], [x, mid, top], [x, mid, top - board], [x, y0, drop - board]], rakeColor, [way, 0, 0]);
          face([[x, y1, drop], [x, mid, top], [x, mid, top - board], [x, y1, drop - board]], rakeColor, [way, 0, 0]);
          face([[x, y0, drop], [x - way * (over + 0.02), y0, drop], [x - way * (over + 0.02), mid, top], [x, mid, top]], color, [0, -1, 1]);
        }
      }
    } else {
      // A hip's ridge stops half the shorter side short of each end.
      const top = height + drop, r0 = x0 + (mid + over), r1 = x1 - (mid + over);
      face([[x0, y0, drop], [x1, y0, drop], [r1, mid, top], [r0, mid, top]], color, [0, -1, 1]);
      face([[x0, y1, drop], [x1, y1, drop], [r1, mid, top], [r0, mid, top]], color, [0, 1, 1]);
      face([[x0, y0, drop], [x0, y1, drop], [r0, mid, top]], color, [-1, 0, 1]);
      face([[x1, y0, drop], [x1, y1, drop], [r1, mid, top]], color, [1, 0, 1]);
    }
  }
  const count = Math.round(read('dormers', 0, 40));
  if (count > 0 && (kind === 'hip' || kind === 'gable' || kind === 'mansard')) {
    // Each dormer: a wall with a window standing on the slope, a triangle of wall each side back to the slope,
    // and a small roof of two slopes running back into it.
    const wd = read('dormerWidth', 0.3), hd = read('dormerHeight', 0.3);
    const steep = kind === 'mansard' ? Math.tan(70 * Math.PI / 180) : tan;
    const limit = kind === 'mansard' ? read('rise', 0.05) : mid * steep;
    const foot = kind === 'mansard' ? limit * 0.12 : Math.max(0.35, limit * 0.14), eave = foot + hd, peak = Math.min(eave + wd * 0.32, limit * 0.98);
    // A hip's ends lean in, so its dormers keep clear of them at the height of their own ridge.
    const room = kind === 'gable' ? long - wd - 0.6 : long - 2 * (peak / steep) - wd - 0.3;
    if (steep > 0.05 && eave < limit * 0.92 && room >= 0) {
      const fit = Math.min(count, Math.max(1, Math.floor(room / (wd * 1.6)) + 1));
      const paneWide = wd * 0.62, yf = foot / steep, ye = eave / steep, yr = peak / steep;
      const pane = paneOf(paneWide, hd);
      for (const side of [0, 1]) {
        // Along the slope that faces y = 0, and the same mirrored for the one that faces the other way.
        const to = (x: number, y: number, z: number): [number, number, number] => [x, side ? short - y : y, z];
        const flip = side ? -1 : 1;
        for (let i = 0; i < fit; i++) {
          const xc = long / 2 + (fit > 1 ? (i / (fit - 1) - 0.5) * room : 0), xa = xc - wd / 2, xb = xc + wd / 2;
          face([to(xa, yf, foot), to(xb, yf, foot), to(xb, yf, eave), to(xa, yf, eave)], wall, [0, -flip, 0]);
          face([to(xa, yf, eave), to(xb, yf, eave), to(xc, yf, peak)], gableColor, [0, -flip, 0]);
          for (const [x, way] of [[xa, -1], [xb, 1]] as const) {
            face([to(x, yf, foot), to(x, yf, eave), to(x, ye, eave)], wall, [way, 0, 0]);
            face([to(x - way * 0.06, yf - 0.1, eave - 0.03), to(xc, yf - 0.1, peak), to(xc, yr, peak), to(x - way * 0.06, ye, eave - 0.03)], color, [way, 0, 1]);
            if (rakeColor) face([to(x - way * 0.06, yf - 0.1, eave - 0.03), to(xc, yf - 0.1, peak), to(xc, yf - 0.1, peak - 0.1), to(x - way * 0.06, yf - 0.1, eave - 0.13)], rakeColor, [0, -flip, 0]);
          }
          // The window stands a little proud of the dormer's wall. A frame turned with the ridge is a mirror
          // image, so there the window is set from its other edge to keep its faces the right way out.
          let origin = at(...to(xc - flip * paneWide / 2, yf - 0.02, foot + hd * 0.13)), across = at(flip, 0, 0);
          if (turned) [origin, across] = [[origin[0] + across[0] * paneWide, origin[1] + across[1] * paneWide, origin[2]], [-across[0], -across[1], 0]];
          mesh.place(pane, origin, across, [0, 0, 1], at(0, -flip, 0));
        }
      }
    }
  }
  return mesh.mesh;
}

export const sidingDefaults = { width: 4, height: 3, board: 0.19, offset: 0, bond: 0 };
export const surfaces = ['mesh', 'image'] as const;

/**
 * A wall of boards laid across it, each with a line of shadow under its lower edge. The lines fall at whole numbers
 * of `board` above the ground, where `offset` is the height of the wall's lower edge, so two pieces of wall side by
 * side have their boards in line whatever their sizes.
 *
 * `surface` says how the lines are made: `mesh`, a strip for each board and each line; or `image`, one flat piece
 * with an image that repeats. With an image, `bond` (a brick's length) makes the wall brick: courses `board` high
 * with upright joints, each course half a brick along from the one below.
 */
export function sidingMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, sidingDefaults, invalid);
  const w = read('width', 0.001), h = read('height', 0.001), offset = read('offset', -1e6), bond = read('bond', 0);
  const color = colorOf(props, 'color', '#6f6a66', invalid);
  const line = props.lineColor === undefined ? shade(color, 0.5) : colorOf(props, 'lineColor', '', invalid);
  const mesh = new Mesh();
  if (oneOf(props, 'surface', surfaces, 'mesh', invalid) === 'image') {
    const board = read('board', 0.02), gap = Math.min(0.022, board * 0.14);
    // The image is drawn in its own colours, so the piece itself is white.
    mesh.face([[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], [1, 1, 1], [0, 0, 1]);
    const hex = (tone: Rgb) => '#' + tone.map(c => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');
    // Along the wall the image is four bricks long, or a metre of board; up it, four courses or one board.
    const across = bond > 0 ? bond * 4 : 1, up = bond > 0 ? board * 4 : board;
    return {
      ...mesh.mesh, image: surfaceImage(hex(color), hex(line), gap / board, bond > 0),
      uvs: [0, offset / up, w / across, offset / up, w / across, (offset + h) / up, 0, (offset + h) / up],
    };
  }
  // Never more than 400 boards: on a very tall wall they are made taller.
  const board = Math.max(read('board', 0.02), h / 400);
  const gap = Math.min(0.022, board * 0.14);
  // The first line at or below the wall's lower edge.
  let from = Math.floor(offset / board + 1e-9) * board - offset;
  for (; from < h - 1e-9; from += board) {
    const y0 = Math.max(0, from), y1 = Math.min(h, from + gap), y2 = Math.min(h, from + board);
    if (y1 > y0 + 1e-9) mesh.face([[0, y0, 0], [w, y0, 0], [w, y1, 0], [0, y1, 0]], line, [0, 0, 1]);
    if (y2 > Math.max(y0, y1) + 1e-9) mesh.face([[0, Math.max(y0, y1), 0], [w, Math.max(y0, y1), 0], [w, y2, 0], [0, y2, 0]], color, [0, 0, 1]);
  }
  return mesh.mesh;
}

export const panelDefaults = { width: 1, height: 0.7, border: 0.08 };
export const panelMotifs = ['plain', 'diamond', 'sunburst', 'disc', 'cross'] as const;

/**
 * A raised panel: a moulded frame round a field, as under a window. `motif` puts a figure on the field: a diamond,
 * a sunburst (rays fanning up from the middle of the lower edge), a disc, or a cross of two boards.
 */
export function panelMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, panelDefaults, invalid);
  const w = read('width', 0.01), h = read('height', 0.01), b = Math.min(read('border', 0, 1), w / 4, h / 4);
  const color = colorOf(props, 'color', '#8fa9b8', invalid), frame = colorOf(props, 'frameColor', '#f2efe6', invalid);
  const motif = oneOf(props, 'motif', panelMotifs, 'plain', invalid);
  const tone = props.motifColor === undefined ? shade(color, 1.12) : colorOf(props, 'motifColor', '', invalid);
  const mesh = new Mesh();
  mesh.face([[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], color, [0, 0, 1]);
  mesh.box([0, 0, 0], [w, b, 0.035], frame);
  mesh.box([0, h - b, 0], [w, h, 0.035], frame);
  mesh.box([0, b, 0], [b, h - b, 0.035], frame);
  mesh.box([w - b, b, 0], [w, h - b, 0.035], frame);
  const x0 = b * 1.9, x1 = w - b * 1.9, y0 = b * 1.9, y1 = h - b * 1.9, mid = w / 2, half = h / 2, z = 0.02;
  if (!(x1 > x0 && y1 > y0)) return mesh.mesh;
  if (motif === 'plain') mesh.box([x0, y0, 0], [x1, y1, z], tone);
  else if (motif === 'diamond') mesh.face([[x0, half, z], [mid, y0, z], [x1, half, z], [mid, y1, z]], tone, [0, 0, 1]);
  else if (motif === 'disc') {
    const radius = Math.min(x1 - x0, y1 - y0) * 0.46;
    mesh.disc(mid, half, radius, z, 12, tone);
    mesh.disc(mid, half, radius * 0.4, z + 0.015, 8, shade(tone, 0.7));
  } else if (motif === 'cross') {
    const t = Math.min(x1 - x0, y1 - y0) * 0.09;
    mesh.face([[x0, y0, z], [x0 + t * 2, y0, z], [x1, y1, z], [x1 - t * 2, y1, z]], tone, [0, 0, 1]);
    mesh.face([[x1, y0, z], [x1 - t * 2, y0, z], [x0, y1, z], [x0 + t * 2, y1, z]], tone, [0, 0, 1]);
  } else {
    // Rays from the middle of the lower edge out to half an ellipse, every other one left as field.
    const rays = 14, rx = (x1 - x0) / 2, ry = y1 - y0;
    for (let i = 0; i < rays; i += 2) {
      const a0 = Math.PI * i / rays, a1 = Math.PI * (i + 1) / rays;
      mesh.face([[mid, y0, z], [mid + rx * Math.cos(a0), y0 + ry * Math.sin(a0), z], [mid + rx * Math.cos(a1), y0 + ry * Math.sin(a1), z]], tone, [0, 0, 1]);
    }
    const hub: Vec3[] = [];
    for (let i = 0; i <= 6; i++) hub.push([mid + rx * 0.22 * Math.cos(Math.PI * i / 6), y0 + ry * 0.22 * Math.sin(Math.PI * i / 6), z + 0.012]);
    mesh.face(hub, shade(tone, 0.75), [0, 0, 1]);
  }
  return mesh.mesh;
}

export const stairsDefaults = { width: 1.6, height: 2.6, tread: 0.28, landing: 1, wall: 0.16, balusters: 0, spacing: 0.15 };

/**
 * Steps down from a door to the ground, out from the wall. Each side has a low wall, or with `balusters` a rail on
 * turned balusters over a low string; a post with a ball on it stands at the foot of each.
 */
export function stairsMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, stairsDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.05), tread = read('tread', 0.1, 1), landing = read('landing', 0, 5);
  const side = Math.min(read('wall', 0, 1), w / 4), open = isOn(read('balusters'));
  const color = colorOf(props, 'color', '#b9b4aa', invalid), wall = colorOf(props, 'wallColor', '#c9b79a', invalid);
  const cap = props.trimColor === undefined ? wall : colorOf(props, 'trimColor', '', invalid);
  const baluster = props.balusterColor === undefined ? cap : colorOf(props, 'balusterColor', '', invalid);
  const post = props.postColor === undefined ? wall : colorOf(props, 'postColor', '', invalid);
  const kind = oneOf(props, 'kind', balusterKinds, 'turned', invalid);
  const mesh = new Mesh();
  const steps = Math.max(1, Math.round(h / 0.18)), riser = h / steps;
  let z = 0;
  for (let k = 0; k < steps; k++) {
    const top = h - k * riser, run = k ? tread : landing + tread;
    mesh.box([side, 0, z], [w - side, top, z + run], color);
    z += run;
  }
  if (side > 0) {
    // A wall each side: level beside the landing, then sloping down with the steps. With balusters it is a low
    // string, and the rail stands on that.
    const rail = open ? 0.2 : 0.8, foot = Math.max(rail, riser + rail), high = 0.72;
    for (const x of [0, w - side]) {
      mesh.box([x, 0, 0], [x + side, h + rail, landing], wall);
      const a: Vec3[] = [[x, 0, landing], [x, h + rail, landing], [x, foot, z], [x, 0, z]];
      const b = a.map(([, y, zz]): Vec3 => [x + side, y, zz]);
      mesh.face(a, wall, [-1, 0, 0]);
      mesh.face(b, wall, [1, 0, 0]);
      mesh.face([a[1], b[1], b[2], a[2]], cap, [0, 1, 1]);
      mesh.face([a[2], b[2], b[3], a[3]], wall, [0, 0, 1]);
      if (open) {
        const mid = x + side / 2, spacing = read('spacing', 0.03);
        if (landing > 0.2) balusterRun(mesh, [mid, h + rail, 0.02], [mid, h + rail, landing], high, spacing, kind, side * 0.55, 0.06, baluster, cap);
        balusterRun(mesh, [mid, h + rail, landing], [mid, foot, z], high, spacing, kind, side * 0.55, 0.06, baluster, cap);
      }
      newelPost(mesh, x + side / 2, 0, z + side / 2 + 0.04, side + 0.08, (open ? foot + high : 1.15) + 0.06, post, cap, props.accentColor === undefined ? undefined : colorOf(props, 'accentColor', '', invalid));
    }
  }
  return mesh.mesh;
}

/** A colour as a part's props write it. */
const hexOf = (color: Rgb): string => '#' + color.map(c => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');

export const deckDefaults = {
  width: 4, height: 2.6, out: 2.6, board: 0.14, rail: 1, posts: 0.14, spacing: 0.12, bay: 2.4, skirt: 0, steps: 1.1, tread: 0.28,
};
export const deckStairs = ['none', 'front', 'left', 'right'] as const;

/**
 * A deck against a wall: a floor of boards `height` above the ground and `out` from the wall, on a frame carried by
 * posts no more than `bay` apart, with a railing round its three open sides (`rail` its height, 0 for none).
 * `stairs` runs a flight `steps` wide down to the ground from the front or from one side, and the railing leaves a
 * gap for it. `skirt` closes in the space under the floor with upright boards. A low deck has no posts to see.
 */
export function deckMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, deckDefaults, invalid);
  const w = read('width', 0.5), h = read('height', 0.05), out = read('out', 0.4, 30), board = read('board', 0.05, 1);
  const rail = read('rail', 0, 2), post = Math.min(read('posts', 0.04, 0.6), w / 6, out / 4), bay = read('bay', 0.6, 20);
  const stairs = oneOf(props, 'stairs', deckStairs, 'none', invalid), kind = oneOf(props, 'kind', balusterKinds, 'square', invalid);
  const color = colorOf(props, 'color', '#9a7a58', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const frame = tone('frameColor', shade(color, 0.8)), postColor = tone('postColor', frame), railColor = tone('railColor', postColor);
  const baluster = tone('balusterColor', railColor), skirtColor = tone('skirtColor', frame);
  const mesh = new Mesh();
  const thick = 0.04, beam = Math.min(0.22, h * 0.5), under = h - thick;
  // The floor: boards along the wall, a narrow gap between each. They pass the frame a little on the open sides.
  const rows = Math.max(1, Math.round(out / board)), deep = out / rows;
  for (let k = 0; k < rows; k++) mesh.box([-0.03, under, k * deep + (k ? 0.004 : 0)], [w + 0.03, h, (k + 1) * deep - (k === rows - 1 ? -0.03 : 0.004)], k % 2 ? shade(color, 0.94) : color);
  // The frame under them: a beam along the front and one each side, and joists between, seen from below.
  const half = post / 2;
  mesh.box([0, under - beam, out - 0.06], [w, under, out], frame);
  for (const x of [0, w - 0.06]) mesh.box([x, under - beam, 0], [x + 0.06, under, out - 0.06], frame);
  const joists = Math.max(1, Math.round(w / 0.6));
  for (let k = 1; k < joists; k++) mesh.box([w * k / joists - 0.025, under - beam * 0.8, 0], [w * k / joists + 0.025, under, out - 0.06], shade(frame, 0.9));
  // Where the stairs meet the deck, as a stretch of one of its open sides.
  const wide = Math.min(read('steps', 0.5, 10), (stairs === 'front' ? w : out) - 2 * post - 0.1);
  const flight = stairs !== 'none' && wide >= 0.5;
  // Posts: along the front no more than a bay apart, and at the wall each side. They carry the frame from the
  // ground when the deck is high enough to see under, and stand above the floor to carry the rail.
  const across = Math.max(1, Math.ceil((w - post) / bay)), back = Math.max(1, Math.ceil((out - post) / bay));
  const stands: [number, number][] = [];
  for (let k = 0; k <= across; k++) stands.push([half + (w - post) * k / across, out - half]);
  for (let k = 0; k < back; k++) for (const x of [half, w - half]) stands.push([x, half + (out - post) * k / back]);
  // The gap for the stairs is between two posts of its own.
  const gap: [number, number] = stairs === 'front' ? [(w - wide) / 2, (w + wide) / 2] : [out - post - wide, out - post];
  if (flight && stairs === 'front') for (const x of gap) stands.push([x + (x < w / 2 ? -half : half), out - half]);
  if (flight && stairs !== 'front') stands.push([stairs === 'left' ? half : w - half, gap[0] - half]);
  const foot = h > 0.5 ? 0 : under - beam;
  // A post that would stand where the steps come up stops under the floor.
  const inGap = (x: number, z: number) => flight && (stairs === 'front'
    ? z > out - post && x > gap[0] && x < gap[1]
    : Math.abs(x - (stairs === 'left' ? half : w - half)) < 1e-6 && z > gap[0] && z < gap[1]);
  for (const [x, z] of stands) {
    if (inGap(x, z)) { if (under - beam - foot > 0.01) mesh.box([x - half, foot, z - half], [x + half, under - beam, z + half], postColor); continue; }
    mesh.box([x - half, foot, z - half], [x + half, h + rail, z + half], postColor);
    if (rail > 0) mesh.box([x - half - 0.02, h + rail, Math.max(0, z - half - 0.02)], [x + half + 0.02, h + rail + 0.04, z + half + 0.02], railColor);
  }
  if (rail > 0) {
    // The railing between the posts, left open where the stairs come up.
    const spacing = read('spacing', 0.03), run = (a: Vec3, b: Vec3) => balusterRun(mesh, a, b, rail, spacing, kind, 0.035, 0.05, baluster, railColor);
    const along = (from: number, to: number, at: (v: number) => Vec3, open?: [number, number]) => {
      const cuts = open ? [from, open[0], open[1], to] : [from, to];
      for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.12) run(at(cuts[i]), at(cuts[i + 1]));
    };
    for (let k = 0; k < across; k++) {
      const a = half + (w - post) * k / across + half, b = half + (w - post) * (k + 1) / across - half;
      const open: [number, number] | undefined = flight && stairs === 'front' && gap[0] < b && gap[1] > a ? [Math.max(a, gap[0] - post), Math.min(b, gap[1] + post)] : undefined;
      along(a, b, x => [x, h, out - half], open);
    }
    for (const [side, x] of [['left', half], ['right', w - half]] as const) {
      for (let k = 0; k < back; k++) {
        const a = (k ? half + (out - post) * k / back + half : 0.02), b = k + 1 < back ? half + (out - post) * (k + 1) / back - half : out - post;
        const open: [number, number] | undefined = flight && stairs === side && gap[0] < b && gap[1] > a ? [Math.max(a, gap[0] - post), b] : undefined;
        along(a, b, z => [x, h, z], open);
      }
    }
  }
  if (flight) {
    // The flight is the stairs part, turned to run down from the edge it leaves.
    const steps = stairsMesh({
      width: wide, height: h, landing: 0, tread: read('tread', 0.1, 1), wall: rail > 0 ? 0.09 : 0, balusters: rail > 0 ? 1 : 0, kind, spacing: read('spacing', 0.03),
      color: hexOf(color), wallColor: hexOf(frame), trimColor: hexOf(railColor), balusterColor: hexOf(baluster), postColor: hexOf(postColor),
    }, node);
    if (stairs === 'front') mesh.place(steps, [gap[0], 0, out], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    else if (stairs === 'left') mesh.place(steps, [0, 0, gap[0]], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
    else mesh.place(steps, [w, 0, gap[1]], [0, 0, -1], [0, 1, 0], [1, 0, 0]);
  }
  if (isOn(read('skirt')) && under - beam > 0.15) {
    // Upright boards under the frame on the three open sides, set just inside the posts.
    const low = under - beam, slats = (a: Vec3, b: Vec3, toward: Vec3) => {
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]), count = Math.max(1, Math.round(length / 0.16));
      for (let k = 0; k < count; k++) {
        const at = (v: number, y: number): Vec3 => [a[0] + (b[0] - a[0]) * v, y, a[2] + (b[2] - a[2]) * v];
        mesh.face([at(k / count, 0), at((k + 1) / count - 0.02 / length, 0), at((k + 1) / count - 0.02 / length, low), at(k / count, low)], k % 2 ? shade(skirtColor, 0.93) : skirtColor, toward);
      }
    };
    slats([post, 0, out - post], [w - post, 0, out - post], [0, 0, 1]);
    slats([post, 0, 0], [post, 0, out - post], [-1, 0, 0]);
    slats([w - post, 0, 0], [w - post, 0, out - post], [1, 0, 0]);
  }
  return mesh.mesh;
}

export const porticoDefaults = {
  width: 1.7, height: 3, out: 0.9, column: 0.17, pediment: 1, round: 0, flutes: 0, arch: 0, spindles: 0, balcony: 0, dentils: 0,
};

/**
 * A porch over a door: two columns (square, or `round` with a `capital`) and two flat ones against the wall, a beam
 * across them, and a small gable. Between the columns under the beam there can be an arch (`arch`, 1 for a half
 * circle) or a row of spindles (`spindles`, its height); on a flat top, a balustrade (`balcony`, its height).
 */
export function porticoMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, porticoDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.5), out = read('out', 0.1, 5), c = Math.min(read('column', 0.03, 1), w / 5);
  const pediment = read('pediment', 0, 2), round = isOn(read('round')), arch = read('arch', 0, 1), spindles = read('spindles', 0, 2), balcony = read('balcony', 0, 3);
  const color = colorOf(props, 'color', '#f2efe6', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const accent = tone('accentColor', color), capitalColor = tone('capitalColor', color), baluster = tone('balusterColor', color);
  const capital = oneOf(props, 'capital', capitals, 'doric', invalid);
  const mesh = new Mesh();
  const beam = Math.min(0.42, h * 0.16), top = h - beam;
  for (const x of [0, w - c]) {
    for (const [z0, z1] of [[out - c, out], [0, c * 0.4]]) {
      if (round && z0 > 0) {
        roundColumn(mesh, x + c / 2, out - c / 2, 0, top, c / 2, { flutes: isOn(read('flutes')), capital, color, capitalColor });
        continue;
      }
      mesh.box([x, 0.14, z0], [x + c, top - 0.1, z1], color);
      // A base and a head, wider than the shaft.
      mesh.box([x - 0.04, 0, z0 - (z0 ? 0.04 : 0)], [x + c + 0.04, 0.14, z1 + 0.04], color);
      mesh.box([x - 0.04, top - 0.1, z0 - (z0 ? 0.04 : 0)], [x + c + 0.04, top, z1 + 0.04], capitalColor);
    }
  }
  mesh.box([-0.06, top, 0], [w + 0.06, h - beam * 0.3, out + 0.06], color);
  mesh.box([-0.14, h - beam * 0.3, 0], [w + 0.14, h, out + 0.14], shade(color, 1.04));
  if (isOn(read('dentils'))) friezeBand(mesh, -0.06, w + 0.06, h - beam * 0.52, h - beam * 0.3, 'dentils', 0.11, accent, out + 0.06);
  const span = w - 2 * c;
  if (arch > 0 && span > 0.2) {
    // The wall between the beam and an arch that springs from the columns.
    const rise = Math.min(arch * span / 2, top * 0.6), z0 = out - c * 0.8, z1 = out - c * 0.2, steps = 10;
    const at = (i: number): [number, number] => [c + span / 2 - span / 2 * Math.cos(Math.PI * i / steps), top - rise + rise * Math.sin(Math.PI * i / steps)];
    for (let i = 0; i < steps; i++) {
      const [ax, ay] = at(i), [bx, by] = at(i + 1);
      for (const z of [z0, z1]) mesh.face([[ax, ay, z], [bx, by, z], [bx, top, z], [ax, top, z]], color, [0, 0, z === z1 ? 1 : -1]);
      mesh.face([[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], accent, [span / 2 + c - (ax + bx) / 2, -1, 0]);
    }
    mesh.disc(c + span * 0.1, top - rise * 0.2, Math.min(span * 0.07, rise * 0.16), z1 + 0.012, 10, accent);
    mesh.disc(w - c - span * 0.1, top - rise * 0.2, Math.min(span * 0.07, rise * 0.16), z1 + 0.012, 10, accent);
  } else if (spindles > 0 && span > 0.2) {
    balusterRun(mesh, [c, top - spindles - 0.05, out - c / 2], [w - c, top - spindles - 0.05, out - c / 2], spindles + 0.05, 0.1, 'spindle', 0.05, 0.045, baluster, color);
  }
  if (pediment > 0) gablet(mesh, -0.14, w + 0.14, h, pediment, out + 0.14, color);
  else if (balcony > 0) {
    // A balustrade round the flat top: across the front and back along each side.
    const edge = 0.08, front = out + 0.04, post = 0.13;
    balusterRun(mesh, [-edge + post, h, front], [w + edge - post, h, front], balcony, 0.13, 'turned', 0.07, 0.06, baluster, color);
    for (const x of [-edge, w + edge]) {
      balusterRun(mesh, [x, h, 0.04], [x, h, front - post / 2], balcony, 0.13, 'turned', 0.07, 0.06, baluster, color);
      newelPost(mesh, x, h, front, post, balcony + 0.06, color, color);
    }
  }
  return mesh.mesh;
}

export const storefrontDefaults = {
  width: 5, height: 3.4, bulkhead: 0.5, transom: 0.55, fascia: 0.5, pier: 0.22, bays: 2, door: 1.05, doorAt: 0.5, recess: 0.9, awning: 0,
};

/**
 * A shop front: a pier each end, a sign band across the top, and between them show windows over a low solid base
 * with a row of small lights above. A door `door` wide is set back `recess` into the front, `doorAt` of the way
 * along (0 at the left, 1 at the right; a `door` of 0 is none). `bays` is the panes in each show window.
 * `awning` is how far a striped awning reaches out.
 */
export function storefrontMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, storefrontDefaults, invalid);
  const w = read('width', 0.5), h = read('height', 1), pier = Math.min(read('pier', 0, 2), w / 6);
  const fascia = Math.min(read('fascia', 0, 3), h * 0.3), top = h - fascia;
  const bulkhead = Math.min(read('bulkhead', 0, 2), top * 0.4), transom = Math.min(read('transom', 0, 2), top * 0.3);
  const door = Math.min(read('door', 0, 5), w - 2 * pier - 0.4), recess = door > 0 ? read('recess', 0, 4) : 0, bays = Math.round(read('bays', 1, 24));
  const color = colorOf(props, 'color', '#2f3a34', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const base = tone('bulkheadColor', shade(color, 0.8)), glass = tone('glassColor', [0.02, 0.04, 0.07]), sign = tone('fasciaColor', color);
  const wall = tone('wallColor', [0.6, 0.5, 0.35]), stripe = tone('awningColor', [0.45, 0.05, 0.05]), stripeAlt = tone('awningAltColor', [0.9, 0.87, 0.8]);
  const mesh = new Mesh();
  // What is behind everything: the wall, seen only round the edges.
  mesh.face([[0, top, 0], [w, top, 0], [w, h, 0], [0, h, 0]], wall, [0, 0, 1]);
  for (const x of [0, w - pier]) mesh.box([x, 0, 0], [x + pier, top, 0.07], color, false, 'b');
  mesh.box([0, top, 0], [w, h - 0.07, 0.1], sign, false, 'b');
  mesh.box([0, h - 0.07, 0], [w, h, 0.17], shade(sign, 1.1), false, 'b');
  const from = pier + (w - 2 * pier - door) * read('doorAt', 0, 1), light = top - transom, bar = 0.05, set = -0.06;
  // A show window from `a` to `b`: the base, the glass in panes, a bar, and the small lights over it.
  const show = (a: number, b: number) => {
    if (b - a < 0.15) return;
    mesh.box([a, 0, set], [b, bulkhead, 0.03], base, false, 'bd');
    mesh.box([a + 0.08, bulkhead * 0.18, 0.03], [b - 0.08, bulkhead * 0.82, 0.045], shade(base, 1.2), false, 'b');
    mesh.face([[a, bulkhead, set], [b, bulkhead, set], [b, top, set], [a, top, set]], glass, [0, 0, 1], true);
    mesh.box([a, bulkhead, set], [b, bulkhead + bar, 0.02], color, false, 'b');
    mesh.box([a, light - bar / 2, set], [b, light + bar / 2, 0.02], color, false, 'b');
    const panes = Math.max(1, Math.min(bays, Math.round((b - a) / 0.5))), small = Math.max(1, Math.round((b - a) / 0.42));
    for (let i = 0; i <= panes; i++) {
      const x = a + (b - a - bar) * i / panes;
      mesh.box([x, bulkhead + bar, set], [x + bar, light - bar / 2, 0.02], color, false, 'btd');
    }
    for (let i = 0; i <= small; i++) {
      const x = a + (b - a - bar * 0.7) * i / small;
      mesh.box([x, light + bar / 2, set], [x + bar * 0.7, top, 0.01], color, false, 'btd');
    }
  };
  show(pier, door > 0 ? from : w - pier);
  if (door > 0) {
    show(from + door, w - pier);
    // The way in: a floor, a ceiling, a glazed return each side, and the door at the back.
    const back = -recess;
    mesh.face([[from, 0.02, back], [from + door, 0.02, back], [from + door, 0.02, 0], [from, 0.02, 0]], shade(base, 1.3), [0, 1, 0]);
    mesh.face([[from, top, back], [from + door, top, back], [from + door, top, 0], [from, top, 0]], shade(sign, 0.8), [0, -1, 0]);
    for (const [x, way] of [[from, 1], [from + door, -1]] as const) {
      mesh.face([[x, 0, back], [x, 0, set], [x, bulkhead, set], [x, bulkhead, back]], base, [way, 0, 0]);
      mesh.face([[x, bulkhead, back], [x, bulkhead, set], [x, top, set], [x, top, back]], glass, [way, 0, 0], true);
    }
    const tall = Math.min(2.25, light);
    mesh.place(doorMesh({
      width: door, height: top, depth: 0, glazed: 0.67, panels: 3, columns: 1, trim: 0, frame: 0.06, transom: 1 - tall / top,
      color: props.doorColor ?? '#2f3a34', frameColor: props.color ?? '#2f3a34', ...(props.glassColor !== undefined && { glassColor: props.glassColor }),
    }, node), [from, 0, back], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  }
  const reach = read('awning', 0, 6);
  if (reach > 0) {
    // An awning in stripes: from the sign band down and out, with a short hanging edge.
    const drop = Math.min(reach * 0.55, top * 0.3), stripes = Math.max(2, Math.round(w / 0.45)), hang = 0.2;
    for (let i = 0; i < stripes; i++) {
      const a = w * i / stripes, b = w * (i + 1) / stripes, paint = i % 2 ? stripeAlt : stripe;
      mesh.face([[a, top - drop, reach], [b, top - drop, reach], [b, top, 0.1], [a, top, 0.1]], paint, [0, 1, 1]);
      mesh.face([[a, top - drop - hang, reach], [b, top - drop - hang, reach], [b, top - drop, reach], [a, top - drop, reach]], paint, [0, 0, 1]);
    }
    for (const [x, way] of [[0, -1], [w, 1]] as const) mesh.face([[x, top, 0.1], [x, top - drop, reach], [x, top - drop, 0.1]], stripe, [way, 0, 0]);
  }
  return mesh.mesh;
}

export const chimneyDefaults = { width: 0.7, depth: 0.7, height: 2.4 };

/** A chimney standing on a rectangle: a shaft, a wider band near the top, and two pots. */
export function chimneyMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, chimneyDefaults, invalid);
  const w = read('width', 0.05), d = read('depth', 0.05), h = read('height', 0.1);
  const color = colorOf(props, 'color', '#8a4f3d', invalid), pot = colorOf(props, 'potColor', '#b5694a', invalid);
  const mesh = new Mesh();
  mesh.box([0, 0, 0], [w, d, h - 0.25], color);
  mesh.box([-0.05, -0.05, h - 0.25], [w + 0.05, d + 0.05, h - 0.1], shade(color, 0.9));
  mesh.box([0, 0, h - 0.1], [w, d, h], color);
  for (const x of [w * 0.2, w * 0.6]) mesh.box([x, d * 0.3, h], [x + w * 0.2, d * 0.7, h + 0.3], pot);
  return mesh.mesh;
}
