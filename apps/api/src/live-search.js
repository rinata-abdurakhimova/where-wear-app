import { findIndexedProducts } from './shopping-search.js';
import { readAwinListings } from './awin-feed.js';
import { checkDelivery } from './delivery.js';
import { colorSearchTerms, colors, fibers } from '../../../packages/ai/src/catalog-terms.js';
import { featureTerms, hasFeature, searchFeatures } from './listing-features.js';
import { hasStorefrontPages, searchStorefrontPages } from './retailer-pages.js';
import { readRetailerJson, retailerAddress, retailerDomain, RetailerReadError, suggestRetailers, uniqueRetailers } from './retailer-source.js';

// Retailer catalogs expect short keywords, often in the storefront's language.
const garmentTerms = [
  [/sweaters?|jumpers?|pullovers?|светр\p{L}*|джемпер\p{L}*|пуловер\p{L}*/, 'sweater', 'светр', 'джемпер', 'пуловер'],
  [/cardigans?|кардиган\p{L}*/, 'cardigan', 'кардиган'],
  [/hoodies|hoodie|худі/, 'hoodie', 'худі'],
  [/sweatshirts?|світшот\p{L}*/, 'sweatshirt', 'світшот'],
  [/t[- ]?shirts?|tees?|футболк\p{L}*/, 't-shirt', 'футболка'],
  [/shirts?|сорочк\p{L}*/, 'shirt', 'сорочка'],
  [/blouses?|блуз\p{L}*/, 'blouse', 'блуза'],
  [/dresses|dress|сукн\p{L}*|платт\p{L}*/, 'dress', 'сукня'],
  [/skirts?|спідниц\p{L}*/, 'skirt', 'спідниця'],
  [/jeans|джинс\p{L}*/, 'jeans', 'джинси'],
  [/trousers|pants|штан\p{L}*|брюк\p{L}*/, 'trousers', 'штани'],
  [/shorts|шорт\p{L}*/, 'shorts', 'шорти'],
  [/jackets?|куртк\p{L}*|жакет\p{L}*/, 'jacket', 'жакет'],
  [/coats?|пальт\p{L}*/, 'coat', 'пальто']
].map(([pattern, en, ...uk]) => ({
  pattern: new RegExp(String.raw`(?:^|[^\p{L}])(?:` + pattern.source + String.raw`)(?!\p{L})`, 'iu'),
  en,
  uk
}));

function keywords(query, preferences) {
  const description = query || preferences.join(' ');
  const garment = garmentTerms.find(({ pattern }) => pattern.test(description));
  if (garment) return garment;
  const phrase = description.trim().slice(0, 120);
  return { en: phrase, uk: [phrase] };
}

const localizedTerms = {
  DE: { sweater: 'Pullover', cardigan: 'Strickjacke', hoodie: 'Kapuzenpullover', 't-shirt': 'T-Shirt',
    shirt: 'Hemd', blouse: 'Bluse', dress: 'Kleid', skirt: 'Rock', trousers: 'Hose', jacket: 'Jacke', coat: 'Mantel' },
  PL: { sweater: 'sweter', cardigan: 'kardigan', hoodie: 'bluza z kapturem', 't-shirt': 'koszulka',
    shirt: 'koszula', blouse: 'bluzka', dress: 'sukienka', skirt: 'spódnica', trousers: 'spodnie', jacket: 'kurtka', coat: 'płaszcz' }
};

function retailerTerms(terms, retailer, country) {
  const region = /\.(ua|de|pl|uk|us)$/.exec(retailer.id)?.[1]?.toUpperCase() ?? country;
  if (region === 'UA') return [...new Set([...terms.uk, terms.en])];
  const translations = localizedTerms[region];
  const localized = translations && Object.hasOwn(translations, terms.en) ? translations[terms.en] : null;
  return [...new Set([localized, terms.en].filter(Boolean))];
}

function listingPrice(prices) {
  const amount = prices?.price_range?.min_amount ?? prices?.price;
  const minor = typeof amount === 'string' && /^\d+$/.test(amount) ? Number(amount) : NaN;
  const { currency_code: currency, currency_minor_unit: digits } = prices ?? {};
  if (!Number.isSafeInteger(minor) || !/^[A-Z]{3}$/.test(currency) ||
      !Number.isInteger(digits) || digits < 0 || digits > 4) return null;
  const highest = prices.price_range?.max_amount;
  const maximum = typeof highest === 'string' && /^\d+$/.test(highest) ? Number(highest) : NaN;
  return {
    amount: minor / 10 ** digits,
    currency,
    startingAt: prices.price_range?.min_amount != null,
    ...(Number.isSafeInteger(maximum) && maximum >= minor && { maxAmount: maximum / 10 ** digits })
  };
}

