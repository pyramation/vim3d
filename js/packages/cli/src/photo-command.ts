import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { compileScene, type Diagnostic, evaluateFrame } from '@vim3d/core';
import { flatGeobuf, pmTiles } from '@vim3d/tiles';

import { buildPhotoScene, photoCamera } from './photo.js';
import { readPhotoPose } from './photo-exif.js';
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
  const options = {
    heading: numeric(values.heading), pitch: numeric(values.pitch), range: numeric(values.range),
    zoom: numeric(values.zoom), heightField: values['height-field'], tileBudget: fgb ? undefined : tileBudget,
  };
  const output = resolve(values.out);
  const path = join(output, 'photo.vim3d');
  if (existsSync(path)) throw new Error('Output scene already exists: ' + path);
  const pose = await readPhotoPose(resolve(positionals[0]));
  const source = fgb ? flatGeobuf(input) : pmTiles(input, { layers, idField: 'id', maxTiles: tileBudget });
  const { text, buildings } = await buildPhotoScene(pose, source, { signal: AbortSignal.timeout(30_000) }, options);
  if (buildings === 0) throw new Error('No visible buildings found; check the source, pose, and query zoom');
  const scene = compileScene({ path, text });
  if ('diagnostics' in scene) return report(scene.diagnostics);
  const scale = 960 / Math.max(pose.width, pose.height);
  const size = [Math.max(1, Math.round(pose.width * scale)), Math.max(1, Math.round(pose.height * scale))] as const;
  const diagnostics = await renderPngs(
    { count: 1, camera: photoCamera, background: scene.value.view?.backgroundColor, size },
    () => evaluateFrame(scene.value, 0, { deterministic: true }), resolve('.'), output, values.browser,
  );
  if (diagnostics) return report(diagnostics);
  writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
  console.log('Rendered ' + buildings + ' building meshes: ' + path);
  return 0;
}
