import { pieceTerms } from '../../../../packages/ai/src/garment-terms.js';
import catalog from '../../fixtures/catalog.json' with { type: 'json' };
import { listStores, searchMatches } from '../../lib/search-client.js';

const demoUrls = new Map(catalog.variants.map(({ result }) => [result.variantId, result.productUrl]));

function webUrl(value) {
  if (typeof value !== 'string') return null;
  if (/^\/demo\/catalog#[\w-]+$/u.test(value)) return value;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function findWithinBudget({ product, mode, country, currency, maximum }, signal) {
  const garment = pieceTerms.find(({ pattern }) => pattern.test(product.title));
  const requirements = { maxPriceMinor: maximum };
  const request = { country, currency, requirements };
  if (mode === 'demo') {
    const { stores } = await listStores(new URLSearchParams({ country }));
    if (signal.aborted) return [];
    request.storeIds = stores.map(({ id }) => id);
    const { results } = await searchMatches(request, { signal });
    return results.filter(({ title, productId }) => productId !== product.productId &&
      (garment ? garment.pattern.test(title) : title === product.title))
      .map(({ variantId, title, priceMinor, productUrl }) => ({
        url: webUrl(demoUrls.get(variantId) ?? productUrl), title, priceMinor,
      })).filter(({ url }) => url);
  }
  if (garment) requirements.garment = garment.en;
  if (['men', 'women', 'kids', 'unisex'].includes(product.audience)) requirements.audience = product.audience;
  const { discovery, unconfirmed, publicSearchIssue } = await searchMatches({
    ...request, query: product.title.slice(0, 400), queryReviewed: true, targetCount: 10,
  }, { signal });
  const matches = [...discovery, ...unconfirmed].filter(({ id, url, price }) =>
    (!id || id !== product.id) && url !== product.url && price?.currency === currency && !price.startingAt)
    .map(({ url, title, price }) => ({ url: webUrl(url), title, priceMinor: Math.round(price.amount * 100) }))
    .filter(({ url, priceMinor }) => url && Number.isSafeInteger(priceMinor) && priceMinor >= 0 && priceMinor <= maximum);
  if (!matches.length && publicSearchIssue) throw new Error(publicSearchIssue);
  return matches;
}
