import { catalogRetailers } from './catalog-retailers.js';
import { isPreferredFashionRetailer, retailerDomain, retailerWebsite } from './retailer-source.js';
import { productTitleKey, publishedPrice } from './retailer-product.js';
import { enrichProductPages } from './indexed-product-details.js';
import { indexedStock } from './listing-availability.js';
import { appearanceMatch } from './listing-relevance.js';
import { listedMaterial, localizedSearchFiber } from './catalog-criteria.js';
import { catalogColor } from './interpret-catalog.js';

const marketLanguage = (country) => new Intl.Locale('und-' + country).maximize().language;
const detailTerms = { UA: 'розмір ціна', DE: 'Größe Preis', PL: 'rozmiar cena' };
const genericProductPath = /\/(?:products?|product-page|items?|p|goods|offers?)\/[^/]+/i;
const lppProductPath = /\/[^/]+-[a-z0-9]{5}-[a-z0-9]{3}\/?$/i;
const indexedRetailers = new Map([
  ['housebrand.com', { name: 'House', productPath: lppProductPath }],
  ['cropp.com', { name: 'Cropp', productPath: lppProductPath }],
  ['stradivarius.com', { name: 'Stradivarius', productPath: /\/[^/]+-l\d{8}(?:\.html)?\/?$/i }]
]);
const nonRetailers = new Set(['instagram.com', 'facebook.com', 'tiktok.com', 'youtube.com', 'pinterest.com', 'x.com']);
const merchantKey = (name) => productTitleKey(name).replace(/\s+/g, '');
const retailerName = (id) => catalogRetailers.get(id)?.name ?? indexedRetailers.get(id)?.name;
const sizeToken = /(?:^| )(?:x{0,3}s|m|x{0,4}l|\d?xl|\d{2,3}|\d{2} \d{2}|one size|(?:extra )?(?:small|large)|medium|розмір|size)(?= |$)/gu;

/** Identifies one product across its size variants, which shops often list as separate offers. */
function variantKey(product) {
  const name = indexedTitleKey(product.title, product.merchant);
  const store = product.retailerId ?? merchantKey(product.merchant || product.storeName);
  // The full title decides identity, since the shortened name drops text after separators such as "|".
  return { title: productTitleKey(product.title), key: JSON.stringify([store, name.replace(sizeToken, ' ').replace(/\s+/gu, ' ').trim()]) };
}

