import { findIndexedProducts } from '../src/shopping-search.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAwinListings } from '../src/awin-feed.js';
import { checkDelivery } from '../src/delivery.js';
import { readRetailerJson, RetailerReadError } from '../src/retailer-source.js';
import { checkCatalogSources, evaluateListing, searchLiveRetailers } from '../src/live-search.js';
import { searchFeatures } from '../src/listing-features.js';

const requirements = {
  size: 'M', color: 'blue', maxPriceMinor: 300000,
  fabric: { fiber: 'cotton', minPercent: 100 }, features: ['sparkle'],
};
const listing = {
  title: 'Джинси з паєтками', colors: ['сині'], sizes: ['m'], material: 'Бавовна 100%',
  price: { currency: 'UAH', amount: 2999, startingAt: false },
};

test('the Ukrainian request preserves sparkle, including when review was skipped', () => {
  assert.deepEqual(searchFeatures('джинси з блискітками'), ['sparkle']);
  assert.deepEqual(searchFeatures('джинси без блискіток'), []);
  assert.deepEqual(searchFeatures('джинси зі стразами', ['rhinestones']), ['rhinestones']);
});

test('a listing must document both the required color and decoration', () => {
  assert.deepEqual(evaluateListing(listing, requirements, 'UAH'), { filterStatus: 'supported', features: ['sparkle'] });
  assert.equal(evaluateListing({ ...listing, colors: ['коричневий'] }, requirements, 'UAH').filterStatus, 'conflict');
  assert.equal(evaluateListing({ ...listing, colors: [] }, requirements, 'UAH').filterStatus, 'unconfirmed');
  assert.equal(evaluateListing({ ...listing, title: 'Джинси barrel leg' }, requirements, 'UAH').filterStatus, 'unconfirmed');
});

test('unknown composition and a starting price cannot confirm strict filters', () => {
  assert.equal(evaluateListing({ ...listing, material: 'denim' }, requirements, 'UAH').filterStatus, 'unconfirmed');
  assert.equal(evaluateListing({ ...listing, price: { ...listing.price, startingAt: true } }, requirements, 'UAH').filterStatus, 'unconfirmed');
});

test('a different shade and an unverified color-size pairing cannot pass strict filters', () => {
  assert.equal(evaluateListing({ ...listing, colors: ['navy'] }, requirements, 'UAH').filterStatus, 'conflict');
  assert.equal(evaluateListing({ ...listing, variantUnconfirmed: true }, requirements, 'UAH').filterStatus, 'unconfirmed');
});

test('a 403 in the storefront falls back to the authorised catalog sources in order', async () => {
  const calls = [];
  const retailer = { id: 'store.test', name: 'Store', homepage: new URL('https://store.test') };
  const attempts = [
    ['Pages', () => { calls.push('pages'); throw new RetailerReadError('HTTP 403', 403); }],
    ['Shopify', () => { calls.push('shopify'); throw new RetailerReadError('HTTP 403', 403); }],
    ['Awin', () => {
      calls.push('awin');
      return [{
        title: 'Blue jeans',
        permalink: 'https://store.test/jeans',
        attributes: [{ name: 'color', terms: [{ name: 'blue' }] }],
        deliveryRules: [{ country: 'UA', city: 'Kyiv', unavailable: true }]
      }];
    }]
  ];
  const result = await checkCatalogSources(attempts, retailer, { country: 'UA', city: 'Kyiv' }, 'UAH', { color: 'blue' });
  assert.deepEqual(calls, ['pages', 'shopify', 'awin']);
  assert.equal(result.catalogAvailable, true);
  assert.equal(result.issue, 'Pages: HTTP 403 Shopify: HTTP 403');
  assert.deepEqual(result.checks.map(({ source, status }) => [source, status]), [
    ['Pages', 'error'], ['Shopify', 'error'], ['Awin', 'matched']
  ]);
  assert.deepEqual(result.listings[0].delivery, { status: 'unavailable', label: 'Kyiv' });
  assert.equal(result.listings[0].filterStatus, 'supported');
});

