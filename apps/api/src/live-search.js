import { colors, fibers } from '../../../packages/ai/src/catalog-terms.js';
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

const normalize = (value) => value.trim().toLowerCase();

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
    price: listingPrice(product.prices)
  }));
}

const storefrontQuery = `
  query SearchClothing($term: String!, $country: CountryCode!) @inContext(country: $country) {
    search(query: $term, first: 20, types: [PRODUCT]) {
      nodes {
        ... on Product {
          title
          description
          onlineStoreUrl
          availableForSale
          featuredImage { url }
          options { name optionValues { name } }
          priceRange {
            minVariantPrice { amount currencyCode }
            maxVariantPrice { amount }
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
  return products.filter(Boolean).map((product) => {
    const { minVariantPrice, maxVariantPrice } = product.priceRange ?? {};
    const currency = minVariantPrice?.currencyCode;
    const amount = /^\d+(?:\.\d+)?$/.test(minVariantPrice?.amount) ? Number(minVariantPrice.amount) : NaN;
    const maxAmount = Number(maxVariantPrice?.amount);
    const price = Number.isFinite(amount) && /^[A-Z]{3}$/.test(currency)
      ? { amount, currency, startingAt: maxAmount > amount, maxAmount }
      : null;
    return {
      title: product.title,
      description: product.description,
      permalink: product.onlineStoreUrl,
      inStock: product.availableForSale,
      imageUrl: product.featuredImage?.url,
      attributes: product.options?.map(({ name, optionValues }) => ({ name, terms: optionValues })),
      price
    };
  });
}

export function evaluateListing({ title, description, inStock, sizes, colors: listingColors, material, price }, requirements, currency) {
  const budget = requirements.maxPriceMinor;
  const evidence = [title, typeof description === 'string' ? description.replace(/<[^>]*>/g, ' ') : ''].join('\n');
  const features = (requirements.features ?? []).filter((feature) => hasFeature(evidence, feature));
  const knownColors = listingColors.map((color) => colors.get(color));
  const wantedColor = colors.get(requirements.color) ?? requirements.color;
  const sizeSystem = /^\d+$/.test(requirements.size) ? /^\d+$/ : /^(?:xxs|xs|s|m|l|xl|xxl|xxxl)$/;
  const size = normalize(requirements.size ?? '');
  const maximum = price?.startingAt ? price.maxAmount : price?.amount;
  const checks = [
    inStock === false ? false : true,
    ...(size ? [sizes.includes(size) ? true : sizes.length && sizeSystem.test(size) && sizes.every((entry) => sizeSystem.test(entry))
      ? false : null] : []),
    ...(requirements.color ? [knownColors.includes(wantedColor) || listingColors.includes(wantedColor) ? true
      : knownColors.length && knownColors.every(Boolean) ? false : null] : []),
    ...(requirements.fabric ? [matchesFabric(material, requirements.fabric)] : []),
    ...(budget !== undefined ? [price?.currency === currency
      ? (Math.round(price.amount * 100) > budget ? false : Number.isFinite(maximum) && Math.round(maximum * 100) <= budget ? true : null)
      : null] : []),
    ...((requirements.features?.length ?? 0) > features.length ? [null] : [])
  ];
  return { features, filterStatus: checks.includes(false) ? 'conflict' : checks.includes(null) ? 'unconfirmed' : 'supported' };
}

function collectListings(products, retailer, country, currency, requirements) {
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
        imageUrl: publishedImage(product.imageUrl, url),
        price,
        sizes,
        colors: listingColors,
        material,
        inStock: product.inStock === true ? true : null,
        deliveryCountry: product.shippingCountries?.includes(country) ? country : null,
        ...evaluateListing({ ...product, sizes, colors: listingColors, material }, requirements, currency)
      });
    }
  }
  return [...listings.values()];
}

async function searchRetailer(retailer, terms, country, currency, requirements) {
  const { homepage } = retailer;
  const baseTerms = retailerTerms(terms, retailer, country);
  const featureKeywords = (requirements.features ?? []).flatMap(featureTerms);
  if (hasStorefrontPages(retailer.id)) {
    const products = await searchStorefrontPages(retailer.id, country, baseTerms, terms.en, requirements.color, featureKeywords);
    return collectListings(products, retailer, country, currency, requirements);
  }
  const address = await retailerAddress(homepage.hostname);
  const [term, ...aliases] = [...new Set([
    ...featureKeywords.slice(0, 3).map((feature) => baseTerms[0] + ' ' + feature),
    ...baseTerms,
  ])];
  const signal = AbortSignal.timeout(8_000);
  let search = (keyword) => searchWooCommerce(homepage, address, signal, keyword);
  const primary = await search(term).catch((wooError) => {
    if (signal.aborted) throw new RetailerReadError('The retailer catalog request timed out.');
    search = (keyword) => searchShopify(homepage, address, signal, country, keyword);
    return search(term).catch((shopifyError) => {
      if (shopifyError.status === 404 && wooError.status === 404) {
        throw new RetailerReadError('The store does not expose either supported public catalog API (HTTP 404).');
      }
      throw shopifyError;
    });
  });
  let listings = collectListings(primary, retailer, country, currency, requirements);
  if (aliases.length && !listings.some(({ filterStatus }) => filterStatus === 'supported')) {
    const extra = await Promise.allSettled(aliases.map(search));
    const products = extra.flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : []);
    listings = collectListings([...primary, ...products], retailer, country, currency, requirements);
  }
  return listings;
}

export async function searchLiveRetailers({ query, country, currency, requirements, preferences, favoriteWebsites }) {
  const terms = keywords(query, preferences);
  const reviewedRequirements = { ...requirements, features: searchFeatures(query, requirements.features) };
  const source = favoriteWebsites.length ? 'favorites' : 'suggested';
  const retailers = source === 'favorites'
    ? uniqueRetailers(favoriteWebsites.map((website) => ({ website })))
    : await suggestRetailers(country).catch(() => []);
  const outcomes = await Promise.allSettled(retailers.map((retailer) =>
    searchRetailer(retailer, terms, country, currency, reviewedRequirements)
  ));
  const listings = outcomes.flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : []);
  const discovery = listings.filter(({ filterStatus }) => filterStatus === 'supported');
  return {
    mode: 'live',
    source,
    discovery: discovery.slice(0, 10),
    listingsChecked: listings.length,
    unconfirmedCount: listings.filter(({ filterStatus }) => filterStatus === 'unconfirmed').length,
    catalogsChecked: outcomes.filter((outcome) => outcome.status === 'fulfilled').length,
    retailers: retailers.map((retailer, index) => {
      const outcome = outcomes[index];
      return {
        id: retailer.id,
        name: retailer.name,
        catalogAvailable: outcome.status === 'fulfilled',
        issue: outcome.reason instanceof RetailerReadError ? outcome.reason.message : null
      };
    })
  };
}
