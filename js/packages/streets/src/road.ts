import { fail } from '@vim3d/core';

import type { PartKind } from './furniture.js';
import { chance, colorOf, type Invalid, type Made, made, Mesh, oneOf, type Props, reader, type Rgb, shade, tube } from './kit.js';
import { type Flat, layer, lineKinds, markingKinds, markInto, paintLine, paintOf, paints, stroke } from './paint.js';
import { coverInto, patchInto } from './wear.js';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A flat rectangle lying level at a height, facing up. */
const flat = (mesh: Mesh, x0: number, x1: number, z0: number, z1: number, y: number, color: Rgb): void => {
  if (x1 - x0 > 1e-6 && z1 - z0 > 1e-6) mesh.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], color, [0, 1, 0]);
};

/** What a lane of a road can be: what it is for, how wide it comes, and its kinds (the first is the one it is unless told). */
export const laneTypes: Readonly<Record<string, { readonly about: string; readonly width: number; readonly kinds: readonly string[] }>> = {
  drive: { about: 'A lane of traffic. `left`, `right`, `straight`, `left-straight` and `straight-right` paint an arrow where it ends; `sharrow` marks it as shared with bicycles; `tracks` lays rails in it for a streetcar, and `cable` rails with the slot of a cable between them.', width: 3.3, kinds: ['plain', 'straight', 'left', 'right', 'left-straight', 'straight-right', 'sharrow', 'tracks', 'cable'] },
  parking: { about: 'Standing cars: `parallel` to the curb with a tick at each space, at an `angle`, or `unmarked`.', width: 2.4, kinds: ['parallel', 'angle', 'unmarked'] },
  bike: { about: 'A lane for bicycles, with a bicycle and an arrow painted along it: `painted` between white lines, or `green` all over.', width: 1.6, kinds: ['painted', 'green'] },
  bus: { about: 'A lane for buses, lettered BUS ONLY: `red` all over, or `painted` with the words alone.', width: 3.5, kinds: ['red', 'painted'] },
  turn: { about: 'A middle lane for turning left out of either direction, between yellow lines that are dashed on its own side.', width: 3.3, kinds: ['plain'] },
  buffer: { about: 'Room kept clear between two lanes: `hatched` paint, the same with `posts`, a low `curb`, or a `planted` island.', width: 0.9, kinds: ['hatched', 'posts', 'curb', 'planted'] },
  median: { about: 'An island down the road: `planted`, `paved`, or only `painted`.', width: 2, kinds: ['planted', 'paved', 'painted'] },
  shoulder: { about: 'Bare road outside the lanes, behind a white line.', width: 1.5, kinds: ['plain'] },
};

interface Lane { type: string; width: number; way?: number; kind: string; z0: number; z1: number }
interface Painted { kind: string; color: string; width?: number }
const waysOf: Readonly<Record<string, number>> = { forward: 1, back: -1, both: 0 };

/** A section as a scene writes it: lanes from the left curb to the right, and lines named between them. */
function sectionOf(given: unknown, invalid: Invalid): { lanes: Lane[]; lines: Map<number, Painted> } {
  if (!Array.isArray(given) || !given.length || given.length > 40) return invalid('section must be a list of up to 40 lanes, from one curb to the other');
  const lanes: Lane[] = [], lines = new Map<number, Painted>();
  given.forEach((item: unknown, index) => {
    const wrong = (message: string): never => invalid(`section ${index + 1}: ${message}`);
    const tokens = typeof item === 'string' ? item.trim().split(/\s+/)
      : isRecord(item) ? [item.type ?? item.color ?? (item.line === undefined ? '' : 'white'), item.line, item.kind, item.way, item.width].filter(part => part !== undefined).map(String)
        : wrong('must be a lane or a line, as words ("bike green 1.8", "yellow double") or as an object');
    const [first, ...rest] = tokens, number = (token: string, low: number, high: number): boolean => token !== '' && Number(token) >= low && Number(token) <= high;
    if (Object.hasOwn(laneTypes, first)) {
      const type = laneTypes[first], lane: Lane = { type: first, width: type.width, kind: type.kinds[0], z0: 0, z1: 0 };
      for (const token of rest) {
        if (Object.hasOwn(waysOf, token)) lane.way = waysOf[token];
        else if (type.kinds.includes(token)) lane.kind = token;
        else if (number(token, 0.2, 30)) lane.width = Number(token);
        else wrong(`"${token}" is not a width from 0.2 to 30, a direction (forward, back, both) or a kind of ${first} lane (${type.kinds.join(', ')})`);
      }
      lanes.push(lane);
    } else if (first === 'none' || Object.hasOwn(paints, first)) {
      const line: Painted = { kind: first === 'none' ? 'none' : 'solid', color: first === 'none' ? 'white' : first };
      for (const token of rest) {
        if (Object.hasOwn(lineKinds, token)) line.kind = token;
        else if (number(token, 0.02, 1)) line.width = Number(token);
        else wrong(`"${token}" is not a kind of line (${Object.keys(lineKinds).join(', ')}) or a width from 0.02 to 1`);
      }
      if (lines.has(lanes.length)) wrong('two lines side by side: name one line between two lanes');
      lines.set(lanes.length, line);
    } else wrong(`must start with a lane (${Object.keys(laneTypes).join(', ')}) or the paint of a line (${Object.keys(paints).join(', ')}, none)`);
  });
  return lanes.length ? { lanes, lines } : invalid('section must have a lane in it');
}

