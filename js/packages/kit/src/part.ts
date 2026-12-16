import { fail } from '@vim3d/core';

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
