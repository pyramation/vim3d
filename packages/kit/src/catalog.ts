import { type Part, partColors, partNumbers } from './part.js';

/** A picture of a part: a scene that shows it, what is in it from left to right, and its size. */
export interface CatalogPicture { readonly name: string; readonly labels: readonly string[]; readonly scene: string; readonly size: readonly [number, number] }

export interface CatalogPart {
  readonly type: string;
  readonly about: string;
  /** Its kinds, each with what it is and the numbers and colours it comes with. None: the part has no kinds. */
  readonly kinds: readonly { readonly name: string; readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors: Readonly<Record<string, string>>; readonly choices: Readonly<Record<string, string>>; readonly words: Readonly<Record<string, string>>; readonly section?: readonly string[] }[];
  /** Its numbers: what each means, and what it is as it comes where the part has no kinds. */
  readonly numbers: readonly { readonly name: string; readonly value?: number; readonly note: string }[];
  readonly choices: readonly { readonly name: string; readonly from: readonly string[] }[];
  readonly colors: readonly { readonly name: string; readonly value: string }[];
  readonly lists: readonly { readonly name: string; readonly note: string }[];
  /** What it gives besides `geometry`. */
  readonly gives: readonly { readonly name: string; readonly note: string }[];
  /** Words it takes as written, and what each is unless told. */
  readonly words: readonly { readonly name: string; readonly value: string }[];
  /** Things it knows by name that are not kinds of it: the lanes of a road, the pavings of a sidewalk. */
  readonly tables: readonly { readonly title: string; readonly about: string; readonly rows: readonly { readonly name: string; readonly about: string }[] }[];
  /** Where it belongs in its package's page. */
  readonly group: string;
  /** Its first picture, and all of them. */
  readonly picture: CatalogPicture;
  readonly pictures: readonly CatalogPicture[];
}

/** The start of a scene that pictures something: the day, the sky, the camera and the ground it stands on. */
export const sceneHeader = (when: string, eye: readonly number[], look: readonly number[], fovy: number, ground: string, note: string): string => `vim3d 2
world origin 37.7749 -122.4194 10
world timezone America/Los_Angeles
world datetime 2026-06-18T${when}:00-07:00
include skies/fair.vim3d
view transform agx
display none

# ${note}

s Cam0
position ${eye.join(' ')}
camera lookat ${look.join(' ')}
fovy ${fovy}
zfar 4000

node /geo/ground geo:pattern
set kind ${ground}
set width 600
set depth 600
add geo
name ground
position 0 -0.03 0
connect /geo/ground/geometry /obj/ground/geometry
`;

/**
 * How each part is pictured: how far apart its kinds stand, where the camera is and what it looks at, how each is
 * turned, how many go in one picture, and settings for the picture alone (for every kind, or by kind).
 */
export interface View {
  gap: number; eye: readonly number[]; look: readonly number[]; fovy: number; turn?: number; per?: number; ground?: string; size?: readonly [number, number];
  set?: string; sets?: Readonly<Record<string, string>>;
  /** For a row that has this kind in it, what differs. */
  rows?: Readonly<Record<string, Partial<View>>>;
}

/** A row of one node, once for each of a few settings of it, from left to right. */
export function pictureRow(name: string, type: string, view: View, labels: readonly string[], setting: (label: string) => string, note: string, lit = false, glazed = false): CatalogPicture {
  const span = (labels.length - 1) * view.gap, turned = view.turn ? `rotate ${view.turn} 0 1 0\n` : '';
  let scene = sceneHeader('15:30', view.eye, view.look, view.fovy, view.ground ?? 'concrete', `${note}: ${labels.join(', ')}, from left to right.`);
  labels.forEach((label, i) => {
    // Seen from the far side, the row runs the other way.
    const at = `position ${+((i * view.gap - span / 2) * (view.eye[2] < 0 ? -1 : 1)).toFixed(3)} 0 0\n${turned}`, node = `${type.slice(4)}-${label}`;
    scene += `\nnode /geo/${node} ${type}\n${setting(label)}${view.set ?? ''}${view.sets?.[label] ?? ''}add geo\nname ${node}\n${at}connect /geo/${node}/geometry /obj/${node}/geometry\n`;
    if (lit) scene += `add geo\nname ${node}-light\n${at}emission 2.4 2.1 1.4 1\nconnect /geo/${node}/lantern /obj/${node}-light/geometry\n`;
    // Glass a scene can see through is an object of its own, a quarter solid.
    if (glazed) scene += `add geo\nname ${node}-glass\n${at}diffuse 1 1 1 0.25\nroughness 0.2\nconnect /geo/${node}/glass /obj/${node}-glass/geometry\n`;
  });
  return { name, labels, scene, size: view.size ?? [1200, 420] };
}
/** Rows of so many, where one row would be too long: the first has the name, the next `-2` after it. */
export const pictureRows = (name: string, all: readonly string[], per: number, one: (name: string, labels: readonly string[]) => CatalogPicture): CatalogPicture[] =>
  Array.from({ length: Math.ceil(all.length / per) }, (_, i) => one(i ? `${name}-${i + 1}` : name, all.slice(i * per, (i + 1) * per)));

