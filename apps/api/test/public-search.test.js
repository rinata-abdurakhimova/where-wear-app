import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLiveRetailers } from '../src/live-search.js';
import { createPublicSearch } from '../src/public-search.js';

const request = {
  country: 'UA', currency: 'UAH', query: 'чорні джинси з блискітками', requirements: { maxPriceMinor: 200000 },
  preferences: [], favoriteWebsites: ['https://answear.ua', 'https://rozetka.com.ua']
};

test('Google results yield usable product links without an imported feed', async () => {
  const calls = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      calls.push({ url, ...options });
      if (url.endsWith('/shopping')) return Response.json({ shopping: [
        { title: 'Чорні джинси з паєтками', link: 'https://answear.ua/p/jeans-1?utm_source=google', price: '1 899,00 грн',
          imageUrl: 'https://images.example.org/photos/jeans.jpg', inStock: true },
        { title: 'Сині джинси з блискітками', link: 'https://answear.ua/p/blue-jeans', price: '₴1,499' },
        { title: 'Чорні джинси прямого крою', link: 'https://answear.ua/p/plain-jeans', price: '₴1,299' },
        { title: 'Чорні джинси без блискіток', link: 'https://answear.ua/p/no-sparkle', price: '₴1,199' },
        { title: 'Чорні джинси зі стразами', link: 'https://answear.ua/p/expensive', price: '2 100 UAH' },
        { title: 'Чорні джинси зі стразами', link: 'https://another-store.example.org/items/123', price: '$10' }
      ] });
      return Response.json({ organic: [
        { title: 'Чорні джинси', snippet: 'З паєтками.', link: 'https://rozetka.com.ua/ua/564885443/p564885443/' },
        { title: 'Чорні джинси з паєтками', link: 'https://answear.ua/p/jeans-1?srsltid=test' },
        { title: 'Жіночі чорні джинси', link: 'https://answear.ua/h/chorni-dzhynsy-zhinochi' },
        { title: 'Чорні джинси', link: 'https://answear.ua.example.org/p/false-result' }
      ] });
    }
  });

  const response = await searchLiveRetailers(request, { searchPublicWeb });
  assert.equal(response.publicSearchChecked, true);
  assert.equal(response.publicSearchIssue, undefined);
  assert.equal(response.catalogsChecked, 0);
  assert.deepEqual(response.discovery, []);
  assert.deepEqual(response.unconfirmed.map(({ url, indexedSource }) => [url, indexedSource]), [
    ['https://answear.ua/p/jeans-1', 'shopping'], ['https://rozetka.com.ua/ua/564885443/p564885443/', 'organic']
  ]);
  assert.deepEqual(response.unconfirmed[0].price, { amount: 1899, currency: 'UAH', startingAt: false });
  assert.equal(response.unconfirmed[0].inStock, undefined);
  assert.deepEqual(response.unconfirmed[0].unconfirmedFields, ['stock', 'delivery']);
  assert.deepEqual(response.unconfirmed[1].unconfirmedFields, ['budget', 'stock', 'delivery']);
  assert.equal(response.retailers[0].indexedMatches, 1);
  assert.equal(response.missingRequiredDetailsCount, 2);
  assert.deepEqual(calls.map(({ url }) => url), ['https://google.serper.dev/shopping', 'https://google.serper.dev/search']);
  assert.equal(calls[0].headers['X-API-KEY'], 'test-search-key');
  assert.equal(calls[0].redirect, 'error');
  assert.deepEqual(JSON.parse(calls[0].body), { q: request.query, gl: 'ua', hl: 'uk', num: 20 });
  assert.equal(JSON.parse(calls[1].body).q, request.query);
});

test('Shopping entries without retailer URLs have product search links on a free account', async () => {
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      const { q } = JSON.parse(options.body);
      assert.equal(q, `${request.query} Answear`);
      assert.doesNotMatch(q, /site:/);
      return url.endsWith('/shopping') ? Response.json({ shopping: [
        { title: 'Чорні джинси зі стразами', source: 'Answear', productId: '12345', price: '1 899 грн' },
        { title: 'Чорні джинси з блискітками', source: 'Shafa', productId: '12346', price: '1 599 грн' }
      ] }) : Response.json({ organic: [] });
    }
  });
  const response = await searchLiveRetailers({ ...request, favoriteWebsites: ['https://answear.ua'] }, { searchPublicWeb });
  assert.equal(response.unconfirmed.length, 1);
  const [listing] = response.unconfirmed;
  assert.equal(listing.googleShopping, true);
  assert.equal(listing.storeName, 'Answear');
  assert.equal(new URL(listing.url).searchParams.get('q'), 'Чорні джинси зі стразами Answear');
  assert.equal(new URL(listing.url).searchParams.get('udm'), '28');
});

