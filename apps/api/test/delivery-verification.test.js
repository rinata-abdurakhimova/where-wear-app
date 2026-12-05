import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { createDeliveryJobs } from '../src/delivery-jobs.js';
import { createDeliveryVerifier, matchesLocalStorefront } from '../src/delivery-verification.js';

const hmPolicy = 'https://www2.hm.com/pl_pl/customer-service/legal-and-privacy/terms-and-conditions.html';
const hmShopCard = (id) => ({
  id, storeName: 'H&M PL', url: 'https://www.google.com/search?prds=catalogid:' + id,
  googleShopping: true
});
const page = (url, body, language = 'pl') => ({
  url, html: `<!doctype html><html lang="${language}"><body><main>${body}</main></body></html>`
});

test('one current retailer policy is shared by Shopping cards in a search and reread for the next search', async () => {
  let text = 'Musisz mieć także działający adres e-mail oraz podać adres dostawy na terenie Polski.';
  const visits = [];
  const forSearch = createDeliveryVerifier({
    readPage: async (url) => {
      visits.push(url.href);
      return url.href === hmPolicy ? page(url, text) : null;
    }
  });

  const verify = forSearch('PL', AbortSignal.timeout(1000));
  const checks = await Promise.all([1, 2, 3, 4, 5].map((id) => verify(hmShopCard(id))));
  assert.deepEqual(visits, [hmPolicy]);
  assert.ok(checks.every((check) => check?.status === 'confirmed' && check.scope === 'retailer'
    && check.sourceUrl === hmPolicy && check.quote === text));

  text = 'Nie przyjmujemy zamówień w tym sklepie.';
  const nextSearch = forSearch('PL', AbortSignal.timeout(1000));
  assert.equal(await nextSearch(hmShopCard(1)), null);
  assert.equal(visits.filter((url) => url === hmPolicy).length, 2);
  assert.equal(visits.some((url) => url.includes('google.com')), false);
});

test('grounded discovery accepts official multilingual evidence and discards fabricated or mismatched evidence', async () => {
  const policy = 'https://www.example-shop.fr/livraison';
  const quote = 'Nous livrons les commandes en Belgique.';
  let result = { status: 'confirmed', quote };
  const visits = [];
  const forSearch = createDeliveryVerifier({
    useGemini: true,
    search: async () => 'https://shopping-other.fr/livraison\n' + policy,
    readPage: async (url) => {
      visits.push(url.href);
      return url.href === policy ? page(url, '<p>' + quote + '</p>', 'fr') : null;
    },
    ask: async () => result
  });
  const listing = { storeName: 'Example Shop', retailerId: 'example-shop.fr', url: 'https://www.google.com/search' };
  const verify = (country) => forSearch(country, AbortSignal.timeout(1000))(listing);

  assert.deepEqual(await verify('BE'), { status: 'confirmed', quote, scope: 'retailer', sourceUrl: policy });
  assert.equal(await verify('PL'), null);
  assert.ok(!visits.some((url) => url.includes('shopping-other.fr')));
  result = { status: 'confirmed', quote: 'Nous livrons gratuitement les commandes en Belgique.' };
  assert.equal(await verify('BE'), null);
});

test('a direct marketplace offer uses its own shipping data, never the marketplace-wide policy', async () => {
  const productBody = (availability) => '<script type="application/ld+json">' + JSON.stringify({
    '@type': 'Product', name: 'Black jeans', offers: {
      '@type': 'Offer', shippingDetails: {
        '@type': 'OfferShippingDetails', doesNotShip: !availability,
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PL' }
      }
    }
  }) + '</script>';
  const visits = [];
  const forSearch = createDeliveryVerifier({
    useGemini: true,
    search: async () => assert.fail('A shared marketplace policy cannot confirm an individual item.'),
    readPage: async (url) => {
      visits.push(url.href);
      return page(url, productBody(url.pathname.endsWith('123456789001')));
    }
  });
  const check = forSearch('PL', AbortSignal.timeout(1000));
  const ebay = (id) => ({
    ...hmShopCard(id), storeName: 'eBay',
    retailerUrl: 'https://www.ebay.com/itm/' + id
  });
  const [first, second, noDirectLink] = await Promise.all([
    check(ebay('123456789001')), check(ebay('123456789002')),
    check({ ...hmShopCard(3), storeName: 'eBay' })
  ]);

  assert.equal(first?.scope, 'product');
  assert.equal(first?.status, 'confirmed');
  assert.equal(second?.status, 'unavailable');
  assert.equal(noDirectLink, null);
  assert.equal(visits.length, 2);
});

