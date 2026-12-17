import { chance, type Made, made, Mesh, type PartKinds, type Props, type Rgb, type Vec3 } from '@vim3d/kit';

import { type Figure, figureSolids, joints, type Pose } from './figure.js';
import { poses } from './poses.js';
import { setUp } from './set-up.js';

/** What a person is drawn in, by name, where the kind has none of its own. */
export const personColors: Readonly<Record<string, string>> = {
  skinColor: '#d49d79', hairColor: '#221b18', hatColor: '#9e3e2c', color: '#3c4854', shirtColor: '#d6cfc0', pantsColor: '#28303b', shoeColor: '#cfc8ba', soleColor: '#1f2126',
  accentColor: '#c9933c', bagColor: '#4b5944', carriedColor: '#e3dcd0', carriedAccentColor: '#825838', metalColor: '#7f878f', eyeColor: '#1c1d22', gripColor: '#202227',
};

/** The words a person takes from a few: the first of each is the one it has unless its kind or the scene says. */
export const personChoices = {
  pose: Object.keys(poses),
  outerwear: ['hoodie', 'jacket', 'puffer', 'coat', 'tee'],
  hair: ['short', 'long', 'ponytail', 'afro', 'buzz', 'bob'],
  hat: ['none', 'beanie', 'cap', 'cap-backwards', 'bucket', 'helmet'],
  bag: ['none', 'daypack', 'courier', 'messenger'],
  carries: ['none', 'cup', 'tote', 'board', 'riding'],
  glasses: ['none', 'sunglasses'],
} as const;

/** How a person moves: nowhere, unless a scene says how far it has gone. */
const still = { travel: 0, stride: 1.4, wander: 0, seed: 0 };
const average = { height: 1.78, shoulders: 1.04, depth: 0.98, limbs: 1, head: 1, ...still };
const slim = { height: 1.75, shoulders: 0.92, depth: 0.88, limbs: 0.9, head: 1, ...still };

/** The kinds of person: each a build, a set of clothes, a pose and a palette. Any of them can be changed by name. */
export const personKinds: PartKinds = {
  commuter: {
    about: 'On the way to work in a hoodie and a beanie, a daypack on the back and a cup of coffee in hand.', numbers: average,
    choices: { pose: 'stroll', outerwear: 'hoodie', hair: 'short', hat: 'beanie', bag: 'daypack', carries: 'cup' },
  },
  skater: {
    about: 'Slim, in a jacket with a cap on backwards, carrying a skateboard under one arm.', numbers: slim,
    choices: { pose: 'carry-board', outerwear: 'jacket', hair: 'short', hat: 'cap-backwards', carries: 'board' },
    colors: {
      skinColor: '#be8058', hairColor: '#1a1514', hatColor: '#9c2b27', color: '#c48629', shirtColor: '#e3ddd0', pantsColor: '#2d3138', shoeColor: '#202227', soleColor: '#dcd5c7',
      accentColor: '#23364f', bagColor: '#262930', carriedColor: '#b5392e', carriedAccentColor: '#d9b54c', metalColor: '#8e969e',
    },
  },
  professional: {
    about: 'Tall, walking in a long coat and sunglasses, a messenger bag across the body and a cup in hand.', numbers: { height: 1.9, shoulders: 1.06, depth: 0.95, limbs: 0.98, head: 0.96, ...still },
    choices: { pose: 'walk', outerwear: 'coat', hair: 'bob', bag: 'messenger', carries: 'cup', glasses: 'sunglasses' },
    colors: {
      skinColor: '#7a4b32', hairColor: '#151214', hatColor: '#262a30', color: '#3a3532', shirtColor: '#26453e', pantsColor: '#232224', shoeColor: '#382319', soleColor: '#181615',
      accentColor: '#8c623d', bagColor: '#5c3a24', carriedColor: '#e4dfd5', carriedAccentColor: '#285e49', metalColor: '#8a9096',
    },
  },
  tourist: {
    about: 'Short, in a puffer jacket and a bucket hat, hair in a ponytail and a daypack, out for a look round.', numbers: { height: 1.66, shoulders: 0.96, depth: 0.95, limbs: 0.96, head: 1.02, ...still },
    choices: { pose: 'swagger', outerwear: 'puffer', hair: 'ponytail', hat: 'bucket', bag: 'daypack' },
    colors: {
      skinColor: '#deb090', hairColor: '#4a2c1c', hatColor: '#276360', color: '#c25132', shirtColor: '#dcd4c4', pantsColor: '#46503d', shoeColor: '#dad4c9', soleColor: '#9e4c32',
      accentColor: '#d9ad42', bagColor: '#2c486e', carriedColor: '#dcd3c4', carriedAccentColor: '#2c486e', metalColor: '#848d94',
    },
  },
  shopper: {
    about: 'Broad, standing in a denim jacket and a beanie with long hair, a tote bag in one hand.', numbers: { height: 1.84, shoulders: 1.18, depth: 1.1, limbs: 1.1, head: 0.98, ...still },
    choices: { pose: 'idle', outerwear: 'jacket', hair: 'long', hat: 'beanie', carries: 'tote' },
    colors: {
      skinColor: '#a66d4a', hairColor: '#301d14', hatColor: '#8c3d28', color: '#3b5678', shirtColor: '#9e462d', pantsColor: '#948062', shoeColor: '#472d1f', soleColor: '#221c18',
      accentColor: '#c4a266', bagColor: '#664c35', carriedColor: '#d1c5ae', carriedAccentColor: '#344c66', metalColor: '#868d94',
    },
  },
  courier: {
    about: 'In a hoodie, a cap and sunglasses with a courier bag slung over one shoulder, looking up for a house number.', numbers: average,
    choices: { pose: 'look-up', outerwear: 'hoodie', hair: 'buzz', hat: 'cap', bag: 'courier', glasses: 'sunglasses' },
    colors: {
      skinColor: '#e0b597', hairColor: '#38291e', hatColor: '#282d35', color: '#4c6e50', shirtColor: '#23292f', pantsColor: '#272c33', shoeColor: '#24282e', soleColor: '#c26b27',
      accentColor: '#c76c26', bagColor: '#bf5b24', carriedColor: '#dcd5c7', carriedAccentColor: '#4c6e50', metalColor: '#8d969e',
    },
  },
  jogger: {
    about: 'Slim, running in a short-sleeved shirt with hair tied back, in mid stride.', numbers: { ...slim, stride: 2.4 },
    choices: { pose: 'jog', outerwear: 'tee', hair: 'ponytail' },
    colors: {
      skinColor: '#c98f6b', hairColor: '#5a3a22', color: '#d8553a', shirtColor: '#d8553a', pantsColor: '#22262d', shoeColor: '#e8e4da', soleColor: '#3fa7a0', accentColor: '#3fa7a0',
    },
  },
  child: {
    about: 'A child of about eight, small with a larger head, in a short-sleeved shirt and a cap with a daypack, waving.', numbers: { height: 1.28, shoulders: 0.94, depth: 1, limbs: 1.02, head: 1.24, ...still },
    choices: { pose: 'wave', outerwear: 'tee', hair: 'short', hat: 'cap', bag: 'daypack' },
    colors: {
      skinColor: '#e2b594', hairColor: '#6b4a2b', hatColor: '#2f6fb0', color: '#e3b23c', shirtColor: '#e3b23c', pantsColor: '#3d5a80', shoeColor: '#d94f3d', soleColor: '#f0ece2',
      accentColor: '#f0ece2', bagColor: '#c8453a',
    },
  },
};

