import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader } from 'three';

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
  const texture = new DataTexture(data, SIZE, SIZE);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export type TextureLoaderFunction = (asset: string) => Texture | undefined;

export const defaultTextureLoader: TextureLoaderFunction = asset =>
  typeof document === 'undefined' ? undefined : new TextureLoader().load(asset);

export class TextureCache {
  private readonly sources = new Map<string, Texture | undefined>();
  private readonly variants = new Map<string, Texture>();
  constructor(public load: TextureLoaderFunction = defaultTextureLoader) {}

  get(asset: string, [u, v]: readonly [number, number]): Texture | undefined {
    const key = asset + '\u0000' + u + '\u0000' + v;
    const cached = this.variants.get(key);
    if (cached) return cached;
    if (!this.sources.has(asset)) {
      const name = asset.startsWith('builtin:') ? asset.slice('builtin:'.length) : undefined;
      this.sources.set(asset, name !== undefined ? (BUILTIN_TEXTURES as readonly string[]).includes(name)
        ? createBuiltinTexture(name as BuiltinTexture) : undefined : this.load(asset));
    }
    const source = this.sources.get(asset);
    if (!source) return;
    const texture = source.clone();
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
