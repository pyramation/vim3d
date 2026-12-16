import type { PatternKinds } from './pattern.js';

/**
 * The clouds `geo:clouds` knows by name. Each is a pattern, as a texture is: its `alpha` is where there is cloud,
 * and its colour how bright the cloud is there, seen from below (thick cloud is grey under its middle and white at
 * its edges). A tile is several kilometres across. Every one has the numbers `coverage` (how much of the sky it
 * fills) and `softness` (how far its edges fade), which the node sets.
 */
export const cloudKinds: PatternKinds = {
  cumulus: {
    about: 'Fair-weather heaps: separate white clouds with firm edges and grey bases, with blue between them.',
    size: 6000,
    params: { coverage: { default: 0.4, min: 0, max: 1 }, softness: { default: 0.07, min: 0.01, max: 1 } },
    colors: { lit: '#ffffff', base: '#9aa2b0' },
    let: {
      big: '0.5 + 0.5 * fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)', puff: '1 - worley(@u * 6, @v * 6, 3, 6)',
      d: '@big * 0.65 + @puff * 0.35 + 0.1 * fbm(@u * 24, @v * 24, 3, 0.5, 5, 24)', edge: '0.86 - @coverage * 0.6',
      thick: 'smoothstep(@edge + 0.02, @edge + 0.2, @d)',
    },
    color: { mix: ['@lit', '@base'], by: '@thick * 0.85' },
    alpha: 'smoothstep(@edge - @softness, @edge + @softness * 0.3, @d)',
  },
  stratocumulus: {
    about: 'Low rolls and patches packed close, grey underneath, with gaps of sky between the rolls.',
    size: 7000,
    params: { coverage: { default: 0.7, min: 0, max: 1 }, softness: { default: 0.2, min: 0.01, max: 1 } },
    colors: { lit: '#f4f5f7', base: '#8e96a3' },
    let: {
      roll: '1 - worley(@u * 6, @v * 6, 1, 6)', lump: '0.5 + 0.5 * fbm(@u * 5, @v * 5, 5, 0.55, 2, 5)',
      d: '@roll * 0.55 + @lump * 0.45', edge: '0.9 - @coverage * 0.6', thick: 'smoothstep(@edge, @edge + 0.25, @d)',
    },
    color: { mix: ['@lit', '@base'], by: '@thick * 0.9' },
    alpha: 'smoothstep(@edge - @softness, @edge + @softness * 0.4, @d)',
  },
  altocumulus: {
    about: 'A high field of small white puffs in rows: a mackerel sky.',
    size: 9000,
    params: { coverage: { default: 0.55, min: 0, max: 1 }, softness: { default: 0.18, min: 0.01, max: 1 } },
    colors: { lit: '#ffffff', base: '#c3c9d3' },
    let: {
      puff: '1 - worley(@u * 22, @v * 22, 4, 22)', field: '0.5 + 0.5 * fbm(@u * 3, @v * 3, 4, 0.5, 1, 3)',
      wave: '0.5 + 0.5 * sin((@u * 9 + @v * 3 + fbm(@u * 2, @v * 2, 3, 0.5, 6, 2)) * $TAU)',
      d: '@puff * (0.55 + 0.45 * @wave) * smoothstep(0.75 - @coverage, 1.05 - @coverage, @field)', thick: 'smoothstep(0.55, 0.9, @d)',
    },
    color: { mix: ['@lit', '@base'], by: '@thick * 0.25' },
    alpha: 'smoothstep(0.42 - @softness, 0.42 + @softness, @d) * 0.92',
  },
  cirrus: {
    about: 'High thin streaks of ice, combed out by the wind: white, and sky showing through them.',
    size: 14000,
    params: { coverage: { default: 0.5, min: 0, max: 1 }, softness: { default: 0.3, min: 0.01, max: 1 } },
    colors: { lit: '#ffffff', base: '#e6eaf0' },
    let: {
      bend: 'fbm(@u * 2, @v * 2, 3, 0.5, 3, 2) * 0.35', streak: 'ridged(@u * 3, (@v + @bend) * 20, 5, 0.6, 0, 3, 20)',
      field: '0.5 + 0.5 * fbm(@u * 3, @v * 3, 4, 0.5, 7, 3)', d: '@streak * smoothstep(0.85 - @coverage, 1.15 - @coverage, @field)',
    },
    color: { mix: ['@lit', '@base'], by: '@d' },
    alpha: 'smoothstep(0.45 - @softness, 0.45 + @softness, @d) * 0.7',
  },
  stratus: {
    about: 'A low even sheet: grey, featureless, thinning here and there to let a paler patch through.',
    size: 12000,
    params: { coverage: { default: 0.9, min: 0, max: 1 }, softness: { default: 0.35, min: 0.01, max: 1 } },
    colors: { lit: '#dfe3e8', base: '#9aa1ac' },
    let: { d: '0.5 + 0.5 * fbm(@u * 3, @v * 3, 5, 0.5, 0, 3)', edge: '0.85 - @coverage * 0.7', thick: 'smoothstep(@edge, @edge + 0.4, @d)' },
    color: { mix: ['@lit', '@base'], by: '@thick' },
    alpha: 'smoothstep(@edge - @softness, @edge + @softness * 0.5, @d)',
  },
  overcast: {
    about: 'A whole sky of cloud with no breaks: darker and lighter greys in slow swells.',
    size: 12000,
    params: { coverage: { default: 1, min: 0, max: 1 }, softness: { default: 0.3, min: 0.01, max: 1 } },
    colors: { lit: '#c4c9d1', base: '#7e8591' },
    let: { d: '0.5 + 0.5 * fbm(@u * 4, @v * 4, 5, 0.55, 0, 4)', low: '0.5 + 0.5 * fbm(@u * 2, @v * 2, 3, 0.5, 8, 2)' },
    color: { mix: ['@lit', '@base'], by: 'smoothstep(0.25, 0.8, @d * 0.6 + @low * 0.4)' },
    alpha: 'mix(smoothstep(0.85 - @coverage * 0.7 - @softness, 0.85 - @coverage * 0.7, @d), 1, step(0.999, @coverage))',
  },
};
