import type { Feature } from '@vim3d/geojson';

type FeatureId = string | number;

/** Stable rank in [0, 1] for a feature; 1 never gets detail. */
export type DetailRank = (id: FeatureId, feature?: Feature) => number;

export interface DetailBudgetOptions {
  /** Features whose rank is below `share` get detail (0–1, default 1). */
  readonly share?: number;
  /** Rank by stable feature data instead of `detailRank`, e.g. a district order (default `detailRank`). */
  readonly rank?: DetailRank;
  /** Most distinct feature IDs granted detail over the budget's lifetime (default unlimited). */
  readonly limit?: number;
}

/** Stable rank in [0, 1) for a feature ID, independent of tile, view and load order. */
export function detailRank(id: FeatureId): number {
  const text = String(id);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ hash >>> 16, 0x85ebca6b);
  hash = Math.imul(hash ^ hash >>> 13, 0xc2b2ae35);
  return ((hash ^ hash >>> 16) >>> 0) / 2 ** 32;
}

function featureId(feature: Feature | FeatureId): FeatureId {
  const id = typeof feature === 'object' ? feature.id : feature;
  if (!(typeof id === 'string' && id.trim()) && !Number.isFinite(id)) {
    throw new TypeError('Detail budget needs a stable feature ID');
  }
  return id as FeatureId;
}

/** One detail decision per feature ID, shared by every tile that a builder binding builds. */
export class DetailBudget {
  readonly share: number;
  readonly limit: number;
  readonly rank: DetailRank;
  private readonly granted = new Set<string>();

  constructor({ share = 1, limit = Infinity, rank = detailRank }: DetailBudgetOptions = {}) {
    if (!(share >= 0 && share <= 1)) throw new RangeError('Detail budget share must be between 0 and 1');
    if (!(limit === Infinity || Number.isSafeInteger(limit) && limit >= 0)) {
      throw new RangeError('Detail budget limit must be a nonnegative integer');
    }
    this.share = share;
    if (typeof rank !== 'function') throw new TypeError('Detail budget rank must be a function');
    this.limit = limit;
    this.rank = rank;
  }

  /** Whether a feature gets detail. The first answer for an ID stands for the budget's lifetime. */
  allows(feature: Feature | FeatureId): boolean {
    const id = featureId(feature);
    const rank = this.rank(id, typeof feature === 'object' ? feature : undefined);
    if (!(typeof rank === 'number' && rank >= 0 && rank <= 1)) throw new RangeError(`Detail rank for ${id} must be between 0 and 1`);
    if (rank >= this.share) return false;
    if (this.limit === Infinity) return true;
    const key = `${typeof id}:${id}`;
    if (this.granted.has(key)) return true;
    if (this.granted.size >= this.limit) return false;
    this.granted.add(key);
    return true;
  }
}