const normalize = (value) => value.normalize('NFC').trim().toLowerCase();

function availableTerms(attributes, attributeName) {
  if (!Array.isArray(attributes)) return [];
  return attributes
    .filter((attribute) => typeof attribute?.name === 'string' && attributeName.test(normalize(attribute.name)))
    .flatMap(({ terms }) => Array.isArray(terms) ? terms : [])
    .filter((term) => typeof term?.name === 'string' && term.name.trim())
    .map(({ name }) => normalize(name));
}

const sizeLabel = /^(?:size|розмір|размер|größe|rozmiar)$/;
const colorLabel = /^(?:colou?r|колір|цвет|farbe|kolor)$/;
const materialLabel = /^(?:material|composition|fabric|склад|матеріал|materialzusammensetzung|skład)$/;

function matchesFabric(material, requirement) {
  if (!material) return null;
  const composition = material.toLowerCase().split(/[,;]+/).map((part) => {
    const match = /^\s*(\d+(?:\.\d+)?)\s*%\s+(.+?)\s*$/.exec(part);
    if (match) return { percent: Number(match[1]), fiber: fibers.get(match[2]) };
    const reversed = /^\s*(.+?)\s+(\d+(?:\.\d+)?)\s*%\s*$/.exec(part);
    return reversed ? { percent: Number(reversed[2]), fiber: fibers.get(reversed[1]) } : null;
  });
  if (composition.some((entry) => !entry?.fiber || entry.percent <= 0) ||
      Math.abs(composition.reduce((sum, entry) => sum + entry.percent, 0) - 100) > 1e-9) return null;
  if (requirement.fiber === 'denim') return null;
  const percent = composition.filter((entry) => entry.fiber === (fibers.get(requirement.fiber) ?? requirement.fiber))
    .reduce((sum, entry) => sum + entry.percent, 0);
  return percent > 0 && percent >= requirement.minPercent;
}

function publishedImage(value, homepage) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const url = URL.parse(value, homepage);
  return url?.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /\.(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(url.hostname) ? url.href : null;
}

async function searchWooCommerce(homepage, address, signal, term) {
  const endpoint = new URL('/wp-json/wc/store/v1/products', homepage);
  endpoint.search = new URLSearchParams({ search: term, per_page: '20' });
  const products = await readRetailerJson(endpoint, address, signal);
  if (!Array.isArray(products)) throw new Error('The retailer returned an invalid catalog response.');
  return products.filter(Boolean).map((product) => ({
    title: product.name,
    description: [product.short_description, product.description].filter((part) => typeof part === 'string').join(' '),
    permalink: product.permalink,
    inStock: product.is_in_stock,
    attributes: product.attributes,
    imageUrl: product.images?.[0]?.src,
    variantUnconfirmed: product.type === 'variable' || Boolean(product.variations?.length),
    price: listingPrice(product.prices)
  }));
}

const storefrontQuery = `
  query SearchClothing($term: String!, $country: CountryCode!) @inContext(country: $country) {
    search(query: $term, first: 10, types: [PRODUCT]) {
      nodes {
        ... on Product {
          title
          description
          onlineStoreUrl
          variants(first: 20) {
            nodes {
              id
              availableForSale
              selectedOptions { name value }
              image { url }
              price { amount currencyCode }
            }
          }
        }
      }
    }
  }
`;

