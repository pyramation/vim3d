import { type CatalogPart, catalogPart, type CatalogPicture, type Part, partMarkdown, pictureRow, pictureRows, type View } from '@vim3d/kit';

import { joints } from './figure.js';
import { personNotes, personParts } from './parts.js';
import { gaits, personChoices } from './person.js';

/**
 * The catalogue: every kind of person the package knows and every choice a person has, described as data, each
 * with scenes that show it. `docs/people/README.md` is written from this, so a host can list the same things.
 */
export type PersonPicture = CatalogPicture;
export type CatalogPerson = CatalogPart;

// People are shown near, on a pale floor, turned a little so that what is on their backs shows.
const view: View = { gap: 1.35, eye: [0, 1.75, 8.2], look: [0, 0.92, 0], fovy: 22, turn: 18, per: 4, ground: 'concrete', size: [1200, 460] };
const wide: View = { ...view, gap: 1.3, eye: [0, 1.8, 11], look: [0, 0.9, 0] };
// Heads, for what is worn on them.
const near: View = { ...view, gap: 0.54, eye: [0, 1.72, 3.3], look: [0, 1.56, 0], fovy: 20, turn: 24, size: [1200, 400] };

/** What is pictured for each choice: the kind it is shown on, and settings that let it be seen. */
const shown: Readonly<Record<string, { on: string; view: View; set?: string }>> = {
  pose: { on: 'commuter', view: wide, set: 'set carries none\n' },
  outerwear: { on: 'commuter', view, set: 'set bag none\nset carries none\nset pose idle\n' },
  hair: { on: 'shopper', view: { ...near, eye: [0, 1.82, 3.3], look: [0, 1.66, 0] }, set: 'set hat none\n' },
  hat: { on: 'jogger', view: near, set: 'set hair short\nset pose idle\n' },
  bag: { on: 'shopper', view: { ...view, turn: 150 }, set: 'set carries none\n' },
  carries: { on: 'jogger', view, set: 'set pose stroll\n' },
  glasses: { on: 'jogger', view: near, set: 'set pose idle\n' },
};
/** What is pictured in the pose it is made for. */
const fitting: Readonly<Record<string, string>> = { board: 'set pose carry-board\n', riding: 'set pose ride-board\n' };

function pictures(part: Part): PersonPicture[] {
  const name = part.type.slice(4), kinds = Object.keys(part.kinds ?? {});
  const all = pictureRows(name, kinds, view.per ?? 4, (called, labels) => pictureRow(called, part.type, view, labels, kind => `set kind ${kind}\n`, part.type));
  for (const [choice, from] of Object.entries(part.choices ?? {})) {
    const { on, view: seen, set = '' } = shown[choice];
    all.push(...pictureRows(`${name}-${choice}`, from, choice === 'pose' ? 6 : 6, (called, labels) =>
      pictureRow(called, part.type, seen, labels, label => `set kind ${on}\n${set}set ${choice} ${label}\n${fitting[label] ?? ''}`, `${part.type}, a ${on} by ${choice}`)));
  }
  // A stride, in six steps of it: seen from the side, walking to the right.
  const steps = ['step-1', 'step-2', 'step-3', 'step-4', 'step-5', 'step-6'];
  all.push(pictureRow(`${name}-walking`, part.type, { ...wide, turn: 90, gap: 1.5 }, steps, step => `set kind professional\nset pose walk\nset carries none\nset travel ${+((steps.indexOf(step) + 0.5) / 6 * 1.4).toFixed(3)}\n`, `${part.type}, one stride of a walk: travel from 0.117 to 1.283 of a stride of 1.4`));
  return all;
}

export interface PeopleCatalog { readonly parts: readonly CatalogPerson[] }

export function peopleCatalog(parts: readonly Part[] = personParts): PeopleCatalog {
  return { parts: parts.map(part => catalogPart(part, personNotes, pictures(part))) };
}

