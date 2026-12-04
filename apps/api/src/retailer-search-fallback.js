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

export function zalandoCatalogProducts(markdown, limit = 24) {
  const results = new Map();
  for (const [, alt, photo, link] of markdown.matchAll(productCard)) {
    const url = URL.parse(link);
    const image = URL.parse(photo);
    const item = url?.origin === 'https://www.zalando.pl' && url.pathname.match(zalandoItem);
    if (!item || !image || !zalandoPhoto.test(image.hostname) || !image.pathname.startsWith('/article/')) continue;
    url.search = '';
    url.hash = '';
    if (!results.has(url.href)) {
      const title = item[1].replaceAll('-', ' ');
      results.set(url.href, {
        title: title.charAt(0).toUpperCase() + title.slice(1),
        retailerId: 'zalando.pl', merchant: 'Zalando.pl', storeName: 'Zalando.pl',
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

export function createRetailerSearchFallback(primary, { readText = readRetailerText, readProductPage } = {}) {
  return async (request) => {
    const result = await primary?.(request);
    if (result?.checked || request.country !== 'PL' || request.nextPage) {
      return result ?? { checked: false, products: [] };
    }

    const { query, requirements = {} } = request;
    const garment = requirements.garment ?? garmentTerms.find(({ pattern }) => pattern.test(query))?.en;
    const name = polishGarment.get(garment);
    const color = garment === 'jeans' && requirements.color === 'black' ? 'czarne' : plColor[requirements.color];
    const search = name ? [color, name, plDepartment[requirements.audience]].filter(Boolean).join(' ')
      : query?.trim().slice(0, 180);
    if (!search) return result ?? { checked: false, products: [] };

    const allowed = (id) => !request.onlySelected || request.retailers?.some((store) => store.id === id);
    const catalogs = [];
    if (allowed('zalando.pl')) {
      const url = new URL('https://www.zalando.pl/katalog/');
      url.searchParams.set('q', search);
      catalogs.push([url, zalandoCatalogProducts]);
    }
    // This published collection is used only when the jeans query and market match it.
    if (allowed('hm.com') && garment === 'jeans' && requirements.color === 'black' && requirements.audience === 'women') {
      catalogs.push([new URL('https://www2.hm.com/pl_pl/ona/produkty/dzinsy.html?colorWithNames=czarny_000000'), hmCatalogProducts]);
    }
    const groups = await Promise.all(catalogs.map(async ([url, parse]) => {
      const text = await readText(url, AbortSignal.timeout(12_000), { fresh: false }).catch(() => null);
      return text ? parse(text) : [];
    }));
    const products = groups.flat();
    if (!products.length) return result ?? { checked: false, products: [] };
    await enrichProductPages(products.slice(0, 6), readProductPage, request.country, 1_400);
    return { checked: true, retailerFallback: true, products };
  };
}
