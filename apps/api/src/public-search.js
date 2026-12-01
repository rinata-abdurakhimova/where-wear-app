import { catalogRetailers } from './catalog-retailers.js';
import { retailerDomain, retailerWebsite } from './retailer-source.js';
import { productTitleKey, publishedPrice } from './retailer-product.js';
import { enrichProductPages } from './indexed-product-details.js';
import { listedMaterial } from './catalog-criteria.js';
import { catalogColor } from './interpret-catalog.js';

const languages = { UA: 'uk', DE: 'de', PL: 'pl', GB: 'en', US: 'en' };
const detailTerms = { UA: 'розмір ціна', DE: 'Größe Preis', PL: 'rozmiar cena' };
const discoveryFibers = {
  UA: { cotton: 'бавовна', wool: 'вовна', linen: 'льон', cashmere: 'кашемір', silk: 'шовк' },
  DE: { cotton: 'Baumwolle', wool: 'Wolle', linen: 'Leinen', cashmere: 'Kaschmir', silk: 'Seide' },
  PL: { cotton: 'bawełna', wool: 'wełna', linen: 'len', cashmere: 'kaszmir', silk: 'jedwab' }
};
const genericProductPath = /\/(?:products?|items?|p|goods|offers?)\/[^/]+/i;
const nonRetailers = new Set(['instagram.com', 'facebook.com', 'tiktok.com', 'youtube.com', 'pinterest.com', 'x.com']);
const merchantKey = (name) => productTitleKey(name).replace(/\s+/g, '');
const indexedTitleKey = (title) => productTitleKey(title.split(/\s+(?:\||купити(?:\s|$)|buy online(?:\s|$))/iu, 1)[0]);
const titleTerms = (title) => indexedTitleKey(title).split(' ').sort().join(' ');
function indexedProducts(entries, { provider, country, allowedStores, merchantIds, verifyUnknownLinks = false }) {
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
    let needsProductVerification = false;
    if (url) {
      const path = catalogRetailers.get(retailerId)?.productPath;
      if (nonRetailers.has(retailerId) || (path && !path.test(url.pathname))) return [];
      needsProductVerification = provider === 'organic' && !(path ?? genericProductPath).test(url.pathname);
      if (needsProductVerification && !verifyUnknownLinks) return [];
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
      retailerId, url: url.href, title, merchant, googleShopping, needsProductVerification,
      storeName: catalogRetailers.get(retailerId)?.name ?? (merchant || url.hostname),
      description: [...new Set([entry.snippet, entry.description].filter((value) => typeof value === 'string'))]
        .join(' · ').slice(0, 2_000),
      price: publishedPrice(entry.price, country),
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

const hasPhotoOrPrice = ({ price, imageUrl, pageDetails }) => Boolean(price || pageDetails?.price || imageUrl || pageDetails?.imageUrl);
const hasRetailerDetails = ({ pageDetails }) => Boolean(pageDetails?.material || pageDetails?.sizes?.length ||
  pageDetails?.delivery?.status === 'confirmed');

function productPriority(product, requirements, currency) {
  const { color, fabric, maxPriceMinor } = requirements;
  const material = fabric && listedMaterial(product.title, product.description);
  const fiber = material && material.split(', ').find((part) => part.endsWith(' ' + fabric.fiber));
  const enoughFiber = fiber && Number(fiber.split('%')[0]) >= fabric.minPercent;
  const price = product.price && product.price.currency === currency ? product.price.amount : undefined;
  const knownColor = catalogColor(product.title);
  return (enoughFiber ? 4 : 0) + (color && knownColor === color ? 2 : 0) +
    (color && knownColor && knownColor !== color ? -3 : 0) +
    (price !== undefined && maxPriceMinor !== undefined ? (price * 100 <= maxPriceMinor ? 1 : -5) : 0);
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

  return async function searchPublicWeb({ query, country, retailers, onlySelected, targetSelected = false, requirements = {}, currency }) {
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
    const fiber = requirements.fabric?.fiber;
    const fiberTerm = fiber && (Object.hasOwn(discoveryFibers[country] ?? {}, fiber) ? discoveryFibers[country][fiber] : fiber);
    const extraShopping = resolveProductLink && fiberTerm && !productTitleKey(text).includes(productTitleKey(fiberTerm))
      ? request('shopping', `${text} ${fiberTerm}`, country, 4_000).catch(() => []) : null;
    const outcomes = await Promise.allSettled(providers.map((provider) => request(provider, text, country)));
    const listings = new Map();
    const verifyUnknownLinks = Boolean(readProductPage && resolveProductLink);
    const context = { country, allowedStores, merchantIds, verifyUnknownLinks };
    const prioritized = (products) => products.map((product) => ({ product, score: productPriority(product, requirements, currency) }))
      .sort((a, b) => b.score - a.score).map(({ product }) => product);
    const addProducts = (entries, provider) => {
      for (const product of indexedProducts(entries, { ...context, provider })) {
        const existing = listings.get(product.url);
        listings.set(product.url, existing ? mergeIndexedProducts(existing, product) : product);
      }
    };
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === 'fulfilled') addProducts(outcome.value, providers[index]);
    }
    if (extraShopping) addProducts(await extraShopping, 'shopping');
    const directCount = [...listings.values()].filter((product) => !product.googleShopping && !product.needsProductVerification).length;
    if (readProductPage && listings.size && directCount < 4 && outcomes[1].status === 'fulfilled') {
      const defaultNames = retailers.slice(0, 1).map(({ id, name }) => catalogRetailers.get(id)?.name ?? name);
      const shoppingNames = resolveProductLink ? prioritized([...listings.values()].filter(({ googleShopping }) => googleShopping))
        .map(({ storeName }) => storeName.slice(0, 80)) : [];
      const names = [...new Map([...shoppingNames, ...defaultNames].map((name) => [merchantKey(name), name])).values()].slice(0, 2);
      const details = await Promise.all(names.map((name) =>
        request('organic', [description, name, detailTerms[country] ?? 'size price'].join(' '), country, 4_000).catch(() => [])));
      for (const entries of details) addProducts(entries, 'organic');
    }
    const merchantTitle = ({ retailerId, title }) => retailerId && JSON.stringify([retailerId, indexedTitleKey(title)]);
    const directByTitle = new Map();
    for (const product of listings.values()) {
      const key = merchantTitle(product);
      if (key && !product.googleShopping && !product.needsProductVerification) {
        directByTitle.set(key, directByTitle.has(key) ? null : product);
      }
    }
    for (const product of listings.values()) {
      const direct = product.googleShopping && directByTitle.get(merchantTitle(product));
      if (!direct) continue;
      listings.set(direct.url, mergeIndexedProducts(direct, product));
      listings.delete(product.url);
    }
    if (resolveProductLink) {
      const unresolved = prioritized([...listings.values()].filter(({ googleShopping }) => googleShopping));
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
      const fallback = unresolved.filter(({ url }) => listings.has(url)).slice(0, 5);
      const exact = await Promise.allSettled(fallback.map(async (product) => {
        const title = titleTerms(product.title);
        const entries = await request('organic', `${product.title.slice(0, 240)} ${product.merchant.slice(0, 80)}`, country, 3_500);
        const candidates = indexedProducts(entries, { ...context, provider: 'organic' })
          .filter((entry) => {
            const merchant = merchantKey(product.merchant).replace(/shop$/, '');
            const host = entry.retailerId.split('.')[0];
            return (product.retailerId ? product.retailerId === entry.retailerId
              : merchant.length >= 4 && [merchant, merchant + 'shop'].includes(merchantKey(host))) &&
              titleTerms(entry.title) === title;
          });
        return candidates.length === 1 ? mergeIndexedProducts(candidates[0], product) : null;
      }));
      for (const [index, result] of exact.entries()) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const existing = listings.get(result.value.url);
        listings.set(result.value.url, existing ? mergeIndexedProducts(result.value, existing) : result.value);
        listings.delete(fallback[index].url);
      }
    }
    const products = [...listings.values()];
    const direct = products.filter(({ googleShopping }) => !googleShopping);
    const toEnrich = prioritized([...direct]);
    await enrichProductPages(toEnrich.slice(0, 12), readProductPage, country);
    const verified = direct.filter((product) => !product.pageDetails?.isCategory &&
      (!product.needsProductVerification || product.pageDetails?.isProduct));
    if (resolveProductLink) {
      const missingFacts = prioritized(verified.filter((product) => !hasPhotoOrPrice(product))).slice(0, 3);
      await Promise.allSettled(missingFacts.map(async (product) => {
        const entries = await request('shopping', `${product.title.slice(0, 240)} ${product.storeName.slice(0, 80)}`, country, 3_000);
        const candidates = indexedProducts(entries, { ...context, provider: 'shopping' })
          .filter((entry) => entry.url === product.url ||
            (entry.googleShopping && merchantTitle(entry) === merchantTitle(product)));
        const exactUrl = candidates.find(({ url }) => url === product.url);
        const match = exactUrl ?? (candidates.length === 1 ? candidates[0] : null);
        if (match) Object.assign(product, mergeIndexedProducts(product, match));
      }));
    }
    const unresolvedCount = resolveProductLink ? products.filter(({ googleShopping }) => googleShopping).length : 0;
    const usable = resolveProductLink ? verified.filter((product) =>
      hasPhotoOrPrice(product) || hasRetailerDetails(product) || product.pageDetails?.delivery?.status === 'unavailable') : products;
    return {
      checked: outcomes.some(({ status }) => status === 'fulfilled'),
      products: usable,
      unresolvedCount,
      incompleteCount: resolveProductLink ? verified.length - usable.length : 0
    };
  };
}
