/**
 * The building kinds: each a set of rules, the numbers they read, and the parts and colours that finish them.
 *
 * A number is fixed (`3`) or a range (`[2.9, 3.3]`) the seed picks from. `palettes` are sets of colours that go
 * together; the seed picks one. A part's colour can name one of those colours with `@`, as in `"@Wall"`.
 */
export interface BuildingKind {
  readonly width: number | readonly [number, number];
  readonly depth: number | readonly [number, number];
  /** A whole number of floors above the ground floor. */
  readonly floors: number | readonly [number, number];
  readonly params: Readonly<Record<string, number | readonly [number, number]>>;
  readonly rules: readonly string[];
  /** Sets of colours that go together, each with a name. The seed picks one; a building's `paint` names one. */
  readonly palettes: Readonly<Record<string, Readonly<Record<string, string>>>> | readonly Readonly<Record<string, string>>[];
  readonly parts: Readonly<Record<string, Readonly<Record<string, string | number>>>>;
  /** What the kind is, in a sentence or two: where and when, and what marks it. */
  readonly about?: string;
  /** What each of `params` changes, by name. */
  readonly notes?: Readonly<Record<string, string>>;
}

/** What the numbers that several kinds share change. A number that is an option is on from 0.5. */
const said = {
  base: 'The height of the ground floor.',
  storey: 'The height of each floor above the ground floor.',
  crown: 'The height of the cornice across the top.',
  out: 'How far the bay stands out from the wall.',
  cant: 'How much narrower the bay\'s front is at each end than its foot: the slant of its sides.',
  balusters: 'From 0.5, a rail on balusters each side of the steps; below it, plain walls.',
  garage: 'From 0.5, a garage door under the bay; below it, a small window.',
} as const;

/** An opening in a run of wall: a window of a given size with wall round it. */
const hole = (name: string, part: string, width: number, sill: number, height: number) => [
  `${name} = split(x) { ~1: Wall | ${width}: ${name}Up | ~1: Wall }`,
  `${name}Up = split(y) { ${sill}: Wall | ${height}: ${part} | ~1: Wall }`,
];
/** What every painted house has besides its paint. */
const common = { Glass: '#566b78', Tile: '#4a4540', Brick: '#8a4f3d', Step: '#b3aea4' };
const painted = (paint: Record<string, string>): Record<string, string> => ({ ...common, Side: paint.Wall, Shingle: paint.Wall, ...paint });

/**
 * Paint schemes for San Francisco's wooden houses, after the "painted ladies": a body colour (`Wall`), a trim, two
 * accents that pick out panels and brackets, the sashes, and gold for the small things: capitals, finials, discs.
 */
export const paintedLadies: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  teal: painted({ Wall: '#2f6b73', Trim: '#efe6cf', Accent: '#1f4a57', Accent2: '#2e5fa3', Sash: '#7b2d3a', Gold: '#d9a441', Door: '#3a3352', Base: '#2a5a62' }),
  sage: painted({ Wall: '#9aa88a', Trim: '#f1ead6', Accent: '#b5483c', Accent2: '#3f6f7a', Sash: '#5a2a2a', Gold: '#d6a03c', Door: '#6b2f2a', Base: '#8a977c' }),
  terracotta: painted({ Wall: '#b5533c', Trim: '#4a5b7a', Accent: '#c9a24a', Accent2: '#8a9a5b', Sash: '#7a2a2a', Gold: '#d9b25a', Door: '#2f3a4f', Base: '#7a3a2e', Shingle: '#b85f45' }),
  cream: painted({ Wall: '#d9d3a6', Trim: '#f3ecd2', Accent: '#e8dfbd', Accent2: '#c9c08f', Sash: '#3a2a2a', Gold: '#d4af37', Door: '#3a2f2a', Base: '#cfc89b' }),
  dove: painted({ Wall: '#e6e6e2', Trim: '#7d8794', Accent: '#b84a4f', Accent2: '#4f6f9a', Sash: '#b84a4f', Gold: '#b84a4f', Door: '#5f6a78', Base: '#8a929c' }),
  lavender: painted({ Wall: '#b8a5c2', Trim: '#f4f0f2', Accent: '#7a5a8c', Accent2: '#d9b8c9', Sash: '#5c3a6e', Gold: '#e3c56a', Door: '#4a3458', Base: '#a593b0' }),
  olive: painted({ Wall: '#a3a58c', Trim: '#f0ecdd', Accent: '#8a8c74', Accent2: '#6f7a5a', Sash: '#2f2a26', Gold: '#c9b36a', Door: '#3a332c', Base: '#93957e' }),
  butter: painted({ Wall: '#e6cf7a', Trim: '#f7f2e2', Accent: '#b5483c', Accent2: '#7a8a5a', Sash: '#5a2a2a', Gold: '#d9a441', Door: '#2f4a3a', Base: '#b9a765' }),
  sky: painted({ Wall: '#9db7cf', Trim: '#f5f3ec', Accent: '#3f5f8a', Accent2: '#c9d6e3', Sash: '#2f3f5a', Gold: '#d9b25a', Door: '#7a2f2f', Base: '#8a9db0' }),
  plum: painted({ Wall: '#6a4a5e', Trim: '#e9dcc8', Accent: '#a8552f', Accent2: '#3f6f6a', Sash: '#2a1f2a', Gold: '#d9a441', Door: '#2f3f3a', Base: '#573d4d' }),
  midnight: painted({ Wall: '#2f3a52', Trim: '#e8e2d0', Accent: '#8a2f3a', Accent2: '#c9a24a', Sash: '#1f1f26', Gold: '#d9b25a', Door: '#8a2f3a', Base: '#283247' }),
  rose: painted({ Wall: '#c98a8a', Trim: '#f6efe6', Accent: '#7a3a4a', Accent2: '#8fa9a0', Sash: '#4a2a32', Gold: '#e0bf6a', Door: '#3a3352', Base: '#b07a7a' }),
};

/** The quieter paint of the houses built after 1906: a body, a pale trim and one accent. */
export const edwardianPaints: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  ivory: painted({ Wall: '#e3d9c3', Trim: '#f7f3ea', Accent: '#cfc3a8', Accent2: '#b9ad92', Sash: '#3f3a36', Gold: '#cfc3a8', Door: '#3f3a36', Base: '#b9b2a2' }),
  fog: painted({ Wall: '#c3cbc0', Trim: '#f4f2ea', Accent: '#a9b4a6', Accent2: '#8f9a8c', Sash: '#2f3a34', Gold: '#a9b4a6', Door: '#5a2f2a', Base: '#9da39a' }),
  sand: painted({ Wall: '#d5bfa8', Trim: '#f6efe4', Accent: '#bfa58a', Accent2: '#8a5a44', Sash: '#5a2f2a', Gold: '#bfa58a', Door: '#2f3f4a', Base: '#a99a88' }),
  slate: painted({ Wall: '#8f9db0', Trim: '#f3f3ee', Accent: '#6f7d92', Accent2: '#c9a24a', Sash: '#1f2a3a', Gold: '#c9a24a', Door: '#3a2f2f', Base: '#7a8696' }),
  mint: painted({ Wall: '#bcd2c0', Trim: '#fbf9f2', Accent: '#8a9a8c', Accent2: '#5f7f6a', Sash: '#274a3a', Gold: '#8a9a8c', Door: '#274a3a', Base: '#a3b5a6' }),
  brick: painted({ Wall: '#a65f4a', Trim: '#f1e9d8', Accent: '#8a4a3a', Accent2: '#d9c9a8', Sash: '#2a2422', Gold: '#d9c9a8', Door: '#2a2422', Base: '#8a4f3d' }),
  white: painted({ Wall: '#eeeae0', Trim: '#fbf9f4', Accent: '#dcd6c8', Accent2: '#b5b0a4', Sash: '#26282c', Gold: '#dcd6c8', Door: '#26282c', Base: '#cfcabd' }),
};

