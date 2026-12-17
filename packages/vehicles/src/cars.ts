import { chance, type Made, made, Mesh, type PartKinds, type Props, type Rgb, shade, type Solid, type Vec3 } from '@vim3d/kit';
import { hipHeight, personKinds, personMesh } from '@vim3d/people';

import { type Body, buildBike, buildCar, type Spec } from './cars/build.js';
import { setUp } from './set-up.js';

/** What a car is asked for by name. The first of each is what a car has unless its kind or the scene says otherwise. */
export const carChoices = {
  body: ['car', 'open', 'fastback', 'cargo'],
  windows: ['full', 'coupe', 'panel', 'row', 'one'],
  wheels: ['steel', 'wire', 'mag', 'whitewall', 'turbine'],
  livery: ['none', 'stripes', 'pinstripe', 'two-tone', 'checker', 'band'],
  top: ['none', 'sign', 'rack', 'vinyl'],
  spoiler: ['none', 'ducktail', 'wing'],
  sensors: ['none', 'dome', 'pods', 'bar'],
  glass: ['tinted', 'clear'],
} as const;
const liveries: Readonly<Record<string, string>> = { stripes: 'racing-stripes', band: 'side-band' };
const tops: Readonly<Record<string, string>> = { sign: 'taxi-sign' };
const rigs: Readonly<Record<string, string>> = { dome: 'lidar-dome', pods: 'corner-pods', bar: 'lidar-bar' };

/** The sizes of a body: its length, width and height, its wheels, the heights of its bonnet, belt and boot, where its cabin stands and how it narrows. */
const sized = (length: number, width: number, height: number, wheelbase: number, wheel: number, tyre: number, clearance: number, hood: number, belt: number, deck: number,
  [cabinBack, roofBack, roofFront, cabinFront]: number[], nose: number, tail: number, roof: number, more: Record<string, number> = {}): Record<string, number> => ({
  length, width, height, wheelbase, wheel, tyre, clearance, hood, belt, deck, cabinBack, roofBack, roofFront, cabinFront, nose, tail, roof,
  ride: 0, steer: 0, scoop: 0, rearWheel: 1, rim: 0, noseLength: 0, bed: 0, board: 0, people: 0, seed: 0, ...more,
});
const saloon = sized(4.7, 1.82, 1.42, 2.75, 0.33, 0.23, 0.2, 0.92, 0.98, 0.96, [0.2, 0.31, 0.6, 0.71], 0.9, 0.92, 0.8);
const fastback = sized(4.75, 1.93, 1.66, 2.9, 0.43, 0.29, 0.27, 1, 0.95, 1.12, [0.025, 0.203, 0.59, 0.81], 0.93, 0.96, 0.84, { rim: 0.2794 });
const fastbackColors = { trimColor: '#191a1c', vinylColor: '#22252d', hubColor: '#626268', tailColor: '#ed4034', lightColor: '#fff8e6' };

