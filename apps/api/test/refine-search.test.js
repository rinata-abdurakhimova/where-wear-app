import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretSearchChoices, preservesExplicitChoices, refineSearch, refinementInput } from '../src/refine-search.js';
import { searchLiveRetailers } from '../src/live-search.js';

test('refining a selected card changes only requested filters and searches Google with the rewritten query', async () => {
  const search = {
    query: 'yellow top with silver studs', country: 'UA', currency: 'UAH',
    requirements: { color: 'yellow', maxPriceMinor: 500000, size: 'M', features: ['silver studs'] },
    queryReviewed: true, favoriteWebsites: ['https://www.zara.com']
  };
  const listing = { title: 'Yellow studded top', material: '95% cotton', imageUrl: 'https://www.zara.com/top.jpg' };
  const input = refinementInput({ search, originalSearch: search, listing, comment: 'All black, without studs' });
  const photo = { inlineData: { mimeType: 'image/jpeg', data: 'photo' } };
  const refined = await refineSearch(input, async ({ parts }) => {
    assert.deepEqual(JSON.parse(parts[0].text), { ...input, baselineRequirements: search.requirements });
    assert.equal(parts[1], photo);
    return { query: 'plain black top without embellishments', update: { color: 'black' }, remove: ['features'] };
  }, async (url) => {
    assert.equal(url, listing.imageUrl);
    return photo;
  });
  assert.deepEqual(refined.requirements, { color: 'black', maxPriceMinor: 500000, size: 'M' });
  assert.deepEqual(refined.favoriteWebsites, search.favoriteWebsites);
  const queries = [];
  await searchLiveRetailers(refined, {
    searchPublicWeb: async ({ query, onlySelected }) => {
      assert.equal(onlySelected, true);
      queries.push(query);
      return { checked: true, products: [] };
    }
  });
  assert.deepEqual(queries, ['plain black top without embellishments']);
});

test('refinement inherits color and department and retains a verified sleeveless top with a size warning', async () => {
  const search = {
    query: 'T-shirt', country: 'UA', currency: 'UAH',
    requirements: { size: 'M' }, queryReviewed: true
  };
  const listing = { title: 'Women’s red T-shirt', colors: ['Red'], audience: 'women' };
  const input = refinementInput({ search, originalSearch: search, listing, comment: 'Find similar but sleeveless' });
  const refined = await refineSearch(input, async () => ({
    query: 'жіночий червоний топ без рукавів', update: { features: ['sleeveless'] }, remove: []
  }));
  assert.deepEqual(refined.requirements, { size: 'M', color: 'red', audience: 'women', features: ['sleeveless'] });

  const products = [
    ['Women’s red tank top', 'women', 'red'],
    ['Men’s red tank top', 'men', 'red'],
    ['Girls’ red tank top', 'kids', 'red'],
    ['Women’s yellow tank top', 'women', 'yellow'],
    ['Women’s red short-sleeve top', 'women', 'red'],
    ['Women’s red top from photo', 'women', 'red'],
    ['Women’s red top with unclear sleeves', 'women', 'red'],
  ].map(([title, audience, color], index) => ({
    title, url: `https://www.zara.com/ua/en/product-${index}.html`, retailerId: 'zara.com', storeName: 'Zara',
    pageDetails: { audience, colors: [color], sizes: ['S', 'L'], inStock: true,
      imageUrl: `https://www.zara.com/photo-${index}.jpg` }
  }));
  const results = await searchLiveRetailers(refined, {
    searchPublicWeb: async () => ({ products, checked: true }),
    verifyRefinementPhotos: async (items) => {
      assert.deepEqual(items.map(({ featureOptions }) => featureOptions), [[['sleeveless']], [['sleeveless']]]);
      return new Set([0]);
    }
  });
  assert.deepEqual(results.unconfirmed.map(({ title }) => title), [products[0].title, products[5].title]);
  assert.ok(results.unconfirmed.every(({ similarReason, features }) =>
    similarReason.includes('size M') && features.includes('sleeveless')));
  assert.deepEqual(results.similar, []);
});

test('refinement retries with text after an invalid vision plan for a multi-change paraphrase', async () => {
  const search = {
    query: 'white woman T-shirt size M', country: 'UA', currency: 'UAH',
    requirements: { size: 'M', features: ['short sleeves'] }, queryReviewed: true
  };
  const input = refinementInput({
    search, originalSearch: search, listing: { title: 'White woman T-shirt', audience: 'women' },
    comment: 'Keep the shoulders bare and make the hem a little higher'
  });
  let calls = 0;
  const refined = await refineSearch(input, async ({ parts }) => {
    const { comment, baselineRequirements } = JSON.parse(parts[0].text);
    assert.equal(comment, input.comment);
    assert.deepEqual(baselineRequirements, { audience: 'women', color: 'white', ...search.requirements });
    if (++calls === 1) {
      assert.equal(parts.length, 2);
      return { query: 'white cropped sleeveless top', update: { garment: 'invalid' }, remove: [] };
    }
    assert.equal(parts.length, 1);
    return { query: 'жіночий білий укорочений топ без рукавів',
      update: { garment: 'top', features: ['sleeveless', 'cropped'] }, remove: [] };
  }, async () => ({ inlineData: { mimeType: 'image/jpeg', data: 'photo' } }));
  assert.equal(calls, 2);
  assert.deepEqual(refined.requirements, {
    audience: 'women', color: 'white', size: 'M', garment: 'top', features: ['sleeveless', 'cropped']
  });
});

test('refinement preserves color alternatives when the rewritten query alone contains them', async () => {
  const search = { query: 'red dress', country: 'UA', currency: 'UAH',
    requirements: { color: 'red', audience: 'women', maxPriceMinor: 200000 }, queryReviewed: true };
  const input = refinementInput({ search, originalSearch: search,
    listing: { title: 'Red dress' }, comment: 'pink or red' });
  const refined = await refineSearch(input, async () => ({ query: 'women’s pink or red dress', update: {}, remove: [] }));
  assert.deepEqual(refined.requirements, {
    audience: 'women', maxPriceMinor: 200000, alternatives: [{ color: 'pink' }, { color: 'red' }]
  });
});

test('Gemini plans alternatives over arbitrary supported filters and shared conditions', async () => {
  const alternatives = [
    { garment: 'dress', audience: 'women', features: ['striped'], size: 'S' },
    { garment: 'skirt', audience: 'women', fabric: { fiber: 'cotton', minPercent: 90 }, size: 'M' }
  ];
  const result = await interpretSearchChoices('Striped dress in S or cotton skirt in M, under 80 USD', 'USD',
    async () => ({ alternatives, maxPriceMinor: 8000 }));
  assert.deepEqual(result, { alternatives, maxPriceMinor: 8000 });
});

test('a model plan must preserve every explicit color and size combination', () => {
  const explicit = [
    { color: 'red', size: 'S' }, { color: 'red', size: 'M' },
    { color: 'blue', size: 'S' }, { color: 'blue', size: 'M' }
  ];
  assert.equal(preservesExplicitChoices(explicit, [
    { color: 'red', sleeve: 'short sleeves' }, { color: 'blue', sleeve: 'short sleeves' }
  ]), false);
  assert.equal(preservesExplicitChoices(explicit, explicit.map((choice) => ({ ...choice, garment: 'dress' }))), true);
});