/** A kind of road: the lanes across it, and settings of its own. */
export interface RoadKind extends PartKind { readonly section?: readonly string[]; readonly settings?: Readonly<Record<string, string>> }

/** The roads `geo:road` knows by name. Each is a section a scene could have written itself. */
export const roadKinds: Readonly<Record<string, RoadKind>> = {
  'two-way': { about: 'One lane each way, with cars parked along both curbs. `lanes`, `parking`, `width` and `centre` change it.', numbers: {} },
  'one-way': { about: 'Two lanes the same way, between parked cars.', numbers: {}, section: ['parking', 'drive', 'drive', 'parking'], settings: { ways: 'one' } },
  'four-lane': { about: 'Two lanes each way, with a double yellow line down the middle and dashes between lanes that go the same way.', numbers: {}, section: ['drive', 'drive', 'drive', 'drive'] },
  'turn-lane': { about: 'One lane each way and a middle lane for turning left, its yellow lines dashed on the inside.', numbers: {}, section: ['parking', 'drive', 'turn', 'drive', 'parking'] },
  country: { about: 'A road out of town: a dashed yellow middle, and a white line along each edge with a shoulder behind it.', numbers: { dash: 3, gap: 9 }, section: ['shoulder 1.2', 'drive 3.5', 'yellow dashed', 'drive 3.5', 'shoulder 1.2'] },
  'bike-lanes': { about: 'A painted lane for bicycles each way, between the traffic and the parked cars.', numbers: {}, section: ['parking', 'bike', 'drive', 'drive', 'bike', 'parking'] },
  'green-lanes': { about: 'Green lanes for bicycles along each curb, with hatched paint and posts between them and the traffic.', numbers: {}, section: ['bike green', 'buffer posts', 'drive', 'drive', 'buffer posts', 'bike green'] },
  protected: { about: 'Green lanes for bicycles along each curb, kept from the traffic by a low curb and a row of parked cars.', numbers: {}, section: ['bike green 1.8', 'buffer curb', 'parking', 'drive', 'drive', 'parking', 'buffer curb', 'bike green 1.8'] },
  transit: { about: 'A red lane for buses each way, beside a lane of traffic.', numbers: {}, section: ['parking', 'bus red', 'drive', 'drive', 'bus red', 'parking'] },
  boulevard: { about: 'Two lanes each way, either side of a planted island.', numbers: {}, section: ['parking', 'drive', 'drive', 'median planted 3', 'drive', 'drive', 'parking'] },
  cable: { about: 'A cable car line each way, its rails and slot in the lanes the traffic shares, between parked cars.', numbers: {}, section: ['parking', 'drive cable', 'drive cable', 'parking'] },
  streetcar: { about: 'Streetcar tracks down the two middle lanes, with a lane of traffic outside each.', numbers: {}, section: ['parking', 'drive', 'drive tracks', 'drive tracks', 'drive', 'parking'] },
};

