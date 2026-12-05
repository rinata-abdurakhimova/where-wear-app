import { searchGeminiWeb } from '../../../packages/ai/src/providers/gemini.js';
import { retailerDomain, retailerWebsite } from './retailer-source.js';
import { garmentTerms } from '../../../packages/ai/src/garment-terms.js';
import { enrichProductPages } from './indexed-product-details.js';
import { readRetailerText } from './retailer-reader.js';
import { publishedPrice } from './retailer-product.js';

const productCard = /!\[([^\n\]]*)\]\((https:\/\/[^\s)]+)\)[^\n\]]*\]\((https:\/\/[^\s)]+)\)/gu;
const zalandoItem = /^\/([\p{L}\p{N}-]+)-[a-z\d]{8,}-[a-z\d]{3}\.html$/iu;
const zalandoPhoto = /^img\d*\.ztat\.net$/i;
const hmCard = /!\[([^\n\]]*)\]\((https:\/\/image\.hm\.com\/[^\s)]+)\)\]\((https:\/\/www2\.hm\.com\/pl_pl\/productpage\.\d{10}\.html) "([^"\n]+)"\)[^\n]*\n([^\n]*)/gu;

export function hmCatalogProducts(markdown, limit = 12) {
  const results = new Map();
  for (const [, alt, imageUrl, url, title, priceLine] of markdown.matchAll(hmCard)) {
    if (results.has(url)) continue;
    const amount = priceLine.match(/\b\d[\d ,]*,\d{2}\s*PLN\b/iu)?.[0];
    results.set(url, {
      title, retailerId: 'hm.com', merchant: 'H&M PL', storeName: 'H&M PL', url, imageUrl,
      description: 'Damskie. ' + alt.replace(/^Image \d+:\s*/iu, ''),
      price: amount ? publishedPrice(amount, 'PL') : undefined, indexedSource: 'retailer'
    });
    if (results.size >= limit) break;
  }
  return [...results.values()];
}

export function zalandoCatalogProducts(markdown, limit = 24, origin = 'https://www.zalando.pl') {
  const results = new Map();
  for (const [, alt, photo, link] of markdown.matchAll(productCard)) {
    const url = URL.parse(link);
    const image = URL.parse(photo);
    const item = url?.origin === origin && url.pathname.match(zalandoItem);
    if (!item || !image || !zalandoPhoto.test(image.hostname) || !image.pathname.startsWith('/article/')) continue;
    url.search = '';
    url.hash = '';
    if (!results.has(url.href)) {
      const title = item[1].replaceAll('-', ' ');
      results.set(url.href, {
        title: title.charAt(0).toUpperCase() + title.slice(1),
        retailerId: retailerDomain(url.hostname), merchant: 'Zalando' + url.hostname.slice(url.hostname.lastIndexOf('.')),
        storeName: 'Zalando' + url.hostname.slice(url.hostname.lastIndexOf('.')),
        url: url.href, imageUrl: image.href, description: alt.replace(/^Image \d+:\s*/iu, ''),
        indexedSource: 'retailer'
      });
    }
    if (results.size >= limit) break;
  }
  return [...results.values()];
}

const polishGarment = new Map([
  ['jeans', 'jeansy'], ['dress', 'sukienka'], ['shirt', 'koszula'], ['t-shirt', 't-shirt'],
  ['sweater', 'sweter'], ['skirt', 'spódnica'], ['jacket', 'kurtka'], ['trousers', 'spodnie']
]);
const plColor = { black: 'czarny', white: 'biały', blue: 'niebieski', red: 'czerwony', grey: 'szary',
  navy: 'granatowy', beige: 'beżowy', green: 'zielony', brown: 'brązowy', pink: 'różowy' };
const plDepartment = { women: 'damskie', men: 'męskie', kids: 'dziecięce' };

const zalandoCatalogs = {
  PL: 'https://www.zalando.pl/katalog/',
  DE: 'https://www.zalando.de/katalog/',
  FR: 'https://www.zalando.fr/catalogue/'
};