/** The rules the three Victorian kinds share: the stoop and the door behind a porch, the garage under the bay. */
const stoop = (sideFloor = 'split(y) { 0.18: Belt | ~1: SideHole }') => [
  'Belt = extrude(0.07) Trim',
  'EntrySide = split(y) { base: Stoop | storey: EntryFloor | ~storey: SideFloor * | crown: Crown }',
  'Stoop = split(x) { ~1: Base | 1.9: Stairs | ~1: Base }',
  'EntryFloor = split(y) { 0.18: Belt | ~1: EntryWall }',
  'EntryWall = split(x) { ~1: Wall | 1.9: EntryBay | ~1: Wall }',
  'EntryBay = split(y) { 3.15: Porch | ~1: Wall }',
  'Porch = Portico split(x) { 0.32: Wall | ~1: DoorUp | 0.32: Wall }',
  'DoorUp = split(y) { 2.75: Door | ~1: Wall }',
  'SideFloor = ' + sideFloor,
  // Under the bay, a garage door, or where there is none a small window.
  'GarageWall ? garage > 0.5 = split(x) { ~1: Base | 2.5: GarageUp | ~1: Base }',
  'GarageWall = split(x) { ~1: Base | 1: CellarUp | ~1: Base }',
  'GarageUp = split(y) { 2.1: Garage | ~1: Base }',
  'CellarUp = split(y) { 1: Base | 0.9: Cellar | ~1: Base }',
];
/** The parts they share. */
const ladyParts = {
  Wall: { type: 'geo:siding', board: 0.15, color: '@Wall' },
  Panel: { type: 'geo:panel', color: '@Accent', frameColor: '@Trim', motifColor: '@Accent2' },
  Stairs: { type: 'geo:stairs', balusters: '$balusters', color: '@Step', wallColor: '@Base', trimColor: '@Trim', balusterColor: '@Trim', postColor: '@Trim', accentColor: '@Accent' },
  Garage: { type: 'geo:door', panels: 3, columns: 4, trim: 0.09, frame: 0.05, color: '@Accent', wallColor: '@Base', frameColor: '@Trim' },
  Cellar: { type: 'geo:window', rows: 1, columns: 2, trim: 0.08, sill: 0.06, glassColor: '@Glass', wallColor: '@Base', frameColor: '@Trim', sashColor: '@Sash' },
  Chimney: { type: 'geo:chimney', height: 2.6, color: '@Brick' },
  FlatRoof: { type: 'geo:roof', kind: 'flat', parapet: 0.2, color: '@Tile', wallColor: '@Wall' },
} as const;

