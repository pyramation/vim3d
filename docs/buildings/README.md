# Buildings: the catalogue

Everything `@vim3d/buildings` makes: 9 kinds of building, their paints, and the 19 parts they are built
from. Each is a node in a scene, and everything about it is an option.

This page is written by the package from its own data (`buildingCatalog()`), so it lists what the code holds:
`node packages/buildings/scripts/catalog.mjs` writes it again, and `--render` makes the pictures. What each
number means, and the rules themselves, are in the specification under [Buildings](../SPEC.md#buildings).

- [Kinds](#kinds): [`italianate`](#italianate), [`victorian`](#victorian), [`queenanne`](#queenanne), [`edwardian`](#edwardian), [`georgian`](#georgian), [`modern`](#modern), [`contemporary`](#contemporary), [`warehouse`](#warehouse), [`tower`](#tower)
- [Paints](#paints)
- [Rows](#rows): a different building on every lot
- [Parts](#parts): [`geo:window`](#geowindow), [`geo:door`](#geodoor), [`geo:roof`](#georoof), [`geo:siding`](#geosiding), [`geo:cornice`](#geocornice), [`geo:frieze`](#geofrieze), [`geo:bracket`](#geobracket), [`geo:panel`](#geopanel), [`geo:fence`](#geofence), [`geo:deck`](#geodeck), [`geo:stairs`](#geostairs), [`geo:balustrade`](#geobalustrade), [`geo:portico`](#geoportico), [`geo:column`](#geocolumn), [`geo:shingles`](#geoshingles), [`geo:pediment`](#geopediment), [`geo:turret`](#geoturret), [`geo:chimney`](#geochimney), [`geo:storefront`](#geostorefront)
- [What every building takes](#what-every-building-takes)
- [How heavy each kind is](#how-heavy-each-kind-is)

## Kinds

A kind is a set of rules with its numbers as ranges. The seed picks within the ranges, between the rules that have
alternatives, and a paint. Anything the seed picks can be set instead.

    node /geo/house geo:building
    set kind queenanne
    set seed 7
    set paint "teal"
    set params {"turret": 1}

### `italianate`

![seed 1, seed 2, seed 3, blocks up the corners and brackets in pairs, a board up the corners and single brackets](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-italianate.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. blocks up the corners and brackets in pairs: `seed 4`, `params {"quoins":1,"pairs":1}`
5. a board up the corners and single brackets: `seed 5`, `params {"quoins":0,"pairs":0}`

San Francisco, the 1870s. A flat false front under a deep cornice on scrolled brackets; a slanted bay the full height, its tall windows arched with slim columns between them; an arched window with a hood and a keystone over the door; a porch on fluted columns; a long flight of steps; boarded walls.

Its lot is 7.4 to 8.2 wide and 14 to 18 deep, with 2 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 2.4 to 2.8 | The height of the ground floor. |
| `storey` | 3.7 to 4 | The height of each floor above the ground floor. |
| `bay` | 3.3 to 3.6 | The width of the bay. |
| `out` | 0.7 to 0.85 | How far the bay stands out from the wall. |
| `cant` | 0.8 to 0.9 | How much narrower the bay's front is at each end than its foot: the slant of its sides. |
| `crown` | 1.3 to 1.5 | The height of the cornice across the top. |
| `edge` | 0.36 | The width of the board up each corner. |
| `quoins` | on or off | From 0.5, blocks up the corners in place of a panelled board. |
| `pairs` | on or off | From 0.5, the cornice's brackets in pairs. |
| `balusters` | on or off | From 0.5, a rail on balusters each side of the steps; below it, plain walls. |
| `garage` | on or off | From 0.5, a garage door under the bay; below it, a small window. |

**Paints** (`paint`): `teal`, `sage`, `terracotta`, `cream`, `dove`, `lavender`, `olive`, `butter`, `sky`, `plum`, `midnight`, `rose`.

**Colours** (`colors`): `Glass`, `Tile`, `Brick`, `Step`, `Side`, `Shingle`, `Wall`, `Trim`, `Accent`, `Accent2`, `Sash`, `Gold`, `Door`, `Base`.

**Parts** (`parts`): `Wall` a [`geo:siding`](#geosiding), `Panel` a [`geo:panel`](#geopanel), `Stairs` a [`geo:stairs`](#geostairs), `Garage` a [`geo:door`](#geodoor), `Cellar` a [`geo:window`](#geowindow), `Chimney` a [`geo:chimney`](#geochimney), `FlatRoof` a [`geo:roof`](#georoof), `Window` a [`geo:window`](#geowindow), `BayWindow` a [`geo:window`](#geowindow), `BayHead` a [`geo:frieze`](#geofrieze), `Cornice` a [`geo:cornice`](#geocornice), `Portico` a [`geo:portico`](#geoportico), `Door` a [`geo:door`](#geodoor).

### `victorian`

![seed 1, seed 2, seed 3, a small gable over the bay, none](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-victorian.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. a small gable over the bay: `seed 4`, `params {"gablet":1}`
5. none: `seed 5`, `params {"gablet":0}`

San Francisco, the 1880s: the Stick house. A square bay the full height with upright boards at its corners; panels with sunbursts under the windows and a band of discs over them; a porch on square posts with a row of spindles and a balustrade on top; a bracketed cornice that follows the bay.

Its lot is 7.4 to 8.4 wide and 14 to 18 deep, with 2 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 2.5 to 2.9 | The height of the ground floor. |
| `storey` | 3.5 to 3.9 | The height of each floor above the ground floor. |
| `bay` | 2.7 to 3 | The width of the bay. |
| `out` | 0.55 to 0.7 | How far the bay stands out from the wall. |
| `crown` | 1.1 to 1.25 | The height of the cornice across the top. |
| `gablet` | on or off | From 0.5, a small gable with a sunburst standing over the bay. |
| `balusters` | on or off | From 0.5, a rail on balusters each side of the steps; below it, plain walls. |
| `garage` | on or off | From 0.5, a garage door under the bay; below it, a small window. |

**Paints** (`paint`): `teal`, `sage`, `terracotta`, `cream`, `dove`, `lavender`, `olive`, `butter`, `sky`, `plum`, `midnight`, `rose`.

**Colours** (`colors`): `Glass`, `Tile`, `Brick`, `Step`, `Side`, `Shingle`, `Wall`, `Trim`, `Accent`, `Accent2`, `Sash`, `Gold`, `Door`, `Base`.

**Parts** (`parts`): `Wall` a [`geo:siding`](#geosiding), `Panel` a [`geo:panel`](#geopanel), `Stairs` a [`geo:stairs`](#geostairs), `Garage` a [`geo:door`](#geodoor), `Cellar` a [`geo:window`](#geowindow), `Chimney` a [`geo:chimney`](#geochimney), `FlatRoof` a [`geo:roof`](#georoof), `Window` a [`geo:window`](#geowindow), `BayWindow` a [`geo:window`](#geowindow), `BayHead` a [`geo:frieze`](#geofrieze), `Cornice` a [`geo:cornice`](#geocornice), `Gablet` a [`geo:pediment`](#geopediment), `Portico` a [`geo:portico`](#geoportico), `Door` a [`geo:door`](#geodoor).

### `queenanne`

![seed 1, seed 2, seed 3, a turret, a truss in the gable and a dormer](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-queenanne.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. a turret: `seed 4`, `params {"turret":1}`
5. a truss in the gable and a dormer: `seed 5`, `params {"turret":0,"truss":1,"dormers":1}`

San Francisco, the 1890s. A gable to the street, its field in fish-scale shingles under a sunburst, with boards along the slopes and a finial; a slanted bay under it; a band of shingles between the floors; an arched porch on round columns with a balustrade on top.

Its lot is 7.6 to 8.6 wide and 14 to 18 deep, with 2 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 2.5 to 2.8 | The height of the ground floor. |
| `storey` | 3.3 to 3.6 | The height of each floor above the ground floor. |
| `bay` | 3.3 to 3.6 | The width of the bay. |
| `out` | 0.65 to 0.8 | How far the bay stands out from the wall. |
| `cant` | 0.8 to 0.9 | How much narrower the bay's front is at each end than its foot: the slant of its sides. |
| `crown` | 0.5 | The height of the band under the gable. |
| `pitch` | 40 to 46 | The slope of the roof and the gable, in degrees. |
| `sunburst` | 0.3 to 0.5 | The share of the gable's height, from the top, that the sunburst fills. |
| `turret` | on or off | From 0.5, a round turret at the corner by the door. |
| `truss` | on or off | From 0.5, a truss across the gable's peak. |
| `balusters` | on or off | From 0.5, a rail on balusters each side of the steps; below it, plain walls. |
| `garage` | on or off | From 0.5, a garage door under the bay; below it, a small window. |
| `dormers` | 0 | How many dormers on each slope of the roof. |

**Paints** (`paint`): `teal`, `sage`, `terracotta`, `cream`, `dove`, `lavender`, `olive`, `butter`, `sky`, `plum`, `midnight`, `rose`.

**Colours** (`colors`): `Glass`, `Tile`, `Brick`, `Step`, `Side`, `Shingle`, `Wall`, `Trim`, `Accent`, `Accent2`, `Sash`, `Gold`, `Door`, `Base`.

**Parts** (`parts`): `Wall` a [`geo:siding`](#geosiding), `Panel` a [`geo:panel`](#geopanel), `Stairs` a [`geo:stairs`](#geostairs), `Garage` a [`geo:door`](#geodoor), `Cellar` a [`geo:window`](#geowindow), `Chimney` a [`geo:chimney`](#geochimney), `FlatRoof` a [`geo:roof`](#georoof), `Window` a [`geo:window`](#geowindow), `BayWindow` a [`geo:window`](#geowindow), `BayHead` a [`geo:frieze`](#geofrieze), `Eave` a [`geo:frieze`](#geofrieze), `Shingles` a [`geo:shingles`](#geoshingles), `Gable` a [`geo:pediment`](#geopediment), `Turret` a [`geo:turret`](#geoturret), `Portico` a [`geo:portico`](#geoportico), `Door` a [`geo:door`](#geodoor), `Roof` a [`geo:roof`](#georoof).

### `edwardian`

![seed 1, seed 2, seed 3, garlands in the cornice, a shop with an awning](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-edwardian.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. garlands in the cornice: `seed 4`, `params {"garlands":1}`
5. a shop with an awning: `seed 5`, `params {"shop":1,"awning":1.2}`

San Francisco after 1906: a flat classical front in two or three colours, of two or three floors. A slanted bay over the garage with two windows on its face and panels under them; the door set back behind two round columns up two steps; a band of small blocks over the ground floor; a deep cornice straight across.

Its lot is 7.6 to 8.8 wide and 14 to 18 deep, with 2 to 3 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 2.9 to 3.2 | The height of the ground floor. |
| `storey` | 3.2 to 3.5 | The height of each floor above the ground floor. |
| `wide` | 3.9 to 4.3 | The width of the bay. |
| `out` | 0.6 to 0.75 | How far the bay stands out from the wall. |
| `cut` | 0.55 to 0.7 | How much narrower the bay's front is at each end than its foot: the slant of its sides. |
| `crown` | 1 to 1.15 | The height of the cornice across the top. |
| `garlands` | on or off | From 0.5, garlands in the cornice's frieze on scrolled brackets set wide, in place of plain blocks set close. |
| `garage` | on or off | From 0.5, a garage door under the bay; below it, a window. |
| `shop` | off | From 0.5, a shop front under the bay in place of either, with the flats' own door beside it. |
| `awning` | 0 | How far the shop's awning reaches out; 0 is none. |

**Paints** (`paint`): `ivory`, `fog`, `sand`, `slate`, `mint`, `brick`, `white`.

**Colours** (`colors`): `Glass`, `Tile`, `Brick`, `Step`, `Side`, `Shingle`, `Wall`, `Trim`, `Accent`, `Accent2`, `Sash`, `Gold`, `Door`, `Base`.

**Parts** (`parts`): `Wall` a [`geo:siding`](#geosiding), `Window` a [`geo:window`](#geowindow), `BayWindow` a [`geo:window`](#geowindow), `Panel` a [`geo:panel`](#geopanel), `Band` a [`geo:frieze`](#geofrieze), `BayHead` a [`geo:frieze`](#geofrieze), `Cornice` a [`geo:cornice`](#geocornice), `Garlands` a [`geo:cornice`](#geocornice), `Portico` a [`geo:portico`](#geoportico), `Steps` a [`geo:stairs`](#geostairs), `Door` a [`geo:door`](#geodoor), `Garage` a [`geo:door`](#geodoor), `Roof` a [`geo:roof`](#georoof), `Shop` a [`geo:storefront`](#geostorefront).

### `georgian`

![seed 1, seed 2, seed 3, no dormers](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-georgian.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3
4. no dormers: `seed 4`, `params {"dormers":0}`

A brick house: brick in courses, even bays of twelve-paned windows with shutters, the door in the middle up three steps under a porch with a gable, stone blocks up the corners, a band between the floors, a cornice, a hipped roof with a chimney at each end.

Its lot is 11.5 to 13.5 wide and 9 to 11 deep, with 1 to 2 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 3.5 to 3.8 | The height of the ground floor. |
| `storey` | 3.2 to 3.5 | The height of each floor above the ground floor. |
| `bay` | 2.2 to 2.4 | The width one window takes; the front holds as many as fit, always an odd number. |
| `crown` | 0.3 to 0.4 | The height of the cornice under the eaves. |
| `dormers` | 2 | How many dormers on each long slope of the roof. |

**Paints** (`paint`): `bottle`, `navy`, `oxblood`, `buff`.

**Colours** (`colors`): `Brick`, `Mortar`, `Stone`, `Trim`, `Shutter`, `Door`, `Glass`, `Tile`.

**Parts** (`parts`): `Brick` a [`geo:siding`](#geosiding), `Shutter` a [`geo:siding`](#geosiding), `Window` a [`geo:window`](#geowindow), `Door` a [`geo:door`](#geodoor), `Portico` a [`geo:portico`](#geoportico), `Steps` a [`geo:stairs`](#geostairs), `Cornice` a [`geo:cornice`](#geocornice), `Chimney` a [`geo:chimney`](#geochimney), `Roof` a [`geo:roof`](#georoof).

### `modern`

![seed 1, seed 2, seed 3](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-modern.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3

A rendered box that stands out over the ground floor, glazed from floor to ceiling; beside it a boarded wall set back with a balcony and a glass rail at every floor; a glass room under a flat slab on the roof.

Its lot is 9.5 to 12 wide and 11 to 15 deep, with 1 to 2 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 2.9 to 3.1 | The height of the ground floor. |
| `storey` | 3.1 to 3.3 | The height of each floor above the ground floor. |
| `pane` | 1.2 to 1.5 | The width of one pane of the glazing; a wall holds as many as fit. |
| `out` | 0.9 to 1.3 | How far the box stands out over the ground floor. |

**Paints** (`paint`): `white`, `charcoal`, `putty`, `ink`.

**Colours** (`colors`): `Render`, `Clad`, `Frame`, `Slab`, `Soffit`, `Door`, `Garage`, `Glass`, `Deck`.

**Parts** (`parts`): `Clad` a [`geo:siding`](#geosiding), `Pane` a [`geo:window`](#geowindow), `Door` a [`geo:door`](#geodoor), `Garage` a [`geo:door`](#geodoor), `Roof` a [`geo:roof`](#georoof).

### `contemporary`

![seed 1, seed 2, the fins level](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-contemporary.jpg)

Left to right:

1. seed 1
2. seed 2
3. the fins level: `seed 3`, `params {"rake":0}`

A block of flats built since 2000, not even on purpose: boarded walls; two glazed bays in dark frames, of different heights, with a band at every floor that reaches past the bay; a pale fin taller than the wall; a stair tower between two fins; a few windows unevenly placed; a smaller box on the roof; a concrete ground floor with the garage and a slatted fence.

Its lot is 19 to 23 wide and 18 to 24 deep, with 2 to 3 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 3.3 to 3.7 | The height of the ground floor. |
| `storey` | 3.15 to 3.35 | The height of each floor above the ground floor. |
| `top` | 0.6 to 0.75 | The height of wall above the top floor. |
| `low` | 2.5 to 2.9 | The width of the lower glazed bay. |
| `high` | 2.6 to 3 | The width of the taller glazed bay. |
| `out` | 0.85 to 1.05 | How far the two bays stand out. |
| `fin` | 0.5 to 0.65 | The width of the fin. |
| `band` | 0.42 to 0.5 | The height of the band at each floor of a bay. |
| `tower` | 2.5 to 2.9 | The width of the stair tower. |
| `rake` | 0.55 | How much lower the top of each fin is at its outer edge than at the wall; 0 is level. |
| `deck` | off | From 0.5, the back has a deck at the first floor, with a glazed door onto it and steps down to the yard. |

**Paints** (`paint`): `graphite`, `sand`, `steel`.

**Colours** (`colors`): `Boards`, `PaleBoards`, `Dark`, `Band`, `Fin`, `Concrete`, `Recess`, `Slat`, `Frame`, `Door`, `Garage`, `Glass`, `Deck`.

**Parts** (`parts`): `Boards` a [`geo:siding`](#geosiding), `PaleBoards` a [`geo:siding`](#geosiding), `Slats` a [`geo:siding`](#geosiding), `BayWindow` a [`geo:window`](#geowindow), `Window` a [`geo:window`](#geowindow), `Slot` a [`geo:window`](#geowindow), `Door` a [`geo:door`](#geodoor), `Garage` a [`geo:door`](#geodoor), `Roof` a [`geo:roof`](#georoof), `BackDeck` a [`geo:deck`](#geodeck), `BackDoor` a [`geo:door`](#geodoor).

### `warehouse`

![seed 1, seed 2, seed 3](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-warehouse.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3

A brick warehouse of about 1910: brick in courses, piers between the bays, wide arched windows of small panes with stone sills, a loading door under a canopy, corbels under a stone coping, a raised middle to the parapet.

Its lot is 15 to 21 wide and 16 to 24 deep, with 1 to 3 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 4.4 to 5 | The height of the ground floor. |
| `storey` | 3.9 to 4.4 | The height of each floor above the ground floor. |
| `bay` | 3.6 to 4.2 | The width of one bay, pier to pier; a wall holds as many as fit. |
| `pier` | 0.5 to 0.6 | The width of a pier. |

**Paints** (`paint`): `red`, `tan`, `buff`, `dark`.

**Colours** (`colors`): `Brick`, `PierBrick`, `Mortar`, `Stone`, `Frame`, `Dock`, `Canopy`, `Glass`, `Deck`.

**Parts** (`parts`): `Brick` a [`geo:siding`](#geosiding), `Corbels` a [`geo:cornice`](#geocornice), `Window` a [`geo:window`](#geowindow), `Dock` a [`geo:door`](#geodoor), `Roof` a [`geo:roof`](#georoof).

### `tower`

![seed 1, seed 2, seed 3](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/kind-tower.jpg)

Left to right:

1. seed 1
2. seed 2
3. seed 3

An office tower of the 1920s: a stone base with tall arched openings, piers running unbroken past dark panels and glass, solid corners, three setbacks, a crown and a mast.

Its lot is 20 to 26 wide and 20 to 26 deep, with 18 to 30 floors above the ground floor; `width`, `depth` and `floors` set them.

| `params` | The seed picks | What it changes |
| --- | --- | --- |
| `base` | 6 to 7 | The height of the ground floor; the base is this and three floors. |
| `storey` | 3.6 to 3.9 | The height of each floor above the ground floor. |
| `bay` | 1.8 to 2.1 | The width of one bay between piers. |
| `inset` | 1.6 to 2.4 | How far each setback steps in on every side. |

**Paints** (`paint`): `limestone`, `sandstone`, `verdigris`, `granite`.

**Colours** (`colors`): `Stone`, `Spandrel`, `Glass`, `Deck`, `Mast`, `Frame`.

**Parts** (`parts`): `Deck` a [`geo:roof`](#georoof), `Opening` a [`geo:window`](#geowindow).

## Paints

A paint is a set of colours that go together, by name. The seed picks one; `paint` names one; `colors` changes one
colour of it. A part's colour names one of them with `@`, as in `"@Trim"`.

### `italianate`, `victorian`, `queenanne`

![The paints of italianate, victorian, queenanne](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-painted.svg)

![teal, sage, terracotta, cream, dove, lavender](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-painted-1.jpg)

Left to right:

1. teal: `seed 2`, `paint "teal"`
2. sage: `seed 2`, `paint "sage"`
3. terracotta: `seed 2`, `paint "terracotta"`
4. cream: `seed 2`, `paint "cream"`
5. dove: `seed 2`, `paint "dove"`
6. lavender: `seed 2`, `paint "lavender"`

![olive, butter, sky, plum, midnight, rose](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-painted-2.jpg)

Left to right:

1. olive: `seed 2`, `paint "olive"`
2. butter: `seed 2`, `paint "butter"`
3. sky: `seed 2`, `paint "sky"`
4. plum: `seed 2`, `paint "plum"`
5. midnight: `seed 2`, `paint "midnight"`
6. rose: `seed 2`, `paint "rose"`

### `edwardian`

![The paints of edwardian](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-edwardian.svg)

![ivory, fog, sand, slate, mint, brick, white](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-edwardian.jpg)

Left to right:

1. ivory: `seed 2`, `paint "ivory"`
2. fog: `seed 2`, `paint "fog"`
3. sand: `seed 2`, `paint "sand"`
4. slate: `seed 2`, `paint "slate"`
5. mint: `seed 2`, `paint "mint"`
6. brick: `seed 2`, `paint "brick"`
7. white: `seed 2`, `paint "white"`

### `georgian`

![The paints of georgian](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-georgian.svg)

![bottle, navy, oxblood, buff](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-georgian.jpg)

Left to right:

1. bottle: `seed 2`, `paint "bottle"`
2. navy: `seed 2`, `paint "navy"`
3. oxblood: `seed 2`, `paint "oxblood"`
4. buff: `seed 2`, `paint "buff"`

### `modern`

![The paints of modern](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-modern.svg)

![white, charcoal, putty, ink](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-modern.jpg)

Left to right:

1. white: `seed 2`, `paint "white"`
2. charcoal: `seed 2`, `paint "charcoal"`
3. putty: `seed 2`, `paint "putty"`
4. ink: `seed 2`, `paint "ink"`

### `contemporary`

![The paints of contemporary](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-contemporary.svg)

![graphite, sand, steel](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-contemporary.jpg)

Left to right:

1. graphite: `seed 2`, `paint "graphite"`
2. sand: `seed 2`, `paint "sand"`
3. steel: `seed 2`, `paint "steel"`

### `warehouse`

![The paints of warehouse](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-warehouse.svg)

![red, tan, buff, dark](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-warehouse.jpg)

Left to right:

1. red: `seed 2`, `paint "red"`
2. tan: `seed 2`, `paint "tan"`
3. buff: `seed 2`, `paint "buff"`
4. dark: `seed 2`, `paint "dark"`

### `tower`

![The paints of tower](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-tower.svg)

![limestone, sandstone, verdigris, granite](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/paints-tower.jpg)

Left to right:

1. limestone: `seed 2`, `paint "limestone"`
2. sandstone: `seed 2`, `paint "sandstone"`
3. verdigris: `seed 2`, `paint "verdigris"`
4. granite: `seed 2`, `paint "granite"`

## Rows

`geo:row` stands a building on every lot, each lot's front to its street and no two neighbours alike. It makes a few
different buildings (`variety`), each a kind and a seed of its own, and draws each at every lot it is given to: a
street of two hundred houses stores eight.

    node /geo/row geo:row
    set count 7
    set seed 4
    add geo
    name row
    connect /geo/row/geometry /obj/row/geometry
    add geo
    name glass
    roughness 0.08
    connect /geo/row/glass /obj/glass/geometry

![as it comes: the painted houses of San Francisco](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row.jpg)

As it comes: the painted houses of San Francisco: `count 7`, `seed 4`.

![one kind, eight different houses of it](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row-edwardian.jpg)

One kind, eight different houses of it: `kinds ["edwardian"]`, `count 7`, `seed 2`.

![a street of shops: a shop front and an awning under every bay, the flats over it](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row-shops.jpg)

A street of shops: a shop front and an awning under every bay, the flats over it: `kinds ["edwardian"]`, `count 7`, `seed 5`, `params {"shop":1,"awning":1.1}`.

![a terrace: wider lots, shallow houses](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row-georgian.jpg)

A terrace: wider lots, shallow houses: `kinds ["georgian"]`, `count 5`, `lot 12.5`, `depth 10`, `variety 5`.

![wide lots and two kinds by turns](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row-modern.jpg)

Wide lots and two kinds by turns: `kinds ["modern","edwardian"]`, `count 6`, `lot 10.5`, `depth 13`.

![a street of warehouses](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/row-warehouse.jpg)

A street of warehouses: `kinds ["warehouse"]`, `count 4`, `lot 18`, `depth 20`, `variety 4`.

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `points` |  | The lots, wired in or written: each a place, or an object with a `position`, `side` (the way its front looks, +z left out) and `lot` (its width and depth). A grid of streets gives them as `lots`. Left out: a row of `count` lots along x, their fronts on the x axis, looking toward +z. |
| `kinds` | `italianate`, `victorian`, `queenanne`, `edwardian` | The kinds of building in the row, taken by turns as the different buildings are made. |
| `count` | 6 | Without `points`: how many lots there are, side by side along x. |
| `lot` | 8 | The width of each lot, where a point does not give its own. |
| `depth` | 14 | How deep each building is, front wall to back. A shallow lot leaves less. |
| `gap` | 0.3 | The slot left between two neighbours. |
| `setback` | -1 | How far the front wall stands back from the front of the lot, for the steps. -1: as far as the longest steps of the row reach, so that no step is on the sidewalk. |
| `variety` | 8 | How many different buildings are made. Each is drawn on every lot it is given to, and no two neighbours are the same one. |
| `near` | 120 | With `detail lod`: from here, a group of buildings is drawn as flat panels. |
| `far` | 420 | With `detail lod`: from here, as plain boxes. |
| `cell` | 64 | With `detail lod`: buildings are grouped by squares of ground this wide, and each group changes its level by its own distance. |
| `seed` | 1 | Another row: other buildings, in another order. |
| `detail` | `lod` | `lod`, `full`, `panels`, `mass`. With `lod` every building has its three levels and each group of them shows the one for its distance. |
| `surfaces` | `mesh` | `mesh`, `image`, as a building takes it. |
| `params`, `parts`, `colors`, `paint`, `floors` |  | Given to every building of the row, as `geo:building` takes them. |

The buildings stand in one line: with `setback -1` their front walls are as far back from the front of the lots as
the longest steps among them reach. From `near` a group of them is drawn as flat panels and from `far` as boxes;
the groups are squares of ground `cell` wide, so the houses at the far end of a long street are light while the
near ones are whole.

## Blocks

`geo:blocks` stands a building on every outline in `lots`, as map data has them: each a footprint, or an object
with a `footprint` and what is known of the building: its `height` or its `floors`, and `base`, how high its
ground is. Every wall of every outline
is dressed as a wall of its kind, and a courtyard is left open.

![A town from outlines at dusk: houses, blocks and towers, some windows lit](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/blocks.jpg)

    node /geo/town geo:blocks
    set lots [{"footprint": [[0, 0], [24, 0], [24, 22], [0, 22]], "height": 62}, {"footprint": [[30, 0], [37, 0], [37, 14], [30, 14]], "floors": 3}, [[44, 0], [70, 2], [66, 24], [44, 22]]]
    add geo
    name town
    connect /geo/town/geometry /obj/town/geometry
    add geo
    name glass
    roughness 0.08
    connect /geo/town/glass /obj/glass/geometry

A building of `tall` floors or more is one of `towers` (`modern`, `contemporary`); a lower one on an
outline the size of a house is one of `houses` (`italianate`, `victorian`, `queenanne`, `edwardian`); the rest are one of `kinds`
(`warehouse`, `contemporary`, `georgian`), whose walls repeat along any length. Each list can be any kinds of building. An
outline can name its own `kind` and `seed`.

| Setting | As it comes | What it is |
| --- | --- | --- |
| `floors` | 3 | How many floors a building has whose outline gives neither `floors` nor `height`. |
| `storey` | 3.3 | The height of a floor, to reckon how many floors an outline with a `height` has and so whether it is tall. Its building is then given the floors that bring it nearest that height, whatever the floors of its kind are. |
| `tall` | 7 | A building of this many floors or more is one of `towers`, and a lower one is one of `kinds` or of `houses`. |
| `house` | 10 | A lower building whose outline is no more than this across its shorter way, and no more than two and a half times this across its longer, is one of `houses`: a kind that is one house, and does not repeat along a long wall. 0: none are. |
| `base` | 0 | How high the ground is under a building whose outline does not give its own `base`: the building stands on it. |
| `near` | 120 | With `detail auto` or `lod`: from this far away, a building is flat panels. |
| `far` | 420 | With `detail auto` or `lod`: from this far away, a plain box. |
| `seed` | 1 | Another town on the same outlines: other kinds, and other buildings of each. |
| `detail` | `panels` | `panels`: every building as flat panels, light enough for a town. `full`: every part. `mass`: plain boxes. `auto`: whichever of the three suits how far each building is from `eye`, and only that one is made. `lod`: all three, for a renderer to change between. |
| `eye` | `[0, 0, 0]` | With `detail auto`: where the buildings are seen from. A setting or an input. |
| `fronts` | `all` | Which walls are fronts, as on `geo:building`. |
| `params`, `parts`, `colors`, `paint` |  | Given to every building, as `geo:building` takes them. |

A building is chosen by where its outline is and by `seed`, so it stays the same building when outlines are added
or taken away. Its glass goes to `geo:lit` like any other.

## Lit windows

`geo:lit` takes glass, of a building, a row or any part that gives it, and gives it back as windows that are lit and
windows that are dark. The lit ones come as `warm` and `cool` (and both together as `lit`), to draw with an
`emission` each; `dark` is the rest, as it was.

![A row of houses after dark, some windows lit warm and a few cool](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/lit.jpg)

    node /geo/row geo:row
    node /geo/lit geo:lit
    set share 0.45
    connect /geo/row/glass /geo/lit/glass
    add geo
    name windows-warm
    emission 1.7 0.95 0.35 1
    connect /geo/lit/warm /obj/windows-warm/geometry
    add geo
    name windows-cool
    emission 0.6 0.9 1.5 1
    connect /geo/lit/cool /obj/windows-cool/geometry
    add geo
    name windows-dark
    roughness 0.08
    connect /geo/lit/dark /obj/windows-dark/geometry

| Setting | As it comes | What it is |
| --- | --- | --- |
| `share` | 0.4 | How many of the windows are lit, from 0, none, to 1, all. |
| `cool` | 0.2 | How many of the lit windows are the cool white of a screen or a tube, and not the warm light of a lamp, from 0 to 1. |
| `reach` | 1 | Panes of glass whose middles are nearer than this, and that face the same way, are one window: lit or dark together. 0: each pane by itself. |
| `dim` | 0.45 | How much dimmer some lit windows are than others, from 0, all alike, to 1. |
| `seed` | 0 | Which windows are lit. |
| `warmColor`, `coolColor` | `#ffcf8a`, `#cfe3ff` | The colours of the two lights. |

A window is lit or dark by where it is and by `seed`, so the same windows are lit at every frame and when more
houses are added to the street.

## Parts

Each part is a node of its own, and a grammar builds one at every final piece that names it, to the piece's size:
`set parts {"Window": {"type": "geo:window", "arch": 1}}`. A building's `parts` changes any number or colour of a
kind's part. Sizes are in metres.

### `geo:window`

![as it comes, an arch, a hood and a keystone, a gabled hood on scrolled brackets, slim columns each side, many small panes](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-window.jpg)

Left to right:

1. as it comes
2. an arch, a hood and a keystone: `height 2.2`, `arch 0.5`, `hood 0.22`, `keystone 0.14`, `trim 0.12`, `keyColor "#2f6b73"`
3. a gabled hood on scrolled brackets: `height 2`, `hood 0.2`, `pediment 1`, `scroll 1`
4. slim columns each side: `height 2.2`, `arch 0.4`, `colonnettes 0.12`, `keystone 0.15`, `trim 0.03`, `sashColor "#5a2a2a"`, `capitalColor "#d9a441"`
5. many small panes: `width 2.4`, `height 2.2`, `rows 4`, `columns 5`, `arch 0.25`, `trim 0`, `frame 0.04`

An opening set back into the wall: glass, a frame with glazing bars, and a surround of casing, sill, hood, keystone and slim columns.

| Numbers | |
| --- | --- |
| As it comes | `width` 1.1, `height` 1.5, `depth` 0.12, `frame` 0.06, `columns` 1, `rows` 2, `arch` 0, `trim` 0.1, `sill` 0.08, `hood` 0, `pediment` 0, `scroll` 0, `keystone` 0, `colonnettes` 0 |
| Colours | `frameColor`, `glassColor`, `trimColor`, `sillColor`, `wallColor`, `sashColor`, `keyColor`, `capitalColor` |
| Outputs | `geometry`, `glass` |

### `geo:door`

![as it comes, glazed, with a light over it, an arch and a hood, a garage door](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-door.jpg)

Left to right:

1. as it comes: `color "#2f6b73"`
2. glazed, with a light over it: `height 2.6`, `glazed 0.4`, `transom 0.18`, `color "#5a2a2a"`
3. an arch and a hood: `height 2.7`, `arch 0.6`, `transom 0.2`, `hood 0.2`, `color "#3a3352"`
4. a garage door: `width 2.5`, `height 2.1`, `panels 3`, `columns 4`, `trim 0.09`, `color "#7d8794"`

An opening with a leaf of raised panels, glass in its upper rows, a light over it, and a surround.

| Numbers | |
| --- | --- |
| As it comes | `width` 1.1, `height` 2.3, `depth` 0.15, `frame` 0.07, `panels` 3, `columns` 2, `transom` 0, `arch` 0, `trim` 0.12, `hood` 0, `glazed` 0 |
| Colours | `color`, `frameColor`, `glassColor`, `trimColor`, `wallColor` |
| Outputs | `geometry`, `glass` |

### `geo:roof`

![flat, hip, gable, shed, mansard, a hip with dormers](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-roof.jpg)

Left to right:

1. flat
2. hip
3. gable
4. shed
5. mansard
6. a hip with dormers: `kind "hip"`, `dormers 2`, `pitch 38`, `width 12`

A roof over a rectangle, or over any outline given as `footprint`: flat with a parapet, hip, gable, shed or mansard, with dormers.

| Numbers | |
| --- | --- |
| As it comes | `width` 8, `depth` 10, `pitch` 30, `overhang` 0.3, `parapet` 0.5, `rise` 2.4, `dormers` 0, `dormerWidth` 1.3, `dormerHeight` 1.4 |
| `kind` | `flat`, `hip`, `gable`, `shed`, `mansard` |
| `ridge` | `x`, `y` |
| Colours | `color`, `wallColor`, `gableColor`, `trimColor`, `glassColor` |
| Outputs | `geometry`, `glass` |

### `geo:siding`

![boards, narrow boards, brick, as an image](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-siding.jpg)

Left to right:

1. boards: `color "#9aa88a"`
2. narrow boards: `board 0.1`, `color "#b8a5c2"`
3. brick, as an image: `board 0.085`, `bond 0.22`, `surface "image"`, `color "#8a4f3d"`, `lineColor "#a57f6e"`

A flat piece of wall in boards, or with `bond` in brick. As a mesh every board is a strip; as an image the wall is one piece.

| Numbers | |
| --- | --- |
| As it comes | `width` 4, `height` 3, `board` 0.19, `offset` 0, `bond` 0 |
| `surface` | `mesh`, `image` |
| Colours | `color`, `lineColor` |
| Outputs | `geometry` |

### `geo:cornice`

![as it comes, brackets in pairs, garlands between, plain blocks, discs between, no brackets](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-cornice.jpg)

Left to right:

1. as it comes: `color "#f3ecd2"`, `accentColor "#2f6b73"`
2. brackets in pairs, garlands between: `pairs 1`, `frieze "swags"`, `color "#f3ecd2"`, `accentColor "#b5483c"`
3. plain blocks, discs between: `scroll 0`, `frieze "discs"`, `color "#f3ecd2"`, `accentColor "#2f6b73"`
4. no brackets: `brackets 0`, `frieze "plain"`, `color "#f3ecd2"`

The top of a wall: a frieze, brackets with a motif between each two, a row of small blocks, and mouldings stepping out to the crown.

| Numbers | |
| --- | --- |
| As it comes | `width` 4, `height` 1, `out` 0.4, `spacing` 0.62, `brackets` 1, `pairs` 0, `scroll` 1, `dentils` 1 |
| `frieze` | `plain`, `panels`, `discs`, `swags`, `dentils`, `scallops`, `diamonds` |
| Colours | `color`, `accentColor`, `bracketColor`, `dentilColor`, `friezeColor`, `crownColor` |
| Outputs | `geometry` |

### `geo:frieze`

![plain, panels, discs, swags, dentils, scallops, diamonds](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-frieze.jpg)

Left to right:

1. plain: `motif "plain"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
2. panels: `motif "panels"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
3. discs: `motif "discs"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
4. swags: `motif "swags"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
5. dentils: `motif "dentils"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
6. scallops: `motif "scallops"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`
7. diamonds: `motif "diamonds"`, `width 2.4`, `color "#f3ecd2"`, `motifColor "#2f6b73"`

A band across a wall with a moulding above and below and a motif repeated along it.

| Numbers | |
| --- | --- |
| As it comes | `width` 4, `height` 0.45, `spacing` 0.5, `mould` 0.06, `out` 0.05 |
| `motif` | `plain`, `panels`, `discs`, `swags`, `dentils`, `scallops`, `diamonds` |
| Colours | `color`, `motifColor`, `mouldColor` |
| Outputs | `geometry` |

### `geo:bracket`

![scrolled, plain blocks](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-bracket.jpg)

Left to right:

1. scrolled: `color "#f3ecd2"`
2. plain blocks: `scroll 0`, `color "#f3ecd2"`

One bracket: deep at the head, sweeping in, with a curl at the foot.

| Numbers | |
| --- | --- |
| As it comes | `width` 0.12, `height` 0.5, `out` 0.35, `scroll` 1 |
| Colours | `color` |
| Outputs | `geometry` |

### `geo:panel`

![plain, diamond, sunburst, disc, cross](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-panel.jpg)

Left to right:

1. plain: `motif "plain"`, `color "#2f6b73"`, `frameColor "#f3ecd2"`, `motifColor "#d9a441"`
2. diamond: `motif "diamond"`, `color "#2f6b73"`, `frameColor "#f3ecd2"`, `motifColor "#d9a441"`
3. sunburst: `motif "sunburst"`, `color "#2f6b73"`, `frameColor "#f3ecd2"`, `motifColor "#d9a441"`
4. disc: `motif "disc"`, `color "#2f6b73"`, `frameColor "#f3ecd2"`, `motifColor "#d9a441"`
5. cross: `motif "cross"`, `color "#2f6b73"`, `frameColor "#f3ecd2"`, `motifColor "#d9a441"`

A raised panel in a moulded frame, as under a window, with a figure on its field.

| Numbers | |
| --- | --- |
| As it comes | `width` 1, `height` 0.7, `border` 0.08 |
| `motif` | `plain`, `diamond`, `sunburst`, `disc`, `cross` |
| Colours | `color`, `frameColor`, `motifColor` |
| Outputs | `geometry` |

### `geo:fence`

![pickets, with a gate, boards, taller, rails](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-fence-1.jpg)

Left to right:

1. pickets, with a gate: `gate 1`
2. boards, taller: `kind "board"`, `height 1.8`, `color "#9a7a58"`
3. rails: `kind "rail"`, `height 1.2`, `bay 2`, `color "#8a6f52"`

![iron, with a gate, pickets far apart, on dark posts, boards with a gate in another colour](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-fence-2.jpg)

Left to right:

1. iron, with a gate: `kind "iron"`, `height 1.4`, `gate 1.2`, `gateColor "#2f3a3a"`
2. pickets far apart, on dark posts: `spacing 0.16`, `picket 0.07`, `height 0.9`, `width 4`, `postColor "#5a2a2a"`
3. boards with a gate in another colour: `kind "board"`, `height 1.6`, `width 5`, `gate 1`, `color "#7b8a7a"`, `gateColor "#b5462f"`

A fence along its piece: posts, and between them pickets with pointed tops, boards edge to edge under a cap, three rails, or iron bars with spear points. A gate can hang in the middle between two taller posts.

| Numbers | |
| --- | --- |
| As it comes | `width` 6, `height` 1.1, `posts` 0.1, `bay` 2.4, `picket` 0.09, `spacing` 0.07, `gate` 0 |
| `kind` | `picket`, `board`, `rail`, `iron` |
| Colours | `color`, `postColor`, `gateColor` |
| Outputs | `geometry` |

### `geo:deck`

![as it comes, steps from the front, low, wide, with steps from the side](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-deck-1.jpg)

Left to right:

1. as it comes: `railColor "#f3ecd2"`, `postColor "#f3ecd2"`
2. steps from the front: `stairs "front"`, `railColor "#f3ecd2"`, `postColor "#f3ecd2"`
3. low, wide, with steps from the side: `width 6`, `height 0.9`, `stairs "right"`, `railColor "#f3ecd2"`, `postColor "#f3ecd2"`

![a skirt, turned balusters, steps from the left, low and narrow, on spindles, no rail: a platform with steps](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-deck-2.jpg)

Left to right:

1. a skirt, turned balusters, steps from the left: `height 1.6`, `stairs "left"`, `skirt 1`, `kind "turned"`, `color "#8a8f8c"`, `frameColor "#f2efe6"`, `skirtColor "#f2efe6"`
2. low and narrow, on spindles: `width 3`, `out 1.2`, `height 0.4`, `bay 3`, `kind "spindle"`, `color "#6e5a48"`, `railColor "#2f3a3a"`
3. no rail: a platform with steps: `width 3`, `out 2`, `height 0.55`, `rail 0`, `stairs "front"`, `steps 1.6`

A deck against a wall: a floor of boards on a frame and posts, a railing round its three open sides, and a flight of steps down from the front or from one side. A skirt of upright boards can close it in underneath.

| Numbers | |
| --- | --- |
| As it comes | `width` 4, `height` 2.6, `out` 2.6, `board` 0.14, `rail` 1, `posts` 0.14, `spacing` 0.12, `bay` 2.4, `skirt` 0, `steps` 1.1, `tread` 0.28 |
| `kind` | `turned`, `square`, `spindle` |
| `stairs` | `none`, `front`, `left`, `right` |
| Colours | `color`, `frameColor`, `postColor`, `railColor`, `balusterColor`, `skirtColor` |
| Outputs | `geometry` |

### `geo:stairs`

![walls each side, turned balusters, square balusters](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-stairs.jpg)

Left to right:

1. walls each side: `wallColor "#c2ae8e"`
2. turned balusters: `balusters 1`, `wallColor "#c2ae8e"`, `balusterColor "#f3ecd2"`, `postColor "#f3ecd2"`
3. square balusters: `balusters 1`, `kind "square"`, `wallColor "#c2ae8e"`, `balusterColor "#f3ecd2"`, `postColor "#f3ecd2"`

Steps down from a door, out from the wall, between two walls that slope with them or two rails on balusters.

| Numbers | |
| --- | --- |
| As it comes | `width` 1.6, `height` 2.6, `tread` 0.28, `landing` 1, `wall` 0.16, `balusters` 0, `spacing` 0.15 |
| `kind` | `turned`, `square`, `spindle` |
| Colours | `color`, `wallColor`, `trimColor`, `balusterColor`, `postColor`, `accentColor` |
| Outputs | `geometry` |

### `geo:balustrade`

![turned, square, spindle](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-balustrade.jpg)

Left to right:

1. turned: `kind "turned"`, `color "#f3ecd2"`
2. square: `kind "square"`, `color "#f3ecd2"`
3. spindle: `kind "spindle"`, `color "#f3ecd2"`

Balusters between two rails, with a post at each end.

| Numbers | |
| --- | --- |
| As it comes | `width` 2, `height` 0.95, `spacing` 0.14, `baluster` 0.08, `rail` 0.07, `posts` 0.16, `out` 0 |
| `kind` | `turned`, `square`, `spindle` |
| Colours | `color`, `railColor`, `postColor`, `accentColor` |
| Outputs | `geometry` |

### `geo:portico`

![as it comes, round fluted columns, small blocks under a flat top, an arch and a balustrade, a row of spindles and a balustrade](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-portico.jpg)

Left to right:

1. as it comes: `color "#f3ecd2"`
2. round fluted columns, small blocks under a flat top: `round 1`, `flutes 1`, `capital "corinthian"`, `pediment 0`, `dentils 1`, `column 0.26`, `color "#f3ecd2"`, `capitalColor "#d9a441"`
3. an arch and a balustrade: `round 1`, `arch 1`, `pediment 0`, `balcony 0.8`, `capital "ionic"`, `color "#f3ecd2"`
4. a row of spindles and a balustrade: `spindles 0.4`, `pediment 0`, `balcony 0.8`, `color "#f3ecd2"`, `accentColor "#2f6b73"`

A porch over a door: two columns and two flat ones against the wall, a beam, and a small gable or a flat top with a balustrade.

| Numbers | |
| --- | --- |
| As it comes | `width` 1.7, `height` 3, `out` 0.9, `column` 0.17, `pediment` 1, `round` 0, `flutes` 0, `arch` 0, `spindles` 0, `balcony` 0, `dentils` 0 |
| `capital` | `plain`, `doric`, `ionic`, `corinthian` |
| Colours | `color`, `accentColor`, `capitalColor`, `balusterColor` |
| Outputs | `geometry` |

### `geo:column`

![plain, doric, ionic, corinthian, corinthian, fluted, its head in gold](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-column.jpg)

Left to right:

1. plain: `capital "plain"`, `color "#f3ecd2"`
2. doric: `capital "doric"`, `color "#f3ecd2"`
3. ionic: `capital "ionic"`, `color "#f3ecd2"`
4. corinthian: `capital "corinthian"`, `color "#f3ecd2"`
5. corinthian, fluted, its head in gold: `capital "corinthian"`, `flutes 1`, `color "#f3ecd2"`, `capitalColor "#d9a441"`

A round column with a base and a head, plain or fluted.

| Numbers | |
| --- | --- |
| As it comes | `width` 0.4, `height` 3, `sides` 12, `flutes` 0, `taper` 0.86 |
| `capital` | `plain`, `doric`, `ionic`, `corinthian` |
| Colours | `color`, `capitalColor` |
| Outputs | `geometry` |

### `geo:shingles`

![fishscale, diamond, square, sawtooth, hexagon](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-shingles.jpg)

Left to right:

1. fishscale: `pattern "fishscale"`, `width 2`, `height 1.2`, `color "#9db7cf"`, `altColor "#c9d6e3"`
2. diamond: `pattern "diamond"`, `width 2`, `height 1.2`, `color "#9db7cf"`, `altColor "#c9d6e3"`
3. square: `pattern "square"`, `width 2`, `height 1.2`, `color "#9db7cf"`, `altColor "#c9d6e3"`
4. sawtooth: `pattern "sawtooth"`, `width 2`, `height 1.2`, `color "#9db7cf"`, `altColor "#c9d6e3"`
5. hexagon: `pattern "hexagon"`, `width 2`, `height 1.2`, `color "#9db7cf"`, `altColor "#c9d6e3"`

A wall of shaped shingles in rows, each row half a shingle along from the one below.

| Numbers | |
| --- | --- |
| As it comes | `width` 3, `height` 1, `size` 0.16 |
| `pattern` | `fishscale`, `diamond`, `square`, `sawtooth`, `hexagon` |
| Colours | `color`, `altColor`, `lineColor` |
| Outputs | `geometry` |

### `geo:pediment`

![shingles under a sunburst, boards, with a truss, plain, the sunburst over most of it](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-pediment.jpg)

Left to right:

1. shingles under a sunburst: `color "#2f6b73"`, `altColor "#2e5fa3"`, `trimColor "#f3ecd2"`, `sunColor "#d9a441"`, `sunAltColor "#7b2d3a"`
2. boards, with a truss: `field "boards"`, `truss 1`, `sunburst 0`, `color "#b5533c"`, `trimColor "#4a5b7a"`
3. plain, the sunburst over most of it: `field "plain"`, `sunburst 0.75`, `window 0`, `color "#e6cf7a"`, `trimColor "#f3ecd2"`, `sunColor "#b5483c"`, `sunAltColor "#f3ecd2"`

The triangle of wall under a roof's two slopes: shingles, boards or plain, with a sunburst, a window, boards along the slopes, a truss and a finial.

| Numbers | |
| --- | --- |
| As it comes | `width` 7, `height` 3, `pitch` 40, `barge` 0.24, `out` 0.3, `eave` 0.3, `finial` 0.9, `sunburst` 0.4, `window` 0.8, `windowHeight` 1.1, `size` 0.17, `truss` 0, `scrolls` 1 |
| `field` | `shingles`, `boards`, `plain` |
| `pattern` | `fishscale`, `diamond`, `square`, `sawtooth`, `hexagon` |
| Colours | `color`, `altColor`, `lineColor`, `trimColor`, `bargeColor`, `sunColor`, `sunAltColor`, `finialColor`, `glassColor`, `sashColor` |
| Outputs | `geometry`, `glass` |

### `geo:turret`

![as it comes, taller, with three floors of windows](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-turret.jpg)

Left to right:

1. as it comes: `color "#9db7cf"`, `bandColor "#f3ecd2"`, `trimColor "#f3ecd2"`
2. taller, with three floors of windows: `height 9.5`, `storey 3.1`, `bands 3`, `color "#b8a5c2"`, `bandColor "#f3ecd2"`, `trimColor "#f3ecd2"`

A round turret against a wall, with rings round it, windows facing out, a pointed roof and a spike.

| Numbers | |
| --- | --- |
| As it comes | `width` 2.2, `height` 6, `cone` 2.8, `sides` 12, `windows` 3, `bands` 2, `finial` 0.8, `storey` 3.4 |
| Colours | `color`, `bandColor`, `roofColor`, `trimColor`, `glassColor`, `finialColor` |
| Outputs | `geometry`, `glass` |

### `geo:chimney`

![as it comes, wide](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-chimney.jpg)

Left to right:

1. as it comes: `color "#8a4f3d"`
2. wide: `width 1.4`, `height 3`, `color "#8a4f3d"`

A shaft, a band and two pots, standing up from a rectangle.

| Numbers | |
| --- | --- |
| As it comes | `width` 0.7, `depth` 0.7, `height` 2.4 |
| Colours | `color`, `potColor` |
| Outputs | `geometry` |

### `geo:storefront`

![as it comes, three panes a window, a striped awning, the door at one end](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/part-storefront.jpg)

Left to right:

1. as it comes
2. three panes a window, a striped awning: `width 6`, `bays 3`, `awning 1.2`, `color "#2f3a52"`, `awningColor "#8a2f3a"`
3. the door at one end: `doorAt 0.15`, `recess 0.5`, `color "#274a3a"`

A shop front: a pier each end, a sign band, show windows over a low solid base with a row of small lights above, a door set back, and an awning.

| Numbers | |
| --- | --- |
| As it comes | `width` 5, `height` 3.4, `bulkhead` 0.5, `transom` 0.55, `fascia` 0.5, `pier` 0.22, `bays` 2, `door` 1.05, `doorAt` 0.5, `recess` 0.9, `awning` 0 |
| Colours | `color`, `bulkheadColor`, `fasciaColor`, `glassColor`, `wallColor`, `doorColor`, `awningColor`, `awningAltColor` |
| Outputs | `geometry`, `glass` |

## A building from rules

Every kind above is a short list of rules, run by `geo:grammar`. A rule replaces a named shape by others, mostly by cutting its box into parts; a name with no rule is a final piece, and a part stands in it. `rules` is the list and `start` names the shape to begin with (the first rule's, left out). `params` are numbers the rules use.

    node /geo/house geo:grammar
    set rules ["Lot = extrude(floors * 3 + 0.6) Mass", "Mass = comp { front: Front | side: Wall | top: Roof }", "Front = split(y) { ~3: Floor * | 0.6: Cornice }", "Floor = split(x) { 0.4: Wall | ~2.2: Bay * | 0.4: Wall }", "Bay = split(x) { ~1: Wall | 1.1: Opening | ~1: Wall }", "Opening = split(y) { 0.9: Wall | 1.5: Window | ~1: Wall }"]
    set width 9
    set depth 12
    set params {"floors": 3}

[The specification](../SPEC.md#buildings) has every rule there is. A `definition` on `geo:building` is such rules with the numbers, parts and colours that finish them, and a program adds its own by name with `buildings(contexts, { kinds })`. [Digital assets](../assets.md) says how kinds and definitions work across every package.

## What every building takes

| Set | To |
| --- | --- |
| `kind`, `seed` | Which building. |
| `width`, `depth`, `floors` | Its lot and its height, in place of the seed's choice. |
| `params` | Any of the kind's numbers and options. |
| `paint`, `colors` | A paint by name; one colour. |
| `parts` | Any number or colour of any part. |
| `detail` | `full`, `panels`, `mass`, `auto` (from a `distance`) or `lod` (every level, for the renderer to change between). |
| `surfaces` | `mesh`, or `image`: brick and boards as small repeating images. |
| `instances` | `on`: each part made once and placed. |
| `footprint`, `fronts` | A lot of any shape, and which of its walls are fronts. |
| `definition` | A kind written in the scene, or changes to a named one. |

![full, panels, mass](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/buildings/detail.jpg)

Left to right:

1. full: `seed 2`, `paint "sage"`, `detail "full"`
2. panels: `seed 2`, `paint "sage"`, `detail "panels"`
3. mass: `seed 2`, `paint "sage"`, `detail "mass"`

## How heavy each kind is

Triangles for seed 1, glass included. `surfaces "image"`, `detail "panels"` and `detail "mass"` each make a
building lighter; with `instances "on"` the same triangles are drawn but fewer are stored.

| Kind | Full | Walls as images | Panels | Mass | Stored with instances |
| --- | ---: | ---: | ---: | ---: | ---: |
| `italianate` | 9,713 | 9,069 | 254 | 12 | 7,589 |
| `victorian` | 11,577 | 10,587 | 322 | 12 | 10,941 |
| `queenanne` | 14,507 | 13,975 | 334 | 12 | 14,189 |
| `edwardian` | 6,046 | 5,128 | 384 | 12 | 4,214 |
| `georgian` | 23,783 | 7,517 | 1,160 | 12 | 9,917 |
| `modern` | 1,660 | 918 | 146 | 12 | 1,300 |
| `contemporary` | 4,814 | 1,606 | 456 | 12 | 4,114 |
| `warehouse` | 13,341 | 9,031 | 586 | 12 | 3,351 |
| `tower` | 7,764 | 7,764 | 5,598 | 12 | 6,196 |
