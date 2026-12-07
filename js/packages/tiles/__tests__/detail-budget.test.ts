import { DetailBudget as BuilderBudget } from '../dist/builders.js';
import { DetailBudget, detailRank } from '../dist/index.js';

const ids = Array.from({ length: 2000 }, (_, i) => '201006.' + String(i).padStart(7, '0'));

test('ranks IDs stably in [0, 1) and spreads them evenly', () => {
  const ranks = ids.map(detailRank);
  expect(ranks.every(rank => rank >= 0 && rank < 1)).toBe(true);
  expect(ids.map(detailRank)).toEqual(ranks);
  expect(detailRank(42)).toBe(detailRank('42'));
  const low = ranks.filter(rank => rank < 0.25).length;
  expect(low).toBeGreaterThan(400);
  expect(low).toBeLessThan(600);
  expect(BuilderBudget).toBe(DetailBudget);
});

test('share selects the same features in any order and across budgets', () => {
  const forward = new DetailBudget({ share: 0.3 });
  const reverse = new DetailBudget({ share: 0.3 });
  const selected = ids.filter(id => forward.allows(id));
  const reversed = [...ids].reverse().filter(id => reverse.allows({ type: 'Feature', id, properties: {}, geometry: null }));
  expect(reversed.reverse()).toEqual(selected);
  expect(selected).toEqual(ids.filter(id => detailRank(id) < 0.3));
  expect(ids.every(id => new DetailBudget().allows(id))).toBe(true);
  expect(ids.some(id => new DetailBudget({ share: 0 }).allows(id))).toBe(false);
});

test('limit grants at most that many IDs and keeps every decision', () => {
  const budget = new DetailBudget({ limit: 3 });
  expect(['a', 'b', 'a', 'c', 'd', 'b'].map(id => budget.allows(id))).toEqual([true, true, true, true, false, true]);
  expect(budget.allows('d')).toBe(false);
  expect(budget.allows('e')).toBe(false);
  const typed = new DetailBudget({ limit: 1 });
  expect([42, '42', 42].map(id => typed.allows(id))).toEqual([true, false, true]);
  const shared = new DetailBudget({ share: 0.5, limit: 1 });
  const eligible = ids.filter(id => detailRank(id) < 0.5);
  expect(shared.allows(ids.find(id => detailRank(id) >= 0.5))).toBe(false);
  expect(eligible.slice(0, 3).map(id => shared.allows(id))).toEqual([true, false, false]);
});

test('a custom rank picks the same features in any load order, limit or not', () => {
  const order = ids.slice(0, 500);
  const index = new Map(order.map((id, i) => [id, i]));
  const rank = (id: string | number) => index.has(String(id)) ? index.get(String(id))! / order.length : 1;
  const options = { rank, share: 200 / order.length };
  const expected = order.slice(0, 200);
  const shuffled = [...ids].sort((a, b) => detailRank(a) - detailRank(b));
  for (const sequence of [ids, [...ids].reverse(), shuffled]) {
    const budget = new DetailBudget(options);
    expect(sequence.filter(id => budget.allows(id)).sort()).toEqual(expected);
  }
  const capped = new DetailBudget({ ...options, limit: 200 });
  expect(shuffled.filter(id => capped.allows(id)).sort()).toEqual(expected);
  const byFeature = new DetailBudget({ rank: (_id, feature) => feature?.properties?.order as number, share: 0.5 });
  expect([0.2, 0.7].map(order => byFeature.allows({ type: 'Feature', id: 'x' + order, properties: { order }, geometry: null })))
    .toEqual([true, false]);
  expect(() => new DetailBudget({ rank: () => 2 }).allows('a')).toThrow(RangeError);
  expect(() => new DetailBudget({ rank: () => Number.NaN }).allows('a')).toThrow(RangeError);
  for (const bad of [null, undefined, true, '0.1']) {
    expect(() => new DetailBudget({ rank: () => bad as unknown as number }).allows('a')).toThrow(RangeError);
  }
});

test('rejects invalid options and features without IDs', () => {
  expect(() => new DetailBudget({ share: 1.5 })).toThrow(RangeError);
  expect(() => new DetailBudget({ share: Number.NaN })).toThrow(RangeError);
  expect(() => new DetailBudget({ limit: -1 })).toThrow(RangeError);
  expect(() => new DetailBudget({ limit: 2.5 })).toThrow(RangeError);
  expect(() => new DetailBudget().allows({ type: 'Feature', properties: {}, geometry: null })).toThrow(TypeError);
  expect(() => new DetailBudget().allows(' ')).toThrow(TypeError);
});