/** The vehicles `geo:car` knows by name. Each is its numbers, its choices and its colours: change any of them and it is another car. */
export const carKinds: PartKinds = {
  sedan: { about: 'A saloon car of four doors: a bonnet, a cabin and a boot, chrome bumpers and a grille between its lamps.', numbers: saloon },
  taxi: {
    about: 'A saloon car in a cab\'s yellow, a band of checkers along each side and a lit sign on its roof.', numbers: saloon, choices: { livery: 'checker', top: 'sign' },
    colors: { color: '#e3ad1f', bandColor: '#1f1f22', trimColor: '#2a2a2e', hubColor: '#8f9398', whitewallColor: '#e4dfd0', interiorColor: '#3a3a3e', signColor: '#f4ecd0' },
  },
  hatchback: {
    about: 'A small car with a short bonnet, its roof carried to an upright back.', choices: { wheels: 'mag' }, colors: { color: '#b9bcc0' },
    numbers: sized(4.16, 1.78, 1.59, 2.6, 0.32, 0.23, 0.19, 0.89, 1.01, 1.02, [0.055, 0.18, 0.64, 0.79], 0.9, 0.94, 0.8),
  },
  suv: {
    about: 'A tall car on large wheels, with a rack on its roof.', choices: { wheels: 'mag', top: 'rack' }, colors: { color: '#2d473a', interiorColor: '#3a3a3e' },
    numbers: sized(4.75, 1.9, 1.72, 2.85, 0.37, 0.25, 0.24, 1.04, 1.1, 1.1, [0.03, 0.09, 0.62, 0.75], 0.92, 0.96, 0.84),
  },
  crossover: {
    about: 'An electric car: a tall body on large wheels whose roof falls away to the tail, with a thin line of light for lamps.', numbers: fastback,
    choices: { body: 'fastback', wheels: 'mag' }, colors: { color: '#7d8a94', ...fastbackColors },
  },
  robotaxi: {
    about: 'An electric car that drives itself: a dome on its roof that turns to see, and smaller eyes at its nose, tail and sides.', numbers: fastback,
    choices: { body: 'fastback', wheels: 'mag', top: 'vinyl', sensors: 'dome' }, colors: { color: '#efe6d6', bandColor: '#35d1b5', sensorColor: '#252932', lensColor: '#344d64', seatColor: '#805083', ...fastbackColors },
  },
  shuttle: {
    about: 'A small car that drives itself and has no front or back to speak of: a glass box in two colours, a pod at each corner of its roof to see with.',
    choices: { livery: 'two-tone', sensors: 'pods' }, colors: { color: '#75cfc2', bandColor: '#324855', sensorColor: '#2a3e47', lensColor: '#b1f1df' },
    numbers: sized(3.63, 1.91, 1.94, 2.52, 0.31, 0.24, 0.18, 0.99, 1.01, 0.99, [0.025, 0.1, 0.9, 0.975], 0.93, 0.93, 0.94),
  },
  convertible: {
    about: 'A long open car: two seats and a wheel in a tub, behind a windscreen in a chrome frame.', choices: { body: 'open', wheels: 'mag' },
    numbers: sized(5.25, 1.98, 1.43, 3.03, 0.32, 0.23, 0.18, 0.87, 0.92, 0.94, [0.28, 0.36, 0.59, 0.67], 0.94, 0.97, 0.88),
    colors: { color: '#438cbb', bandColor: '#739cb1', trimColor: '#2a3036', chromeColor: '#b4bbbe', tailColor: '#bc2f25', interiorColor: '#a2a5a0' },
  },
  lowrider: {
    about: 'A long low saloon near the road on wire wheels with white walls, pinstriped, its roof covered.', choices: { wheels: 'wire', livery: 'pinstripe', top: 'vinyl' },
    numbers: sized(5.45, 1.98, 1.3, 3.02, 0.3, 0.2, 0.11, 0.84, 0.88, 0.86, [0.27, 0.35, 0.56, 0.64], 0.96, 0.97, 0.8, { ride: -0.03 }),
    colors: {
      color: '#7a2a8c', bandColor: '#d9a441', trimColor: '#2a2530', chromeColor: '#b9bcc0', tyreColor: '#18181b', hubColor: '#c9c4b4', whitewallColor: '#e8e2d2', lightColor: '#f2e8b8',
      tailColor: '#b3261e', signalColor: '#e08a24', plateColor: '#e6e1d3', interiorColor: '#c9b89a',
    },
  },
  muscle: {
    about: 'A two-door car with a long bonnet and a scoop on it, wide wheels behind, two stripes from nose to tail and a lip on its boot.',
    choices: { windows: 'coupe', wheels: 'mag', livery: 'stripes', spoiler: 'ducktail' },
    numbers: sized(4.85, 1.94, 1.31, 2.8, 0.35, 0.28, 0.19, 0.88, 0.95, 0.99, [0.13, 0.3, 0.5, 0.61], 0.93, 0.95, 0.78, { rearWheel: 1.07, scoop: 1 }),
    colors: { color: '#c2481f', bandColor: '#1e1d1f', trimColor: '#222225', chromeColor: '#b4b7bb', tyreColor: '#161618', hubColor: '#8d9197', lightColor: '#f3ecc8', tailColor: '#b0241c', signalColor: '#dc8a2a', interiorColor: '#2a2a2d' },
  },
  pickup: {
    about: 'A pickup truck: a cab, and an open bed behind it.', choices: { windows: 'one' }, colors: { color: '#8a2727', interiorColor: '#3a3a3e' },
    numbers: sized(5.4, 1.98, 1.8, 3.4, 0.38, 0.26, 0.26, 1.1, 1.16, 1.08, [0.4, 0.43, 0.6, 0.72], 0.94, 0.98, 0.86, { bed: 1 }),
  },
  van: {
    about: 'A van: a short nose, glass for the driver, a box behind with a band along it and a rack on its roof.', choices: { windows: 'panel', livery: 'band', top: 'rack' },
    numbers: sized(4.95, 1.96, 2, 3, 0.35, 0.24, 0.26, 1.08, 1.18, 1.18, [0.012, 0.03, 0.74, 0.86], 0.93, 0.97, 0.9),
    colors: { color: '#d8d2c2', bandColor: '#2f6e6a', trimColor: '#33363b', chromeColor: '#9da1a6', hubColor: '#b9bbb8', interiorColor: '#55504a' },
  },
  'cargo-van': {
    about: 'A tall delivery van, one hull from its wrapped nose to its doors, its windows cut out of it.', choices: { body: 'cargo', livery: 'two-tone', top: 'rack' },
    numbers: sized(6.95, 2.05, 2.65, 4.32, 0.36, 0.24, 0.25, 1.2, 1.25, 1.25, [0.01, 0.025, 0.77, 0.88], 0.89, 0.98, 0.94),
  },
  bus: {
    about: 'A city bus: a long box with a row of windows and a band under them, flat in front.', choices: { windows: 'row', livery: 'band' }, colors: { color: '#d9d6cc', bandColor: '#b3382c', interiorColor: '#3d4a5c' },
    numbers: sized(12, 2.55, 3.05, 6.1, 0.48, 0.3, 0.3, 1.3, 1.38, 1.38, [0.004, 0.012, 0.965, 0.978], 0.97, 0.98, 0.95, { noseLength: 0.2 }),
  },
};
export const carColors = {
  color: '#6f8291', bandColor: '#3d4852', trimColor: '#2b2e33', chromeColor: '#a9adb2', glassColor: '#1a232d', clearColor: '#73869b', tyreColor: '#19191c', hubColor: '#9a9ea3', whitewallColor: '#d9d4c7',
  lightColor: '#f0e9c4', tailColor: '#a8261f', signalColor: '#d98628', plateColor: '#e3dfd2', interiorColor: '#4a4a4e', seatColor: '#5a5560', signColor: '#f0e3a0', shadowColor: '#1d1d21',
  vinylColor: '#e6dfcf', sensorColor: '#c7cfd1', lensColor: '#263741', boardColor: '#f0deb1',
};
/** Paints that cars come in, for a street to share out among its cars. */
export const carPaints: readonly string[] = ['#b9bcc0', '#e6e6e3', '#1d1e21', '#676c73', '#2c4a78', '#8a2727', '#2d473a', '#c6bca3', '#4a5560', '#7d8a94'];


