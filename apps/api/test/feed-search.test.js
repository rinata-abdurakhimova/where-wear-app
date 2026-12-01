import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { refreshFeed } from '../src/feed-import.js';
import { createFeedCatalogReader, readFeedSettings } from '../src/feed-store.js';
import { interpretCatalog } from '../src/interpret-catalog.js';
import { searchLiveRetailers } from '../src/live-search.js';

const header = 'offer_id,item_group_id,variant_id,name,url,price,currencyId,size,color,material,availability,ships_to_market,updated_at';
const request = {
  country: 'UA', currency: 'UAH', query: 'червоний светр', preferences: [],
  requirements: { size: 'M', color: 'red', maxPriceMinor: 250000, fabric: { fiber: 'cotton', minPercent: 100 } },
  favoriteWebsites: ['https://answear.ua']
};

async function setup(t, sources) {
  const directory = await mkdtemp(join(tmpdir(), 'wherewear-feed-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const configPath = join(directory, 'feeds.json');
  const env = { WHERE_WEAR_FEEDS_FILE: configPath, WHERE_WEAR_CATALOG_DIR: join(directory, 'snapshots') };
  await writeFile(configPath, JSON.stringify({ sources }));
  const settings = await readFeedSettings(env);
  return { ...settings, env, loadFeedCatalogs: createFeedCatalogReader(settings) };
}

test('imports a local CSV, evaluates individual variants, and shows missing required data separately', async (t) => {
  const { directory, sources, loadFeedCatalogs } = await setup(t, [
    { id: 'answear-ua', country: 'UA', retailerId: 'answear.ua', path: 'answear.csv' }
  ]);
  const source = sources[0];
  const rows = [
    'red-s,p1,s-red,Светр,https://answear.ua/p/sweater,2200,UAH,S,червоний,100% бавовна,true,true,',
    'blue-m,p1,m-blue,Светр,https://answear.ua/p/sweater,2400,UAH,M,синій,100% бавовна,true,true,',
    'red-m,p1,m-red,"Светр, вільний крій",https://answear.ua/p/sweater,2500,UAH,M,червоний,100% бавовна,true,true,',
    'unknown,p2,m,"Светр\nз візерунком",https://answear.ua/p/pattern,1999,UAH,M,red,,in_stock,,',
    'blend,p3,m,Светр,https://answear.ua/p/blend,2100,UAH,M,red,"95% бавовна, 5% поліестер",true,true,',
    'unshippable,p4,m,Светр,https://answear.ua/p/no-shipping,2100,UAH,M,red,100% бавовна,true,false,',
    'external,p5,m,Светр,https://another-store.example.com/p/sweater,2100,UAH,M,red,100% бавовна,true,true,',
    'mixed,p6,m,Светр,https://answear.ua/p/options,2100,UAH,S | M,red | blue,100% бавовна,true,true,'
  ];
  await writeFile(source.path, '\uFEFF' + [header, ...rows].join('\r\n'));
  assert.deepEqual(await refreshFeed(directory, source), { id: 'answear-ua', count: 7 });

  const response = await searchLiveRetailers(request, { loadFeedCatalogs });
  assert.equal(response.discovery.length, 1);
  assert.equal(response.discovery[0].variantId, 'm-red');
  assert.equal(response.discovery[0].title, 'Светр, вільний крій');
  assert.deepEqual(response.discovery[0].price, { amount: 2500, currency: 'UAH', startingAt: false });
  assert.equal(response.discovery[0].deliveryCountry, 'UA');
  assert.equal(response.catalogsChecked, 1);
  assert.deepEqual(response.unconfirmed.map(({ unconfirmedFields }) => unconfirmedFields), [['variant'], ['delivery', 'fabric']]);
  assert.deepEqual(response.similar.map(({ url }) => url), ['https://answear.ua/p/blend']);
  assert.equal(response.retailers[0].searchUrl, undefined);
});

test('a remote 403 preserves the snapshot and stale prices and stock lose their confirmation', async (t) => {
  const { directory, sources, env, loadFeedCatalogs } = await setup(t, [
    { id: 'answear-ua', country: 'UA', retailerId: 'answear.ua', urlEnv: 'ANSWEAR_FEED_URL', staleAfterHours: 1 },
    { id: 'reserved-ua', country: 'UA', retailerId: 'reserved.com', path: 'reserved.csv' }
  ]);
  const [answear, reserved] = sources;
  env.ANSWEAR_FEED_URL = 'https://feeds.example.com/feed.csv?token=test-token';
  const answearCsv = [header, 'a,p1,m,Светр,https://answear.ua/p/sweater,2500,UAH,M,red,100% бавовна,true,true,'].join('\n');
  await writeFile(reserved.path, [header, 'r,p1,m,Светр,https://www.reserved.com/ua/uk/sweater,2300,UAH,M,red,100% бавовна,true,true,'].join('\n'));
  const readApprovedFeed = async (url, options) => {
    assert.equal(url.hostname, 'feeds.example.com');
    assert.equal(options.redirect, 'error');
    return new Response(answearCsv);
  };
  assert.equal((await refreshFeed(directory, answear, { env, fetchFeed: readApprovedFeed })).count, 1);
  assert.equal((await refreshFeed(directory, reserved)).count, 1);
  const failed = await refreshFeed(directory, answear, {
    env, fetchFeed: async () => new Response('Upstream details with test-token', { status: 403 })
  });
  assert.match(failed.issue, /HTTP 403/);
  assert.doesNotMatch(failed.issue, /test-token/);

  const favoriteWebsites = ['https://answear.ua', 'https://www.reserved.com'];
  const fresh = await searchLiveRetailers({ ...request, favoriteWebsites }, { loadFeedCatalogs });
  assert.equal(fresh.discovery.length, 2);
  assert.match(fresh.retailers[0].issue, /HTTP 403/);

  const later = Date.now() + 2 * 60 * 60 * 1000;
  const aged = await searchLiveRetailers({ ...request, favoriteWebsites }, {
    loadFeedCatalogs: (country) => loadFeedCatalogs(country, later)
  });
  assert.deepEqual(aged.discovery.map(({ storeName }) => storeName), ['Reserved']);
  assert.equal(aged.unconfirmed.length, 1);
  assert.deepEqual(aged.unconfirmed[0].unconfirmedFields, ['stock', 'budget']);
  assert.equal(aged.unconfirmed[0].price, null);
  assert.equal(aged.unconfirmed[0].inStock, null);
  assert.equal(new URL(aged.retailers[0].searchUrl).hostname, 'www.google.com');

  assert.equal((await refreshFeed(directory, answear, { env, fetchFeed: readApprovedFeed })).count, 1);
  assert.deepEqual((await loadFeedCatalogs('UA')).get('answear.ua').issues, []);
});

test('all eight stores use their imported catalog or offer a store-specific Google link', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected upstream fetch'));
  const favoriteWebsites = ['https://answear.ua', 'https://www.reserved.com', 'https://intertop.ua',
    'https://modnakasta.ua', 'https://kasta.ua', 'https://rozetka.com.ua', 'https://shop.mango.com',
    'https://www.zara.com', 'https://www2.hm.com'];
  const response = await searchLiveRetailers({ ...request, favoriteWebsites });
  assert.equal(response.retailers.length, 8);
  assert.equal(response.catalogsChecked, 0);
  assert.equal(fetchMock.mock.callCount(), 0);
  for (const retailer of response.retailers) {
    assert.equal(retailer.catalogAvailable, false);
    assert.match(retailer.issue, /unavailable/);
    assert.match(new URL(retailer.searchUrl).searchParams.get('q'), /^червоний светр site:/);
  }
  assert.equal(response.retailers[3].id, 'kasta.ua');
  const defaults = await searchLiveRetailers({ ...request, favoriteWebsites: [] });
  assert.equal(defaults.retailers[0].id, 'answear.ua');
});

test('imported marketplace offers remain scoped to the seller and destination', async (t) => {
  const { directory, sources, loadFeedCatalogs } = await setup(t, [
    { id: 'seller-kasta', country: 'UA', retailerId: 'kasta.ua', path: 'seller.csv', seller: 'Seller 1',
      delimiter: ';', columns: { title: 'Товар' } }
  ]);
  const source = sources[0];
  await writeFile(source.path, [
    'offer_id;Товар;url;price;size;color;material;availability;ships_to_market',
    'a;Светр;https://kasta.ua/uk/product/1;2499,99 UAH;M;red;100% cotton;in stock;yes'
  ].join('\n'));
  assert.equal((await refreshFeed(directory, source)).count, 1);
  const favoriteWebsites = ['https://kasta.ua'];
  const allowed = await searchLiveRetailers({ ...request, favoriteWebsites }, { loadFeedCatalogs });
  assert.equal(allowed.discovery[0].seller, 'Seller 1');
  assert.equal(allowed.discovery[0].price.amount, 2499.99);
  const otherMarket = await searchLiveRetailers({ ...request, country: 'PL', favoriteWebsites }, { loadFeedCatalogs });
  assert.equal(otherMarket.discovery.length, 0);
  assert.equal(otherMarket.retailers[0].catalogAvailable, false);
});

test('the live HTTP route returns catalog results with no Gemini calls', async (t) => {
  const { directory, sources, loadFeedCatalogs } = await setup(t, [
    { id: 'answear-ua', country: 'UA', retailerId: 'answear.ua', path: 'answear.csv' }
  ]);
  const source = sources[0];
  await writeFile(source.path, [header, 'a,a,m,Светр,https://answear.ua/p/sweater,2500,UAH,M,red,100% cotton,true,true,'].join('\n'));
  const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
  await utimes(source.path, old, old);
  assert.equal((await refreshFeed(directory, source)).count, 1);
  const app = createApp({ interpretQuery: interpretCatalog, searchLive: (input) => searchLiveRetailers(input, { loadFeedCatalogs }) });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await fetch(`${origin}/api/stores?country=UA`).then((result) => result.json()), { mode: 'live', stores: [] });
  const form = new FormData();
  form.set('query', 'чорні джинси з блискітками');
  const interpreted = await fetch(`${origin}/api/interpret`, { method: 'POST', body: form });
  assert.equal(interpreted.status, 200);
  assert.deepEqual(await interpreted.json(), {
    requirements: { color: 'black', features: ['sparkle'] }, preferences: [], warnings: []
  });
  const response = await fetch(`${origin}/api/search`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request)
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.mode, 'live');
  assert.deepEqual(data.discovery, []);
  assert.equal(data.unconfirmed[0].price, null);
  assert.equal(data.unconfirmed[0].url, 'https://answear.ua/p/sweater');
  assert.match(data.retailers[0].issue, /needs a refresh/);
  assert.match(data.retailers[0].searchUrl, /^https:\/\/www\.google\.com\/search\?/);

  const manual = await fetch(`${origin}/api/search`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ country: 'UA', currency: 'UAH', requirements: { size: 'M', maxPriceMinor: 250000 },
      favoriteWebsites: ['https://answear.ua'] })
  });
  assert.equal(manual.status, 200);
  assert.deepEqual((await manual.json()).appliedRequirements, { size: 'M', maxPriceMinor: 250000 });
});

