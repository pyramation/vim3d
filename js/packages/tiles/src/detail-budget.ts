import type { Feature } from '@vim3d/geojson';

export interface DetailBudgetOptions {
  /** Fraction of features eligible for detail, chosen by `detailRank` (default 1). */
  readonly share?: number;
  /** Most distinct feature IDs granted detail over the budget's lifetime (default unlimited). */
  readonly limit?: number;
}

type FeatureId = string | number;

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
  private readonly decisions = new Map<string, boolean>();
  private granted = 0;

  constructor({ share = 1, limit = Infinity }: DetailBudgetOptions = {}) {
    if (!(share >= 0 && share <= 1)) throw new RangeError('Detail budget share must be between 0 and 1');
    if (!(limit === Infinity || Number.isSafeInteger(limit) && limit >= 0)) {
      throw new RangeError('Detail budget limit must be a nonnegative integer');
    }
    this.share = share;
    this.limit = limit;
  }

  /** Whether a feature gets detail. The first answer for an ID stands for the budget's lifetime. */
  allows(feature: Feature | FeatureId): boolean {
    const id = featureId(feature);
    if (detailRank(id) >= this.share) return false;
    if (this.limit === Infinity) return true;
    const key = String(id);
    const decided = this.decisions.get(key);
    if (decided !== undefined) return decided;
    const allowed = this.granted < this.limit;
    if (allowed) this.granted++;
    this.decisions.set(key, allowed);
    return allowed;
  }
}
