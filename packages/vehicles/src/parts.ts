import { type Part, type Props } from '@vim3d/kit';

import { carChoices, carColors, carKinds, carParts, motorcycleChoices, motorcycleColors, motorcycleKinds, motorcycleMesh } from './cars.js';
import { tramColors, tramKinds, tramMesh } from './trams.js';

/** What each number of a vehicle is, by the node's type and the number's name. Lengths are in scene units. */
export const vehicleNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:car': {
    length: 'From bumper to bumper.', width: 'Across, without its mirrors.', height: 'To its roof.', wheelbase: 'From the front axle to the back one.', wheel: 'The radius of a wheel.',
    tyre: 'The width of a wheel.', clearance: 'How far its floor is above the road.', hood: 'The height of the bonnet.', belt: 'The height of the line where the body ends and the glass begins.',
    deck: 'The height of the boot, or of the floor of a pickup\'s bed.', cabinBack: 'Where the cabin begins, as a share of the length from the back bumper.',
    roofBack: 'Where the roof begins, likewise: the back window leans from `cabinBack` to here.', roofFront: 'Where the roof ends: the windscreen leans from here to `cabinFront`.',
    cabinFront: 'Where the cabin ends, at the foot of the windscreen.', nose: 'How wide the front is, as a share of the width: less than 1 and the body narrows to its nose.',
    tail: 'How wide the back is, likewise.', roof: 'How wide the roof is, as a share of the width at the belt.', ride: 'Raises the body on its wheels, or with less than 0 lowers it.',
    steer: 'How far the front wheels are turned, in degrees: to the left with more than 0.', scoop: 'From 0.5, a scoop on the bonnet.', rearWheel: 'How much larger the back wheels are than the front.',
    rim: 'The radius of the rim of a wheel. 0: as its `wheels` have it.', noseLength: 'How long the nose is ahead of the bonnet. 0: 6% of the length; a bus has a short one for a flat front.',
    bed: 'From 0.5, the deck behind the cabin is an open bed.', board: 'From 0.5, an open car carries a surfboard in its other seat.',
    people: 'How many people are aboard, the driver first: up to 4, or 2 in an open car, a van or a pickup. They show in an open car, or with `glass clear`.', seed: 'Who they are: another number, other people.',
  },
  'geo:motorcycle': {
    wheelbase: 'From the front axle to the back one.', wheel: 'The radius of a wheel.', tyre: 'The width of a wheel.', rake: 'How far its fork leans back, in degrees.', seat: 'The height of its seat.',
    bars: 'How far its handlebars rise above the head of the fork.', steer: 'How far the front wheel is turned, in degrees: to the left with more than 0.',
  },
  'geo:tram': {
    length: 'From end to end.', width: 'Across.', height: 'To the top of its roof.', floor: 'How high its floor is above the rails.',
    open: 'The share of its length, at the front, that has no walls: posts, benches that face the street, and a board to stand on.', windows: 'How many windows each side of its closed part has.',
    clerestory: 'From 0.5, a raised strip with small windows along its roof.', pole: 'What reaches the wire: 0 nothing, 1 a pole that trails behind, 2 an arm that folds.', taper: 'How far from each end it begins to narrow: a rounded end. 0: square.',
  },
};

const solid = (mesh: (props: Props, node: string) => unknown) => (props: Props, node: string) => ({ geometry: mesh(props, node) });

/** The vehicles, as nodes. The nodes and the catalogue are both made from these. */
export const vehicleParts: readonly Part[] = [
  {
    type: 'geo:car', group: 'road', about: 'A vehicle, standing on the road with its front toward +x: a car, a van or a bus. A street parks them along its curbs and drives them in its lanes.', kinds: carKinds, choices: carChoices, colors: carColors,
    gives: { glass: 'With `glass clear`: its windows, as a mesh of their own, for a scene to draw so that the seats show through.' }, make: carParts,
  },
  {
    type: 'geo:motorcycle', group: 'road', about: 'A motorcycle, standing on its wheels with its front toward +x. A street parks one in a space now and then.',
    kinds: motorcycleKinds, choices: motorcycleChoices, colors: motorcycleColors, make: solid(motorcycleMesh),
  },
  {
    type: 'geo:tram', group: 'rails', about: 'A car that runs on rails in the street, its front toward +x. A street runs them in its lanes that have `tracks` or a `cable`.', kinds: tramKinds, colors: tramColors,
    words: { text: '' }, make: solid(tramMesh),
  },
];
