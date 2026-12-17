import { type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, fail, freeze } from '@vim3d/core';

import { colorOf, type Invalid, Mesh, oneOf, type Props, reader, type Rgb } from './mesh.js';

/** A kind of a part: what it is, and the numbers it comes with. A scene changes any of them by name. */
export interface PartKind { readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors?: Readonly<Record<string, string>>; readonly words?: Readonly<Record<string, string>>; readonly choices?: Readonly<Record<string, string>> }
export type PartKinds = Readonly<Record<string, PartKind>>;

/**
 * A kind written out where it is used: in a scene, as a node's `definition`, or by a host, as a kind of its own.
 * It is laid over the kind named by `from` (left out: the node's `kind`, or the part's first), so it need say only
 * what differs. A setting of the node is laid over it in turn.
 */
export interface PartDefinition {
  readonly from?: string;
  readonly about?: string;
  readonly numbers?: Readonly<Record<string, number>>;
  readonly colors?: Readonly<Record<string, string>>;
  readonly choices?: Readonly<Record<string, string>>;
  readonly words?: Readonly<Record<string, string>>;
}
/** Kinds a host adds to parts, by the part's node type and then by name. */
export type HostKinds = Readonly<Record<string, Readonly<Record<string, PartDefinition>>>>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The kind a part is asked to be, a reader of its numbers (the kind's own unless set) and of its colours. What is
 * wrong with a setting is an error of `code` that names the node and the setting.
 */
export function setUp(props: Props, node: string, kinds: PartKinds, colors: Readonly<Record<string, string>>, code = 'invalid-part') {
  const invalid: Invalid = message => fail(code, `${node}: ${message}`);
  const { definition } = props;
  if (definition !== undefined && !isRecord(definition)) return invalid('definition must be an object: from, numbers, colors, choices, words (see the specification)');
  const written = (definition ?? {}) as PartDefinition, kind = written.from ?? props.kind ?? Object.keys(kinds)[0];
  if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) return invalid((written.from === undefined ? 'kind' : 'definition: from') + ' must be one of ' + Object.keys(kinds).join(', '));
  // A definition is the kind it is laid over, with what it says in place of the kind's own.
  const laid = <T>(name: 'numbers' | 'colors' | 'choices' | 'words', fits: (value: unknown) => boolean, what: string): Readonly<Record<string, T>> => {
    const own = kinds[kind][name] ?? {}, over = written[name];
    if (over === undefined) return own as Record<string, T>;
    if (!isRecord(over)) return invalid(`definition: ${name} must be an object`);
    for (const [key, value] of Object.entries(over)) {
      if (name === 'numbers' && !Object.hasOwn(own, key)) return invalid(`definition: ${kind} has no number ${key}: it has ${Object.keys(own).join(', ')}`);
      if (!fits(value)) return invalid(`definition: ${name}.${key} must be ${what}`);
    }
    return { ...own, ...over } as Record<string, T>;
  };
  const isText = (value: unknown): boolean => typeof value === 'string';
  const chosen = {
    numbers: laid<number>('numbers', value => typeof value === 'number' && Number.isFinite(value), 'a number'), colors: laid<string>('colors', isText, 'a colour such as "#a0522d"'),
    choices: laid<string>('choices', isText, 'a word'), words: laid<string>('words', isText, 'text'),
  };
  const read = reader(props, chosen.numbers, invalid);
  const tone = (name: string): Rgb => colorOf(props, name, chosen.colors[name] ?? colors[name], invalid);
  /** What is written on it: as set, or as the kind has it. */
  const word = (name: string, otherwise = ''): string => {
    const value = props[name] ?? chosen.words[name] ?? otherwise;
    return typeof value === 'string' && value.length <= 60 ? value : invalid(`${name} must be text, no more than 60 letters`);
  };
  /** One of the words a setting may be: as set, or as the kind has it, or the first of them. */
  const pick = <T extends string>(name: string, from: readonly T[]): T => oneOf(props, name, from, (chosen.choices[name] ?? from[0]) as T, invalid);
  return { kind, read, tone, word, pick, invalid, mesh: new Mesh() };
}

/** A part as a node: what it is, what it takes and what it gives. A package's nodes and its catalogue are both made from these. */
export interface Part {
  readonly type: string;
  readonly about: string;
  /** Its kinds, each with its own numbers: the first is the one it is unless told. */
  readonly kinds?: PartKinds;
  /** Or, with no kinds, its numbers as they come. */
  readonly numbers?: Readonly<Record<string, number>>;
  /** Words it takes from a few: the first of each is the one it has unless told. */
  readonly choices?: Readonly<Record<string, readonly string[]>>;
  readonly colors: Readonly<Record<string, string>>;
  /** Lists it takes. */
  readonly lists?: Readonly<Record<string, string>>;
  /** Words it takes as they are written, each with what it is unless told. */
  readonly words?: Readonly<Record<string, string>>;
  /** Tables of things it knows by name, for the catalogue: a title, a line about them, and each with what it is. */
  readonly tables?: readonly { readonly title: string; readonly about: string; readonly rows: Readonly<Record<string, string>> }[];
  /** Where it belongs in its package's catalogue. */
  readonly group: string;
  /** What it gives besides `geometry`, and what each is. */
  readonly gives?: Readonly<Record<string, string>>;
  /**
   * It is joined to the next of its kind (a pole, by its wires): a street stands them evenly along its length and
   * tells each how far the next is with `span`, and `ahead` or `back` where one way is another length.
   */
  readonly strung?: boolean;
  /** Numbers that are inputs as well as settings, so that an expression or a channel can drive them through time (`expr /geo/walker/travel "$T * 1.3"`). */
  readonly driven?: readonly string[];
  /** Its kinds are shapes of its own that it reads itself (a road's lanes, a painted sign): it takes no `definition`, and a host adds no kinds to it. */
  readonly fixed?: boolean;
  readonly make: (props: Props, node: string) => Record<string, unknown>;
}

