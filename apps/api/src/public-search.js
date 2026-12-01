import { catalogRetailers } from './catalog-retailers.js';
import { retailerDomain, retailerWebsite } from './retailer-source.js';
import { productTitleKey } from './retailer-product.js';
import { enrichProductPages } from './indexed-product-details.js';

const languages = { UA: 'uk', DE: 'de', PL: 'pl', GB: 'en', US: 'en' };
const detailTerms = { UA: 'розмір ціна', DE: 'Größe Preis', PL: 'rozmiar cena' };
const genericProductPath = /\/(?:products?|items?|p|goods|offers?)\/[^/]+/i;
const nonRetailers = new Set(['instagram.com', 'facebook.com', 'tiktok.com', 'youtube.com', 'pinterest.com', 'x.com']);
const merchantKey = (name) => productTitleKey(name).replace(/\s+/g, '');
const currencyLabels = new Map([
  ['uah', 'UAH'], ['₴', 'UAH'], ['грн', 'UAH'], ['грн.', 'UAH'], ['eur', 'EUR'], ['€', 'EUR'],
  ['gbp', 'GBP'], ['£', 'GBP'], ['pln', 'PLN'], ['zł', 'PLN'], ['usd', 'USD'], ['us$', 'USD']
]);

function shoppingPrice(value, country) {
  if (typeof value !== 'string') return null;
  const token = '(UAH|USD|EUR|GBP|PLN|грн\\.?|zł|₴|€|£|US\\$|\\$)';
  const number = '(\\d[\\d., \\u00a0\\u202f]*?)';
  const prefix = new RegExp(`^${token}\\s*${number}$`, 'iu').exec(value.trim());
  const suffix = new RegExp(`^${number}\\s*${token}$`, 'iu').exec(value.trim());
  const label = (prefix?.[1] ?? suffix?.[2])?.toLowerCase();
  const currency = label === '$' && country === 'US' ? 'USD' : currencyLabels.get(label);
  if (!currency) return null;

  const amountText = (prefix?.[2] ?? suffix[1]).replace(/[\u00a0\u202f]/g, ' ');
  const fraction = /[,.](\d{1,2})$/.exec(amountText);
  const whole = fraction ? amountText.slice(0, fraction.index) : amountText;
  if (!/^\d+$/.test(whole) && !/^\d{1,3}([ ,.])\d{3}(?:\1\d{3})*$/.test(whole)) return null;
  const minor = Number(whole.replace(/[ ,.]/g, '')) * 100 + Number((fraction?.[1] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? { amount: minor / 100, currency, startingAt: false } : null;
}

function indexedProducts(entries, { provider, country, allowedStores, merchantIds }) {
  return entries.flatMap((entry) => {
    if (typeof entry?.title !== 'string' || !entry.title.trim()) return [];
    const title = entry.title.trim();
    const merchant = typeof entry.source === 'string' ? entry.source.trim() : '';
    let supplied = retailerWebsite(entry.link) ? new URL(entry.link) : null;
    if (supplied?.origin === 'https://www.google.com' && supplied.pathname === '/url') {
      const target = supplied.searchParams.get('url') ?? supplied.searchParams.get('q');
      if (retailerWebsite(target)) supplied = new URL(target);
    }
    const google = supplied && /(^|\.)google\./i.test(supplied.hostname);
    let url = supplied?.protocol === 'https:' && supplied.pathname !== '/' && !google ? supplied : null;
    let retailerId = url && retailerDomain(url.hostname);
    let googleShopping = false;
    if (url) {
      const path = catalogRetailers.get(retailerId)?.productPath;
      if (nonRetailers.has(retailerId) || (path && !path.test(url.pathname)) ||
          (provider === 'organic' && !(path ?? genericProductPath).test(url.pathname))) return [];
    } else {
      if (provider !== 'shopping' || !merchant || !/^\d{1,24}$/.test(entry.productId ?? '')) return [];
      const domain = retailerWebsite(`https://${merchant}`);
      retailerId = merchantIds.get(merchantKey(merchant)) ?? (domain && domain.hostname === merchant.toLowerCase()
        ? retailerDomain(domain.hostname) : null);
      googleShopping = true;
      if (google && supplied.origin === 'https://www.google.com' && supplied.pathname === '/search' && supplied.searchParams.has('prds')) {
        url = supplied;
      } else {
        url = new URL('https://www.google.com/search');
        url.searchParams.set('q', `${title} ${merchant}`);
        url.searchParams.set('udm', '28');
        url.searchParams.set('gl', country.toLowerCase());
      }
    }
    if (allowedStores && !allowedStores.has(retailerId)) return [];
    url.hash = '';
    for (const parameter of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|srsltid|gclid)$/i.test(parameter)) url.searchParams.delete(parameter);
    }
    return [{
      retailerId, url: url.href, title, merchant, googleShopping,
      storeName: catalogRetailers.get(retailerId)?.name ?? (merchant || url.hostname),
      description: [...new Set([entry.snippet, entry.description].filter((value) => typeof value === 'string'))]
        .join(' · ').slice(0, 2_000),
      price: shoppingPrice(entry.price, country),
      imageUrl: typeof entry.imageUrl === 'string' ? entry.imageUrl : null,
      indexedSource: provider
    }];
  });
}

