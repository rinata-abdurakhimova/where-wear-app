import { colors, fibers } from '../../../packages/ai/src/catalog-terms.js';
import { listedMaterial, localizedSearchFiber, normalizeCatalogSize } from './catalog-criteria.js';
import { catalogRetailers, defaultCatalogRetailers } from './catalog-retailers.js';
import { interpretCatalogText } from './interpret-catalog.js';
import { garmentTerms, pieceTerms } from '../../../packages/ai/src/garment-terms.js';
import { listingStyleTags, listingTraits } from '../../../packages/ai/src/wardrobe.js';
import { catalogProductFacts, enrichProductPages, indexedProductDetails } from './indexed-product-details.js';
import { audienceKeyword, listingAudience } from './listing-audience.js';
import { denimCuts, featureStatus, featureTerms, refinementFeatureStatus, searchFeatures, sleeveLengths } from './listing-features.js';
import { appearanceKeyword, appearanceMatch, indexedGarmentMatches } from './listing-relevance.js';
import { readWooProducts, wooPrice } from './retailer-product.js';
import { liveResultLimit } from './validation.js';
import { readRetailerJson, retailerAddress, retailerDomain, retailerWebsite, RetailerReadError, suggestRetailers, uniqueRetailers } from './retailer-source.js';

function keywords(query, preferences, selectedGarment) {
  const description = query || preferences.join(' ');
  const garment = selectedGarment ? pieceTerms.find(({ en }) => en === selectedGarment)
    : garmentTerms.find(({ pattern }) => pattern.test(description));
  if (garment) return garment;
  const phrase = description.trim().slice(0, 120);
  return phrase ? { en: phrase, uk: [phrase] } : { en: 'clothing', uk: ['одяг'], allGarments: true };
}

function styleEvidence(title, description) {
  const styleTags = listingStyleTags(title, description);
  return styleTags.length ? { styleTags } : {};
}

const localizedTerms = {
  DE: { sweater: 'Pullover', cardigan: 'Strickjacke', hoodie: 'Kapuzenpullover', 't-shirt': 'T-Shirt',
    shirt: 'Hemd', blouse: 'Bluse', dress: 'Kleid', skirt: 'Rock', trousers: 'Hose', jacket: 'Jacke', coat: 'Mantel' },
  PL: { sweater: 'sweter', cardigan: 'kardigan', hoodie: 'bluza z kapturem', 't-shirt': 'koszulka',
    shirt: 'koszula', blouse: 'bluzka', dress: 'sukienka', skirt: 'spódnica', trousers: 'spodnie', jacket: 'kurtka', coat: 'płaszcz' }
};

const ukrainianColors = {
  red: 'червоні', burgundy: 'бордові', cream: 'кремові', navy: 'темно-сині', blue: 'сині',
  grey: 'сірі', black: 'чорні', white: 'білі', beige: 'бежеві', green: 'зелені',
  brown: 'коричневі', pink: 'рожеві', yellow: 'жовті', orange: 'помаранчеві', purple: 'фіолетові'
};
const pluralGarments = new Set(['jeans', 'trousers', 'shorts', 'sneakers', 'boots', 'sandals', 'shoes', 'jewelry', 'earrings',
  'gloves', 'sunglasses', 'tights']);
const feminineGarments = new Set(['t-shirt', 'shirt', 'blouse', 'dress', 'skirt', 'jacket', 'bag', 'hat']);

const garmentGender = (garment) => pluralGarments.has(garment) ? 'plural' : feminineGarments.has(garment) ? 'feminine'
  : garment === 'coat' ? 'neuter' : 'masculine';

function ukrainianColor(color, garment) {
  if (!Object.hasOwn(ukrainianColors, color)) return color;
  const plural = ukrainianColors[color];
  if (pluralGarments.has(garment)) return plural;
  const soft = color === 'blue' || color === 'navy';
  const ending = feminineGarments.has(garment) ? (soft ? 'я' : 'а') : garment === 'coat' ? (soft ? 'є' : 'е') : (soft ? 'ій' : 'ий');
  return plural.slice(0, -1) + ending;
}

function retailerTerms(terms, retailer, country) {
  const region = /\.(ua|de|pl|uk|us)$/.exec(retailer.id)?.[1]?.toUpperCase() ?? country;
  if (region === 'UA') return [...new Set([...terms.uk, terms.en])];
  const translations = localizedTerms[region];
  const localized = translations && Object.hasOwn(translations, terms.en) ? translations[terms.en] : null;
  return [...new Set([localized, terms.en].filter(Boolean))];
}

const normalize = (value) => value.trim().toLowerCase();
const additionalPageLimit = 2;

