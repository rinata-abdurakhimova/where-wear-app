import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogTextRequirements, interpretCatalog, interpretCatalogText } from '../src/interpret-catalog.js';
import { evaluateListing, searchLiveRetailers } from '../src/live-search.js';
import { searchFeatures } from '../src/listing-features.js';
import { editableFilters, mergeSearchFilters } from '../../web/lib/search-filters.js';

const requirements = {
  size: 'M', color: 'blue', maxPriceMinor: 300000,
  fabric: { fiber: 'cotton', minPercent: 100 }, features: ['sparkle'],
};
const listing = {
  title: 'Джинси з паєтками', colors: ['сині'], sizes: ['m'], material: 'Бавовна 100%',
  price: { currency: 'UAH', amount: 2999, startingAt: false },
  inStock: true, shipsToMarket: true
};

test('the Ukrainian request preserves sparkle, including when review was skipped', () => {
  assert.deepEqual(searchFeatures('джинси з блискітками'), ['sparkle']);
  assert.deepEqual(searchFeatures('джинси без блискіток'), []);
  assert.deepEqual(searchFeatures('джинси зі стразами', ['rhinestones']), ['rhinestones']);
});

test('the local review leaves ambiguous, optional, and excluded colors editable', () => {
  assert.deepEqual(catalogTextRequirements('чорні або сині джинси'), {});
  assert.deepEqual(catalogTextRequirements('preferably black jeans with sequins'), {});
  assert.deepEqual(catalogTextRequirements('jeans without black or rhinestones'), {});
  assert.deepEqual(catalogTextRequirements('темно-сині джинси'), { color: 'navy' });
});

const screenshotQuery = 'знайти сині джинси розміру S ціною до 2000 uah';
const screenshotRequirements = { size: 'S', color: 'blue', maxPriceMinor: 200000 };

test('the current description overrides profile and earlier size and budget edits', () => {
  const review = interpretCatalogText(screenshotQuery);
  assert.deepEqual(review.requirements, screenshotRequirements);
  assert.deepEqual(review.warnings, []);
  const defaults = editableFilters({ size: 'M', maxPriceMinor: 150000 });
  const earlier = { size: 'M', budget: '1500' };
  const first = mergeSearchFilters(defaults, earlier, new Set(), review.requirements);
  assert.deepEqual(first, { ...defaults, size: 'S', color: 'blue', budget: '2000' });
  const current = { ...earlier, size: 'L', budget: '' };
  const edited = mergeSearchFilters(defaults, current, new Set(['size', 'budget']), review.requirements);
  assert.deepEqual(edited, { ...defaults, size: 'L', color: 'blue', budget: '' });
  const nextRequest = mergeSearchFilters(defaults, { size: 'L' }, new Set(), { maxPriceMinor: 250000 });
  assert.equal(nextRequest.size, 'L');
  assert.equal(nextRequest.budget, '2500');
});

test('catalog review follows the documented budget, fabric, and decoration semantics', () => {
  const demo = interpretCatalogText('Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.');
  assert.deepEqual(demo, {
    requirements: { size: 'M', color: 'red', maxPriceMinor: 250000, fabric: { fiber: 'cotton', minPercent: 100 } },
    preferences: ['relaxed fit'], warnings: []
  });
  const negative = interpretCatalogText('розмір S або M, до −2000 грн, 0% поліестеру');
  assert.deepEqual(negative.requirements, {});
  assert.equal(negative.warnings.length, 3);
  assert.deepEqual(interpretCatalogText('find jeans size EU 36 under €59,90 with rhinestones', 'EUR').requirements,
    { size: 'EU 36', maxPriceMinor: 5990, features: ['rhinestones'] });
  assert.deepEqual(interpretCatalogText('сині джинси від 1500 до 3000 грн').requirements, { color: 'blue', maxPriceMinor: 300000 });
  assert.match(interpretCatalogText('blue jeans under 100').warnings[0], /currency/i);
  assert.match(interpretCatalogText('blue jeans under 100 USD').warnings[0], /UAH/);
});

