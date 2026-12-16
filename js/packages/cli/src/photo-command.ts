import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { buildings as buildingNodes } from '@vim3d/buildings';
import { aimForClearance, compileScene, type Diagnostic, evaluateFrame, geodeticToScene, inspectBeam,
  type InspectBeamResult, sceneToGeodetic, type Vec3 } from '@vim3d/core';
import { patterns } from '@vim3d/patterns';
import { streets } from '@vim3d/streets';
import { plants } from '@vim3d/plants';
import { flatGeobuf, pmTiles } from '@vim3d/tiles';

import { buildPhotoScene, photoBeamQuery, photoCamera, photoView } from './photo.js';
import { readPhotoPose } from './photo-exif.js';
import type { PhotoFit, PhotoSearch } from './photo-fit.js';
import { beamCommands, type BeamPlan, loadPhotoTerrain, photoBeamRays } from './photo-terrain.js';
import { sceneReader } from './read-scene.js';
import { renderPngs } from './render.js';
import type { RenderData } from './render-data.js';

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
      terrain: { type: 'string' },
      'beam-origin': { type: 'string' },
      'beam-target': { type: 'string' },
      'beam-clearance': { type: 'string' },
      'beam-target-label': { type: 'string' },
      'wide-landmark': { type: 'string' },
      'beam-mask': { type: 'string' },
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
  const coordinates = (input: string, length: number, name: string) => {
    const values = input.split(',').map(value => value.trim() ? Number(value) : NaN);
    if (values.length !== length || !values.every(Number.isFinite) || Math.abs(values[0]) > 85 || Math.abs(values[1]) > 180 ||
      (length === 3 && (values[2] < 0 || values[2] > 100))) throw new Error('Invalid ' + name);
    return values;
  };
  const start = values['beam-origin'], end = values['beam-target'];
  if ((start || end || values['beam-mask'] || values['beam-target-label'] !== undefined || values['wide-landmark'] !== undefined ||
    values['beam-clearance'] !== undefined) &&
    (!start || !end || !values.terrain)) {
    throw new Error('Beam simulation requires --terrain, --beam-origin lat,lon,height, and --beam-target lat,lon');
  }
  const targetGap = numeric(values['beam-clearance']) ?? 152.4;
  if (!Number.isFinite(targetGap) || targetGap < 0) throw new Error('--beam-clearance must be a nonnegative number of metres');
  const mask = values['beam-mask']?.split(',').map(value => value.trim() ? Number(value) : NaN);
  if (mask && (mask.length < 6 || mask.length % 2 || mask.some(v => !Number.isFinite(v) || v < 0 || v > 1))) {
    throw new Error('--beam-mask needs at least three normalized x,y pairs');
  }
  const source = fgb ? flatGeobuf(input) : pmTiles(input, { layers, idField: 'id', maxTiles: tileBudget, keepTileFragments: true });
  const context = { signal: AbortSignal.timeout(45_000) };
  const mapOrigin = photoView(pose, options).origin;
  const from = start ? coordinates(start, 3, '--beam-origin') : undefined;
  const to = end ? coordinates(end, 2, '--beam-target') : undefined;
  const dem = values.terrain && await loadPhotoTerrain(values.terrain, mapOrigin,
    from && to ? [[from[0], from[1]], [to[0], to[1]]] : [], context.signal);
  const terrain = dem && { grid: dem.grid, height: dem.height };
  let beam: BeamPlan | undefined;
  let landmark: NonNullable<RenderData['beam']>['landmark'];
  let inspections: InspectBeamResult[] = [];
  const nearMisses: (NonNullable<InspectBeamResult['samples']>[number] | undefined)[] = [];
  const markers: NonNullable<RenderData['beam']>['markers'] = [];
  if (terrain && from && to) {
    const height = (x: number, z: number) => {
      const result = terrain.height(x, z);
      if (result === null) throw new Error('Point is outside terrain coverage');
      return result;
    };
    const [x, , z] = geodeticToScene(mapOrigin, from[0], from[1]);
    const sourcePosition: Vec3 = [x, height(x, z) + from[2], z];
    const [endX, , endZ] = geodeticToScene(mapOrigin, to[0], to[1]);
    const destination: Vec3 = [endX, height(endX, endZ), endZ];
    const aim = aimForClearance({ origin: sourcePosition, target: destination, height: terrain.height, targetClearanceM: targetGap });
    if (aim.missingDataRanges.length) console.warn('Centerline DEM has missing coverage; this corridor cannot be classified as clear.');
    beam = { origin: sourcePosition, target: destination, bearing: aim.bearingDeg, angle: aim.elevationDeg,
      targetGap: aim.achievedClearanceM,
      profile: aim.profile.map(({ distanceM, groundM }) => ({ distance: distanceM, terrain: groundM, obstacle: groundM })) };
    if (values['wide-landmark'] !== undefined) {
      const [lat, lon, ...labelParts] = values['wide-landmark'].split(',');
      const label = labelParts.join(',').trim();
      if (!label) throw new Error('--wide-landmark needs lat,lon,label');
      const location = coordinates([lat, lon].join(','), 2, '--wide-landmark');
      const [x, , z] = geodeticToScene(mapOrigin, location[0], location[1]);
      landmark = { position: [x, height(x, z), z], label };
    }
  }
  const { text, buildings, sceneText, origin, movedCoverageLimited, obstacles, roofAt } =
    await buildPhotoScene(pose, source, context, { ...options, terrain, sceneExtras: beam && beamCommands(beam),
      beamQuery: beam && photoBeamQuery(mapOrigin, beam.origin, beam.target, options.tileBudget) });
  if (beam && terrain) {
    const [x, , z] = beam.origin;
    const dx = beam.target[0] - x, dz = beam.target[2] - z;
    const length = Math.hypot(dx, dz);
    for (const point of beam.profile) {
      const t = point.distance / length;
      point.obstacle = roofAt(x + t * dx, z + t * dz, point.terrain);
    }
    inspections = photoBeamRays(beam).map(ray => inspectBeam({ ...ray, origin: beam!.origin, height: terrain.height,
      objects: obstacles, includeSamples: true }));
    for (const inspection of inspections) {
      markers.push(...inspection.intersections.map(({ point }) => ({ point, hit: true })));
      const near = inspection.samples?.reduce<NonNullable<InspectBeamResult['samples']>[number] | undefined>((closest, sample) =>
        sample.distanceM > 0 && sample.clearanceM > 0 && sample.clearanceM < (closest?.clearanceM ?? 10) ? sample : closest, undefined);
      nearMisses.push(near);
      if (near) markers.push({ point: near.point, hit: false });
    }
  }
  if (movedCoverageLimited) console.warn('PMTiles tile budget limits coverage to the photo view; the moved view may omit buildings.');
  if (buildings === 0) throw new Error('No visible buildings found; check the source, pose, and query zoom');
  const scene = compileScene({ path, text }, { readFile: sceneReader(path), contexts: buildingNodes(plants(streets(patterns()))) });
  if ('diagnostics' in scene) return report(scene.diagnostics);
  const scale = 960 / Math.max(pose.width, pose.height);
  const size = [Math.max(1, Math.round(pose.width * scale)), Math.max(1, Math.round(pose.height * scale))] as const;
  let fit: PhotoFit | undefined;
  const diagnostics = await renderPngs(
    { count: beam ? 4 : 3, camera: photoCamera, background: scene.value.view?.backgroundColor, size, photo: search,
      beam: beam && { ...beam, mask, targetLabel: values['beam-target-label']?.trim(), landmark, markers } },
    () => evaluateFrame(scene.value, 0, { deterministic: true }), dirname(path), output, values.browser, 1,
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
  if (dem) console.log(`Terrain: ${dem.tileCount} Terrarium tiles, vertical reference ${dem.datum.toFixed(1)} m at photo location`);
  if (beam) {
    console.log(`Simulation: bearing ${beam.bearing.toFixed(2)}°, centerline elevation ${beam.angle.toFixed(2)}°, ` +
      `target gap ${beam.targetGap.toFixed(1)} m / ${(beam.targetGap / 0.3048).toFixed(0)} ft (not a field measurement)`);
    inspections.forEach(({ intersections, minClearanceM, minClearanceAt, missingDataRanges }, index) => {
      const gap = Number.isFinite(minClearanceM) ? `${minClearanceM.toFixed(1)} m at ${minClearanceAt.distanceM.toFixed(0)} m` : 'unknown';
      console.log(`Beam ${index + 1}: sampled minimum gap ${gap}; ${intersections.length} hit(s), ${missingDataRanges.length} missing-data range(s)`);
      for (const { objectId, kind, distanceM, point } of intersections) {
        console.log(`  ${kind} ${objectId} at ${distanceM.toFixed(0)} m, scene (${point.map(x => x.toFixed(1)).join(', ')})`);
      }
      const near = nearMisses[index];
      if (near) console.log(`  Near miss: ${near.clearanceM.toFixed(1)} m gap at ${near.distanceM.toFixed(0)} m`);
      for (const [start, end] of missingDataRanges) console.log(`  DEM unavailable at samples from ${start.toFixed(0)} to ${end.toFixed(0)} m`);
    });
  }
  return 0;
}