async function groundedProducts(request, search, readProductPage) {
  if (!search || !readProductPage) return [];
  const { country, query, requirements, onlySelected, retailers = [] } = request;
  const region = new Intl.DisplayNames('en', { type: 'region' }).of(country);
  const result = await search({
    instructions: 'Search the web for current clothing offers using the local language and store versions of the destination. ' +
      'Return up to ten direct HTTPS product URLs from retailers, one per line. Use only results you actually found. ' +
      'Skip shopping aggregators, category pages, tracking redirects, and retailers outside the requested store list when supplied.',
    parts: [{ text: JSON.stringify({ destination: region, country, query, requirements,
      ...(onlySelected && { allowedStores: retailers.map(({ id }) => id) }) }) }],
    signal: AbortSignal.timeout(10_000),
    incompleteMessage: 'No grounded retailer product URLs.'
  }).catch(() => null);
  const urls = [...new Set((result ?? '').match(/https:\/\/[^\s<>"'\])]+/g) ?? [])].flatMap((value) => {
    const url = retailerWebsite(value) && new URL(value);
    if (!url || url.protocol !== 'https:' || url.pathname === '/') return [];
    const id = retailerDomain(url.hostname);
    if (/^(?:google\.|(?:instagram|facebook|pinterest|youtube|tiktok)\.)/i.test(id) ||
        (onlySelected && !retailers.some((store) => store.id === id))) return [];
    return [{ url: url.href, retailerId: id, storeName: id, indexedSource: 'retailer' }];
  }).slice(0, 10);
  await enrichProductPages(urls, readProductPage, country, 5_000);
  return urls.flatMap((product) => {
    const details = product.pageDetails;
    return details?.isProduct && details.title && (details.imageUrl || details.price)
      ? [{ ...product, title: details.title, imageUrl: details.imageUrl, price: details.price }] : [];
  });
}

export function createRetailerSearchFallback(primary, { readText = readRetailerText, readProductPage,
  discoverProducts = process.env.GEMINI_API_KEY?.trim() ? searchGeminiWeb : null } = {}) {
  return async (request) => {
    const result = await primary?.(request).catch(() => null);
    if (result?.checked || request.nextPage) return result ?? { checked: false, products: [] };

    const { country, query, requirements = {} } = request;
    const garment = requirements.garment ?? garmentTerms.find(({ pattern }) => pattern.test(query))?.en;
    const name = country === 'PL' && polishGarment.get(garment);
    const color = garment === 'jeans' && requirements.color === 'black' ? 'czarne' : plColor[requirements.color];
    const search = name ? [color, name, plDepartment[requirements.audience]].filter(Boolean).join(' ')
      : query?.trim().slice(0, 180);
    if (!search) return result ?? { checked: false, products: [] };

    const allowed = (id) => !request.onlySelected || request.retailers?.some((store) => store.id === id);
    const catalogs = [];
    const zalando = URL.parse(zalandoCatalogs[country]);
    if (zalando && allowed(retailerDomain(zalando.hostname))) {
      zalando.searchParams.set('q', search);
      catalogs.push([zalando, (content) => zalandoCatalogProducts(content, 24, zalando.origin)]);
    }
    // This published collection is used only when the jeans query and market match it.
    if (country === 'PL' && allowed('hm.com') && garment === 'jeans' &&
        requirements.color === 'black' && requirements.audience === 'women') {
      catalogs.push([new URL('https://www2.hm.com/pl_pl/ona/produkty/dzinsy.html?colorWithNames=czarny_000000'), hmCatalogProducts]);
    }
    const groups = await Promise.all(catalogs.map(async ([url, parse]) => {
      const content = await readText(url, AbortSignal.timeout(12_000), { fresh: false }).catch(() => null);
      return content ? parse(content) : [];
    }));
    const products = groups.flat();
    if (products.length) await enrichProductPages(products.slice(0, 6), readProductPage, country, 1_400);
    else products.push(...await groundedProducts(request, discoverProducts, readProductPage));
    return products.length ? { checked: true, retailerFallback: true, products }
      : result ?? { checked: false, products: [] };
  };
}
