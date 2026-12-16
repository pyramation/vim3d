/**
 * The straight skeleton of a polygon (Aichholzer et al. 1995), as the roof it makes.
 *
 * Every edge of the polygon moves inward at its own speed, staying parallel to itself. The strip an edge sweeps is
 * one face of a roof: a point's height is how long the edge took to reach it. With every speed 1 that is a hipped
 * roof. An edge with speed 0 stands still, and its face is an upright wall: a gable end (the weighted skeleton of
 * Held and Palfrader 2016). One moving edge and the rest still is a shed roof.
 *
 * The moving outline is followed from one event to the next. An event is an edge shrinking to nothing, or a corner
 * running into another edge and cutting the outline in two. At each event the outline is put right by looking at
 * where its corners are, not by which event was expected, so several at one moment (a square's four corners meeting,
 * the two arms of an L closing together) need no special care. Once the outline is cut in two the halves never meet
 * again, so only loops round the same piece of the inside are looked at together.
 */
export type Pt = readonly [number, number];

/** One flat face of a roof: its corners as `[x, y, time]`, and which edge of which loop swept it. */
export interface RoofFace {
  readonly loop: number;
  readonly edge: number;
  readonly corners: readonly (readonly [number, number, number])[];
}

interface Line { nx: number; ny: number; c: number; w: number; loop: number; edge: number }
interface Seg { line: Line; ax: number; ay: number; bx: number; by: number; t: number }
/** `region` names the piece of the inside a corner's loop bounds: loops round one piece (its edge and its holes) share it. */
interface Vert { id: number; x: number; y: number; vx: number; vy: number; prev: Vert; next: Vert; out: Seg; alive: boolean; region: number }

/** Twice the area of a polygon: above 0 when it runs anticlockwise. */
export function area2(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
    sum += ax * by - bx * ay;
  }
  return sum;
}

/** A polygon without repeated points or points on a straight run, anticlockwise. Undefined when nothing is left. */
export function tidy(points: readonly Pt[], eps = 1e-9): Pt[] | undefined {
  let ring = points.filter((p, i) => Math.hypot(p[0] - points[(i + 1) % points.length][0], p[1] - points[(i + 1) % points.length][1]) > eps);
  for (let changed = true; changed && ring.length >= 3;) {
    changed = false;
    ring = ring.filter((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
      const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
      const straight = Math.abs(cross) <= eps * (1 + Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(b[0] - p[0], b[1] - p[1]));
      if (straight && !changed) { changed = true; return false; }
      return true;
    });
  }
  if (ring.length < 3 || Math.abs(area2(ring)) <= eps) return undefined;
  return area2(ring) < 0 ? ring.reverse() : ring;
}

/** True when two edges of a polygon cross, or touch away from the corner they share. */
export function crossesItself(points: readonly Pt[]): boolean {
  const n = points.length;
  const side = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = points[i], b = points[(i + 1) % n], c = points[j], d = points[(j + 1) % n];
      const s1 = side(a, b, c), s2 = side(a, b, d), s3 = side(c, d, a), s4 = side(c, d, b);
      if (((s1 > 0 && s2 < 0) || (s1 < 0 && s2 > 0)) && ((s3 > 0 && s4 < 0) || (s3 < 0 && s4 > 0))) return true;
      // A corner of one lying on the other.
      const on = (p: Pt, q: Pt, r: Pt, s: number) => Math.abs(s) < 1e-12 && Math.min(p[0], q[0]) - 1e-12 <= r[0] && r[0] <= Math.max(p[0], q[0]) + 1e-12
        && Math.min(p[1], q[1]) - 1e-12 <= r[1] && r[1] <= Math.max(p[1], q[1]) + 1e-12;
      if (on(a, b, c, s1) || on(a, b, d, s2) || on(c, d, a, s3) || on(c, d, b, s4)) return true;
    }
  }
  return false;
}

