import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLiveRetailers } from '../src/live-search.js';
import { createPublicSearch } from '../src/public-search.js';
import { readProductMarkup } from '../src/indexed-product-details.js';
import { policyDelivery } from '../src/delivery-evidence.js';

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

test('indexed cards merge snippets and retailer variants, and filter by department', async () => {
  const calls = [];
  const sku = 'https://answear.ua/p/womens-jeans';
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      calls.push(JSON.parse(body).q);
      return url.endsWith('/shopping') ? Response.json({ shopping: [
        { title: 'Jeans', link: sku, price: '2 100 UAH' },
        { title: "Men’s jeans", link: 'https://answear.ua/p/mens-jeans' },
        { title: 'Unisex jeans', link: 'https://answear.ua/p/unisex-jeans' },
        { title: 'Straight cotton jeans', link: 'https://answear.ua/p/straight-jeans' }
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

test('a plain retailer detail lookup adds direct cards when Shopping has no product links', async () => {
  const calls = [];
  const searchPublicWeb = createPublicSearch('test-search-key', {
    fetchResults: async (url, { body }) => {
      const { q } = JSON.parse(body);
      calls.push(q);
      if (url.endsWith('/shopping')) return Response.json({ shopping: [
        { title: 'Straight jeans', source: 'Answear', productId: '123' }
      ] });
      return Response.json({ organic: q.includes('розмір ціна') ? [
        { title: 'Straight jeans', link: 'https://answear.ua/p/jeans', snippet: 'Sizes: 36, 38.' }
      ] : [] });
    },
    readProductPage: async () => { throw new Error('Retailer request denied'); }
  });
  const response = await searchLiveRetailers({ ...request, query: 'straight jeans', queryReviewed: true,
    requirements: {}, favoriteWebsites: ['https://answear.ua'] }, { searchPublicWeb });
  assert.deepEqual(calls, ['straight jeans Answear', 'straight jeans Answear', 'straight jeans Answear розмір ціна']);
  assert.equal(response.unconfirmed.length, 1);
  assert.equal(response.unconfirmed[0].url, 'https://answear.ua/p/jeans');
  assert.deepEqual(response.unconfirmed[0].sizes, ['36', '38']);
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
  assert.equal(response.excludedForDelivery, 1);
  assert.equal(response.unconfirmed.length, 1);
  const [listing] = response.unconfirmed;
  assert.equal(listing.url, url);
  assert.deepEqual(listing.sizes, ['One size']);
  assert.deepEqual(listing.colors, ['yellow']);
  assert.equal(listing.material, '100% cotton');
  assert.equal(listing.inStock, true);
  assert.equal(listing.deliveryCountry, 'UA');
  assert.deepEqual(listing.delivery, { status: 'confirmed', scope: 'product', sourceUrl: url });
  assert.deepEqual(listing.unconfirmedFields, ['size']);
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
  assert.deepEqual(calls, ['бежеві светр', 'бежеві светр купити']);
  assert.deepEqual(response.unconfirmed.map(({ url }) => new URL(url).pathname), ['/product/first', '/product/second']);
  assert.deepEqual(response.unconfirmed[0].sizes, ['M']);
  assert.equal(response.excludedIndexed, 1);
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
  assert.equal(sent.query, 'жіночий бежеві светр');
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
  assert.deepEqual(response.products.map(({ url, imageUrl, price }) => [url, imageUrl, price.amount]), [[url, photo, 999]]);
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
