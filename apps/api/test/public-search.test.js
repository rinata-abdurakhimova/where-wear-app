import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLiveRetailers } from '../src/live-search.js';
import { createPublicSearch } from '../src/public-search.js';
import { readProductMarkup } from '../src/indexed-product-details.js';
import { offerDelivery, policyDelivery } from '../src/delivery-evidence.js';
import { createSearchSnapshots } from '../src/search-snapshot.js';
import { validateSearch } from '../src/validation.js';

const request = {
  country: 'UA', currency: 'UAH', query: 'чорні джинси з блискітками', requirements: { maxPriceMinor: 200000 },
  preferences: [], favoriteWebsites: ['https://answear.ua', 'https://rozetka.com.ua']
};

test('live search forwards a new destination and verifies only explicitly listed delivery', async () => {
  const locales = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      locales.push(JSON.parse(options.body).gl);
      return Response.json(url.endsWith('/shopping') ? { shopping: [] } : { organic: [] });
    },
  });
  const input = { country: 'CA', currency: 'USD', query: 'blue jeans', requirements: {}, preferences: [] };
  const result = await searchLiveRetailers(validateSearch(input, [], { live: true }), { searchPublicWeb });
  assert.equal(result.country, 'CA');
  assert.ok(locales.length);
  assert.ok(locales.every((locale) => locale === 'ca'));
  assert.throws(() => validateSearch(input, []), /don’t cover this destination/);
  assert.throws(() => validateSearch({ ...input, country: 'ZZ' }, [], { live: true }), /don’t cover this destination/);

  const offer = { shippingDetails: { shippingDestination: { addressCountry: 'Canada' } } };
  const url = 'https://shop.example.com/product/jeans';
  assert.equal(offerDelivery([offer], 'CA', url, (value) => value)?.status, 'confirmed');
  assert.equal(offerDelivery([offer], 'JP', url, (value) => value), null);
});

