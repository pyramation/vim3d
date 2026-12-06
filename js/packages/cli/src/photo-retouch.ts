export function retouchPhoto(data: Uint8ClampedArray, width: number, height: number, mask: readonly number[]) {
  const cleaned = new Uint8ClampedArray(data);
  const inside = (x: number, y: number) => {
    let hit = false;
    for (let i = 0, j = mask.length - 2; i < mask.length; j = i, i += 2) {
      const ax = mask[i], ay = mask[i + 1], bx = mask[j], by = mask[j + 1];
      if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) hit = !hit;
    }
    return hit;
  };
  const at = (x: number, y: number) => 4 * (y * width + x);
  const sky = (i: number) => data[i + 2] > 105 && data[i + 2] > data[i] + 13 && data[i + 1] > data[i] + 6;
  for (let x = 0; x < width; x++) {
    const nx = (x + 0.5) / width;
    for (let y = 0; y < height;) {
      if (!inside(nx, (y + 0.5) / height)) { y++; continue; }
      const first = y++;
      while (y < height && inside(nx, (y + 0.5) / height)) y++;
      const end = y;
      const top = at(x, Math.max(0, first - 2)), bottom = at(x, Math.min(height - 1, end + 1));
      for (let row = first; row < end; row++) {
        const i = at(x, row), t = (row - first + 1) / (end - first + 1);
        const saturation = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
        if (saturation < 40 && !sky(i)) continue;
        for (let c = 0; c < 3; c++) {
          cleaned[i + c] = sky(top) && !sky(bottom) && sky(i) ? data[top + c] + 17 * t
            : data[top + c] * (1 - t) + data[bottom + c] * t;
        }
      }
    }
  }
  return cleaned;
}
