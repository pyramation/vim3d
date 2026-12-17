import { type Part, type Props } from '@vim3d/kit';

import { joints } from './figure.js';
import { personChoices, personColors, personKinds, personMesh } from './person.js';

/** What each number of a person is, by the node's type and the number's name. Lengths are in scene units. */
export const personNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:person': {
    height: 'From the ground to the top of the head, standing straight.', shoulders: 'How wide the shoulders, waist and hips are: 1 is as wide as most.',
    depth: 'How deep the chest is, from front to back, likewise.', limbs: 'How thick the arms and legs are, likewise.', head: 'How large the head is for the body, likewise.',
    travel: 'How far it has walked, in scene units. It turns the legs and arms through their stride and, with a `path`, moves it along. An expression can drive it: `expr /geo/walker/travel "$T * 1.3"`.',
    stride: 'How far it goes in two steps, a left and a right.', wander: 'With no `path`, how far from where it stands it wanders: it walks to five places within that reach and back.',
    seed: 'Which places it wanders to.',
  },
};

/** The people, as nodes. The nodes and the catalogue are both made from these. */
export const personParts: readonly Part[] = [
  {
    type: 'geo:person', group: 'people', about: 'A person, standing on the ground about the origin and facing +z, with the left hand toward +x.',
    kinds: personKinds, choices: personChoices, colors: personColors,
    driven: ['travel'],
    lists: { turns: `An object of joints, each with its turns about x, y and z in degrees, laid over the pose. The joints are ${joints.map(joint => '`' + joint + '`').join(', ')}.`, path: 'A list of `[x, z]` points to walk along, there and back: `travel` says how far it has gone. It faces the way it is going.' },
    make: (props: Props, node: string) => ({ geometry: personMesh(props, node) }),
  },
];