test('Google results yield usable product links without an imported feed', async () => {
  const calls = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      calls.push({ url, ...options });
      if (url.endsWith('/shopping')) return Response.json({ shopping: [
        { title: 'Чорні джинси з паєтками', link: 'https://answear.ua/p/jeans-1?utm_source=google', price: '1 899,00 грн',
          imageUrl: 'https://images.example.org/photos/jeans.jpg', inStock: true },
        { title: 'Сині джинси з блискітками', link: 'https://answear.ua/p/blue-jeans', price: '₴1,499', inStock: true },
        { title: 'Чорні джинси прямого крою', link: 'https://answear.ua/p/plain-jeans', price: '₴1,299', inStock: true },
        { title: 'Чорні джинси без блискіток', link: 'https://answear.ua/p/no-sparkle', price: '₴1,199', inStock: true },
        { title: 'Чорні джинси зі стразами', link: 'https://answear.ua/p/expensive', price: '2 100 UAH', inStock: true },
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
  assert.equal(response.unconfirmed[0].inStock, true);
  assert.deepEqual(response.unconfirmed[0].unconfirmedFields, ['delivery']);
  assert.deepEqual(response.unconfirmed[1].unconfirmedFields, ['stock', 'delivery', 'budget']);
  assert.deepEqual(response.similar.map(({ url, similarReason, unconfirmedFields }) =>
    [new URL(url).pathname, similarReason, unconfirmedFields]), [
    ['/p/plain-jeans', undefined, ['delivery', 'features']],
    ['/p/expensive', 'The listed price is above your budget.', ['delivery']]
  ]);
  assert.equal(response.retailers[0].indexedMatches, 3);
  assert.equal(response.missingRequiredDetailsCount, 1);
  assert.deepEqual(calls.map(({ url }) => url), ['https://google.serper.dev/shopping', 'https://google.serper.dev/search']);
  assert.equal(calls[0].headers['X-API-KEY'], 'test-search-key');
  assert.equal(calls[0].redirect, 'error');
  assert.deepEqual(JSON.parse(calls[0].body), { q: request.query, gl: 'ua', hl: 'uk' });
  assert.equal(JSON.parse(calls[1].body).q, `${request.query} (site:answear.ua OR site:rozetka.com.ua)`);
});

test('favorite-only search finds indexed retailer products and Shopping offers by brand', async () => {
  const house = 'https://www.housebrand.com/ua/uk/futbolka-191ag-00x';
  const cropp = 'https://www.cropp.com/ua/uk/futbolka-341ml-99x';
  const stradivarius = 'https://www.stradivarius.com/ua/futbolka-z-merezhyvom-l02655968';
  const retailers = ['housebrand.com', 'stradivarius.com', 'cropp.com'].map((id) => ({
    id, name: id, homepage: new URL(`https://${id}`)
  }));
  const search = createPublicSearch('test-search-key', {
    fetchResults: async (endpoint, { body }) => {
      const { q } = JSON.parse(body);
      if (endpoint.endsWith('/shopping')) {
        assert.doesNotMatch(q, /site:/);
        return Response.json({ shopping: [
          { title: 'Бавовняна футболка у смужку', source: 'Stradivarius', productId: '123', price: '699 грн' },
          { title: 'Бавовняна футболка', source: 'House', productId: '124', price: '599 грн' },
          { title: 'Бавовняна футболка', source: 'Reserved', productId: '125', price: '499 грн' }
        ] });
      }
      if (!q.includes('site:')) return Response.json({ organic: [] });
      assert.equal(q, 'жіноча бавовняна футболка (site:housebrand.com OR site:stradivarius.com OR site:cropp.com)');
      return Response.json({ organic: [
        { title: 'Біла футболка loose fit', link: house, snippet: '100% бавовна' },
        { title: 'Футболка з написом', link: cropp, snippet: '100% бавовна' },
        { title: 'Футболка з мереживом', link: stradivarius },
        { title: 'Жіночі футболки', link: 'https://www.cropp.com/ua/uk/zhinkam/odiah/futbolky' },
        { title: 'Бавовняна футболка', link: 'https://other-store.com/products/t-shirt' }
      ] });
    }
  });
  const result = await search({ query: 'жіноча бавовняна футболка', country: 'UA', retailers, onlySelected: true });
  assert.equal(result.checked, true);
  assert.deepEqual(result.products.map(({ retailerId, storeName }) => [retailerId, storeName]).sort(), [
    ['cropp.com', 'Cropp'], ['housebrand.com', 'House'], ['housebrand.com', 'House'],
    ['stradivarius.com', 'Stradivarius'], ['stradivarius.com', 'Stradivarius']
  ]);
  assert.deepEqual(result.products.filter(({ googleShopping }) => !googleShopping).map(({ url }) => url), [house, cropp, stradivarius]);
});

test('Shopping entries without retailer URLs have product search links on a free account', async () => {
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, options) => {
      const { q } = JSON.parse(options.body);
      if (!url.endsWith('/shopping')) return Response.json({ organic: [] });
      assert.doesNotMatch(q, /site:/);
      assert.equal(q, `${request.query} Answear`);
      return Response.json({ shopping: [
        { title: 'Чорні джинси зі стразами', source: 'Answear', productId: '12345', price: '1 899 грн', availability: 'InStock' },
        { title: 'Чорні джинси з блискітками', source: 'Shafa', productId: '12346', price: '1 599 грн' }
      ] });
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
      const shopping = [
        { title: 'Чорні джинси розміру М', price: '1 800 грн', link: 'https://answear.ua/p/m' },
        { title: 'Чорні джинси', price: '1 900 грн', link: 'https://rozetka.com.ua/ua/123/p123/' },
        { title: 'Чорні джинси розміру L', price: '1 500 грн', link: 'https://answear.ua/p/l' },
        { title: 'Чорні джинси', price: '2 500 грн', link: 'https://answear.ua/p/over-budget' },
        { title: 'Сині джинси', price: '1 500 грн', link: 'https://answear.ua/p/blue' },
        { title: 'Чорні джинси', price: '1 500 грн', link: 'https://other-store.com/products/jeans' }
      ];
      return Response.json({ shopping: shopping.map((product) => ({ ...product, inStock: true })) });
    }
  });

  const response = await searchLiveRetailers({ ...request, query, requirements: {} }, { searchPublicWeb });
  assert.deepEqual(calls, [query, `${query} (site:answear.ua OR site:rozetka.com.ua)`,
    'чорні джинси (Answear OR Rozetka)', 'чорні джинси (site:answear.ua OR site:rozetka.com.ua)']);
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
  assert.equal(response.publicSearchIssue, 'Serper is rate limiting searches. Try again shortly.');
  assert.ok(response.retailers.every(({ searchUrl }) => searchUrl));
  assert.doesNotMatch(JSON.stringify(response), /test-search-key|Sensitive upstream response/);
});

test('an exhausted Serper account gives Sweden a scoped fallback and resumes after replenishment', async () => {
  let now = 0;
  let calls = 0;
  let hasCredits = false;
  const searchPublicWeb = createPublicSearch('test-search-key', {
    now: () => now,
    fetchResults: async (url) => {
      calls += 1;
      if (!hasCredits) return Response.json({ message: 'Not enough credits' }, { status: 400 });
      return Response.json(url.endsWith('/shopping') ? { shopping: [] } : { organic: [{
        title: 'Grey sweatpants', link: 'https://shop.example.se/products/grey-sweatpants', price: '€30',
      }] });
    },
  });
  const input = { country: 'SE', currency: 'EUR', query: 'grey sweatpants', requirements: {}, preferences: [], favoriteWebsites: [] };
  const run = (overrides) => searchLiveRetailers({ ...input, ...overrides }, { searchPublicWeb, minimumMatches: 6 });
  const failure = await run();
  assert.equal(failure.publicSearchChecked, false);
  assert.match(failure.publicSearchIssue, /credits have run out/);
  assert.equal(failure.retailers.length, 0);
  const fallback = new URL(failure.fallbackSearchUrl);
  assert.equal(fallback.origin, 'https://www.google.com');
  assert.equal(fallback.searchParams.get('gl'), 'se');
  assert.equal(fallback.searchParams.get('udm'), '28');
  assert.match(fallback.searchParams.get('q'), /sweatpants/i);
  assert.equal(calls, 2);

  const favorites = await run({ favoriteWebsites: ['https://hm.com'] });
  assert.equal(favorites.fallbackSearchUrl, undefined);
  assert.equal(calls, 2);

  now += 60_000;
  hasCredits = true;
  const recovered = await run();
  assert.equal(recovered.publicSearchChecked, true);
  assert.equal(recovered.fallbackSearchUrl, undefined);
  assert.ok([...recovered.discovery, ...recovered.unconfirmed, ...recovered.similar]
    .some(({ url }) => url === 'https://shop.example.se/products/grey-sweatpants'));
});

