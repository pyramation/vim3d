import type { PatternDefinition } from './pattern.js';

/** One train of waves: how long from crest to crest, how high above the level, and the compass bearing it runs toward. */
export interface Wave { readonly length: number; readonly height: number; readonly toward: number; readonly steep?: number; readonly speed?: number }

/**
 * A kind of water: the waves that move its surface, and a pattern for the surface itself, whose colour is the
 * water's, whose height is its ripples (drawn as relief, too small to build) and whose roughness is how sharply it
 * mirrors the sky. Lengths and heights are in scene units.
 */
export interface WaterDefinition {
  readonly about?: string;
  /** The trains of waves, added together. None: the surface stays level. */
  readonly waves?: readonly Wave[];
  /** The surface: a pattern. Its numbers and colours are the kind's, changed by name as any pattern's are. */
  readonly surface: PatternDefinition;
  /** How fast the ripples slide, in scene units a second, and the compass bearing they slide toward. */
  readonly flow?: { readonly speed: number; readonly toward: number };
}
export type WaterKinds = Readonly<Record<string, WaterDefinition>>;

const ripples = (size: number, scale: number, strength: number, colors: Record<string, string>, roughness: number, extra = ''): PatternDefinition => ({
  size, colors,
  let: {
    a: `fbm(@u * ${scale}, @v * ${scale}, 4, 0.55, 0, ${scale})`, b: `ridged(@u * ${scale * 2}, @v * ${scale * 2}, 3, 0.5, 4, ${scale * 2})`,
    tone: `0.5 + 0.5 * fbm(@u * 3, @v * 3, 3, 0.5, 9, 3)`,
  },
  color: { ramp: '@tone', stops: [[0, '@deep'], [1, '@shallow']] },
  height: `(@a * 0.7 + @b * 0.3) * ${strength}${extra}`,
  roughness: String(roughness),
});

/** The waters `geo:water` knows by name. Each is a definition a scene could have written itself. */
export const waterKinds: WaterKinds = {
  pond: {
    about: 'Still water in a garden: dark and green, nearly a mirror, with the faintest ripple.',
    surface: ripples(3, 5, 0.006, { deep: '#1f3a33', shallow: '#3b5a4a' }, 0.04),
    flow: { speed: 0.03, toward: 90 },
  },
  pool: {
    about: 'A swimming pool: clear pale blue over a light floor, with small quick ripples.',
    waves: [{ length: 1.6, height: 0.012, toward: 70 }, { length: 0.9, height: 0.007, toward: 200 }],
    surface: ripples(2, 6, 0.012, { deep: '#3aa0c0', shallow: '#7fd0e0' }, 0.03),
    flow: { speed: 0.08, toward: 70 },
  },
  lake: {
    about: 'Open fresh water under a light wind: blue-grey, with low waves a few steps apart.',
    waves: [{ length: 6, height: 0.07, toward: 80 }, { length: 3.4, height: 0.04, toward: 115 }, { length: 1.9, height: 0.02, toward: 50 }],
    surface: ripples(6, 6, 0.03, { deep: '#20435a', shallow: '#3c6f86' }, 0.06),
    flow: { speed: 0.25, toward: 85 },
  },
  river: {
    about: 'A river: brown-green water sliding one way, its surface drawn out along the current.',
    waves: [{ length: 4, height: 0.03, toward: 90 }, { length: 1.7, height: 0.015, toward: 70 }],
    surface: {
      size: 8, colors: { deep: '#3a4a35', shallow: '#66754f' },
      let: { a: 'fbm(@u * 3, @v * 12, 4, 0.55, 0, 3, 12)', b: 'ridged(@u * 5, @v * 20, 3, 0.5, 4, 5, 20)', tone: '0.5 + 0.5 * fbm(@u * 2, @v * 6, 3, 0.5, 9, 2, 6)' },
      color: { ramp: '@tone', stops: [[0, '@deep'], [1, '@shallow']] }, height: '(@a * 0.7 + @b * 0.3) * 0.03', roughness: '0.07',
    },
    flow: { speed: 1.2, toward: 90 },
  },
  harbour: {
    about: 'Sheltered salt water: grey-green, in short steep chop from every side.',
    waves: [
      { length: 5, height: 0.1, toward: 60 }, { length: 3.2, height: 0.07, toward: 140 }, { length: 2.1, height: 0.045, toward: 20 },
      { length: 7.5, height: 0.08, toward: 100 },
    ],
    surface: ripples(8, 8, 0.05, { deep: '#1e3d44', shallow: '#3f6a68' }, 0.09),
    flow: { speed: 0.35, toward: 75 },
  },
  sea: {
    about: 'Open sea: deep blue, in a long swell with smaller waves crossing it.',
    waves: [
      { length: 46, height: 0.8, toward: 95, steep: 0.6 }, { length: 27, height: 0.42, toward: 70, steep: 0.6 }, { length: 15, height: 0.22, toward: 125 },
      { length: 8.5, height: 0.12, toward: 55 }, { length: 5, height: 0.07, toward: 150 },
    ],
    surface: ripples(16, 10, 0.12, { deep: '#0f2f4c', shallow: '#2b607c' }, 0.1),
    flow: { speed: 0.6, toward: 90 },
  },
};