export const motorcycleChoices = { wheels: ['wire', 'steel', 'mag', 'whitewall', 'turbine'], livery: ['pinstripe', 'none'] } as const;
/** The motorcycles `geo:motorcycle` knows by name. */
export const motorcycleKinds: PartKinds = {
  cruiser: {
    about: 'A cruiser: a raked fork, a tank and a low seat over the engine, chrome pipes along each side.',
    numbers: { wheelbase: 1.62, wheel: 0.32, tyre: 0.13, rake: 34, seat: 0.7, bars: 0.2, steer: 0 },
  },
  chopper: {
    about: 'A chopper: its fork far out in front, its seat near the road, its bars high.', colors: { color: '#1b1c1f', bandColor: '#b3261e' },
    numbers: { wheelbase: 1.85, wheel: 0.33, tyre: 0.12, rake: 44, seat: 0.62, bars: 0.38, steer: 0 },
  },
  standard: {
    about: 'An upright motorcycle: a steep fork, a short wheelbase, low bars.', choices: { wheels: 'mag', livery: 'none' }, colors: { color: '#a8261f' },
    numbers: { wheelbase: 1.45, wheel: 0.31, tyre: 0.12, rake: 26, seat: 0.78, bars: 0.1, steer: 0 },
  },
};
export const motorcycleColors = {
  color: '#1f4f8a', bandColor: '#d2a03a', trimColor: '#232428', chromeColor: '#b9bcc0', tyreColor: '#161618', hubColor: '#a6aaaf', whitewallColor: '#d9d4c7', lightColor: '#f3ecc8',
  tailColor: '#b0241c', plateColor: '#e3dfd2', seatColor: '#2b2622',
};