test('ordinary Google search can return product links if Shopping fails', async () => {
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url) => url.endsWith('/shopping') ? new Response(null, { status: 403 }) : Response.json({ organic: [
      { title: 'Джинси зі стразами — Чорний', link: 'https://www.zara.com/ua/uk/dzhynsy-p04551727.html' },
      { title: 'Чорні джинси', link: 'https://www.zara.com/ua/uk/dzhynsy-l2530.html' }
    ] })
  });
  const response = await searchLiveRetailers({ ...request, favoriteWebsites: [], requirements: {} }, { searchPublicWeb });
  assert.equal(response.publicSearchChecked, true);
  assert.deepEqual(response.unconfirmed.map(({ storeName }) => storeName), ['Zara']);
});

test('an empty search for black jeans retries by store and still applies size and budget', async () => {
  const query = 'Чорні джинси розміру М ціною до 2000 uah';
  const calls = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      const { q } = JSON.parse(options.body);
      calls.push(q);
      if (q === query || url.endsWith('/search')) {
        return Response.json({ organic: [], shopping: [] });
      }
      return Response.json({ shopping: [
        { title: 'Чорні джинси розміру М', price: '1 800 грн', link: 'https://answear.ua/p/m' },
        { title: 'Чорні джинси', price: '1 900 грн', link: 'https://rozetka.com.ua/ua/123/p123/' },
        { title: 'Чорні джинси розміру L', price: '1 500 грн', link: 'https://answear.ua/p/l' },
        { title: 'Чорні джинси', price: '2 500 грн', link: 'https://answear.ua/p/over-budget' },
        { title: 'Сині джинси', price: '1 500 грн', link: 'https://answear.ua/p/blue' },
        { title: 'Чорні джинси', price: '1 500 грн', link: 'https://other-store.com/products/jeans' }
      ] });
    }
  });

  const response = await searchLiveRetailers({ ...request, query, requirements: {} }, { searchPublicWeb });
  assert.deepEqual(calls, [query, query, 'чорні джинси (Answear OR Rozetka)', 'чорні джинси (Answear OR Rozetka)']);
  assert.deepEqual(response.appliedRequirements, { size: 'M', color: 'black', maxPriceMinor: 200000 });
  assert.deepEqual(response.unconfirmed.map(({ url }) => url), ['https://answear.ua/p/m', 'https://rozetka.com.ua/ua/123/p123/']);
  assert.ok(response.unconfirmed[1].unconfirmedFields.includes('size'));
});

test('a provider failure retains per-store links without exposing API details', async () => {
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async () => new Response('Sensitive upstream response', { status: 429 })
  });
  const response = await searchLiveRetailers(request, { searchPublicWeb });
  assert.equal(response.publicSearchChecked, false);
  assert.equal(response.publicSearchIssue, 'Public web search is temporarily unavailable.');
  assert.ok(response.retailers.every(({ searchUrl }) => searchUrl));
  assert.doesNotMatch(JSON.stringify(response), /test-search-key|Sensitive upstream response/);
});

test('possible matches show different merchants near the top, with room for up to forty results', async () => {
  const product = (storeName, id) => ({
    title: 'Чорні джинси зі стразами', storeName, retailerId: null, indexedSource: 'shopping',
    url: `https://www.google.com/search?q=${id}`, price: null
  });
  const products = [
    ...Array.from({ length: 40 }, (_, index) => product(index % 2 ? 'Shafa' : 'Shafa.ua', index)),
    product('Cher', 40), product('Rozetka', 41)
  ];
  const response = await searchLiveRetailers({ ...request, favoriteWebsites: [] }, {
    searchPublicWeb: async () => ({ checked: true, products })
  });
  assert.deepEqual(response.unconfirmed.slice(0, 4).map(({ storeName }) => storeName), ['Shafa.ua', 'Cher', 'Rozetka', 'Shafa']);
  assert.equal(response.unconfirmed.length, 40);
  assert.equal(response.unconfirmedCount, 42);
});