function indexedTitleKey(title, merchant = '') {
  const name = title.split(/\s*(?:[|│▻【]|,\s*артикул(?=[\s:-])|\s[-–—]\s*(?:купити|купить|buy)\s)/iu, 1)[0]
    .split(/\s+(?:купити|купить|buy online)(?:\s|$)/iu, 1)[0];
  let key = productTitleKey(name.replace(/[`’'ʼ]/gu, ''));
  const domain = retailerWebsite('https://' + merchant);
  const store = productTitleKey(domain ? retailerDomain(domain.hostname).split('.')[0] : merchant);
  if (store && key.startsWith(store + ' ')) key = key.slice(store.length + 1);
  if (store && key.endsWith(' ' + store)) key = key.slice(0, -store.length - 1);
  return key;
}

const titleTerms = (title, merchant) => indexedTitleKey(title, merchant).split(' ').sort().join(' ');
const mergeStock = (a, b) => a === false || b === false ? false : a ?? b;
const isShopping = (product) => product.indexedSource === 'shopping';

function sameMerchant(product, entry) {
  if (product.retailerId) return product.retailerId === entry.retailerId;
  const merchant = merchantKey(product.merchant).replace(/shop$/, '');
  const host = merchantKey(entry.retailerId.split('.')[0]);
  return merchant.length >= 4 && [merchant, merchant + 'shop'].includes(host);
}

function sameOfferTitle(product, entry) {
  const { title, merchant } = product;
  if (titleTerms(title, merchant) === titleTerms(entry.title, merchant)) return true;
  if (!/(?:…|\.{3})\s*$/u.test(entry.title)) return false;
  const full = indexedTitleKey(title, merchant);
  const prefix = indexedTitleKey(entry.title, merchant);
  const sku = full.match(/\b\d{5,}\b/g);
  return sku?.some((code) => new URL(entry.url).pathname.split(/\D+/u).includes(code)) && full.startsWith(prefix + ' ') &&
    prefix.split(' ').length >= 4;
}

function shoppingLink(supplied, productId, title, merchant, country) {
  if (supplied?.origin === 'https://www.google.com' && supplied.pathname === '/search' && supplied.searchParams.has('prds')) {
    return supplied.href;
  }
  if (!merchant || !/^\d{1,24}$/.test(productId ?? '')) return undefined;
  const url = new URL('https://www.google.com/search');
  url.search = new URLSearchParams({
    q: `${title} ${merchant}`, udm: '28', gl: country.toLowerCase(), ibp: 'oshop', prds: 'catalogid:' + productId
  });
  return url.href;
}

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
    const shoppingUrl = provider === 'shopping' ? shoppingLink(supplied, entry.productId, title, merchant, country) : undefined;
    let url = supplied?.protocol === 'https:' && supplied.pathname !== '/' && !google ? supplied : null;
    let retailerId = url && retailerDomain(url.hostname);
    let googleShopping = false;
    let needsProductVerification = false;
    if (url) {
      const path = catalogRetailers.get(retailerId)?.productPath;
      if (nonRetailers.has(retailerId) || (path && !path.test(url.pathname))) return [];
      const productPath = path ?? indexedRetailers.get(retailerId)?.productPath;
      needsProductVerification = provider === 'organic' && !productPath?.test(url.pathname) && !genericProductPath.test(url.pathname);
      if (needsProductVerification && !verifyUnknownLinks) return [];
    } else {
      if (!shoppingUrl || !merchant) return [];
      const domain = retailerWebsite(`https://${merchant}`);
      retailerId = merchantIds.get(merchantKey(merchant)) ?? (domain && domain.hostname === merchant.toLowerCase()
        ? retailerDomain(domain.hostname) : null);
      googleShopping = true;
      url = new URL(shoppingUrl);
    }
    if (allowedStores && !allowedStores.has(retailerId)) return [];
    url.hash = '';
    for (const parameter of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|srsltid|gclid)$/i.test(parameter)) url.searchParams.delete(parameter);
    }
    return [{
      retailerId, url: url.href, title, merchant, googleShopping, needsProductVerification,
      storeName: retailerName(retailerId) ?? (merchant || url.hostname),
      description: [...new Set([entry.snippet, entry.description].filter((value) => typeof value === 'string'))]
        .join(' · ').slice(0, 2_000),
      price: publishedPrice(entry.price, country),
      imageUrl: [entry.imageUrl, entry.image, entry.thumbnailUrl, entry.thumbnail].find((value) =>
        typeof value === 'string' && retailerWebsite(value)) ?? null,
      indexedSource: provider, indexedStock: indexedStock(entry), shoppingUrl,
      shoppingKey: shoppingUrl && entry.productId
        ? JSON.stringify([String(entry.productId), retailerId ?? merchantKey(merchant), indexedTitleKey(title, merchant)]) : undefined
    }];
  });
}

function mergeIndexedProducts(primary, other) {
  return {
    ...primary, description: [...new Set([primary.description, other.description].filter(Boolean))].join(' · '),
    price: primary.price ?? other.price, imageUrl: primary.imageUrl ?? other.imageUrl,
    merchant: primary.merchant || other.merchant, storeName: primary.merchant ? primary.storeName : other.merchant ? other.storeName : primary.storeName,
    indexedSource: isShopping(primary) || isShopping(other) ? 'shopping' : primary.indexedSource,
    indexedStock: mergeStock(primary.indexedStock, other.indexedStock),
    shoppingUrl: primary.shoppingUrl ?? other.shoppingUrl, shoppingKey: primary.shoppingKey ?? other.shoppingKey
  };
}

