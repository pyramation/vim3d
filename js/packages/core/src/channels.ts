import { wrap } from './math.js';
import { readNumber, type ChannelPort, type Table } from './model.js';
import { fail, finite, type SourceLocation } from './types.js';

export const validSegment = (text: string) => !!text && text !== '.' && text !== '..' && !/[\/\x00-\x1f\x7f]/.test(text);
export const boundaryMode = (value: unknown): value is Table['boundary'] =>
  value === 'hold' || value === 'cycle' || value === 'clamp' || value === 'wrap';
export const cyclic = (mode: Table['boundary']) => mode === 'wrap' || mode === 'cycle';

export function loadTable(asset: string, data: string | Uint8Array | null, source: SourceLocation): {
  table: Table; ports: Map<string, ChannelPort>;
} {
  if (data == null) fail('missing-asset', 'Cannot read channel asset: ' + asset, source);
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  const table: Table = { asset, interpolation: 'step', boundary: 'wrap' };
  const ports = new Map<string, ChannelPort>();
  const invalid = (message: string): never => fail('invalid-channel-table', asset + ': ' + message, source);
  if (asset.endsWith('.chan')) {
    const rows = text.trim().split(/\r?\n/).filter(row => row.trim());
    if (!rows.length) invalid('expected a nonempty table');
    const samples = rows.map(row => {
      const fields = row.trim().split(/[ \t]+/);
      if (fields.length !== 2) invalid('expected two numeric fields per row');
      readNumber(fields[0], source);
      return readNumber(fields[1], source);
    });
    ports.set('value', { samples, source });
  } else if (asset.endsWith('.json')) {
    type Raw = { sampleRate?: number; interpolation?: Table['interpolation'];
      boundary?: Table['boundary']; extend?: Table['boundary']; channels?: Record<string, number[]> };
    let raw: Raw;
    try { raw = JSON.parse(text) as Raw; } catch { invalid('invalid JSON'); }
    if (!raw || !Number.isFinite(raw.sampleRate) || raw.sampleRate <= 0) invalid('expected a positive sampleRate');
    for (const mode of [raw.boundary, raw.extend]) {
      if (mode !== undefined && !boundaryMode(mode)) invalid('invalid boundary mode');
    }
    if (raw.boundary !== undefined && raw.extend !== undefined && cyclic(raw.boundary) !== cyclic(raw.extend)) {
      invalid('conflicting boundary and extend modes');
    }
    if (raw.interpolation !== undefined && raw.interpolation !== 'step' && raw.interpolation !== 'linear') invalid('invalid interpolation');
    if (!raw.channels || typeof raw.channels !== 'object' || Array.isArray(raw.channels)) invalid('expected named channels');
    const tracks = Object.entries(raw.channels);
    if (!tracks.length) invalid('expected at least one channel');
    let length: number | undefined;
    for (const [name, samples] of tracks) {
      if (!validSegment(name) || !Array.isArray(samples) || !samples.length ||
          !samples.every(Number.isFinite) || (length !== undefined && length !== samples.length)) {
        invalid('expected named, finite, nonempty tracks of equal length');
      }
      length = samples.length;
      ports.set(name, { samples, source });
    }
    Object.assign(table, { sampleRate: raw.sampleRate,
      interpolation: raw.interpolation ?? 'step', boundary: raw.boundary ?? raw.extend ?? 'wrap' });
  } else invalid('expected a .chan or .json asset');
  return { table, ports };
}

export function sample(table: Table, port: ChannelPort, frame: number, fps: number): number {
  const rows = port.samples;
  const r = finite(table.sampleRate === undefined ? frame : frame * table.sampleRate / fps, 'Row coordinate', port.source);
  const i = Math.floor(r);
  const index = (j: number) => cyclic(table.boundary) ? wrap(j, rows.length) : Math.max(0, Math.min(rows.length - 1, j));
  const value = rows[index(i)];
  return table.interpolation === 'step' ? value
    : finite(value + (rows[index(i + 1)] - value) * (r - i), 'Interpolated sample', port.source);
}