test('indexed cards merge snippets and retailer variants, and filter by department', async () => {
  const calls = [];
  const sku = 'https://answear.ua/p/womens-jeans';
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      calls.push(JSON.parse(body).q);
      return url.endsWith('/shopping') ? Response.json({ shopping: [
        { title: 'Jeans', link: sku, price: '2 100 UAH' },
        { title: "Men’s jeans", link: 'https://answear.ua/p/mens-jeans', inStock: true },
        { title: 'Unisex jeans', link: 'https://answear.ua/p/unisex-jeans', inStock: true },
        { title: 'Straight cotton jeans', link: 'https://answear.ua/p/straight-jeans', inStock: true }
      ] }) : Response.json({ organic: [
        { title: 'Jeans', link: sku + '?utm_source=search', snippet: 'Color: Black; Composition: 98% cotton, 2% elastane.' },
        { title: 'Unisex jeans', link: 'https://answear.ua/p/unisex-jeans', snippet: 'Sizes: S/M/L. Color: Black.' },
        { title: 'Straight cotton jeans', link: 'https://answear.ua/p/straight-jeans', snippet: 'The model wears size M.' }
      ] });
    },
    readProductPage: async ({ url }) => {
      if (url !== sku) throw new Error('Unavailable test product page');
      const markup = { '@type': 'ProductGroup', url, audience: { suggestedGender: 'female' },
        image: '/jeans.webp', hasVariant: [
          { '@type': 'Product', url: url + '?size=m', size: 'M',
            offers: { '@type': 'Offer', price: 1599, priceCurrency: 'UAH', availability: 'https://schema.org/InStock' } },
          { '@type': 'Product', url: url + '?size=l', size: { name: 'L' } },
          { '@type': 'Product', url: 'https://answear.ua/p/other-jeans', size: 'XS' }
        ] };
      return readProductMarkup(`<script type="application/ld+json">${JSON.stringify(markup)}</script>`, new URL(url));
    }
  });
  const result = await searchLiveRetailers({ ...request, query: 'jeans', queryReviewed: true,
    requirements: { audience: 'women' }, favoriteWebsites: ['https://answear.ua'] }, { searchPublicWeb });
  assert.ok(calls.every((query) => query.includes('жіночий')));
  assert.deepEqual(result.unconfirmed.map(({ audience }) => audience), ['women', 'unisex', null]);
  const [women, unisex, unknown] = result.unconfirmed;
  assert.deepEqual(women.sizes, ['M', 'L']);
  assert.deepEqual(women.colors, ['black']);
  assert.equal(women.material, '98% cotton, 2% elastane');
  assert.equal(women.price.amount, 1599);
  assert.equal(women.imageUrl, 'https://answear.ua/jeans.webp');
  assert.deepEqual(women.unconfirmedFields, ['delivery']);
  assert.deepEqual(unisex.sizes, ['S', 'M', 'L']);
  assert.ok(unknown.unconfirmedFields.includes('audience'));
  assert.deepEqual(unknown.sizes, []);
  assert.equal(unknown.material, 'cotton (percentage unlisted)');
});

test('a retailer detail lookup confirms stock and preserves the Shopping link when the store returns 403', async () => {
  const calls = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      const { q } = JSON.parse(body);
      calls.push(q);
      if (url.endsWith('/shopping')) return Response.json({ shopping: [
        { title: 'Straight jeans', source: 'Answear', productId: '123' }
      ] });
      return Response.json({ organic: q.includes('розмір ціна') || q === 'Straight jeans Answear' ? [
        { title: 'Straight jeans', link: 'https://answear.ua/p/jeans', snippet: 'Sizes: 36, 38. · В наявності' }
      ] : [] });
    },
    readProductPage: async () => ({ pageStatus: 403 })
  });
  const response = await searchLiveRetailers({ ...request, query: 'straight jeans', queryReviewed: true,
    requirements: {}, favoriteWebsites: ['https://answear.ua'] }, { searchPublicWeb });
  assert.deepEqual(calls, ['straight jeans Answear', 'straight jeans site:answear.ua', 'straight jeans Answear розмір ціна', 'Straight jeans Answear']);
  assert.equal(response.unconfirmed.length, 1);
  const [listing] = response.unconfirmed;
  assert.equal(new URL(listing.url).searchParams.get('prds'), 'catalogid:123');
  assert.equal(listing.googleShopping, true);
  assert.equal(listing.inStock, true);
  assert.equal(listing.stockSource, 'google');
  assert.deepEqual(listing.sizes, ['36', '38']);
});