export const roadDefaults = { length: 40, width: 11, lanes: 2, parking: 2.2, line: 0.12, dash: 3, gap: 6, stall: 6, crosswalk: 3, symbols: 30, covers: 0, drains: 0, wear: 0, seed: 0 };
export const roadChoices = {
  centre: ['double', 'solid', 'dashed', 'solid-dashed', 'dashed-solid', 'none'], crosswalks: ['none', 'start', 'end', 'both'], crossing: ['zebra', 'ladder', 'lines'],
  stops: ['none', 'start', 'end', 'both'], ways: ['two', 'one'], traffic: ['right', 'left'],
} as const;
export const roadColors = {
  color: '#3b3d40', lineColor: '#e4e2d8', centreColor: '#d6ad36', crossingColor: '#e4e2d8', bikeColor: '#4f9a4c', busColor: '#a53a2d',
  curbColor: '#b3b0a8', plantedColor: '#4f6f37', coverColor: '#4d4a46', railColor: '#8e9398', bedColor: '#4a4c4f',
};

/** The lanes of a road as asked for, each with where it lies across the road, and the road's whole width. */
function laidOut(props: Props, node: string) {
  const invalid: Invalid = message => fail('invalid-street', `${node}: ${message}`);
  const name = props.kind ?? 'two-way';
  if (typeof name !== 'string' || !Object.hasOwn(roadKinds, name)) return invalid('kind must be one of ' + Object.keys(roadKinds).join(', '));
  const kind = roadKinds[name], read = reader(props, { ...roadDefaults, ...kind.numbers }, invalid);
  const choice = <T extends string>(choices: readonly T[], which: string): T => oneOf(props, which, choices, (kind.settings?.[which] ?? choices[0]) as T, invalid);
  const given = props.section ?? kind.section;
  let lanes: Lane[], lines = new Map<number, Painted>();
  if (given !== undefined) {
    ({ lanes, lines } = sectionOf(given, invalid));
    // A width set as well is made up by the lanes of traffic.
    if (props.width !== undefined) {
      const drives = lanes.filter(lane => lane.type === 'drive'), others = lanes.filter(lane => lane.type !== 'drive').reduce((sum, lane) => sum + lane.width, 0);
      const spare = read('width', 1, 200) - others - drives.reduce((sum, lane) => sum + lane.width, 0);
      if (!drives.length || drives.some(lane => lane.width + spare / drives.length < 2)) return invalid(`width must leave each lane of traffic 2 wide: the other lanes of the section take ${+others.toFixed(2)}`);
      for (const lane of drives) lane.width += spare / drives.length;
    }
  } else {
    const width = read('width', 1, 100), count = Math.round(read('lanes', 1, 12)), parking = read('parking', 0, 6), travel = width - 2 * parking;
    if (travel < 1) return invalid('width must leave room for traffic between the parking lanes');
    const parked = (): Lane[] => (parking > 0 ? [{ type: 'parking', width: parking, kind: parking > 0.5 ? 'parallel' : 'unmarked', z0: 0, z1: 0 }] : []);
    // An odd count of lanes is one-way.
    lanes = [...parked(), ...Array.from({ length: count }, (_, i): Lane => ({ type: 'drive', width: travel / count, kind: 'plain', z0: 0, z1: 0, ...(count % 2 ? { way: 1 } : i * 2 < count ? { way: -1 } : { way: 1 }) })), ...parked()];
  }
  const width = lanes.reduce((sum, lane) => sum + lane.width, 0), oneWay = choice(roadChoices.ways, 'ways') === 'one', keep = choice(roadChoices.traffic, 'traffic') === 'left' ? -1 : 1;
  let z = -width / 2;
  for (const lane of lanes) {
    lane.z0 = z;
    lane.z1 = z += lane.width;
    // Unless told, a lane goes the way of its side of the road.
    if (given !== undefined) lane.way ??= lane.type === 'turn' ? 0 : oneWay ? 1 : (lane.z0 + lane.z1) / 2 < 0 ? -keep : keep;
  }
  return { lanes, lines, width, read, choice, invalid };
}

/** How wide a road with these settings is, from curb to curb. */
export const roadWidth = (props: Props, node: string): number => laidOut(props, node).width;

/**
 * The rails of a lane of the kind `tracks` or `cable`, from one place along it to another. They are set flush in a
 * strip of concrete; a cable line has a slot between them, and a hatch over the cable now and then. `quad` paints a
 * length of the lane, from so far to so far across it, counted from its middle.
 */
