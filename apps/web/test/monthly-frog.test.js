import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetSummary } from '../features/monthly-frog/budget.js';

const settings = { currency: 'UAH', limitMinor: 500000 };
const month = '2026-12';

test('monthly balance sums purchases and restores the amount of a removed record', () => {
  const sweater = { currency: 'UAH', amountMinor: 250000, purchasedOn: '2026-12-01' };
  const pants = { currency: 'UAH', amountMinor: 200000, purchasedOn: '2026-12-04' };
  assert.equal(budgetSummary(settings, [sweater], month).remaining, 250000);
  assert.deepEqual(budgetSummary(settings, [sweater, pants], month), {
    currency: 'UAH', limitMinor: 500000, spent: 450000, remaining: 50000, tone: 'near',
  });
  assert.equal(budgetSummary(settings, [pants], month).remaining, 300000);
  assert.equal(budgetSummary(settings, [], month).remaining, 500000);
});

test('the frog counts only the current month and flags the budget limit', () => {
  const oldPurchase = { currency: 'EUR', amountMinor: 250000, purchasedOn: '2026-11-30' };
  const currentPurchase = { currency: 'UAH', amountMinor: 500000, purchasedOn: '2026-12-04' };
  const purchases = [oldPurchase, currentPurchase];
  assert.equal(budgetSummary(settings, purchases, month).remaining, 0);
  assert.equal(budgetSummary(settings, purchases, month).tone, 'limit');
  assert.equal(budgetSummary(settings, purchases, '2027-01').remaining, 500000);
  assert.equal(budgetSummary(settings, purchases, '2027-01').tone, 'comfortable');
  assert.equal(budgetSummary(settings, [...purchases, { ...currentPurchase, amountMinor: 10000 }], month).remaining, -10000);
  assert.equal(budgetSummary(settings, undefined, month), null);
});

test('a EUR purchase reduces a UAH budget displayed in EUR, and undo restores it', () => {
  const sweater = { currency: 'UAH', amountMinor: 420000, purchasedOn: '2026-12-04' };
  const pants = { currency: 'EUR', amountMinor: 7000, purchasedOn: '2026-12-07' };
  const shoes = { currency: 'USD', amountMinor: 1250, purchasedOn: '2026-12-07' };
  const rates = new Map([['EUR', 0.02], ['USD', 0.025]]);
  assert.deepEqual(budgetSummary(settings, [sweater], month, rates, 'EUR'), {
    currency: 'EUR', limitMinor: 10000, spent: 8400, remaining: 1600, tone: 'near',
  });
  assert.deepEqual(budgetSummary(settings, [sweater, pants], month, rates, 'EUR'), {
    currency: 'EUR', limitMinor: 10000, spent: 15400, remaining: -5400, tone: 'limit',
  });
  assert.deepEqual(budgetSummary(settings, [sweater, pants, shoes], month, rates), {
    currency: 'UAH', limitMinor: 500000, spent: 820000, remaining: -320000, tone: 'limit',
  });
  assert.equal(budgetSummary(settings, [sweater, shoes], month, rates, 'EUR').remaining, 600);
  assert.equal(budgetSummary(settings, [sweater], month, rates, 'EUR').remaining, 1600);
});

test('an unavailable rate never makes an uncounted purchase look like money left', () => {
  const pants = { currency: 'EUR', amountMinor: 7000, purchasedOn: '2026-12-07' };
  assert.equal(budgetSummary(settings, [pants], month, new Map(), 'EUR'), null);
  assert.deepEqual(budgetSummary(settings, [], month, new Map(), 'EUR'), {
    currency: 'UAH', limitMinor: 500000, spent: 0, remaining: 500000, tone: 'comfortable',
  });
});