test('Shopping products link directly when verified and use country-specific retailer evidence', async () => {
  const title = 'Светр жіночий лимонний бавовняний на блискавці оверсайз';
  const url = 'https://romanovashop.com/product/svetr-lymonnyj/';
  const otherUrl = 'https://answear.ua/p/no-ua';
  const checked = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (endpoint) => endpoint.endsWith('/shopping') ? Response.json({ shopping: [
      { title, source: 'Romanova Shop', productId: '123', price: '2 800 UAH' },
      { title: 'Yellow sweater', source: 'Unknown merchant', productId: '321' }
    ] }) : Response.json({ organic: [{ title: 'Yellow sweater', link: otherUrl }] }),
    resolveProductLink: async (product, retailer) => {
      assert.equal(retailer.id, 'romanovashop.com');
      assert.equal(product.title, title);
      return { url, title };
    },
    readProductPage: async (product, _signal, country) => {
      assert.equal(country, 'UA');
      checked.push(product.url);
      const schema = { '@type': 'Product', url: product.url, offers: {
        '@type': 'Offer', availability: 'https://schema.org/InStock',
        shippingDetails: { shippingDestination: { addressCountry: country }, doesNotShip: product.url === otherUrl }
      } };
      return readProductMarkup(`<script type="application/ld+json">${JSON.stringify(schema)}</script>
        <div class="summary entry-summary">Матеріал: бавовна 100%<br>Колір: лимонний<br>Розмір: one size</div>`,
      new URL(product.url), country);
    }
  });
  const response = await searchLiveRetailers({ ...request, query: 'sweater', queryReviewed: true,
    requirements: { size: 'M', color: 'yellow' }, favoriteWebsites: [] }, { searchPublicWeb });
  assert.deepEqual(new Set(checked), new Set([url, otherUrl]));
  assert.equal(response.unresolvedLinks, 1);
  assert.equal(response.unverifiedShoppingCount, 0);
  assert.equal(response.excludedForDelivery, 1);
  assert.equal(response.unconfirmed.length, 1);
  const [listing] = response.unconfirmed;
  assert.equal(listing.url, url);
  // Without stock, photo or price the other offer stays visible only as a similar product.
  const unknownStock = response.similar.find(({ title }) => title === 'Yellow sweater');
  assert.equal(unknownStock.inStock, undefined);
  assert.ok(unknownStock.unconfirmedFields.includes('stock'));
  assert.deepEqual(listing.sizes, ['One size']);
  assert.deepEqual(listing.colors, ['yellow']);
  assert.equal(listing.material, '100% cotton');
  assert.equal(listing.inStock, true);
  assert.equal(listing.deliveryCountry, 'UA');
  assert.deepEqual(listing.delivery, { status: 'confirmed', scope: 'product', sourceUrl: url });
  assert.deepEqual(listing.unconfirmedFields, ['size']);
});

test('blocked Shopping links keep unknown stock unconfirmed, and explicit unavailable evidence wins', async () => {
  const verifiedLink = 'https://www.google.com/search?ibp=oshop&prds=catalogid:101&gl=ua&udm=28';
  const ids = ['confirmed', 'unknown', 'sold', 'wrong-offer', 'gone'];
  const url = (id) => `https://answear.ua/p/${id}`;
  const title = (id) => `Black sweater ${id}`;
  const seen = [];
  const search = createPublicSearch('test-search-key', {
    fetchResults: async (endpoint, { body }) => {
      const { q } = JSON.parse(body);
      seen.push(q);
      if (endpoint.endsWith('/shopping')) return Response.json({ shopping: [
        { title: title('confirmed'), source: 'Answear', link: verifiedLink, productId: '101' },
        ...ids.slice(1).map((id, index) => ({ title: title(id), source: 'Answear', link: url(id), productId: String(102 + index) }))
      ] });
      const entries = {
        [`${title('confirmed')} Answear`]: [{ title: title('confirmed') + ' ▻ купити у магазині', link: url('confirmed'), snippet: '999 грн · В наявності.' }],
        [`${title('sold')} Answear`]: [{ title: title('sold'), link: url('sold'), snippet: 'Black sweater. Нет в наличии.' }],
        [`${title('wrong-offer')} Answear`]: [{ title: title('wrong-offer'), link: url('other-variant'), snippet: 'In stock' }]
      };
      return Response.json({ organic: entries[q] ?? [] });
    },
    readProductPage: async (product) => ({ pageStatus: product.url === url('gone') ? 410 : 403 })
  });
  const result = await search({ query: 'black sweater', country: 'UA', currency: 'UAH', retailers: [], onlySelected: false });
  const offer = (id) => result.products.find(({ title: name }) => name.startsWith(title(id)));
  const stock = new Map(ids.filter(offer).map((id) => [title(id), [offer(id).verifiedStock, offer(id).stockSource]]));
  assert.deepEqual(stock.get(title('confirmed')), [true, 'google']);
  assert.equal(offer('confirmed').url, verifiedLink);
  for (const id of ['unknown', 'wrong-offer']) assert.deepEqual(stock.get(title(id)), [undefined, undefined]);
  for (const id of ['sold', 'gone']) assert.equal(stock.has(title(id)), false);
  assert.equal(result.unverifiedShoppingCount, 2);
  assert.ok(seen.includes(`${title('unknown')} Answear`));
  assert.ok(result.unavailableShopping.includes(url('sold')));
  assert.ok(result.unavailableShopping.includes(url('gone')));
});