export function railsInto(kind: string, quad: (a0: number, a1: number, c0: number, c1: number, y: number, color: Rgb) => void, from: number, to: number, rail: Rgb, bed: Rgb, iron: Rgb): void {
  const gauge = kind === 'cable' ? 1.07 : 1.435;
  quad(from, to, -gauge / 2 - 0.35, gauge / 2 + 0.35, layer.wear + 0.002, bed);
  for (const side of [-1, 1]) quad(from, to, side * gauge / 2 - 0.035, side * gauge / 2 + 0.035, layer.fill, rail);
  if (kind !== 'cable') return;
  for (const side of [-1, 1]) quad(from, to, side * 0.04 - 0.03, side * 0.04 + 0.03, layer.fill, shade(rail, 0.8));
  quad(from, to, -0.012, 0.012, layer.fill + 0.001, [0.004, 0.004, 0.005]);
  for (let x = from + 6; x < to - 1; x += 9) quad(x - 0.45, x + 0.45, -0.3, 0.3, layer.fill + 0.002, shade(iron, 0.9));
}

/** A lane as traffic sees it: what it is, where it lies across the road, and the way it runs (1 toward +x, -1 back, 0 both). */
export interface RoadLane { type: string; kind: string; way: number; z0: number; z1: number }
/**
 * Where vehicles go on a road: its lanes; the spaces along its curbs, each with its middle and the way a car in it
 * faces; and the stretch of it between its crossings and stop lines.
 */
export function roadTraffic(props: Props, node: string): { lanes: RoadLane[]; stalls: { x: number; z: number; way: number }[]; from: number; to: number } {
  const { lanes, read, choice } = laidOut(props, node);
  const length = read('length', 0.5, 5000), stall = read('stall', 2, 20), crosswalk = read('crosswalk', 0.5, 10);
  const walks = choice(roadChoices.crosswalks, 'crosswalks'), stops = choice(roadChoices.stops, 'stops'), keep = choice(roadChoices.traffic, 'traffic') === 'left' ? -1 : 1;
  const clear = (end: string): number => (walks === end || walks === 'both' ? 0.6 + crosswalk + 1.2 : stops === end || stops === 'both' ? 1.2 : 0);
  const from = -length / 2 + clear('start'), to = length / 2 - clear('end'), stalls: { x: number; z: number; way: number }[] = [];
  const all = lanes.map((lane): RoadLane => ({ type: lane.type, kind: lane.kind, z0: lane.z0, z1: lane.z1, way: lane.way ?? ((lane.z0 + lane.z1) / 2 < 0 ? -keep : keep) }));
  for (const lane of all) {
    // A space lies between two ticks: the first tick is half a space in.
    if (lane.type !== 'parking' || lane.kind === 'angle' || lane.z1 - lane.z0 < 1.7) continue;
    for (let x = from + stall; x + stall / 2 < to - 0.2; x += stall) stalls.push({ x, z: (lane.z0 + lane.z1) / 2, way: lane.way || 1 });
  }
  return { lanes: all, stalls, from, to };
}

/**
 * A road: a run of asphalt along x, from curb to curb about z = 0, with its paint. It is a `kind`, or a `section`:
 * its lanes from the left curb (z below 0) to the right, each a few words, with a line named between two of them
 * where the line that would be painted there is not the one wanted.
 */
