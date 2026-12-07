import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetSummary, convertBudget } from '../features/monthly-frog/budget.js';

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

test('the frog counts its current month and currency and flags the budget limit', () => {
  const oldPurchase = { currency: 'UAH', amountMinor: 250000, purchasedOn: '2026-11-30' };
  const foreignPurchase = { currency: 'EUR', amountMinor: 10000, purchasedOn: '2026-12-04' };
  const currentPurchase = { currency: 'UAH', amountMinor: 500000, purchasedOn: '2026-12-04' };
  const purchases = [oldPurchase, foreignPurchase, currentPurchase];
  assert.equal(budgetSummary(settings, purchases, month).remaining, 0);
  assert.equal(budgetSummary(settings, purchases, month).tone, 'limit');
  assert.equal(budgetSummary(settings, purchases, '2027-01').remaining, 500000);
  assert.equal(budgetSummary(settings, purchases, '2027-01').tone, 'comfortable');
  assert.equal(budgetSummary(settings, [...purchases, { ...currentPurchase, amountMinor: 10000 }], month).remaining, -10000);
  assert.equal(budgetSummary(settings, undefined, month), null);
});

test('converts the displayed limit, spending and balance using the catalog currency', () => {
  const budget = budgetSummary(settings, [{ currency: 'UAH', amountMinor: 525000, purchasedOn: '2026-12-04' }], month);
  const rates = new Map([['UAH', 50]]);
  assert.deepEqual(convertBudget(budget, 'EUR', rates), {
    currency: 'EUR', limitMinor: 10000, spent: 10500, remaining: -500, tone: 'limit',
  });
  assert.equal(convertBudget(budget, 'EUR', new Map()), null);
  assert.equal(budget.currency, 'UAH');
  assert.equal(budget.remaining, -25000);
});
