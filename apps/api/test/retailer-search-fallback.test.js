import assert from 'node:assert/strict';
import test from 'node:test';
import { createRetailerSearchFallback, hmCatalogProducts } from '../src/retailer-search-fallback.js';

const productUrl = 'https://www.zalando.pl/jeansy-damskie-black-teq21n004-q11.html';
const photo = 'https://img01.ztat.net/article/spp-media-p1/black.jpg?imwidth=300';
const article = `[* ![Image 1: Czarne jeansy](${photo})](${productUrl})`;
const request = { query: 'black jeans', country: 'PL', requirements: { garment: 'jeans', audience: 'women', color: 'black' } };

test('healthy primary search is returned unchanged and does not call retailer fallback', async () => {
  const original = { checked: true, products: [] };
  const search = createRetailerSearchFallback(async () => original, {
    readText: async () => assert.fail('unexpected retailer fallback')
  });
  assert.equal(await search(request), original);
});

test('primary outage uses actual Polish retailer products without inventing stock or price', async () => {
  const search = createRetailerSearchFallback(async () => ({ checked: false, creditsExhausted: true, products: [] }), {
    readText: async (location) => {
      assert.equal(location.origin, 'https://www.zalando.pl');
      assert.equal(location.searchParams.get('q'), 'czarne jeansy damskie');
      return `${article}\n${article}\n${article.replace(productUrl, 'https://www.zalando.pl/outfits/123/')}\n${article.replace(productUrl, 'https://other-retailer.com/jeansy-damskie-black-teq21n004-q11.html')}`;
    }
  });
  const result = await search(request);
  assert.equal(result.retailerFallback, true);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].url, productUrl);
  assert.equal(result.products[0].imageUrl, photo);
  assert.equal(result.products[0].price, undefined);
  assert.equal(result.products[0].indexedStock, undefined);
  assert.equal((await search({ ...request, onlySelected: true, retailers: [{ id: 'another-store.pl' }] })).products.length, 0);
});

test('H&M backup cards retain the product URL and published Polish price', () => {
  const url = 'https://www2.hm.com/pl_pl/productpage.1045459083.html';
  const [card] = hmCatalogProducts(`* [![Image 37: Wide High Waist Jeans](https://image.hm.com/photo.jpg)](${url} "Wide High Waist Jeans")\n119,99 PLN +18`);
  assert.equal(card.url, url);
  assert.equal(card.price.amount, 119.99);
  assert.equal(card.price.currency, 'PLN');
});

test('an unconfigured destination can recover actual offers from grounded retailer search', async () => {
  const url = 'https://sunnyridge.com.au/products/jeans';
  const search = createRetailerSearchFallback(async () => ({ checked: false, products: [] }), {
    discoverProducts: async ({ parts }) => {
      assert.equal(JSON.parse(parts[0].text).country, 'AU');
      return url + '\nhttps://sunnyridge.com.au/collections/denim\nhttps://elsewhere.com.au/products/jeans';
    },
    readProductPage: async ({ url: location }) => location === url ? {
      isProduct: true, title: 'Black Jeans', imageUrl: 'https://sunnyridge.com.au/jeans.jpg'
    } : {}
  });
  const result = await search({ query: 'black jeans', country: 'AU', onlySelected: true,
    retailers: [{ id: 'sunnyridge.com.au' }] });
  assert.equal(result.retailerFallback, true);
  assert.deepEqual(result.products.map((product) => product.url), [url]);
});
