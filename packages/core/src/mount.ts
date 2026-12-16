import type { ExtensionNode, ExtensionSource } from './contexts.js';
import { bindExpression, type Expression } from './expression.js';
import { type Channel, channelPath, type ContextWire, copyState, type Driver, type Event, objectPath,
  type Plan, type SceneObject } from './model.js';
import type { ParameterRange } from './types.js';

interface MountedSubgraph {
  objects: SceneObject[];
  channels: Channel[];
  nodes: ExtensionNode[];
  drivers: (readonly [string, Driver[]])[];
  inputs: (readonly [string, Set<string>])[];
  contextWires: ContextWire[];
  events: Event[];
  ranges: (readonly [string, ParameterRange])[];
}

export function cloneSubgraph(
  plan: Plan, ranges: Readonly<Record<string, ParameterRange>>, path: (address: string) => string,
  nextId: () => number, mount?: SceneObject, member = path,
): MountedSubgraph {
  const moves = (address: string) => path(address) !== address;
  const movesMember = (address: string) => member(address) !== address;
  const expression = (ast: Expression) => bindExpression(ast, member);
  const source = (from: ExtensionSource): ExtensionSource =>
    ({ ...from, address: member(from.address), path: from.stage === 'obj' || from.stage === 'ch' ? member(from.path) : path(from.path) });
  const copies = new Map<SceneObject, SceneObject>();
  for (const object of plan.objects.filter(object => moves(objectPath(object)))) {
    const name = path(objectPath(object)).slice('/obj/'.length);
    copies.set(object, {
      ...object, name, id: nextId(), authored: copyState(object.authored),
      geometrySource: object.geometrySource && member(object.geometrySource),
      lightPointsSource: object.lightPointsSource && member(object.lightPointsSource),
    });
  }
  const objectRef = (object: SceneObject) => copies.get(object) ?? object;
  for (const [object, copy] of copies) {
    copy.parent = object.parent ? objectRef(object.parent) : mount;
    copy.pathBindings = object.pathBindings.map(({ position, freq, curve, offsetSpace, ...binding }) => {
      const mapped = { ...binding, curve: objectRef(curve), offsetSpace: offsetSpace ? objectRef(offsetSpace) : mount };
      return position ? { ...mapped, position: expression(position) } : { ...mapped, freq };
    });
    copy.aimBindings = object.aimBindings.map(binding => ({ ...binding, target: objectRef(binding.target) }));
  }
  const channels = plan.channels.filter(channel => moves(channelPath(channel))).map(channel => ({
    ...channel, name: path(channelPath(channel)).slice('/ch/'.length), id: nextId(),
    table: channel.table && { ...channel.table },
    operator: channel.operator && { ...channel.operator, props: { ...channel.operator.props } },
    ports: new Map([...channel.ports].map(([member, port]) => [member, {
      ...port, expression: port.expression && expression(port.expression),
    }] as const)),
  }));
  const nodes = [...plan.extensions.nodes.values()].filter(node => moves(node.path)).map(node => ({
    ...node, path: path(node.path), props: new Map(node.props),
    drivers: new Map([...node.drivers].map(([member, driver]) => [member, driver.kind === 'wire'
      ? { ...driver, from: source(driver.from) }
      : { ...driver, expression: expression(driver.expression), references: driver.references.map(source) }] as const)),
  }));
  return {
    objects: [...copies.values()], channels, nodes,
    drivers: [...plan.drivers].filter(([to]) => movesMember(to)).map(([to, drivers]) => [member(to), drivers.map(driver =>
      driver.kind === 'expr' ? { ...driver, expression: expression(driver.expression) } : { ...driver, input: member(driver.input) },
    )] as const),
    inputs: [...plan.inputs].filter(([to]) => movesMember(to)).map(([to, from]) => [member(to), new Set([...from].map(member))] as const),
    contextWires: plan.contextWires.filter(wire => movesMember(wire.to))
      .map(wire => ({ to: member(wire.to), input: member(wire.input), from: source(wire.from) })),
    events: plan.events.filter(event => copies.has(event.object)).map(event => ({ ...event, object: objectRef(event.object) })),
    ranges: Object.entries(ranges).filter(([target]) => movesMember(target)).map(([target, range]) => [member(target), range] as const),
  };
}