test('live search filters out a sourced size or budget conflict and reports applied criteria', async () => {
  const product = (title, amount, id) => ({
    title, retailerId: 'answear.ua', storeName: 'Answear', url: `https://answear.ua/p/${id}`,
    indexedSource: 'shopping', price: { amount, currency: 'UAH', startingAt: false }
  });
  const input = { query: screenshotQuery, country: 'UA', currency: 'UAH', requirements: {}, preferences: [], favoriteWebsites: [] };
  const products = [product('Сині джинси розміру S', 2000, 'good'), product('Сині джинси розміру M', 1800, 'wrong-size'),
    product('Сині джинси розміру S', 2001, 'over-budget'), product('Сині джинси', 1900, 'unknown-size')];
  const response = await searchLiveRetailers(input, { searchPublicWeb: async ({ query }) => {
    assert.equal(query, screenshotQuery);
    return { checked: true, products };
  } });
  assert.deepEqual(response.appliedRequirements, screenshotRequirements);
  assert.deepEqual(response.unconfirmed.map(({ url }) => url), ['https://answear.ua/p/good', 'https://answear.ua/p/unknown-size']);
  assert.deepEqual(response.unconfirmed[0].sizes, ['S']);
  assert.ok(response.unconfirmed[1].unconfirmedFields.includes('size'));
  await searchLiveRetailers({ ...input, requirements: { ...screenshotRequirements, size: 'M' }, queryReviewed: true }, {
    searchPublicWeb: async ({ query }) => {
      assert.match(query, /size M/);
      assert.doesNotMatch(query, /розміру S/);
      return { checked: true, products: [] };
    }
  });
});

test('photo suggestions become shopping search terms without adding hard filters', async () => {
  const reference = { bytes: Buffer.from('test-image'), mimeType: 'image/jpeg' };
  const review = await interpretCatalog({ reference }, async (image) => {
    assert.equal(image, reference);
    return { preferences: ['cardigan', 'pink'], photoFabric: 'Knit fabric' };
  });
  assert.deepEqual(review, { requirements: {}, preferences: ['cardigan', 'pink'], warnings: [], photoFabric: 'Knit fabric' });
  const response = await searchLiveRetailers({ ...review, query: '', country: 'UA', currency: 'UAH', favoriteWebsites: [] }, {
    searchPublicWeb: async ({ query }) => {
      assert.equal(query, 'cardigan pink');
      return { checked: true, products: [{
        title: 'Black and pink cardigan', url: 'https://answear.ua/p/cardigan', retailerId: 'answear.ua',
        storeName: 'Answear', indexedSource: 'shopping', price: null
      }] };
    }
  });
  assert.equal(response.unconfirmed[0].url, 'https://answear.ua/p/cardigan');
});

test('a description can search for clothing outside the recognized garment types', async () => {
  const query = 'рожева балаклава розмір M';
  const { requirements } = interpretCatalogText(query);
  const url = 'https://answear.ua/p/pink-balaclava';
  const response = await searchLiveRetailers({
    query, queryReviewed: true, country: 'UA', currency: 'UAH', requirements, preferences: [], favoriteWebsites: []
  }, { searchPublicWeb: async ({ query: terms }) => {
    assert.equal(terms, query);
    return { checked: true, products: [{ title: 'Рожева балаклава розмір M', url, retailerId: 'answear.ua', storeName: 'Answear' }] };
  } });
  assert.deepEqual(response.appliedRequirements, { size: 'M', color: 'pink' });
  assert.equal(response.unconfirmed[0].url, url);
});

test('a fabric-only photo can return an appearance estimate independently of the garment', async () => {
  const review = await interpretCatalog({ reference: { mimeType: 'image/jpeg' } }, async () => ({
    preferences: [], photoFabric: 'Denim'
  }));
  assert.deepEqual(review.requirements, {});
  assert.equal(review.photoFabric, 'Denim');
  assert.equal(review.preferences.length, 0);
  assert.equal(review.warnings.length, 1);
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

test('a listed different fiber rules out a pure fiber requirement without assuming a percentage', () => {
  const pure = { fabric: { fiber: 'wool', minPercent: 100 } };
  assert.equal(evaluateListing({ ...listing, material: 'Поліамід' }, pure, 'UAH').filterStatus, 'conflict');
  assert.equal(evaluateListing({ ...listing, material: 'wool' }, pure, 'UAH').filterStatus, 'unconfirmed');
  assert.equal(evaluateListing({ ...listing, sizes: [], unavailableSizes: ['M'] }, { size: 'M' }, 'UAH').filterStatus, 'conflict');
});
