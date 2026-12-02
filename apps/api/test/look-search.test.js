import assert from 'node:assert/strict';
import test from 'node:test';
import { createLookSearch, lookSearchInput } from '../src/look-search.js';
import { searchLiveRetailers } from '../src/live-search.js';
import { indexedGarmentMatches } from '../src/listing-relevance.js';
import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';

const piece = { name: 'Blouse', category: 'blouse', color: 'white', cut: 'Relaxed fit', pattern: 'solid', details: ['Bow collar'] };
const body = { piece, country: 'UA', currency: 'UAH', size: 'M', maxPriceMinor: 200000, audience: 'women' };
const emptyResult = { discovery: [], unconfirmed: [], similar: [] };

test('a look request becomes one live search with the piece as its garment', () => {
  const { search, piece: read } = lookSearchInput(body);
  assert.deepEqual(search.requirements, { garment: 'blouse', color: 'white', size: 'M', maxPriceMinor: 200000, audience: 'women' });
  assert.deepEqual(read.details, ['bow collar']);
  const scarf = lookSearchInput({ ...body, piece: { name: 'Scarf', category: 'scarf' }, size: undefined });
  assert.equal(scarf.search.requirements.garment, 'scarf');
  const other = lookSearchInput({ ...body, piece: { name: 'Watch', category: 'other' } });
  assert.equal(other.search.requirements.garment, undefined);
  assert.deepEqual(other.search.preferences, ['Watch']);
});

test('metal color guides a jewelry search without filtering listings', async () => {
  const input = lookSearchInput({ ...body, piece: { name: 'Necklace', category: 'necklace', color: 'gold', details: ['cross pendant'] } });
  assert.equal(input.search.requirements.color, undefined);
  let request;
  await createLookSearch(async (value) => { request = value; return emptyResult; }, { localize: null })(input);
  assert.equal(request.searchText, 'жіночий намисто gold cross pendant');
});

test('invalid pieces are rejected', () => {
  for (const change of [{ name: ' ' }, { category: 'spaceship' }, { color: 'mauve' }, { details: Array(6).fill('x') }, { cut: 4 }]) {
    assert.throws(() => lookSearchInput({ ...body, piece: { ...piece, ...change } }), { code: 'INVALID_INPUT' });
  }
  assert.throws(() => lookSearchInput(undefined), { code: 'INVALID_INPUT' });
});

test('localized wording drives the web query and ranks listings by matching traits', async () => {
  const queries = [];
  const searchLive = (request) => searchLiveRetailers(request, {
    searchPublicWeb: async ({ query }) => {
      queries.push(query);
      return { checked: true, products: ['Біла блуза', 'Біла блуза з бантом', 'Біла спідниця'].map((title, index) => ({
        title, url: `https://www.zara.com/ua/p-${index}.html`, retailerId: 'zara.com', storeName: 'Zara',
        pageDetails: { audience: 'women', colors: ['white'], sizes: ['M'], inStock: true, price: { amount: 1000, currency: 'UAH' },
          imageUrl: `https://www.zara.com/${index}.jpg` }
      })) };
    }
  });
  const search = createLookSearch(searchLive, { localize: async () => ({
    query: 'жіноча біла блуза з бантом', traits: [{ trait: 'bow collar', terms: ['з бантом'] }]
  }) });
  const result = await search(lookSearchInput(body));
  assert.equal(queries[0], 'жіноча біла блуза з бантом');
  const listings = [...result.discovery, ...result.unconfirmed];
  assert.deepEqual(listings.map(({ title }) => title), ['Біла блуза з бантом', 'Біла блуза']);
  assert.deepEqual(listings[0].matchedTraits, ['bow collar']);
});

test('search falls back to the piece description when wording is unavailable', async () => {
  for (const localize of [null, async () => { throw new Error('offline'); }]) {
    const requests = [];
    const search = createLookSearch(async (request) => { requests.push(request); return emptyResult; }, { localize });
    await search(lookSearchInput(body));
    assert.equal(requests[0].searchText, 'жіночий біла блуза relaxed fit bow collar');
  }
});

test('accessory listings exclude garments that only mention the accessory', () => {
  const term = (name) => pieceTerms.find(({ en }) => en === name);
  const matches = (title, name) => indexedGarmentMatches(title, term(name), term(name).uk);
  assert.equal(matches('Вовняний шарф у клітинку', 'scarf'), true);
  assert.equal(matches('Пальто з поясом', 'belt'), false);
  assert.equal(matches('Coat with belt', 'belt'), false);
  assert.equal(matches('Top handle leather bag', 'bag'), true);
  assert.equal(matches('Жіночі туфлі', 'bag'), false);
  assert.equal(matches('Намисто з підвіскою хрестик', 'necklace'), true);
  assert.equal(matches('Жовта каблучка', 'necklace'), false);
  assert.equal(matches('Сережки з підвісками', 'necklace'), false);
  assert.equal(matches('Сумка з ланцюжком', 'necklace'), false);
});