/** Every colour a part takes by name. */
export const partColors = (part: Part): string[] =>
  [...new Set([...Object.keys(part.colors), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.colors ?? {}))])];
/** Every number a part takes by name. */
export const partNumbers = (part: Part): string[] =>
  [...new Set([...Object.keys(part.numbers ?? {}), ...Object.values(part.kinds ?? {}).flatMap(kind => Object.keys(kind.numbers))])];

/** Each part as a node type: its settings as the node's, `geometry` and whatever else it gives as its outputs. */
export function partNodeTypes(parts: readonly Part[]): ExtensionNodeType[] {
  return parts.map((part: Part): ExtensionNodeType => {
    const props: ExtensionPropDefinition[] = [
      ...(part.kinds ? [{ name: 'kind', type: 'string' as const, default: Object.keys(part.kinds)[0] }, ...(part.fixed ? [] : [{ name: 'definition', type: 'object' as const }])] : []),
      // A part with kinds has no numbers of its own: each kind comes with its own, and a number set is used in their place.
      ...partNumbers(part).map(number => ({ name: number, type: 'number' as const, ...(part.numbers && !part.kinds && { default: part.numbers[number] }) })),
      // A choice of a part that has kinds and settings both is left for the kind to make.
      ...Object.entries(part.choices ?? {}).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, ...(!(part.kinds && (part.numbers || Object.values(part.kinds).some(kind => kind.choices))) && { default: first }) })),
      ...Object.keys(part.words ?? {}).map(word => ({ name: word, type: 'string' as const })),
      ...partColors(part).map(color => ({ name: color, type: 'string' as const })),
      ...Object.keys(part.lists ?? {}).map(list => ({ name: list, type: 'object' as const })),
    ];
    return {
      type: part.type, inputs: (part.driven ?? []).map(input => ({ name: input, type: 'number' as const })), outputs: ['geometry', ...Object.keys(part.gives ?? {})].map(output => ({ name: output, type: 'object' as const })), props,
      // A driven number that has something driving it is used in place of the setting.
      evaluate: ({ path, props: given, inputs }) => {
        const driven = (part.driven ?? []).filter(input => typeof inputs[input] === 'number');
        return freeze(part.make(driven.length ? { ...given, ...Object.fromEntries(driven.map(input => [input, inputs[input]])) } : given, path)) as unknown as ContextValues;
      },
    };
  });
}

/** Adds node types to the `geo` context of a host's contexts, or makes that context. A type already there is an error. */
export function withNodes(base: readonly ExtensionContextDefinition[], nodes: readonly ExtensionNodeType[]): readonly ExtensionContextDefinition[] {
  const geo = base.find(context => context.name === 'geo' && context.stage === 'geo');
  const taken = geo?.nodeTypes.find(node => nodes.some(own => own.type === node.type));
  if (taken) throw new Error('Duplicate node type: ' + taken.type);
  const extended: ExtensionContextDefinition = geo ? { ...geo, nodeTypes: [...geo.nodeTypes, ...nodes] } : { name: 'geo', stage: 'geo', nodeTypes: [...nodes] };
  return geo ? base.map(context => (context === geo ? extended : context)) : [...base, extended];
}

/**
 * Parts with kinds of a host's own added to them. A host's kind is a definition: asked for by name, it is laid
 * over the kind it is `from` and made as that one is. A name a part already has, or one for a part that has no
 * kinds, is an error.
 */
export function withKinds(parts: readonly Part[], kinds: HostKinds = {}): readonly Part[] {
  for (const type of Object.keys(kinds)) if (!parts.some(part => part.type === type && part.kinds && !part.fixed)) throw new Error(`No part ${type} that has kinds: there are ${parts.filter(part => part.kinds && !part.fixed).map(part => part.type).join(', ')}`);
  return parts.map(part => {
    const own = kinds[part.type];
    if (!own || !part.kinds) return part;
    const built = part.kinds, first = Object.keys(built)[0], added: Record<string, PartKind> = {};
    for (const [name, definition] of Object.entries(own)) {
      if (Object.hasOwn(built, name)) throw new Error(`Duplicate kind of ${part.type}: ${name}`);
      const from = definition.from ?? first;
      if (!Object.hasOwn(built, from)) throw new Error(`${part.type} ${name}: from must be one of ${Object.keys(built).join(', ')}`);
      added[name] = {
        about: definition.about ?? `${name}: ${built[from].about}`, numbers: { ...built[from].numbers, ...definition.numbers },
        colors: { ...built[from].colors, ...definition.colors }, choices: { ...built[from].choices, ...definition.choices }, words: { ...built[from].words, ...definition.words },
      };
    }
    return {
      ...part, kinds: { ...built, ...added },
      // Asked for by name, a host's kind is its definition, with one the scene wrote laid over it.
      make: (props: Props, node: string) => {
        const name = props.kind, mine = typeof name === 'string' && Object.hasOwn(own, name) ? own[name] : undefined;
        if (!mine) return part.make(props, node);
        const over = isRecord(props.definition) ? props.definition as PartDefinition : {};
        const rest = Object.fromEntries(Object.entries(props).filter(([key]) => key !== 'kind'));
        return part.make({
          ...rest, definition: props.definition !== undefined && !isRecord(props.definition) ? props.definition : {
            from: over.from ?? mine.from ?? first, numbers: { ...mine.numbers, ...over.numbers }, colors: { ...mine.colors, ...over.colors }, choices: { ...mine.choices, ...over.choices }, words: { ...mine.words, ...over.words },
          },
        }, node);
      },
    };
  });
}
