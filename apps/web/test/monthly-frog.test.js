import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetSummary, loadBudgetRates, readAmount, validAmount, validCurrency } from '../features/monthly-frog/budget.js';
import { localPurchaseDay } from '../features/purchases/purchases.js';
import { accountCurrencies } from '../../../packages/geo/currencies.js';

const settings = { currency: 'UAH', limitMinor: 500000 };
const month = '2026-12';

test('monthly balance sums purchases and restores the amount of a removed record', () => {
  const sweater = { currency: 'UAH', amountMinor: 250000, purchasedOn: '2026-12-01' };
  const pants = { currency: 'UAH', amountMinor: 200000, purchasedOn: '2026-12-04' };
  assert.equal(budgetSummary(settings, [sweater], month).remaining, 250000);
  assert.deepEqual(budgetSummary(settings, [sweater, pants], month), {
    currency: 'UAH', limitMinor: 500000, spent: 450000, remaining: 50000, balanceSign: 1, tone: 'near', approximate: false,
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
    currency: 'EUR', limitMinor: 10000, spent: 8400, remaining: 1600, balanceSign: 1, tone: 'near', approximate: true,
  });
  assert.deepEqual(budgetSummary(settings, [sweater, pants], month, rates, 'EUR'), {
    currency: 'EUR', limitMinor: 10000, spent: 15400, remaining: -5400, balanceSign: -1, tone: 'limit', approximate: true,
  });
  assert.deepEqual(budgetSummary(settings, [sweater, pants, shoes], month, rates), {
    currency: 'UAH', limitMinor: 500000, spent: 820000, remaining: -320000, balanceSign: -1, tone: 'limit', approximate: true,
  });
  assert.equal(budgetSummary(settings, [sweater, shoes], month, rates, 'EUR').remaining, 600);
  assert.equal(budgetSummary(settings, [sweater], month, rates, 'EUR').remaining, 1600);
});

test('an unavailable rate never makes an uncounted purchase look like money left', () => {
  const pants = { currency: 'EUR', amountMinor: 7000, purchasedOn: '2026-12-07' };
  assert.equal(budgetSummary(settings, [pants], month, new Map(), 'EUR'), null);
  assert.deepEqual(budgetSummary(settings, [], month, new Map(), 'EUR'), {
    currency: 'UAH', limitMinor: 500000, spent: 0, remaining: 500000, balanceSign: 1, tone: 'comfortable', approximate: false,
  });
});

test('monthly limit validation distinguishes off, zero, fractions and the supported maximum', () => {
  for (const [input, expected] of [[' ', undefined], ['0', 0], ['0,01', 1], [' 12.5 ', 1250], ['9999999999,99', 999999999999]]) {
    assert.equal(readAmount(input), expected, input);
  }
  for (const invalid of ['-1', 'abc', '1e3', '1.234', '10000000000', '1,000.00', '12,34,56']) {
    assert.throws(() => readAmount(invalid), undefined, invalid);
  }
  for (const invalid of [-1, 0.5, 1e12, '0', NaN, Infinity, undefined, null]) assert.equal(validAmount(invalid), false);
  assert.equal(validCurrency('EUR'), true);
  assert.equal(validCurrency('eur'), false);
  assert.equal(validCurrency('XXX'), false);
  assert.equal(budgetSummary({ ...settings, limitMinor: null }, [], month), null);
});

test('the balance changes color at exactly 20 percent and exactly zero', () => {
  for (const [amountMinor, tone, balanceSign] of [[0, 'comfortable', 1], [399999, 'comfortable', 1],
    [400000, 'near', 1], [499999, 'near', 1], [500000, 'limit', 0], [500001, 'limit', -1]]) {
    const result = budgetSummary(settings, [{ amountMinor, currency: 'UAH', purchasedOn: '2026-12-31' }], month);
    assert.deepEqual([result.remaining, result.tone, result.balanceSign], [settings.limitMinor - amountMinor, tone, balanceSign]);
  }
  assert.equal(budgetSummary({ ...settings, limitMinor: 0 }, [], month).tone, 'limit');
  assert.equal(budgetSummary({ ...settings, limitMinor: 999999999999 }, [], month).remaining, 999999999999);
});