const hasPhotoOrPrice = ({ price, imageUrl, pageDetails }) => Boolean(price || pageDetails?.price || imageUrl || pageDetails?.imageUrl);
const hasRetailerDetails = ({ pageDetails, title, description }) => Boolean(pageDetails?.material || pageDetails?.sizes?.length ||
  pageDetails?.inStock === true || pageDetails?.delivery?.status === 'confirmed' || /^\d+(?:\.\d+)?% /u.test(listedMaterial(title, description)));

function productPriority(product, requirements, currency) {
  const { color, fabric, maxPriceMinor } = requirements;
  const material = fabric && listedMaterial(product.title, product.description);
  const fiber = material && material.split(', ').find((part) => part.endsWith(' ' + fabric.fiber));
  const enoughFiber = fiber && Number(fiber.split('%')[0]) >= fabric.minPercent;
  const price = product.price && product.price.currency === currency ? product.price.amount : undefined;
  const knownColor = catalogColor(product.title) ?? catalogColor(product.description);
  return (enoughFiber ? 4 : 0) + (color && knownColor === color ? 2 : 0) +
    (color && knownColor && knownColor !== color ? -3 : 0) +
    appearanceMatch(requirements.appearance, product.title, product.description) +
    (product.indexedStock === false ? -10 : 0) +
    (price !== undefined && maxPriceMinor !== undefined ? (price * 100 <= maxPriceMinor ? 1 : -5) : 0);
}

class SearchCreditsExhausted extends Error {}

