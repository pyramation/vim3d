import { type ContextValues, type ExtensionContextDefinition, type ExtensionNodeType, type ExtensionPropDefinition, fail, freeze } from '@vim3d/core';

import { colorOf, type Invalid, Mesh, oneOf, type Props, reader, type Rgb } from './mesh.js';

/** A kind of a part: what it is, and the numbers it comes with. A scene changes any of them by name. */
export interface PartKind { readonly about: string; readonly numbers: Readonly<Record<string, number>>; readonly colors?: Readonly<Record<string, string>>; readonly words?: Readonly<Record<string, string>>; readonly choices?: Readonly<Record<string, string>> }
export type PartKinds = Readonly<Record<string, PartKind>>;

/**
 * The kind a part is asked to be, a reader of its numbers (the kind's own unless set) and of its colours. What is
 * wrong with a setting is an error of `code` that names the node and the setting.
 */
export function setUp(props: Props, node: string, kinds: PartKinds, colors: Readonly<Record<string, string>>, code = 'invalid-part') {
  const invalid: Invalid = message => fail(code, `${node}: ${message}`);
  const kind = props.kind ?? Object.keys(kinds)[0];
  if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) return invalid('kind must be one of ' + Object.keys(kinds).join(', '));
  const read = reader(props, kinds[kind].numbers, invalid);
  const tone = (name: string): Rgb => colorOf(props, name, kinds[kind].colors?.[name] ?? colors[name], invalid);
  /** What is written on it: as set, or as the kind has it. */
  const word = (name: string, otherwise = ''): string => {
    const value = props[name] ?? kinds[kind].words?.[name] ?? otherwise;
    return typeof value === 'string' && value.length <= 60 ? value : invalid(`${name} must be text, no more than 60 letters`);
  };
  /** One of the words a setting may be: as set, or as the kind has it, or the first of them. */
  const pick = <T extends string>(name: string, from: readonly T[]): T => oneOf(props, name, from, (kinds[kind].choices?.[name] ?? from[0]) as T, invalid);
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
      ...(part.kinds ? [{ name: 'kind', type: 'string' as const, default: Object.keys(part.kinds)[0] }] : []),
      // A part with kinds has no numbers of its own: each kind comes with its own, and a number set is used in their place.
      ...partNumbers(part).map(number => ({ name: number, type: 'number' as const, ...(part.numbers && !part.kinds && { default: part.numbers[number] }) })),
      // A choice of a part that has kinds and settings both is left for the kind to make.
      ...Object.entries(part.choices ?? {}).map(([choice, [first]]) => ({ name: choice, type: 'string' as const, ...(!(part.kinds && (part.numbers || Object.values(part.kinds).some(kind => kind.choices))) && { default: first }) })),
      ...Object.keys(part.words ?? {}).map(word => ({ name: word, type: 'string' as const })),
      ...partColors(part).map(color => ({ name: color, type: 'string' as const })),
      ...Object.keys(part.lists ?? {}).map(list => ({ name: list, type: 'object' as const })),
    ];
    return {
      type: part.type, inputs: [], outputs: ['geometry', ...Object.keys(part.gives ?? {})].map(output => ({ name: output, type: 'object' as const })), props,
      evaluate: ({ path, props: given }) => freeze(part.make(given, path)) as unknown as ContextValues,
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
