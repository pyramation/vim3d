import { type Mesh, type Part, type PartMesh, type Props } from '@vim3d/kit';

import {
  fountain, fountainChoices, fountainColors, fountainKinds, monument, monumentChoices, monumentColors, monumentKinds, playground, playgroundChoices, playgroundColors, playgroundKinds,
  plaza, plazaChoices, plazaColors, plazaKinds, steps, stepsChoices, stepsColors, stepsKinds,
} from './grounds.js';
import { climber, climberChoices, climberColors, climberKinds, slide, slideColors, slideKinds, swingChoices, swingColors, swingKinds, swings } from './play.js';

/** What each number of a part is, by the node's type and the number's name. Lengths are in scene units. */
export const parkNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:swings': { seats: 'How many swings hang from it.', height: 'How high the beam is.', bay: 'How much of the beam each swing has.', swing: 'How far the seats have swung, in degrees forward of straight down. An expression drives it: `expr /geo/swings/swing "sin($T * 2.4) * 30"`.' },
  'geo:climber': { radius: 'How far it reaches from its middle.', height: 'How high it is.', bars: 'How many bars, ropes or rungs go round it.', rings: 'How many rings of bars or rope it has between the ground and the top.' },
  'geo:slide': { height: 'How high its platform is.', length: 'How far the chute reaches from the platform, toward +x.', width: 'How wide the chute is.', bumps: 'How many rises the chute has on the way down.' },
  'geo:playground': {
    width: 'From side to side, along x.', depth: 'From back to front, along z. The gate is in the front.', swings: 'How many sets of swings.', slides: 'How many slides.', climbers: 'How many things to climb.',
    pods: 'How many stepping pods are scattered along the front.', fence: 'How high the fence round it is. 0: none.', gate: 'How wide the gate is.', seed: 'Another order and another setting out of what is in it.',
  },
  'geo:fountain': {
    radius: 'From the middle to the outside of the rim; for a square pool, half its side.', rim: 'How high the rim is.', wall: 'How thick the rim is.',
    tiers: 'How many bowls stand on a stem in the middle. 0: none.', jets: 'How many jets of water rise from it.', spray: 'How high the jets rise. 0: still water.',
  },
  'geo:monument': {
    height: 'From the ground to its top.', base: 'How high the block it stands on is.', width: 'How wide the base is.', steps: 'How many steps go round the base.',
    figure: 'How tall the figure is. 0: none.',
  },
  'geo:steps': { width: 'From side to side.', rise: 'How far up they go.', steps: 'How many there are. 1: a ramp.', tread: 'How deep each is, from front to back; for a ramp, its length.' },
  'geo:plaza': {
    width: 'From side to side, along x.', depth: 'From back to front, along z.', panel: 'How large a panel of its paving is, about: they are fitted evenly.', band: 'How wide the band between panels is.',
    border: 'How wide the border round it is.', raised: 'How far above the ground it is. Raised, it has steps down across its front.', seed: 'Another shading of its panels.',
  },
};

const whole = (parts: readonly PartMesh[]): PartMesh => parts.reduce((all, part) => ({ ...all, positions: [...all.positions, ...part.positions], normals: [...all.normals, ...part.normals], colors: [...all.colors, ...part.colors], indices: [...all.indices, ...part.indices.map(index => index + all.positions.length / 3)] }));
const mesh = (part: PartMesh): Omit<PartMesh, 'glass'> => ({ primitive: 'mesh', positions: part.positions, indices: part.indices, normals: part.normals, colors: part.colors });

/** The parks, as nodes. The nodes and the catalogue are both made from these. */
export const parkParts: readonly Part[] = [
  {
    type: 'geo:playground', group: 'play', about: 'A playground on the ground about the origin, its gate in the middle of its front, toward +z. What stands in it is each one of the nodes below.',
    kinds: playgroundKinds, choices: playgroundChoices, colors: playgroundColors, make: (props: Props, node: string) => ({ geometry: mesh(playground(props, node)) }),
  },
  {
    type: 'geo:swings', group: 'play', about: 'Swings, the beam along x and the seats swinging toward +z.',
    kinds: swingKinds, choices: swingChoices, colors: swingColors, driven: ['swing'], make: (props: Props, node: string) => ({ geometry: mesh(swings(props, node)) }),
  },
  {
    type: 'geo:slide', group: 'play', about: 'A slide: its platform at the origin and its chute down toward +x.',
    kinds: slideKinds, colors: slideColors, make: (props: Props, node: string) => ({ geometry: mesh(slide(props, node)) }),
  },
  {
    type: 'geo:climber', group: 'play', about: 'Something to climb, standing about the origin.',
    kinds: climberKinds, choices: climberChoices, colors: climberColors, make: (props: Props, node: string) => ({ geometry: mesh(climber(props, node)) }),
  },
  {
    type: 'geo:fountain', group: 'squares', about: 'A fountain about the origin.',
    kinds: fountainKinds, choices: fountainChoices, colors: fountainColors,
    gives: { stone: 'Its stone alone.', water: 'Its water alone: the pool, what lies in the bowls and what rises and falls. Draw `stone` and `water` as two objects to give the water a look of its own.' },
    make: (props: Props, node: string) => {
      const built = fountain(props, node);
      return { geometry: mesh(whole([built.stone, built.water])), stone: mesh(built.stone), water: mesh(built.water) };
    },
  },
  {
    type: 'geo:monument', group: 'squares', about: 'A monument about the origin. Its figure faces +z.',
    kinds: monumentKinds, choices: monumentChoices, colors: monumentColors, make: (props: Props, node: string) => ({ geometry: mesh(monument(props, node)) }),
  },
  {
    type: 'geo:steps', group: 'squares', about: 'Steps, their foot along x at the origin, climbing toward -z.',
    kinds: stepsKinds, choices: stepsChoices, colors: stepsColors, make: (props: Props, node: string) => ({ geometry: mesh(steps(props, node)) }),
  },
  {
    type: 'geo:plaza', group: 'squares', about: 'A paved place on the ground about the origin.',
    kinds: plazaKinds, choices: plazaChoices, colors: plazaColors, make: (props: Props, node: string) => ({ geometry: mesh(plaza(props, node)) }),
  },
];

export type { Mesh };