test('blocked retailer pages can use a retrieved official URL and retain its evidence source', async () => {
  const calls = [];
  const verifiedQuote = 'Musisz mieć także działający adres e-mail oraz podać adres dostawy na terenie Polski.';
  const forSearch = createDeliveryVerifier({
    useGemini: true,
    readPage: async () => null,
    search: async () => '',
    extractUrl: async ({ url }) => {
      calls.push(url);
      return { status: 'confirmed', quote: verifiedQuote };
    }
  });
  const check = forSearch('PL', AbortSignal.timeout(1000));
  const [first, second] = await Promise.all([check(hmShopCard(1)), check(hmShopCard(2))]);
  assert.deepEqual(calls, [hmPolicy]);
  assert.deepEqual(first, {
    status: 'confirmed', scope: 'retailer', quote: verifiedQuote, sourceUrl: hmPolicy, retrievedVia: 'google'
  });
  assert.deepEqual(second, first);
});

test('Polish policies can be verified anew without Gemini when the retailer blocks direct requests', async () => {
  let attempts = 0;
  const clause = 'Musisz mieć także działający adres e-mail oraz podać adres dostawy na terenie Polski.';
  const verifySearch = createDeliveryVerifier({
    readPage: async () => null,
    readPolicyText: async (url) => {
      if (url.href !== hmPolicy) return null;
      attempts++;
      return attempts === 1 ? '**' + clause + '**' : null;
    }
  });
  const first = verifySearch('PL', AbortSignal.timeout(1000));
  const evidence = await Promise.all([first(hmShopCard(1)), first(hmShopCard(2))]);
  assert.equal(attempts, 1);
  assert.ok(evidence.every((proof) => proof.status === 'confirmed' && proof.retrievedVia === 'reader'));
  assert.equal(await verifySearch('PL', AbortSignal.timeout(1000))(hmShopCard(1)), null);
  assert.equal(attempts, 2);
});

test('localized storefronts verify several countries without applying a policy to a different market', async () => {
  const pages = new Map([
    ['https://www2.hm.com/de_de/customer-service/shipping-and-delivery.html',
      'H&M bearbeitet alle Bestellungen mit größter Sorgfalt und liefert – abhängig von der gewählten Lieferoption – an eine Privatadresse, einen Paketshop oder eine DHL-Packstation innerhalb Deutschlands.'],
    ['https://www2.hm.com/en_gb/customer-service/legal-and-privacy/terms-and-conditions.html',
      'You must also have a valid email address and a delivery address in the UK, Jersey and Guernsey.'],
    ['https://www.zalando.fr/legal', 'Nous livrons exclusivement en France Métropolitaine, en Corse et à Monaco.'],
    ['https://www.zalando.nl/zalando-terms', 'Wij leveren alleen binnen Nederland.'],
    ['https://www.cropp.com/pl/pl/terms', 'Dostawy towaru realizowane są jedynie na terenie Polski.'],
    ['https://www.housebrand.com/pl/pl/terms', 'Dostawy realizowane są jedynie na terenie Polski.']
  ]);
  const verify = createDeliveryVerifier({ readPage: async () => null, readPolicyText: async (url) => pages.get(url.href) });
  const card = (storeName) => ({ storeName, googleShopping: true, url: 'https://www.google.com/search' });
  for (const [country, store] of [['DE', 'H&M Germany'], ['GB', 'H&M UK'], ['FR', 'Zalando.fr'],
    ['NL', 'Zalando'], ['PL', 'Cropp'], ['PL', 'House Poland']]) {
    const proof = await verify(country, AbortSignal.timeout(1000))(card(store));
    assert.equal(proof?.status, 'confirmed', country + ' ' + store);
    if (country === 'FR') assert.equal(proof.limitedArea, true);
  }
  assert.equal(await verify('GB', AbortSignal.timeout(1000))(card('H&M Germany')), null);
  assert.equal(await verify('DE', AbortSignal.timeout(1000))(card('Cropp Poland')), null);
  assert.equal(matchesLocalStorefront(card('example.pl'), 'PL'), true);
  assert.equal(matchesLocalStorefront(card('example.pl'), 'DE'), false);
  assert.equal(matchesLocalStorefront(card('eBay.pl'), 'PL'), false);
  assert.equal(await verify('PL', AbortSignal.timeout(1000))(card('example.pl')), null);
});

test('direct official text can verify a country outside the named retailer markets', async () => {
  const product = 'https://www.shopname.com/products/jeans';
  const source = 'https://www.shopname.com/delivery';
  const verify = createDeliveryVerifier({
    readPage: async (url) => url.href === source ? page(url, '<h1>Shipping</h1><p>We ship orders to New Zealand.</p>', 'en') :
      page(url, `<a href="${source}">Delivery</a>`, 'en')
  });
  assert.equal((await verify('NZ', AbortSignal.timeout(1000))({ url: product, storeName: 'ShopName' }))?.status, 'confirmed');
  assert.equal(await verify('JP', AbortSignal.timeout(1000))({ url: product, storeName: 'ShopName' }), null);
});