export function roadMesh(props: Props, node: string): Made {
  const { lanes, lines, width, read, choice, invalid } = laidOut(props, node);
  const length = read('length', 0.5, 5000), line = read('line', 0, 1), dash = read('dash', 0.2, 50), gap = read('gap', 0, 50), stall = read('stall', 2, 20), crosswalk = read('crosswalk', 0.5, 10);
  const symbols = read('symbols', 0, 1000), covers = read('covers', 0, 1000), drains = read('drains', 0, 1000), wear = read('wear', 0, 1), seed = read('seed', -2147483648, 2147483647);
  const centre = choice(roadChoices.centre, 'centre'), walks = choice(roadChoices.crosswalks, 'crosswalks'), crossing = choice(roadChoices.crossing, 'crossing'), stops = choice(roadChoices.stops, 'stops');
  const tone = (which: keyof typeof roadColors): Rgb => colorOf(props, which, roadColors[which], invalid);
  const color = tone('color'), white = tone('lineColor'), yellow = tone('centreColor'), curb = tone('curbColor'), iron = tone('coverColor');
  const mesh = new Mesh(), x0 = -length / 2, x1 = length / 2;
  mesh.box([x0, -0.25, -width / 2], [x1, 0, width / 2], color, false, 'd');
  // Paint stops short of a crossing or a stop line.
  const has = (which: string, end: 'start' | 'end'): boolean => which === end || which === 'both';
  const clear = (end: 'start' | 'end'): number => (has(walks, end) ? 0.6 + crosswalk + 1.2 : has(stops, end) ? 1.2 : 0);
  const p0 = x0 + clear('start'), p1 = x1 - clear('end'), painted = line > 0 && p1 - p0 > 1;

  // Wear lies under everything: mends, sealed cracks, stains and potholes, scattered by the seed.
  const worn = (kind: string, per: number, salt: number, least: readonly [number, number], more: readonly [number, number], turns = false): void => {
    for (let i = 0; i < Math.round(wear * length * width / per); i++) {
      const across = turns && chance(i, salt + 3, seed) < 0.5, reach = across ? width - 1 : length - 1;
      const long = Math.min(reach, least[0] + more[0] * chance(i, salt + 4, seed)), wide = least[1] + more[1] * chance(i, salt + 5, seed);
      const alongX = (across ? wide : long) / 2 + 0.2, alongZ = (across ? long : wide) / 2 + 0.2;
      if (length / 2 < alongX || width / 2 < alongZ) continue;
      const at: Flat = [(chance(i, salt, seed) - 0.5) * 2 * (length / 2 - alongX), (chance(i, salt + 1, seed) - 0.5) * 2 * (width / 2 - alongZ)];
      patchInto(mesh, kind, { at, along: across ? [0, 1] : [1, 0], y: layer.wear }, long, wide, seed + i * 7 + salt, shade(color, 0.74), shade(color, 0.36), shade(color, 2.2), color);
    }
  };
  worn('patch', 120, 11, [1.4, 1], [2.2, 1], true);
  worn('trench', 420, 21, [4, 0.6], [6, 0.2], true);
  worn('crack', 70, 31, [3, 1], [4, 1]);
  worn('stain', 110, 41, [0.8, 0.6], [0.8, 0.5]);
  worn('pothole', 340, 51, [0.5, 0.4], [0.6, 0.4]);

  const traffic = (lane?: Lane): boolean => lane !== undefined && (lane.type === 'drive' || lane.type === 'bus');
  const paint = (name: string): Rgb => (name === 'white' ? white : name === 'yellow' ? yellow : paintOf({ color: name }, 'color', 'white', invalid));
  const drawn = (z: number, { kind, color: name, width: own = line }: Painted): void => {
    if (kind === 'none' || !painted) return;
    const numbers = lineKinds[kind].numbers, short = numbers.dash !== lineKinds.dashed.numbers.dash;
    paintLine(mesh, [[p0, z], [p1, z]], lineKinds[kind], numbers.width === lineKinds.solid.numbers.width ? own : own * 2, short ? numbers.dash : dash, short ? numbers.gap : gap, paint(name));
  };
  // Islands are laid in lengths, with a gap for water between one and the next.
  const island = (z0: number, z1: number, top?: Rgb): void => {
    for (let a = p0 + 0.5; a < p1 - 1.5; a += 11) {
      const b = Math.min(a + 10, p1 - 0.5);
      mesh.box([a, 0, z0], [b, 0.14, z1], curb, false, 'd');
      if (top && z1 - z0 > 0.4) flat(mesh, a + 0.12, b - 0.12, z0 + 0.12, z1 - 0.12, 0.144, top);
    }
  };
  for (const [index, lane] of lanes.entries()) {
    const { z0, z1, type, kind } = lane, mid = (z0 + z1) / 2, wide = z1 - z0, way = (lane.way ?? 1) < 0 ? -1 : 1, before = lanes[index - 1], after = lanes[index + 1];
    // Places along it for what is painted again and again, the first being the first that traffic comes to.
    const every = (first: number, apart: number, room: number): number[] => {
      const places: number[] = [];
      for (let d = first; apart > 0 && d + room < p1 - p0 - 0.5; d += apart) places.push(way > 0 ? p0 + d : p1 - d);
      return places;
    };
    const mark = (name: string, x: number, across: number, long: number, heading = way, text?: string): void =>
      markInto(mesh, markingKinds[name], [x, mid], [heading, 0], across, long, white, layer.line, text);
    if (type === 'bike' || type === 'bus') {
      if (kind === 'green' || kind === 'red') flat(mesh, x0, x1, z0, z1, layer.fill, tone(type === 'bike' ? 'bikeColor' : 'busColor'));
      if (!painted) continue;
      if (type === 'bike') { const size = Math.min(1, wide * 0.62); for (const x of every(4, symbols, 4.4 * size)) mark('bike-lane', x, size, 4.4 * size); }
      else for (const x of every(6, symbols * 1.5, 5.4)) mark('word', x, wide * 0.6, 5.4, way, 'BUS ONLY');
    } else if (type === 'drive' && (kind === 'tracks' || kind === 'cable')) {
      railsInto(kind, (a0, a1, c0, c1, y, color) => flat(mesh, a0, a1, mid + c0, mid + c1, y, color), x0, x1, tone('railColor'), tone('bedColor'), iron);
    } else if (type === 'drive' && painted) {
      if (kind === 'sharrow') for (const x of every(8, symbols, 2.8)) mark('sharrow', x, 1, 2.8);
      else if (kind !== 'plain') {
        const sign = markingKinds[kind === 'straight' ? 'arrow' : kind], long = sign.numbers.length;
        if (p1 - p0 > long + 3) mark(kind === 'straight' ? 'arrow' : kind, way > 0 ? p1 - 1.5 - long : p0 + 1.5 + long, Math.min(sign.numbers.width, wide * 0.6), long);
      }
    } else if (type === 'turn' && painted) {
      // Two arrows, one for each way, foot to foot.
      for (const x of every(6, symbols, 7)) { mark('left', x + 2.9, 1.2, 2.6, -1); mark('left', x + 4.1, 1.2, 2.6, 1); }
    } else if (type === 'parking' && painted && kind !== 'unmarked') {
      // The side the traffic is on, where each space is ticked.
      const moving = (other?: Lane): boolean => other !== undefined && ['drive', 'bus', 'turn', 'bike'].includes(other.type);
      const edge = moving(after) && !moving(before) ? z1 : moving(before) && !moving(after) ? z0 : mid < 0 ? z1 : z0, far = edge === z1 ? z0 : z1;
      if (kind === 'parallel') {
        for (let x = p0 + stall / 2; x < p1 - 0.2; x += stall) {
          flat(mesh, x - line / 2, x + line / 2, z0, z1, layer.line, white);
          flat(mesh, x - 0.6, x + 0.6, edge - line / 2, edge + line / 2, layer.line, white);
        }
      } else for (let x = p0 + 1; x + wide * 0.6 < p1; x += 2.8) stroke(mesh, [[x, edge], [x + wide * 0.58 * way, far]], 0, line, white, layer.line);
    } else if (type === 'buffer') {
      if (kind === 'curb' || kind === 'planted') island(z0 + 0.1, z1 - 0.1, kind === 'planted' ? tone('plantedColor') : undefined);
      else if (painted) {
        for (const z of [z0 + line / 2, z1 - line / 2]) flat(mesh, p0, p1, z - line / 2, z + line / 2, layer.line, white);
        for (let x = p0 + 1; x + wide < p1; x += 2.5) stroke(mesh, [[x, z0 + line], [x + (wide - 2 * line) * way, z1 - line]], 0, line * 1.3, white, layer.line);
        // Posts that bend when a car touches them.
        for (let x = p0 + 2.2; kind === 'posts' && x < p1 - 1; x += 5) {
          mesh.box([x - 0.1, 0, mid - 0.1], [x + 0.1, 0.03, mid + 0.1], shade(white, 0.06), false, 'd');
          tube(mesh, [[x, 0.03, mid], [x, 0.85, mid]], 0.04, white, 6);
        }
      }
    } else if (type === 'median') {
      if (kind !== 'painted' && p1 - p0 > 4) island(z0 + 0.22, z1 - 0.22, kind === 'planted' ? tone('plantedColor') : shade(curb, 0.92));
      if (painted) {
        for (const z of [z0 + line / 2, z1 - line / 2]) flat(mesh, p0, p1, z - line / 2, z + line / 2, layer.line, yellow);
        for (let x = p0 + 1; kind === 'painted' && x + wide < p1; x += 3) stroke(mesh, [[x, z0 + line], [x + wide - 2 * line, z1 - line]], 0, line * 1.5, yellow, layer.line);
      }
    }
    if (!after) continue;
    // The line between this lane and the next: the one named there, or the one the two lanes call for.
    const types = [type, after.type], solid: Painted = { kind: 'solid', color: 'white' };
    const own = types.includes('buffer') || types.includes('median') ? undefined
      : after.type === 'turn' ? (traffic(lane) ? { kind: 'solid-dashed', color: 'yellow' } : undefined)
        : type === 'turn' ? (traffic(after) ? { kind: 'dashed-solid', color: 'yellow' } : undefined)
          : types.includes('parking') ? (types.includes('bike') ? solid : undefined)
            : types.includes('shoulder') ? (traffic(lane) || traffic(after) ? solid : undefined)
              : types.includes('bike') ? (type !== after.type ? solid : lane.way !== after.way ? { kind: 'dashed', color: 'yellow' } : undefined)
                : lane.way !== after.way ? { kind: centre, color: 'yellow' }
                  : { kind: type === after.type ? 'dashed' : 'solid', color: 'white' };
    const chosen = lines.get(index + 1) ?? own;
    if (chosen) drawn(z1, chosen);
  }
  // A line named before the first lane or after the last runs along that edge of the road.
  for (const [at, z] of [[0, -width / 2 + 0.3], [lanes.length, width / 2 - 0.3]] as const) { const edge = lines.get(at); if (edge) drawn(z, edge); }

  for (const end of ['start', 'end'] as const) {
    const first = end === 'start';
    if (has(walks, end)) markInto(mesh, markingKinds[crossing], [first ? x0 + 0.6 : x1 - 0.6 - crosswalk, 0], [1, 0], width - 0.5, crosswalk, tone('crossingColor'));
    if (has(stops, end) && line > 0) {
      // The stop line lies across the lanes that come to this end.
      const coming = (lane?: Lane): boolean => lane !== undefined && ['drive', 'bus', 'turn', 'bike'].includes(lane.type) && (lane.way ?? 1) * (first ? -1 : 1) >= 0;
      lanes.forEach((lane, index) => {
        if (!coming(lane) || coming(lanes[index - 1])) return;
        let last = index;
        while (coming(lanes[last + 1])) last++;
        flat(mesh, first ? p0 - 0.4 : p1, first ? p0 : p1 + 0.4, lane.z0 + 0.25, lanes[last].z1 - 0.25, layer.line, white);
      });
    }
  }

  // Iron in the road: a manhole now and then in a lane of traffic, with a valve cap or a lid near some, and drains in the gutters.
  const driven = lanes.filter(traffic), frame = shade(iron, 0.72), hole: Rgb = [0.004, 0.004, 0.005];
  for (let k = 0, x = x0 + covers / 2; covers > 0 && x < x1 - 1 && k < 2000; k++, x += covers) {
    const lane = (driven.length ? driven : lanes)[Math.floor(chance(k, 61, seed) * (driven.length || lanes.length))], turn = chance(k, 62, seed) * Math.PI;
    const at: Flat = [Math.max(x0 + 0.6, x + (chance(k, 63, seed) - 0.5) * covers * 0.4), (lane.z0 + lane.z1) / 2 + (chance(k, 64, seed) - 0.5) * Math.max(0, lane.z1 - lane.z0 - 1.2)];
    coverInto(mesh, 'manhole', { at, along: [Math.cos(turn), Math.sin(turn)], y: layer.cover }, 0.68, 0.68, 3, iron, frame, hole);
    const near = chance(k, 65, seed);
    if (near < 0.6 && at[0] + 1.6 < x1) coverInto(mesh, near < 0.35 ? 'valve' : 'utility', { at: [at[0] + 1.1 + near, at[1] + (near - 0.3) * 0.8], along: [1, 0], y: layer.cover }, near < 0.35 ? 0.2 : 0.6, near < 0.35 ? 0.2 : 0.4, 4, iron, frame, hole);
  }
  for (let k = 0, x = x0 + drains / 2; drains > 0 && x < x1 - 0.5 && k < 2000; k++, x += drains) {
    for (const side of [-1, 1]) {
      const at = x + (side < 0 ? Math.min(drains / 2, x1 - x - 0.6) * 0.5 : 0);
      if (width > 1.2) coverInto(mesh, 'drain', { at: [at, side * (width / 2 - 0.26)], along: [1, 0], y: layer.cover }, 0.75, 0.42, 8, iron, frame, hole);
    }
  }
  return made(mesh);
}
