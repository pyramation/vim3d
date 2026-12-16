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
export const buildingKinds: Readonly<Record<string, BuildingKind>> = {
  // A San Francisco row house of the 1880s: narrow, tall, a bay window the full height, a bracketed cornice.
  victorian: {
    width: [7.4, 8.4], depth: [14, 18], floors: [2, 2],
    params: { base: [2.5, 2.9], storey: [3.5, 3.9], bay: [3.2, 3.6], out: [0.7, 0.85], cant: [0.75, 0.9], crown: [0.42, 0.52] },
    rules: [
      'Lot = extrude(base + floors * storey + 1.15) Mass',
      'Mass = comp { front: Front | side: Wall | top: Top }',
      // Boards up both corners, and between them the stair side and the bay side, either way round.
      'Front = split(x) { 0.18: Corner | ~1: StairSide | bay: BaySide | 0.18: Corner }',
      'Front = split(x) { 0.18: Corner | bay: BaySide | ~1: StairSide | 0.18: Corner }',
      'Corner = split(y) { base: Base | ~1: extrude(0.05) Trim }',
      'StairSide = split(y) { base: Stoop | 0.16: extrude(0.07) Trim | storey - 0.16: EntryFloor | ~storey: SideFloor * | 1.15: Cornice }',
      'Stoop = split(x) { ~1: Base | 1.7: Stairs | ~1: Base }',
      'EntryFloor = split(x) { ~1: Wall | 1.7: EntryBay | ~1: Wall }',
      'EntryBay = split(y) { 3.05: Porch | ~1: Wall }',
      'Porch = Portico split(x) { 0.28: Wall | ~1: DoorUp | 0.28: Wall }',
      'DoorUp = split(y) { 2.62: Door | ~1: Wall }',
      'SideFloor = split(y) { 0.16: extrude(0.07) Trim | ~1: SideHole }',
      ...hole('SideHole', 'Window', 0.95, 0.72, 2.05),
      'BaySide = split(y) { base: GarageWall | ~1: BayUp }',
      'GarageWall = split(x) { ~1: Base | 2.5: GarageUp | ~1: Base }',
      'GarageUp = split(y) { 2.1: Garage | ~1: Base }',
      'BayUp = bay(out, cant) { front: BayFace | side: BayFace | top: Trim | bottom: Trim }',
      'BayFace = split(y) { ~storey: BayFloor * | 1.15: Cornice }',
      'BayFloor = split(y) { 0.16: extrude(0.07) Trim | 0.68: Apron | ~1: BayWin | 0.34: Wall }',
      'Apron = split(x) { 0.1: Wall | ~1: Panel | 0.1: Wall }',
      'BayWin = split(x) { 0.13: extrude(0.08) Trim | ~1: BayWindow | 0.13: extrude(0.08) Trim }',
      'Top = FlatRoof [ move(w * 0.62, h * 0.3, 0) size(0.75, 0.6, 0) Chimney ] : 0.5',
      'Top = GableRoof [ move(w * 0.12, h * 0.3, 0) size(0.75, 0.6, 0) Chimney ] : 0.5',
    ],
    palettes: [
      { Wall: '#7f9bb0', Trim: '#f3efe4', Accent: '#3f5a72', Glass: '#566b78', Door: '#7a2f2f', Base: '#8c8a84', Tile: '#4a4540', Brick: '#8a4f3d' },
      { Wall: '#d6bc6a', Trim: '#f6f1e3', Accent: '#a8552f', Glass: '#566b78', Door: '#2f4a3a', Base: '#938c80', Tile: '#57493f', Brick: '#8a4f3d' },
      { Wall: '#b3848a', Trim: '#f4ece2', Accent: '#6a3a4a', Glass: '#566b78', Door: '#3a3352', Base: '#8f8884', Tile: '#4c4444', Brick: '#7f4a3a' },
      { Wall: '#86a488', Trim: '#f2eedd', Accent: '#3f5f48', Glass: '#566b78', Door: '#6b3a2a', Base: '#8a8a82', Tile: '#4a4a44', Brick: '#8a4f3d' },
      { Wall: '#6d7ea6', Trim: '#efe9da', Accent: '#c9a24a', Glass: '#566b78', Door: '#a8442f', Base: '#86888c', Tile: '#3f3f45', Brick: '#7a4636' },
      { Wall: '#e3d8c4', Trim: '#fbf8f0', Accent: '#5f7f86', Glass: '#566b78', Door: '#27455a', Base: '#9a958c', Tile: '#55504a', Brick: '#8a4f3d' },
    ],
    parts: {
      Window: { type: 'geo:window', hood: 0.24, pediment: 1, trim: 0.13, sill: 0.11, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', trimColor: '@Trim' },
      BayWindow: { type: 'geo:window', trim: 0, sill: 0.07, depth: 0.1, frame: 0.07, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim', sillColor: '@Trim', trimColor: '@Trim' },
      Panel: { type: 'geo:panel', color: '@Accent', frameColor: '@Trim' },
      Cornice: { type: 'geo:cornice', out: 0.46, color: '@Trim', accentColor: '@Accent' },
      Stairs: { type: 'geo:stairs', color: '#b3aea4', wallColor: '@Base', trimColor: '@Trim' },
      Portico: { type: 'geo:portico', out: 0.95, color: '@Trim' },
      Door: { type: 'geo:door', transom: 0.2, panels: 3, trim: 0.1, depth: 0.2, color: '@Door', wallColor: '@Wall', frameColor: '@Trim' },
      Garage: { type: 'geo:door', panels: 3, columns: 4, trim: 0.09, frame: 0.05, color: '@Accent', wallColor: '@Base', frameColor: '@Trim' },
      Chimney: { type: 'geo:chimney', height: 2.6, color: '@Brick' },
      FlatRoof: { type: 'geo:roof', kind: 'flat', parapet: 0.2, color: '@Tile', wallColor: '@Wall' },
      GableRoof: { type: 'geo:roof', kind: 'gable', ridge: 'y', pitch: 40, overhang: 0.3, color: '@Tile', wallColor: '@Wall', gableColor: '@Accent', trimColor: '@Trim' },
    },
  },
  // The house that followed, about 1905: a flat, classical front. An angled bay over the garage with two windows
  // on its face, the door set back behind two columns, a band over the ground floor, a deep cornice straight across.
  edwardian: {
    width: [7.6, 8.8], depth: [14, 18], floors: [2, 2],
    params: { base: [2.9, 3.2], storey: [3.2, 3.5], wide: [3.9, 4.3], out: [0.6, 0.75], cut: [0.55, 0.7], crown: [0.5, 0.6] },
    rules: [
      'Lot = extrude(base + 0.22 + floors * storey + 1) Mass',
      'Mass = comp { front: Front | side: Wall | top: Roof }',
      'Front = split(y) { ~1: Body | 1: Cornice }',
      'Body = split(x) { 0.28: Corner | ~1: EntrySide | wide: BaySide | 0.28: Corner }',
      'Body = split(x) { 0.28: Corner | wide: BaySide | ~1: EntrySide | 0.28: Corner }',
      'Corner = split(y) { base: Base | ~1: extrude(0.06) Trim }',
      'EntrySide = split(y) { base: EntryGround | 0.22: extrude(0.1) Trim | ~storey: SideFloor * }',
      'EntryGround = split(x) { ~1: Base | 1.8: Porch | ~1: Base }',
      'Porch = Portico [ size(w, 0.36, 0) Steps ] split(x) { 0.32: Base | ~1: DoorUp | 0.32: Base }',
      'DoorUp = split(y) { 0.36: Base | 2.3: Door | ~1: Base }',
      'SideFloor = SideHole',
      ...hole('SideHole', 'Window', 1.05, 0.8, 1.85),
      'BaySide = split(y) { base: GarageGround | 0.22: extrude(0.1) Trim | ~1: BayUp }',
      'GarageGround = split(x) { ~1: Base | 2.6: GarageUp | ~1: Base }',
      'GarageUp = split(y) { 2.2: Garage | ~1: Base }',
      'BayUp = bay(out, cut) { front: BayFront | side: BayCheek | top: Trim | bottom: Trim }',
      'BayFront = split(y) { ~storey: BayFloor * }',
      'BayFloor = split(y) { 0.72: Apron | ~1: BayPair | 0.42: BayHead }',
      'Apron = split(x) { 0.1: Wall | ~1: Panel * | 0.1: Wall }',
      'BayPair = split(x) { 0.14: extrude(0.07) Trim | ~1: BayWindow | 0.14: extrude(0.07) Trim | ~1: BayWindow | 0.14: extrude(0.07) Trim }',
      'BayHead = split(y) { ~1: Wall | 0.12: extrude(0.08) Trim }',
      'BayCheek = split(y) { ~storey: CheekFloor * }',
      'CheekFloor = split(y) { 0.72: Wall | ~1: CheekPair | 0.42: BayHead }',
      'CheekPair = split(x) { 0.1: extrude(0.07) Trim | ~1: BayWindow | 0.1: extrude(0.07) Trim }',
    ],
    palettes: [
      { Wall: '#e3d9c3', Trim: '#f7f3ea', Accent: '#cfc3a8', Door: '#3f3a36', Base: '#b9b2a2', Glass: '#566b78', Tile: '#55504a' },
      { Wall: '#c3cbc0', Trim: '#f4f2ea', Accent: '#a9b4a6', Door: '#5a2f2a', Base: '#9da39a', Glass: '#566b78', Tile: '#4d4d4a' },
      { Wall: '#d5bfa8', Trim: '#f6efe4', Accent: '#bfa58a', Door: '#2f3f4a', Base: '#a99a88', Glass: '#566b78', Tile: '#504740' },
      { Wall: '#b9c2cf', Trim: '#f3f3ee', Accent: '#9aa5b5', Door: '#3a2f2f', Base: '#959ca6', Glass: '#566b78', Tile: '#474a50' },
      { Wall: '#e9e4d8', Trim: '#fbf9f2', Accent: '#8a9a8c', Door: '#274a3a', Base: '#b5b0a4', Glass: '#566b78', Tile: '#55524c' },
    ],
    parts: {
      Window: { type: 'geo:window', hood: 0.16, trim: 0.11, sill: 0.1, depth: 0.14, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim' },
      BayWindow: { type: 'geo:window', trim: 0, sill: 0.07, depth: 0.1, frame: 0.07, glassColor: '@Glass', wallColor: '@Wall', frameColor: '@Trim' },
      Panel: { type: 'geo:panel', color: '@Accent', frameColor: '@Trim' },
      Cornice: { type: 'geo:cornice', out: 0.55, spacing: 0.9, color: '@Trim', accentColor: '@Accent' },
      Portico: { type: 'geo:portico', out: 0.5, column: 0.2, pediment: 0, color: '@Trim' },
      Steps: { type: 'geo:stairs', landing: 0.5, tread: 0.3, wall: 0, color: '#b3aea4' },
      Door: { type: 'geo:door', glazed: 0.34, panels: 3, columns: 1, trim: 0.08, depth: 0.5, glassColor: '@Glass', color: '@Door', wallColor: '@Base', frameColor: '@Trim' },
      Garage: { type: 'geo:door', panels: 4, columns: 4, trim: 0.08, frame: 0.05, depth: 0.2, color: '@Accent', wallColor: '@Base', frameColor: '@Trim' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.3, color: '@Tile', wallColor: '@Wall' },
    },
  },
  // A Georgian house: brick laid in courses, an odd number of even bays of twelve-paned windows with shutters, the
  // door in the middle up three steps under a porch with a gable, stone blocks up the corners, a band between the
  // floors, a cornice under the eaves, a hipped roof with a chimney at each end.
  georgian: {
    width: [11.5, 13.5], depth: [9, 11], floors: [1, 2],
    params: { base: [3.5, 3.8], storey: [3.2, 3.5], bay: [2.2, 2.4], crown: [0.3, 0.4] },
    rules: [
      'Lot = extrude(base + 0.22 + floors * storey + 0.6) Mass',
      'Mass = comp { front: Front | side: Flank | top: Top }',
      'Top = Roof [ move(0.5, h * 0.4, 0) size(0.9, 0.7, 0) Chimney ] [ move(w - 1.4, h * 0.4, 0) size(0.9, 0.7, 0) Chimney ]',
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
    palettes: [
      { Brick: '#93523f', Mortar: '#b08a78', Stone: '#e6dfd0', Trim: '#f2eee4', Shutter: '#1f3328', Door: '#1f3328', Glass: '#566b78', Tile: '#454a50' },
      { Brick: '#a2634a', Mortar: '#bf9a86', Stone: '#eae4d6', Trim: '#f4f0e6', Shutter: '#1e2a45', Door: '#1e2a45', Glass: '#566b78', Tile: '#404448' },
      { Brick: '#8a4a3c', Mortar: '#a88272', Stone: '#ddd6c6', Trim: '#f0ece2', Shutter: '#2a2a2c', Door: '#5a1f1f', Glass: '#566b78', Tile: '#4a4f55' },
      { Brick: '#c4b496', Mortar: '#d6cab2', Stone: '#f0ece0', Trim: '#f7f4ec', Shutter: '#3f5a52', Door: '#5a1f1f', Glass: '#566b78', Tile: '#50545a' },
    ],
    parts: {
      Brick: { type: 'geo:siding', board: 0.085, color: '@Brick', lineColor: '@Mortar' },
      Shutter: { type: 'geo:siding', board: 0.07, color: '@Shutter' },
      Window: { type: 'geo:window', columns: 3, rows: 4, frame: 0.05, trim: 0.05, sill: 0.09, depth: 0.12, glassColor: '@Glass', wallColor: '@Brick', frameColor: '@Trim', sillColor: '@Stone' },
      Door: { type: 'geo:door', panels: 3, transom: 0.16, trim: 0.1, depth: 0.25, glassColor: '@Glass', color: '@Door', wallColor: '@Brick', frameColor: '@Trim' },
      Portico: { type: 'geo:portico', out: 1.1, column: 0.2, pediment: 1, color: '@Trim' },
      Steps: { type: 'geo:stairs', landing: 1.15, tread: 0.3, wall: 0, color: '@Stone' },
      Cornice: { type: 'geo:cornice', out: 0.35, spacing: 0.5, color: '@Trim', accentColor: '@Trim' },
      Chimney: { type: 'geo:chimney', height: 4.2, color: '@Brick' },
      Roof: { type: 'geo:roof', kind: 'hip', pitch: 32, overhang: 0.35, color: '@Tile' },
    },
  },
  // A modern house: a rendered box that stands out over the ground floor with glass from floor to ceiling, beside it
  // a boarded wall set back with a balcony and a glass rail at every floor, a glass room on the roof.
  modern: {
    width: [9.5, 12], depth: [11, 15], floors: [1, 2],
    params: { base: [2.9, 3.1], storey: [3.1, 3.3], pane: [1.2, 1.5], out: [0.9, 1.3] },
    rules: [
      'Lot = extrude(base + floors * storey + 0.35) Mass',
      'Mass = comp { front: Front | side: Render | top: Roof } [ move(w * 0.42, h, d * 0.3) size(w * 0.5, 2.7, d * 0.45) Room ]',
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
    palettes: [
      { Render: '#eeeeea', Clad: '#8a6a4a', Frame: '#2a2a2c', Slab: '#dcdcd8', Soffit: '#8a6a4a', Door: '#6f5238', Garage: '#3a3a3c', Glass: '#5d7480', Deck: '#77787a' },
      { Render: '#3c3f44', Clad: '#a98a62', Frame: '#18181a', Slab: '#2c2e32', Soffit: '#a98a62', Door: '#a98a62', Garage: '#2c2e32', Glass: '#607883', Deck: '#6a6b6e' },
      { Render: '#d9d4c8', Clad: '#4a5a52', Frame: '#2a2a2c', Slab: '#c9c4b8', Soffit: '#4a5a52', Door: '#a8552f', Garage: '#55565a', Glass: '#5d7480', Deck: '#7a7873' },
      { Render: '#f4f2ec', Clad: '#2f3336', Frame: '#1c1c1e', Slab: '#e2e0da', Soffit: '#b08a5a', Door: '#b08a5a', Garage: '#2f3336', Glass: '#5a7480', Deck: '#707274' },
    ],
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
    width: [19, 23], depth: [18, 24], floors: [2, 3],
    params: {
      base: [3.3, 3.7], storey: [3.15, 3.35], top: [0.6, 0.75], low: [2.5, 2.9], high: [2.6, 3], out: [0.85, 1.05],
      fin: [0.5, 0.65], band: [0.42, 0.5], tower: [2.5, 2.9],
    },
    rules: [
      'Lot = extrude(base + floors * storey + top) Mass',
      // A smaller box on the roof, set back, so the skyline is not one line.
      'Mass = comp { front: Front | side: Boards | top: Roof } [ move(w * 0.3, h, d * 0.25) size(w * 0.45, storey * 0.9, d * 0.5) Upper ]',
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
      'FinPlace = [ size(w, h + 0.67, 0) extrude(out + 0.25) Fin ] Boards',
      'Flat = split(y) { ~storey: FlatFloor * | top: Boards }',
      'FlatFloor ? index == count - 2 = split(x) { ~1: Boards | 1.1: FlatUp | ~0.9: Boards | 1.1: FlatUp | ~1.8: Boards | 1.1: FlatUp | ~0.4: Boards }',
      'FlatFloor = split(x) { ~1.4: Boards | 1.9: FlatUp | ~1: Boards } : 0.6',
      'FlatFloor = Boards : 0.4',
      'FlatUp = split(y) { 0.9: Boards | 1.5: Window | ~1: Boards }',
      // The stair: a pale tower higher than the roof, between two fins of different heights, a slot of glass a floor.
      'Tower = [ size(w, h + 2.3, 0) TowerFace ]',
      'TowerFace = split(x) { 0.8: TowerFin | ~1: TowerSlot | 0.8: TowerFin }',
      'TowerFin ? index == 0 = [ size(w, h - 0.6, 0) extrude(1.25) Fin ] Concrete',
      'TowerFin = extrude(1.25) Fin',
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
    palettes: [
      { Boards: '#6e7073', PaleBoards: '#b9a98c', Dark: '#262527', Band: '#dcdcd6', Fin: '#cbc6b8', Concrete: '#c6c4bc', Recess: '#6a6763', Slat: '#4d3d2e', Frame: '#222224', Door: '#4a5158', Garage: '#8fa3b0', Glass: '#5d7480', Deck: '#77787a' },
      { Boards: '#b8a380', PaleBoards: '#6e7073', Dark: '#2c2b2d', Band: '#e4e2da', Fin: '#d6d2c6', Concrete: '#c2c0b8', Recess: '#6a6763', Slat: '#3f3a36', Frame: '#222224', Door: '#3f4347', Garage: '#8e9aa3', Glass: '#5d7480', Deck: '#7a7873' },
      { Boards: '#4f5f66', PaleBoards: '#c9b48c', Dark: '#1f2225', Band: '#e2ded2', Fin: '#d9c9a8', Concrete: '#c8cac6', Recess: '#6a6763', Slat: '#5a4632', Frame: '#1c1e20', Door: '#a8552f', Garage: '#93a5ae', Glass: '#607883', Deck: '#6e7072' },
    ],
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
    },
  },
  // A brick warehouse of about 1910: brick in courses, piers between the bays rising to a corbelled top, wide arched
  // windows of many small panes with stone sills, a loading door under a canopy, a raised middle to the parapet.
  warehouse: {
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
    palettes: [
      { Brick: '#8a4f3d', PierBrick: '#7f4838', Mortar: '#a57f6e', Stone: '#cfc6b4', Frame: '#8d9a94', Dock: '#3f5a52', Canopy: '#3a3f42', Glass: '#4f6470', Deck: '#5a5a58' },
      { Brick: '#9c6a4c', PierBrick: '#916045', Mortar: '#b8937c', Stone: '#d6ccb8', Frame: '#b5ab98', Dock: '#6a3a2a', Canopy: '#40403e', Glass: '#506672', Deck: '#5f5d58' },
      { Brick: '#b3a58c', PierBrick: '#a89a82', Mortar: '#cabfa8', Stone: '#e6dfd0', Frame: '#39424e', Dock: '#2c3440', Canopy: '#2c3440', Glass: '#4f6470', Deck: '#66645f' },
      { Brick: '#6f4038', PierBrick: '#663a33', Mortar: '#8f6a60', Stone: '#c4bcac', Frame: '#d8d2c4', Dock: '#1f2a30', Canopy: '#2a2c2e', Glass: '#4f6470', Deck: '#555553' },
    ],
    parts: {
      Brick: { type: 'geo:siding', board: 0.085, color: '@Brick', lineColor: '@Mortar' },
      Corbels: { type: 'geo:cornice', out: 0.22, spacing: 0.32, color: '@Brick', accentColor: '@PierBrick' },
      Window: { type: 'geo:window', columns: 5, rows: 5, arch: 0.28, frame: 0.05, trim: 0, sill: 0.12, depth: 0.22, glassColor: '@Glass', wallColor: '@Brick', frameColor: '@Frame', sillColor: '@Stone' },
      Dock: { type: 'geo:door', panels: 6, columns: 1, trim: 0, frame: 0.07, depth: 0.25, color: '@Dock', wallColor: '@Brick', frameColor: '@Frame' },
      Roof: { type: 'geo:roof', kind: 'flat', parapet: 0.1, color: '@Deck', wallColor: '@Brick' },
    },
  },
  // An office tower of the 1920s: a stone base with tall arched openings, a shaft of piers running unbroken past
  // dark panels and glass, three setbacks, corners of solid stone, a crown and a mast.
  tower: {
    width: [20, 26], depth: [20, 26], floors: [18, 30],
    params: { base: [6, 7], storey: [3.6, 3.9], bay: [1.8, 2.1], inset: [1.6, 2.4] },
    rules: [
      'Lot = extrude(base + floors * storey) Mass',
      'Mass = split(y) { base + 3 * storey: Podium | ~5: [ move(inset, 0, inset) size(w - 2 * inset, h, d - 2 * inset) Tier ] | ~2: [ move(2 * inset, 0, 2 * inset) size(w - 4 * inset, h, d - 4 * inset) Tier ] | ~1: [ move(3 * inset, 0, 3 * inset) size(w - 6 * inset, h, d - 6 * inset) Crown ] }',
      'Podium = comp { side: Street | top: Deck }',
      'Tier = comp { side: Facade | top: Deck }',
      'Crown = comp { side: CrownFace | top: Deck } [ move(w * 0.3, h, d * 0.3) size(w * 0.4, storey * 1.4, d * 0.4) Cap ] [ move(w * 0.47, h + storey * 1.4, d * 0.47) size(w * 0.06, storey * 4, d * 0.06) Mast ]',
      'Cap = comp { side: CapFace | top: Deck }',
      'CapFace = split(x) { ~0.9: CapFin * }',
      'CapFin ? index % 2 == 0 = extrude(0.15) Stone',
      'CapFin = Spandrel',
      'Street = split(y) { base: Arcade | 0.5: extrude(0.25) Stone | ~storey: Floor * | 0.7: Band }',
      'Facade = split(y) { ~storey: Floor * | 1: Band }',
      'CrownFace = split(y) { ~storey: Floor * | 1.4: Band }',
      'Band = split(y) { ~1: Stone | 0.3: extrude(0.2) Stone }',
      'Arcade = split(x) { 1.6: Stone | ~bay * 2: Arch * | 1.6: Stone }',
      'Arch = split(x) { 0.55: extrude(0.2) Stone | ~1: ArchUp | 0.55: extrude(0.2) Stone }',
      'ArchUp = split(y) { ~1: Opening | 0.9: Stone }',
      // A floor: solid corners, and between them bays of a pier, a dark panel under the window, and glass.
      'Floor = split(x) { 1.6: Stone | ~bay: Bay * | 1.6: Stone }',
      'Bay = split(x) { 0.32: extrude(0.22) Stone | ~1: BayUp | 0.32: extrude(0.22) Stone }',
      'BayUp = split(y) { 1.05: Spandrel | ~1: Glass }',
    ],
    palettes: [
      { Stone: '#cfc5b0', Spandrel: '#6f6a5c', Glass: '#3f5565', Deck: '#6a6862', Mast: '#9a958a', Frame: '#4a463e' },
      { Stone: '#b9a48c', Spandrel: '#5f4a3a', Glass: '#3a4f5c', Deck: '#5f5a55', Mast: '#8a7a68', Frame: '#3f352c' },
      { Stone: '#d6d3cb', Spandrel: '#3f5a56', Glass: '#415866', Deck: '#6e6e6c', Mast: '#a5a39c', Frame: '#2f4442' },
      { Stone: '#a8a39a', Spandrel: '#2f3338', Glass: '#3c5262', Deck: '#5c5c5a', Mast: '#85827c', Frame: '#26282c' },
    ],
    parts: {
      Deck: { type: 'geo:roof', kind: 'flat', parapet: 0.6, color: '@Deck', wallColor: '@Stone' },
      Opening: { type: 'geo:window', arch: 1, columns: 3, rows: 4, frame: 0.08, trim: 0, sill: 0, depth: 0.4, glassColor: '@Glass', wallColor: '@Stone', frameColor: '@Frame' },
    },
  },
};
