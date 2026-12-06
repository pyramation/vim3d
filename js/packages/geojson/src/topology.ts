import { simplifyLine } from './simplify.js';
import type { GeoJSON, Geometry, MultiLineString, Position } from './types.js';

export interface ArcRef {
  index: number;
  reversed: boolean;
}

/**
 * Lines and rings cut into arcs at the positions where they meet, so a border
 * two polygons share is one arc.
 */
export interface Topology {
  arcs: Position[][];
  lines: WeakMap<readonly Position[], ArcRef[]>;
}

const keyOf = (p: Position): string => `${p[0]},${p[1]}`;

function eachLine(input: GeoJSON, visit: (line: Position[], closed: boolean) => void): void {
  const walk = (geometry: Geometry | null): void => {
    if (!geometry) return;
    switch (geometry.type) {
    case 'LineString': visit(geometry.coordinates, false); break;
    case 'MultiLineString': geometry.coordinates.forEach(line => visit(line, false)); break;
    case 'Polygon': geometry.coordinates.forEach(ring => visit(ring, true)); break;
    case 'MultiPolygon': geometry.coordinates.forEach(polygon => polygon.forEach(ring => visit(ring, true))); break;
    case 'GeometryCollection': geometry.geometries.forEach(walk); break;
    }
  };
  if (input.type === 'FeatureCollection') input.features.forEach(feature => walk(feature.geometry));
  else if (input.type === 'Feature') walk(input.geometry);
  else walk(input);
}

/** Drops repeated positions and, for rings, the closing position. */
function dedupe(line: Position[], closed: boolean): Position[] {
  const out: Position[] = [];
  for (const p of line) if (!out.length || keyOf(out[out.length - 1]) !== keyOf(p)) out.push(p);
  if (closed && out.length > 1 && keyOf(out[0]) === keyOf(out[out.length - 1])) out.pop();
  return out;
}

function lowest(points: Position[]): number {
  let best = 0;
  points.forEach((p, i) => {
    const q = points[best];
    if (p[0] < q[0] || (p[0] === q[0] && p[1] < q[1])) best = i;
  });
  return best;
}

/**
 * Finds where lines and rings meet (a position whose neighbors differ between
 * two of its uses, or a line end) and cuts them there into shared arcs.
 */
export function buildTopology(input: GeoJSON): Topology {
  const entries: [Position[], Position[], boolean][] = [];
  eachLine(input, (line, closed) => entries.push([line, dedupe(line, closed), closed]));

  const neighbors = new Map<string, string>();
  const junctions = new Set<string>();
  const visit = (p: Position, a: Position, b: Position) => {
    const [ka, kb] = [keyOf(a), keyOf(b)];
    const pair = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    const key = keyOf(p);
    const seen = neighbors.get(key);
    if (seen === undefined) neighbors.set(key, pair);
    else if (seen !== pair) junctions.add(key);
  };
  for (const [, points, closed] of entries) {
    const n = points.length;
    if (closed) {
      if (n >= 3) points.forEach((p, i) => visit(p, points[(i + n - 1) % n], points[(i + 1) % n]));
    } else if (n) {
      junctions.add(keyOf(points[0]));
      junctions.add(keyOf(points[n - 1]));
      for (let i = 1; i < n - 1; i++) visit(points[i], points[i - 1], points[i + 1]);
    }
  }

  const arcs: Position[][] = [];
  const index = new Map<string, number>();
  const add = (arc: Position[]): ArcRef => {
    const keys = arc.map(keyOf);
    const forward = keys.join(';');
    const backward = keys.reverse().join(';');
    const reversed = backward < forward;
    const key = reversed ? backward : forward;
    let i = index.get(key);
    if (i === undefined) {
      i = arcs.length;
      index.set(key, i);
      arcs.push(reversed ? arc.slice().reverse() : arc);
    }
    return { index: i, reversed };
  };

  const lines = new WeakMap<readonly Position[], ArcRef[]>();
  for (const [line, points, closed] of entries) {
    if (points.length < (closed ? 3 : 2)) continue;
    let sequence = points;
    if (closed) {
      let start = points.findIndex(p => junctions.has(keyOf(p)));
      if (start === -1) start = lowest(points);
      sequence = [...points.slice(start), ...points.slice(0, start), points[start]];
    }
    const refs: ArcRef[] = [];
    let from = 0;
    for (let i = 1; i < sequence.length; i++) {
      if (i === sequence.length - 1 || junctions.has(keyOf(sequence[i]))) {
        refs.push(add(sequence.slice(from, i + 1)));
        from = i;
      }
    }
    lines.set(line, refs);
  }
  return { arcs, lines };
}

/**
 * Returns a function that rebuilds a line or ring of the topology's input from
 * its arcs, each simplified once, so shared borders stay identical. Lines the
 * topology skipped (too short to draw) return undefined.
 */
export function simplifyTopology(topology: Topology, tolerance: number): (line: readonly Position[]) => Position[] | undefined {
  const simplified = new Map<number, Position[]>();
  const arc = ({ index, reversed }: ArcRef) => {
    let points = simplified.get(index);
    if (!points) simplified.set(index, points = simplifyLine(topology.arcs[index], tolerance));
    return reversed ? points.slice().reverse() : points;
  };
  return line => {
    const refs = topology.lines.get(line);
    if (!refs) return undefined;
    const out: Position[] = [];
    for (const ref of refs) {
      const points = arc(ref);
      for (let i = out.length ? 1 : 0; i < points.length; i++) out.push(points[i]);
    }
    return out;
  };
}

/**
 * Every line and ring edge once, as a MultiLineString: a border two polygons
 * share comes out as one line instead of two.
 */
export function borders(input: GeoJSON): MultiLineString {
  return { type: 'MultiLineString', coordinates: buildTopology(input).arcs.map(arc => arc.slice()) };
}
