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

test('rejects invalid options and features without IDs', () => {
  expect(() => new DetailBudget({ share: 1.5 })).toThrow(RangeError);
  expect(() => new DetailBudget({ share: Number.NaN })).toThrow(RangeError);
  expect(() => new DetailBudget({ limit: -1 })).toThrow(RangeError);
  expect(() => new DetailBudget({ limit: 2.5 })).toThrow(RangeError);
  expect(() => new DetailBudget().allows({ type: 'Feature', properties: {}, geometry: null })).toThrow(TypeError);
  expect(() => new DetailBudget().allows(' ')).toThrow(TypeError);
});
