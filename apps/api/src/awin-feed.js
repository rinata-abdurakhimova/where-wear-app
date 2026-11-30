import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { retailerDomain, retailerWebsite } from './retailer-source.js';

function listing(row) {
  const website = retailerWebsite(row.link);
  const url = typeof row.link === 'string' && URL.parse(row.link);
  if (!website || url.protocol !== 'https:' || typeof row.title !== 'string' || !row.title.trim()) return null;
  const price = /^(\d+(?:\.\d+)?) ([A-Z]{3})$/.exec(row.price ?? '');
  const availability = String(row.availability ?? '').toLowerCase().replace(/_/g, ' ');
  return {
    retailerId: retailerDomain(website.hostname),
    title: row.title,
    description: row.description,
    permalink: url.href,
    website: website.href,
    imageUrl: row.image_link,
    price: price ? { amount: Number(price[1]), currency: price[2] } : null,
    inStock: availability === 'in stock' ? true : availability === 'out of stock' ? false : null,
    material: typeof row.material === 'string' ? row.material : '',
    attributes: ['color', 'size'].map((name) => ({
      name, terms: typeof row[name] === 'string' ? [{ name: row[name] }] : []
    })),
    deliveryRules: (Array.isArray(row.shipping) ? row.shipping : []).filter((rule) =>
      typeof rule?.country === 'string').map((rule) => ({
      country: rule.country.toUpperCase(),
      postalCode: rule.postal_code,
      otherRestriction: Boolean(rule.region || rule.location_id || rule.location_group_name)
    }))
  };
}

// Import only Enhanced JSONL feeds that WhereWear is authorised to use.
export async function readAwinListings(garment, terms, directory = process.env.AWIN_FEED_DIRECTORY) {
  const byRetailer = new Map();
  if (!directory) return byRetailer;
  const words = [...new Set(terms.filter(Boolean).map((term) => term.toLowerCase()))];
  for (const file of await readdir(directory, { withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.jsonl')) continue;
    const input = createReadStream(join(directory, file.name), { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    const productsFromFile = [];
    let complete = true;
    for await (const line of lines) {
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      if (entry?.error) {
        complete = false;
        break;
      }
      const row = entry?.product_basic ? { ...entry, ...entry.product_basic } : entry;
      if (typeof row?.title !== 'string') continue;
      const searchable = [row.title, row.product_type].filter((value) => typeof value === 'string').join(' ').toLowerCase();
      if (!(garment?.test(searchable) || words.some((word) => searchable.includes(word)))) continue;
      const product = listing(row);
      if (!product) continue;
      productsFromFile.push(product);
    }
    if (complete) {
      for (const product of productsFromFile) {
        const products = byRetailer.get(product.retailerId) ?? [];
        products.push(product);
        byRetailer.set(product.retailerId, products);
      }
    }
  }
  return byRetailer;
}
