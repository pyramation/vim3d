import { fail } from '@vim3d/core';

import { colorOf, type Invalid, isOn, Mesh, oneOf, type PartMesh, type Props, reader, type Rgb, shade, type Vec3 } from './mesh.js';
import { shingleField, shinglePatterns } from './ornament.js';
import { windowMesh } from './parts.js';

/** What stands at the top of a painted house front: a decorated gable, and a round turret with a pointed roof. */
export const gableFields = ['shingles', 'boards', 'plain'] as const;
export const gableDefaults = {
  width: 7, height: 3, pitch: 40, barge: 0.24, out: 0.3, eave: 0.3, finial: 0.9, sunburst: 0.4, window: 0.8, windowHeight: 1.1, size: 0.17, truss: 0, scrolls: 1,
};

/** A turned spike: a neck, a ball, and a point. */
function finial(mesh: Mesh, x: number, y: number, z: number, height: number, color: Rgb): void {
  const r = Math.max(0.03, height * 0.045);
  mesh.lathe(x, z, [[y, r], [y + height * 0.22, r], [y + height * 0.28, r * 2.4], [y + height * 0.42, r * 2.4], [y + height * 0.5, r * 0.8], [y + height, 0]], 6, color);
}

/**
 * The triangle of wall under a roof's two slopes, as wide as its piece and as high as `pitch` makes it (the piece's
 * own height is not used). Its field is shingles, boards or plain; a sunburst fills the top `sunburst` share of it;
 * a window can sit in it; boards (`barge`) run along the two slopes, standing `out` from the wall, with a scroll at
 * each foot, a truss across the peak and a finial on it.
 */