export function createPublicSearch(apiKey, { fetchResults = fetch, readProductPage, resolveProductLink, now = Date.now } = {}) {
  let creditRetryAt = 0;

  async function request(provider, query, country, { timeout = 7_000, page = 1, signal } = {}) {
    if (now() < creditRetryAt) throw new SearchCreditsExhausted();
    const endpoint = provider === 'shopping' ? 'shopping' : 'search';
    const response = await fetchResults(`https://google.serper.dev/${endpoint}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(timeout), ...(signal ? [signal] : [])]),
      headers: { 'content-type': 'application/json', 'X-API-KEY': apiKey },
      body: JSON.stringify({
        q: query, gl: country.toLowerCase(), hl: marketLanguage(country),
        ...(page > 1 && { page })
      })
    });
    if (!response.ok) {
      if (response.status === 400) {
        const body = await response.json().catch(() => null);
        if (body?.message === 'Not enough credits') {
          creditRetryAt = now() + 60_000;
          throw new SearchCreditsExhausted();
        }
      } else {
        await response.body?.cancel().catch(() => {});
      }
      throw Object.assign(new Error('Could not search the public index.'), { providerStatus: response.status });
    }
    const body = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.error ||
        (body[provider] !== undefined && !Array.isArray(body[provider]))) throw new Error('Invalid public search response.');
    return body[provider] ?? [];
  }

  async function searchPublicWeb({ query, country, retailers, onlySelected, targetSelected = false, requirements = {}, currency, nextPage }) {
    const allowedStores = onlySelected ? new Set(retailers.map(({ id }) => id)) : null;
    const merchantIds = new Map();
    const storesById = new Map();
    for (const [id, { host, name }] of catalogRetailers) {
      for (const alias of [id, host, name]) merchantIds.set(merchantKey(alias), id);
      storesById.set(id, { id, name, homepage: new URL('https://' + host) });
    }
    for (const [id, { name }] of indexedRetailers) merchantIds.set(merchantKey(name), id);
    for (const { id, name, homepage } of retailers) {
      for (const alias of [id, name, homepage.hostname]) merchantIds.set(merchantKey(alias), id);
      storesById.set(id, { id, name, homepage });
    }
    const description = query.slice(0, 500);
    const names = onlySelected && (retailers.length === 1 || targetSelected)
      ? retailers.slice(0, 5).map(({ id, name }) => retailerName(id) ?? name) : [];
    const storeTerms = names.length > 1 ? '(' + names.join(' OR ') + ')' : names[0];
    const text = [description, storeTerms].filter(Boolean).join(' ');
    const sites = allowedStores ? [...allowedStores].map((id) => 'site:' + id) : [];
    const siteScope = sites.length > 1 ? `(${sites.join(' OR ')})` : sites[0];
    const organicText = siteScope ? [description, siteScope].filter(Boolean).join(' ') : text;
    const { page = 1, providers = ['shopping', 'organic'] } = nextPage ?? {};
    const fiber = requirements.fabric?.fiber;
    const fiberTerm = fiber && localizedSearchFiber(fiber, country);
    const extraShopping = page === 1 && resolveProductLink && fiberTerm && !productTitleKey(text).includes(productTitleKey(fiberTerm))
      ? request('shopping', `${text} ${fiberTerm}`, country, { timeout: 4_000 }).catch(() => []) : null;
    const outcomes = await Promise.allSettled(providers.map((provider) =>
      request(provider, provider === 'organic' ? organicText : text, country, { page })));
    const creditsExhausted = outcomes.some((outcome) =>
      outcome.status === 'rejected' && outcome.reason instanceof SearchCreditsExhausted);
    const listings = new Map();
    const verifyUnknownLinks = Boolean(readProductPage && resolveProductLink);
    const context = { country, allowedStores, merchantIds, verifyUnknownLinks };
    const prioritized = (products) => products.map((product) => ({ product, score: productPriority(product, requirements, currency) }))
      .sort((a, b) => b.score - a.score).map(({ product }) => product);
    const exactRequests = new Map();
    const exactRetailerOffers = async (product) => {
      const store = product.merchant || product.storeName;
      const query = [product.title.slice(0, 240), store.slice(0, 80)].join(' ');
      if (!exactRequests.has(query)) exactRequests.set(query, request('organic', query, country, { timeout: 5_000 }));
      const entries = await exactRequests.get(query);
      return indexedProducts(entries, { ...context, provider: 'organic', verifyUnknownLinks: true })
        .filter((entry) => product.googleShopping ? sameMerchant(product, entry) && sameOfferTitle(product, entry)
          : entry.url === product.url);
    };
    const addProducts = (entries, provider) => {
      for (const product of indexedProducts(entries, { ...context, provider })) {
        const existing = listings.get(product.url);
        listings.set(product.url, existing ? mergeIndexedProducts(existing, product) : product);
      }
    };
    const continuingProviders = [];
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status !== 'fulfilled') continue;
      const provider = providers[index];
      if (outcome.value.length) continuingProviders.push(provider);
      addProducts(outcome.value, provider);
    }
    if (extraShopping) addProducts(await extraShopping, 'shopping');
    // Keep one Shopping offer per product and store so size variants neither repeat cards nor cost a lookup each.
    // Retailer pages keep their own size evidence. Short identical titles stay apart, because a shop can sell
    // different products under one generic name.
    const variants = new Map();
    for (const [url, product] of listings) {
      if (!product.googleShopping) continue;
      const { title, key } = variantKey(product);
      const kept = variants.get(key);
      if (!kept) { variants.set(key, { url, titles: new Set([title]) }); continue; }
      // A specific title repeated at one price is the same product listed once per size.
      const repeated = kept.titles.has(title);
      if (repeated && (title.split(' ').length < 5 || JSON.stringify(listings.get(kept.url).price ?? null) !== JSON.stringify(product.price ?? null))) continue;
      kept.titles.add(title);
      listings.set(kept.url, mergeIndexedProducts(listings.get(kept.url), product));
      listings.delete(url);
    }
    const directCount = [...listings.values()].filter((product) => !product.googleShopping && !product.needsProductVerification).length;
    if (page === 1 && readProductPage && listings.size && directCount < 4 &&
        outcomes[providers.indexOf('organic')]?.status === 'fulfilled') {
      const defaultNames = retailers.slice(0, 1).map(({ id, name }) => retailerName(id) ?? name);
      const shoppingNames = resolveProductLink ? prioritized([...listings.values()].filter(({ googleShopping }) => googleShopping))
        .map(({ storeName }) => storeName.slice(0, 80)) : [];
      const names = [...new Map([...shoppingNames, ...defaultNames].map((name) => [merchantKey(name), name])).values()].slice(0, 2);
      const details = await Promise.all(names.map((name) =>
        request('organic', [description, name, detailTerms[country] ?? 'size price'].join(' '), country, { timeout: 4_000 }).catch(() => [])));
      for (const entries of details) addProducts(entries, 'organic');
    }
    const merchantTitle = ({ retailerId, title, storeName }) => retailerId && JSON.stringify([retailerId, indexedTitleKey(title, storeName)]);
    const indexedDirect = [...listings.values()].filter(({ googleShopping }) => !googleShopping);
    for (const product of listings.values()) {
      if (!product.googleShopping) continue;
      const candidates = indexedDirect.filter((entry) => sameMerchant(product, entry) && sameOfferTitle(product, entry));
      if (candidates.length !== 1) continue;
      const [direct] = candidates;
      listings.set(direct.url, mergeIndexedProducts(listings.get(direct.url), product));
      listings.delete(product.url);
    }
    const unresolved = prioritized([...listings.values()].filter(({ googleShopping, indexedStock }) =>
      googleShopping && indexedStock !== false));
    const fallback = [...new Map(unresolved.map((product) => [JSON.stringify([product.title, product.merchant]), product])).values()]
      .slice(0, 10);
    const exactMatches = Promise.allSettled(fallback.map(exactRetailerOffers));
    if (resolveProductLink) {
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
    }
    const checkedUrls = new Set();
    for (const [index, result] of (await exactMatches).entries()) {
      const product = fallback[index];
      if (!listings.has(product.url) || result.status !== 'fulfilled' || result.value.length !== 1) continue;
      const [offer] = result.value;
      const direct = mergeIndexedProducts(offer, product);
      const existing = listings.get(direct.url);
      listings.set(direct.url, existing ? mergeIndexedProducts(direct, existing) : direct);
      listings.delete(product.url);
      checkedUrls.add(direct.url);
    }
    const products = [...listings.values()];
    const direct = products.filter(({ googleShopping }) => !googleShopping);
    const recheck = prioritized(direct.filter((product) => isShopping(product) && product.shoppingUrl &&
      !checkedUrls.has(product.url) && product.indexedStock !== false)).slice(0, 8);
    await Promise.all([
      enrichProductPages(prioritized(direct).slice(0, 24), readProductPage, country, 6_000),
      Promise.allSettled(recheck.map(async (product) => {
        const candidates = await exactRetailerOffers(product);
        product.indexedStock = candidates.reduce((stock, offer) => mergeStock(stock, offer.indexedStock), product.indexedStock);
      }))
    ]);
    const unavailableShopping = new Set();
    const stocked = products.flatMap((product) => {
      if (!isShopping(product)) return [product];
      const page = product.pageDetails;
      const catalogStock = product.catalogProduct?.inStock;
      if (page?.isCategory || [404, 410].includes(page?.pageStatus) || page?.inStock === false ||
          catalogStock === false || product.indexedStock === false) {
        if (!product.googleShopping) unavailableShopping.add(product.url);
        if (product.shoppingKey) unavailableShopping.add(product.shoppingKey);
        return [];
      }
      const retailerStock = page?.inStock === true || catalogStock === true;
      // Google Shopping rarely states stock. Without contrary evidence the offer stays a possible match.
      const confirmed = retailerStock || product.indexedStock === true;
      // Only link to the retailer if its product page was reachable. Catalog stock can still confirm the offer.
      const useGoogle = product.googleShopping || (page?.pageStatus !== undefined
        ? page.pageStatus !== 200 || !page.isProduct : Boolean(product.shoppingUrl && !page?.isProduct && !page?.inStock));
      if (useGoogle && !product.shoppingUrl) return [];
      return [{
        ...product, ...(confirmed && { verifiedStock: true, stockSource: retailerStock ? 'retailer' : 'google' }),
        ...(useGoogle && { retailerUrl: product.googleShopping ? null : product.url, url: product.shoppingUrl, googleShopping: true })
      }];
    });
    const verified = stocked.filter((product) => !product.pageDetails?.isCategory &&
      ![404, 410].includes(product.pageDetails?.pageStatus) &&
      (product.googleShopping || !product.needsProductVerification || product.pageDetails?.isProduct));
    if (page === 1 && resolveProductLink) {
      const missingFacts = prioritized(verified.filter((product) => !product.pageDetails?.imageUrl &&
        !product.pageDetails?.imageUrls?.length && !product.imageUrl))
        .sort((a, b) => Number(isPreferredFashionRetailer(b)) - Number(isPreferredFashionRetailer(a))).slice(0, 5);
      await Promise.allSettled(missingFacts.map(async (product) => {
        const entries = await request('shopping', `${product.title.slice(0, 240)} ${product.storeName.slice(0, 80)}`, country, { timeout: 3_000 });
        const candidates = indexedProducts(entries, { ...context, provider: 'shopping' })
          .filter((entry) => entry.indexedStock !== false && (entry.url === product.url ||
            (entry.googleShopping && merchantTitle(entry) === merchantTitle(product))));
        const exactUrl = candidates.find(({ url }) => url === product.url);
        const match = exactUrl ?? (candidates.length === 1 ? candidates[0] : null);
        if (match) {
          product.price ??= match.price;
          product.imageUrl ??= match.imageUrl;
        }
        if (!product.imageUrl && isPreferredFashionRetailer(product)) {
          const offers = await exactRetailerOffers(product).catch(() => []);
          product.imageUrl = offers.find((offer) => offer.imageUrl)?.imageUrl ?? product.imageUrl;
        }
      }));
    }
    const unverifiedShoppingCount = products.filter(isShopping).length - stocked.filter(isShopping).length;
    const withDetails = verified.map((product) => resolveProductLink && !product.verifiedStock &&
      !hasPhotoOrPrice(product) && !hasRetailerDetails(product) && product.pageDetails?.delivery?.status !== 'unavailable'
      ? { ...product, incompleteDetails: true } : product);
    const checked = outcomes.some(({ status }) => status === 'fulfilled');
    const failures = outcomes.map(({ reason }) => reason);
    const statuses = failures.map((error) => error?.providerStatus);
    const failure = statuses.find((status) => [401, 403, 402, 429].includes(status)) ??
      statuses.find(Number.isInteger) ?? (failures.some((error) => error?.name === 'TimeoutError') ? 'timeout'
        : failures.some((error) => error?.cause?.code) ? 'connection' : 'unavailable');
    return {
      checked,
      ...(creditsExhausted && { creditsExhausted }),
      ...(!checked && { failure }),
      ...(continuingProviders.length && { nextPage: { page: page + 1, providers: continuingProviders } }),
      products: withDetails,
      unavailableShopping: [...unavailableShopping],
      unresolvedCount: products.filter((product) => product.googleShopping && product.indexedStock !== true).length,
      unverifiedShoppingCount,
      incompleteCount: withDetails.filter(({ incompleteDetails }) => incompleteDetails).length
    };
  }

  searchPublicWeb.policyUrls = ({ query, country, signal }) =>
    request('organic', query, country, { timeout: 4_000, signal })
      .then((entries) => entries.flatMap((entry) => typeof entry?.link === 'string' ? [entry.link] : []).slice(0, 12))
      .catch(() => []);
  return searchPublicWeb;
}
