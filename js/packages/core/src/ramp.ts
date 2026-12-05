import { fail, type SourceLocation } from './types.js';

export interface RampStop {
  readonly pos: number;
  readonly value: number;
  readonly interp: 'linear' | 'smooth' | 'constant';
}

export function rampStops(value: unknown, source: SourceLocation): RampStop[] {
  const invalid = () => fail('invalid-ramp', 'Expected distinct ramp stops with finite values and positions in [0, 1]', source);
  if (!Array.isArray(value) || !value.length) return invalid();
  const stops = value.map(stop => {
    if (!stop || typeof stop !== 'object' || Array.isArray(stop)) return invalid();
    const { pos, value, interp = 'linear' } = stop;
    if (!Number.isFinite(pos) || pos < 0 || pos > 1 || !Number.isFinite(value) ||
        (interp !== 'linear' && interp !== 'smooth' && interp !== 'constant')) return invalid();
    return { pos, value, interp };
  }).sort((a, b) => a.pos - b.pos);
  if (stops.some((stop, i) => i > 0 && stop.pos === stops[i - 1].pos)) return invalid();
  return stops;
}

export function sampleRamp(stops: readonly RampStop[], u: number): number {
  const x = Math.max(0, Math.min(1, u));
  if (x <= stops[0].pos) return stops[0].value;
  for (let i = 1; i < stops.length; i++) {
    const left = stops[i - 1], right = stops[i];
    if (x === right.pos) return right.value;
    if (x > right.pos) continue;
    if (left.interp === 'constant') return left.value;
    const t = (x - left.pos) / (right.pos - left.pos);
    const w = left.interp === 'smooth' ? t * t * (3 - 2 * t) : t;
    return left.value * (1 - w) + right.value * w;
  }
  return stops[stops.length - 1].value;
}