test('the search route returns the original order before delivery finishes, and each request gets a new job', async (t) => {
  const source = Object.freeze({
    mode: 'live', country: 'PL', discovery: Object.freeze([hmShopCard('2'), hmShopCard('1')]),
    unconfirmed: [], similar: []
  });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const jobs = createDeliveryJobs({ forSearch: () => async () => gate });
  const server = createApp({ searchLive: async () => source, deliveryJobs: jobs }).listen(0, '127.0.0.1');
  t.after(() => { release(null); server.close(); });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const search = () => fetch(base + '/api/search', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ country: 'PL', currency: 'PLN', query: 'czarne dżinsy' }),
    signal: AbortSignal.timeout(1000)
  }).then((response) => response.json());

  const first = await search();
  assert.deepEqual(first.discovery.map(({ deliveryPolicyUrl, localStorefront, ...listing }) => {
    assert.equal(deliveryPolicyUrl, hmPolicy);
    assert.equal(localStorefront, true);
    return listing;
  }), source.discovery);
  assert.ok(first.deliveryCheckId);
  const resultUrl = base + '/api/delivery-checks/' + first.deliveryCheckId;
  assert.deepEqual(await fetch(resultUrl).then((response) => response.json()), { done: false, updates: [] });
  const second = await search();
  assert.notEqual(first.deliveryCheckId, second.deliveryCheckId);

  const proof = { scope: 'retailer', status: 'confirmed', sourceUrl: hmPolicy };
  release(proof);
  let result;
  for (let attempt = 0; attempt < 20 && !result?.done; attempt++) {
    result = await fetch(resultUrl).then((response) => response.json());
    if (!result.done) await delay(10);
  }
  assert.deepEqual(result, { done: true, updates: [['2', proof], ['1', proof]] });
  assert.deepEqual(source.discovery.map((listing) => listing.id), ['2', '1']);
  assert.equal((await fetch(base + '/api/delivery-checks/unknown')).status, 404);
});

test('localized policy discovery checks a Shopping merchant with no product URL once per search', async () => {
  const policy = 'https://help.sunnyridge.com.au/shipping';
  const lookups = [];
  const visits = [];
  const makeCheck = createDeliveryVerifier({
    findPolicyUrls: async ({ country, query }) => {
      lookups.push({ country, query });
      return ['https://wrongbrand.com.au/shipping', policy];
    },
    readPage: async (url) => {
      visits.push(url.href);
      return null;
    },
    readPolicyText: async (url) => url.href === policy ? '## Delivery\nWe ship orders throughout Australia.' : null
  });
  const australia = (id) => ({ ...hmShopCard(id), storeName: 'Sunny Ridge Australia' });
  const search = makeCheck('AU', AbortSignal.timeout(1000));
  const proofs = await Promise.all([search(australia(1)), search(australia(2))]);
  assert.ok(proofs.every((proof) => proof?.status === 'confirmed' && proof.sourceUrl === policy && proof.scope === 'retailer'));
  assert.equal(lookups.length, 1);
  assert.match(lookups[0].query, /Australia shipping delivery/);
  assert.deepEqual(visits, [policy]);
  assert.equal(await makeCheck('NZ', AbortSignal.timeout(1000))(australia(3)), null);
  assert.equal(lookups.length, 2);
});

test('a destination-specific delivery page is checked even when the storefront has many generic help links', async () => {
  const homepage = 'https://www.samplefashion.pl/';
  const policy = 'https://www.samplefashion.pl/dostawa';
  const copy = 'Zamówienia wysyłamy na terenie Polski.';
  const verifier = createDeliveryVerifier({
    findPolicyUrls: async () => ['https://another-shop.pl/dostawa', policy],
    readPage: async (url) => {
      if (url.href === policy) return page(url, '<p>' + copy + '</p>');
      if (url.href === homepage) return page(url,
        ['legal', 'terms', 'faq', 'aide', 'conditions'].map((path) => '<a href="/' + path + '">' + path + '</a>').join(''));
      return null;
    }
  });
  const listing = { storeName: 'samplefashion.pl', url: homepage, googleShopping: true };
  assert.deepEqual(await verifier('PL', AbortSignal.timeout(1000))(listing), {
    status: 'confirmed', quote: copy, scope: 'retailer', sourceUrl: policy
  });
  assert.equal(await verifier('DE', AbortSignal.timeout(1000))(listing), null);
});