test('the screenshot query searches for black jeans with sparkle before review', async (t) => {
  const { directory, sources, loadFeedCatalogs } = await setup(t, [
    { id: 'answear-ua', country: 'UA', retailerId: 'answear.ua', path: 'answear.csv' }
  ]);
  const source = sources[0];
  await writeFile(source.path, [
    header,
    'black,1,m,Джинси з паєтками,https://answear.ua/p/black-jeans,2200,UAH,M,чорний,,true,true,',
    'blue,2,m,Джинси з паєтками,https://answear.ua/p/blue-jeans,2200,UAH,M,сині,,true,true,',
    'plain,3,m,Джинси,https://answear.ua/p/plain-jeans,2200,UAH,M,чорні,,true,true,'
  ].join('\n'));
  assert.equal((await refreshFeed(directory, source)).count, 3);
  const input = { ...request, query: 'чорні джинси з блискітками', requirements: {} };
  const direct = await searchLiveRetailers(input, { loadFeedCatalogs });
  assert.deepEqual(direct.discovery.map(({ url }) => url), ['https://answear.ua/p/black-jeans']);
  assert.deepEqual(direct.unconfirmed, []);
  assert.deepEqual(direct.similar.map(({ url, unconfirmedFields }) => [url, unconfirmedFields]), [
    ['https://answear.ua/p/plain-jeans', ['features']]
  ]);
  assert.equal(direct.missingRequiredDetailsCount, 1);

  const edited = await searchLiveRetailers({ ...input, requirements: { color: 'blue' }, queryReviewed: true }, { loadFeedCatalogs });
  assert.deepEqual(edited.discovery.map(({ url }) => url), ['https://answear.ua/p/blue-jeans']);

  const empty = await searchLiveRetailers(input);
  assert.equal(new URL(empty.retailers[0].searchUrl).searchParams.get('q'), 'чорні джинси з блискітками site:answear.ua');
});