export function gableMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, gableDefaults, invalid);
  const w = read('width', 0.2), tan = Math.tan(read('pitch', 5, 80) * Math.PI / 180), rise = w / 2 * tan;
  const color = colorOf(props, 'color', '#b5533c', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const alt = tone('altColor', color), line = tone('lineColor', shade(color, 0.5)), trim = tone('trimColor', [0.9, 0.87, 0.8]);
  const bargeColor = tone('bargeColor', trim), sun = tone('sunColor', trim), sunAlt = tone('sunAltColor', color), gold = tone('finialColor', trim);
  const field = oneOf(props, 'field', gableFields, 'shingles', invalid);
  const mesh = new Mesh();
  mesh.face([[0, 0, 0], [w, 0, 0], [w / 2, rise, 0]], field === 'shingles' ? line : color, [0, 0, 1]);
  const share = read('sunburst', 0, 1), base = rise * (1 - share);
  // A window in the field, if the gable is wide enough at the window's head.
  let ww = read('window', 0, 20);
  const wh = read('windowHeight', 0.2, 20), sill = Math.min(0.35, base * 0.2);
  if (ww > 0 && !((w / 2 - ww / 2 - 0.25) * tan > sill + wh + 0.2 && sill + wh + 0.15 < base)) ww = 0;
  const within = (x: number, y: number) => y >= -1e-9 && y <= (w / 2 - Math.abs(x - w / 2)) * tan - 0.02
    && !(ww > 0 && Math.abs(x - w / 2) < ww / 2 + 0.16 && y > sill - 0.2 && y < sill + wh + 0.3);
  if (field === 'shingles') shingleField(mesh, 0, w, 0, base, oneOf(props, 'pattern', shinglePatterns, 'fishscale', invalid), read('size', 0.03), color, alt, 0.012, within);
  else if (field === 'boards') {
    for (let y = 0.19; y < base - 0.02; y += 0.19) mesh.face([[y / tan, y, 0.004], [w - y / tan, y, 0.004], [w - (y + 0.022) / tan, y + 0.022, 0.004], [(y + 0.022) / tan, y + 0.022, 0.004]], line, [0, 0, 1]);
  }
  if (ww > 0) {
    // A board round the window, and the window on it, its glass flush with the wall.
    const x0 = w / 2 - ww / 2, x1 = w / 2 + ww / 2, board = shade(trim, 0.96);
    mesh.box([x0 - 0.16, sill - 0.2, 0], [x0, sill + wh + 0.3, 0.02], board);
    mesh.box([x1, sill - 0.2, 0], [x1 + 0.16, sill + wh + 0.3, 0.02], board);
    mesh.box([x0, sill - 0.2, 0], [x1, sill, 0.02], board);
    mesh.box([x0, sill + wh, 0], [x1, sill + wh + 0.3, 0.02], board);
    mesh.add(windowMesh({
      width: ww, height: wh, depth: 0, trim: 0.09, sill: 0.07, hood: 0.1, rows: 2, columns: ww > 0.9 ? 2 : 1, wallColor: props.color ?? '#b5533c',
      ...(props.glassColor !== undefined && { glassColor: props.glassColor }), ...(props.trimColor !== undefined && { frameColor: props.trimColor }),
      ...(props.sashColor !== undefined && { sashColor: props.sashColor }),
    }, node), [x0, sill, 0.02]);
  }
  if (share > 0) {
    // Rays from the middle of the sunburst's foot out to the two slopes, every other one in its second colour.
    const half = (rise - base) / tan, rays = 12, z = 0.02;
    const reach = (angle: number): Vec3 => {
      const t = half * tan / (Math.sin(angle) + Math.abs(Math.cos(angle)) * tan);
      return [w / 2 + t * Math.cos(angle), base + t * Math.sin(angle), z];
    };
    for (let i = 0; i < rays; i++) mesh.face([[w / 2, base, z], reach(Math.PI * i / rays), reach(Math.PI * (i + 1) / rays)], i % 2 ? sunAlt : sun, [0, 0, 1]);
    const hub: Vec3[] = [];
    for (let i = 0; i <= 8; i++) hub.push([w / 2 + half * 0.2 * Math.cos(Math.PI * i / 8), base + half * 0.2 * Math.sin(Math.PI * i / 8), z + 0.015]);
    mesh.face(hub, gold, [0, 0, 1]);
    mesh.box([w / 2 - half, base - 0.06, 0], [w / 2 + half, base + 0.05, 0.06], trim);
  }
  const barge = read('barge', 0, 2), out = read('out', 0, 3), eave = read('eave', 0, 3);
  if (barge > 0) {
    // A board along each slope, from the eave to the peak, and the underside of the roof behind it.
    for (const side of [-1, 1]) {
      const foot: Vec3 = [w / 2 + side * (w / 2 + eave), -eave * tan, out], peak: Vec3 = [w / 2, rise, out];
      const down = (p: Vec3): Vec3 => [p[0], p[1] - barge, p[2]], back = (p: Vec3): Vec3 => [p[0], p[1], 0];
      mesh.face([foot, peak, down(peak), down(foot)], bargeColor, [0, 0, 1]);
      mesh.face([down(foot), down(peak), back(down(peak)), back(down(foot))], shade(bargeColor, 0.8), [side, -1, 0]);
      mesh.face([foot, down(foot), back(down(foot)), back(foot)], bargeColor, [side, 0, 0]);
      if (isOn(read('scrolls'))) {
        mesh.disc(foot[0] - side * barge * 0.45, foot[1] - barge * 0.55, barge * 0.62, out + 0.02, 12, gold);
        mesh.disc(foot[0] - side * barge * 0.45, foot[1] - barge * 0.55, barge * 0.26, out + 0.035, 8, shade(gold, 0.6));
      }
    }
    if (isOn(read('truss'))) {
      // A tie across the peak with a post down to it and a strut each side.
      const tie = rise * 0.62, reachX = (rise - tie) / tan, thick = 0.09;
      mesh.box([w / 2 - reachX, tie - thick / 2, out - 0.06], [w / 2 + reachX, tie + thick / 2, out], bargeColor);
      mesh.box([w / 2 - thick / 2, tie, out - 0.06], [w / 2 + thick / 2, rise - barge, out], bargeColor);
      for (const side of [-1, 1]) {
        mesh.face([[w / 2, tie + thick / 2, out], [w / 2 + side * reachX * 0.55, tie + thick / 2, out], [w / 2 + side * reachX * 0.55 - side * thick, tie + thick / 2, out], [w / 2, rise - barge - (rise - tie) * 0.5, out]], bargeColor, [0, 0, 1]);
      }
    }
  }
  const spike = read('finial', 0, 5);
  if (spike > 0) finial(mesh, w / 2, rise - 0.04, out * 0.5, spike, gold);
  return mesh.mesh;
}

