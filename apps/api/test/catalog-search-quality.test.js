import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPhotoHints, createCatalogSearch } from '../src/catalog-search-quality.js';
import { searchLiveRetailers } from '../src/live-search.js';
import { validateSearch } from '../src/validation.js';

test('catalog and refinement reuse retail localization and rank listings by their stated cut', async () => {
  const requests = [];
  const localized = [];
  const find = createCatalogSearch(async (request) => {
    requests.push(request);
    return { discovery: [], unconfirmed: [
      { id: 'skinny', title: 'Чорні джинси скінні' },
      { id: 'wide', title: 'Чорні широкі джинси' }
    ], similar: [] };
  }, { localize: async ({ piece }) => {
    localized.push(piece);
    return { queries: ['чорні джинси широкого крою'], simpler: 'чорні широкі джинси',
      traits: [{ trait: 'wide leg', group: 'cut', terms: ['широкі'] }], avoid: ['скінні'] };
  } });
  const requirements = { color: 'black', size: 'M', maxPriceMinor: 200000, garment: 'jeans' };
  for (const refined of [false, true]) {
    const result = await find({ query: 'black wide leg jeans', country: 'UA', requirements, preferences: [], refined });
    assert.deepEqual(result.unconfirmed.map(({ id }) => id), ['wide', 'skinny']);
    assert.deepEqual(result.unconfirmed[0].matchedTraits, ['wide leg']);
  }
  assert.equal(localized.length, 1);
  assert.deepEqual(localized[0].cuts, ['wide leg']);
  assert.ok(requests.every((request) => request.requirements === requirements &&
    request.alternateSearchTexts.includes('чорні джинси широкого крою')));
});

test('photo cues describe a single selected garment without hardening its cut or pattern into filters', () => {
  const jeans = { categories: ['jeans'], colors: ['navy', 'black'], cuts: ['baggy'], patterns: ['solid'], details: ['cargo pockets'] };
  const shirt = { categories: ['shirt'], colors: ['white'], cuts: [], patterns: [], details: [] };
  assert.equal(catalogPhotoHints({ pieces: [jeans, shirt] }), null);
  assert.deepEqual(catalogPhotoHints({ pieces: [jeans, shirt] }, 'jeans'), {
    preferences: ['jeans', 'baggy', 'cargo pockets'], photoFilters: { garment: 'jeans' },
    styleHints: ['baggy', 'cargo pockets']
  });
});

test('broad jeans search queries multiple retailers and ranks common denim ahead of prints', async () => {
  const requirements = { audience: 'women', size: 'M', maxPriceMinor: 1500000 };
  const find = createCatalogSearch(async (request) => {
    assert.equal(request.requirements, requirements);
    assert.ok(request.alternateSearchTexts.some((text) => text.includes('Reserved') && text.includes('Cropp')));
    assert.ok(request.alternateSearchTexts.some((text) => text.includes('темно-сині')));
    return { discovery: [], unconfirmed: [
      { id: 'pattern', title: 'Джинси з принтом', colors: ['blue'], url: 'https://shafa.ua/item' },
      { id: 'pink', title: 'Рожеві джинси', colors: ['pink'], url: 'https://shafa.ua/other' },
      { id: 'plain', title: 'Сині джинси', colors: ['blue'], url: 'https://www.cropp.com/ua/item', imageUrl: 'https://img.example.net/jeans' }
    ], similar: [] };
  }, { localize: null });
  const results = await find({ query: 'Jeans', preferences: [], country: 'UA', requirements });
  assert.deepEqual(results.unconfirmed.map(({ id }) => id), ['plain', 'pink', 'pattern']);
});

