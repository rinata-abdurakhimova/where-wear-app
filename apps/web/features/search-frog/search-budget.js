const extraMinor = 10_000;

export function higherBudgetSearch(request) {
  const maximum = request?.requirements.maxPriceMinor;
  if (request?.currency !== 'UAH' || !Number.isSafeInteger(maximum) ||
      !Number.isSafeInteger(maximum + extraMinor) ||
      request.requirements.alternatives?.some(({ maxPriceMinor }) => maxPriceMinor !== undefined)) return null;
  return { ...request, requirements: { ...request.requirements, maxPriceMinor: maximum + extraMinor } };
}

function matches(response) {
  if (!response) return [];
  if (response.mode === 'live') return response.discovery.map(({ url, id, price }) => ({
    key: url || id, amount: Math.round(price?.amount * 100), currency: price?.currency, startingAt: price?.startingAt,
  }));
  return response.results.map(({ productId, variantId, priceMinor, currency }) => ({
    key: productId ?? variantId, amount: priceMinor, currency,
  }));
}

export function affordableMatches(response, currency, maximum) {
  return matches(response).filter(({ key, currency: priceCurrency, amount, startingAt }) => key &&
    !startingAt && priceCurrency === currency && Number.isSafeInteger(amount) && amount >= 0 && amount <= maximum);
}

export function extraMatches(baseline, candidate, maximum, increasedMaximum, currency) {
  const known = new Set(affordableMatches(baseline, currency, maximum).map(({ key }) => key));
  return new Set(affordableMatches(candidate, currency, increasedMaximum)
    .filter(({ key, amount }) => amount > maximum && !known.has(key)).map(({ key }) => key)).size;
}
