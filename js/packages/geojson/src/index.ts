export const name = '@vim3d/geojson';
export type { LoadGeoJSONOptions } from './fetch.js';
export { loadGeoJSON } from './fetch.js';
export type { ResampleOptions } from './resample.js';
export { bbox, countPositions, eachPosition, resampleGeoJSON } from './resample.js';
export type { SceneCurve, SceneCurveOptions } from './scene.js';
export { toSceneCurves } from './scene.js';
export { simplifyLine, simplifyRing } from './simplify.js';
export type * from './types.js';
