import { wrap } from './math.js';
import { fail, finite, type ExtensionNodeType, type SourceLocation } from './types.js';

type State = readonly [position: number, velocity: number];
export type ChannelHistory = State[];
type Step = (previous: State, input: number) => State;
interface Sampling {
  read: (frame: number) => number;
  integrate: (frame: number, step: Step) => State;
  end: number;
}
type Props = Readonly<Record<string, string | number>>;

export interface ChannelOperatorDefinition extends ExtensionNodeType {
  readonly usesHistory?: (props: Props, fps: number) => boolean;
  readonly validate: (props: Props, invalid: (message: string) => never) => void;
  readonly sample: (props: Props, frame: number, fps: number, source: SourceLocation, sampling: Sampling) => number;
}

const numberProp = (name: string, value?: number) =>
  ({ name, type: 'number' as const, ...(value !== undefined && { default: value }) });
const stringProp = (name: string, value: string) => ({ name, type: 'string' as const, default: value });
const scalar = [{ name: 'value', type: 'number' as const }];

function operator(definition: Omit<ChannelOperatorDefinition, 'inputs' | 'outputs' | 'evaluate'>): ChannelOperatorDefinition {
  return {
    ...definition, inputs: scalar, outputs: scalar,
    evaluate: ({ inputs, props, frame, fps }) => {
      const value = (inputs.value ?? 0) as number;
      const source = { file: '<channel operator>', line: 1 };
      const invalid = (message: string): never => fail('invalid-channel-operator', message, source);
      const configured = { ...Object.fromEntries(definition.props.map(p => [p.name, p.default])), ...props } as Props;
      definition.validate(configured, invalid);
      return { value: definition.sample(configured, frame, fps, source, {
        read: () => value, integrate: () => [value, 0], end: Infinity,
      }) };
    },
  };
}

function interpolateFrames(frame: number, at: (frame: number) => number): number {
  const i = Math.floor(frame);
  const t = frame - i;
  const a = at(i);
  return t ? (1 - t) * a + t * at(i + 1) : a;
}

function springStep(stiffness: number, damping: number, mass: number, dt: number): Step {
  const k = stiffness / mass, decay = damping / mass / 2;
  const discriminant = k - decay * decay;
  const rate = Math.sqrt(Math.abs(discriminant));
  const E = Math.exp(-decay * dt);
  let c: number, s: number;
  if (discriminant > 0) {
    c = E * Math.cos(rate * dt);
    s = E * Math.sin(rate * dt) / rate;
  } else if (discriminant < 0 && rate * dt > 1e-4) {
    const slow = Math.exp((-k / (decay + rate)) * dt);
    const fast = Math.exp(-(decay + rate) * dt);
    c = (slow + fast) / 2;
    s = (slow - fast) / (2 * rate);
  } else {
    c = E * Math.cosh(rate * dt);
    s = rate === 0 ? E * dt : E * Math.sinh(rate * dt) / rate;
  }
  return ([position, velocity], target) => {
    const offset = position - target;
    return [target + (c + decay * s) * offset + s * velocity, (c - decay * s) * velocity - k * s * offset];
  };
}

const clampFrame = (frame: number, end: number) => Math.max(0, Math.min(end, frame));
const filterRadius = (props: Props, fps: number) => Math.floor(Number(props.width) * fps / 2);