async function searchShopify(homepage, address, signal, country, term) {
  const endpoint = new URL('/api/2026-10/graphql.json', homepage);
  const body = JSON.stringify({ query: storefrontQuery, variables: { country, term } });
  const response = await readRetailerJson(endpoint, address, signal, body);
  const products = response?.data?.search?.nodes;
  if (!Array.isArray(products) || response.errors?.length) throw new RetailerReadError('The store did not expose searchable products through its catalog API.');
  return products.filter(Boolean).flatMap((product) => {
    const url = typeof product.onlineStoreUrl === 'string' && URL.parse(product.onlineStoreUrl);
    if (!url) return [];
    return (product.variants?.nodes ?? []).flatMap((variant) => {
      const id = /^gid:\/\/shopify\/ProductVariant\/(\d+)$/.exec(variant.id)?.[1];
      if (!id) return [];
      const link = new URL(url);
      link.searchParams.set('variant', id);
      const { amount, currencyCode } = variant.price ?? {};
      return [{
        title: product.title,
        description: product.description,
        permalink: link.href,
        inStock: variant.availableForSale,
        imageUrl: variant.image?.url,
        attributes: variant.selectedOptions?.map(({ name, value }) => ({ name, terms: [{ name: value }] })),
        price: /^\d+(?:\.\d+)?$/.test(amount) && /^[A-Z]{3}$/.test(currencyCode)
          ? { amount: Number(amount), currency: currencyCode } : null
      }];
    });
  });
}

function assessListing({ title, description, inStock, sizes, colors: listingColors, material, price, variantUnconfirmed }, requirements, currency) {
  const budget = requirements.maxPriceMinor;
  const evidence = [title, typeof description === 'string' ? description.replace(/<[^>]*>/g, ' ') : ''].join('\n');
  const features = (requirements.features ?? []).filter((feature) => hasFeature(evidence, feature));
  const knownColors = listingColors.map((color) => colors.get(color));
  const wantedColor = colors.get(requirements.color) ?? requirements.color;
  const size = normalize(requirements.size ?? '');
  const sizeSystem = /^\d+$/.test(size) ? /^\d+$/ : /^(?:xxs|xs|s|m|l|xl|xxl|xxxl)$/;
  const maximum = price?.startingAt ? price.maxAmount : price?.amount;
  const checks = {
    stock: inStock === false ? false : true,
    ...(size && { size: sizes.includes(size) ? true
      : sizes.length && sizeSystem.test(size) && sizes.every((entry) => sizeSystem.test(entry)) ? false : null }),
    ...(requirements.color && { color: knownColors.includes(wantedColor) || listingColors.includes(wantedColor) ? true
      : knownColors.length && knownColors.every(Boolean) ? false : null }),
    ...(requirements.fabric && { fabric: matchesFabric(material, requirements.fabric) }),
    ...(budget !== undefined && { budget: price?.currency === currency
      ? (Math.round(price.amount * 100) > budget ? false : Number.isFinite(maximum) && Math.round(maximum * 100) <= budget ? true : null)
      : null }),
    ...((requirements.features?.length ?? 0) > features.length && { details: null }),
    ...(variantUnconfirmed && (size || requirements.color) && { variant: null })
  };
  const conflicts = Object.keys(checks).filter((key) => checks[key] === false);
  const unverified = Object.keys(checks).filter((key) => checks[key] === null);
  return { features, filterStatus: conflicts.length ? 'conflict' : unverified.length ? 'unconfirmed' : 'supported', conflicts, unverified };
}

export function evaluateListing(product, requirements, currency) {
  const { features, filterStatus } = assessListing(product, requirements, currency);
  return { features, filterStatus };
}

function collectListings(products, retailer, destination, currency, requirements) {
  const listings = new Map();
  for (const product of products) {
    if (typeof product.title !== 'string' || !product.title.trim()) continue;
    const url = typeof product.permalink === 'string' && URL.parse(product.permalink);
    if (!url || url.protocol !== 'https:' || url.username || url.password ||
        url.port || retailerDomain(url.hostname) !== retailer.id) continue;
    const { price } = product;
    const sizes = availableTerms(product.attributes, sizeLabel);
    const listingColors = availableTerms(product.attributes, colorLabel);
    const material = product.material || availableTerms(product.attributes, materialLabel).join(', ');
    if (!listings.has(url.href)) {
      listings.set(url.href, {
        title: product.title,
        storeName: retailer.name,
        url: url.href,
        imageUrl: requirements.color && listingColors.length !== 1 ? null : publishedImage(product.imageUrl, url),
        price,
        sizes,
        colors: listingColors,
        material,
        inStock: product.inStock === true ? true : null,
        delivery: checkDelivery(product.deliveryRules, destination),
        indexed: product.indexed === true,
        ...assessListing({ ...product, sizes, colors: listingColors, material }, requirements, currency)
      });
    }
  }
  return [...listings.values()];
}

const matchingStoreTarget = 5;
const discoveryRounds = 3;
const concurrentStores = 5;

