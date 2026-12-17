import { type Part, type Props } from '@vim3d/kit';

import { bridgeBuilt, bridgeChoices, bridgeColors, bridgeKinds } from './bridge.js';
import { viaductBuilt, viaductChoices, viaductColors, viaductKinds } from './viaduct.js';

/** What each number of a structure is, by the node's type and the number's name. Lengths are in scene units. */
export const structureNotes: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'geo:bridge': {
    span: 'The main span, from tower to tower.', side: 'Each side span, from a tower to the end of the bridge. 0: none.',
    width: 'The deck from edge to edge: its lanes and its walkways.', height: 'From the water, at y = 0, to the top of the deck.',
    tower: 'How far the towers rise above the deck.', clear: 'How far above the deck the cables hang at the middle of the main span.',
    lanes: 'Lanes of road each way. 0: no road, and the whole deck is walkway.', lane: 'How wide a lane is.', walk: 'How wide each walkway is, at the least: the walkways take what the road leaves.',
    depth: 'How deep the deck is, or its truss.', leg: 'How wide a leg of a tower is at its foot.', tiers: 'How many tiers a leg rises in, each a little narrower.',
    crossbars: 'How many bars join the two legs of a tower above the deck.', cable: 'How thick a main cable is.', hanger: 'How thick a hanger is.',
    hangers: 'How far apart the hangers are along the deck.', far: 'From further off than this, the hangers, the posts of the railings and the lines on the road are not drawn. 0: everything, always.',
  },
  'geo:viaduct': {
    length: 'From end to end.', width: 'The deck from edge to edge.', height: 'From the ground, at y = 0, to the top of the deck.',
    piers: 'How far apart its piers are, about: they are set evenly along it.', pier: 'How thick a pier is along the viaduct.', depth: 'How deep the deck is.',
    lanes: 'Lanes of road each way. 0: none.', lane: 'How wide a lane is.', tracks: 'Railway tracks. 0: none. With no lanes and no tracks it carries a path.',
    far: 'From further off than this, sleepers, posts, lines and footings are not drawn. 0: everything, always.',
  },
};

/** All of it, or from `far` off only what is seen from there. */
const drawn = (built: { full: unknown; plain: unknown; far: number }): unknown =>
  (built.far > 0 ? { kind: 'lod', levels: [{ distance: 0, geometry: built.full }, { distance: built.far, geometry: built.plain }] } : built.full);

/** The structures, as nodes. The nodes and the catalogue are both made from these. */
export const structureParts: readonly Part[] = [
  {
    type: 'geo:bridge', group: 'bridges',
    about: 'A suspension bridge along x, the middle of its main span at the origin, the water at y = 0 and the top of its deck at `height`.',
    kinds: bridgeKinds, choices: bridgeChoices, colors: bridgeColors,
    gives: { lamps: 'A place at the top of each leg of each tower, for a light.' },
    make: (props: Props, node: string) => {
      const built = bridgeBuilt(props, node);
      return { geometry: drawn(built), lamps: built.lamps };
    },
  },
  {
    type: 'geo:viaduct', group: 'viaducts',
    about: 'A viaduct along x, centred on the origin, the ground at y = 0 and the top of its deck at `height`.',
    kinds: viaductKinds, choices: viaductChoices, colors: viaductColors,
    make: (props: Props, node: string) => ({ geometry: drawn(viaductBuilt(props, node)) }),
  },
];