/** Cuts an anticlockwise polygon into triangles, by taking off one corner at a time. Returns indices into it. */
export function triangulate(points: readonly Pt[]): number[] {
  const left = points.map((_, i) => i), out: number[] = [];
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = points.length * points.length + 8;
  while (left.length > 3 && guard-- > 0) {
    let cut = -1;
    for (let i = 0; i < left.length && cut < 0; i++) {
      const a = points[left[(i + left.length - 1) % left.length]], b = points[left[i]], c = points[left[(i + 1) % left.length]];
      if (cross(a, b, c) <= 1e-12) continue;
      // An ear: no other corner inside it.
      let clear = true;
      for (const k of left) {
        const p = points[k];
        if (p === a || p === b || p === c) continue;
        if (cross(a, b, p) >= -1e-12 && cross(b, c, p) >= -1e-12 && cross(c, a, p) >= -1e-12) { clear = false; break; }
      }
      if (clear) cut = i;
    }
    // Nothing to take off cleanly (corners in a line): take the first that turns the right way at all.
    if (cut < 0) cut = Math.max(0, left.findIndex((_, i) => cross(points[left[(i + left.length - 1) % left.length]], points[left[i]], points[left[(i + 1) % left.length]]) > 0));
    out.push(left[(cut + left.length - 1) % left.length], left[cut], left[(cut + 1) % left.length]);
    left.splice(cut, 1);
  }
  if (left.length === 3) out.push(left[0], left[1], left[2]);
  return out;
}

export interface SkeletonOptions {
  /** The speed of each edge of each loop: 1 when left out. 0 stands still. */
  readonly weights?: readonly (readonly number[])[];
  /** The time to start from: below 0 starts outside the polygon, for eaves that hang past the walls. */
  readonly from?: number;
  /** The time to stop at. Left out, the outline shrinks to nothing. */
  readonly until?: number;
}

export interface Skeleton {
  /** The faces swept, a triangle or a four-sided piece each. */
  readonly faces: RoofFace[];
  /** What is left of the outline at `until`: nothing when it shrank away first. */
  readonly loops: Pt[][];
  /** The time the last of it went, or `until`. */
  readonly end: number;
}

/**
 * Shrinks loops of a polygon: the first anticlockwise and outside, any others clockwise holes in it. Each must be
 * free of repeated points and of points on a straight run (see `tidy`).
 *
 * Not dependable: two holes that meet each other and the outer loop at the very same moment. Three loops through
 * one point would need their edges sorted by angle there to be joined up rightly, and that is not done.
 */
