import { colorSearchTerms } from '../../../packages/ai/src/catalog-terms.js';
import { readRetailerDocument, retailerAddress, RetailerReadError } from './retailer-source.js';

const markets = {
  UA: { zara: 'ua/uk', hm: 'uk_ua', reserved: 'ua/uk', kasta: 'uk', mango: 'ua/uk', intertop: 'uk-ua' },
  DE: { zara: 'de/de', hm: 'de_de' },
  PL: { zara: 'pl/pl', hm: 'pl_pl' },
  GB: { zara: 'uk/en', hm: 'en_gb' },
  US: { zara: 'us/en', hm: 'en_us' }
};

const storefronts = {
  'zara.com': {
    origin: 'https://www.zara.com',
    market: 'zara',
    home: '',
    category: /-l\d+\.html$/i,
    product: /-p\d+\.html$/i
  },
  'hm.com': {
    origin: 'https://www2.hm.com',
    market: 'hm',
    home: 'index.html',
    sweaterCategory: 'ladies/odyah/kardyhany-ta-svetry/svetry.html',
    category: /\.html$/i,
    product: /\/productpage\.\d+\.html$/i
  },
  'reserved.com': {
    origin: 'https://www.reserved.com',
    market: 'reserved',
    home: 'home',
    sweaterCategory: 'zhinkam/svetry/svetry',
    category: /\/(?:zhinkam|cholovikam)\/.+/i,
    product: /\/[^/]+-[a-z0-9]{5}-[a-z0-9]{3}\/?$/i
  },
  'kasta.ua': {
    origin: 'https://kasta.ua',
    market: 'kasta',
    home: '',
    sweaterCategory: 'market/svitera-zhenskie/',
    category: /\/market\/[^/]+\/?$/i,
    product: /\/product\/[^/]+\/?$/i
  },
  'mango.com': {
    origin: 'https://shop.mango.com',
    market: 'mango',
    home: 'h/жінки',
    sweaterCategory: 'c/жінки/светри-та-кардигани/f9a8c868',
    category: /\/c\/.+\/[a-f0-9]{8}\/?$/i,
    product: /\/p\/.+\/\d{8}(?:\/[a-z0-9]+){0,2}\/?$/i
  },
  'intertop.ua': {
    origin: 'https://intertop.ua',
    market: 'intertop',
    home: '',
    sweaterCategory: 'shopping/catalog/women/clothing/sweater/',
    category: /\/shopping\/catalog\/.+/i,
    product: /\/product\/[^/]+\/?$/i
  }
};

export function hasStorefrontPages(id) {
  return Object.hasOwn(storefronts, id);
}

const list = (value) => value == null ? [] : Array.isArray(value) ? value : [value];
const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

function decode(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (match, entity) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()];
    const number = entity.slice(1);
    const code = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function text(value) {
  return typeof value === 'string' ? decode(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
}

function attribute(tag, name) {
  const match = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  return match ? decode(match[1] ?? match[2] ?? match[3]) : '';
}

function resourceUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const url = URL.parse(value, base);
  return url?.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
}

function robotsRules(document) {
  const groups = [];
  let group;
  for (const raw of document.split(/\r?\n/)) {
    const parsed = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(raw);
    if (!parsed) continue;
    const [, directive, rawValue] = parsed;
    const key = directive.toLowerCase();
    const value = rawValue.trim();
    if (key === 'user-agent') {
      if (!group || group.startedRules) {
        group = { names: [], rules: [], startedRules: false };
        groups.push(group);
      }
      group.names.push(value.toLowerCase());
    } else if (group && (key === 'allow' || key === 'disallow')) {
      group.startedRules = true;
      if (!value) continue;
      const terminal = value.endsWith('$');
      const path = terminal ? value.slice(0, -1) : value;
      const pattern = path.split('*').map((part) => part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')).join('.*');
      group.rules.push({ pattern: new RegExp('^' + pattern + (terminal ? '$' : '')), length: path.length, allow: key === 'allow' });
    }
  }
  const named = groups.filter(({ names }) => names.includes('wherewear'));
  return (named.length ? named : groups.filter(({ names }) => names.includes('*'))).flatMap(({ rules }) => rules);
}

function allowed(rules, url) {
  const matched = rules.filter(({ pattern }) => pattern.test(url.pathname + url.search));
  matched.sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow));
  return matched[0]?.allow ?? true;
}

function links(document, base, market) {
  const found = new Map();
  for (const match of document.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a\s*>/gi)) {
    const url = resourceUrl(attribute(match[1], 'href'), base);
    if (!url || url.origin !== base.origin || !url.pathname.startsWith(market)) continue;
    // Retailer link variants such as Zara's v1 query may identify the selected color.
    for (const key of [...url.searchParams.keys()]) {
      if (key !== 'v1') url.searchParams.delete(key);
    }
    url.hash = '';
    const label = text(match[2]) + ' ' + attribute(match[1], 'aria-label');
    if (!found.has(url.href) || label.trim()) found.set(url.href, { url, label: label.trim() });
  }
  return [...found.values()];
}

