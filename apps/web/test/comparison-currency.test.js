import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparisonPrices, hasComparisonPrice, loadComparisonRates } from '../lib/comparison-currency.js';

test('compares mixed currencies in the search currency and preserves the listed prices', () => {
  const products = [{ amount: 2050, currency: 'UAH' }, { amount: 60, currency: 'EUR' }, { amount: 9999, currency: 'JPY' }];
  const rates = new Map([['UAH', 50], ['JPY', 150]]);
  const { plotted, unavailable } = comparisonPrices(products, 'EUR', rates, 100);
  assert.deepEqual(plotted.map(({ priceMinor }) => priceMinor), [4100, 6000, 6666]);
  assert.deepEqual(plotted.map(({ product }) => product), products);
  assert.deepEqual(unavailable, []);
  assert.equal(comparisonPrices(products.slice(1, 2), 'JPY', new Map([['EUR', 0.0067]]), 1).plotted[0].priceMinor, 8955);
});

test('a valid non-UAH price can be added while its exchange rate is pending', () => {
  const usd = { amount: 40, currency: 'USD' };
  const pln = { amount: 125, currency: 'PLN' };
  assert.equal(hasComparisonPrice(usd), true);
  assert.equal(hasComparisonPrice({ amount: undefined, currency: 'PLN' }), false);
  assert.equal(hasComparisonPrice({ amount: 125, currency: null }), false);
  assert.deepEqual(comparisonPrices([usd, pln], 'PLN', undefined, 100), {
    plotted: [{ product: pln, priceMinor: 12500 }], unavailable: [usd],
  });
});

test('loads a cached quote table for the chosen target currency and retries after failure', async (t) => {
  let requests = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.origin, 'https://api.frankfurter.dev');
    assert.equal(url.searchParams.get('base'), 'GBP');
    if (++requests === 1) return new Response(null, { status: 503 });
    return Response.json([
      { base: 'GBP', quote: 'UAH', rate: 57.24 },
      { base: 'USD', quote: 'EUR', rate: 0.86 },
      { base: 'GBP', quote: 'PLN', rate: 0 },
    ]);
  });
  await assert.rejects(loadComparisonRates('GBP'), /Could not load exchange rates/);
  const first = loadComparisonRates('GBP');
  assert.equal(loadComparisonRates('GBP'), first);
  assert.deepEqual(await first, new Map([['UAH', 57.24]]));
  assert.equal(fetch.mock.callCount(), 2);
});