/**
 * The solids of a vehicle as meshes of the scene. They are drawn with their front toward +z and their left toward
 * +x: turned here to face +x, wheels on the ground. `apart` is the colour that is given as a mesh of its own.
 */
function baked(solids: readonly (readonly [string, Solid])[], colors: Readonly<Record<string, Rgb>>, apart = '', aboard?: (mesh: Mesh, floor: number) => void): { geometry: Made; glass: Made } {
  let floor = Infinity;
  for (const [, solid] of solids) for (let i = 1; i < solid.positions.length; i += 3) floor = Math.min(floor, solid.positions[i]);
  const geometry = new Mesh(), glass = new Mesh();
  for (const [slot, solid] of solids) {
    const into = slot === apart ? glass : geometry, color = colors[slot] ?? colors.paint;
    const at = (index: number): Vec3 => [solid.positions[index * 3 + 2], solid.positions[index * 3 + 1] - floor, -solid.positions[index * 3]];
    for (let i = 0; i < solid.indices.length; i += 3) {
      const a = at(solid.indices[i]), b = at(solid.indices[i + 1]), c = at(solid.indices[i + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      into.face([a, b, c], color, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    }
  }
  aboard?.(geometry, floor);
  return { geometry: made(geometry), glass: made(glass) };
}

/** Who rides: the kinds of person that sit in a car, and how a driver holds the wheel. */
const riders = ['commuter', 'professional', 'tourist', 'shopper', 'courier', 'jogger'].filter(kind => Object.hasOwn(personKinds, kind));
const driving = { head: [0, 0, 0], shoulderL: [-52, 0, 4], shoulderR: [-52, 0, -4], elbowL: [-29, 0, 0], elbowR: [-29, 0, 0] };

/**
 * The seats of a car, the driver's first: each a side (1 is the left) and where it is along the car, as the
 * place a sitter's hips are, in the frame the car is built in (x to its left, y up, z to its front).
 */
function seats(body: Body, form: string, lift: number): Vec3[] {
  const { rearBase, rearTop, frontBase, frontTop } = body.cabin!, belt = body.beltM! + lift, open = form === 'open';
  const floor = Math.max(0.06, body.clearanceM + lift);
  const front = open ? rearBase + (frontBase - rearBase) * 0.45 + 0.045 / body.lengthM : frontTop - Math.min(0.09, (frontTop - rearTop) * 0.21);
  const rear = rearTop + Math.min(0.06, (frontTop - rearTop) * 0.2), y = open ? floor + (belt - floor) * 0.39 + 0.17 : belt - 0.24;
  // Behind a van's panels and over a pickup's bed there are no seats.
  const rows = open || form === 'cargo' || body.bed || body.windows === 'panel' ? [front] : [front, rear];
  return rows.flatMap(row => [1, -1].map((side): Vec3 => [side * body.widthM * 0.225, y, (row - 0.5) * body.lengthM]));
}

/**
 * `geo:car`: a vehicle of a kind, standing on the ground about the origin, its front toward +x. `glass` is its
 * windows when they are asked to be `clear`, for a scene to draw so that the seats show through.
 */
export function carParts(props: Props, node: string): { geometry: Made; glass: Made } {
  const { read, tone, pick, invalid } = setUp(props, node, carKinds, carColors);
  const form = pick('body', carChoices.body), clear = pick('glass', carChoices.glass) === 'clear';
  const length = read('length', 1.5, 30), wheelbase = read('wheelbase', 0.6, 20), wheel = read('wheel', 0.15, 1);
  if (wheelbase + 2 * wheel > length) return invalid('wheelbase and two wheels must fit in length');
  const cabin = { rearBase: read('cabinBack', 0, 0.9), rearTop: read('roofBack', 0, 0.95), frontTop: read('roofFront', 0.05, 1), frontBase: read('cabinFront', 0.1, 1) };
  if (!(cabin.rearBase <= cabin.rearTop && cabin.rearTop < cabin.frontTop && cabin.frontTop <= cabin.frontBase)) return invalid('cabinBack, roofBack, roofFront and cabinFront must rise in that order');
  const rim = read('rim', 0, 1), nose = read('noseLength', 0, 3), windows = pick('windows', carChoices.windows);
  const body: Body = {
    kind: 'car', lengthM: length, widthM: read('width', 1, 4), heightM: read('height', 0.8, 5), wheelbaseM: wheelbase, wheelRadiusM: wheel, wheelWidthM: read('tyre', 0.05, 0.8), clearanceM: read('clearance', 0.05, 1),
    hoodM: read('hood', 0.3, 4), beltM: read('belt', 0.3, 4), deckM: read('deck', 0.3, 4), noseTaper: read('nose', 0.5, 1), tailTaper: read('tail', 0.5, 1), roofInset: read('roof', 0.5, 1),
    rearWheelScale: read('rearWheel', 0.6, 1.6), ...(rim > 0 && { rimRadiusM: rim }), ...(nose > 0 && { noseM: nose }), bed: read('bed', 0, 1) >= 0.5,
    windows: form === 'open' ? 'open' : form === 'cargo' ? 'cargo' : windows,
    // A fastback's roof: where it starts, a point on its way up and where it meets the windscreen.
    cabin: form === 'fastback' ? { ...cabin, fastback: [[cabin.rearTop, 0.59, 0.88], [cabin.rearTop + (cabin.frontTop - cabin.rearTop) * 0.4574, 0.92, 0.99], [cabin.frontTop, 1, 1]] } : cabin,
    ...(form === 'fastback' && { fascia: 'ev-fastback' }),
  };
  if (!(body.beltM < body.heightM)) return invalid('belt must be less than height');
  const livery = pick('livery', carChoices.livery), top = pick('top', carChoices.top), sensors = form === 'open' ? 'none' : pick('sensors', carChoices.sensors);
  const spec: Spec = {
    body, wheels: pick('wheels', carChoices.wheels), livery: liveries[livery] ?? livery, roof: tops[top] ?? top, spoiler: pick('spoiler', carChoices.spoiler), sensors: rigs[sensors] ?? sensors,
    hoodScoop: read('scoop', 0, 1) >= 0.5, rideHeightM: read('ride', -0.3, 0.6), steerDeg: read('steer', -40, 40), surfboard: read('board', 0, 1) >= 0.5,
  };
  // Behind tinted glass nothing shows: a closed car is drawn without its seats.
  const unseen = !clear && form !== 'open' ? ['interior', 'seat', 'seatLight', 'cabinLight'] : [];
  const count = Math.floor(read('people', 0, 4)), seed = read('seed', 0, 1e9);
  const solids: [string, Solid][] = [];
  buildCar((slot, solid) => { if (solid.indices.length && !unseen.includes(slot)) solids.push([slot, solid]); }, spec);

  const paint = tone('color'), seat = tone('seatColor'), band = tone('bandColor'), light = tone('lightColor');
  return baked(solids, {
    paint, paintShade: shade(paint, 0.68), accent: band, trim: tone('trimColor'), chrome: tone('chromeColor'), glass: tone(clear ? 'clearColor' : 'glassColor'), tire: tone('tyreColor'), hub: tone('hubColor'),
    whitewall: tone('whitewallColor'), light, tail: tone('tailColor'), signal: tone('signalColor'), plate: tone('plateColor'), interior: tone('interiorColor'), seat, seatLight: shade(seat, 1.25),
    cabinLight: light, sign: tone('signColor'), shadow: tone('shadowColor'), vinyl: tone('vinylColor'), sensorShell: tone('sensorColor'), sensorLens: tone('lensColor'), board: tone('boardColor'), stringer: band,
  }, clear ? 'glass' : '', (mesh, ground) => {
    // People sit where they can be seen: in an open car, or behind clear glass. The driver is the first aboard.
    if (!count || (!clear && form !== 'open')) return;
    const top = body.heightM + spec.rideHeightM - 0.035, low = ground + 0.025, open = form === 'open';
    seats(body, form, spec.rideHeightM).slice(0, count).forEach(([x, y, z], seat) => {
      const kind = riders[Math.floor(chance(seat, 7, seed) * riders.length)], height = Number(personKinds[kind].numbers?.height ?? 1.75);
      const person = personMesh({ kind, pose: 'sit', bag: 'none', carries: 'none', ...(seat === 0 && sensors === 'none' && { turns: driving }) }, node);
      let tall = 0;
      for (let i = 1; i < person.positions.length; i += 3) tall = Math.max(tall, person.positions[i]);
      // A tall sitter is made shorter to clear the roof, and nobody sits through the floor.
      const scale = open ? 1 : Math.min(1, (top - low) / tall), base = Math.max(low, Math.min(y - hipHeight(height) * scale, open ? Infinity : top - tall * scale));
      const from = mesh.positions.length, pan = body.clearanceM + spec.rideHeightM + 0.05;
      mesh.place({ ...person, glass: [] }, [z, base - ground, -x], [0, 0, -1], [0, scale, 0], [1, 0, 0]);
      // A sitter made shorter has its normals turned to suit, and made a unit long again.
      for (let i = from; i < mesh.normals.length; i += 3) {
        const nx = mesh.normals[i], ny = mesh.normals[i + 1] / (scale * scale), nz = mesh.normals[i + 2], long = Math.hypot(nx, ny, nz) || 1;
        mesh.normals[i] = nx / long; mesh.normals[i + 1] = ny / long; mesh.normals[i + 2] = nz / long;
      }
      // Feet rest on the floor of the car, not under it.
      for (let i = from + 1; i < mesh.positions.length; i += 3) mesh.positions[i] = Math.max(mesh.positions[i], pan);
    });
  });
}

/** `geo:motorcycle`: a motorcycle of a kind, standing on its wheels about the origin, its front toward +x. */
export function motorcycleMesh(props: Props, node: string): Made {
  const { read, tone, pick, invalid } = setUp(props, node, motorcycleKinds, motorcycleColors);
  const wheelbase = read('wheelbase', 1, 2.6), wheel = read('wheel', 0.2, 0.5), seat = read('seat', 0.4, 1.2);
  if (seat < wheel + 0.2) return invalid('seat must be at least 0.2 above wheel');
  const body: Body = { kind: 'bike', lengthM: wheelbase + 2 * wheel, widthM: 0.82, heightM: 1.2, wheelbaseM: wheelbase, wheelRadiusM: wheel, wheelWidthM: read('tyre', 0.05, 0.4), clearanceM: 0.16,
    rakeDeg: read('rake', 15, 50), seatM: seat, barRiseM: read('bars', 0, 0.6) };
  const spec: Spec = { body, wheels: pick('wheels', motorcycleChoices.wheels), livery: pick('livery', motorcycleChoices.livery), roof: 'none', spoiler: 'none', sensors: 'none', hoodScoop: false, rideHeightM: 0, steerDeg: read('steer', -40, 40), surfboard: false };
  const solids: [string, Solid][] = [];
  buildBike((slot, solid) => { if (solid.indices.length) solids.push([slot, solid]); }, spec);
  return baked(solids, {
    paint: tone('color'), accent: tone('bandColor'), trim: tone('trimColor'), chrome: tone('chromeColor'), tire: tone('tyreColor'), hub: tone('hubColor'), whitewall: tone('whitewallColor'),
    light: tone('lightColor'), tail: tone('tailColor'), plate: tone('plateColor'), interior: tone('seatColor'),
  }).geometry;
}