test('photo criteria keep their texture hint on retry and prioritize matches of the garment and evidenced color', async () => {
  const calls = [];
  const product = (id, title, store = 'one', pageDetails) => ({
    title, url: `https://${store}.com.ua/product/${id}`, storeName: store, retailerId: `${store}.com.ua`, pageDetails
  });
  const result = await searchLiveRetailers({ ...request, query: '', queryReviewed: true, favoriteWebsites: [],
    requirements: { garment: 'dress', color: 'black', appearance: 'velvet-like fabric' } }, {
    minimumMatches: 6,
    searchPublicWeb: async ({ query }) => {
      calls.push(query);
      return { checked: true, products: [
        product('unclear-texture', 'Чорна сукня', 'two'),
        product('velvet', 'Чорна оксамитова сукня'),
        product('velour', 'Чорна велюрова сукня'),
        product('satin', 'Чорна атласна сукня'),
        product('pink', 'Рожева оксамитова сукня'),
        product('unclear-color', 'Оксамитова сукня'),
        product('wrong-garment', 'Чорна оксамитова спідниця')
      ] };
    }
  });
  assert.deepEqual(calls, ['чорна сукня оксамит', 'чорна сукня оксамит купити']);
  assert.deepEqual(result.unconfirmed.map(({ title }) => title), [
    'Чорна оксамитова сукня', 'Чорна велюрова сукня', 'Чорна сукня'
  ]);
  assert.deepEqual(result.similar.map(({ title, unconfirmedFields }) => [title, unconfirmedFields]), [
    ['Оксамитова сукня', ['stock', 'delivery', 'color']]
  ]);
});

test('delivery policy requires an explicit country-level shipping statement', () => {
  const url = 'https://romanovashop.com/delivery-and-payment/';
  assert.equal(policyDelivery('Доставка по всій Україні через Нову Пошту.', 'UA', url).status, 'confirmed');
  assert.equal(policyDelivery('Нова Пошта — 1–2 робочі дні.', 'UA', url), null);
  assert.equal(policyDelivery('We do not ship to Germany.', 'DE', url).status, 'unavailable');
  assert.equal(policyDelivery('Delivery to Germany is not available.', 'DE', url).status, 'unavailable');
  assert.equal(policyDelivery('There is no extra charge for delivery to Germany.', 'DE', url).status, 'confirmed');
  assert.equal(policyDelivery('Based in Ukraine and shipping to Germany.', 'UA', url), null);
  assert.equal(policyDelivery('We may ship to Poland. Contact us.', 'PL', url), null);
  assert.equal(policyDelivery('Чи є доставка по Україні?', 'UA', url), null);
  assert.equal(policyDelivery('Чи є доставка по Україні?\nТак, Новою Поштою.', 'UA', url).status, 'confirmed');
});

test('collapsed product panels supply shipping, listed sizes, and composition', () => {
  const url = new URL('https://store.com.ua/products/sweater');
  const page = readProductMarkup(`<html><head><meta property="og:type" content="product"></head><body>
    <h3><button aria-controls="shipping" aria-expanded="false">Доставка</button></h3>
    <div id="shipping" hidden aria-hidden="true">Доставляємо по Україні Новою Поштою.</div>
    <details><summary>Розміри</summary><p>XS S M</p></details>
    <button>Склад та догляд</button><div class="tab-pane" hidden><p>80% бавовна, 20% вовна</p></div>
    <details><summary>Таблиця розмірів</summary><p>XS S M L XL</p></details>
    <div hidden>We do not ship to Ukraine.</div>
    </body></html>`, url, 'UA');
  assert.deepEqual(page.sizes, ['XS', 'S', 'M']);
  assert.equal(page.material, '80% cotton, 20% wool');
  assert.deepEqual(page.delivery, { status: 'confirmed', sourceUrl: url.href, scope: 'product' });
});

test('a sparse first search adds distinct direct listings and rechecks the active filters', async () => {
  const calls = [];
  const product = (slug, amount, pageDetails) => ({
    title: 'Бежевий светр', url: `https://store.com.ua/product/${slug}`, storeName: 'Store',
    retailerId: 'store.com.ua', price: { amount, currency: 'UAH', startingAt: false }, pageDetails
  });
  const response = await searchLiveRetailers({ ...request, query: '', queryReviewed: true, favoriteWebsites: [],
    requirements: { garment: 'sweater', color: 'beige', maxPriceMinor: 150000 } }, {
    minimumMatches: 6,
    searchPublicWeb: async ({ query }) => {
      calls.push(query);
      return { checked: true, products: calls.length === 1 ? [product('first', 1000)] : [
        product('first', 1000, { sizes: ['M'] }), product('second', 1200), product('too-expensive', 2000)
      ] };
    }
  });
  assert.deepEqual(calls, ['бежевий светр', 'бежевий светр купити']);
  assert.deepEqual(response.unconfirmed.map(({ url }) => new URL(url).pathname), ['/product/first', '/product/second']);
  assert.deepEqual(response.unconfirmed[0].sizes, ['M']);
  assert.equal(response.excludedIndexed, 0);
  assert.equal(new URL(response.similar[0].url).pathname, '/product/too-expensive');
  assert.equal(response.similar[0].similarReason, 'The listed price is above your budget.');
});

