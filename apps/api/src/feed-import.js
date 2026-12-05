import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse } from 'csv-parse';
import { shoppingCurrencies } from '../../../packages/geo/currencies.js';
import { catalogRetailers } from './catalog-retailers.js';
import { writeFeedState } from './feed-store.js';
import { retailerDomain, retailerWebsite } from './retailer-source.js';

const maxFeedBytes = 100 * 1024 * 1024;
const currencies = new Set(shoppingCurrencies);
const headers = {
  offerId: ['offer_id', 'id'],
  productId: ['product_id', 'item_group_id', 'group_id', 'group'],
  variantId: ['variant_id', 'sku'],
  title: ['name', 'title', 'product_name'],
  url: ['url', 'link', 'url_address', 'product_url', 'affiliate_url'],
  price: ['price'],
  currency: ['currencyid', 'currency', 'currency_id', 'price_currency'],
  imageUrl: ['picture', 'photo', 'image', 'image_link', 'image_url'],
  description: ['description'],
  category: ['category_name', 'category', 'product_type'],
  audience: ['gender', 'audience'],
  size: ['size'],
  color: ['color', 'colour'],
  material: ['material', 'composition', 'fabric'],
  inStock: ['availability', 'available', 'in_stock'],
  seller: ['seller', 'seller_name'],
  shipsToMarket: ['ships_to_market'],
  updatedAt: ['updated_at', 'last_updated']
};

class FeedError extends Error {}

function httpsUrl(value) {
  const url = URL.parse(value ?? '');
  return url?.protocol === 'https:' && retailerWebsite(value) ? url : null;
}

function priceFromRow(value, currencyValue) {
  const match = /^(\d+(?:[.,]\d{1,2})?)\s*([a-zA-Z]{3})?$/.exec(value);
  if (!match) return null;
  const inlineCurrency = match[2]?.toUpperCase();
  const currency = currencyValue.toUpperCase() || inlineCurrency;
  if (!currencies.has(currency) || (inlineCurrency && inlineCurrency !== currency)) return null;
  const [whole, fractional = ''] = match[1].split(/[.,]/);
  const minor = Number(whole) * 100 + Number(fractional.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? { amount: minor / 100, currency, startingAt: false } : null;
}

function booleanValue(value) {
  const normalized = value.toLowerCase().replaceAll('_', ' ');
  if (['yes', 'true', '1', 'in stock', 'available'].includes(normalized)) return true;
  if (['no', 'false', '0', 'out of stock', 'unavailable', 'sold out'].includes(normalized)) return false;
  return null;
}

function offerFromRow(row, columns, source) {
  const field = (key) => {
    const name = columns.get(key);
    return name && typeof row[name] === 'string' ? row[name].trim() : '';
  };
  const offerId = field('offerId');
  const title = field('title');
  const url = httpsUrl(field('url'));
  const seller = source.seller ?? field('seller');
  const affiliate = url && retailerDomain(url.hostname) !== source.retailerId;
  if (!offerId || !title || !url || url.pathname === '/' ||
      (affiliate && !source.linkHosts.includes(url.hostname)) ||
      (catalogRetailers.get(source.retailerId).marketplace && !seller)) return null;

  // An explicit group ID lets the search choose the best matching variant for a product.
  const productId = field('productId') || offerId;
  const variantId = field('variantId') || offerId;
  const price = priceFromRow(field('price'), field('currency'));
  const date = field('updatedAt');
  const timestamp = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(date) ? Date.parse(date) : NaN;
  const toTerms = (key) => field(key).split('|').map((entry) => entry.trim()).filter(Boolean);
  return {
    productId, variantId, seller: seller || null, affiliate, title,
    permalink: url.href, imageUrl: httpsUrl(field('imageUrl'))?.href ?? null,
    description: field('description'), category: field('category'), material: field('material'),
    ...(field('audience') && { audience: field('audience') }),
    price, inStock: booleanValue(field('inStock')), shipsToMarket: booleanValue(field('shipsToMarket')),
    sizes: toTerms('size'), colors: toTerms('color'),
    updatedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null
  };
}

async function readFeed(source, env, fetchFeed) {
  if (source.path) {
    const { mtime } = await stat(source.path);
    return { input: createReadStream(source.path), updatedAt: mtime.toISOString() };
  }
  const url = httpsUrl(env[source.urlEnv]?.trim());
  if (!url) throw new FeedError(`Set ${source.urlEnv} to the approved HTTPS feed URL.`);
  const response = await fetchFeed(url, { redirect: 'error', signal: AbortSignal.timeout(120_000) });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new FeedError(response.status === 401 || response.status === 403
      ? `Feed access denied (HTTP ${response.status}). Check the approved feed URL and permissions.`
      : `Feed request failed (HTTP ${response.status}).`);
  }
  const timestamp = Date.parse(response.headers.get('last-modified'));
  const updatedAt = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
  return { input: Readable.fromWeb(response.body), updatedAt };
}

async function importCsv(source, input) {
  const products = new Map();
  let columns;
  let rows = 0;
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      callback(bytes > maxFeedBytes ? new FeedError('Reduce the CSV export to less than 100 MiB.') : null, chunk);
    }
  });
  const parser = parse({
    bom: true, delimiter: source.delimiter, skip_empty_lines: true, max_record_size: 256 * 1024,
    columns(names) {
      const normalized = names.map((name) => name.trim().toLowerCase());
      if (new Set(normalized).size !== normalized.length) throw new FeedError('CSV column names must be unique.');
      columns = new Map(Object.entries(headers).map(([key, aliases]) => {
        const mapped = source.columns[key]?.trim().toLowerCase();
        if (mapped && !normalized.includes(mapped)) throw new FeedError(`The CSV is missing the configured ${key} column.`);
        return [key, mapped ?? aliases.find((name) => normalized.includes(name))];
      }));
      if (!['offerId', 'title', 'url'].every((key) => columns.get(key))) {
        throw new FeedError('The CSV must include an offer ID, title, and product link.');
      }
      if (catalogRetailers.get(source.retailerId).marketplace && !source.seller && !columns.get('seller')) {
        throw new FeedError('A marketplace feed must identify its seller.');
      }
      return normalized;
    }
  });
  await pipeline(input, limit, parser, async (records) => {
    for await (const row of records) {
      rows++;
      const offer = offerFromRow(row, columns, source);
      if (offer) {
        const key = JSON.stringify([offer.seller, offer.productId, offer.variantId]);
        const previous = products.get(key);
        if (!previous || (offer.updatedAt ?? '') >= (previous.updatedAt ?? '')) products.set(key, offer);
      }
    }
  });
  if (!columns || (rows && !products.size)) throw new FeedError('The CSV contains no valid offers for this retailer.');
  return [...products.values()];
}

export async function refreshFeed(directory, source, { env = process.env, fetchFeed = fetch } = {}) {
  const startedAt = new Date().toISOString();
  try {
    const { input, updatedAt } = await readFeed(source, env, fetchFeed);
    const products = await importCsv(source, input);
    await writeFeedState(directory, source, 'snapshot', {
      startedAt, importedAt: new Date().toISOString(), updatedAt, products
    });
    return { id: source.id, count: products.length };
  } catch (error) {
    const message = error instanceof FeedError ? error.message :
      'Could not import the feed. Check that it is reachable and is a valid UTF-8 CSV.';
    await writeFeedState(directory, source, 'failure', { startedAt, message });
    return { id: source.id, issue: message };
  }
}