test('discovery continues after a blocked favorite and returns results from five distinct stores', async () => {
  const batches = [
    ['blocked.shop', 'one.shop', 'two.shop'],
    ['one.shop', 'three.shop', 'four.shop', 'five.shop', 'six.shop']
  ];
  let discoverCalls = 0;
  const result = await searchLiveRetailers({
    query: 'синій светр', country: 'UA', currency: 'UAH', city: 'Kyiv',
    requirements: { color: 'blue' }, preferences: [], favoriteWebsites: ['https://blocked.shop']
  }, {
    readFeeds: async () => new Map(),
    discover: async (country, garment, excluded) => {
      assert.equal(country, 'UA');
      assert.equal(garment, 'sweater');
      assert.ok(excluded.includes('blocked.shop'));
      return batches[discoverCalls++].map((id) => ({ id, name: id, homepage: new URL('https://' + id) }));
    },
    search: async ({ id }, _terms, destination, _currency, criteria) => {
      assert.equal(criteria.color, 'blue');
      assert.equal(destination.city, 'Kyiv');
      return {
        catalogAvailable: id !== 'blocked.shop',
        issue: id === 'blocked.shop' ? 'HTTP 403' : null,
        listings: id === 'blocked.shop' ? [] : [{ url: 'https://' + id, filterStatus: 'supported' }]
      };
    }
  });
  assert.equal(discoverCalls, 2);
  assert.equal(result.matchingStores, 5);
  assert.equal(new Set(result.discovery.map(({ url }) => url)).size, 5);
  assert.equal(result.retailers[0].issue, 'HTTP 403');
  assert.equal(result.retailers.some(({ id }) => id === 'six.shop'), false);
});

test('delivery distinguishes a postal match, a city exclusion and incomplete coverage', () => {
  const rules = [
    { country: 'UA' },
    { country: 'UA', city: 'Kyiv', unavailable: true },
    { country: 'UA', postalCode: '79000-79099' }
  ];
  assert.equal(checkDelivery(rules, { country: 'UA', city: 'Kyiv' }).status, 'unavailable');
  assert.equal(checkDelivery(rules, { country: 'UA', city: 'Lviv' }).status, 'country-only');
  assert.equal(checkDelivery(rules, { country: 'UA', city: 'Lviv', postalCode: '79015' }).status, 'confirmed');
  assert.equal(checkDelivery(rules, { country: 'UA', city: 'Lviv', postalCode: '05000' }).status, 'country-only');
  assert.equal(checkDelivery(rules.slice(2), { country: 'UA', city: 'Lviv' }).needsPostalCode, true);
});

test('an authorised Awin Enhanced feed can supply a retailer and delivery evidence', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'wherewear-awin-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const product = {
    title: 'Navy sweater', link: 'https://apparel.shop/sweater', color: 'navy', size: 'M',
    price: '2200.00 UAH', availability: 'in_stock',
    shipping: [{ country: 'UA', postal_code: '01000' }]
  };
  await writeFile(join(directory, 'approved.jsonl'), JSON.stringify({ product_basic: product }) + '\n');
  await writeFile(join(directory, 'failed.jsonl'), [
    JSON.stringify({ ...product, link: 'https://incomplete.shop/sweater' }),
    JSON.stringify({ error: 500 })
  ].join('\n'));
  const feed = await readAwinListings(/sweaters?/i, ['sweater'], directory);
  assert.deepEqual([...feed.keys()], ['apparel.shop']);

  const retailer = { id: 'apparel.shop', name: 'Apparel', homepage: new URL('https://apparel.shop') };
  const result = await checkCatalogSources([['Awin', () => feed.get(retailer.id)]], retailer,
    { country: 'UA', city: 'Kyiv', postalCode: '01000' }, 'UAH', { color: 'navy', size: 'M' });
  assert.equal(result.listings[0].filterStatus, 'supported');
  assert.equal(result.listings[0].delivery.status, 'confirmed');
});

test('a store remains unavailable when all configured channels refuse access', async () => {
  const retailer = { id: 'blocked.shop', name: 'Blocked', homepage: new URL('https://blocked.shop') };
  const attempts = ['Storefront', 'Shopify', 'Awin'].map((name) => [
    name, () => { throw new RetailerReadError('HTTP 403', 403); }
  ]);
  const result = await checkCatalogSources(attempts, retailer, { country: 'UA' }, 'UAH', {});
  assert.equal(result.catalogAvailable, false);
  assert.equal(result.issue, 'Storefront: HTTP 403 Shopify: HTTP 403 Awin: HTTP 403');
  assert.deepEqual(result.listings, []);
});

