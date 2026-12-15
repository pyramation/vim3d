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
  readonly palettes: readonly Readonly<Record<string, string>>[];
  readonly parts: Readonly<Record<string, Readonly<Record<string, string | number>>>>;
}

/** An opening in a run of wall: a window of a given size with wall round it. */
const hole = (name: string, part: string, width: number, sill: number, height: number) => [
  `${name} = split(x) { ~1: Wall | ${width}: ${name}Up | ~1: Wall }`,
  `${name}Up = split(y) { ${sill}: Wall | ${height}: ${part} | ~1: Wall }`,
];
/** A cornice: a frieze with brackets under a crown that stands out. */
const cornice = [
  'Cornice = split(y) { ~1: Frieze | 0.28: extrude(crown) Trim }',
  'Frieze = split(x) { ~0.55: Bracket * }',
  'Bracket = split(x) { ~1: Trim | 0.14: extrude(crown * 0.6) Trim | ~1: Trim }',
];

export const buildingKinds: Readonly<Record<string, BuildingKind>> = {
  // A San Francisco row house of the 1880s: narrow, tall, a bay window the full height, a bracketed cornice.
  victorian: {
    width: [7, 8.5], depth: [14, 18], floors: [2, 3],
    params: { base: [2.9, 3.3], storey: [3.3, 3.7], bay: [3, 3.6], out: [0.7, 1], crown: [0.3, 0.45] },
    rules: [
      'Lot = extrude(base + floors * storey + 1) Mass',
      'Mass = comp { front: Front | side: Wall | top: Roof }',
      'Front = split(y) { ~1: Body | 1: Cornice }',
      'Body = split(x) { 0.3: Wall | ~1: Stair | bay: BayColumn | 0.3: Wall }',
      'Body = split(x) { 0.3: Wall | bay: BayColumn | ~1: Stair | 0.3: Wall }',
      'Stair = split(y) { base: Entry | ~storey: Side * }',
      'Entry = split(x) { ~1: Wall | 1.15: EntryUp | ~1: Wall }',
      'EntryUp = split(y) { 2.55: Door | ~1: Wall }',
      ...hole('Side', 'Window', 0.95, 0.75, 1.9),
      'BayColumn = extrude(out) comp { front: BayFront | left: BaySide | right: BaySide | top: Trim }',
      'BayFront = split(y) { base: BayBase | ~storey: BayFloor * }',
      'BayBase = split(y) { ~1: Wall | 0.25: extrude(0.06) Trim }',
      'BayFloor = split(x) { 0.18: Trim | ~1: BayHole | 0.18: Trim }',
      ...hole('BayHole', 'BayWindow', 1.5, 0.75, 1.9),
      'BaySide = split(y) { base: Wall | ~storey: BaySideFloor * }',
      ...hole('BaySideFloor', 'SlimWindow', 0.42, 0.75, 1.9),
      ...cornice,
      'Roof = FlatRoof : 0.45',
      'Roof = GableRoof : 0.55',
    ],
    palettes: [
      { Wall: '#8fa9b8', Trim: '#f3efe4', Door: '#7a2f2f', Tile: '#4a4540' },
      { Wall: '#d9c27a', Trim: '#f6f1e3', Door: '#2f4a3a', Tile: '#57493f' },
      { Wall: '#b98a8a', Trim: '#f4ece2', Door: '#3a3352', Tile: '#4c4444' },
      { Wall: '#8ba88a', Trim: '#f2eedd', Door: '#6b3a2a', Tile: '#4a4a44' },
      { Wall: '#6f7fa3', Trim: '#efe9da', Door: '#a8442f', Tile: '#3f3f45' },
    ],
    parts: {
      Window: { type: 'geo:window', hood: 0.2, trim: 0.11, sill: 0.1, wallColor: '@Wall', frameColor: '@Trim' },
      BayWindow: { type: 'geo:window', hood: 0.14, trim: 0.09, sill: 0.08, wallColor: '@Wall', frameColor: '@Trim' },
      SlimWindow: { type: 'geo:window', trim: 0.05, sill: 0.06, wallColor: '@Wall', frameColor: '@Trim' },
      Door: { type: 'geo:door', transom: 0.18, hood: 0.35, panels: 3, color: '@Door', wallColor: '@Wall', frameColor: '@Trim' },
      FlatRoof: { type: 'geo:roof', kind: 'flat', parapet: 0.25, color: '@Tile', wallColor: '@Wall' },
      GableRoof: { type: 'geo:roof', kind: 'gable', ridge: 'y', pitch: 36, overhang: 0.25, color: '@Tile', wallColor: '@Wall' },
    },
  },
  // The plainer house that followed, about 1905: a flat front, a square bay over the garage, a heavy cornice.
  edwardian: {
    width: [7.5, 9], depth: [14, 18], floors: [2, 2],
    params: { base: [2.8, 3.1], storey: [3.1, 3.4], out: [0.45, 0.65], crown: [0.4, 0.55] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.8) Mass',
      'Mass = comp { front: Front | side: Wall | top: Roof }',
      'Front = split(y) { base: Ground | 0.22: extrude(0.08) Trim | ~1: Upper | 0.8: Cornice }',
      'Ground = split(x) { 0.4: Wall | 1.15: EntryUp | ~1: Wall | 2.7: GarageUp | 0.4: Wall }',
      'EntryUp = split(y) { 2.35: Door | ~1: Wall }',
      'GarageUp = split(y) { 2.3: Garage | ~1: Wall }',
      'Upper = split(x) { 0.4: Wall | ~1: SideColumn | 3.7: BayColumn | 0.4: Wall }',
      'SideColumn = split(y) { ~storey: SideHole * }',
      ...hole('SideHole', 'Window', 1.05, 0.8, 1.75),
      'BayColumn = extrude(out) comp { front: BayFront | left: BaySide | right: BaySide | top: Trim | bottom: Trim }',
      'BayFront = split(y) { ~storey: BayFloor * }',
      'BayFloor = split(x) { 0.2: Wall | ~1.6: BayHole * | 0.2: Wall }',
      ...hole('BayHole', 'Window', 1.05, 0.8, 1.75),
      'BaySide = Wall',
      ...cornice,
    ],
    palettes: [
      { Wall: '#e6dcc6', Trim: '#f7f3ea', Door: '#3f3a36', Garage: '#8a8378', Tile: '#55504a' },
      { Wall: '#c9cfc4', Trim: '#f4f2ea', Door: '#5a2f2a', Garage: '#8d9188', Tile: '#4d4d4a' },
      { Wall: '#d8c4b0', Trim: '#f6efe4', Door: '#2f3f4a', Garage: '#9a8a7a', Tile: '#504740' },
      { Wall: '#bfc7d1', Trim: '#f3f3ee', Door: '#3a2f2f', Garage: '#858c95', Tile: '#474a50' },
    ],
    parts: {
      Window: { type: 'geo:window', trim: 0.08, sill: 0.09, wallColor: '@Wall', frameColor: '@Trim' },
      Door: { type: 'geo:door', glazed: 0.34, panels: 3, columns: 1, trim: 0.1, color: '@Door', wallColor: '@Wall', frameColor: '@Trim' },
      Garage: { type: 'geo:door', panels: 4, columns: 4, trim: 0.08, frame: 0.05, color: '@Garage', wallColor: '@Wall', frameColor: '@Trim' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.3, color: '@Tile', wallColor: '@Wall' },
    },
  },
  // A Georgian town house: brick, an odd number of even bays, the door in the middle, a stone band, a hipped roof.
  georgian: {
    width: [10.5, 12.5], depth: [9, 11], floors: [1, 2],
    params: { base: [3.3, 3.6], storey: [3.1, 3.4], bay: [2.1, 2.3], crown: [0.25, 0.35] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.5) Mass',
      'Mass = comp { front: Front | side: Flank | top: Roof }',
      'Front = split(y) { base: Ground | 0.2: extrude(0.06) Trim | ~storey: Floor * | 0.5: extrude(crown) Trim }',
      'Flank = split(y) { ~1: Wall | 0.5: extrude(crown) Trim }',
      'Floor = split(x) { 0.5: Wall | ~bay: Bay * | 0.5: Wall }',
      'Ground = split(x) { 0.5: Wall | ~bay: GroundBay * | 0.5: Wall }',
      'GroundBay ? index == floor(count / 2) = Entry',
      'GroundBay = GroundHole',
      'Entry = split(x) { ~1: Wall | 1.2: EntryUp | ~1: Wall }',
      'EntryUp = split(y) { 2.75: Door | ~1: Wall }',
      ...hole('GroundHole', 'Window', 1.1, 0.85, 1.9),
      ...hole('Bay', 'Window', 1.1, 0.8, 1.8),
    ],
    palettes: [
      { Wall: '#9a5a45', Trim: '#efe9dc', Door: '#1f2f26', Tile: '#4a4f55' },
      { Wall: '#a86b52', Trim: '#f2eee4', Door: '#1e2a45', Tile: '#454a50' },
      { Wall: '#c7b89c', Trim: '#f5f2ea', Door: '#5a1f1f', Tile: '#50545a' },
    ],
    parts: {
      Window: { type: 'geo:window', columns: 3, rows: 4, frame: 0.05, trim: 0.06, sill: 0.08, depth: 0.1, wallColor: '@Wall', frameColor: '@Trim' },
      Door: { type: 'geo:door', arch: 1, panels: 3, hood: 0, trim: 0.16, color: '@Door', wallColor: '@Wall', frameColor: '@Trim' },
      Roof: { type: 'geo:roof', kind: 'hip', pitch: 30, overhang: 0.3, color: '@Tile' },
    },
  },
  // A modern house: plain walls, long bands of glass, a flat roof.
  modern: {
    width: [8, 11], depth: [11, 15], floors: [1, 2],
    params: { base: [2.9, 3.1], storey: [3, 3.3], pane: [1.8, 2.6] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.35) Mass',
      'Mass = comp { front: Front | side: Wall | top: Roof }',
      'Front = split(y) { base: Ground | ~storey: Floor * | 0.35: Wall }',
      'Ground = split(x) { 0.5: Wall | 3: GarageUp | ~1: Clad | 1.2: EntryUp | 0.6: Wall }',
      'GarageUp = split(y) { 2.3: Garage | ~1: Wall }',
      'EntryUp = split(y) { 2.4: Door | ~1: Clad }',
      'Floor = split(y) { 0.7: Wall | ~1: Band | 0.35: Wall } : 0.6',
      'Floor = split(y) { 0.15: Wall | ~1: Band | 0.3: Wall } : 0.4',
      'Band = split(x) { 0.5: Wall | ~pane: Window * | 0.5: Wall } : 0.5',
      'Band = split(x) { 0.5: Wall | ~pane: Window * | ~pane * 1.2: Clad | 0.5: Wall } : 0.5',
    ],
    palettes: [
      { Wall: '#eeeeea', Clad: '#8a6a4a', Frame: '#2a2a2c', Door: '#8a6a4a', Garage: '#3a3a3c', Deck: '#77787a' },
      { Wall: '#3c3f44', Clad: '#a98a62', Frame: '#18181a', Door: '#a98a62', Garage: '#2c2e32', Deck: '#6a6b6e' },
      { Wall: '#d9d4c8', Clad: '#4a5a52', Frame: '#2a2a2c', Door: '#4a5a52', Garage: '#55565a', Deck: '#7a7873' },
    ],
    parts: {
      Window: { type: 'geo:window', rows: 1, columns: 1, frame: 0.04, trim: 0, sill: 0, depth: 0.18, wallColor: '@Wall', frameColor: '@Frame' },
      Door: { type: 'geo:door', panels: 1, columns: 1, trim: 0, frame: 0.04, color: '@Door', wallColor: '@Wall', frameColor: '@Frame' },
      Garage: { type: 'geo:door', panels: 5, columns: 1, trim: 0, frame: 0.04, color: '@Garage', wallColor: '@Wall', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.2, color: '@Deck', wallColor: '@Wall' },
    },
  },
  // A city block of flats built since 2000: boarded walls, glazed bays in dark frames that stand out from the wall
  // with a pale band at every floor, a pale fin beside each, and a concrete ground floor with the garage.
  contemporary: {
    width: [15, 21], depth: [16, 22], floors: [3, 4],
    params: { base: [3.2, 3.6], storey: [3, 3.2], bay: [3.2, 3.8], out: [0.7, 1], pane: [2.4, 3] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.4) Mass',
      'Mass = comp { front: Front | side: Boards | top: Roof }',
      'Front = split(y) { base: Ground | ~1: Upper }',
      'Upper = split(x) { 0.5: extrude(out + 0.3) Fin | bay: Tower | ~1: Middle | bay: Tower | 0.5: extrude(out + 0.3) Fin } : 0.6',
      'Upper = split(x) { 0.5: extrude(out + 0.3) Fin | bay: Tower | ~1: Middle } : 0.2',
      'Upper = split(x) { ~1: Middle | bay: Tower | 0.5: extrude(out + 0.3) Fin } : 0.2',
      'Tower = extrude(out) comp { front: TowerFront | left: Frame | right: Frame | top: Band | bottom: Frame }',
      'TowerFront = split(y) { ~storey: TowerFloor * | 0.4: Frame }',
      'TowerFloor = split(y) { 0.32: extrude(0.16) Band | ~1: TowerHole }',
      'TowerHole = split(x) { 0.32: Frame | ~1: TowerUp | 0.32: Frame }',
      'TowerUp = split(y) { 0.3: Frame | ~1: BayWindow | 0.3: Frame }',
      'Middle = split(y) { ~storey: MiddleFloor * | 0.4: Boards }',
      'MiddleFloor = split(x) { ~pane: MiddleBay * }',
      'MiddleBay = split(x) { ~1: Boards | 1.25: MiddleUp | ~1: Boards }',
      'MiddleUp = split(y) { 0.85: Boards | 1.7: Window | ~1: Boards }',
      'Ground = split(x) { 0.5: Concrete | 3.2: GarageUp | 0.5: Concrete | 1.1: EntryUp | ~1: LowBoards | 0.5: Concrete }',
      'GarageUp = split(y) { 2.5: Garage | ~1: Concrete }',
      'EntryUp = split(y) { 2.3: Door | ~1: Concrete }',
    ],
    palettes: [
      { Boards: '#6c6863', LowBoards: '#8c8270', Frame: '#57504f', Band: '#efede6', Fin: '#efede6', Concrete: '#c4c8c6', Door: '#5c6670', Garage: '#8fa3b0', Glass: '#a9c3d4', Deck: '#77787a' },
      { Boards: '#c9b48c', LowBoards: '#8d8272', Frame: '#3f4347', Band: '#f1efe8', Fin: '#f1efe8', Concrete: '#bfc2c0', Door: '#3f4347', Garage: '#8e9aa3', Glass: '#a9c3d4', Deck: '#7a7873' },
      { Boards: '#4f5f66', LowBoards: '#9a8f7c', Frame: '#2f3438', Band: '#e9e6dc', Fin: '#d9c9a8', Concrete: '#c8cac6', Door: '#a8552f', Garage: '#93a5ae', Glass: '#b3cad8', Deck: '#6e7072' },
    ],
    parts: {
      Boards: { type: 'geo:siding', board: 0.19, color: '@Boards' },
      LowBoards: { type: 'geo:siding', board: 0.19, color: '@LowBoards' },
      BayWindow: { type: 'geo:window', columns: 2, rows: 1, frame: 0.07, trim: 0, sill: 0, depth: 0.1, glassColor: '@Glass', wallColor: '@Frame', frameColor: '@Band' },
      Window: { type: 'geo:window', columns: 1, rows: 1, frame: 0.05, trim: 0, sill: 0.04, depth: 0.1, glassColor: '@Glass', wallColor: '@Boards', frameColor: '@Frame' },
      Door: { type: 'geo:door', panels: 1, columns: 1, trim: 0, frame: 0.05, color: '@Door', wallColor: '@Concrete', frameColor: '@Frame' },
      Garage: { type: 'geo:door', panels: 5, columns: 1, glazed: 1, trim: 0, frame: 0.06, color: '@Garage', glassColor: '@Garage', wallColor: '@Concrete', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.3, color: '@Deck', wallColor: '@Boards' },
    },
  },
  // A brick warehouse: tall storeys, piers between the bays, wide windows of many small panes.
  warehouse: {
    width: [14, 20], depth: [16, 24], floors: [1, 3],
    params: { base: [4.2, 4.8], storey: [3.8, 4.3], bay: [3.6, 4.2], crown: [0.15, 0.25] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.9) Mass',
      'Mass = comp { front: Front | side: Flank | top: Roof }',
      'Front = split(y) { base: Ground | ~storey: Floor * | 0.9: Top }',
      'Flank = split(y) { base: Wall | ~storey: Floor * | 0.9: Top }',
      'Top = split(y) { ~1: Wall | 0.25: extrude(crown) Trim }',
      'Floor = split(x) { ~bay: Bay * | 0.45: extrude(0.12) Wall }',
      'Bay = split(x) { 0.45: extrude(0.12) Wall | ~1: BayHole }',
      'BayHole = split(y) { 0.9: Wall | ~1: Window | 0.5: Wall }',
      'Ground = split(x) { ~bay: GroundBay * | 0.45: extrude(0.12) Wall }',
      // One bay of the ground floor is the loading door.
      'GroundBay ? index == 1 = split(x) { 0.45: extrude(0.12) Wall | ~1: DockUp }',
      'GroundBay = split(x) { 0.45: extrude(0.12) Wall | ~1: GroundHole }',
      'DockUp = split(y) { ~1: Dock | 0.6: Wall }',
      'GroundHole = split(y) { 1.1: Wall | ~1: Window | 0.6: Wall }',
    ],
    palettes: [
      { Wall: '#8a4f3d', Trim: '#c9bfae', Frame: '#7d8a84', Dock: '#3f5a52', Deck: '#5a5a58' },
      { Wall: '#9c6a4c', Trim: '#d2c8b6', Frame: '#b5ab98', Dock: '#6a3a2a', Deck: '#5f5d58' },
      { Wall: '#b8ab94', Trim: '#e6dfd0', Frame: '#e6dfd0', Dock: '#2c3440', Deck: '#66645f' },
    ],
    parts: {
      Window: { type: 'geo:window', columns: 4, rows: 5, arch: 0.3, frame: 0.05, trim: 0, sill: 0.1, depth: 0.2, wallColor: '@Wall', frameColor: '@Frame', sillColor: '@Trim' },
      Dock: { type: 'geo:door', panels: 6, columns: 1, trim: 0, frame: 0.06, depth: 0.2, color: '@Dock', wallColor: '@Wall', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.5, color: '@Deck', wallColor: '@Wall' },
    },
  },
  // An office tower of the 1920s: a base, a shaft and a top, each set back from the one below.
  tower: {
    width: [18, 24], depth: [18, 24], floors: [14, 26],
    params: { base: [5, 6], storey: [3.5, 3.8], bay: [1.7, 2.1], inset: [1.4, 2.4] },
    rules: [
      'Lot = extrude(base + floors * storey) Mass',
      'Mass = split(y) { base + 3 * storey: Podium | ~3: [ move(inset, 0, inset) size(w - 2 * inset, h, d - 2 * inset) Tier ] | ~1: [ move(2 * inset, 0, 2 * inset) size(w - 4 * inset, h, d - 4 * inset) Tier ] }',
      'Tier = comp { side: Facade | top: Deck }',
      'Podium = comp { side: Street | top: Deck }',
      'Street = split(y) { base: Arcade | ~storey: Floor * | 0.5: Stone }',
      'Facade = split(y) { ~storey: Floor * | 0.9: Stone }',
      'Arcade = split(x) { 0.6: Stone | ~bay * 2: Arch * | 0.6: Stone }',
      'Arch = split(x) { 0.5: Stone | ~1: ArchUp | 0.5: Stone }',
      'ArchUp = split(y) { ~1: Glass | 0.8: Stone }',
      'Floor = split(x) { 0.6: Stone | ~bay: Bay * | 0.6: Stone }',
      'Bay = split(x) { 0.3: extrude(0.1) Stone | ~1: BayUp | 0.3: extrude(0.1) Stone }',
      'BayUp = split(y) { 0.9: Spandrel | ~1: Glass }',
    ],
    palettes: [
      { Stone: '#cfc5b0', Spandrel: '#8f8672', Glass: '#2d4050', Deck: '#6a6862' },
      { Stone: '#b9a48c', Spandrel: '#6f5a48', Glass: '#26343f', Deck: '#5f5a55' },
      { Stone: '#d6d3cb', Spandrel: '#4f6a66', Glass: '#2a3a48', Deck: '#6e6e6c' },
    ],
    parts: { Deck: { type: 'geo:roof', kind: 'flat', parapet: 0.6, color: '@Deck', wallColor: '@Stone' } },
  },
};
