import { retailerAddress, retailerDomain, retailerWebsite, readRetailerJson } from './retailer-source.js';

export const productTitleKey = (title) => title.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? '';

export function wooPrice(prices) {
  const amount = prices?.price_range?.min_amount ?? prices?.price;
  const minor = typeof amount === 'string' && /^\d+$/.test(amount) ? Number(amount) : NaN;
  const { currency_code: currency, currency_minor_unit: digits } = prices ?? {};
  if (!Number.isSafeInteger(minor) || !/^[A-Z]{3}$/.test(currency) ||
      !Number.isInteger(digits) || digits < 0 || digits > 4) return null;
  const highest = prices.price_range?.max_amount;
  const maximum = typeof highest === 'string' && /^\d+$/.test(highest) ? Number(highest) : NaN;
  return {
    amount: minor / 10 ** digits, currency, startingAt: prices.price_range?.min_amount != null,
    ...(Number.isSafeInteger(maximum) && maximum >= minor && { maxAmount: maximum / 10 ** digits })
  };
}

export async function readWooProducts(homepage, address, signal, term) {
  const endpoint = new URL('/wp-json/wc/store/v1/products', homepage);
  endpoint.search = new URLSearchParams({ search: term, per_page: '20' });
  const products = await readRetailerJson(endpoint, address, signal);
  if (!Array.isArray(products)) throw new Error('The retailer returned an invalid catalog response.');
  return products.filter(Boolean);
}

export async function resolveWooListing(product, retailer, signal) {
  const { homepage, id } = retailer;
  const address = await retailerAddress(homepage.hostname);
  const title = productTitleKey(product.title);
  const products = await readWooProducts(homepage, address, signal, product.title.slice(0, 240));
  const matches = products.filter(({ name, permalink }) => {
    const url = retailerWebsite(permalink) && new URL(permalink);
    return url?.protocol === 'https:' && retailerDomain(url.hostname) === id && url.pathname !== '/' &&
      typeof name === 'string' && title === productTitleKey(name);
  });
  if (matches.length !== 1) return null;
  const { permalink, name, short_description, description, attributes, is_in_stock, images, prices } = matches[0];
  return {
    url: permalink, title: name, description: [short_description, description].filter((part) => typeof part === 'string').join('\n'),
    attributes, inStock: typeof is_in_stock === 'boolean' ? is_in_stock : undefined,
    imageUrl: images?.[0]?.src, price: wooPrice(prices)
  };
}