export function skeleton(loops: readonly (readonly Pt[])[], options: SkeletonOptions = {}): Skeleton {
  const faces: RoofFace[] = [], verts = new Set<Vert>();
  let now = options.from ?? 0, ids = 0, low = Infinity, high = -Infinity;
  for (const loop of loops) for (const p of loop) { low = Math.min(low, p[0], p[1]); high = Math.max(high, p[0], p[1]); }
  const eps = 1e-7 * Math.max(1, high - low);

  // A corner is where its two lines cross. Where they run the same way it moves straight with them.
  const settle = (v: Vert, place: boolean) => {
    const a = v.prev.out.line, b = v.out.line, det = a.nx * b.ny - a.ny * b.nx;
    if (Math.abs(det) > 1e-9) {
      v.vx = (a.w * b.ny - b.w * a.ny) / det;
      v.vy = (a.nx * b.w - b.nx * a.w) / det;
      if (place) {
        const ca = a.c + a.w * now, cb = b.c + b.w * now;
        v.x = (ca * b.ny - cb * a.ny) / det;
        v.y = (a.nx * cb - b.nx * ca) / det;
      }
    } else if (a.nx * b.nx + a.ny * b.ny > 0) {
      v.vx = a.nx * (a.w + b.w) / 2;
      v.vy = a.ny * (a.w + b.w) / 2;
    } else v.vx = v.vy = 0;
  };

  loops.forEach((loop, l) => {
    const made = loop.map((p, i): Vert => {
      const q = loop[(i + 1) % loop.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      // The inward side is to the left of the way an edge runs.
      const nx = -(q[1] - p[1]) / length, ny = (q[0] - p[0]) / length;
      const line: Line = { nx, ny, c: nx * p[0] + ny * p[1], w: options.weights?.[l]?.[i] ?? 1, loop: l, edge: i };
      return { id: ids++, x: p[0], y: p[1], vx: 0, vy: 0, alive: true, region: 0, out: { line, ax: 0, ay: 0, bx: 0, by: 0, t: now } } as Vert;
    });
    made.forEach((v, i) => {
      v.next = made[(i + 1) % made.length];
      v.prev = made[(i + made.length - 1) % made.length];
      verts.add(v);
    });
  });
  for (const v of verts) settle(v, true);
  for (const v of verts) Object.assign(v.out, { ax: v.x, ay: v.y, bx: v.next.x, by: v.next.y });

  // The strip an edge has swept since it last changed, written out; it starts again from where it is.
  const flush = (v: Vert) => {
    const s = v.out, u = v.next;
    if (now - s.t > 1e-12) {
      const corners: [number, number, number][] = [[s.ax, s.ay, s.t], [s.bx, s.by, s.t]];
      if (Math.hypot(u.x - v.x, u.y - v.y) > eps) corners.push([u.x, u.y, now], [v.x, v.y, now]);
      else corners.push([v.x, v.y, now]);
      if (Math.hypot(s.bx - s.ax, s.by - s.ay) <= eps) corners.splice(1, 1);
      if (corners.length >= 3) faces.push({ loop: s.line.loop, edge: s.line.edge, corners });
    }
    Object.assign(s, { ax: v.x, ay: v.y, bx: u.x, by: u.y, t: now });
  };
  const near = (a: Vert, b: Vert) => Math.hypot(a.x - b.x, a.y - b.y) < eps;
  const drop = (v: Vert) => { v.alive = false; verts.delete(v); };
  // Pairs of corners already taken apart at a point: never joined there again.
  const parted = new Set<string>();
  const key = (a: Vert, b: Vert) => (a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id);
  const ringOf = (v: Vert) => {
    const ring = [v];
    for (let u = v.next; u !== v; u = u.next) ring.push(u);
    return ring;
  };
  let regions = 1;
  // Two corners at one point change partners: one loop becomes two, or two become one.
  const pinch = (r: Vert, s: Vert) => {
    for (const v of [r.prev, r, s.prev, s]) flush(v);
    parted.add(key(r, s));
    const together = ringOf(r).includes(s);
    const rn = r.next, sn = s.next, ro = r.out, so = s.out;
    r.next = sn; sn.prev = r; r.out = so;
    s.next = rn; rn.prev = s; s.out = ro;
    if (!together) return;
    // One loop is now two. A loop that runs clockwise is still a hole in the piece it was in; the other is a piece
    // of its own (or a sliver with nothing in it). Any other hole goes with the piece it is now inside.
    const was = r.region, first = ringOf(r), second = ringOf(s), fresh = regions++;
    const size = (ring: Vert[]) => ring.reduce((sum, a) => sum + a.x * a.next.y - a.next.x * a.y, 0);
    const hole = (ring: Vert[]) => size(ring) < -eps * Math.max(1, high - low);
    if (hole(first) && hole(second)) return;
    const [stays, goes] = hole(second) ? [second, first] : [first, second];
    const inside = (ring: Vert[], x: number, y: number) => {
      let turns = false;
      for (const a of ring) {
        const b = a.next;
        if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) turns = !turns;
      }
      return turns;
    };
    const seen = new Set<Vert>([...first, ...second]);
    for (const v of verts) {
      if (seen.has(v) || v.region !== was) continue;
      const other = ringOf(v);
      for (const each of other) seen.add(each);
      if (inside(goes, v.x, v.y) && (hole(stays) || !inside(stays, v.x, v.y))) for (const each of other) each.region = fresh;
    }
    for (const v of goes) v.region = fresh;
  };

  const tidyUp = () => {
    // Bounded, so an outline that is not a proper polygon cannot keep it going for ever.
    for (let changed = true, guard = 0, most = 6 * verts.size + 60; changed && guard < most; guard++) {
      changed = false;
      // A loop of one or two corners has no inside left.
      for (const v of [...verts]) {
        if (!v.alive || v.next.next !== v) continue;
        flush(v);
        if (v.next !== v) { flush(v.next); drop(v.next); }
        drop(v);
        changed = true;
      }
      if (changed) continue;
      // An edge with no length left goes, and its two corners become one.
      for (const v of verts) {
        const u = v.next;
        if (u === v || !near(v, u)) continue;
        for (const each of [v.prev, v, u]) flush(each);
        const m: Vert = { id: ids++, x: v.x, y: v.y, vx: 0, vy: 0, prev: v.prev, next: u.next, out: u.out, alive: true, region: v.region };
        v.prev.next = m;
        u.next.prev = m;
        drop(v); drop(u); verts.add(m);
        changed = true;
        break;
      }
      if (changed) continue;
      // A corner on another corner, or on an edge it does not end: the outline is cut there.
      const all = [...verts];
      search: for (const r of all) {
        for (const s of all) {
          if (s.id <= r.id || s.region !== r.region || s === r.next || s === r.prev || !near(r, s) || parted.has(key(r, s))) continue;
          pinch(r, s);
          changed = true;
          break search;
        }
        for (const a of all) {
          const b = a.next;
          if (a === r || b === r || a.region !== r.region || near(r, a) || near(r, b)) continue;
          const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
          if (length < eps) continue;
          const along = ((r.x - a.x) * dx + (r.y - a.y) * dy) / length, off = Math.abs((r.x - a.x) * dy - (r.y - a.y) * dx) / length;
          if (off >= eps || along <= 0 || along >= length) continue;
          flush(a);
          const twin: Vert = { id: ids++, x: r.x, y: r.y, vx: 0, vy: 0, prev: a, next: b, alive: true, region: a.region, out: { line: a.out.line, ax: r.x, ay: r.y, bx: b.x, by: b.y, t: now } };
          a.next = twin;
          b.prev = twin;
          Object.assign(a.out, { bx: r.x, by: r.y });
          verts.add(twin);
          pinch(r, twin);
          changed = true;
          break search;
        }
      }
    }
    // An edge that comes level with a slower one beside it, facing the same way, takes it over: from here they
    // move as one. (A shed roof's one moving edge reaching a wall that steps out sideways.)
    for (const v of verts) {
      const a = v.prev.out.line, b = v.out.line;
      if (a === b || a.w === b.w || Math.abs(a.nx * b.ny - a.ny * b.nx) > 1e-9 || a.nx * b.nx + a.ny * b.ny <= 0) continue;
      if (Math.abs(a.c + a.w * now - (b.c + b.w * now)) > eps) continue;
      const slow = a.w < b.w ? v.prev : v;
      flush(slow);
      slow.out.line = a.w < b.w ? b : a;
    }
    for (const v of verts) settle(v, false);
  };

  const left = () => {
    const seen = new Set<Vert>(), rings: Pt[][] = [];
    for (const v of verts) {
      if (seen.has(v)) continue;
      const ring: Pt[] = [];
      for (let u = v; !seen.has(u); u = u.next) { seen.add(u); ring.push([u.x, u.y]); }
      rings.push(ring);
    }
    return rings;
  };

  const most = 40 * ids + 200;
  for (let step = 0; step < most; step++) {
    tidyUp();
    if (!verts.size) return { faces, loops: [], end: now };
    // The next moment something happens.
    let wait = Infinity;
    for (const v of verts) {
      const u = v.next, dx = u.x - v.x, dy = u.y - v.y, length = Math.hypot(dx, dy);
      if (length > eps) {
        const rate = ((u.vx - v.vx) * dx + (u.vy - v.vy) * dy) / length;
        if (rate < -1e-12) wait = Math.min(wait, length / -rate);
      }
    }
    for (const r of verts) {
      for (const a of verts) {
        const b = a.next, line = a.out.line;
        if (a === r || b === r || a.region !== r.region || near(r, a) || near(r, b)) continue;
        const closing = line.w - (line.nx * r.vx + line.ny * r.vy);
        if (closing <= 1e-12) continue;
        const gap = line.nx * r.x + line.ny * r.y - (line.c + line.w * now);
        if (gap < -eps) continue;
        const t = Math.max(0, gap / closing);
        if (t >= wait) continue;
        const px = r.x + r.vx * t, py = r.y + r.vy * t, ax = a.x + a.vx * t, ay = a.y + a.vy * t, bx = b.x + b.vx * t, by = b.y + b.vy * t;
        const length = Math.hypot(bx - ax, by - ay);
        const along = length > eps ? ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length : 0;
        if (along >= -eps && along <= length + eps && (length > eps || Math.hypot(px - ax, py - ay) < eps)) wait = t;
      }
    }
    const stop = options.until !== undefined && now + wait >= options.until;
    if (!stop && wait === Infinity) break;
    const by = stop ? options.until! - now : wait;
    for (const v of verts) { v.x += v.vx * by; v.y += v.vy * by; }
    now += by;
    // Where two lines cross is known exactly: no drift from adding up small moves.
    for (const v of verts) settle(v, true);
    if (stop) {
      tidyUp();
      for (const v of verts) flush(v);
      return { faces, loops: left(), end: now };
    }
  }
  for (const v of verts) flush(v);
  return { faces, loops: options.until === undefined ? [] : left(), end: now };
}