/** The catalogue as a page of Markdown, with its pictures in the gallery (github.com/vim3d/gallery), or in `images`. */
export function peopleCatalogMarkdown(catalog: PeopleCatalog, images = 'https://raw.githubusercontent.com/vim3d/gallery/main/catalog/people'): string {
  const person = catalog.parts[0], picture = (choice: string): string =>
    person.pictures.filter(one => one.name === `person-${choice}` || one.name.startsWith(`person-${choice}-`)).map(one => `![${one.labels.join(', ')}](${images}/${one.name}.jpg)\n\n`).join('');
  const choices = Object.keys(personChoices);
  // The section of the part, with only the pictures of its kinds: the pictures of its choices come after, each under its own heading.
  const kinds = { ...person, pictures: person.pictures.filter(one => one.name !== 'person-walking' && !choices.some(choice => one.name.startsWith(`person-${choice}`))) };
  const walking = person.pictures.find(one => one.name === 'person-walking')!;
  const about: Readonly<Record<string, string>> = {
    pose: 'How the person stands, walks or sits. Pictured without what the kind carries.',
    outerwear: 'What is worn on top. A `tee` has short sleeves and bare arms; a `coat` falls to the knee; a `puffer` is quilted.',
    hair: 'The hair, pictured without a hat. Under a hat it is tucked in.',
    hat: 'What is worn on the head.',
    bag: 'What is carried on the back or across the body, pictured from behind.',
    carries: 'What is in the hands, or under the feet. `board` is a skateboard under the arm, made for the pose `carry-board`; `riding` is one under the feet, made for `ride-board`.',
    glasses: 'With `sunglasses` the eyes are covered.',
  };
  return `# People

Everything here is made by \`@vim3d/people\`: a person is one node. Nothing is a stored model: a person is built from
a kind and a few numbers when the scene is read, and any number, choice or colour can be set.

This page is written by \`packages/people/scripts/catalog.mjs\` from the package's own data. Lengths are in scene
units, which are metres. A person stands on the ground about the origin and faces +z, with the left hand toward +x.

- [A person in three lines](#a-person-in-three-lines)
- [\`geo:person\`](#geoperson): its kinds, its build and its colours
- ${choices.map(choice => `[\`${choice}\`](#${choice})`).join(', ')}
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

${partMarkdown(kinds, images)}${choices.map(choice => `## \`${choice}\`\n\n${picture(choice)}${about[choice]} One of ${personChoices[choice as keyof typeof personChoices].map(one => '`' + one + '`').join(', ')}.\n\n`).join('')}## A pose of your own

A pose is a turn at each of thirteen joints: ${joints.map(joint => '`' + joint + '`').join(', ')}. \`turns\` lays turns
of your own over the pose, each about x, y and z in degrees. Less than 0 about x swings a limb that hangs down
forward; about y turns it to the person's left.

    node /geo/someone geo:person
    set kind shopper
    set turns {"head": [0, 40, 0], "shoulderR": [-150, 0, -20], "elbowR": [-30, 0, 0]}
    add geo
    name someone
    connect /geo/someone/geometry /obj/someone/geometry

## Walking

![${walking.labels.join(', ')}](${images}/${walking.name}.jpg)

\`travel\` is how far a person has walked. It turns the legs and arms through their stride, one stride every \`stride\` units, and sets the lower foot on the ground, so the body rises and falls as it goes. The poses that walk are ${Object.keys(gaits).map(gait => '`' + gait + '`').join(', ')}; in any other pose a person is moved and does not step.

With a \`path\`, a list of \`[x, z]\` points, \`travel\` also takes the person along it, facing the way it goes, and back again from the end. Because the stride follows the distance, the feet do not slide. An expression drives \`travel\` through time: \`$T\` is the scene's time in seconds, so this is a walk at 1.3 units a second.

    node /geo/walker geo:person
    set kind professional
    set pose walk
    set path [[-6, 0], [6, 0], [6, 4]]
    expr /geo/walker/travel "$T * 1.3"
    add geo
    name walker
    connect /geo/walker/geometry /obj/walker/geometry

![People walking](https://raw.githubusercontent.com/vim3d/gallery/main/starter/walkers.gif)

That is the starter's \`walkers\` scene. With no path, \`wander\` is how far from where it stands a person wanders: to five places within that reach and back, chosen by \`seed\`.

    node /geo/idler geo:person
    set kind tourist
    set pose stroll
    set wander 4
    set seed 2
    expr /geo/idler/travel "$T * 0.9"

The person is made again at each frame, so this is for the people a scene is about: tens, not thousands. A crowd that stands still costs nothing each frame.

## A kind of your own

A \`definition\` is a kind written in the scene: laid over the kind it is \`from\`, it says only what differs, as \`numbers\`, \`choices\`, \`colors\` and \`words\`. A setting of the node is laid over it in turn.

    node /geo/mine geo:person
    set definition {"from": "jogger", "numbers": {"height": 1.9}, "choices": {"hat": "cap", "glasses": "sunglasses"}, "colors": {"color": "#2f6fb0"}}

A program that reads scenes gives such definitions names, and they are then kinds like the ones on this page. [Digital assets](../assets.md) says how.

## A crowd

A person is about 1,500 triangles. For many of them, make a few and draw each at many places with \`geo:copy\`
(\`set instances on\`): the mesh is made once however many stand there. The \`people\` scene of the
[starter](../../starter/README.md) does this along a street.
`.trimEnd() + '\n';
}