test('conversion preserves the balance direction when the displayed amount rounds to zero', () => {
  const limit = { currency: 'UAH', limitMinor: 10000 };
  const rates = new Map([['EUR', 0.02], ['INR', 1.5]]);
  for (const balanceSign of [-1, 0, 1]) {
    const result = budgetSummary(limit, [{ currency: 'UAH', amountMinor: limit.limitMinor - balanceSign,
      purchasedOn: '2026-12-07' }], month, rates, 'EUR');
    assert.deepEqual([result.remaining, result.balanceSign, result.tone], [0, balanceSign, balanceSign === 1 ? 'near' : 'limit']);
  }
  const fraction = budgetSummary({ ...limit, limitMinor: 1 }, [{ currency: 'INR', amountMinor: 1, purchasedOn: '2026-12-07' }], month, rates);
  assert.deepEqual([fraction.remaining, fraction.balanceSign, fraction.tone], [0, 1, 'comfortable']);
  const exact = budgetSummary(limit, [{ currency: 'EUR', amountMinor: 1779, purchasedOn: '2026-12-07' }], month,
    new Map([['EUR', 0.17789999999999999]]));
  assert.deepEqual([exact.remaining, exact.balanceSign, exact.tone], [0, 0, 'limit']);
});

test('the local month rolls over at midnight, including leap-day and year boundaries', () => {
  for (const [before, after] of [[new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 1)],
    [new Date(2028, 1, 29, 23, 59), new Date(2028, 2, 1)]]) {
    const purchase = { currency: 'UAH', amountMinor: 500, purchasedOn: localPurchaseDay(before) };
    assert.equal(budgetSummary(settings, [purchase], localPurchaseDay(before).slice(0, 7)).spent, 500);
    assert.equal(budgetSummary(settings, [purchase], localPurchaseDay(after).slice(0, 7)).spent, 0);
  }
});

test('all supported budget and purchase currency pairs sum and preserve the limit state', () => {
  for (const currency of accountCurrencies) {
    const rates = new Map(accountCurrencies.map((quote) => [quote, quote === currency ? 1 : 2]));
    for (const quote of accountCurrencies) {
      const rate = rates.get(quote);
      const limit = { currency, limitMinor: 300 };
      const purchases = [{ currency: quote, amountMinor: 301 * rate, purchasedOn: '2026-12-07' }];
      const report = budgetSummary(limit, purchases, month, rates, quote);
      assert.deepEqual([report.currency, report.remaining, report.tone], [quote, -rate, 'limit']);
      assert.equal(budgetSummary(limit, [], month, rates, quote).remaining, 300 * rate);
    }
  }
});

test('free purchases and purchases outside the month do not need an exchange rate', () => {
  const purchases = [
    { currency: 'EUR', amountMinor: 0, purchasedOn: '2026-12-07' },
    { currency: 'USD', amountMinor: 100, purchasedOn: '2027-01-01' },
  ];
  assert.deepEqual(budgetSummary(settings, purchases, month), budgetSummary(settings, [], month));
  for (const invalidRate of [0, -1, Infinity, NaN]) {
    assert.equal(budgetSummary(settings, [{ ...purchases[0], amountMinor: 10 }], month, new Map([['EUR', invalidRate]])), null);
  }
});

test('budget conversion reuses the default EUR table and falls back to direct quotes when needed', async (t) => {
  const calls = [];
  let defaultResponse = Response.json([{ base: 'EUR', quote: 'UAH', rate: 50 }, { base: 'EUR', quote: 'USD', rate: 1.25 }]);
  t.mock.method(globalThis, 'fetch', async (url) => {
    const currency = url.searchParams.get('base');
    calls.push(currency);
    if (!currency) return defaultResponse.clone();
    return Response.json([{ base: currency, quote: 'EUR', rate: 0.02 }]);
  });
  assert.equal((await loadBudgetRates('UAH')).get('EUR'), 0.02);
  assert.equal((await loadBudgetRates('UAH')).get('USD'), 0.025);
  assert.equal((await loadBudgetRates('EUR')).get('UAH'), 50);
  assert.deepEqual(calls, [null]);

  assert.equal((await loadBudgetRates('PLN')).get('EUR'), 0.02);
  assert.deepEqual(calls, [null, 'PLN']);
  defaultResponse = new Response(null, { status: 503 });
  assert.equal((await loadBudgetRates('UAH', { refresh: true })).get('EUR'), 0.02);
  assert.deepEqual(calls, [null, 'PLN', null, 'UAH']);
});
