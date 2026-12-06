import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader,
} from 'three';

export const BUILTIN_TEXTURES = ['asphalt', 'brick', 'concrete', 'grass', 'stone', 'water', 'windows', 'wood'] as const;
export type BuiltinTexture = typeof BUILTIN_TEXTURES[number];

const SIZE = 64;
type Rgb = readonly [number, number, number];

function noise(x: number, y: number, seed: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

const painters: Record<BuiltinTexture, (x: number, y: number) => Rgb> = {
  asphalt: (x, y) => shade([70, 72, 76], 0.8 + 0.4 * noise(x, y, 1)),
  brick: (x, y) => {
    const row = Math.floor(y / 4), offset = row % 2 ? 4 : 0;
    const mortar = y % 4 === 0 || (x + offset) % 8 === 0;
    const brick = mix([150, 62, 45], [178, 88, 60], noise(Math.floor((x + offset) / 8), row, 2));
    return mortar ? [196, 188, 172] : shade(brick, 0.9 + 0.2 * noise(x, y, 3));
  },
  concrete: (x, y) => shade([168, 166, 160], 0.88 + 0.2 * noise(x, y, 4) + (x % 32 === 0 || y % 32 === 0 ? -0.15 : 0)),
  grass: (x, y) => mix([58, 112, 44], [96, 150, 60], noise(x, y, 5)),
  stone: (x, y) => {
    const cell = noise(Math.floor(x / 16), Math.floor(y / 16), 6);
    const joint = x % 16 === 0 || y % 16 === 0;
    return joint ? [90, 88, 84] : shade(mix([128, 126, 120], [160, 154, 144], cell), 0.9 + 0.15 * noise(x, y, 7));
  },
  water: (x, y) => mix([28, 74, 120], [52, 112, 160], 0.5 + 0.5 * Math.sin((x + 2 * Math.sin(y / 5)) / 3) * noise(x >> 2, y >> 2, 8)),
  windows: (x, y) => {
    const px = x % 32;
    const frame = px < 5 || px > 26 || y < 14 || y > 54;
    const lit = noise(Math.floor(x / 32), 0, 9) > 0.6;
    return frame ? shade([186, 180, 168], 0.92 + 0.1 * noise(x, y, 10)) : lit ? [236, 210, 140] : mix([44, 66, 92], [92, 122, 150], (y - 14) / 40);
  },
  wood: (x, y) => shade(mix([120, 78, 44], [156, 106, 62], 0.5 + 0.5 * Math.sin(x / 2 + 3 * noise(x >> 3, y >> 4, 11))), 0.9 + 0.1 * noise(x, y, 12)),
};

const wrap = (v: number) => (v % SIZE + SIZE) % SIZE;

/** Relief for each builtin, 0 (recessed) to 1 (raised), used to derive its normal map. */
const heights: Record<BuiltinTexture, (x: number, y: number) => number> = {
  asphalt: (x, y) => noise(x, y, 1),
  brick: (x, y) => {
    const offset = Math.floor(y / 4) % 2 ? 4 : 0;
    return y % 4 === 0 || (x + offset) % 8 === 0 ? 0 : 0.85 + 0.15 * noise(x, y, 3);
  },
  concrete: (x, y) => x % 32 === 0 || y % 32 === 0 ? 0.2 : 0.8 + 0.2 * noise(x, y, 4),
  grass: (x, y) => noise(x, y, 5),
  stone: (x, y) => x % 16 === 0 || y % 16 === 0 ? 0 : 0.7 + 0.3 * noise(Math.floor(x / 16), Math.floor(y / 16), 6),
  water: (x, y) => 0.5 + 0.5 * Math.sin((x + 2 * Math.sin(y / 5)) / 3),
  windows: (x, y) => {
    const px = x % 32;
    return px < 5 || px > 26 || y < 14 || y > 54 ? 1 : 0;
  },
  wood: (x, y) => 0.5 + 0.5 * Math.sin(x / 2 + 3 * noise(x >> 3, y >> 4, 11)),
};

const strength: Record<BuiltinTexture, number> = {
  asphalt: 0.6, brick: 2.5, concrete: 1.5, grass: 0.8, stone: 2, water: 0.5, windows: 3, wood: 0.8,
};

function mipmapped(data: Uint8Array, color: boolean): DataTexture {
  const texture = new DataTexture(data, SIZE, SIZE);
  texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A tangent-space normal map matching `createBuiltinTexture(name)`: +u right, +v up, +z out of the surface. */
export function createBuiltinNormalMap(name: BuiltinTexture): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const h = heights[name], k = strength[name];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (h(wrap(x + 1), y) - h(wrap(x - 1), y)) * k, dy = (h(x, wrap(y + 1)) - h(x, wrap(y - 1))) * k;
      const length = Math.hypot(dx, dy, 1);
      const normal = [-dx / length, -dy / length, 1 / length].map(v => Math.round((v * 0.5 + 0.5) * 255));
      data.set([...normal, 255], (y * SIZE + x) * 4);
    }
  }
  return mipmapped(data, false);
}