async function searchRetailer(retailer, terms, destination, currency, requirements, feed, feedIssue) {
  const { homepage } = retailer;
  const { country } = destination;
  const baseTerms = retailerTerms(terms, retailer, country);
  const color = colors.get(requirements.color) ?? requirements.color;
  const featureKeywords = (requirements.features ?? []).flatMap(featureTerms);
  const queries = [...new Set([
    ...(color ? colorSearchTerms(color, country).slice(0, 2).map((term) => baseTerms[0] + ' ' + term) : []),
    ...featureKeywords.slice(0, 2).map((feature) => baseTerms[0] + ' ' + feature),
    ...baseTerms
  ])];
  const catalog = async (search) => {
    const address = await retailerAddress(homepage.hostname);
    const signal = AbortSignal.timeout(8_000);
    const primary = await search(address, signal, queries[0]);
    if (collectListings(primary, retailer, destination, currency, requirements)
      .some(({ filterStatus }) => filterStatus === 'supported')) return primary;
    const extra = await Promise.allSettled(queries.slice(1).map((term) => search(address, signal, term)));
    return [...primary, ...extra.flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : [])];
  };
  const attempts = hasStorefrontPages(retailer.id)
    ? [['Storefront pages', () => searchStorefrontPages(retailer.id, country, baseTerms, terms.en, color, featureKeywords)]]
    : [['WooCommerce', () => catalog((address, signal, term) => searchWooCommerce(homepage, address, signal, term))]];
  const authorizedShopifyStores = (process.env.WHEREWEAR_AUTHORIZED_SHOPIFY_DOMAINS ?? '')
    .split(',').map((domain) => domain.trim().toLowerCase());
  attempts.push(
    ['Shopify', authorizedShopifyStores.includes(retailer.id)
      ? () => catalog((address, signal, term) => searchShopify(homepage, address, signal, country, term))
      : null, 'Shopify access is not configured for this domain.'],
    ['Awin', feed?.length ? () => feed : null, feedIssue ??
      'No product for this search was found in the authorised Awin feeds for this store.']
  );

  return checkCatalogSources(attempts, retailer, destination, currency, requirements);
}

export async function checkCatalogSources(attempts, retailer, destination, currency, requirements) {
  const listings = new Map();
  const issues = [];
  const checks = [];
  let catalogAvailable = false;
  let exactMatchFound = false;
  for (const [name, load, unavailable] of attempts) {
    if (!load || exactMatchFound) {
      checks.push({ source: name, status: 'skipped', reason: exactMatchFound
        ? 'An earlier source returned an exact match.' : unavailable });
      continue;
    }
    try {
      const products = await load();
      const items = collectListings(products, retailer, destination, currency, requirements);
      catalogAvailable = true;
      exactMatchFound = items.some(({ filterStatus }) => filterStatus === 'supported');
      for (const item of items) {
        if (!listings.has(item.url) || item.filterStatus === 'supported') listings.set(item.url, item);
      }
      const missing = [...new Set(items.flatMap(({ unverified }) => unverified))];
      const conflicts = [...new Set(items.flatMap(({ conflicts }) => conflicts))];
      checks.push({
        source: name, status: exactMatchFound ? 'matched' : items.length ? 'no-exact-match' : 'empty',
        listings: items.length, missing, conflicts
      });
    } catch (error) {
      const reason = error instanceof RetailerReadError ? error.message : 'Could not read product data.';
      issues.push(name + ': ' + reason);
      checks.push({ source: name, status: 'error', reason });
    }
  }
  return { catalogAvailable, issue: issues.join(' ') || null, checks, listings: [...listings.values()] };
}