export const sanFrancisco: Readonly<Record<string, BuildingKind>> = {
  // San Francisco, the 1870s. A flat false front under a deep cornice on scrolled brackets; a slanted bay the full
  // height, its tall windows arched, with slim columns between them; an arched window with a hood and a keystone
  // over the door; a porch on fluted columns; blocks or a panelled board up each corner.
  italianate: {
    about: 'San Francisco, the 1870s. A flat false front under a deep cornice on scrolled brackets; a slanted bay the full height, its tall windows arched with slim columns between them; an arched window with a hood and a keystone over the door; a porch on fluted columns; a long flight of steps; boarded walls.',
    notes: { base: said.base, storey: said.storey, bay: 'The width of the bay.', out: said.out, cant: said.cant, crown: said.crown, edge: 'The width of the board up each corner.', quoins: 'From 0.5, blocks up the corners in place of a panelled board.', pairs: 'From 0.5, the cornice\'s brackets in pairs.', balusters: said.balusters, garage: said.garage },
    width: [7.4, 8.2], depth: [14, 18], floors: [2, 2],
    params: {
      base: [2.4, 2.8], storey: [3.7, 4], bay: [3.3, 3.6], out: [0.7, 0.85], cant: [0.8, 0.9], crown: [1.3, 1.5], edge: 0.36,
      quoins: [0, 1], pairs: [0, 1.4], balusters: [0.2, 1], garage: [0.2, 1],
    },
    rules: [
      'Lot = extrude(base + floors * storey + crown) Mass',
      'Mass = comp { front: Front | side: Side | top: Top }',
      'Front = split(x) { edge: Corner | ~1: EntrySide | bay: BaySide | edge: Corner }',
      'Front = split(x) { edge: Corner | bay: BaySide | ~1: EntrySide | edge: Corner }',
      'Corner ? quoins > 0.5 = split(y) { base: Base | ~0.4: Quoin * | crown: Crown }',
      'Corner = split(y) { base: Base | ~1: extrude(0.05) Trim [ move(0.09, 0.3, 0.056) size(w - 0.18, h - 0.6, 0) Accent ] | crown: Crown }',
      'Quoin ? index % 2 == 1 = extrude(0.07) Trim',
      'Quoin = split(x) { 0.05: Wall | ~1: extrude(0.04) Trim | 0.05: Wall }',
      'Crown = Cornice',
      ...stoop(),
      ...hole('SideHole', 'Window', 0.95, 0.7, 2.25),
      'BaySide = split(y) { base: GarageWall | ~1: BayUp }',
      'BayUp = bay(out, cant) { front: BayFace | side: BayFace | top: Trim | bottom: Trim }',
      'BayFace = split(y) { ~storey: BayFloor * | crown: Crown }',
      'BayFloor = split(y) { 0.18: Belt | 0.66: Apron | ~1: BayWin | 0.3: BayHead }',
      'Apron = split(x) { 0.08: Trim | ~1: Panel | 0.08: Trim }',
      'BayWin = split(x) { 0.14: Trim | ~1: BayWindow | 0.14: Trim }',
      'Top = FlatRoof [ place(w * 0.6, h * 0.3, 0.75, 0.6) Chimney ]',
    ],
    palettes: paintedLadies,
    parts: {
      ...ladyParts,
      Window: { type: 'geo:window', arch: 0.5, hood: 0.22, keystone: 0.2, trim: 0.12, sill: 0.1, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', trimColor: '@Trim', sashColor: '@Sash', keyColor: '@Accent' },
      BayWindow: { type: 'geo:window', arch: 0.4, trim: 0.03, sill: 0.07, depth: 0.1, frame: 0.07, colonnettes: 0.12, keystone: 0.15, glassColor: '@Glass', wallColor: '@Trim', frameColor: '@Trim', sashColor: '@Sash', keyColor: '@Accent', capitalColor: '@Gold' },
      BayHead: { type: 'geo:frieze', motif: 'dentils', spacing: 0.13, color: '@Trim', motifColor: '@Accent' },
      Cornice: { type: 'geo:cornice', out: 0.55, spacing: 0.72, pairs: '$pairs', scroll: 1, frieze: 'panels', color: '@Trim', accentColor: '@Accent', bracketColor: '@Trim', dentilColor: '@Accent2' },
      Portico: { type: 'geo:portico', out: 1, column: 0.26, pediment: 0, round: 1, flutes: 1, capital: 'corinthian', dentils: 1, color: '@Trim', accentColor: '@Accent', capitalColor: '@Gold' },
      Door: { type: 'geo:door', transom: 0.2, arch: 0.3, panels: 3, columns: 2, trim: 0.1, depth: 0.2, color: '@Door', glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim' },
    },
  },
  // San Francisco, the 1880s: the Stick house. A square bay the full height, with upright boards at its corners
  // that run up into the brackets; panels with sunbursts under the windows and a band of discs over them; a porch
  // on square posts with a row of spindles and a balustrade on top; and often a small gable standing over the bay.
  victorian: {
    about: 'San Francisco, the 1880s: the Stick house. A square bay the full height with upright boards at its corners; panels with sunbursts under the windows and a band of discs over them; a porch on square posts with a row of spindles and a balustrade on top; a bracketed cornice that follows the bay.',
    notes: { base: said.base, storey: said.storey, bay: 'The width of the bay.', out: said.out, crown: said.crown, gablet: 'From 0.5, a small gable with a sunburst standing over the bay.', balusters: said.balusters, garage: said.garage },
    width: [7.4, 8.4], depth: [14, 18], floors: [2, 2],
    params: {
      base: [2.5, 2.9], storey: [3.5, 3.9], bay: [2.7, 3], out: [0.55, 0.7], crown: [1.1, 1.25],
      gablet: [0, 1.2], balusters: [0.2, 1], garage: [0.2, 1],
    },
    rules: [
      'Lot = extrude(base + floors * storey + crown) Mass',
      'Mass = comp { front: Front | side: Side | top: Top }',
      'Front = split(x) { 0.2: Corner | ~1: EntrySide | bay: BaySide | 0.2: Corner }',
      'Front = split(x) { 0.2: Corner | bay: BaySide | ~1: EntrySide | 0.2: Corner }',
      'Corner = split(y) { base: Base | ~1: extrude(0.06) Trim | crown: Crown }',
      'Crown = Cornice',
      ...stoop(),
      ...hole('SideHole', 'Window', 0.95, 0.72, 2.05),
      'BaySide = split(y) { base: GarageWall | ~1: BayUp }',
      'BayUp = bay(out, 0) { front: BayFace | side: BayCheek | top: Trim | bottom: Trim }',
      'BayFace = split(y) { ~storey: BayFloor * | crown: BayCrown }',
      // A small gable standing over the bay, on some.
      'BayCrown ? gablet > 0.5 = Cornice [ move(0, h, 0.02) size(w, 2, 0) Gablet ]',
      'BayCrown = Cornice',
      'BayFloor = split(y) { 0.18: Belt | 0.7: Apron | ~1: BayWin | 0.36: BayHead }',
      'Stick = extrude(0.07) Trim',
      'Apron = split(x) { 0.14: Stick | ~1: Panel | 0.12: Stick | ~1: Panel | 0.14: Stick }',
      'BayWin = split(x) { 0.14: Stick | ~1: BayWindow | 0.12: Stick | ~1: BayWindow | 0.14: Stick }',
      'BayCheek = split(y) { ~storey: CheekFloor * | crown: Crown }',
      'CheekFloor = split(y) { 0.18: Belt | ~1: Wall | 0.36: BayHead }',
      'Top = FlatRoof [ place(w * 0.62, h * 0.3, 0.75, 0.6) Chimney ]',
    ],
    palettes: paintedLadies,
    parts: {
      ...ladyParts,
      Panel: { type: 'geo:panel', motif: 'sunburst', color: '@Accent', frameColor: '@Trim', motifColor: '@Gold' },
      Window: { type: 'geo:window', hood: 0.24, scroll: 1, pediment: 0.8, trim: 0.13, sill: 0.11, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', trimColor: '@Trim', sashColor: '@Sash' },
      BayWindow: { type: 'geo:window', trim: 0, sill: 0.07, depth: 0.1, frame: 0.07, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', sillColor: '@Trim', sashColor: '@Sash' },
      BayHead: { type: 'geo:frieze', motif: 'discs', spacing: 0.4, color: '@Trim', motifColor: '@Accent2' },
      Cornice: { type: 'geo:cornice', out: 0.46, spacing: 0.6, scroll: 1, frieze: 'panels', color: '@Trim', accentColor: '@Accent', bracketColor: '@Accent2', dentilColor: '@Accent' },
      Gablet: { type: 'geo:pediment', pitch: 38, field: 'plain', sunburst: 1, window: 0, barge: 0.16, out: 0.22, eave: 0.12, finial: 0.55, color: '@Accent', sunColor: '@Gold', sunAltColor: '@Accent', trimColor: '@Trim', finialColor: '@Gold' },
      Portico: { type: 'geo:portico', out: 0.95, column: 0.16, pediment: 0, spindles: 0.32, balcony: 0.8, color: '@Trim', accentColor: '@Accent', capitalColor: '@Accent2', balusterColor: '@Trim' },
      Door: { type: 'geo:door', transom: 0.2, panels: 3, trim: 0.1, depth: 0.2, color: '@Door', glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim' },
    },
  },
  // San Francisco, the 1890s: the Queen Anne. A gable to the street, its field in fish-scale shingles under a
  // sunburst, with boards along the slopes and a finial; a slanted bay under it; a band of shingles between the
  // floors; an arched porch on round columns with a balustrade on top; and on some a round turret at the corner.
  queenanne: {
    about: 'San Francisco, the 1890s. A gable to the street, its field in fish-scale shingles under a sunburst, with boards along the slopes and a finial; a slanted bay under it; a band of shingles between the floors; an arched porch on round columns with a balustrade on top.',
    notes: { base: said.base, storey: said.storey, bay: 'The width of the bay.', out: said.out, cant: said.cant, crown: 'The height of the band under the gable.', pitch: 'The slope of the roof and the gable, in degrees.', sunburst: 'The share of the gable\'s height, from the top, that the sunburst fills.', turret: 'From 0.5, a round turret at the corner by the door.', truss: 'From 0.5, a truss across the gable\'s peak.', balusters: said.balusters, garage: said.garage, dormers: 'How many dormers on each slope of the roof.' },
    width: [7.6, 8.6], depth: [14, 18], floors: [2, 2],
    params: {
      base: [2.5, 2.8], storey: [3.3, 3.6], bay: [3.3, 3.6], out: [0.65, 0.8], cant: [0.8, 0.9], crown: 0.5, pitch: [40, 46], sunburst: [0.3, 0.5],
      turret: [0, 1], truss: [0, 1], balusters: [0.4, 1], garage: [0.2, 1], dormers: 0,
    },
    rules: [
      'Lot = extrude(base + floors * storey + crown) Mass',
      'Mass = comp { front: Front | side: Side | top: Top }',
      'Front = EntryLeft [ move(0, h, 0.02) size(w, 3, 0) Gable ]',
      'Front = EntryRight [ move(0, h, 0.02) size(w, 3, 0) Gable ]',
      'EntryLeft = split(x) { 0.2: Corner | ~1: EntrySide | bay: BaySide | 0.2: Corner } TowerLeft',
      'EntryRight = split(x) { 0.2: Corner | bay: BaySide | ~1: EntrySide | 0.2: Corner } TowerRight',
      'TowerLeft ? turret > 0.5 = move(0, base + storey, 0) size(2.1, h - base - storey + 0.7, 0) Turret',
      'TowerRight ? turret > 0.5 = move(w - 2.1, base + storey, 0) size(2.1, h - base - storey + 0.7, 0) Turret',
      'Corner = split(y) { base: Base | ~1: extrude(0.06) Trim | crown: Crown }',
      'Crown = Eave',
      ...stoop('split(y) { 0.8: Shingles | 0.1: Belt | ~1: SideHole }'),
      ...hole('SideHole', 'Window', 1, 0.5, 1.9),
      'BaySide = split(y) { base: GarageWall | ~1: BayUp | crown: Crown }',
      'BayUp = bay(out, cant) { front: BayFace | side: BayFace | top: Trim | bottom: Trim }',
      'BayFace = split(y) { ~storey: BayFloor * }',
      'BayFloor ? index == 0 = split(y) { 0.18: Belt | 0.68: Apron | ~1: BayWin | 0.32: BayHead }',
      'BayFloor = split(y) { 0.8: Shingles | 0.1: Belt | ~1: BayWin | 0.32: BayHead }',
      'Apron = split(x) { 0.08: Trim | ~1: Panel | 0.08: Trim }',
      'BayWin = split(x) { 0.12: extrude(0.07) Trim | ~1: BayWindow | 0.12: extrude(0.07) Trim }',
      'Top = Roof [ place(w * 0.14, h * 0.55, 0.75, 0.6) Chimney ]',
    ],
    palettes: paintedLadies,
    parts: {
      ...ladyParts,
      Window: { type: 'geo:window', hood: 0.18, scroll: 1, trim: 0.12, sill: 0.1, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', trimColor: '@Trim', sashColor: '@Sash' },
      BayWindow: { type: 'geo:window', trim: 0, sill: 0.07, depth: 0.1, frame: 0.07, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', sillColor: '@Trim', sashColor: '@Sash' },
      BayHead: { type: 'geo:frieze', motif: 'dentils', spacing: 0.12, color: '@Trim', motifColor: '@Accent' },
      Eave: { type: 'geo:frieze', motif: 'dentils', spacing: 0.16, mould: 0.08, out: 0.12, color: '@Trim', motifColor: '@Accent2' },
      Shingles: { type: 'geo:shingles', pattern: 'fishscale', size: 0.17, color: '@Shingle', altColor: '@Shingle' },
      Gable: { type: 'geo:pediment', pitch: '$pitch', sunburst: '$sunburst', truss: '$truss', window: 0.9, windowHeight: 1.15, color: '@Shingle', sunColor: '@Gold', sunAltColor: '@Accent', trimColor: '@Trim', bargeColor: '@Trim', finialColor: '@Gold', glassColor: '@Glass', sashColor: '@Sash' },
      Turret: { type: 'geo:turret', cone: 2.9, bands: 2, windows: 3, color: '@Wall', bandColor: '@Accent', roofColor: '@Tile', trimColor: '@Trim', glassColor: '@Glass', finialColor: '@Gold' },
      Portico: { type: 'geo:portico', out: 1, column: 0.24, pediment: 0, round: 1, capital: 'doric', arch: 0.9, balcony: 0.8, color: '@Trim', accentColor: '@Accent', capitalColor: '@Gold', balusterColor: '@Trim' },
      Door: { type: 'geo:door', glazed: 0.34, panels: 3, trim: 0.1, depth: 0.2, color: '@Door', glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim' },
      Roof: { type: 'geo:roof', kind: 'gable', ridge: 'y', pitch: '$pitch', overhang: 0.3, dormers: '$dormers', color: '@Tile', wallColor: '@Wall', gableColor: '@Shingle', glassColor: '@Glass' },
    },
  },
  // San Francisco after 1906: the Edwardian. A flat, classical front in two or three colours. A slanted bay over
  // the garage with two windows on its face; the door set back behind two round columns; a band of small blocks
  // over the ground floor; a deep cornice straight across on plain blocks, with garlands in its frieze on some.
  edwardian: {
    about: 'San Francisco after 1906: a flat classical front in two or three colours, of two or three floors. A slanted bay over the garage with two windows on its face and panels under them; the door set back behind two round columns up two steps; a band of small blocks over the ground floor; a deep cornice straight across.',
    notes: { base: said.base, storey: said.storey, wide: 'The width of the bay.', out: said.out, cut: said.cant, crown: said.crown, garlands: 'From 0.5, garlands in the cornice\'s frieze on scrolled brackets set wide, in place of plain blocks set close.', garage: 'From 0.5, a garage door under the bay; below it, a window.', shop: 'From 0.5, a shop front under the bay in place of either, with the flats\' own door beside it.', awning: 'How far the shop\'s awning reaches out; 0 is none.' },
    width: [7.6, 8.8], depth: [14, 18], floors: [2, 3],
    params: {
      base: [2.9, 3.2], storey: [3.2, 3.5], wide: [3.9, 4.3], out: [0.6, 0.75], cut: [0.55, 0.7], crown: [1, 1.15],
      garlands: [0, 1], garage: [0.5, 1], shop: 0, awning: 0,
    },
    rules: [
      'Lot = extrude(base + 0.3 + floors * storey + crown) Mass',
      'Mass = comp { front: Front | side: Side | top: Roof }',
      'Front = split(y) { ~1: Body | crown: Crown }',
      'Crown ? garlands > 0.5 = Garlands',
      'Crown = Cornice',
      'Body = split(x) { 0.28: Corner | ~1: EntrySide | wide: BaySide | 0.28: Corner }',
      'Body = split(x) { 0.28: Corner | wide: BaySide | ~1: EntrySide | 0.28: Corner }',
      'Corner = split(y) { base: Base | ~1: extrude(0.06) Trim }',
      'EntrySide = split(y) { base: EntryGround | 0.3: Band | ~storey: SideFloor * }',
      'EntryGround = split(x) { ~1: Base | 1.9: Porch | ~1: Base }',
      'Porch = Portico [ size(w, 0.36, 0) Steps ] split(x) { 0.34: Base | ~1: DoorUp | 0.34: Base }',
      'DoorUp = split(y) { 0.36: Base | 2.3: Door | ~1: Base }',
      'SideFloor = SideHole',
      ...hole('SideHole', 'Window', 1.05, 0.8, 1.85),
      'BaySide = split(y) { base: GarageGround | 0.3: Band | ~1: BayUp }',
      // With a shop, the ground floor under the bay is a shop front; the flats keep their own door beside it.
      'GarageGround ? shop > 0.5 = Shop',
      'GarageGround ? garage > 0.5 = split(x) { ~1: Base | 2.6: GarageUp | ~1: Base }',
      'GarageGround = split(x) { ~1: Base | 1.6: ShopUp | ~1: Base }',
      'GarageUp = split(y) { 2.2: Garage | ~1: Base }',
      'ShopUp = split(y) { 0.9: Base | 1.5: Window | ~1: Base }',
      'BayUp = bay(out, cut) { front: BayFront | side: BayCheek | top: Trim | bottom: Trim }',
      'BayFront = split(y) { ~storey: BayFloor * }',
      'BayFloor = split(y) { 0.72: Apron | ~1: BayPair | 0.42: BayHead }',
      'Apron = split(x) { 0.1: Wall | ~1: Panel * | 0.1: Wall }',
      'BayPair = split(x) { 0.14: extrude(0.07) Trim | ~1: BayWindow | 0.14: extrude(0.07) Trim | ~1: BayWindow | 0.14: extrude(0.07) Trim }',
      'BayCheek = split(y) { ~storey: CheekFloor * }',
      'CheekFloor = split(y) { 0.72: Wall | ~1: CheekPair | 0.42: BayHead }',
      'CheekPair = split(x) { 0.1: extrude(0.07) Trim | ~1: BayWindow | 0.1: extrude(0.07) Trim }',
    ],
    palettes: edwardianPaints,
    parts: {
      Wall: { type: 'geo:siding', board: 0.15, color: '@Wall' },
      Window: { type: 'geo:window', hood: 0.16, keystone: 0.16, trim: 0.11, sill: 0.1, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', sashColor: '@Sash', keyColor: '@Accent' },
      BayWindow: { type: 'geo:window', trim: 0, sill: 0.07, depth: 0.1, frame: 0.07, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', sashColor: '@Sash' },
      Panel: { type: 'geo:panel', color: '@Accent', frameColor: '@Trim' },
      Band: { type: 'geo:frieze', motif: 'dentils', spacing: 0.15, mould: 0.07, out: 0.1, color: '@Trim', motifColor: '@Accent' },
      BayHead: { type: 'geo:frieze', motif: 'plain', mould: 0.08, out: 0.08, color: '@Trim' },
      Cornice: { type: 'geo:cornice', out: 0.6, spacing: 0.45, scroll: 0, frieze: 'plain', color: '@Trim', accentColor: '@Accent', bracketColor: '@Trim', dentilColor: '@Accent' },
      Garlands: { type: 'geo:cornice', out: 0.6, spacing: 1.3, scroll: 1, frieze: 'swags', color: '@Trim', accentColor: '@Accent2', bracketColor: '@Trim', dentilColor: '@Accent' },
      Portico: { type: 'geo:portico', out: 0.5, column: 0.24, pediment: 0, round: 1, capital: 'ionic', dentils: 1, color: '@Trim', accentColor: '@Accent', capitalColor: '@Trim' },
      Steps: { type: 'geo:stairs', landing: 0.5, tread: 0.3, wall: 0, color: '#d8d4cc' },
      Door: { type: 'geo:door', glazed: 0.34, panels: 3, columns: 1, trim: 0.08, depth: 0.5, glassColor: '@Glass', color: '@Door', wallColor: '@Base', frameColor: '@Trim' },
      Garage: { type: 'geo:door', panels: 4, columns: 4, trim: 0.08, frame: 0.05, depth: 0.2, color: '@Accent', wallColor: '@Base', frameColor: '@Trim' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.3, color: '@Tile', wallColor: '@Wall' },
      Shop: { type: 'geo:storefront', awning: '$awning', bays: 3, color: '@Accent', fasciaColor: '@Trim', bulkheadColor: '@Accent', glassColor: '@Glass', wallColor: '@Base', doorColor: '@Door', awningColor: '@Accent', awningAltColor: '@Trim' },
    },
  },
};

export const buildingKinds: Readonly<Record<string, BuildingKind>> = {
  italianate: sanFrancisco.italianate,
  victorian: sanFrancisco.victorian,
  queenanne: sanFrancisco.queenanne,
  edwardian: sanFrancisco.edwardian,
  // A Georgian house: brick laid in courses, an odd number of even bays of twelve-paned windows with shutters, the
  // door in the middle up three steps under a porch with a gable, stone blocks up the corners, a band between the
  // floors, a cornice under the eaves, a hipped roof with a chimney at each end.
  georgian: {
    about: 'A brick house: brick in courses, even bays of twelve-paned windows with shutters, the door in the middle up three steps under a porch with a gable, stone blocks up the corners, a band between the floors, a cornice, a hipped roof with a chimney at each end.',
    notes: { base: said.base, storey: said.storey, bay: 'The width one window takes; the front holds as many as fit, always an odd number.', crown: 'The height of the cornice under the eaves.', dormers: 'How many dormers on each long slope of the roof.' },
    width: [11.5, 13.5], depth: [9, 11], floors: [1, 2],
    params: { base: [3.5, 3.8], storey: [3.2, 3.5], bay: [2.2, 2.4], crown: [0.3, 0.4], dormers: 2 },
    rules: [
      'Lot = extrude(base + 0.22 + floors * storey + 0.6) Mass',
      'Mass = comp { front: Front | side: Flank | top: Top }',
      'Top = Roof [ place(0.5, h * 0.4, 0.9, 0.7) Chimney ] [ place(w - 1.4, h * 0.4, 0.9, 0.7) Chimney ]',
      'Front = split(x) { 0.45: QuoinsLeft | ~1: Face | 0.45: QuoinsRight }',
      'QuoinsLeft = split(y) { ~0.32: QuoinLeft * | 0.6: Cornice }',
      'QuoinsRight = split(y) { ~0.32: QuoinRight * | 0.6: Cornice }',
      'QuoinLeft ? index % 2 == 0 = extrude(0.05) Stone',
      'QuoinLeft = split(x) { ~1: extrude(0.05) Stone | 0.14: Brick }',
      'QuoinRight ? index % 2 == 0 = extrude(0.05) Stone',
      'QuoinRight = split(x) { 0.14: Brick | ~1: extrude(0.05) Stone }',
      'Face = split(y) { base: Ground | 0.22: extrude(0.07) Stone | ~storey: Floor * | 0.6: Cornice }',
      'Flank = split(y) { ~1: Brick | 0.6: Cornice }',
      'Floor = split(x) { ~bay: Bay * }',
      'Ground = split(x) { ~bay: GroundBay * }',
      'GroundBay ? index == floor(count / 2) = Entry',
      'GroundBay = split(x) { ~1: Brick | 0.4: ShutterUpLow | 1.1: GroundUp | 0.4: ShutterUpLow | ~1: Brick }',
      'GroundUp = split(y) { 0.95: Brick | 1.9: Window | ~1: Brick }',
      'ShutterUpLow = split(y) { 0.95: Brick | 1.9: Brick [ move(0, 0, 0.03) Shutter ] | ~1: Brick }',
      'Bay = split(x) { ~1: Brick | 0.4: ShutterUp | 1.1: BayUp | 0.4: ShutterUp | ~1: Brick }',
      'BayUp = split(y) { 0.85: Brick | 1.8: Window | ~1: Brick }',
      'ShutterUp = split(y) { 0.85: Brick | 1.8: Brick [ move(0, 0, 0.03) Shutter ] | ~1: Brick }',
      'Entry = split(x) { ~1: Brick | 1.9: Porch | ~1: Brick }',
      'Porch = split(y) { 3.3: Portico [ size(w, 0.54, 0) Steps ] PorchWall | ~1: Brick }',
      'PorchWall = split(x) { 0.35: Brick | ~1: DoorUp | 0.35: Brick }',
      'DoorUp = split(y) { 0.54: Stone | 2.5: Door | ~1: Brick }',
    ],
    palettes: {
      bottle: { Brick: '#93523f', Mortar: '#b08a78', Stone: '#e6dfd0', Trim: '#f2eee4', Shutter: '#1f3328', Door: '#1f3328', Glass: '#566b78', Tile: '#454a50' },
      navy: { Brick: '#a2634a', Mortar: '#bf9a86', Stone: '#eae4d6', Trim: '#f4f0e6', Shutter: '#1e2a45', Door: '#1e2a45', Glass: '#566b78', Tile: '#404448' },
      oxblood: { Brick: '#8a4a3c', Mortar: '#a88272', Stone: '#ddd6c6', Trim: '#f0ece2', Shutter: '#2a2a2c', Door: '#5a1f1f', Glass: '#566b78', Tile: '#4a4f55' },
      buff: { Brick: '#c4b496', Mortar: '#d6cab2', Stone: '#f0ece0', Trim: '#f7f4ec', Shutter: '#3f5a52', Door: '#5a1f1f', Glass: '#566b78', Tile: '#50545a' },
    },
    parts: {
      Brick: { type: 'geo:siding', board: 0.085, bond: 0.22, color: '@Brick', lineColor: '@Mortar' },
      Shutter: { type: 'geo:siding', board: 0.07, color: '@Shutter' },
      Window: { type: 'geo:window', columns: 3, rows: 4, frame: 0.05, trim: 0.05, sill: 0.09, depth: 0.12, glassColor: '@Glass', wallColor: '@Brick', frameColor: '@Trim', sillColor: '@Stone' },
      Door: { type: 'geo:door', panels: 3, transom: 0.16, trim: 0.1, depth: 0.25, glassColor: '@Glass', color: '@Door', wallColor: '@Brick', frameColor: '@Trim' },
      Portico: { type: 'geo:portico', out: 1.1, column: 0.2, pediment: 1, color: '@Trim' },
      Steps: { type: 'geo:stairs', landing: 1.15, tread: 0.3, wall: 0, color: '@Stone' },
      Cornice: { type: 'geo:cornice', out: 0.35, spacing: 0.5, scroll: 0, frieze: 'plain', color: '@Trim', accentColor: '@Trim' },
      Chimney: { type: 'geo:chimney', height: 4.2, color: '@Brick' },
      Roof: { type: 'geo:roof', kind: 'hip', pitch: 32, overhang: 0.35, dormers: '$dormers', color: '@Tile', wallColor: '@Trim', trimColor: '@Trim', glassColor: '@Glass' },
    },
  },
  // A modern house: a rendered box that stands out over the ground floor with glass from floor to ceiling, beside it
  // a boarded wall set back with a balcony and a glass rail at every floor, a glass room on the roof.
  modern: {
    about: 'A rendered box that stands out over the ground floor, glazed from floor to ceiling; beside it a boarded wall set back with a balcony and a glass rail at every floor; a glass room under a flat slab on the roof.',
    notes: { base: said.base, storey: said.storey, pane: 'The width of one pane of the glazing; a wall holds as many as fit.', out: 'How far the box stands out over the ground floor.' },
    width: [9.5, 12], depth: [11, 15], floors: [1, 2],
    params: { base: [2.9, 3.1], storey: [3.1, 3.3], pane: [1.2, 1.5], out: [0.9, 1.3] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.35) Mass',
      'Mass = comp { front: Front | side: Render | top: Top }',
      // The glass room stands on the roof, wherever the lot leaves room for it.
      'Top = Roof [ place(w * 0.42, h * 0.25, w * 0.5, h * 0.45) extrude(2.7) Room ]',
      'Room = comp { front: RoomGlass | side: Clad | top: Roof } [ move(-0.5, h, -0.5) size(w + 1, 0.14, d + 1.2) Slab ]',
      'RoomGlass = split(x) { 0.15: Frame | ~pane: Pane * | 0.15: Frame }',
      'Front = split(y) { base: Ground | ~1: Above | 0.35: Render }',
      'Above = split(x) { ~1.1: Back | ~2: Box } : 0.5',
      'Above = split(x) { ~2: Box | ~1.1: Back } : 0.5',
      // The box that stands out, open with glass across its front.
      'Box = [ extrude(out) BoxSolid ] Render',
      'BoxSolid = comp { front: BoxFront | left: Render | right: Render | top: Render | bottom: Soffit }',
      'BoxFront = split(y) { ~storey: BoxFloor * }',
      'BoxFloor = split(y) { 0.28: Render | ~1: BoxGlass | 0.28: Render }',
      'BoxGlass = split(x) { 0.28: Render | ~pane: Pane * | 0.28: Render }',
      // The wall set back, with a balcony at every floor: a slab, a rail of glass, and a glass door behind.
      'Back = split(y) { ~storey: BackFloor * }',
      'BackFloor = [ size(w, 0.13, 0) extrude(out) Slab ] [ move(0, 0.13, out - 0.03) size(w, 0.95, 0) Glass ] split(x) { 0.25: Clad | ~1: BackUp | 0.25: Clad }',
      'BackUp = split(y) { 0.13: Clad | ~1: Pane | 0.35: Clad }',
      'Ground = split(x) { 0.4: Render | 3: GarageUp | ~1: Clad | 1.25: EntryUp | 0.5: Render }',
      'GarageUp = split(y) { 2.3: Garage | ~1: Render }',
      'EntryUp = split(y) { 2.45: Door | ~1: Clad }',
    ],
    palettes: {
      white: { Render: '#eeeeea', Clad: '#8a6a4a', Frame: '#2a2a2c', Slab: '#dcdcd8', Soffit: '#8a6a4a', Door: '#6f5238', Garage: '#3a3a3c', Glass: '#5d7480', Deck: '#77787a' },
      charcoal: { Render: '#3c3f44', Clad: '#a98a62', Frame: '#18181a', Slab: '#2c2e32', Soffit: '#a98a62', Door: '#a98a62', Garage: '#2c2e32', Glass: '#607883', Deck: '#6a6b6e' },
      putty: { Render: '#d9d4c8', Clad: '#4a5a52', Frame: '#2a2a2c', Slab: '#c9c4b8', Soffit: '#4a5a52', Door: '#a8552f', Garage: '#55565a', Glass: '#5d7480', Deck: '#7a7873' },
      ink: { Render: '#f4f2ec', Clad: '#2f3336', Frame: '#1c1c1e', Slab: '#e2e0da', Soffit: '#b08a5a', Door: '#b08a5a', Garage: '#2f3336', Glass: '#5a7480', Deck: '#707274' },
    },
    parts: {
      Clad: { type: 'geo:siding', board: 0.14, color: '@Clad' },
      Pane: { type: 'geo:window', rows: 1, columns: 1, frame: 0.045, trim: 0, sill: 0, depth: 0.12, glassColor: '@Glass', wallColor: '@Render', frameColor: '@Frame' },
      Door: { type: 'geo:door', panels: 1, columns: 1, trim: 0, frame: 0.04, depth: 0.4, color: '@Door', wallColor: '@Clad', frameColor: '@Frame' },
      Garage: { type: 'geo:door', panels: 6, columns: 1, trim: 0, frame: 0.04, depth: 0.2, color: '@Garage', wallColor: '@Render', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.2, color: '@Deck', wallColor: '@Render' },
    },
  },
  // A block of flats built since 2000, composed the way such fronts are: not even. Boarded walls; two glazed bays in
  // dark frames that stand well out, of different heights, with a band at every floor that reaches past the bay; a
  // pale fin beside one bay, taller than the wall; a stair tower between two fins at one end; a few windows, unevenly
  // placed, in the flat wall between; a concrete ground floor with the garage, the door and a slatted fence.
  contemporary: {
    about: 'A block of flats built since 2000, not even on purpose: boarded walls; two glazed bays in dark frames, of different heights, with a band at every floor that reaches past the bay; a pale fin taller than the wall; a stair tower between two fins; a few windows unevenly placed; a smaller box on the roof; a concrete ground floor with the garage and a slatted fence.',
    notes: { base: said.base, storey: said.storey, top: 'The height of wall above the top floor.', low: 'The width of the lower glazed bay.', high: 'The width of the taller glazed bay.', out: 'How far the two bays stand out.', fin: 'The width of the fin.', band: 'The height of the band at each floor of a bay.', tower: 'The width of the stair tower.', rake: 'How much lower the top of each fin is at its outer edge than at the wall; 0 is level.', deck: 'From 0.5, the back has a deck at the first floor, with a glazed door onto it and steps down to the yard.' },
    width: [19, 23], depth: [18, 24], floors: [2, 3],
    params: {
      base: [3.3, 3.7], storey: [3.15, 3.35], top: [0.6, 0.75], low: [2.5, 2.9], high: [2.6, 3], out: [0.85, 1.05],
      fin: [0.5, 0.65], band: [0.42, 0.5], tower: [2.5, 2.9], rake: 0.55, deck: 0,
    },
    rules: [
      'Lot = extrude(base + floors * storey + top) Mass',
      // A smaller box on the roof, set back, so the skyline is not one line.
      'Mass = comp { front: Front | back: Back | side: Boards | top: Top }',
      // With `deck`, the back has a deck at the first floor, a glazed door onto it, and steps down to the yard.
      'Back ? deck >= 0.5 = split(y) { base: BackLow | storey: BackFloor | ~1: Boards }',
      'Back = Boards',
      'BackLow = split(x) { ~1: Boards | 5.2: DeckPlace | ~1: Boards }',
      'DeckPlace = Boards BackDeck',
      'BackFloor = split(x) { ~1: Boards | 2: BackDoorUp | ~1: Boards }',
      'BackDoorUp = split(y) { 2.3: BackDoor | ~1: Boards }',
      // The smaller box stands on the roof, wherever the lot leaves room for it.
      'Top = Roof [ place(w * 0.3, h * 0.25, w * 0.45, h * 0.5) extrude(storey * 0.9) Upper ]',
      'Upper = comp { side: PaleBoards | top: Roof }',
      'Front = split(y) { base: Ground | ~1: Wall }',
      'Wall = split(x) { ~0.5: Boards | low: LowBay | 0.1: Boards | fin: FinPlace | ~3.2: Flat | high: HighBay | ~0.6: Boards | tower: Tower } : 0.5',
      'Wall = split(x) { tower: Tower | ~0.6: Boards | high: HighBay | ~3.2: Flat | fin: FinPlace | 0.1: Boards | low: LowBay | ~0.5: Boards } : 0.5',
      // One bay stops just over the parapet. The other goes a floor higher.
      'LowBay = [ size(w, h + 0.2, 0) extrude(out) Bay ] split(y) { ~1: Boards }',
      'HighBay = [ size(w, h + storey - top, 0) extrude(out) Bay ] split(y) { ~1: Boards }',
      'Bay = comp { front: BayFront | left: Dark | right: Dark | top: Dark | bottom: Dark } [ move(-0.12, h, 0) size(w + 0.24, 0.14, d + 0.12) Dark ]',
      'BayFront = split(y) { ~storey: BayFloor * | top + 0.2: Dark }',
      // The band under the lowest floor is dark, the ones between floors pale. Each wraps the bay and stands past it.
      'BayFloor ? index == 0 = split(y) { band: [ move(-0.33, 0, 0 - out) size(w + 0.66, h, out + 0.33) Dark ] | ~1: BayGlass }',
      'BayFloor = split(y) { band: [ move(-0.33, 0, 0 - out) size(w + 0.66, h, out + 0.33) Band ] | ~1: BayGlass }',
      'BayGlass = split(x) { 0.27: Dark | ~0.56: BayUp | 0.24: Dark | ~0.44: BayUp | 0.27: Dark }',
      'BayUp = split(y) { 0.14: Dark | ~1: BayWindow | 0.5: Dark }',
      // A fin's top is cut on a slope, `rake` lower at its outer edge than at the wall.
      'FinPlace = [ size(w, h + 0.67, 0) extrude(out + 0.25) slope(0, 0 - rake) Fin ] Boards',
      'Flat = split(y) { ~storey: FlatFloor * | top: Boards }',
      'FlatFloor ? index == count - 2 = split(x) { ~1: Boards | 1.1: FlatUp | ~0.9: Boards | 1.1: FlatUp | ~1.8: Boards | 1.1: FlatUp | ~0.4: Boards }',
      'FlatFloor = split(x) { ~1.4: Boards | 1.9: FlatUp | ~1: Boards } : 0.6',
      'FlatFloor = Boards : 0.4',
      'FlatUp = split(y) { 0.9: Boards | 1.5: Window | ~1: Boards }',
      // The stair: a pale tower higher than the roof, between two fins of different heights, a slot of glass a floor.
      'Tower = [ size(w, h + 2.3, 0) TowerFace ]',
      'TowerFace = split(x) { 0.8: TowerFin | ~1: TowerSlot | 0.8: TowerFin }',
      'TowerFin ? index == 0 = [ size(w, h - 0.6, 0) extrude(1.25) slope(0, 0 - rake) Fin ] Concrete',
      'TowerFin = extrude(1.25) slope(0, 0 - rake) Fin',
      'TowerSlot = split(y) { ~storey: SlotFloor * | 2.3: Concrete }',
      'SlotFloor = split(x) { ~1: Concrete | 0.42: SlotUp | ~1: Concrete }',
      'SlotUp = split(y) { 0.6: Concrete | 2: Slot | ~1: Concrete }',
      'Ground = split(x) { 0.4: Concrete | 3.3: GarageUp | 0.5: Concrete | 1.15: EntryUp | 0.4: Concrete | ~1: Yard | 0.4: Concrete }',
      'GarageUp = split(y) { 2.5: Garage | ~1: Concrete }',
      'EntryUp = split(y) { 2.3: Door | ~1: Concrete }',
      'Yard = split(y) { 1.7: Recess [ move(0, 0, 0.35) Slats ] | ~1: YardTop }',
      'YardTop = split(x) { ~2.6: YardBay * }',
      'YardBay = split(x) { ~1: Concrete | 1.6: YardUp | ~1: Concrete }',
      'YardUp = split(y) { ~1: Window | 0.35: Concrete }',
    ],
    palettes: {
      graphite: { Boards: '#6e7073', PaleBoards: '#b9a98c', Dark: '#262527', Band: '#dcdcd6', Fin: '#cbc6b8', Concrete: '#c6c4bc', Recess: '#6a6763', Slat: '#4d3d2e', Frame: '#222224', Door: '#4a5158', Garage: '#8fa3b0', Glass: '#5d7480', Deck: '#77787a' },
      sand: { Boards: '#b8a380', PaleBoards: '#6e7073', Dark: '#2c2b2d', Band: '#e4e2da', Fin: '#d6d2c6', Concrete: '#c2c0b8', Recess: '#6a6763', Slat: '#3f3a36', Frame: '#222224', Door: '#3f4347', Garage: '#8e9aa3', Glass: '#5d7480', Deck: '#7a7873' },
      steel: { Boards: '#4f5f66', PaleBoards: '#c9b48c', Dark: '#1f2225', Band: '#e2ded2', Fin: '#d9c9a8', Concrete: '#c8cac6', Recess: '#6a6763', Slat: '#5a4632', Frame: '#1c1e20', Door: '#a8552f', Garage: '#93a5ae', Glass: '#607883', Deck: '#6e7072' },
    },
    parts: {
      Boards: { type: 'geo:siding', board: 0.19, color: '@Boards' },
      PaleBoards: { type: 'geo:siding', board: 0.19, color: '@PaleBoards' },
      Slats: { type: 'geo:siding', board: 0.21, color: '@Slat', lineColor: '@Frame' },
      BayWindow: { type: 'geo:window', columns: 1, rows: 1, frame: 0.07, trim: 0, sill: 0, depth: 0.05, glassColor: '@Glass', wallColor: '@Dark', frameColor: '@Band' },
      Window: { type: 'geo:window', columns: 2, rows: 1, frame: 0.06, trim: 0, sill: 0, depth: 0.08, glassColor: '@Glass', wallColor: '@Boards', frameColor: '@Frame' },
      Slot: { type: 'geo:window', columns: 1, rows: 1, frame: 0.05, trim: 0, sill: 0, depth: 0.1, glassColor: '@Glass', wallColor: '@Concrete', frameColor: '@Frame' },
      Door: { type: 'geo:door', panels: 1, columns: 1, trim: 0, frame: 0.05, depth: 0.3, color: '@Door', wallColor: '@Concrete', frameColor: '@Frame' },
      Garage: { type: 'geo:door', panels: 5, columns: 1, glazed: 1, trim: 0, frame: 0.06, depth: 0.25, color: '@Garage', glassColor: '@Garage', wallColor: '@Concrete', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.3, color: '@Deck', wallColor: '@Boards' },
      BackDeck: { type: 'geo:deck', out: 3, stairs: 'right', steps: 1.2, color: '@Slat', frameColor: '@Frame', postColor: '@Frame', railColor: '@Frame', balusterColor: '@Frame' },
      BackDoor: { type: 'geo:door', panels: 1, columns: 2, glazed: 1, trim: 0, frame: 0.06, depth: 0.12, color: '@Frame', glassColor: '@Glass', wallColor: '@Boards', frameColor: '@Frame' },
    },
  },
  // A brick warehouse of about 1910: brick in courses, piers between the bays rising to a corbelled top, wide arched
  // windows of many small panes with stone sills, a loading door under a canopy, a raised middle to the parapet.
  warehouse: {
    about: 'A brick warehouse of about 1910: brick in courses, piers between the bays, wide arched windows of small panes with stone sills, a loading door under a canopy, corbels under a stone coping, a raised middle to the parapet.',
    notes: { base: said.base, storey: said.storey, bay: 'The width of one bay, pier to pier; a wall holds as many as fit.', pier: 'The width of a pier.' },
    width: [15, 21], depth: [16, 24], floors: [1, 3],
    params: { base: [4.4, 5], storey: [3.9, 4.4], bay: [3.6, 4.2], pier: [0.5, 0.6] },
    rules: [
      'Lot = extrude(base + floors * storey + 1.3) Mass',
      'Mass = comp { front: Front | side: Flank | top: Roof }',
      'Front = split(y) { ~1: Bays | 1.3: Top }',
      'Flank = split(y) { ~1: FlankBays | 1.3: Brick }',
      'FlankBays = split(x) { ~bay: FlankBay * | pier: Pier }',
      'FlankBay = split(x) { pier: Pier | ~1: Between }',
      // The parapet: corbels under a stone coping, and a higher piece over the middle.
      'Top = split(y) { 0.55: Corbels | ~1: Brick | 0.14: extrude(0.1) Stone } [ move(w * 0.32, h, 0) size(w * 0.36, 0.8, 0) Crest ]',
      'Crest = split(y) { ~1: Brick | 0.14: extrude(0.1) Stone }',
      'Bays = split(x) { ~bay: Bay * | pier: Pier }',
      'Bay ? index == 1 = split(x) { pier: Pier | ~1: DockBay }',
      'Bay = split(x) { pier: Pier | ~1: Between }',
      'Pier = extrude(0.14) PierBrick',
      'Between = split(y) { base: GroundHole | ~storey: UpperHole * }',
      'UpperHole = split(y) { 0.95: Brick | ~1: Window | 0.55: Brick }',
      // The second bay of the ground floor is the loading door, under a canopy hung from the wall.
      'GroundHole = split(y) { 1.15: Brick | ~1: Window | 0.7: Brick }',
      'DockBay = split(y) { base: DockHole | ~storey: UpperHole * }',
      'DockHole = split(y) { 3.3: Dock [ move(-0.3, 3.3, 0) size(w + 0.6, 0.14, 0) extrude(1.6) Canopy ] | ~1: Brick }',
    ],
    palettes: {
      red: { Brick: '#8a4f3d', PierBrick: '#7f4838', Mortar: '#a57f6e', Stone: '#cfc6b4', Frame: '#8d9a94', Dock: '#3f5a52', Canopy: '#3a3f42', Glass: '#4f6470', Deck: '#5a5a58' },
      tan: { Brick: '#9c6a4c', PierBrick: '#916045', Mortar: '#b8937c', Stone: '#d6ccb8', Frame: '#b5ab98', Dock: '#6a3a2a', Canopy: '#40403e', Glass: '#506672', Deck: '#5f5d58' },
      buff: { Brick: '#b3a58c', PierBrick: '#a89a82', Mortar: '#cabfa8', Stone: '#e6dfd0', Frame: '#39424e', Dock: '#2c3440', Canopy: '#2c3440', Glass: '#4f6470', Deck: '#66645f' },
      dark: { Brick: '#6f4038', PierBrick: '#663a33', Mortar: '#8f6a60', Stone: '#c4bcac', Frame: '#d8d2c4', Dock: '#1f2a30', Canopy: '#2a2c2e', Glass: '#4f6470', Deck: '#555553' },
    },
    parts: {
      Brick: { type: 'geo:siding', board: 0.085, bond: 0.22, color: '@Brick', lineColor: '@Mortar' },
      Corbels: { type: 'geo:cornice', out: 0.22, spacing: 0.32, scroll: 0, dentils: 0, frieze: 'plain', color: '@Brick', accentColor: '@PierBrick' },
      Window: { type: 'geo:window', columns: 5, rows: 5, arch: 0.28, frame: 0.05, trim: 0, sill: 0.12, depth: 0.22, glassColor: '@Glass', wallColor: '@Brick', frameColor: '@Frame', sillColor: '@Stone' },
      Dock: { type: 'geo:door', panels: 6, columns: 1, trim: 0, frame: 0.07, depth: 0.25, color: '@Dock', wallColor: '@Brick', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.1, color: '@Deck', wallColor: '@Brick' },
    },
  },
  // An office tower of the 1920s: a stone base with tall arched openings, a shaft of piers running unbroken past
  // dark panels and glass, three setbacks, corners of solid stone, a crown and a mast.
  tower: {
    about: 'An office tower of the 1920s: a stone base with tall arched openings, piers running unbroken past dark panels and glass, solid corners, three setbacks, a crown and a mast.',
    notes: { base: 'The height of the ground floor; the base is this and three floors.', storey: said.storey, bay: 'The width of one bay between piers.', inset: 'How far each setback steps in on every side.' },
    width: [20, 26], depth: [20, 26], floors: [18, 30],
    params: { base: [6, 7], storey: [3.6, 3.9], bay: [1.8, 2.1], inset: [1.6, 2.4] },
    rules: [
      'Lot = extrude(base + floors * storey) Mass',
      // Each setback is the lot drawn in from its edges, so it follows a lot of any shape.
      'Mass = split(y) { base + 3 * storey: Podium | ~5: [ inset(inset) Tier ] | ~2: [ inset(2 * inset) Tier ] | ~1: [ inset(3 * inset) Crown ] }',
      'Podium = comp { side: Street | top: Deck }',
      'Tier = comp { side: Facade | top: Deck }',
      'Crown = comp { side: CrownFace | top: CrownTop }',
      'CrownTop = Deck [ place(w * 0.3, h * 0.3, w * 0.4, h * 0.4) extrude(storey * 1.4) Cap ]',
      'Cap = comp { side: CapFace | top: CapTop }',
      'CapTop = Deck [ place(w * 0.425, h * 0.425, w * 0.15, h * 0.15) extrude(storey * 4) Mast ]',
      'CapFace = split(x) { ~0.9: CapFin * }',
      'CapFin ? index % 2 == 0 = extrude(0.15) Stone',
      'CapFin = Spandrel',
      'Street = split(y) { base: Arcade | 0.5: extrude(0.25) Stone | ~1: Shaft | 0.7: Band }',
      'Facade = split(y) { ~1: Shaft | 1: Band }',
      'CrownFace = split(y) { ~1: Shaft | 1.4: Band }',
      'Band = split(y) { ~1: Stone | 0.3: extrude(0.2) Stone }',
      'Arcade = split(x) { 1.6: Stone | ~bay * 2: Arch * | 1.6: Stone }',
      'Arch = split(x) { 0.55: extrude(0.2) Stone | ~1: ArchUp | 0.55: extrude(0.2) Stone }',
      'ArchUp = split(y) { ~1: Opening | 0.9: Stone }',
      // A shaft of floors: solid corners, and between them bays, each a strip of floors between two piers that run
      // its whole height. A floor is a dark panel under glass.
      'Shaft = split(x) { 1.6: Stone | ~bay: Bay * | 1.6: Stone }',
      'Bay = split(x) { 0.32: extrude(0.22) Stone | ~1: Strip | 0.32: extrude(0.22) Stone }',
      'Strip = split(y) { ~storey: BayUp * }',
      'BayUp = split(y) { 1.05: Spandrel | ~1: Glass }',
    ],
    palettes: {
      limestone: { Stone: '#cfc5b0', Spandrel: '#6f6a5c', Glass: '#3f5565', Deck: '#6a6862', Mast: '#9a958a', Frame: '#4a463e' },
      sandstone: { Stone: '#b9a48c', Spandrel: '#5f4a3a', Glass: '#3a4f5c', Deck: '#5f5a55', Mast: '#8a7a68', Frame: '#3f352c' },
      verdigris: { Stone: '#d6d3cb', Spandrel: '#3f5a56', Glass: '#415866', Deck: '#6e6e6c', Mast: '#a5a39c', Frame: '#2f4442' },
      granite: { Stone: '#a8a39a', Spandrel: '#2f3338', Glass: '#3c5262', Deck: '#5c5c5a', Mast: '#85827c', Frame: '#26282c' },
    },
    parts: {
      Deck: { type: 'geo:roof', kind: 'flat', parapet: 0.6, color: '@Deck', wallColor: '@Stone' },
      Opening: { type: 'geo:window', arch: 1, columns: 3, rows: 4, frame: 0.08, trim: 0, sill: 0, depth: 0.4, glassColor: '@Glass', wallColor: '@Stone', frameColor: '@Frame' },
    },
  },
};
