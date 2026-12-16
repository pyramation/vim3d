/** A layer of cloud in a sky: a kind of cloud, and any of `geo:clouds`' settings to change. */
export interface SkyClouds {
  readonly kind: string;
  readonly coverage?: number;
  readonly softness?: number;
  readonly height?: number;
  readonly scale?: number;
  readonly opacity?: number;
  readonly horizon?: number;
  readonly seed?: number;
  readonly colors?: Readonly<Record<string, string>>;
}

/**
 * A sky by name: the weather. How strong the sun and the light of the sky are, how thick the air is, and the cloud
 * in it. The time of day is the scene's own (`world datetime`), so every sky has its dawn, noon, dusk and night.
 */
export interface SkyDefinition {
  readonly about?: string;
  /** Multiplies the sun's light (and the moon's): 1 under a clear sky, near 0 under thick cloud. */
  readonly sun?: number;
  /** Multiplies the light that comes from the sky itself. */
  readonly light?: number;
  /** The air: how much it scatters in each scene unit at the ground, the height over which that thins, and its colour. None: clear air. */
  readonly haze?: { readonly density: number; readonly height?: number; readonly color?: readonly [number, number, number] };
  /** Its layers of cloud, lowest first. */
  readonly clouds?: readonly SkyClouds[];
}
export type SkyKinds = Readonly<Record<string, SkyDefinition>>;

/** The skies a scene can include by name. Each is a definition a scene could have written out itself. */
export const skyKinds: SkyKinds = {
  clear: {
    about: 'Not a cloud: a strong sun, hard shadows and clear air to the horizon.',
    sun: 1, light: 1,
  },
  fair: {
    about: 'A fine day: scattered cumulus under a few wisps of cirrus, and a sun that is seldom covered.',
    sun: 1, light: 1,
    clouds: [{ kind: 'cumulus', coverage: 0.35 }, { kind: 'cirrus', coverage: 0.35, opacity: 0.7 }],
  },
  hazy: {
    about: 'Warm, still air: the distance pales into haze, the sun is softened and the sky is milky with high cloud.',
    sun: 0.75, light: 1.1, haze: { density: 0.0012, height: 400, color: [0.86, 0.87, 0.88] },
    clouds: [{ kind: 'cirrus', coverage: 0.55, opacity: 0.8 }],
  },
  mackerel: {
    about: 'A mackerel sky: rows of small high cloud from one side to the other, with the sun coming through them.',
    sun: 0.85, light: 1,
    clouds: [{ kind: 'altocumulus', coverage: 0.6 }],
  },
  broken: {
    about: 'More cloud than sky: lumpy stratocumulus with gaps of blue, and a sun that is in and out.',
    sun: 0.55, light: 0.95,
    clouds: [{ kind: 'stratocumulus', coverage: 0.7 }],
  },
  overcast: {
    about: 'Grey from edge to edge: flat, even light with barely a shadow.',
    sun: 0.12, light: 0.85, haze: { density: 0.0004, height: 600, color: [0.38, 0.4, 0.42] },
    clouds: [{ kind: 'overcast' }],
  },
  mist: {
    about: 'Low cloud down to the rooftops and mist under it: things a street away are pale, and further off are gone.',
    sun: 0.18, light: 0.8, haze: { density: 0.012, height: 60, color: [0.36, 0.38, 0.4] },
    clouds: [{ kind: 'stratus', coverage: 0.9 }],
  },
  storm: {
    about: 'Before the rain: a low, dark ceiling of cloud, and the day turned almost to dusk.',
    sun: 0.05, light: 0.5, haze: { density: 0.0008, height: 500, color: [0.1, 0.11, 0.13] },
    clouds: [{ kind: 'overcast', colors: { lit: '#767b84', base: '#3a3e46' } }, { kind: 'stratocumulus', coverage: 0.6, height: 700, horizon: 1, colors: { lit: '#5f646d', base: '#2c3037' } }],
  },
};
