import { fail, type EnvironmentSettings, type GeoOrigin, type SourceLocation, type SunSnapshot, type Vec3, type WorldSettings, type WorldSnapshot } from './types.js';

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;
const DAY_MS = 86400000;

type Ecef = readonly [number, number, number];

function toEcef(lat: number, lon: number, height: number): Ecef {
  const phi = lat * DEG, lambda = lon * DEG;
  const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  return [(n + height) * cosPhi * Math.cos(lambda), (n + height) * cosPhi * Math.sin(lambda), (n * (1 - WGS84_E2) + height) * sinPhi];
}

function fromEcef([x, y, z]: Ecef): GeoOrigin {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let phi = Math.atan2(z, p * (1 - WGS84_E2));
  let height = 0;
  for (let i = 0; i < 8; i++) {
    const sinPhi = Math.sin(phi);
    const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
    height = p / Math.cos(phi) - n;
    phi = Math.atan2(z, p * (1 - WGS84_E2 * n / (n + height)));
  }
  return { lat: phi / DEG, lon: lon / DEG, elevation: height };
}

/** WGS84 latitude/longitude/ellipsoid height to scene metres: +X east, +Y up, -Z north of `origin`. */
export function geodeticToScene(origin: GeoOrigin, lat: number, lon: number, elevation = origin.elevation): Vec3 {
  const [x0, y0, z0] = toEcef(origin.lat, origin.lon, origin.elevation);
  const [x, y, z] = toEcef(lat, lon, elevation);
  const dx = x - x0, dy = y - y0, dz = z - z0;
  const phi = origin.lat * DEG, lambda = origin.lon * DEG;
  const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi), sinLambda = Math.sin(lambda), cosLambda = Math.cos(lambda);
  const east = -sinLambda * dx + cosLambda * dy;
  const north = -sinPhi * cosLambda * dx - sinPhi * sinLambda * dy + cosPhi * dz;
  const up = cosPhi * cosLambda * dx + cosPhi * sinLambda * dy + sinPhi * dz;
  return [east, up, north === 0 ? 0 : -north];
}

/** Inverse of {@link geodeticToScene}. */
export function sceneToGeodetic(origin: GeoOrigin, [x, y, z]: Vec3): GeoOrigin {
  const east = x, up = y, north = -z;
  const phi = origin.lat * DEG, lambda = origin.lon * DEG;
  const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi), sinLambda = Math.sin(lambda), cosLambda = Math.cos(lambda);
  const [x0, y0, z0] = toEcef(origin.lat, origin.lon, origin.elevation);
  return fromEcef([
    x0 - sinLambda * east - sinPhi * cosLambda * north + cosPhi * cosLambda * up,
    y0 + cosLambda * east - sinPhi * sinLambda * north + cosPhi * sinLambda * up,
    z0 + cosPhi * north + sinPhi * up,
  ]);
}

const sinD = (degrees: number) => Math.sin(degrees * DEG);
const cosD = (degrees: number) => Math.cos(degrees * DEG);
const mod = (value: number, n: number) => ((value % n) + n) % n;

function refraction(elevation: number): number {
  if (elevation > 85) return 0;
  const t = Math.tan(elevation * DEG);
  const arcseconds = elevation > 5 ? 58.1 / t - 0.07 / t ** 3 + 0.000086 / t ** 5
    : elevation > -0.575 ? 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)))
      : -20.772 / t;
  return arcseconds / 3600;
}

/** NOAA solar position: azimuth clockwise from north and apparent elevation (with refraction), in degrees. */
export function solarPosition(epochMs: number, lat: number, lon: number): SunSnapshot {
  const t = (epochMs / DAY_MS + 2440587.5 - 2451545) / 36525;
  const l0 = mod(280.46646 + t * (36000.76983 + t * 0.0003032), 360);
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const c = sinD(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) + sinD(2 * m) * (0.019993 - 0.000101 * t)
    + sinD(3 * m) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const lambda = l0 + c - 0.00569 - 0.00478 * sinD(omega);
  const obliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cosD(omega);
  const declination = Math.asin(sinD(obliquity) * sinD(lambda)) / DEG;
  const y = Math.tan(obliquity / 2 * DEG) ** 2;
  const equationOfTime = 4 / DEG * (y * sinD(2 * l0) - 2 * e * sinD(m) + 4 * e * y * sinD(m) * cosD(2 * l0)
    - 0.5 * y * y * sinD(4 * l0) - 1.25 * e * e * sinD(2 * m));
  const solarMinutes = mod(mod(epochMs, DAY_MS) / 60000 + equationOfTime + 4 * lon, 1440);
  const hourAngle = solarMinutes / 4 < 0 ? solarMinutes / 4 + 180 : solarMinutes / 4 - 180;
  const cosZenith = Math.min(1, Math.max(-1, sinD(lat) * sinD(declination) + cosD(lat) * cosD(declination) * cosD(hourAngle)));
  const geometric = 90 - Math.acos(cosZenith) / DEG;
  const azimuth = mod(Math.atan2(sinD(hourAngle), cosD(hourAngle) * sinD(lat) - Math.tan(declination * DEG) * cosD(lat)) / DEG + 180, 360);
  const elevation = geometric + refraction(geometric);
  const horizontal = cosD(elevation);
  return { azimuth, elevation, direction: [horizontal * sinD(azimuth), sinD(elevation), -horizontal * cosD(azimuth)] };
}

/** 0 at night (sun 6 degrees or more below the horizon), 1 in daylight (6 degrees or more above), smooth between. */
export function daylight(elevation: number): number {
  const x = Math.min(1, Math.max(0, (elevation + 6) / 12));
  return x * x * (3 - 2 * x);
}

const isoPattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseDatetime(text: string, source?: SourceLocation): number {
  const match = isoPattern.exec(text);
  const [year, month, day, hour, minute, second] = match ? match.slice(1, 7).map(Number) : [];
  const calendar = match ? new Date(Date.UTC(year, month - 1, day)) : undefined;
  const valid = calendar && calendar.getUTCFullYear() === year && calendar.getUTCMonth() === month - 1
    && calendar.getUTCDate() === day && hour < 24 && minute < 60 && (Number.isNaN(second) || second < 60);
  const ms = valid ? Date.parse(text) : NaN;
  if (!Number.isFinite(ms)) fail('invalid-datetime', 'Expected an ISO 8601 date-time with Z or a UTC offset, got ' + JSON.stringify(text), source);
  return ms;
}

export function checkTimezone(name: string, source?: SourceLocation): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
  } catch {
    fail('invalid-timezone', 'Unknown IANA time zone: ' + name, source);
  }
}

export function checkOrigin(origin: GeoOrigin, source?: SourceLocation): void {
  if (!(Math.abs(origin.lat) <= 90) || !(Math.abs(origin.lon) <= 180) || !Number.isFinite(origin.elevation)) {
    fail('invalid-origin', 'Expected latitude in [-90, 90], longitude in [-180, 180] and a finite elevation', source);
  }
}

export function worldSnapshot(world: WorldSettings, time: number): WorldSnapshot {
  const { origin, datetime, timezone, timescale, sky, skyLighting = false, sun: sunLight, skyLightIntensity = 1, sunIntensity = 1, haze, environment } = world;
  const epochMs = datetime === undefined ? undefined : parseDatetime(datetime) + time * 1000 * timescale;
  const sun = origin && epochMs !== undefined ? solarPosition(epochMs, origin.lat, origin.lon)
    : environment?.kind === 'nishita' ? environmentSun(environment.elevation, environment.rotation) : undefined;
  return {
    ...(origin && { origin }), ...(timezone && { timezone }),
    ...(epochMs !== undefined && { time: new Date(epochMs).toISOString(), epochMs }),
    ...(sun && { sun }), daylight: sun ? daylight(sun.elevation) : 1, sky, skyLighting, sunLight, skyLightIntensity, sunIntensity,
    ...(haze && { haze }),
    ...(environment && { environment }),
  };
}

function environmentSun(elevation: number, azimuth: number): SunSnapshot {
  const alt = elevation * DEG, bearing = azimuth * DEG;
  return { elevation, azimuth, direction: [Math.cos(alt) * Math.sin(bearing), Math.sin(alt), -Math.cos(alt) * Math.cos(bearing)] };
}

export function checkEnvironment(env: EnvironmentSettings, source?: SourceLocation): void {
  if (env && Number.isFinite(env.intensity) && env.intensity >= 0 && Number.isFinite(env.rotation)) {
    if (env.kind === 'hdr' && typeof env.asset === 'string') {
      if (/^https?:\/\//i.test(env.asset)) {
        if (/^https?:\/\/[^/?#]+\/[^?#]*\.(hdr|exr)(?:[?#].*)?$/i.test(env.asset)) return;
      } else if ((!/^[a-z][a-z\d+.-]*:/i.test(env.asset) || /^[a-z]:[\\/]/i.test(env.asset))
        && !env.asset.startsWith('//') && /\.(hdr|exr)$/i.test(env.asset)) return;
    }
    const inRange = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;
    if (env.kind === 'nishita' && inRange(env.elevation, 90) && inRange(env.altitude, 60000)
      && [env.air, env.dust, env.ozone].every(value => inRange(value, 10))
      && (env.ground === undefined || Array.isArray(env.ground) && env.ground.length === 3
        && env.ground.every(value => inRange(value, 1)))) return;
  }
  fail('invalid-operands', 'Invalid world environment settings', source);
}

export function checkWorld(world: WorldSettings, source?: SourceLocation): void {
  if (world.origin) checkOrigin(world.origin, source);
  if (world.datetime !== undefined) {
    if (!world.origin) fail('world-origin-required', 'world datetime requires world origin', source);
    parseDatetime(world.datetime, source);
  }
  if (world.timezone !== undefined) checkTimezone(world.timezone, source);
  if (!Number.isFinite(world.timescale)) fail('non-finite', 'world timescale must be finite', source);
  for (const key of ['skyLightIntensity', 'sunIntensity'] as const) {
    const value = world[key];
    if (value !== undefined && !(Number.isFinite(value) && value >= 0)) fail('invalid-operands', 'world ' + key + ' must be >= 0', source);
  }
  if (world.haze !== undefined) {
    const { density, color, anisotropy, height } = world.haze;
    if (!(density >= 0 && height >= 0 && anisotropy > -1 && anisotropy < 1 && Array.isArray(color) && color.length === 3
      && color.every(v => Number.isFinite(v) && v >= 0) && Number.isFinite(density) && Number.isFinite(height))) {
      fail('invalid-operands', 'world haze needs density >= 0, height >= 0, anisotropy in (-1, 1) and color >= 0', source);
    }
  }
  if (typeof world.sky !== 'boolean' || typeof world.sun !== 'boolean') fail('invalid-operands', 'world sky and sun must be on or off', source);
  if (world.skyLighting !== undefined && typeof world.skyLighting !== 'boolean') fail('invalid-operands', 'world sky lighting must be on or off', source);
  if (world.environment !== undefined) checkEnvironment(world.environment, source);
}