const categoryTerms = {
  sweater: ['knitwear', 'knitted', 'jumpers', 'pullover', 'трикотаж', 'svetry', 'swetry'],
  cardigan: ['knitwear', 'cardigans', 'strickjacken', 'kardyhany'],
  trousers: ['pants', 'hosen', 'spodnie'],
  jacket: ['jackets', 'jacken', 'kurtki']
};

function rank(items, terms) {
  return items.map((entry) => {
    const label = (entry.label + ' ' + entry.url.pathname).toLowerCase();
    const score = terms.reduce((sum, term, index) => sum + (label.includes(term) ? terms.length - index : 0), 0);
    return { ...entry, score };
  }).sort((a, b) => b.score - a.score);
}

function structuredProducts(document) {
  const records = [];
  for (const [, tag, body] of document.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attribute(tag, 'type').toLowerCase() !== 'application/ld+json') continue;
    try {
      for (const root of list(JSON.parse(body.trim()))) records.push(root, ...list(root?.['@graph']));
    } catch {
      // Ignore individual metadata blocks that are not valid JSON.
    }
  }
  return records.filter((record) => list(record?.['@type']).some((type) =>
    typeof type === 'string' && /(?:^|[/#])Product(?:Group)?$/.test(type)));
}

function metadata(document) {
  const fields = new Map();
  for (const [tag] of document.matchAll(/<meta\b[^>]*>/gi)) {
    const name = attribute(tag, 'property') || attribute(tag, 'name') || attribute(tag, 'itemprop');
    const content = attribute(tag, 'content');
    if (name && content && !fields.has(name)) fields.set(name, content);
  }
  return fields;
}

function offerPrice(offer) {
  const value = offer?.price ?? offer?.lowPrice;
  const currency = offer?.priceCurrency;
  if (!/^\d+(?:\.\d+)?$/.test(String(value)) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  const amount = Number(value);
  const maxAmount = Number(offer.highPrice);
  return Number.isFinite(amount) ? {
    amount, currency, startingAt: offer.price == null,
    ...(Number.isFinite(maxAmount) && maxAmount >= amount && { maxAmount })
  } : null;
}

function extractProduct(document, url) {
  const fields = metadata(document);
  const products = structuredProducts(document);
  const variant = products.flatMap((entry) => list(entry.hasVariant))
    .find((entry) => resourceUrl(entry?.url, url)?.href === url.href);
  const product = variant ?? products.find((entry) => resourceUrl(entry.url, url)?.pathname === url.pathname) ??
    products.find((entry) => !entry.url);
  const title = text(product?.name ?? fields.get('og:title'));
  if (!title) return null;
  const candidates = [...list(product?.image), fields.get('og:image')];
  const imageUrl = candidates.map((entry) => resourceUrl(entry?.contentUrl ?? entry?.url ?? entry, url)).find(Boolean)?.href;
  const offers = list(product?.offers);
  const price = offers.map(offerPrice).find(Boolean) ?? offerPrice({
    price: fields.get('product:price:amount') ?? fields.get('price'),
    priceCurrency: fields.get('product:price:currency') ?? fields.get('priceCurrency')
  });
  if (!imageUrl || (!product && !price)) return null;
  const availability = offers.map((offer) => offer?.availability).filter((value) => typeof value === 'string');
  const inStock = availability.some((value) => /(?:^|\/)InStock$/.test(value)) ? true
    : offers.length && availability.length === offers.length && availability.every((value) => /(?:^|\/)(?:OutOfStock|SoldOut|Discontinued)$/.test(value))
      ? false : null;
  const pageTitle = text(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(document)?.[1]);
  const labeledColor = [pageTitle, fields.get('og:title') ?? ''].map((label) =>
    /(?:^|[\s|])(?:колір|colou?r|farbe|kolor)(?:\s+|\s*:\s*)(.+?)(?:\s+[-–|]\s*|$)/iu.exec(label)?.[1]?.trim()
  ).find(Boolean);
  const colors = list(product?.color ?? fields.get('color') ?? labeledColor).map(text).filter(Boolean);
  const sizes = list(product?.size).map((entry) => text(entry?.name ?? entry)).filter(Boolean);
  const properties = list(product?.additionalProperty);
  const materialProperty = properties.find((entry) =>
    /^(?:material|composition|fabric|матеріал|склад|skład)$/i.test(text(entry?.name)));
  const deliveryRules = offers.flatMap((offer) => list(offer?.shippingDetails))
    .flatMap((details) => list(details?.shippingDestination).flatMap((region) => {
      if (typeof region?.addressCountry !== 'string') return [];
      const places = list(region.postalCode).length ? list(region.postalCode) : [undefined];
      return places.map((postalCode) => ({
        country: region.addressCountry.toUpperCase(),
        city: typeof region.addressLocality === 'string' ? region.addressLocality : undefined,
        postalCode,
        unavailable: details.doesNotShip === true,
        otherRestriction: Boolean(region.addressRegion || region.postalCodeRange || region.geoShape ||
          (postalCode !== undefined && typeof postalCode !== 'string'))
      }));
    }));
  return {
    title, permalink: url.href, imageUrl, price, inStock,
    description: text(product?.description ?? fields.get('og:description')),
    material: text(product?.material ?? materialProperty?.value ?? fields.get('material')),
    deliveryRules,
    variantUnconfirmed: !variant && (Boolean(product?.hasVariant) || colors.length > 1 || sizes.length > 1),
    attributes: [
      { name: 'color', terms: colors.map((name) => ({ name })) },
      { name: 'size', terms: sizes.map((name) => ({ name })) }
    ]
  };
}

async function readFollowingRedirects(url, address, signal, options, allowedUrl) {
  const origin = url.origin;
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (!allowedUrl(url)) throw new RetailerReadError('The retailer restricts automated access to this page.');
    try {
      return { url, document: await readRetailerDocument(url, address, signal, options) };
    } catch (error) {
      if (!(error instanceof RetailerReadError) || ![301, 302, 303, 307, 308].includes(error.status) ||
          !error.location || redirects === 3) throw error;
      const target = resourceUrl(error.location, url);
      if (!target || target.origin !== origin) throw error;
      url = target;
    }
  }
}

export async function searchStorefrontPages(id, country, terms, garment, color, featureKeywords) {
  const config = storefronts[id];
  const locale = markets[country]?.[config.market];
  if (!locale) throw new Error('The retailer has no configured storefront for this destination.');
  const base = new URL(config.origin);
  const address = await retailerAddress(base.hostname);
  const signal = AbortSignal.timeout(12_000);
  const market = '/' + locale + '/';
  const robots = await readFollowingRedirects(new URL('/robots.txt', base), address, signal, {
    accept: 'text/plain', types: ['text/plain']
  }, () => true).then(({ document }) => document).catch((error) => {
    if (error instanceof RetailerReadError && [404, 410].includes(error.status)) return '';
    const detail = error instanceof RetailerReadError ? ' ' + error.message : '';
    throw new RetailerReadError('Could not read the store’s public crawling rules.' + detail);
  });
  const rules = robotsRules(robots);
  function readPage(url) {
    return readFollowingRedirects(url, address, signal, { accept: 'text/html', types: ['text/html'] },
      (target) => target.pathname.startsWith(market) && allowed(rules, target));
  }

  const home = new URL(market + config.home, base);
  const synonyms = Object.hasOwn(categoryTerms, garment) ? categoryTerms[garment] : [];
  const searchTerms = [...new Set([...terms, ...synonyms].map((term) => term.toLowerCase()))];
  let categories = [];
  if (country === 'UA' && garment === 'sweater' && config.sweaterCategory) {
    categories.push({ url: new URL(market + config.sweaterCategory, base) });
  }
  if (!categories.length) {
    const categoryLinks = links((await readPage(home)).document, base, market);
    const matching = rank(categoryLinks.filter(({ url }) =>
      config.category.test(url.pathname) && !config.product.test(url.pathname) && allowed(rules, url)), searchTerms);
    categories = matching.filter(({ score }) => score > 0).slice(0, 2);
  }
  if (!categories.length) return [];
  const categoryPages = await Promise.allSettled([...new Set(categories.map(({ url }) => url.href))].slice(0, 2)
    .map((url) => Promise.resolve().then(() => readPage(new URL(url)))));
  if (!categoryPages.some((page) => page.status === 'fulfilled')) {
    const reason = categoryPages[0]?.reason;
    throw new RetailerReadError('Could not read the store’s category pages.' +
      (reason instanceof RetailerReadError ? ' ' + reason.message : ''));
  }
  const items = categoryPages.flatMap((page) => page.status === 'fulfilled' ? links(page.value.document, base, market) : []);
  const candidates = rank(items.filter(({ url }) => config.product.test(url.pathname) && allowed(rules, url)),
    [...featureKeywords, ...colorSearchTerms(color, country), ...searchTerms].filter(Boolean));
  const urls = [...new Set(candidates.map(({ url }) => url.href))].slice(0, 10);
  const products = await Promise.allSettled(urls.map(async (href) => {
    const url = new URL(href);
    const page = await readPage(url);
    return config.product.test(page.url.pathname) ? extractProduct(page.document, page.url) : null;
  }));
  if (urls.length && !products.some(({ status, value }) => status === 'fulfilled' && value)) {
    const failure = products.find(({ status }) => status === 'rejected');
    const detail = failure?.reason instanceof RetailerReadError ? ' ' + failure.reason.message : '';
    throw new RetailerReadError('Could not extract listing details from the store’s product pages.' + detail);
  }
  return products.flatMap((item) => item.status === 'fulfilled' && item.value ? [item.value] : []);
}