test('paging counts eligible products, resumes from cached pages, and stops at the target or exhaustion', async () => {
  const calls = [];
  const offer = (id, title = 'Чорний светр', inStock = true) => ({
    title, link: `https://answear.ua/p/${id}`, price: '1 000 UAH', inStock
  });
  const shopping = [
    [offer('one'), offer('sold', 'Чорний светр', false)],
    [offer('one'), offer('wrong-color', 'Червоний светр'), offer('two')],
    [offer('three')]
  ];
  const searchPublicWeb = createSearchSnapshots(createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      const query = JSON.parse(body);
      const provider = url.endsWith('/shopping') ? 'shopping' : 'organic';
      calls.push([provider, query.page ?? 1, query.q]);
      return provider === 'shopping' ? Response.json({ shopping: shopping[(query.page ?? 1) - 1] ?? [] })
        : Response.json({ organic: [] });
    }
  }), { isSuccessful: (result) => result.checked, hasResults: (result) => result.products.length > 0 });
  const input = { ...request, query: 'чорний светр', queryReviewed: true, requirements: { color: 'black' }, favoriteWebsites: [] };
  const run = (targetCount) => searchLiveRetailers(validateSearch({ ...input, targetCount }, [], { live: true }), { searchPublicWeb });
  const urls = (result) => result.unconfirmed.map(({ url }) => new URL(url).pathname);

  const initial = await run(2);
  assert.deepEqual(urls(initial), ['/p/one', '/p/two']);
  assert.equal(initial.canSearchMore, true);
  assert.deepEqual(calls.map(([provider, page]) => [provider, page]), [['shopping', 1], ['organic', 1], ['shopping', 2]]);

  const expanded = await run(40);
  assert.deepEqual(urls(expanded), ['/p/one', '/p/two', '/p/three']);
  assert.equal(expanded.canSearchMore, false);
  assert.equal(expanded.unverifiedShoppingCount, 1);
  assert.deepEqual(calls.slice(3), [['shopping', 3, input.query]]);
  assert.throws(() => validateSearch({ ...input, targetCount: 41 }, [], { live: true }), /result count/);
});

test('pagination stops when the next provider page is empty', async () => {
  const requestedPages = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      const { page = 1 } = JSON.parse(body);
      if (url.endsWith('/search')) return Response.json({ organic: [] });
      requestedPages.push(page);
      return Response.json({ shopping: page === 1 ? [{
        title: 'Black sweater', link: 'https://answear.ua/p/sweater', inStock: true
      }] : [] });
    }
  });
  const result = await searchLiveRetailers({ ...request, query: 'black sweater', requirements: {}, favoriteWebsites: [],
    targetCount: 5 }, { searchPublicWeb });
  assert.deepEqual(requestedPages, [1, 2]);
  assert.equal(result.unconfirmed.length, 1);
  assert.equal(result.canSearchMore, false);
});

test('a strict wool search retries with the requested percentage and labels one-filter alternatives', async () => {
  const queries = [];
  const url = 'https://store.com.ua/product/red-sweater/';
  const page = readProductMarkup(`<html><head><meta property="og:type" content="product"></head><body>
    <fieldset><legend>Розмір</legend><label for="size-s">S</label><input id="size-s" type="radio" name="size">
      <label for="size-m">M</label><input id="size-m" type="radio" name="size" disabled></fieldset>
    </body></html>`, new URL(url));
  assert.deepEqual(page.sizes, ['S']);
  assert.deepEqual(page.unavailableSizes, ['M']);
  const product = (suffix, material, sizes = {}, amount = 2200) => ({
    title: 'Червоний светр', retailerId: 'store.com.ua', storeName: 'Store', url: url + suffix,
    price: { amount, currency: 'UAH', startingAt: false }, pageDetails: { ...sizes, material }
  });
  const result = await searchLiveRetailers({ ...request, query: 'sweater red , wool 100%', queryReviewed: true, favoriteWebsites: [],
    requirements: { size: 'M', color: 'red', maxPriceMinor: 300000, fabric: { fiber: 'wool', minPercent: 100 } } }, {
    minimumMatches: 6,
    searchPublicWeb: async ({ query }) => {
      queries.push(query);
      return { checked: true, products: queries.length === 1 ? [product('polyamide', 'Поліамід')] : [
        product('pure', '100% wool', page), product('blend', '50% wool, 50% acrylic', { sizes: ['M'] }),
        product('over-budget', '50% wool, 50% acrylic', { sizes: ['M'] }, 3500)
      ] };
    }
  });
  assert.match(queries[1], /100% вовна/u);
  assert.deepEqual(result.discovery, []);
  assert.deepEqual(result.unconfirmed, []);
  assert.deepEqual(result.similar.map(({ similarReason }) => similarReason), [
    'Size M is listed as unavailable.', 'Contains 50% wool. Your minimum is 100%.'
  ]);
});

