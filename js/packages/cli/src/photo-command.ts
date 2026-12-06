import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { compileScene, type Diagnostic, evaluateFrame, sceneToGeodetic } from '@vim3d/core';
import { flatGeobuf, pmTiles } from '@vim3d/tiles';

import { buildPhotoScene, photoCamera } from './photo.js';
import { readPhotoPose } from './photo-exif.js';
import type { PhotoFit, PhotoSearch } from './photo-fit.js';
import { renderPngs } from './render.js';

export async function runPhoto(args: string[], usage: string, report: (diagnostics: readonly Diagnostic[]) => number): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      source: { type: 'string' },
      out: { type: 'string' },
      heading: { type: 'string' },
      pitch: { type: 'string' },
      range: { type: 'string' },
      zoom: { type: 'string' },
      layers: { type: 'string' },
      'height-field': { type: 'string' },
      browser: { type: 'string' },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (positionals.length !== 1 || !values.source || !values.out) throw new Error(usage);
  const input = new URL(values.source);
  const fgb = input.pathname.toLowerCase().endsWith('.fgb');
  if (!fgb && !input.pathname.toLowerCase().endsWith('.pmtiles')) throw new Error('Expected a .fgb or .pmtiles source URL');
  if (fgb && values.layers !== undefined) throw new Error('--layers requires a PMTiles source');
  const layers = values.layers?.split(',').map(layer => layer.trim()) ?? ['building', 'building_part'];
  if (layers.some(layer => !layer)) throw new Error('Expected nonempty --layers');
  const numeric = (input: string | undefined) => input === undefined ? undefined : input.trim() ? Number(input) : NaN;
  const tileBudget = 16;
  const output = resolve(values.out);
  const path = join(output, 'photo.vim3d');
  if (existsSync(path)) throw new Error('Output scene already exists: ' + path);
  const image = resolve(positionals[0]);
  const pose = await readPhotoPose(image);
  const heading = numeric(values.heading), pitch = numeric(values.pitch);
  const search: PhotoSearch = {
    heading: heading ?? pose.heading ?? 0, pitch: pitch ?? 0, east: 0, north: 0,
    headingSpan: heading === undefined ? (pose.heading === undefined ? 180 : 30) : 0,
    pitchSpan: pitch === undefined ? 20 : 0,
    positionRadius: Math.min(20, pose.positionError ?? 0),
  };
  const options = {
    heading: search.heading, pitch: search.pitch, range: numeric(values.range), search,
    zoom: numeric(values.zoom), heightField: values['height-field'], tileBudget: fgb ? undefined : tileBudget,
  };
  const source = fgb ? flatGeobuf(input) : pmTiles(input, { layers, idField: 'id', maxTiles: tileBudget, keepTileFragments: true });
  const { text, buildings, sceneText, origin, movedCoverageLimited } =
    await buildPhotoScene(pose, source, { signal: AbortSignal.timeout(30_000) }, options);
  if (movedCoverageLimited) console.warn('PMTiles tile budget limits coverage to the photo view; the moved view may omit buildings.');
  if (buildings === 0) throw new Error('No visible buildings found; check the source, pose, and query zoom');
  const scene = compileScene({ path, text });
  if ('diagnostics' in scene) return report(scene.diagnostics);
  const scale = 960 / Math.max(pose.width, pose.height);
  const size = [Math.max(1, Math.round(pose.width * scale)), Math.max(1, Math.round(pose.height * scale))] as const;
  let fit: PhotoFit | undefined;
  const diagnostics = await renderPngs(
    { count: 3, camera: photoCamera, background: scene.value.view?.backgroundColor, size, photo: search },
    () => evaluateFrame(scene.value, 0, { deterministic: true }), resolve('.'), output, values.browser, 1,
    { path: image, onFit: solution => { fit = solution; } },
  );
  if (diagnostics) return report(diagnostics);
  if (!fit) throw new Error('Missing photo pose from Chrome');
  const refined = sceneToGeodetic(origin, [fit.east, 0, -fit.north]);
  writeFileSync(path, sceneText(fit), { flag: 'wx', mode: 0o600 });
  console.log(`Pose: heading ${fit.heading.toFixed(2)}° (EXIF ${pose.heading?.toFixed(2) ?? 'unavailable'}), pitch ${fit.pitch.toFixed(2)}°, `
    + `GPS ${refined.lat.toFixed(7)}, ${refined.lon.toFixed(7)} (shift ${Math.hypot(fit.east, fit.north).toFixed(1)} m), `
    + `silhouette score ${fit.score.toFixed(3)}`);
  console.log('Rendered ' + buildings + ' building meshes: ' + path);
  return 0;
}