/** A part as the catalogue has it: its kinds, numbers (each with its note), choices, colours, and its pictures. */
export function catalogPart(part: Part, notes: Readonly<Record<string, Readonly<Record<string, string>>>>, pictures: readonly CatalogPicture[]): CatalogPart {
  return {
    picture: pictures[0], pictures,
    type: part.type, about: part.about, group: part.group,
    kinds: Object.entries(part.kinds ?? {}).map(([name, kind]) => ({ name, about: kind.about, numbers: kind.numbers, colors: kind.colors ?? {}, choices: kind.choices ?? {}, words: (kind as { words?: Readonly<Record<string, string>> }).words ?? {}, ...('section' in kind && { section: (kind as { section?: readonly string[] }).section }) })),
    words: Object.entries(part.words ?? {}).map(([name, value]) => ({ name, value })),
    tables: (part.tables ?? []).map(table => ({ title: table.title, about: table.about, rows: Object.entries(table.rows).map(([name, about]) => ({ name, about })) })),
    numbers: partNumbers(part).map(name => ({ name, ...(part.numbers && { value: part.numbers[name] }), note: notes[part.type]?.[name] ?? '' })),
    choices: Object.entries(part.choices ?? {}).map(([name, from]) => ({ name, from })),
    colors: partColors(part).map(name => ({ name, value: part.colors[name] ?? '' })),
    lists: Object.entries(part.lists ?? {}).map(([name, note]) => ({ name, note })),
    gives: Object.entries(part.gives ?? {}).map(([name, note]) => ({ name, note })),
  };
}

const list = (names: readonly string[]): string => names.map(name => '`' + name + '`').join(', ');

/** A part's section of its package's page, in Markdown, with its pictures from `images`: a folder, or an address. */
export function partMarkdown(part: CatalogPart, images = 'images'): string {
  let text = `### \`${part.type}\`\n\n${part.pictures.map(picture => `![${picture.labels.join(', ')}](${images}/${picture.name}.jpg)\n\n`).join('')}${part.about}\n\n`;
  // A part with kinds and settings both (a road): its kinds are sections, and its settings are its own.
  const settled = part.numbers.some(number => number.value !== undefined);
  if (part.kinds.length && settled) {
    text += '| Kind | What it is | Its lanes |\n| --- | --- | --- |\n'
      + part.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${(kind.section ?? []).map(lane => '`' + lane + '`').join(' ')} |\n`).join('') + '\n';
  } else if (part.kinds.length) {
    const names = part.numbers.map(number => number.name);
    text += `| Kind | What it is | ${names.map(name => '`' + name + '`').join(' | ')} |\n| --- | --- | ${names.map(() => '---:').join(' | ')} |\n`
      + part.kinds.map(kind => `| \`${kind.name}\` | ${kind.about} | ${names.map(name => kind.numbers[name] ?? '').join(' | ')} |\n`).join('')
      + `\n${part.numbers.map(number => `\`${number.name}\`: ${number.note}`).join(' ')}\n\n`;
  }
  if (settled) {
    text += '| Setting | As it comes | Meaning |\n| --- | ---: | --- |\n' + part.numbers.map(number => `| \`${number.name}\` | ${number.value} | ${number.note} |\n`).join('')
      + part.choices.map(choice => `| \`${choice.name}\` | \`${choice.from[0]}\` | One of ${list(choice.from)}. |\n`).join('')
      + part.lists.map(one => `| \`${one.name}\` | | ${one.note} |\n`).join('') + '\n';
  } else {
    if (part.choices.length) text += part.choices.map(choice => `\`${choice.name}\` is one of ${list(choice.from)}.`).join(' ') + '\n\n';
    // A kind may come with choices of its own.
    const chosen = part.kinds.filter(kind => Object.keys(kind.choices).length);
    if (chosen.length) text += `Each is the first of these unless the kind has its own: ${chosen.map(kind => `\`${kind.name}\` ${Object.entries(kind.choices).map(([name, value]) => `${name} \`${value}\``).join(', ')}`).join('; ')}.\n\n`;
    if (part.words.length && part.group === 'paint') text += part.words.map(word => `\`${word.name}\` is written as it is to be painted: \`${word.value}\` unless told.`).join(' ') + '\n\n';
    else if (part.words.length) {
      // What stands has its words by kind, or one for them all.
      const own = part.kinds.filter(kind => Object.keys(kind.words).length);
      text += `${list(part.words.map(word => word.name))} ${part.words.length > 1 ? 'are' : 'is'} what is written on it, in capital letters, figures and hyphens; a \`/\` starts a new line.`
        + (own.length ? ` As they come: ${own.map(kind => `\`${kind.name}\` ${Object.entries(kind.words).map(([name, value]) => `${Object.keys(kind.words).length > 1 ? name + ' ' : ''}\`${value}\``).join(', ')}`).join('; ')}.` : ` As it comes: ${part.words.map(word => `\`${word.value}\``).join(', ')}.`) + '\n\n';
    }
    if (part.lists.length) text += part.lists.map(one => `\`${one.name}\`: ${one.note}`).join(' ') + '\n\n';
  }
  for (const table of part.tables) {
    text += `${table.about}\n\n| ${table.title} | What it is |\n| --- | --- |\n${table.rows.map(one => `| \`${one.name}\` | ${one.about} |\n`).join('')}\n`;
  }
  text += `Colours: ${part.colors.map(color => `\`${color.name}\`${color.value ? ' ' + color.value : ''}`).join(', ')}.`
    + (part.kinds.some(kind => Object.keys(kind.colors).length) ? ' ' + part.kinds.filter(kind => Object.keys(kind.colors).length)
      .map(kind => `\`${kind.name}\` comes with ${Object.entries(kind.colors).map(([name, value]) => `\`${name}\` ${value}`).join(' and ')}.`).join(' ') : '') + '\n\n';
  if (part.gives.length) text += `Besides \`geometry\` it gives ${part.gives.map(give => `\`${give.name}\`: ${give.note}`).join(' ')}\n\n`;
  return text;
}