test('HTML product microdata restores published prices, photos, and composition without JSON-LD', () => {
  const url = new URL('https://store.com.ua/p/linen-sweater');
  const details = readProductMarkup(`<html><head>
      <meta property="og:image" content="https://cdn.store.com.ua/card.webp">
      <meta name="description" content="Повсякденний светр. %60 Льон %40 Бавовна">
    </head><body><main itemscope itemtype="http://schema.org/Product">
      <link itemprop="image" href="/images/sweater.webp">
      <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
        <meta itemprop="price" content="590.00"><meta itemprop="priceCurrency" content="UAH">
        <link itemprop="availability" href="https://schema.org/InStock">
      </div>
      <table><tr><th>Розмір</th><td>XS / S / M / L</td></tr></table>
    </main></body></html>`, url);
  assert.equal(details.isProduct, true);
  assert.deepEqual(details.price, { amount: 590, currency: 'UAH', startingAt: false });
  assert.deepEqual(details.imageUrls, ['https://store.com.ua/images/sweater.webp', 'https://cdn.store.com.ua/card.webp']);
  assert.deepEqual(details.sizes, ['XS', 'S', 'M', 'L']);
  assert.equal(details.material, '60% linen, 40% cotton');
  assert.equal(details.inStock, true);
});

test('product Open Graph prices and images work without microdata and category cards are excluded', () => {
  const url = new URL('https://store.com.pl/shop/product');
  const product = readProductMarkup(`<html><head>
      <meta property="og:type" content="product"><meta property="og:image" content="/images/sweater.webp">
      <meta property="product:price:amount" content="89.90"><meta property="product:price:currency" content="PLN">
    </head></html>`, url);
  assert.equal(product.price.amount, 89.9);
  assert.equal(product.price.currency, 'PLN');
  assert.equal(product.imageUrl, 'https://store.com.pl/images/sweater.webp');
  const category = readProductMarkup(`<html><head><meta property="og:type" content="article">
    <script type="application/ld+json">{"@type":"Product","offers":{"@type":"AggregateOffer","lowPrice":"80","priceCurrency":"PLN"}}</script>
    </head><body><div itemscope itemtype="https://schema.org/Product"></div>
    <div itemscope itemtype="https://schema.org/Product"></div></body></html>`, url);
  assert.equal(category.isCategory, true);
});

test('generated search queries stay local and precise criteria still reject contradicting products', async () => {
  let sent;
  const response = await searchLiveRetailers({ ...request, query: '', queryReviewed: true, favoriteWebsites: [],
    requirements: { garment: 'sweater', audience: 'women', color: 'beige', size: 'M', maxPriceMinor: 150000,
      fabric: { fiber: 'cotton', minPercent: 100 } } }, {
    searchPublicWeb: async ({ query, requirements }) => {
      sent = { query, requirements };
      return { checked: true, products: [
        { title: 'Жіночий бежевий светр', url: 'https://store.com.ua/p/sweater', storeName: 'Store', retailerId: 'store.com.ua',
          price: { amount: 500, currency: 'UAH', startingAt: false }, pageDetails: { material: '100% acrylic' } }
      ] };
    }
  });
  assert.equal(sent.query, 'жіночий бежевий светр');
  assert.deepEqual(sent.requirements.fabric, { fiber: 'cotton', minPercent: 100 });
  assert.deepEqual(response.unconfirmed, []);
});

test('an exact Shopping offer fills an organic product card without replacing the retailer link', async () => {
  const url = 'https://answear.ua/p/cream-sweater';
  const photo = 'https://images.answear.ua/sweater.webp';
  const search = createPublicSearch('test-search-key', {
    resolveProductLink: async () => null,
    readProductPage: async () => ({}),
    fetchResults: async (endpoint, { body }) => {
      const { q } = JSON.parse(body);
      if (endpoint.endsWith('/search')) return Response.json({ organic: [
        { title: 'Cream sweater | Answear', link: url },
        { title: 'Beige sweater', link: 'https://answear.ua/p/beige-sweater' }
      ] });
      return Response.json({ shopping: q.startsWith('Cream sweater') ? [
        { title: 'Cream sweater', source: 'Answear', productId: '1000', price: '999 UAH', imageUrl: photo }
      ] : [] });
    }
  });
  const response = await search({ query: 'sweaters', country: 'UA', retailers: [], onlySelected: false });
  assert.equal(response.incompleteCount, 1);
  const [enriched, incomplete] = response.products;
  assert.deepEqual([enriched.url, enriched.imageUrl, enriched.price.amount], [url, photo, 999]);
  assert.equal(incomplete.url, 'https://answear.ua/p/beige-sweater');
  assert.equal(incomplete.incompleteDetails, true);
});

