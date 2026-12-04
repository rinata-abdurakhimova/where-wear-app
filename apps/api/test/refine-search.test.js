import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretShoppingQuery, preservesExplicitChoices, refineSearch, refinementInput } from '../src/refine-search.js';
import { searchLiveRetailers } from '../src/live-search.js';
import { validateSearch } from '../src/validation.js';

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
    assert.deepEqual(JSON.parse(parts[0].text), { ...input, baselineRequirements: search.requirements, explicitChanges: { color: 'black' } });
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
  assert.equal(queries[0], 'plain black top without embellishments');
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
  const query = 'Vestido a rayas talla S o falda de algodón 90 % talla M, hasta 80 USD';
  const catalogQuery = 'Striped dress size S or 90% cotton skirt size M, up to 80 USD';
  const requirements = { alternatives, maxPriceMinor: 8000 };
  const result = await interpretShoppingQuery(query, 'USD', async ({ parts, responseJsonSchema }) => {
    assert.deepEqual(JSON.parse(parts[0].text), { query, currency: 'USD' });
    assert.deepEqual(responseJsonSchema.required, ['catalogQuery', 'requirements']);
    return { catalogQuery, requirements };
  });
  assert.deepEqual(result, { catalogQuery, requirements });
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

test('refining wide-leg jeans keeps black matches and sorts known size mismatches safely', async () => {
  const search = { query: 'wide-leg jeans', country: 'UA', currency: 'UAH',
    requirements: { color: 'blue', size: 'M' }, queryReviewed: true };
  const input = refinementInput({ search, originalSearch: search,
    listing: { title: 'Широкі джинси Колір синій - CROPP - 1607S-05J' }, comment: 'Find similar but in black color' });
  const plan = await refineSearch(input, async () => ({
    query: 'чорні широкі джинси', alternateSearchTexts: ['black wide-leg jeans'], update: {}, remove: []
  }));
  const fallback = await refineSearch(input, async () => { throw new Error('Provider unavailable'); });
  assert.equal(fallback.requirements.color, 'black');
  assert.equal(fallback.requirements.garment, 'jeans');
  assert.match(fallback.query, /black wide leg jeans/i);
  assert.equal(plan.requirements.color, 'black');
  const calls = [];
  const product = (index, title, sizes, color) => ({
    title, url: `https://www.cropp.com/ua/product-${index}`, retailerId: 'cropp.com', storeName: 'Cropp',
    indexedSource: 'organic', pageDetails: { colors: [color], sizes, inStock: true, delivery: { status: 'confirmed' } }
  });
  const wrongSize = product(1, 'Чорні широкі джинси', ['S'], 'black');
  const otherSize = product(2, 'Чорні джинси широкого крою', ['L'], 'black');
  const wrongColor = product(3, 'Сині широкі джинси', ['M'], 'blue');
  const correct = product(4, 'Black wide-leg jeans', ['M'], 'black');
  const result = await searchLiveRetailers(plan, { minimumMatches: 4,
    searchPublicWeb: async ({ query }) => {
      calls.push(query);
      const products = query === plan.query ? [wrongSize, otherSize, wrongColor, { title: 'Bad URL', url: 'broken' }]
        : query === plan.alternateSearchTexts[0] ? [correct, wrongSize] : [];
      return { checked: true, products };
    }
  });
  assert.ok(calls.includes('black wide-leg jeans'));
  assert.deepEqual(result.discovery.map(({ url }) => url), [correct.url]);
  assert.deepEqual(new Set(result.unconfirmed.map(({ url }) => url)), new Set([wrongSize.url, otherSize.url]));
  assert.ok(result.unconfirmed.every(({ similarReason }) => similarReason.includes('size M')));
});

test('removing a print preserves the selected blue baggy reference even when the model drops color', async () => {
  const search = { query: 'jeans', country: 'UA', currency: 'UAH',
    requirements: { audience: 'women', size: 'M' }, queryReviewed: true };
  const input = refinementInput({ search, originalSearch: search,
    listing: { title: 'Сині джинси baggy з принтом', colors: ['blue'] }, comment: 'Similar without print' });
  const plan = await refineSearch(input, async () => ({
    query: 'жіночі джинси без принту', update: { alternatives: [{ garment: 'jeans', features: ['plain'] }] },
    remove: ['color']
  }));
  assert.equal(plan.requirements.color, 'blue');
  assert.deepEqual(plan.requirements.features, ['unpatterned']);
  assert.deepEqual(plan.referenceCuts, ['baggy']);
  const product = (id, title, color) => ({
    title, retailerId: 'cropp.com', storeName: 'Cropp', url: `https://www.cropp.com/ua/item-${id}`,
    pageDetails: { audience: 'women', colors: [color], sizes: ['M'], inStock: true, delivery: { status: 'confirmed' } }
  });
  const result = await searchLiveRetailers(plan, { searchPublicWeb: async () => ({ checked: true, products: [
    product(1, 'Сині джинси baggy без принту', 'blue'),
    product(2, 'Бежеві джинси baggy без принту', 'beige'),
    product(3, 'Сині джинси skinny без принту', 'blue'),
    product(4, 'Сині джинси baggy з принтом', 'blue')
  ] }) });
  assert.deepEqual(result.discovery.map(({ url }) => url), ['https://www.cropp.com/ua/item-1']);
});