/** The slots a figure is built in, and the colour each is drawn in. */
const slots: Readonly<Record<string, string>> = {
  face: 'skinColor', skin: 'skinColor', hair: 'hairColor', hat: 'hatColor', outerwear: 'color', shirt: 'shirtColor', pants: 'pantsColor', shoes: 'shoeColor', sole: 'soleColor',
  accent: 'accentColor', pack: 'bagColor', accessory: 'carriedColor', accessoryAccent: 'carriedAccentColor', metal: 'metalColor', eye: 'eyeColor', grip: 'gripColor',
};
const carried: Readonly<Record<string, string>> = { cup: 'coffee-cup', board: 'skateboard-carry', riding: 'skateboard-ride' };

/**
 * `geo:person`: a person of a kind, standing on the ground about the origin, facing +z. `turns` lays turns of its
 * own over the pose: `{"head": [0, 40, 0]}` turns the head to its left.
 */
/** The poses that walk, and how: how far the arms and the legs swing, how far a knee lifts, and how bent the knees stay, in degrees. */
export const gaits: Readonly<Record<string, readonly [number, number, number, number]>> = {
  walk: [22, 22, 16, 8], stroll: [14, 16, 12, 6], swagger: [18, 18, 12, 6], jog: [38, 34, 52, 22], 'carry-board': [0, 20, 16, 8],
};