function diversifyStores(listings, limit) {
  const positions = new Map();
  return listings.map((listing) => {
    const store = normalize(listing.retailerId ?? listing.storeName).replace(/^www\./, '').replace(/\.(?:com\.ua|ua|com)$/, '');
    const group = JSON.stringify([listing.texture ?? 0, store]);
    const position = positions.get(group) ?? 0;
    positions.set(group, position + 1);
    return { listing, position };
  }).sort((a, b) => (b.listing.texture ?? 0) - (a.listing.texture ?? 0) || a.position - b.position)
    .slice(0, limit)
    .map(({ listing }) => listing);
}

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
  const wanted = fibers.get(requirement.fiber) ?? requirement.fiber;
  const named = fibers.get(material.trim().toLowerCase().replace(/\s*\(percentage unlisted\)$/i, ''));
  if (requirement.minPercent === 100 && named && named !== 'denim' && named !== wanted) return false;
  const composition = material.toLowerCase().split(/[,;]+/).map((part) => {
    const match = /^\s*(\d+(?:\.\d+)?)\s*%\s+(.+?)\s*$/.exec(part);
    if (match) return { percent: Number(match[1]), fiber: fibers.get(match[2]) };
    const reversed = /^\s*(.+?)\s+(\d+(?:\.\d+)?)\s*%\s*$/.exec(part);
    return reversed ? { percent: Number(reversed[2]), fiber: fibers.get(reversed[1]) } : null;
  });
  if (composition.some((entry) => !entry?.fiber || entry.percent <= 0) ||
      Math.abs(composition.reduce((sum, entry) => sum + entry.percent, 0) - 100) > 1e-9) return null;
  if (requirement.fiber === 'denim') return null;
  const percent = composition.filter((entry) => entry.fiber === wanted)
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
  return (await readWooProducts(homepage, address, signal, term)).map((product) => ({
    title: product.name,
    description: [product.short_description, product.description].filter((part) => typeof part === 'string').join(' '),
    permalink: product.permalink,
    inStock: product.is_in_stock,
    attributes: product.attributes,
    imageUrl: product.images?.[0]?.src,
    price: wooPrice(product.prices)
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

function evaluateSingleListing({ title, description, audience, inStock, sizes, unavailableSizes = [], colors: listingColors, material, price,
  stale, shipsToMarket, feedOffer }, requirements, currency, { refined = false, branchGarment } = {}) {
  const budget = requirements.maxPriceMinor;
  const evidence = [title, typeof description === 'string' ? description.replace(/<[^>]*>/g, ' ') : ''].join('\n');
  const requestedDetails = (requirements.features ?? []).map((feature) => [feature, (refined || sleeveLengths.includes(feature) ? refinementFeatureStatus : featureStatus)(evidence, feature)]);
  const features = requestedDetails.filter(([, status]) => status === true).map(([feature]) => feature);
  const knownColors = listingColors.map((color) => colors.get(color));
  const wantedColor = colors.get(requirements.color) ?? requirements.color;
  const size = normalizeCatalogSize(requirements.size ?? '').toLowerCase();
  const sizeSystem = /^\d+$/.test(size) ? /^\d+$/ : /^(?:x{0,3}s|m|x{0,4}l)$/;
  const listingSizes = sizes.map((entry) => normalizeCatalogSize(entry).toLowerCase());
  const sizeUnavailable = unavailableSizes.some((entry) => normalizeCatalogSize(entry).toLowerCase() === size);
  const maximum = price?.startingAt ? price.maxAmount : price?.amount;
  const checks = {
    ...(branchGarment && { garment: indexedGarmentMatches(title ?? '',
      pieceTerms.find(({ en }) => en === branchGarment), []) }),
    stock: stale ? null : inStock ?? null,
    delivery: shipsToMarket ?? null,
    size: !size || (sizeUnavailable ? false : listingSizes.includes(size) ? true
      : listingSizes.length && sizeSystem.test(size) && listingSizes.every((entry) => sizeSystem.test(entry)) ? false : null),
    color: !requirements.color || (knownColors.includes(wantedColor) || listingColors.includes(wantedColor) ? true
      : knownColors.length && knownColors.every(Boolean) ? false : null),
    audience: !requirements.audience || (audience ? audience === requirements.audience || (!refined && audience === 'unisex') : null),
    variant: feedOffer && size && requirements.color && (sizes.length > 1 || listingColors.length > 1) ? null : true,
    fabric: !requirements.fabric || matchesFabric(material, requirements.fabric),
    budget: budget === undefined || (price?.currency === currency
      ? (Math.round(price.amount * 100) > budget ? false : Number.isFinite(maximum) && Math.round(maximum * 100) <= budget ? true : null)
      : null),
    features: requestedDetails.some(([, status]) => status === false) ? false : requestedDetails.length === features.length ? true : null
  };
  const unconfirmedFields = Object.keys(checks).filter((field) => checks[field] === null);
  const conflicts = Object.keys(checks).filter((field) => checks[field] === false);
  const filterStatus = conflicts.length ? 'conflict' : unconfirmedFields.length ? 'unconfirmed' : 'supported';
  return { features, filterStatus, ...(conflicts.length && { conflicts }), ...(unconfirmedFields.length && { unconfirmedFields }) };
}

function alternativeRequirements(requirements, { sleeve, ...branch }) {
  const { alternatives, ...shared } = requirements;
  return {
    ...shared,
    ...branch,
    ...(sleeve || branch.features ? { features: [...new Set([...(shared.features ?? []), ...(branch.features ?? []), ...(sleeve ? [sleeve] : [])])] } : {})
  };
}

export function evaluateListing(details, requirements, currency, options) {
  if (!requirements.alternatives?.length) return evaluateSingleListing(details, requirements, currency, options);
  const matches = requirements.alternatives.map((alternative) => {
    const branch = alternativeRequirements(requirements, alternative);
    return { ...evaluateSingleListing(details, branch, currency, { ...options, branchGarment: alternative.garment }), requestedFeatures: branch.features ?? [] };
  });
  const ranked = matches.sort((a, b) => (a.conflicts?.length ?? 0) - (b.conflicts?.length ?? 0) ||
    Number(Boolean(a.unconfirmedFields?.includes('color'))) - Number(Boolean(b.unconfirmedFields?.includes('color'))) ||
    (a.unconfirmedFields?.length ?? 0) - (b.unconfirmedFields?.length ?? 0));
  const best = ranked[0];
  const featureOptions = ranked.filter((match) => !match.conflicts?.some((field) => field !== 'size') &&
    !match.unconfirmedFields?.includes('color') && match.unconfirmedFields?.includes('features'))
    .map(({ requestedFeatures, features }) => requestedFeatures.filter((feature) => !features.includes(feature)));
  return { ...best, ...(featureOptions.length && { featureOptions }) };
}

function matchListing(details, requirements, currency, knownGarment) {
  const { conflicts, ...match } = evaluateListing(details, requirements, currency);
  if (!knownGarment || conflicts?.length !== 1 || match.unconfirmedFields?.includes('color')) return match;
  const [field] = conflicts;
  let similarReason;
  if (field === 'size') {
    const size = normalizeCatalogSize(requirements.size).toLowerCase();
    const unavailable = details.unavailableSizes?.some((entry) => normalizeCatalogSize(entry).toLowerCase() === size);
    similarReason = unavailable ? `Size ${requirements.size} is listed as unavailable.`
      : `The retailer lists other sizes for this product. You asked for ${requirements.size}.`;
  } else if (field === 'budget') {
    similarReason = 'The listed price is above your budget.';
  } else if (field === 'fabric') {
    const { fiber, minPercent } = requirements.fabric;
    const wanted = fibers.get(fiber) ?? fiber;
    const component = listedMaterial('', details.material ?? '').split(', ').find((part) => part.endsWith(' ' + wanted));
    const percent = component && Number(component.split('%')[0]);
    if (percent > 0 && percent < minPercent) similarReason = `Contains ${percent}% ${fiber}. Your minimum is ${minPercent}%.`;
  }
  return similarReason ? { ...match, filterStatus: 'similar', similarReason } : match;
}

const needsRequestedDetails = ({ unconfirmedFields }) => unconfirmedFields?.includes('features');
const isPossibleMatch = ({ unconfirmedFields, incompleteDetails }) =>
  !incompleteDetails && !unconfirmedFields?.some((field) => field === 'features' || field === 'color');
const listingDetailCount = (listing) => listing.indexedSource
  ? [listing.sizes.length, listing.colors.length, listing.material, listing.price].filter(Boolean).length
  : 4;

function collectListings(products, retailer, terms, country, currency, requirements) {
  const listings = new Map();
  const aliases = retailerTerms(terms, retailer, country);
  for (const product of products) {
    if (typeof product.title !== 'string' || !product.title.trim() ||
        !indexedGarmentMatches(product.title, terms, aliases)) continue;
    const url = typeof product.permalink === 'string' && URL.parse(product.permalink);
    if (!url || url.protocol !== 'https:' || url.username || url.password ||
        url.port || retailerDomain(url.hostname) !== retailer.id) continue;
    const { price } = product;
    const facts = catalogProductFacts(product);
    const sizes = facts.sizes.length ? facts.sizes : availableTerms(product.attributes, sizeLabel);
    const listingColors = facts.colors.length ? facts.colors : availableTerms(product.attributes, colorLabel);
    const material = product.material || facts.material || availableTerms(product.attributes, materialLabel).join(', ');
    const audience = listingAudience(...availableTerms(product.attributes, /^(?:gender|audience|стать|geschlecht|płeć)$/),
      product.title, url.pathname.replace(/[-/_]/g, ' '), product.description);
    if (!listings.has(url.href)) {
      listings.set(url.href, {
        title: product.title,
        retailerId: retailer.id,
        storeName: retailer.name,
        url: url.href,
        imageUrl: publishedImage(product.imageUrl, url),
        price,
        sizes,
        colors: listingColors,
        ...styleEvidence(product.title, facts.description),
        material, audience,
        inStock: product.inStock === true ? true : null,
        deliveryCountry: product.shippingCountries?.includes(country) ? country : null,
        ...matchListing({ ...product, description: facts.description, sizes, colors: listingColors, material, audience,
          shipsToMarket: product.shippingCountries?.includes(country) }, requirements, currency, Boolean(terms.pattern))
      });
    }
  }
  return [...listings.values()];
}

function collectFeedListings(products, retailer, terms, country, currency, requirements) {
  const rank = (listing) => {
    if (listing.filterStatus === 'supported') return 0;
    if (listing.filterStatus === 'unconfirmed') return isPossibleMatch(listing) ? 1 : 2;
    return listing.filterStatus === 'similar' ? 3 : 4;
  };
  const listings = new Map();
  const localTerms = retailerTerms(terms, retailer, country).map(normalize);
  for (const product of products) {
    const searchable = normalize([product.title, product.category].join(' '));
    if (!terms.allGarments && !terms.pattern?.test(searchable) && !localTerms.some((term) => searchable.includes(term))) continue;

    const sizes = [...new Set(product.sizes.map(normalize))];
    const listingColors = [...new Set(product.colors.map(normalize))];
    const price = product.stale ? null : product.price;
    const inStock = product.stale ? null : product.inStock;
    const audience = listingAudience(product.audience, product.category, product.title, product.description);
    const match = matchListing({ ...product, price, inStock, sizes, colors: listingColors, audience, feedOffer: true },
      requirements, currency, Boolean(terms.pattern));
    const id = JSON.stringify([retailer.id, product.seller, product.productId]);
    const listing = {
      id, productId: product.productId, variantId: product.variantId, seller: product.seller, affiliate: product.affiliate,
      title: product.title, retailerId: retailer.id, storeName: retailer.name, url: product.permalink, imageUrl: product.imageUrl,
      price, inStock, sizes: product.sizes, colors: product.colors, material: product.material, audience,
      ...styleEvidence(product.title, product.description),
      deliveryCountry: product.shipsToMarket === true ? country : null, checkedAt: product.checkedAt,
      ...(typeof product.shipsToMarket === 'boolean' && { delivery: {
        status: product.shipsToMarket ? 'confirmed' : 'unavailable', scope: 'feed', sourceUrl: product.permalink
      } }),
      stale: product.stale, ...match
    };
    const previous = listings.get(id);
    if (!previous || rank(listing) < rank(previous) ||
        (rank(listing) === rank(previous) && listing.checkedAt > previous.checkedAt)) listings.set(id, listing);
  }
  return [...listings.values()];
}

async function searchRetailer(retailer, terms, country, currency, requirements) {
  const { homepage } = retailer;
  const baseTerms = retailerTerms(terms, retailer, country);
  const featureKeywords = (requirements.features ?? []).flatMap(featureTerms);
  const address = await retailerAddress(homepage.hostname);
  const [term, ...aliases] = [...new Set([
    ...(requirements.audience ? [baseTerms[0] + ' ' + audienceKeyword(requirements.audience, country)] : []),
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
  let listings = collectListings(primary, retailer, terms, country, currency, requirements);
  if (aliases.length && !listings.some((listing) => listing.filterStatus !== 'conflict' && listing.filterStatus !== 'similar' &&
      isPossibleMatch(listing))) {
    const extra = await Promise.allSettled(aliases.map(search));
    const products = extra.flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : []);
    listings = collectListings([...primary, ...products], retailer, terms, country, currency, requirements);
  }
  return listings;
}

function collectIndexedListings(products, terms, country, currency, requirements, refined, referenceCuts = []) {
  return products.flatMap((product) => {
    const aliases = retailerTerms(terms, { id: product.retailerId }, country);
    const title = product.pageDetails?.title || product.title;
    const sleevelessTop = ['t-shirt', 'shirt', 'blouse', 'top'].includes(terms.en) &&
      (requirements.features?.includes('sleeveless') || requirements.alternatives?.some(({ sleeve }) => sleeve === 'sleeveless')) && /(?:^|[^\p{L}])(?:tank[ -]top|майк[аиу]|топ|футболк\p{L}*|t[ -]?shirt|блуз\p{L}*)(?!\p{L})/iu.test(title);
    if (!sleevelessTop && !indexedGarmentMatches(title, terms, aliases)) return [];
    const { sizes, unavailableSizes, colors: listingColors, material, description, audience, price, imageUrls, inStock, delivery } =
      indexedProductDetails(product);
    const texture = appearanceMatch(requirements.appearance, title, description);
    if (texture < 0) return [];
    const photos = imageUrls.filter(retailerWebsite).map((image) => publishedImage(image, product.url)).filter(Boolean);
    const productCuts = listingStyleTags(title).filter((tag) => denimCuts.has(tag));
    const loose = ['baggy', 'wide leg', 'relaxed fit'];
    const acceptableCuts = referenceCuts.some((cut) => loose.includes(cut)) ? [...new Set([...referenceCuts, ...loose])] : referenceCuts;
    if (acceptableCuts.length && productCuts.length && !productCuts.some((cut) => acceptableCuts.includes(cut))) return [];
    const details = { ...product, sizes, unavailableSizes, colors: listingColors, material, description, audience, price, inStock,
      shipsToMarket: delivery?.status === 'confirmed' ? true : delivery?.status === 'unavailable' ? false : null, feedOffer: true };
    const match = refined
      ? evaluateListing(details, requirements, currency, { refined })
      : matchListing(details, requirements, currency, Boolean(terms.pattern));
    if (refined) {
      const { conflicts = [], unconfirmedFields = [] } = match;
      if (conflicts.some((field) => field !== 'size' || requirements.alternatives?.some((option) => option.size)) ||
          unconfirmedFields.some((field) => field === 'audience' || field === 'color')) return [];
      if (conflicts.includes('size')) {
        match.filterStatus = 'unconfirmed';
        match.unconfirmedFields ??= [];
        match.similarReason = `Requested size ${requirements.size} is unavailable or not listed. See sizes below.`;
      }
    }
    if (acceptableCuts.length && !productCuts.length && match.filterStatus !== 'conflict') {
      match.unconfirmedFields = [...new Set([...(match.unconfirmedFields ?? []), 'referenceCut'])];
      match.filterStatus = 'unconfirmed';
    }
    if (match.filterStatus === 'conflict') return [];
    const { incompleteDetails } = product;
    if (incompleteDetails) {
      match.unconfirmedFields = [...(match.unconfirmedFields ?? []), 'photo', ...(!price ? ['price'] : [])];
      if (match.filterStatus === 'supported') match.filterStatus = 'unconfirmed';
    }
    return [{
      title: product.title, storeName: product.storeName, retailerId: product.retailerId, url: product.url,
      imageUrl: photos[0] ?? null, imageUrls: photos.slice(0, 4),
      price, sizes, colors: listingColors, material, audience, inStock, indexedSource: product.indexedSource,
      ...styleEvidence(product.title, details.description),
      googleShopping: product.googleShopping, stockSource: product.stockSource, texture,
      ...(product.retailerUrl && { retailerUrl: product.retailerUrl }),
      ...(product.merchant && { shippingMerchant: product.merchant }),
      ...(delivery && { delivery }), deliveryCountry: delivery?.status === 'confirmed' ? country : null,
      ...(incompleteDetails && { incompleteDetails }), ...match
    }];
  });
}

function describePublicSearch(query, terms, preferences, country, currency, parsed, effective) {
  const replaced = Object.keys(parsed).some((field) => JSON.stringify(parsed[field]) !== JSON.stringify(effective[field]));
  const { size, color, maxPriceMinor, fabric, audience, appearance, features = [] } = effective;
  const audienceTerm = audienceKeyword(audience, country);
  const garment = country === 'UA' ? terms.uk[0] : terms.en;
  if (!query && effective.garment) return broaderPublicSearch(terms, country, effective, garment);
  const typedGarment = effective.garment && garmentTerms.find(({ pattern }) => pattern.test(query));
  if (query && !replaced && (!typedGarment || typedGarment.en === effective.garment)) {
    return [query, !typedGarment && effective.garment && garment, audience !== parsed.audience && audienceTerm,
      color !== parsed.color && color, appearanceKeyword(appearance, country)].filter(Boolean).join(' ');
  }
  return [query || effective.garment ? garment : preferences.join(' ') || garment, audienceTerm, color, appearanceKeyword(appearance, country),
    size && `size ${size}`, maxPriceMinor !== undefined && `up to ${maxPriceMinor / 100} ${currency}`,
    fabric && `${fabric.minPercent}% ${fabric.fiber}`, ...features].filter(Boolean).join(' ');
}

function broaderPublicSearch(terms, country, requirements, original, { useFallbackTerms = false } = {}) {
  if (!terms.pattern && !useFallbackTerms) return original;
  const { color, audience, appearance, features = [] } = requirements;
  const garment = retailerTerms(terms, { id: '' }, country)[0];
  const localizedColor = country === 'UA' ? ukrainianColor(color, terms.en) : color;
  return [audienceKeyword(audience, country, garmentGender(terms.en)), localizedColor, garment, appearanceKeyword(appearance, country), ...features.map((feature) => country === 'UA'
    ? ({ sleeveless: 'без рукавів', 'short sleeves': 'короткий рукав', 'long sleeves': 'довгий рукав' })[feature] ?? feature : feature)].filter(Boolean).join(' ');
}

export function pieceSearchText(name, country, requirements, details = []) {
  const terms = keywords(name, [], requirements.garment);
  const named = [audienceKeyword(requirements.audience, country), requirements.color, name].filter(Boolean).join(' ');
  return [broaderPublicSearch(terms, country, requirements, named), ...details].join(' ');
}

const indexedUrl = (product) => product.retailerUrl ?? product.url;

function mergePageProduct(previous, product) {
  const link = previous.googleShopping && !product.googleShopping ? product : previous;
  const details = Object.fromEntries(Object.entries(product.pageDetails ?? {})
    .filter(([, value]) => value != null && value !== '' && (!Array.isArray(value) || value.length)));
  return {
    ...previous, url: link.url, googleShopping: link.googleShopping, retailerUrl: link.retailerUrl,
    shoppingKey: previous.shoppingKey ?? product.shoppingKey,
    incompleteDetails: Boolean(previous.incompleteDetails && product.incompleteDetails),
    price: product.price ?? previous.price, imageUrl: previous.imageUrl ?? product.imageUrl,
    description: [...new Set([previous.description, product.description].filter(Boolean))].join('\n'),
    indexedSource: previous.indexedSource === 'shopping' ? 'shopping' : product.indexedSource ?? previous.indexedSource,
    verifiedStock: product.verifiedStock ?? previous.verifiedStock, stockSource: product.stockSource ?? previous.stockSource,
    pageDetails: { ...previous.pageDetails, ...details }
  };
}

export async function searchLiveRetailers({
  query, country, currency, requirements, preferences, favoriteWebsites, queryReviewed = false, refined = false, targetCount,
  searchText, alternateSearchTexts = [], fallbackSearchText, keepSimilar = false, referenceCuts = [], preferredColor
},
  { loadFeedCatalogs = () => new Map(), useGeminiSuggestions = false, searchPublicWeb, readProductPage, verifyRefinementPhotos, minimumMatches = 1 } = {}) {
  const typed = interpretCatalogText(query, currency);
  const inferred = !refined && !queryReviewed && !useGeminiSuggestions ? typed.requirements : {};
  const reviewedRequirements = { ...inferred, ...requirements };
  const terms = reviewedRequirements.alternatives?.some(({ garment }) => garment)
    ? { en: 'clothing', uk: ['одяг'], allGarments: true }
    : keywords(query, preferences, reviewedRequirements.garment);
  if (reviewedRequirements.size) reviewedRequirements.size = normalizeCatalogSize(reviewedRequirements.size);
  if (!refined && !queryReviewed && (useGeminiSuggestions || requirements.features?.length)) {
    reviewedRequirements.features = searchFeatures(query, requirements.features);
  }
  const source = favoriteWebsites.length ? 'favorites' : 'suggested';
  const catalogs = refined ? new Map() : await loadFeedCatalogs(country);
  const suggested = source === 'suggested' && useGeminiSuggestions && !refined ? await suggestRetailers(country).catch(() => []) : [];
  const retailers = source === 'favorites' ? uniqueRetailers(favoriteWebsites.map((website) => ({ website })))
    : suggested.length ? suggested : defaultCatalogRetailers(country, catalogs);
  const allowsSleeveless = reviewedRequirements.features?.includes('sleeveless') ||
    reviewedRequirements.alternatives?.some(({ sleeve }) => sleeve === 'sleeveless');
  const sleeveTopSearch = allowsSleeveless &&
    (['t-shirt', 'shirt', 'blouse', 'top'].includes(terms.en) || !terms.pattern);
  const publicQuery = searchText ?? (refined ? query
    : describePublicSearch(query, terms, preferences, country, currency, typed.requirements, reviewedRequirements));
  const onlySelected = source === 'favorites';
  const searchIndex = (query, targetSelected = false, nextPage, filters = reviewedRequirements) => searchPublicWeb({
    query, country, retailers, onlySelected, targetSelected, requirements: filters, currency, nextPage
  }).catch(() => ({ checked: false, products: [] }));
  const publicSearch = searchPublicWeb && searchIndex(publicQuery);
  const storedSearch = Promise.all(retailers.map(async (retailer) => {
    const managed = catalogRetailers.get(retailer.id);
    if (refined) return { listings: [], id: retailer.id, name: managed?.name ?? retailer.name, catalogAvailable: false };
    if (managed && !managed.publicCatalog) {
      const catalog = catalogs.get(retailer.id);
      const namedRetailer = { ...retailer, name: managed.name };
      const listings = catalog ? collectFeedListings(catalog.products, namedRetailer, terms, country, currency, reviewedRequirements) : [];
      const search = new URL('https://www.google.com/search');
      search.searchParams.set('q', `${publicQuery} site:${managed.host}`);
      return {
        listings, id: retailer.id, name: managed.name, catalogAvailable: catalog?.available ?? false,
        issue: catalog?.issues.join(' ') || (!catalog?.available ? 'Product data unavailable for this destination.' : null),
        ...(!listings.some(({ filterStatus }) => filterStatus === 'supported') && { searchUrl: search.href })
      };
    }
    try {
      const namedRetailer = { ...retailer, name: managed?.name ?? retailer.name };
      const listings = await searchRetailer(namedRetailer, terms, country, currency, reviewedRequirements);
      return { listings, id: retailer.id, name: namedRetailer.name, catalogAvailable: true, issue: null };
    } catch (error) {
      return { listings: [], id: retailer.id, name: retailer.name, catalogAvailable: false,
        issue: error instanceof RetailerReadError ? error.message : null };
    }
  })).then(async (outcomes) => {
    const candidates = outcomes.flatMap(({ listings }) => listings)
      .filter(({ deliveryCountry, delivery, affiliate, filterStatus }) => !deliveryCountry && !delivery && !affiliate && filterStatus !== 'conflict')
      .slice(0, 6);
    const pages = candidates.map(({ url }) => ({ url }));
    await enrichProductPages(pages, readProductPage, country);
    for (const [index, { pageDetails }] of pages.entries()) {
      const delivery = pageDetails?.delivery;
      if (!delivery) continue;
      const listing = candidates[index];
      listing.delivery = delivery;
      if (delivery.status === 'confirmed') {
        listing.deliveryCountry = country;
        const remaining = listing.unconfirmedFields?.filter((field) => field !== 'delivery') ?? [];
        if (remaining.length) listing.unconfirmedFields = remaining;
        else {
          delete listing.unconfirmedFields;
          if (listing.filterStatus === 'unconfirmed') listing.filterStatus = 'supported';
        }
      }
      if (delivery.status === 'unavailable') listing.filterStatus = 'conflict';
    }
    return outcomes;
  });
  const [outcomes, indexed] = await Promise.all([storedSearch, publicSearch]);
  const listings = outcomes.flatMap(({ listings }) => listings);
  const documentedUrls = new Set(listings.map(({ url }) => url));
  const unavailable = new Set();
  const allIndexed = new Map();
  const pages = [];
  const continuations = [];
  function addIndexPage(result, query, targetSelected) {
    if (!result) return;
    pages.push(result);
    if (result.nextPage) continuations.push({ query, targetSelected, nextPage: result.nextPage });
    for (const key of result.unavailableShopping ?? []) unavailable.add(key);
    for (const product of result.products ?? []) {
      const url = product && indexedUrl(product);
      if (typeof product?.title !== 'string' || typeof url !== 'string' || !URL.canParse(url) ||
          typeof product.url !== 'string' || !URL.canParse(product.url)) continue;
      if (product.pageDetails?.inStock === false || product.indexedStock === false) {
        unavailable.add(url);
        if (product.shoppingKey) unavailable.add(product.shoppingKey);
      }
      const matches = [...allIndexed].filter(([, previous]) => indexedUrl(previous) === url ||
        (product.shoppingKey && product.shoppingKey === previous.shoppingKey));
      const [first, ...duplicates] = matches;
      for (const [key] of duplicates) allIndexed.delete(key);
      const merged = matches.reduceRight((incoming, [, previous]) => mergePageProduct(previous, incoming), product);
      allIndexed.set(first?.[0] ?? url, merged);
    }
  }
  addIndexPage(indexed, publicQuery, false);
  const collect = () => {
    const available = [...allIndexed.values()].filter((product) =>
      !unavailable.has(indexedUrl(product)) && !unavailable.has(product.shoppingKey));
    const listingTerms = sleeveTopSearch && !terms.pattern ? garmentTerms.find(({ en }) => en === 'top') : terms;
    return collectIndexedListings(available, listingTerms, country, currency, reviewedRequirements, refined, referenceCuts);
  };
  const countMatches = () => new Set([...listings, ...collect().filter(({ url }) => !documentedUrls.has(url))]
    .filter((listing) => ['supported', 'unconfirmed'].includes(listing.filterStatus) && isPossibleMatch(listing)).map(({ url }) => url)).size;
  const sleeveQuery = sleeveTopSearch && [
    audienceKeyword(reviewedRequirements.audience, country),
    country === 'UA' ? ukrainianColor(reviewedRequirements.color, 'top') : reviewedRequirements.color,
    ({ UA: 'топ без рукавів', DE: 'ärmelloses Top', PL: 'top bez rękawów' })[country] ?? 'sleeveless tank top',
    ...(reviewedRequirements.features ?? []).filter((feature) => feature !== 'sleeveless'),
  ].filter(Boolean).join(' ');
  const broaderQuery = fallbackSearchText ?? ((refined && sleeveQuery) || broaderPublicSearch(terms, country, reviewedRequirements, publicQuery));
  const targetSelected = onlySelected && retailers.length > 1;
  const target = targetCount ?? minimumMatches;
  const buyTerm = { UA: 'купити', DE: 'kaufen', PL: 'kup' }[country] ?? 'buy';
  const sameQuery = broaderQuery.toLowerCase() === publicQuery.toLowerCase();
  const fabric = reviewedRequirements.fabric;
  const fiberQuery = !refined && fabric && terms.pattern && minimumMatches > 1
    ? [broaderQuery, `${fabric.minPercent}%`, localizedSearchFiber(fabric.fiber, country)].join(' ') : null;
  const alternateQuery = fiberQuery && fiberQuery.toLowerCase() !== publicQuery.toLowerCase() ? fiberQuery
    : minimumMatches > 1 && sameQuery && !targetSelected ? `${broaderQuery} ${buyTerm}` : broaderQuery;
  const canExpandIndex = indexed && !indexed.creditsExhausted && !indexed.retailerFallback;
  if (canExpandIndex && alternateSearchTexts.length && (!refined || !reviewedRequirements.alternatives?.length)) {
    const queries = [...new Set(alternateSearchTexts)].filter((text) => text.toLowerCase() !== publicQuery.toLowerCase());
    if (!refined || countMatches() < (fallbackSearchText ? target : Math.min(minimumMatches, target))) {
      const results = await Promise.all(queries.map((text) => searchIndex(text, targetSelected)));
      results.forEach((result, index) => addIndexPage(result, queries[index], targetSelected));
    }
    if (countMatches() < (fallbackSearchText ? target : Math.min(minimumMatches, target)) &&
        broaderQuery.toLowerCase() !== publicQuery.toLowerCase() && !queries.includes(broaderQuery)) {
      addIndexPage(await searchIndex(broaderQuery, targetSelected), broaderQuery, targetSelected);
    }
  } else if (canExpandIndex && reviewedRequirements.alternatives?.length) {
    const variants = new Map(reviewedRequirements.alternatives.map((option) => {
      const branch = alternativeRequirements(reviewedRequirements, option);
      const branchTerms = option.garment ? keywords(query, preferences, option.garment) : terms;
      const description = broaderPublicSearch(branchTerms, country, branch, publicQuery, { useFallbackTerms: true });
      const variant = [description, branch.size && (country === 'UA' ? 'розмір ' : 'size ') + branch.size,
        branch.fabric && `${branch.fabric.minPercent}% ${localizedSearchFiber(branch.fabric.fiber, country)}`]
        .filter(Boolean).join(' ');
      return [variant, branch];
    }));
    const queries = [...variants].filter(([variant]) => variant.toLowerCase() !== publicQuery.toLowerCase());
    const results = await Promise.all(queries.map(([variant, branch]) => searchIndex(variant, targetSelected, undefined, branch)));
    results.forEach((result, index) => addIndexPage(result, queries[index][0], targetSelected));
  } else if (canExpandIndex && (targetSelected || alternateQuery.toLowerCase() !== publicQuery.toLowerCase()) &&
      countMatches() < (fallbackSearchText ? target : Math.min(minimumMatches, target))) {
    addIndexPage(await searchIndex(alternateQuery, targetSelected), alternateQuery, targetSelected);
  }
  let additionalPages = 0;
  while (additionalPages < (fallbackSearchText ? additionalPageLimit + 1 : additionalPageLimit) && continuations.length && countMatches() < target) {
    const { query, targetSelected, nextPage } = continuations.shift();
    addIndexPage(await searchIndex(query, targetSelected, nextPage), query, targetSelected);
    additionalPages += 1;
  }
  const indexCounts = new Map();
  let indexedListings = collect();
  if (refined) {
    const awaitingEvidence = indexedListings.filter(needsRequestedDetails).filter(({ imageUrl }) => imageUrl).slice(0, 8);
    const verified = awaitingEvidence.length && verifyRefinementPhotos
      ? await verifyRefinementPhotos(awaitingEvidence.map(({ imageUrl, features, requestedFeatures, featureOptions }) => ({
        imageUrl, featureOptions: featureOptions ?? [(requestedFeatures ?? reviewedRequirements.features ?? []).filter((feature) => !features.includes(feature))]
      }))).catch(() => new Set())
      : new Set();
    for (const index of verified) {
      const listing = awaitingEvidence[index];
      if (!listing) continue;
      if (!listing.featureOptions || listing.featureOptions.length === 1) {
        listing.features = [...new Set([...listing.features, ...(listing.featureOptions?.[0] ??
          reviewedRequirements.features ?? [])])];
      }
      listing.unconfirmedFields = listing.unconfirmedFields.filter((field) => field !== 'features');
      if (!listing.unconfirmedFields.length && !listing.conflicts?.length) listing.filterStatus = 'supported';
    }
    indexedListings = indexedListings.filter((listing) => !needsRequestedDetails(listing) && !listing.incompleteDetails);
  }
  for (const listing of indexedListings) {
    indexCounts.set(listing.retailerId, (indexCounts.get(listing.retailerId) ?? 0) + 1);
    if (!documentedUrls.has(listing.url)) listings.push(listing);
  }
  const discovery = listings.filter(({ filterStatus }) => filterStatus === 'supported');
  const unconfirmed = listings.filter(({ filterStatus }) => filterStatus === 'unconfirmed');
  const hasDelivery = (listing) => Number(listing.deliveryCountry === country);
  const indexedDelivery = (listing) => Number(Boolean(listing.indexedSource) && hasDelivery(listing) === 1);
  const missingIndexedFabric = (listing) => Number(Boolean(listing.indexedSource) && Boolean(listing.unconfirmedFields?.includes('fabric')));
  const wantedStyles = refined ? listingStyleTags(query) : [];
  const styleScore = (listing) => wantedStyles.filter((style) => listing.styleTags?.includes(style)).length;
  const textureRank = (a, b) => styleScore(b) - styleScore(a) || (b.texture ?? 0) - (a.texture ?? 0);
  const hasAlternatives = Boolean(reviewedRequirements.alternatives?.length) && !keepSimilar;
  const possibleMatches = unconfirmed.filter(hasAlternatives && !refined
    ? (listing) => !listing.incompleteDetails
    : isPossibleMatch)
    .sort((a, b) => missingIndexedFabric(a) - missingIndexedFabric(b) ||
      textureRank(a, b) ||
      indexedDelivery(b) - indexedDelivery(a) ||
      Number(Boolean(a.unconfirmedFields?.includes('audience'))) - Number(Boolean(b.unconfirmedFields?.includes('audience'))) ||
      Number(Boolean(a.unconfirmedFields?.includes('color'))) - Number(Boolean(b.unconfirmedFields?.includes('color'))) ||
      Number(Boolean(a.unconfirmedFields?.includes('referenceCut'))) - Number(Boolean(b.unconfirmedFields?.includes('referenceCut'))) ||
      Number(Boolean(a.conflicts?.includes('size'))) - Number(Boolean(b.conflicts?.includes('size'))) ||
      (a.unconfirmedFields?.length ?? 0) - (b.unconfirmedFields?.length ?? 0) || listingDetailCount(b) - listingDetailCount(a));
  const usePreferredColor = preferredColor && !refined && !reviewedRequirements.color && !reviewedRequirements.alternatives?.length;
  const candidateLimit = usePreferredColor ? Infinity : liveResultLimit;
  const candidates = [...diversifyStores(discovery.sort((a, b) => textureRank(a, b) || hasDelivery(b) - hasDelivery(a)), candidateLimit),
    ...diversifyStores(possibleMatches, candidateLimit)];
  if (usePreferredColor) {
    const matchesColor = new Set(candidates.filter((listing) => listingTraits(listing).colors.has(preferredColor)));
    candidates.sort((a, b) => Number(matchesColor.has(b)) - Number(matchesColor.has(a)));
  }
  const cards = candidates.slice(0, liveResultLimit);
  const firstCards = cards.filter(({ filterStatus }) => filterStatus === 'supported');
  const possibleCards = cards.filter(({ filterStatus }) => filterStatus === 'unconfirmed');
  const similar = refined || hasAlternatives ? [] : diversifyStores(listings.filter((listing) => listing.filterStatus === 'similar' ||
    (listing.filterStatus === 'unconfirmed' && !isPossibleMatch(listing))),
  liveResultLimit - firstCards.length - possibleCards.length);
  const excludedForDelivery = new Set([
    ...[...allIndexed.values()].filter(({ pageDetails }) => pageDetails?.delivery?.status === 'unavailable').map(({ url }) => url),
    ...listings.filter(({ delivery }) => delivery?.status === 'unavailable').map(({ url }) => url)
  ]).size;
  const publicSearchChecked = pages.some(({ checked }) => checked);
  const fallbackSearch = new URL('https://www.google.com/search');
  fallbackSearch.search = new URLSearchParams({ q: publicQuery, gl: country.toLowerCase(), udm: '28' });
  const sumPageCounts = (field) => pages.reduce((sum, page) => sum + (page[field] ?? 0), 0);
  const failures = pages.map(({ failure }) => failure);
  const publicSearchIssue = !searchPublicWeb ? 'Public web search needs a search API key.'
    : pages.some(({ creditsExhausted }) => creditsExhausted) ? 'Public web search is paused because its search credits have run out.'
    : [401, 403].some((status) => failures.includes(status)) ? 'Serper rejected the search credentials.'
    : failures.includes(402) ? 'Serper rejected the request because of an account or credit limit.'
    : failures.includes(429) ? 'Serper is rate limiting searches. Try again shortly.'
    : failures.includes('timeout') ? 'Serper did not respond in time. Try again shortly.'
    : failures.includes('connection') ? 'WhereWear could not connect to Serper.'
    : failures.some(Number.isInteger) ? `Serper returned HTTP ${failures.find(Number.isInteger)}.`
    : 'Public web search is temporarily unavailable.';
  return {
    mode: 'live',
    source,
    country,
    currency,
    appliedRequirements: reviewedRequirements,
    ...(!queryReviewed && !useGeminiSuggestions && typed.warnings.length && { queryWarnings: typed.warnings }),
    discovery: firstCards,
    unconfirmed: possibleCards, similar,
    canSearchMore: additionalPages < additionalPageLimit && continuations.length > 0,
    listingsChecked: listings.length,
    indexedCandidates: allIndexed.size,
    unresolvedLinks: sumPageCounts('unresolvedCount'),
    unverifiedShoppingCount: sumPageCounts('unverifiedShoppingCount'),
    incompleteListings: sumPageCounts('incompleteCount'),
    excludedIndexed: allIndexed.size - indexedListings.length,
    excludedForDelivery,
    unconfirmedCount: possibleMatches.length,
    missingRequiredDetailsCount: unconfirmed.filter(needsRequestedDetails).length,
    catalogsChecked: outcomes.filter(({ catalogAvailable }) => catalogAvailable).length,
    publicSearchChecked,
    ...(pages.some(({ retailerFallback }) => retailerFallback) && { retailerFallback: true }),
    ...(!publicSearchChecked && { publicSearchIssue }),
    ...(!publicSearchChecked && !onlySelected && { fallbackSearchUrl: fallbackSearch.href }),
    retailers: outcomes.map(({ listings: _listings, ...retailer }) => ({ ...retailer,
      ...(indexCounts.has(retailer.id) && { indexedMatches: indexCounts.get(retailer.id) }) }))
  };
}