test('a wardrobe color helps find and retain jeans without becoming a required color', async () => {
  const calls = [];
  const black = { title: 'Чорні джинси', url: 'https://answear.ua/p/black-jeans', retailerId: 'answear.ua' };
  const blue = Array.from({ length: 42 }, (_, index) => ({
    title: 'Сині джинси', url: `https://answear.ua/p/blue-jeans-${index}`, retailerId: 'answear.ua', indexedStock: true,
    pageDetails: { delivery: { status: 'confirmed' } }
  }));
  const find = createCatalogSearch((request) => searchLiveRetailers(request, {
    searchPublicWeb: async ({ query, requirements, onlySelected }) => {
      calls.push(query);
      assert.equal(requirements.color, undefined);
      assert.equal(onlySelected, true);
      return { checked: true, products: query.includes('чорні') ? [black] : blue };
    }
  }), { localize: null });
  const response = await find(validateSearch({ query: 'джинси', queryReviewed: true, country: 'UA', currency: 'UAH',
    favoriteWebsites: ['https://answear.ua'], preferredColor: 'black' }, [], { live: true }));
  assert.ok(calls.includes('чорні джинси'));
  assert.equal(response.appliedRequirements.color, undefined);
  assert.equal(response.discovery.length, 39);
  assert.deepEqual(response.unconfirmed.map(({ url }) => url), [black.url]);
});

test('an English description searches Ukrainian shops in Ukrainian and keeps its own traits', async () => {
  const requests = [];
  const pieces = [];
  const find = createCatalogSearch(async (request) => { requests.push(request); return { discovery: [], unconfirmed: [], similar: [] }; }, {
    localize: async ({ piece }) => { pieces.push(piece); return { queries: ['жіноча біла лляна сорочка'], simpler: 'біла лляна сорочка', traits: [], avoid: [] }; }
  });
  await find({ query: 'white linen shirt for women', country: 'UA', requirements: { color: 'white', audience: 'women' }, preferences: [] });
  assert.equal(pieces[0].name, 'white linen shirt for women');
  assert.equal(requests[0].searchText, 'жіноча біла лляна сорочка');
  await find({ query: 'біла лляна сорочка', country: 'UA', requirements: { color: 'white' }, preferences: [] });
  assert.equal(requests[1].searchText, undefined);
});

test('a fiber named without a percentage becomes a preference rather than a filter', async () => {
  const { interpretCatalogText } = await import('../src/interpret-catalog.js');
  for (const query of ['white linen shirt for women', 'біла лляна сорочка']) {
    const { requirements, preferences } = interpretCatalogText(query);
    assert.equal(requirements.fabric, undefined);
    assert.deepEqual(preferences, ['linen']);
  }
  assert.deepEqual(interpretCatalogText('сорочка 100% льон').requirements.fabric, { fiber: 'linen', minPercent: 100 });
  assert.deepEqual(interpretCatalogText('сорочка 100% льон').preferences, []);
  assert.deepEqual(interpretCatalogText('сині джинси').preferences, []);
});

test('shirt listings named in surzhyk or as embroidered shirts count as shirts', async () => {
  const { garmentTerms } = await import('../../../packages/ai/src/garment-terms.js');
  const shirt = garmentTerms.find(({ en }) => en === 'shirt').pattern;
  for (const title of ['Жіноча біла лляна рубашка', 'Біла лляна вишиванка']) assert.ok(shirt.test(title.toLowerCase()), title);
});

test('an English description for Poland searches Polish shops in Polish, while a Polish description keeps its words', async () => {
  const requests = [];
  const find = createCatalogSearch(async (request) => { requests.push(request); return { discovery: [], unconfirmed: [], similar: [] }; }, {
    localize: async () => ({ queries: ['czarna sukienka midi z długim rękawem'], simpler: 'czarna sukienka midi', traits: [], avoid: [] })
  });
  await find({ query: 'black midi dress with long sleeves', country: 'PL', requirements: { color: 'black' }, preferences: [] });
  assert.equal(requests[0].searchText, 'czarna sukienka midi z długim rękawem');
  await find({ query: 'czarna sukienka midi', country: 'PL', requirements: { color: 'black' }, preferences: [] });
  assert.equal(requests[1].searchText, undefined);
  await find({ query: 'black midi dress', country: 'GB', requirements: { color: 'black' }, preferences: [] });
  assert.equal(requests[2].searchText, undefined);
});
