import { type PartKinds, type Props, setUp as partSetUp } from '@vim3d/kit';

/** The kind a person is asked to be, with readers of its numbers, colours and choices. What is wrong is an `invalid-person` error. */
export const setUp = (props: Props, node: string, kinds: PartKinds, colors: Readonly<Record<string, string>>) => partSetUp(props, node, kinds, colors, 'invalid-person');
