const rateCache = new Map();
const cacheDuration = 60 * 60 * 1000;
const currencyCode = /^[A-Z]{3}$/u;
export const defaultRateCurrency = 'EUR';

export function hasComparisonPrice({ amount, currency }) {
  return Number.isFinite(amount) && amount >= 0 && currencyCode.test(currency ?? '');
}

export function loadComparisonRates(currency, { refresh = false } = {}) {
  const cached = rateCache.get(currency);
  if (!refresh && cached?.expires > Date.now()) return cached.promise;

  const url = new URL('https://api.frankfurter.dev/v2/rates');
  if (currency !== defaultRateCurrency) url.searchParams.set('base', currency);
  const promise = fetch(url, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' }).then(async (response) => {
    if (!response.ok) throw new Error('Could not load exchange rates.');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Could not read exchange rates.');
    return new Map(rows.filter((row) => row?.base === currency && currencyCode.test(row.quote ?? '') &&
      Number.isFinite(row.rate) && row.rate > 0).map(({ quote, rate }) => [quote, rate]));
  });
  const entry = { promise, expires: Date.now() + cacheDuration };
  rateCache.set(currency, entry);
  promise.catch(() => { if (rateCache.get(currency) === entry) rateCache.delete(currency); });
  return promise;
}

export function comparisonPrices(products, currency, rates, scale) {
  const plotted = [];
  const unavailable = [];
  for (const product of products) {
    // The rate table quotes each source currency per unit of the search currency.
    const rate = product.currency === currency ? 1 : rates?.get(product.currency);
    const priceMinor = Math.round(product.amount / rate * scale);
    if (Number.isSafeInteger(priceMinor) && priceMinor >= 0) plotted.push({ product, priceMinor });
    else unavailable.push(product);
  }
  return { plotted, unavailable };
}