function mergeIndexedProducts(primary, other) {
  return {
    ...primary, description: [...new Set([primary.description, other.description].filter(Boolean))].join(' · '),
    price: primary.price ?? other.price, imageUrl: primary.imageUrl ?? other.imageUrl
  };
}

export function createPublicSearch(apiKey, { fetchResults = fetch, readProductPage, resolveProductLink } = {}) {
  async function request(provider, query, country, timeout = 7_000) {
    const endpoint = provider === 'shopping' ? 'shopping' : 'search';
    const response = await fetchResults(`https://google.serper.dev/${endpoint}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { 'content-type': 'application/json', 'X-API-KEY': apiKey },
      body: JSON.stringify({ q: query, gl: country.toLowerCase(), hl: languages[country] ?? 'en', num: 20 })
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Could not search the public index.');
    }
    const body = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.error ||
        (body[provider] !== undefined && !Array.isArray(body[provider]))) throw new Error('Invalid public search response.');
    return body[provider] ?? [];
  }

  return async function searchPublicWeb({ query, country, retailers, onlySelected, targetSelected = false }) {
    const allowedStores = onlySelected ? new Set(retailers.map(({ id }) => id)) : null;
    const merchantIds = new Map();
    const storesById = new Map();
    for (const [id, { host, name }] of catalogRetailers) {
      for (const alias of [id, host, name]) merchantIds.set(merchantKey(alias), id);
      storesById.set(id, { id, name, homepage: new URL('https://' + host) });
    }
    for (const { id, name, homepage } of retailers) {
      for (const alias of [id, name, homepage.hostname]) merchantIds.set(merchantKey(alias), id);
      storesById.set(id, { id, name, homepage });
    }
    const description = query.slice(0, 500);
    const names = onlySelected && (retailers.length === 1 || targetSelected)
      ? retailers.slice(0, 5).map(({ id, name }) => catalogRetailers.get(id)?.name ?? name) : [];
    const storeTerms = names.length > 1 ? '(' + names.join(' OR ') + ')' : names[0];
    const text = [description, storeTerms].filter(Boolean).join(' ');
    const providers = ['shopping', 'organic'];
    const outcomes = await Promise.allSettled(providers.map((provider) => request(provider, text, country)));
    const listings = new Map();
    const addProducts = (entries, provider) => {
      for (const product of indexedProducts(entries, { provider, country, allowedStores, merchantIds })) {
        const existing = listings.get(product.url);
        listings.set(product.url, existing ? mergeIndexedProducts(existing, product) : product);
      }
    };
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === 'fulfilled') addProducts(outcome.value, providers[index]);
    }
    const merchant = retailers[0];
    const directCount = [...listings.values()].filter((product) => !product.googleShopping).length;
    if (readProductPage && merchant && listings.size && directCount < 4 && outcomes[1].status === 'fulfilled') {
      const name = catalogRetailers.get(merchant.id)?.name ?? merchant.name;
      const queryWithDetails = [description, name, detailTerms[country] ?? 'size price'].join(' ');
      const extra = await request('organic', queryWithDetails, country, 4_000).catch(() => []);
      addProducts(extra, 'organic');
    }
    const merchantTitle = ({ retailerId, title }) => retailerId && JSON.stringify([retailerId, productTitleKey(title)]);
    const directByTitle = new Map();
    for (const product of listings.values()) {
      const key = merchantTitle(product);
      if (key && !product.googleShopping) directByTitle.set(key, directByTitle.has(key) ? null : product);
    }
    for (const product of listings.values()) {
      const direct = product.googleShopping && directByTitle.get(merchantTitle(product));
      if (!direct) continue;
      listings.set(direct.url, mergeIndexedProducts(direct, product));
      listings.delete(product.url);
    }
    if (resolveProductLink) {
      const unresolved = [...listings.values()].filter(({ googleShopping }) => googleShopping);
      const known = unresolved.filter(({ retailerId }) => retailerId).slice(0, 6);
      const signal = AbortSignal.timeout(3_500);
      const upgrades = await Promise.allSettled(known.map(async (product) => {
        const id = product.retailerId;
        const retailer = storesById.get(id) ?? { id, homepage: new URL('https://' + id) };
        const catalogProduct = await resolveProductLink(product, retailer, signal);
        if (!catalogProduct) return null;
        const url = URL.parse(catalogProduct.url);
        if (url?.protocol !== 'https:' || !retailerWebsite(url.href) || retailerDomain(url.hostname) !== id) return null;
        url.hash = '';
        return { ...product, url: url.href, googleShopping: false, catalogProduct };
      }));
      for (const [index, result] of upgrades.entries()) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const product = result.value;
        const existing = listings.get(product.url);
        listings.set(product.url, existing ? mergeIndexedProducts(product, existing) : product);
        listings.delete(known[index].url);
      }
      const fallback = [...listings.values()].filter(({ googleShopping }) => googleShopping).slice(0, 3);
      const exact = await Promise.allSettled(fallback.map(async (product) => {
        const title = productTitleKey(product.title);
        const entries = await request('organic', `${product.title.slice(0, 240)} ${product.merchant.slice(0, 80)}`, country, 3_500);
        const candidates = indexedProducts(entries, { provider: 'organic', country, allowedStores, merchantIds })
          .filter((entry) => {
            const merchant = merchantKey(product.merchant).replace(/shop$/, '');
            const host = entry.retailerId.split('.')[0];
            return (product.retailerId ? product.retailerId === entry.retailerId
              : merchant.length >= 5 && [merchant, merchant + 'shop'].includes(merchantKey(host))) &&
              productTitleKey(entry.title) === title;
          });
        return candidates.length === 1 ? mergeIndexedProducts(candidates[0], product) : null;
      }));
      for (const [index, result] of exact.entries()) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        listings.set(result.value.url, result.value);
        listings.delete(fallback[index].url);
      }
    }
    const products = [...listings.values()];
    const direct = products.filter(({ googleShopping }) => !googleShopping);
    const toEnrich = [...direct.filter(({ catalogProduct }) => catalogProduct), ...direct.filter(({ catalogProduct }) => !catalogProduct)];
    await enrichProductPages(toEnrich.slice(0, 12), readProductPage, country);
    const unresolvedCount = resolveProductLink ? products.filter(({ googleShopping }) => googleShopping).length : 0;
    return {
      checked: outcomes.some(({ status }) => status === 'fulfilled'),
      products: resolveProductLink ? direct : products,
      unresolvedCount
    };
  };
}