export const channelOperators: readonly ChannelOperatorDefinition[] = [
  operator({
    type: 'ch:limit',
    props: [numberProp('min'), numberProp('max'), stringProp('type', 'clamp'), numberProp('quantize')],
    validate(props, invalid) {
      const { min = -Infinity, max = Infinity, type, quantize } = props;
      if (min > max) invalid('Expected min <= max');
      if (type !== 'clamp' && type !== 'loop' && type !== 'zigzag') invalid('Expected clamp, loop or zigzag');
      if (type !== 'clamp' && (!Number.isFinite(min) || !Number.isFinite(max) || min >= max)) {
        invalid('Loop and zigzag require finite min < max');
      }
      if (quantize !== undefined && Number(quantize) <= 0) invalid('Quantize must be positive');
    },
    sample(props, frame, _fps, source, { read }) {
      const { min = -Infinity, max = Infinity, quantize } = props as Record<string, number>;
      const width = max - min;
      let value = read(frame);
      if (props.type === 'loop') value = min + wrap(value - min, width);
      if (props.type === 'zigzag') {
        const offset = wrap(value - min, 2 * width);
        value = min + Math.min(offset, 2 * width - offset);
      }
      if (quantize !== undefined) value = Math.round(Math.max(min, Math.min(max, value)) / quantize) * quantize;
      return Math.max(min, Math.min(max, finite(value, 'Limit value', source)));
    },
  }),
  operator({
    type: 'ch:lag',
    props: [numberProp('lagUp', 0.1), numberProp('lagDown', 0.1)],
    usesHistory: props => props.lagUp !== 0 || props.lagDown !== 0,
    validate(props, invalid) {
      if (Number(props.lagUp) < 0 || Number(props.lagDown) < 0) invalid('Lag times must be nonnegative');
    },
    sample(props, frame, fps, _source, { end, integrate, read }) {
      const { lagUp, lagDown } = props as Record<string, number>;
      if (!lagUp && !lagDown) return read(frame);
      const alpha = (tau: number) => tau > 0 ? -Math.expm1(-1 / fps / tau) : 1;
      const up = alpha(lagUp), down = alpha(lagDown);
      return interpolateFrames(clampFrame(frame, end), i => integrate(i, ([previous], input) => {
        const weight = input > previous ? up : down;
        return [(1 - weight) * previous + weight * input, 0];
      })[0]);
    },
  }),
  operator({
    type: 'ch:spring',
    props: [numberProp('stiffness', 120), numberProp('damping', 12), numberProp('mass', 1)],
    usesHistory: () => true,
    validate(props, invalid) {
      if (Number(props.stiffness) <= 0 || Number(props.mass) <= 0 || Number(props.damping) < 0) {
        invalid('Stiffness and mass must be positive; damping must be nonnegative');
      }
    },
    sample(props, frame, fps, _source, { end, integrate }) {
      const { stiffness, damping, mass } = props as Record<string, number>;
      const step = springStep(stiffness, damping, mass, 1 / fps);
      return interpolateFrames(clampFrame(frame, end), i => integrate(i, step)[0]);
    },
  }),
  operator({
    type: 'ch:filter',
    props: [numberProp('width', 0.2), stringProp('type', 'gaussian')],
    usesHistory: (props, fps) => filterRadius(props, fps) !== 0,
    validate(props, invalid) {
      if (Number(props.width) < 0 || (props.type !== 'box' && props.type !== 'gaussian')) {
        invalid('Expected a nonnegative width and type box or gaussian');
      }
    },
    sample(props, frame, fps, source, { end, read }) {
      const radius = filterRadius(props, fps);
      if (radius === 0) return read(frame);
      if (!Number.isSafeInteger(radius)) fail('invalid-channel-operator', 'Filter window is too wide', source);
      return interpolateFrames(frame, i => {
        if (!Number.isSafeInteger(i - radius) || !Number.isSafeInteger(i + radius)) {
          fail('invalid-channel-operator', 'Filter sample frame is out of range', source);
        }
        let average = 0, total = 0;
        for (let offset = -radius; offset <= radius; offset++) {
          const weight = props.type === 'box' ? 1 : Math.exp(-2 * (offset / radius) ** 2);
          const nextTotal = total + weight;
          average = average * (total / nextTotal) + read(clampFrame(i + offset, end)) * (weight / nextTotal);
          total = nextTotal;
        }
        return average;
      });
    },
  }),
];

export function createChannelSampler(
  read: Sampling['read'], frameCount: number | undefined, source: SourceLocation,
  getHistory: () => ChannelHistory = () => [],
): Sampling {
  let states: ChannelHistory;
  return {
    read, end: frameCount === undefined ? Infinity : frameCount - 1,
    integrate(frame, step) {
      if (!Number.isSafeInteger(frame)) fail('invalid-frame', 'Operator sample frame is out of range', source);
      states ??= getHistory();
      if (!states.length) states.push([read(0), 0]);
      for (let i = states.length; i <= frame; i++) {
        const next = step(states[i - 1], read(i));
        finite(next[0], 'Operator position', source);
        finite(next[1], 'Operator velocity', source);
        states.push(next);
      }
      return states[frame];
    },
  };
}