test('confirmed matches lead while identifiable retailer listings with sparse details remain visible', async () => {
  const retailerUrl = (id) => `https://answear.ua/p/${id}`;
  const candidates = [['Black dress with embroidery size M', 'exact'], ['Black dress', 'minimal'],
    ['Black dress with embroidery size S', 'other-size'], ['Blue dress', 'wrong-color'], ['Black dress', 'sold']];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    resolveProductLink: async () => null,
    fetchResults: async (endpoint) => endpoint.endsWith('/shopping') ? Response.json({ shopping: [] }) :
      Response.json({ organic: candidates.map(([title, id]) => ({ title, link: retailerUrl(id) })) }),
    readProductPage: async ({ url }) => {
      if (url === retailerUrl('sold')) return { isProduct: true, inStock: false };
      if (url !== retailerUrl('exact') && url !== retailerUrl('other-size')) return { isProduct: true };
      return { isProduct: true, inStock: true, price: { amount: 900, currency: 'UAH' },
        delivery: { status: 'confirmed', sourceUrl: url, scope: 'product' } };
    }
  });
  const result = await searchLiveRetailers({ ...request, query: 'black dress', queryReviewed: true, targetCount: 1,
    favoriteWebsites: ['https://answear.ua'], requirements: { size: 'M', color: 'black', maxPriceMinor: 100000, features: ['embroidery'] }
  }, { searchPublicWeb });
  assert.deepEqual(result.discovery.map(({ url }) => url), [retailerUrl('exact')]);
  assert.deepEqual(result.unconfirmed, []);
  assert.deepEqual(result.similar.map(({ url }) => url), [retailerUrl('minimal'), retailerUrl('other-size')]);
  assert.deepEqual(result.similar[0].unconfirmedFields, ['stock', 'delivery', 'size', 'budget', 'features', 'photo', 'price']);
  assert.match(result.similar[1].similarReason, /You asked for M/);
  assert.equal(result.similar[1].unconfirmedFields, undefined);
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

test('a priced Answear listing can recover its exact product thumbnail without changing the product link', async () => {
  const url = 'https://answear.ua/p/black-jeans';
  const photo = 'https://images.answear.ua/black-jeans.webp';
  const search = createPublicSearch('test-search-key', {
    resolveProductLink: async () => null,
    readProductPage: async () => ({}),
    fetchResults: async (endpoint, { body }) => {
      const { q } = JSON.parse(body);
      if (endpoint.endsWith('/search')) return Response.json({ organic: [{ title: 'Black jeans', link: url, price: '999 UAH' }] });
      return Response.json({ shopping: q.startsWith('Black jeans') ? [
        { title: 'Other jeans', link: 'https://answear.ua/p/other-jeans', thumbnail: 'https://images.answear.ua/other.webp' },
        { title: 'Black jeans', link: url, thumbnail: photo }
      ] : [] });
    }
  });
  const response = await search({ query: 'jeans', country: 'UA', retailers: [], onlySelected: false });
  assert.deepEqual(response.products.map(({ url, imageUrl, price }) => [url, imageUrl, price.amount]), [[url, photo, 999]]);
});

test('product markup includes retailer image links and lazy product photos', () => {
  const page = readProductMarkup(`<html><head>
    <meta property="og:type" content="product"><link rel="image_src" href="/main.webp">
    <meta name="twitter:image:src" content="/fallback.webp"></head><body>
    <main itemscope itemtype="https://schema.org/Product">
      <h1 itemprop="name">Jeans</h1><img itemprop="image" data-src="/lazy.webp" src="/placeholder.png">
    </main></body></html>`, 'https://answear.ua/p/black-jeans', 'UA');
  assert.deepEqual(page.imageUrls, ['https://answear.ua/lazy.webp', 'https://answear.ua/fallback.webp', 'https://answear.ua/main.webp']);
});

test('size variants of one product become one offer, while short identical titles stay apart', async () => {
  const offers = [
    ['Жіноча біла лляна сорочка Білий 36 Gant 4300623', '1'], ['Жіноча біла лляна сорочка Білий 38 Gant 4300623', '2'],
    ['Сорочка жіноча лляна 23047 білого кольору-XL', '3'], ['Сорочка жіноча лляна 23047 білого кольору-S', '4'],
    ['Біла сорочка', '5'], ['Біла сорочка', '6'],
    ['Джинси жіночі Fashion темно-сині зі стразами широкі', '7'], ['Джинси жіночі Fashion темно-сині зі стразами широкі', '8']
  ];
  const search = createPublicSearch('test-search-key', {
    fetchResults: async (endpoint) => endpoint.endsWith('/shopping')
      ? Response.json({ shopping: offers.map(([title, id]) => ({ title, source: 'md-fashion.ua', productId: id, price: '1 000 UAH', inStock: true })) })
      : Response.json({ organic: [] })
  });
  const result = await search({ query: 'біла лляна сорочка', country: 'UA', currency: 'UAH', retailers: [], onlySelected: false });
  assert.deepEqual(result.products.map(({ title }) => title), [offers[0][0], offers[2][0], 'Біла сорочка', 'Біла сорочка', offers[6][0]]);
});

test('size variants written after a separator or as words are one offer', async () => {
  const titles = ['Pure White Linen Shirt for Women | Lightweight & Trendy XL', 'Pure White Linen Shirt for Women | Lightweight & Trendy L',
    'Atheer Shirt White Women Extra Large', 'Atheer Shirt White Women Large'];
  const search = createPublicSearch('test-search-key', {
    fetchResults: async (endpoint) => endpoint.endsWith('/shopping')
      ? Response.json({ shopping: titles.map((title, index) => ({ title, source: 'Sylora', productId: String(index + 1), price: '700 UAH' })) })
      : Response.json({ organic: [] })
  });
  const result = await search({ query: 'white linen shirt', country: 'UA', currency: 'UAH', retailers: [], onlySelected: false });
  assert.deepEqual(result.products.map(({ title }) => title), [titles[0], titles[2]]);
});
