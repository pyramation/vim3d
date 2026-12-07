import { fail, type PathTracingSettings, type SourceLocation } from './types.js';

export const bounceFields = {
  max: 'maxBounces', diffuse: 'diffuseBounces', glossy: 'glossyBounces',
  transmission: 'transmissionBounces', volume: 'volumeBounces', transparent: 'transparentBounces',
} as const;
export const clampFields = { direct: 'clampDirect', indirect: 'clampIndirect' } as const;

export function checkPathTracing(settings: PathTracingSettings, source?: SourceLocation): void {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    fail('invalid-operands', 'Invalid path tracing settings', source);
  }
  const bounce = Object.values(bounceFields) as readonly string[];
  const clamps = Object.values(clampFields) as readonly string[];
  for (const [key, value] of Object.entries(settings)) {
    if (bounce.includes(key) && Number.isInteger(value) && value >= 0 && value <= 1024) continue;
    if (clamps.includes(key) && Number.isFinite(value) && value >= 0 && value <= 1e8) continue;
    fail('invalid-operands', 'Invalid path tracing value for ' + key, source);
  }
}
