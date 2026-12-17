# Vehicles

Everything here is made by `@vim3d/vehicles`: what drives, parks and runs on rails. Each is one node. Nothing is a
stored model: a vehicle is built from its kind and a few numbers when the scene is read, and any number, choice or
colour of it can be set.

This page is written by `packages/vehicles/scripts/catalog.mjs` from the package's own data. Lengths are in
scene units, which are metres. A vehicle stands on the ground about the origin with its front toward +x.

- [A car in three lines](#a-car-in-three-lines)
- [On the road](#on-the-road): [`geo:car`](#geocar), [`geo:motorcycle`](#geomotorcycle)
- [On rails](#on-rails): [`geo:tram`](#geotram)
- [People aboard](#people-aboard)
- [A kind of your own](#a-kind-of-your-own)
- [In a street](#in-a-street)

## A car in three lines

    node /geo/cab geo:car
    set kind taxi
    add geo
    name cab
    connect /geo/cab/geometry /obj/cab/geometry

A kind is a whole vehicle. Anything about it can then be changed by name:

    node /geo/mine geo:car
    set kind sedan
    set livery stripes
    set wheels wire
    set top rack
    set color "#2c4a78"
    set length 5.2

## Glass you can see through

As it comes a car's glass is tinted and part of its `geometry`, and a closed car is drawn without its seats. With
`set glass clear` the seats are drawn and the windows are the `glass` output, a mesh of their own in `clearColor`.
Connect it to an object that is partly solid to see through them:

    node /geo/cab geo:car
    set kind taxi
    set glass clear
    add geo
    name cab
    connect /geo/cab/geometry /obj/cab/geometry
    add geo
    name cab-glass
    diffuse 1 1 1 0.25
    roughness 0.2
    connect /geo/cab/glass /obj/cab-glass/geometry

The pictures of the kinds below are made this way.

## On the road

### `geo:car`

![sedan, taxi, hatchback](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car.jpg)

![suv, crossover, robotaxi](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-2.jpg)

![shuttle, convertible, lowrider](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-3.jpg)

![muscle, pickup, van](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-4.jpg)

![cargo-van, bus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-5.jpg)

![none, stripes, pinstripe, two-tone, checker, band](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-livery.jpg)

![convertible, sedan, taxi, pickup](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-people.jpg)

![sedan, crossover, cargo-van, shuttle](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/car-tinted.jpg)

A vehicle, standing on the road with its front toward +x: a car, a van or a bus. A street parks them along its curbs and drives them in its lanes.

| Kind | What it is | `length` | `width` | `height` | `wheelbase` | `wheel` | `tyre` | `clearance` | `hood` | `belt` | `deck` | `cabinBack` | `roofBack` | `roofFront` | `cabinFront` | `nose` | `tail` | `roof` | `ride` | `steer` | `scoop` | `rearWheel` | `rim` | `noseLength` | `bed` | `board` | `people` | `seed` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `sedan` | A saloon car of four doors: a bonnet, a cabin and a boot, chrome bumpers and a grille between its lamps. | 4.7 | 1.82 | 1.42 | 2.75 | 0.33 | 0.23 | 0.2 | 0.92 | 0.98 | 0.96 | 0.2 | 0.31 | 0.6 | 0.71 | 0.9 | 0.92 | 0.8 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `taxi` | A saloon car in a cab's yellow, a band of checkers along each side and a lit sign on its roof. | 4.7 | 1.82 | 1.42 | 2.75 | 0.33 | 0.23 | 0.2 | 0.92 | 0.98 | 0.96 | 0.2 | 0.31 | 0.6 | 0.71 | 0.9 | 0.92 | 0.8 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `hatchback` | A small car with a short bonnet, its roof carried to an upright back. | 4.16 | 1.78 | 1.59 | 2.6 | 0.32 | 0.23 | 0.19 | 0.89 | 1.01 | 1.02 | 0.055 | 0.18 | 0.64 | 0.79 | 0.9 | 0.94 | 0.8 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `suv` | A tall car on large wheels, with a rack on its roof. | 4.75 | 1.9 | 1.72 | 2.85 | 0.37 | 0.25 | 0.24 | 1.04 | 1.1 | 1.1 | 0.03 | 0.09 | 0.62 | 0.75 | 0.92 | 0.96 | 0.84 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `crossover` | An electric car: a tall body on large wheels whose roof falls away to the tail, with a thin line of light for lamps. | 4.75 | 1.93 | 1.66 | 2.9 | 0.43 | 0.29 | 0.27 | 1 | 0.95 | 1.12 | 0.025 | 0.203 | 0.59 | 0.81 | 0.93 | 0.96 | 0.84 | 0 | 0 | 0 | 1 | 0.2794 | 0 | 0 | 0 | 0 | 0 |
| `robotaxi` | An electric car that drives itself: a dome on its roof that turns to see, and smaller eyes at its nose, tail and sides. | 4.75 | 1.93 | 1.66 | 2.9 | 0.43 | 0.29 | 0.27 | 1 | 0.95 | 1.12 | 0.025 | 0.203 | 0.59 | 0.81 | 0.93 | 0.96 | 0.84 | 0 | 0 | 0 | 1 | 0.2794 | 0 | 0 | 0 | 0 | 0 |
| `shuttle` | A small car that drives itself and has no front or back to speak of: a glass box in two colours, a pod at each corner of its roof to see with. | 3.63 | 1.91 | 1.94 | 2.52 | 0.31 | 0.24 | 0.18 | 0.99 | 1.01 | 0.99 | 0.025 | 0.1 | 0.9 | 0.975 | 0.93 | 0.93 | 0.94 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `convertible` | A long open car: two seats and a wheel in a tub, behind a windscreen in a chrome frame. | 5.25 | 1.98 | 1.43 | 3.03 | 0.32 | 0.23 | 0.18 | 0.87 | 0.92 | 0.94 | 0.28 | 0.36 | 0.59 | 0.67 | 0.94 | 0.97 | 0.88 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `lowrider` | A long low saloon near the road on wire wheels with white walls, pinstriped, its roof covered. | 5.45 | 1.98 | 1.3 | 3.02 | 0.3 | 0.2 | 0.11 | 0.84 | 0.88 | 0.86 | 0.27 | 0.35 | 0.56 | 0.64 | 0.96 | 0.97 | 0.8 | -0.03 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `muscle` | A two-door car with a long bonnet and a scoop on it, wide wheels behind, two stripes from nose to tail and a lip on its boot. | 4.85 | 1.94 | 1.31 | 2.8 | 0.35 | 0.28 | 0.19 | 0.88 | 0.95 | 0.99 | 0.13 | 0.3 | 0.5 | 0.61 | 0.93 | 0.95 | 0.78 | 0 | 0 | 1 | 1.07 | 0 | 0 | 0 | 0 | 0 | 0 |
| `pickup` | A pickup truck: a cab, and an open bed behind it. | 5.4 | 1.98 | 1.8 | 3.4 | 0.38 | 0.26 | 0.26 | 1.1 | 1.16 | 1.08 | 0.4 | 0.43 | 0.6 | 0.72 | 0.94 | 0.98 | 0.86 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| `van` | A van: a short nose, glass for the driver, a box behind with a band along it and a rack on its roof. | 4.95 | 1.96 | 2 | 3 | 0.35 | 0.24 | 0.26 | 1.08 | 1.18 | 1.18 | 0.012 | 0.03 | 0.74 | 0.86 | 0.93 | 0.97 | 0.9 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `cargo-van` | A tall delivery van, one hull from its wrapped nose to its doors, its windows cut out of it. | 6.95 | 2.05 | 2.65 | 4.32 | 0.36 | 0.24 | 0.25 | 1.2 | 1.25 | 1.25 | 0.01 | 0.025 | 0.77 | 0.88 | 0.89 | 0.98 | 0.94 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `bus` | A city bus: a long box with a row of windows and a band under them, flat in front. | 12 | 2.55 | 3.05 | 6.1 | 0.48 | 0.3 | 0.3 | 1.3 | 1.38 | 1.38 | 0.004 | 0.012 | 0.965 | 0.978 | 0.97 | 0.98 | 0.95 | 0 | 0 | 0 | 1 | 0 | 0.2 | 0 | 0 | 0 | 0 |

`length`: From bumper to bumper. `width`: Across, without its mirrors. `height`: To its roof. `wheelbase`: From the front axle to the back one. `wheel`: The radius of a wheel. `tyre`: The width of a wheel. `clearance`: How far its floor is above the road. `hood`: The height of the bonnet. `belt`: The height of the line where the body ends and the glass begins. `deck`: The height of the boot, or of the floor of a pickup's bed. `cabinBack`: Where the cabin begins, as a share of the length from the back bumper. `roofBack`: Where the roof begins, likewise: the back window leans from `cabinBack` to here. `roofFront`: Where the roof ends: the windscreen leans from here to `cabinFront`. `cabinFront`: Where the cabin ends, at the foot of the windscreen. `nose`: How wide the front is, as a share of the width: less than 1 and the body narrows to its nose. `tail`: How wide the back is, likewise. `roof`: How wide the roof is, as a share of the width at the belt. `ride`: Raises the body on its wheels, or with less than 0 lowers it. `steer`: How far the front wheels are turned, in degrees: to the left with more than 0. `scoop`: From 0.5, a scoop on the bonnet. `rearWheel`: How much larger the back wheels are than the front. `rim`: The radius of the rim of a wheel. 0: as its `wheels` have it. `noseLength`: How long the nose is ahead of the bonnet. 0: 6% of the length; a bus has a short one for a flat front. `bed`: From 0.5, the deck behind the cabin is an open bed. `board`: From 0.5, an open car carries a surfboard in its other seat. `people`: How many people are aboard, the driver first: up to 4, or 2 in an open car, a van or a pickup. They show in an open car, or with `glass clear`. `seed`: Who they are: another number, other people.

`body` is one of `car`, `open`, `fastback`, `cargo`. `windows` is one of `full`, `coupe`, `panel`, `row`, `one`. `wheels` is one of `steel`, `wire`, `mag`, `whitewall`, `turbine`. `livery` is one of `none`, `stripes`, `pinstripe`, `two-tone`, `checker`, `band`. `top` is one of `none`, `sign`, `rack`, `vinyl`. `spoiler` is one of `none`, `ducktail`, `wing`. `sensors` is one of `none`, `dome`, `pods`, `bar`. `glass` is one of `tinted`, `clear`.

Each is the first of these unless the kind has its own: `taxi` livery `checker`, top `sign`; `hatchback` wheels `mag`; `suv` wheels `mag`, top `rack`; `crossover` body `fastback`, wheels `mag`; `robotaxi` body `fastback`, wheels `mag`, top `vinyl`, sensors `dome`; `shuttle` livery `two-tone`, sensors `pods`; `convertible` body `open`, wheels `mag`; `lowrider` wheels `wire`, livery `pinstripe`, top `vinyl`; `muscle` windows `coupe`, wheels `mag`, livery `stripes`, spoiler `ducktail`; `pickup` windows `one`; `van` windows `panel`, livery `band`, top `rack`; `cargo-van` body `cargo`, livery `two-tone`, top `rack`; `bus` windows `row`, livery `band`.

Colours: `color` #6f8291, `bandColor` #3d4852, `trimColor` #2b2e33, `chromeColor` #a9adb2, `glassColor` #1a232d, `clearColor` #73869b, `tyreColor` #19191c, `hubColor` #9a9ea3, `whitewallColor` #d9d4c7, `lightColor` #f0e9c4, `tailColor` #a8261f, `signalColor` #d98628, `plateColor` #e3dfd2, `interiorColor` #4a4a4e, `seatColor` #5a5560, `signColor` #f0e3a0, `shadowColor` #1d1d21, `vinylColor` #e6dfcf, `sensorColor` #c7cfd1, `lensColor` #263741, `boardColor` #f0deb1. `taxi` comes with `color` #e3ad1f and `bandColor` #1f1f22 and `trimColor` #2a2a2e and `hubColor` #8f9398 and `whitewallColor` #e4dfd0 and `interiorColor` #3a3a3e and `signColor` #f4ecd0. `hatchback` comes with `color` #b9bcc0. `suv` comes with `color` #2d473a and `interiorColor` #3a3a3e. `crossover` comes with `color` #7d8a94 and `trimColor` #191a1c and `vinylColor` #22252d and `hubColor` #626268 and `tailColor` #ed4034 and `lightColor` #fff8e6. `robotaxi` comes with `color` #efe6d6 and `bandColor` #35d1b5 and `sensorColor` #252932 and `lensColor` #344d64 and `seatColor` #805083 and `trimColor` #191a1c and `vinylColor` #22252d and `hubColor` #626268 and `tailColor` #ed4034 and `lightColor` #fff8e6. `shuttle` comes with `color` #75cfc2 and `bandColor` #324855 and `sensorColor` #2a3e47 and `lensColor` #b1f1df. `convertible` comes with `color` #438cbb and `bandColor` #739cb1 and `trimColor` #2a3036 and `chromeColor` #b4bbbe and `tailColor` #bc2f25 and `interiorColor` #a2a5a0. `lowrider` comes with `color` #7a2a8c and `bandColor` #d9a441 and `trimColor` #2a2530 and `chromeColor` #b9bcc0 and `tyreColor` #18181b and `hubColor` #c9c4b4 and `whitewallColor` #e8e2d2 and `lightColor` #f2e8b8 and `tailColor` #b3261e and `signalColor` #e08a24 and `plateColor` #e6e1d3 and `interiorColor` #c9b89a. `muscle` comes with `color` #c2481f and `bandColor` #1e1d1f and `trimColor` #222225 and `chromeColor` #b4b7bb and `tyreColor` #161618 and `hubColor` #8d9197 and `lightColor` #f3ecc8 and `tailColor` #b0241c and `signalColor` #dc8a2a and `interiorColor` #2a2a2d. `pickup` comes with `color` #8a2727 and `interiorColor` #3a3a3e. `van` comes with `color` #d8d2c2 and `bandColor` #2f6e6a and `trimColor` #33363b and `chromeColor` #9da1a6 and `hubColor` #b9bbb8 and `interiorColor` #55504a. `bus` comes with `color` #d9d6cc and `bandColor` #b3382c and `interiorColor` #3d4a5c.

Besides `geometry` it gives `glass`: With `glass clear`: its windows, as a mesh of their own, for a scene to draw so that the seats show through.

### `geo:motorcycle`

![cruiser, chopper, standard](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/motorcycle.jpg)

A motorcycle, standing on its wheels with its front toward +x. A street parks one in a space now and then.

| Kind | What it is | `wheelbase` | `wheel` | `tyre` | `rake` | `seat` | `bars` | `steer` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `cruiser` | A cruiser: a raked fork, a tank and a low seat over the engine, chrome pipes along each side. | 1.62 | 0.32 | 0.13 | 34 | 0.7 | 0.2 | 0 |
| `chopper` | A chopper: its fork far out in front, its seat near the road, its bars high. | 1.85 | 0.33 | 0.12 | 44 | 0.62 | 0.38 | 0 |
| `standard` | An upright motorcycle: a steep fork, a short wheelbase, low bars. | 1.45 | 0.31 | 0.12 | 26 | 0.78 | 0.1 | 0 |

`wheelbase`: From the front axle to the back one. `wheel`: The radius of a wheel. `tyre`: The width of a wheel. `rake`: How far its fork leans back, in degrees. `seat`: The height of its seat. `bars`: How far its handlebars rise above the head of the fork. `steer`: How far the front wheel is turned, in degrees: to the left with more than 0.

`wheels` is one of `wire`, `steel`, `mag`, `whitewall`, `turbine`. `livery` is one of `pinstripe`, `none`.

Each is the first of these unless the kind has its own: `standard` wheels `mag`, livery `none`.

Colours: `color` #1f4f8a, `bandColor` #d2a03a, `trimColor` #232428, `chromeColor` #b9bcc0, `tyreColor` #161618, `hubColor` #a6aaaf, `whitewallColor` #d9d4c7, `lightColor` #f3ecc8, `tailColor` #b0241c, `plateColor` #e3dfd2, `seatColor` #2b2622. `chopper` comes with `color` #1b1c1f and `bandColor` #b3261e. `standard` comes with `color` #a8261f.

## On rails

### `geo:tram`

![cablecar](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/tram.jpg)

![streetcar](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/tram-2.jpg)

![tram](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/vehicles/tram-3.jpg)

A car that runs on rails in the street, its front toward +x. A street runs them in its lanes that have `tracks` or a `cable`.

| Kind | What it is | `length` | `width` | `height` | `floor` | `open` | `windows` | `clerestory` | `pole` | `taper` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `cablecar` | A cable car: open at the front, with benches that face the street and a running board to stand on, a closed cabin behind, and a raised strip of small windows along its roof. | 8.4 | 2.4 | 3.2 | 0.75 | 0.48 | 4 | 1 | 0 | 0 |
| `streetcar` | An old streetcar, closed from end to end and rounded at both: two colours of paint, a row of windows, a pole to the wire. | 14 | 2.6 | 3.1 | 0.85 | 0 | 11 | 0 | 1 | 1.3 |
| `tram` | A modern tram: a long low car of glass, square at its ends, with an arm folded up to the wire. | 22 | 2.65 | 3.4 | 0.4 | 0 | 14 | 0 | 2 | 0.5 |

`length`: From end to end. `width`: Across. `height`: To the top of its roof. `floor`: How high its floor is above the rails. `open`: The share of its length, at the front, that has no walls: posts, benches that face the street, and a board to stand on. `windows`: How many windows each side of its closed part has. `clerestory`: From 0.5, a raised strip with small windows along its roof. `pole`: What reaches the wire: 0 nothing, 1 a pole that trails behind, 2 an arm that folds. `taper`: How far from each end it begins to narrow: a rounded end. 0: square.

`text` is what is written on it, in capital letters, figures and hyphens; a `/` starts a new line. As they come: `cablecar` `HILL ST`; `streetcar` `MARKET`; `tram` `CENTRAL`.

Colours: `color` #7a1f24, `trimColor` #e9dfc4, `roofColor` #b9a98a, `glassColor` #1a232d, `frameColor` #26282b, `seatColor` #7b5433, `lightColor` #f4f0dc, `signColor` #17181a, `textColor` #f2e9c9. `streetcar` comes with `color` #2f6b4f and `trimColor` #e9dfc4 and `roofColor` #c9c6bd. `tram` comes with `color` #d9dcdf and `trimColor` #b3382c and `roofColor` #5c6166.

## People aboard

`people` on `geo:car` seats that many in it, the driver first, hands on the wheel: up to 4, or 2 in an open car, a van or a pickup. `seed` says who they are. They are `geo:person`s from `@vim3d/people`, part of the car's own mesh, and they are made only where they show: in an open car, or with `glass clear`.

    node /geo/cab geo:car
    set kind taxi
    set glass clear
    set people 3
    set seed 5

## A kind of your own

A `definition` is a kind written in the scene: laid over the kind it is `from`, it says only what differs, as `numbers`, `choices`, `colors` and `words`. A setting of the node is laid over it in turn.

    node /geo/mine geo:car
    set definition {"from": "sedan", "numbers": {"length": 5.2, "ride": 0.1}, "choices": {"top": "sign", "livery": "checker"}, "colors": {"color": "#e3ad1f"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.

## In a street

A street from `@vim3d/streets` parks these along its curbs and drives them in its lanes, and runs trams in the
lanes that have `tracks` or a `cable`. It makes each kind once and draws it at every place one stands. See
[the streets page](../streets/README.md).
