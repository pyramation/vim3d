# People

Everything here is made by `@vim3d/people`: a person is one node. Nothing is a stored model: a person is built from
a kind and a few numbers when the scene is read, and any number, choice or colour can be set.

This page is written by `packages/people/scripts/catalog.mjs` from the package's own data. Lengths are in scene
units, which are metres. A person stands on the ground about the origin and faces +z, with the left hand toward +x.

- [A person in three lines](#a-person-in-three-lines)
- [`geo:person`](#geoperson): its kinds, its build and its colours
- [`pose`](#pose), [`outerwear`](#outerwear), [`hair`](#hair), [`hat`](#hat), [`bag`](#bag), [`carries`](#carries), [`glasses`](#glasses)
- [A pose of your own](#a-pose-of-your-own), [walking](#walking), [a kind of your own](#a-kind-of-your-own)
- [A crowd](#a-crowd)

## A person in three lines

    node /geo/someone geo:person
    set kind commuter
    add geo
    name someone
    connect /geo/someone/geometry /obj/someone/geometry

A kind is a whole person: a build, clothes, a pose and colours. Anything about it can then be changed by name:

    node /geo/someone geo:person
    set kind jogger
    set height 1.9
    set hat cap
    set glasses sunglasses
    set color "#2f6fb0"
    set pose wave

## The kinds

### `geo:person`

![commuter, skater, professional, tourist](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person.jpg)

![shopper, courier, jogger, child](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-2.jpg)

A person, standing on the ground about the origin and facing +z, with the left hand toward +x.

| Kind | What it is | `height` | `shoulders` | `depth` | `limbs` | `head` | `travel` | `stride` | `wander` | `seed` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `commuter` | On the way to work in a hoodie and a beanie, a daypack on the back and a cup of coffee in hand. | 1.78 | 1.04 | 0.98 | 1 | 1 | 0 | 1.4 | 0 | 0 |
| `skater` | Slim, in a jacket with a cap on backwards, carrying a skateboard under one arm. | 1.75 | 0.92 | 0.88 | 0.9 | 1 | 0 | 1.4 | 0 | 0 |
| `professional` | Tall, walking in a long coat and sunglasses, a messenger bag across the body and a cup in hand. | 1.9 | 1.06 | 0.95 | 0.98 | 0.96 | 0 | 1.4 | 0 | 0 |
| `tourist` | Short, in a puffer jacket and a bucket hat, hair in a ponytail and a daypack, out for a look round. | 1.66 | 0.96 | 0.95 | 0.96 | 1.02 | 0 | 1.4 | 0 | 0 |
| `shopper` | Broad, standing in a denim jacket and a beanie with long hair, a tote bag in one hand. | 1.84 | 1.18 | 1.1 | 1.1 | 0.98 | 0 | 1.4 | 0 | 0 |
| `courier` | In a hoodie, a cap and sunglasses with a courier bag slung over one shoulder, looking up for a house number. | 1.78 | 1.04 | 0.98 | 1 | 1 | 0 | 1.4 | 0 | 0 |
| `jogger` | Slim, running in a short-sleeved shirt with hair tied back, in mid stride. | 1.75 | 0.92 | 0.88 | 0.9 | 1 | 0 | 2.4 | 0 | 0 |
| `child` | A child of about eight, small with a larger head, in a short-sleeved shirt and a cap with a daypack, waving. | 1.28 | 0.94 | 1 | 1.02 | 1.24 | 0 | 1.4 | 0 | 0 |

`height`: From the ground to the top of the head, standing straight. `shoulders`: How wide the shoulders, waist and hips are: 1 is as wide as most. `depth`: How deep the chest is, from front to back, likewise. `limbs`: How thick the arms and legs are, likewise. `head`: How large the head is for the body, likewise. `travel`: How far it has walked, in scene units. It turns the legs and arms through their stride and, with a `path`, moves it along. An expression can drive it: `expr /geo/walker/travel "$T * 1.3"`. `stride`: How far it goes in two steps, a left and a right. `wander`: With no `path`, how far from where it stands it wanders: it walks to five places within that reach and back. `seed`: Which places it wanders to.

`pose` is one of `idle`, `sit-ground`, `jog`, `walk`, `swagger`, `wave`, `stroll`, `carry-board`, `ride-board`, `sit`, `look-up`. `outerwear` is one of `hoodie`, `jacket`, `puffer`, `coat`, `tee`. `hair` is one of `short`, `long`, `ponytail`, `afro`, `buzz`, `bob`. `hat` is one of `none`, `beanie`, `cap`, `cap-backwards`, `bucket`, `helmet`. `bag` is one of `none`, `daypack`, `courier`, `messenger`. `carries` is one of `none`, `cup`, `tote`, `board`, `riding`. `glasses` is one of `none`, `sunglasses`.

Each is the first of these unless the kind has its own: `commuter` pose `stroll`, outerwear `hoodie`, hair `short`, hat `beanie`, bag `daypack`, carries `cup`; `skater` pose `carry-board`, outerwear `jacket`, hair `short`, hat `cap-backwards`, carries `board`; `professional` pose `walk`, outerwear `coat`, hair `bob`, bag `messenger`, carries `cup`, glasses `sunglasses`; `tourist` pose `swagger`, outerwear `puffer`, hair `ponytail`, hat `bucket`, bag `daypack`; `shopper` pose `idle`, outerwear `jacket`, hair `long`, hat `beanie`, carries `tote`; `courier` pose `look-up`, outerwear `hoodie`, hair `buzz`, hat `cap`, bag `courier`, glasses `sunglasses`; `jogger` pose `jog`, outerwear `tee`, hair `ponytail`; `child` pose `wave`, outerwear `tee`, hair `short`, hat `cap`, bag `daypack`.

`turns`: An object of joints, each with its turns about x, y and z in degrees, laid over the pose. The joints are `pelvis`, `torso`, `head`, `shoulderL`, `elbowL`, `shoulderR`, `elbowR`, `hipL`, `kneeL`, `ankleL`, `hipR`, `kneeR`, `ankleR`. `path`: A list of `[x, z]` points to walk along, there and back: `travel` says how far it has gone. It faces the way it is going.

Colours: `skinColor` #d49d79, `hairColor` #221b18, `hatColor` #9e3e2c, `color` #3c4854, `shirtColor` #d6cfc0, `pantsColor` #28303b, `shoeColor` #cfc8ba, `soleColor` #1f2126, `accentColor` #c9933c, `bagColor` #4b5944, `carriedColor` #e3dcd0, `carriedAccentColor` #825838, `metalColor` #7f878f, `eyeColor` #1c1d22, `gripColor` #202227. `skater` comes with `skinColor` #be8058 and `hairColor` #1a1514 and `hatColor` #9c2b27 and `color` #c48629 and `shirtColor` #e3ddd0 and `pantsColor` #2d3138 and `shoeColor` #202227 and `soleColor` #dcd5c7 and `accentColor` #23364f and `bagColor` #262930 and `carriedColor` #b5392e and `carriedAccentColor` #d9b54c and `metalColor` #8e969e. `professional` comes with `skinColor` #7a4b32 and `hairColor` #151214 and `hatColor` #262a30 and `color` #3a3532 and `shirtColor` #26453e and `pantsColor` #232224 and `shoeColor` #382319 and `soleColor` #181615 and `accentColor` #8c623d and `bagColor` #5c3a24 and `carriedColor` #e4dfd5 and `carriedAccentColor` #285e49 and `metalColor` #8a9096. `tourist` comes with `skinColor` #deb090 and `hairColor` #4a2c1c and `hatColor` #276360 and `color` #c25132 and `shirtColor` #dcd4c4 and `pantsColor` #46503d and `shoeColor` #dad4c9 and `soleColor` #9e4c32 and `accentColor` #d9ad42 and `bagColor` #2c486e and `carriedColor` #dcd3c4 and `carriedAccentColor` #2c486e and `metalColor` #848d94. `shopper` comes with `skinColor` #a66d4a and `hairColor` #301d14 and `hatColor` #8c3d28 and `color` #3b5678 and `shirtColor` #9e462d and `pantsColor` #948062 and `shoeColor` #472d1f and `soleColor` #221c18 and `accentColor` #c4a266 and `bagColor` #664c35 and `carriedColor` #d1c5ae and `carriedAccentColor` #344c66 and `metalColor` #868d94. `courier` comes with `skinColor` #e0b597 and `hairColor` #38291e and `hatColor` #282d35 and `color` #4c6e50 and `shirtColor` #23292f and `pantsColor` #272c33 and `shoeColor` #24282e and `soleColor` #c26b27 and `accentColor` #c76c26 and `bagColor` #bf5b24 and `carriedColor` #dcd5c7 and `carriedAccentColor` #4c6e50 and `metalColor` #8d969e. `jogger` comes with `skinColor` #c98f6b and `hairColor` #5a3a22 and `color` #d8553a and `shirtColor` #d8553a and `pantsColor` #22262d and `shoeColor` #e8e4da and `soleColor` #3fa7a0 and `accentColor` #3fa7a0. `child` comes with `skinColor` #e2b594 and `hairColor` #6b4a2b and `hatColor` #2f6fb0 and `color` #e3b23c and `shirtColor` #e3b23c and `pantsColor` #3d5a80 and `shoeColor` #d94f3d and `soleColor` #f0ece2 and `accentColor` #f0ece2 and `bagColor` #c8453a.

## `pose`

![idle, sit-ground, jog, walk, swagger, wave](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-pose.jpg)

![stroll, carry-board, ride-board, sit, look-up](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-pose-2.jpg)

How the person stands, walks or sits. Pictured without what the kind carries. One of `idle`, `sit-ground`, `jog`, `walk`, `swagger`, `wave`, `stroll`, `carry-board`, `ride-board`, `sit`, `look-up`.

## `outerwear`

![hoodie, jacket, puffer, coat, tee](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-outerwear.jpg)

What is worn on top. A `tee` has short sleeves and bare arms; a `coat` falls to the knee; a `puffer` is quilted. One of `hoodie`, `jacket`, `puffer`, `coat`, `tee`.

## `hair`

![short, long, ponytail, afro, buzz, bob](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-hair.jpg)

The hair, pictured without a hat. Under a hat it is tucked in. One of `short`, `long`, `ponytail`, `afro`, `buzz`, `bob`.

## `hat`

![none, beanie, cap, cap-backwards, bucket, helmet](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-hat.jpg)

What is worn on the head. One of `none`, `beanie`, `cap`, `cap-backwards`, `bucket`, `helmet`.

## `bag`

![none, daypack, courier, messenger](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-bag.jpg)

What is carried on the back or across the body, pictured from behind. One of `none`, `daypack`, `courier`, `messenger`.

## `carries`

![none, cup, tote, board, riding](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-carries.jpg)

What is in the hands, or under the feet. `board` is a skateboard under the arm, made for the pose `carry-board`; `riding` is one under the feet, made for `ride-board`. One of `none`, `cup`, `tote`, `board`, `riding`.

## `glasses`

![none, sunglasses](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-glasses.jpg)

With `sunglasses` the eyes are covered. One of `none`, `sunglasses`.

## A pose of your own

A pose is a turn at each of thirteen joints: `pelvis`, `torso`, `head`, `shoulderL`, `elbowL`, `shoulderR`, `elbowR`, `hipL`, `kneeL`, `ankleL`, `hipR`, `kneeR`, `ankleR`. `turns` lays turns
of your own over the pose, each about x, y and z in degrees. Less than 0 about x swings a limb that hangs down
forward; about y turns it to the person's left.

    node /geo/someone geo:person
    set kind shopper
    set turns {"head": [0, 40, 0], "shoulderR": [-150, 0, -20], "elbowR": [-30, 0, 0]}
    add geo
    name someone
    connect /geo/someone/geometry /obj/someone/geometry

## Walking

![step-1, step-2, step-3, step-4, step-5, step-6](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people/person-walking.jpg)

`travel` is how far a person has walked. It turns the legs and arms through their stride, one stride every `stride` units, and sets the lower foot on the ground, so the body rises and falls as it goes. The poses that walk are `walk`, `stroll`, `swagger`, `jog`, `carry-board`; in any other pose a person is moved and does not step.

With a `path`, a list of `[x, z]` points, `travel` also takes the person along it, facing the way it goes, and back again from the end. Because the stride follows the distance, the feet do not slide. An expression drives `travel` through time: `$T` is the scene's time in seconds, so this is a walk at 1.3 units a second.

    node /geo/walker geo:person
    set kind professional
    set pose walk
    set path [[-6, 0], [6, 0], [6, 4]]
    expr /geo/walker/travel "$T * 1.3"
    add geo
    name walker
    connect /geo/walker/geometry /obj/walker/geometry

![People walking](https://raw.githubusercontent.com/vim3d/gallery/main/starter/walkers.gif)

That is the starter's `walkers` scene. With no path, `wander` is how far from where it stands a person wanders: to five places within that reach and back, chosen by `seed`.

    node /geo/idler geo:person
    set kind tourist
    set pose stroll
    set wander 4
    set seed 2
    expr /geo/idler/travel "$T * 0.9"

The person is made again at each frame, so this is for the people a scene is about: tens, not thousands. A crowd that stands still costs nothing each frame.

## A kind of your own

A `definition` is a kind written in the scene: laid over the kind it is `from`, it says only what differs, as `numbers`, `choices`, `colors` and `words`. A setting of the node is laid over it in turn.

    node /geo/mine geo:person
    set definition {"from": "jogger", "numbers": {"height": 1.9}, "choices": {"hat": "cap", "glasses": "sunglasses"}, "colors": {"color": "#2f6fb0"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.

## A crowd

A person is about 1,500 triangles. For many of them, make a few and draw each at many places with `geo:copy`
(`set instances on`): the mesh is made once however many stand there. The `people` scene of the
[starter](../../starter/README.md) does this along a street.
