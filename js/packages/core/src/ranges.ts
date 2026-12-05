import { fail, type ParameterRange } from './types.js';

export function applyRange(ranges: Readonly<Record<string, ParameterRange>> | undefined, path: string, value: number): number {
  const range = ranges?.[path];
  if (!range || (value >= range.min && value <= range.max)) return value;
  if (range.mode === 'error') fail('range-violation', `${path} is ${value}, outside [${range.min}, ${range.max}]`, range.source);
  return Math.max(range.min, Math.min(range.max, value));
}