test('adding sparkles keeps a black reference even when Gemini invents a green color change', async () => {
  const search = { query: 'jeans', country: 'UA', currency: 'UAH',
    requirements: { audience: 'women' }, queryReviewed: true };
  const input = refinementInput({ search, originalSearch: search,
    listing: { title: 'Black women’s straight jeans', colors: ['black'] }, comment: 'Similar but with sparkles' });
  const plan = await refineSearch(input, async () => ({
    query: 'green women’s jeans with sparkle', alternateSearchTexts: ['green rhinestone jeans'],
    referenceColor: 'green', changesColor: true, update: { color: 'green', appearance: 'dark green', features: ['sparkles'] }, remove: ['color']
  }));
  assert.match(plan.query, /black.*jeans.*sparkle/i);
  assert.equal(plan.alternateSearchTexts, undefined);
  assert.equal(plan.requirements.color, 'black');
  assert.equal(plan.requirements.appearance, undefined);
  assert.deepEqual(plan.requirements.features, ['sparkle']);
  const product = (id, title, color, size) => ({
    title, retailerId: 'answear.ua', storeName: 'Answear', url: `https://answear.ua/p/jeans-${id}`,
    pageDetails: { audience: 'women', colors: [color], sizes: [size], inStock: true, delivery: { status: 'confirmed' } }
  });
  const matches = await searchLiveRetailers(plan, { searchPublicWeb: async () => ({ checked: true, products: [
    product(1, 'Black straight leg jeans with rhinestones', 'black', 'M'),
    product(2, 'Green straight leg jeans with sequins', 'green', 'M'),
    product(3, 'Black straight leg jeans', 'black', 'M'),
    product(4, 'Black jeans with crystals', 'black', 'M'),
    product(5, 'Black skinny jeans with sequins', 'black', 'M')
  ] }) });
  assert.deepEqual(matches.discovery.map(({ url }) => url), ['https://answear.ua/p/jeans-1']);
  assert.deepEqual(matches.unconfirmed.map(({ url, unconfirmedFields }) => [url, unconfirmedFields]),
    [['https://answear.ua/p/jeans-4', ['referenceCut']]]);
});

test('a single group of refinement choices becomes shared requirements with its sleeve as a feature', async () => {
  const search = validateSearch({ country: 'UA', currency: 'UAH', query: 'біла сорочка', requirements: { color: 'white' },
    favoriteWebsites: [] }, [], { live: true });
  const input = refinementInput({ search, originalSearch: search, listing: { title: 'Біла сорочка', colors: ['white'] }, comment: 'with short sleeves' });
  const refined = await refineSearch(input, async () => ({ query: 'біла сорочка з коротким рукавом', remove: [],
    update: { alternatives: [{ audience: 'women', garment: 'shirt', sleeve: 'short sleeves' }] } }), async () => undefined);
  assert.equal(refined.requirements.alternatives, undefined);
  assert.equal(refined.requirements.garment, 'shirt');
  assert.equal(refined.requirements.audience, 'women');
  assert.deepEqual(refined.requirements.features, ['short sleeves']);
});

test('a sleeve length the shopper did not ask for is dropped', async () => {
  const search = validateSearch({ country: 'UA', currency: 'UAH', query: 'темно-сині джинси wide leg', requirements: { color: 'navy', audience: 'women' },
    favoriteWebsites: [] }, [], { live: true });
  const input = refinementInput({ search, originalSearch: search, listing: { title: 'Джинси wide leg жіночі темно-сині', colors: ['navy'] }, comment: 'with sparkles' });
  const refined = await refineSearch(input, async () => ({ query: 'жіночі темно-сині джинси з блискітками', remove: [],
    update: { garment: 'jeans', alternatives: [{ sleeve: 'long sleeves', features: ['sparkle'] }] } }), async () => undefined);
  assert.equal(refined.requirements.alternatives, undefined);
  assert.deepEqual(refined.requirements.features, ['sparkle']);
});