export async function searchLiveRetailers({
  query, country, currency, requirements, preferences, favoriteWebsites, city, postalCode, reviewed
}, { discover = suggestRetailers, search = searchRetailer, readFeeds = readAwinListings, searchIndex = findIndexedProducts } = {}) {
  const terms = keywords(query, preferences);
  const reviewedRequirements = reviewed ? requirements : { ...requirements, features: searchFeatures(query, requirements.features) };
  const destination = { country, city, postalCode };
  const localized = retailerTerms(terms, { id: '' }, country);
  const indexedQuery = [...new Set([
    localized[0] || terms.en,
    colorSearchTerms(colors.get(requirements.color) ?? requirements.color, country)[0],
    requirements.size && (country === 'UA' ? 'розмір ' : 'size ') + requirements.size,
    requirements.maxPriceMinor !== undefined && (country === 'UA' ? 'до ' : 'under ') + requirements.maxPriceMinor / 100 + ' ' + currency,
    ...(requirements.features ?? [])
  ].filter(Boolean))].join(' ');
  const [feedResult, indexed] = await Promise.all([
    readFeeds(terms.pattern, [terms.en, ...terms.uk]).then((products) => ({ products })).catch(() => ({
      products: new Map(), issue: 'The local Awin feeds could not be read.'
    })),
    searchIndex(indexedQuery, country, currency).catch(() => [])
  ]);
  const feed = feedResult.products;
  const feedIssue = feedResult.issue ?? (!feed.size && !process.env.AWIN_FEED_DIRECTORY
    ? 'No authorised Awin feed directory is configured.' : null);
  const candidates = uniqueRetailers([
    ...favoriteWebsites.map((website) => ({ website })),
    ...[...feed.values()].map(([product]) => ({ website: product.website }))
  ]);
  const checked = new Map();
  let rounds = 0;
  let discoveryUnavailable = false;
  let matchingStores = 0;

  while (matchingStores < matchingStoreTarget) {
    if (!candidates.length) {
      if (rounds >= (indexed.length ? 1 : discoveryRounds)) break;
      rounds++;
      const next = await discover(country, terms.en, [...checked.keys()]).catch(() => {
        discoveryUnavailable = true;
        return [];
      });
      candidates.push(...next.filter(({ id }) => !checked.has(id)));
      if (discoveryUnavailable) break;
      if (!candidates.length) continue;
    }
    const batch = candidates.splice(0, Math.min(concurrentStores, matchingStoreTarget - matchingStores));
    const outcomes = await Promise.all(batch.map(async (retailer) => ({
      retailer,
      ...await search(retailer, terms, destination, currency, reviewedRequirements, feed.get(retailer.id), feedIssue)
    })));
    for (const result of outcomes) {
      checked.set(result.retailer.id, result);
      if (result.listings.some(({ filterStatus }) => filterStatus === 'supported')) matchingStores++;
    }
  }

  const outcomes = [...checked.values()];
  const listings = outcomes.flatMap((outcome) => outcome.listings);
  const perStore = outcomes.map(({ listings }) => listings.filter(({ filterStatus }) => filterStatus === 'supported'));
  const discovery = [...perStore.map((items) => items[0]).filter(Boolean), ...perStore.flatMap((items) => items.slice(1))];
  const seen = new Set(listings.map(({ url }) => url));
  const indexedItems = indexed.flatMap(({ retailer, product }) =>
    collectListings([product], retailer, destination, currency, reviewedRequirements));
  const alternatives = [...listings, ...indexedItems.filter((item) => !seen.has(item.url))]
    .filter((item) => item.filterStatus !== 'supported' || item.indexed)
    .filter((item) => !item.conflicts?.some((key) => key === 'stock' || key === 'color') &&
      (!terms.pattern || terms.pattern.test(item.title) ||
        localized.some((term) => item.title.toLowerCase().includes(term.toLowerCase()))))
    .sort((a, b) => (a.conflicts?.length ?? 0) - (b.conflicts?.length ?? 0) ||
      Number(a.indexed) - Number(b.indexed) || (a.unverified?.length ?? 0) - (b.unverified?.length ?? 0));
  const uniqueAlternatives = [...new Map(alternatives.map((item) => [item.url, item])).values()];
  return {
    mode: 'live',
    source: favoriteWebsites.length ? 'favorites' : 'suggested',
    discovery: discovery.slice(0, 20),
    alternatives: uniqueAlternatives.slice(0, 12),
    matchingStores,
    matchingStoreTarget,
    discoveryUnavailable,
    listingsChecked: listings.length,
    unconfirmedCount: listings.filter(({ filterStatus }) => filterStatus === 'unconfirmed').length,
    catalogsChecked: outcomes.filter(({ catalogAvailable }) => catalogAvailable).length,
    retailers: outcomes.map(({ retailer, catalogAvailable, issue, checks, listings: storeListings }) => ({
      id: retailer.id, name: retailer.name, website: retailer.homepage.href, catalogAvailable, issue, checks,
      exactMatches: storeListings.filter(({ filterStatus }) => filterStatus === 'supported').length
    }))
  };
}