export function personMesh(props: Props, node: string): Made {
  const { read, tone, pick, invalid } = setUp(props, node, personKinds, personColors);
  const pose: Record<string, readonly number[]> = { ...poses[pick('pose', personChoices.pose)] };
  // Walking: how far it has gone turns the legs and arms through a stride, and takes it along its path.
  const travel = read('travel', -1e7, 1e7), stride = read('stride', 0.2, 8), wander = read('wander', 0, 500), seed = read('seed', 0, 1e9), name = pick('pose', personChoices.pose);
  let path: [number, number][] | undefined;
  if (props.path !== undefined) {
    const given = props.path;
    if (!Array.isArray(given) || given.length < 2 || !given.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) return invalid('path must be a list of at least two [x, z] points');
    path = given as [number, number][];
  } else if (wander > 0) {
    // With nowhere to go it wanders: from where it stands to five places within reach, and back.
    path = [[0, 0], ...Array.from({ length: 5 }, (_, i): [number, number] => {
      const angle = chance(i, 1, seed) * Math.PI * 2, far = Math.sqrt(chance(i, 2, seed)) * wander;
      return [Math.sin(angle) * far, Math.cos(angle) * far];
    })];
  }
  const gait = gaits[name];
  if (gait && (travel !== 0 || path)) {
    const swing = Math.cos(travel / stride * Math.PI * 2), [arm, leg, knee, bend] = gait;
    Object.assign(pose, {
      shoulderL: [-arm * swing, pose.shoulderL?.[1] ?? 0, pose.shoulderL?.[2] ?? 8], shoulderR: [arm * swing, pose.shoulderR?.[1] ?? 0, pose.shoulderR?.[2] ?? -8],
      hipL: [leg * swing, 0, 2], hipR: [-leg * swing, 0, -2], kneeL: [bend + knee * Math.max(0, swing), 0, 0], kneeR: [bend + knee * Math.max(0, -swing), 0, 0],
    });
  }
  if (props.turns !== undefined) {
    const turns = props.turns;
    if (typeof turns !== 'object' || turns === null || Array.isArray(turns)) return invalid('turns must be an object of joints, each with its turns about x, y and z');
    for (const [joint, turn] of Object.entries(turns as Record<string, unknown>)) {
      if (!(joints as readonly string[]).includes(joint)) return invalid(`turns has no joint ${joint}: there are ${joints.join(', ')}`);
      if (!Array.isArray(turn) || turn.length !== 3 || !turn.every(angle => typeof angle === 'number' && Math.abs(angle) <= 360)) return invalid(`turns.${joint} must be three numbers of degrees`);
      pose[joint] = turn as number[];
    }
  }
  const carries = pick('carries', personChoices.carries);
  const figure: Figure = {
    build: { heightM: read('height', 0.8, 2.6), shoulderScale: read('shoulders', 0.6, 1.6), torsoDepthScale: read('depth', 0.6, 1.6), limbScale: read('limbs', 0.6, 1.6), headScale: read('head', 0.6, 1.6) },
    pose: pose as Pose, outerwear: pick('outerwear', personChoices.outerwear), hair: pick('hair', personChoices.hair), hat: pick('hat', personChoices.hat),
    backpack: pick('bag', personChoices.bag), accessory: carried[carries] ?? carries, sunglasses: pick('glasses', personChoices.glasses) === 'sunglasses',
  };
  const colors: Record<string, Rgb> = {};
  for (const [slot, name] of Object.entries(slots)) colors[slot] = tone(name);
  // The mouth is the skin, darker and redder.
  colors.lip = [colors.skin[0] * 0.74, colors.skin[1] * 0.5, colors.skin[2] * 0.5];
  // Where it is on its path, and which way it faces: there and back again, turning at each end.
  let x0 = 0, z0 = 0, cos = 1, sin = 0;
  if (path) {
    const legs = path.slice(1).map(([x, z], i) => ({ x: path![i][0], z: path![i][1], dx: x - path![i][0], dz: z - path![i][1], long: Math.hypot(x - path![i][0], z - path![i][1]) })).filter(leg => leg.long > 0);
    const whole = legs.reduce((sum, leg) => sum + leg.long, 0);
    if (!whole) return invalid('path must go somewhere: its points are all one place');
    const round = ((travel % (2 * whole)) + 2 * whole) % (2 * whole), back = round >= whole;
    let along = back ? 2 * whole - round : round, leg = legs[0];
    for (const one of legs) { leg = one; if (along <= one.long) break; along -= one.long; }
    const share = Math.min(1, along / leg.long), heading = Math.atan2(leg.dx, leg.dz) + (back ? Math.PI : 0);
    x0 = leg.x + leg.dx * share; z0 = leg.z + leg.dz * share; cos = Math.cos(heading); sin = Math.sin(heading);
  }
  const mesh = new Mesh();
  for (const [slot, solid] of figureSolids(figure)) {
    const at = (index: number): Vec3 => {
      const x = solid.positions[index * 3], z = solid.positions[index * 3 + 2];
      return [x0 + x * cos + z * sin, solid.positions[index * 3 + 1], z0 - x * sin + z * cos];
    };
    for (let i = 0; i < solid.indices.length; i += 3) {
      const a = at(solid.indices[i]), b = at(solid.indices[i + 1]), c = at(solid.indices[i + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      mesh.face([a, b, c], colors[slot] ?? colors.outerwear, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    }
  }
  // In a stride the feet leave the height they stand at: the lower one is set back on the ground, so the body rises and falls as it goes.
  if (gait && (travel !== 0 || path)) {
    let low = Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) low = Math.min(low, mesh.positions[i]);
    for (let i = 1; i < mesh.positions.length; i += 3) mesh.positions[i] -= low;
  }
  return made(mesh);
}
