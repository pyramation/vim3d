/**
 * A wall's pattern as a small image that repeats: boards with a line of shadow under each, or bricks in courses
 * with mortar between. A wall drawn this way is one flat piece whatever its size, in place of a strip of mesh for
 * every board or course.
 */
export interface SurfaceImage {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha bytes, row by row from the bottom. */
  readonly pixels: readonly number[];
  readonly repeat: true;
}

const images = new Map<string, SurfaceImage>();
const bytes = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));

/**
 * The image for a wall of `color` with lines of `lineColor` (both `#rrggbb`). `line` is the share of a board's
 * height its shadow takes. With `bond` the wall is brick: the image is four courses high and four bricks long, each
 * course half a brick along from the one below, and each brick a little lighter or darker than the next.
 */
export function surfaceImage(color: string, lineColor: string, line: number, bond: boolean): SurfaceImage {
  const key = [color, lineColor, line.toFixed(3), bond].join();
  let image = images.get(key);
  if (image) return image;
  const tone = bytes(color), dark = bytes(lineColor), pixels: number[] = [];
  const width = bond ? 128 : 4, height = bond ? 64 : 32, course = bond ? 16 : 32, brick = 32;
  const rows = Math.max(1, Math.round(course * Math.min(0.5, line)));
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / course), inLine = y % course < rows;
    for (let x = 0; x < width; x++) {
      const along = (x + (row % 2 ? brick / 2 : 0)) % width;
      const joint = bond && along % brick < 2;
      // Each brick's own shade, the same every time.
      const vary = bond ? 0.9 + 0.2 * (((Math.floor(along / brick) * 7 + row * 13) * 2654435761 >>> 0) % 1000) / 1000 : 1;
      const paint = inLine || joint ? dark : tone.map(c => Math.min(255, Math.round(c * vary)));
      pixels.push(paint[0], paint[1], paint[2], 255);
    }
  }
  if (images.size >= 64) images.delete(images.keys().next().value!);
  images.set(key, image = Object.freeze({ width, height, pixels: Object.freeze(pixels), repeat: true as const }));
  return image;
}