export const turretDefaults = { width: 2.2, height: 6, cone: 2.8, sides: 12, windows: 3, bands: 2, finial: 0.8, storey: 3.4 };

/**
 * A round turret against a wall: as wide as its piece and as high, with a pointed roof `cone` high above that. Its
 * upright line stands `out` from the wall (by default a quarter of its width, so most of it shows). Bands go round
 * it, and each `storey` of its height has `windows` facing out.
 */
export function turretMesh(props: Props, node: string): PartMesh {
  const invalid: Invalid = message => fail('invalid-geometry', `${node}: ${message}`);
  const read = reader(props, turretDefaults, invalid);
  const w = read('width', 0.3), h = read('height', 0.5), r = w / 2, cone = read('cone', 0, 30), sides = Math.round(read('sides', 4, 48));
  const cz = props.out === undefined ? w / 4 : reader(props, { out: 0 }, invalid)('out', -5, 5);
  const color = colorOf(props, 'color', '#b5533c', invalid);
  const tone = (name: string, otherwise: Rgb) => (props[name] === undefined ? otherwise : colorOf(props, name, '', invalid));
  const band = tone('bandColor', shade(color, 0.8)), roof = tone('roofColor', [0.1, 0.09, 0.09]), trim = tone('trimColor', [0.9, 0.87, 0.8]);
  const glass = tone('glassColor', [0.02, 0.04, 0.07]), gold = tone('finialColor', trim);
  const mesh = new Mesh();
  mesh.lathe(r, cz, [[0, r], [h, r]], sides, color);
  const ring = (low: number, high: number, by: number, paint: Rgb) => mesh.lathe(r, cz, [[low, r], [low, r * by], [high, r * by], [high, r]], sides, paint);
  ring(0, 0.14, 1.04, trim);
  const bands = Math.round(read('bands', 0, 12));
  for (let i = 1; i <= bands; i++) ring(h * i / (bands + 1) - 0.1, h * i / (bands + 1) + 0.1, 1.035, band);
  ring(h - 0.34, h, 1.06, trim);
  // Windows on the sides that face out, one row to each storey.
  const tiers = Math.max(1, Math.round(h / read('storey', 0.5))), each = h / tiers, count = Math.round(read('windows', 0, 12));
  const wide = Math.min(2 * r * Math.sin(Math.PI / Math.max(count + 2, 5)) * 0.7, 0.9);
  for (let tier = 0; tier < tiers; tier++) {
    const low = tier * each + each * 0.3, high = tier * each + each * 0.78;
    for (let i = 0; i < count; i++) {
      const angle = Math.PI / 2 + (i - (count - 1) / 2) * Math.min(0.75, 2.2 / Math.max(1, count));
      const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)], along: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)];
      const quad = (half: number, y0: number, y1: number, at: number): Vec3[] => [[-half, y0], [half, y0], [half, y1], [-half, y1]]
        .map(([a, y]): Vec3 => [r + out[0] * at + along[0] * a, y, cz + out[2] * at + along[2] * a]);
      mesh.face(quad(wide / 2 + 0.07, low - 0.07, high + 0.07, r * 1.012), trim, out);
      mesh.face(quad(wide / 2, low, high, r * 1.03), glass, out, true);
      mesh.face(quad(wide / 2 + 0.02, (low + high) / 2 - 0.025, (low + high) / 2 + 0.025, r * 1.04), trim, out);
    }
  }
  if (cone > 0) {
    // A pointed roof that flares a little at the eaves.
    mesh.lathe(r, cz, [[h, r], [h, r * 1.2], [h + 0.07, r * 1.2], [h + cone * 0.22, r * 0.8], [h + cone, 0.02]], sides, roof);
    const spike = read('finial', 0, 5);
    if (spike > 0) finial(mesh, r, h + cone - 0.05, cz, spike, gold);
  }
  return mesh.mesh;
}