/** A tileable 64x64 procedural texture for a `builtin:NAME` asset; one tile spans 4 m (`windows` is one floor of two bays). */
export function createBuiltinTexture(name: BuiltinTexture): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = painters[name](x, y);
      data.set([r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v)))), (y * SIZE + x) * 4);
      data[(y * SIZE + x) * 4 + 3] = 255;
    }
  }
  return mipmapped(data, true);
}

export type TextureLoaderFunction = (asset: string) => Texture | undefined;

export const defaultTextureLoader: TextureLoaderFunction = asset =>
  typeof document === 'undefined' ? undefined : new TextureLoader().load(asset);

const builtin = (asset: string) => asset.startsWith('builtin:')
  && (BUILTIN_TEXTURES as readonly string[]).includes(asset.slice('builtin:'.length));

export class TextureCache {
  private readonly sources = new Map<string, Texture | undefined>();
  private readonly variants = new Map<string, Texture>();
  constructor(public load: TextureLoaderFunction = defaultTextureLoader) {}

  /** The color texture for `asset`, repeated `u` by `v` times per UV unit. */
  get(asset: string, repeat: readonly [number, number]): Texture | undefined {
    return this.variant(asset, repeat, 'color');
  }

  /** The normal map for a `builtin:` asset (external assets have none unless explicitly authored). */
  getNormalMap(asset: string, repeat: readonly [number, number]): Texture | undefined {
    return builtin(asset) ? this.variant(asset, repeat, 'normal') : undefined;
  }

  /** A linear (non-color) data map for an external normal or roughness texture (or a builtin normal map). */
  getDataMap(asset: string, repeat: readonly [number, number], builtinNormal = false): Texture | undefined {
    if (asset.startsWith('builtin:')) {
      return builtinNormal && builtin(asset) ? this.variant(asset, repeat, 'normal') : undefined;
    }
    return this.variant(asset, repeat, 'data');
  }

  private variant(asset: string, [u, v]: readonly [number, number], kind: 'color' | 'normal' | 'data'): Texture | undefined {
    const key = kind + '\u0000' + asset + '\u0000' + u + '\u0000' + v;
    const cached = this.variants.get(key);
    if (cached) return cached;
    const sourceKey = (kind === 'normal' ? 'n' : 'c') + asset;
    if (!this.sources.has(sourceKey)) {
      const name = asset.startsWith('builtin:') ? asset.slice('builtin:'.length) : undefined;
      this.sources.set(sourceKey, name !== undefined ? builtin(asset)
        ? (kind === 'normal' ? createBuiltinNormalMap : createBuiltinTexture)(name as BuiltinTexture) : undefined : this.load(asset));
    }
    const source = this.sources.get(sourceKey);
    if (!source) return;
    const texture = source.clone();
    if (kind !== 'color') texture.colorSpace = NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(u, v);
    texture.needsUpdate = true;
    this.variants.set(key, texture);
    return texture;
  }

  dispose(): void {
    for (const texture of [...this.variants.values(), ...this.sources.values()]) texture?.dispose();
    this.variants.clear();
    this.sources.clear();
  }
}