test('related results contain product links and show discrepancies without counting as exact matches', async () => {
  const result = await searchLiveRetailers({
    query: 'сині джинси', country: 'UA', currency: 'UAH',
    requirements: { color: 'blue', size: 'S', maxPriceMinor: 200000 },
    preferences: [], favoriteWebsites: ['https://retailer.shop'], reviewed: true
  }, {
    readFeeds: async () => new Map(),
    discover: async () => [],
    searchIndex: async (query, country, currency) => {
      assert.match(query, /джинси синій розмір S до 2000 UAH/);
      assert.equal(country, 'UA');
      assert.equal(currency, 'UAH');
      return [];
    },
    search: async () => ({
      catalogAvailable: true, issue: null, listings: [
        { title: 'Blue jeans', url: 'https://retailer.shop/jeans', filterStatus: 'conflict', conflicts: ['budget'], unverified: ['size'] },
        { title: 'Red jeans', url: 'https://retailer.shop/red-jeans', filterStatus: 'conflict', conflicts: ['color'] },
        { title: 'Blue sweater', url: 'https://retailer.shop/sweater', filterStatus: 'unconfirmed' }
      ]
    })
  });
  assert.equal(result.matchingStores, 0);
  assert.deepEqual(result.discovery, []);
  assert.deepEqual(result.alternatives.map(({ url }) => url), ['https://retailer.shop/jeans']);
  assert.deepEqual(result.alternatives[0].conflicts, ['budget']);
});

test('Serper supplies product URLs and localized prices without asserting variant or stock', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ shopping: [
    { title: 'Сині джинси', source: 'Store', link: 'https://retailer.shop/jeans', price: '1 999,00 грн' },
    { title: 'Store landing page', link: 'https://retailer.shop/', price: '1999 UAH' }
  ] }));
  const entries = await findIndexedProducts('сині джинси', 'UA', 'UAH', 'test-key');
  assert.equal(fetchMock.mock.calls[0].arguments[0], 'https://google.serper.dev/shopping');
  assert.deepEqual(JSON.parse(fetchMock.mock.calls[0].arguments[1].body), { q: 'сині джинси', gl: 'ua', hl: 'uk' });
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].product.price, { amount: 1999, currency: 'UAH' });
  assert.equal(entries[0].product.inStock, undefined);
  assert.equal(entries[0].product.indexed, true);
});

test('a refused direct catalog reports why each unconfigured fallback was skipped', async () => {
  const retailer = { id: 'blocked.shop', name: 'Blocked', homepage: new URL('https://blocked.shop') };
  const attempts = [
    ['WooCommerce', () => { throw new RetailerReadError('HTTP 403', 403); }],
    ['Shopify', null, 'Shopify access is not configured for this domain.'],
    ['Awin', null, 'No authorised Awin feed directory is configured.']
  ];
  const result = await checkCatalogSources(attempts, retailer, { country: 'UA' }, 'UAH', {});
  assert.deepEqual(result.checks, [
    { source: 'WooCommerce', status: 'error', reason: 'HTTP 403' },
    { source: 'Shopify', status: 'skipped', reason: attempts[1][2] },
    { source: 'Awin', status: 'skipped', reason: attempts[2][2] }
  ]);
});

test('catalog GET can follow a canonical same-retailer redirect with the original search', async () => {
  const endpoint = 'https://shop.example.com/wp-json/wc/store/v1/products?search=jeans';
  const calls = [];
  const dependencies = {
    read: async (url, address) => {
      calls.push([url.href, address]);
      if (calls.length === 1) throw new RetailerReadError('HTTP 301', 301,
        'https://www.shop.example.com/wp-json/wc/store/v1/products');
      return '[]';
    },
    resolveAddress: async (host) => {
      assert.equal(host, 'www.shop.example.com');
      return '192.0.2.2';
    }
  };
  assert.deepEqual(await readRetailerJson(new URL(endpoint), '192.0.2.1', undefined, undefined, dependencies), []);
  assert.deepEqual(calls, [
    [endpoint, '192.0.2.1'],
    [endpoint.replace('://shop.', '://www.shop.'), '192.0.2.2']
  ]);
});

test('catalog redirects cannot change site or endpoint or rewrite a Shopify POST as GET', async () => {
  const endpoint = new URL('https://shop.example.com/api/2026-10/graphql.json');
  for (const [code, location, body, message] of [
    [307, 'https://different.example.com/api/2026-10/graphql.json', '{}', /same catalog endpoint/],
    [302, 'https://shop.example.com/login', undefined, /same catalog endpoint/],
    [302, 'https://www.shop.example.com/api/2026-10/graphql.json', '{}', /HTTP 302/]
  ]) {
    let calls = 0;
    await assert.rejects(readRetailerJson(endpoint, '192.0.2.1', undefined, body, {
      read: async () => {
        calls++;
        throw new RetailerReadError('HTTP ' + code, code, location);
      }
    }), message);
    assert.equal(calls, 1);
  }
});
