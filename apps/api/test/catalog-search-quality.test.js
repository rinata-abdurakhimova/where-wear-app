import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPhotoHints, createCatalogSearch } from '../src/catalog-search-quality.js';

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
