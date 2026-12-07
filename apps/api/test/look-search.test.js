import assert from 'node:assert/strict';
import test from 'node:test';
import { createLookSearch, excludeWinterOuterwear, lookSearchInput, rankByTraits } from '../src/look-search.js';
import { searchLiveRetailers } from '../src/live-search.js';
import { indexedGarmentMatches } from '../src/listing-relevance.js';
import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';

const piece = { name: 'Blouse', categories: ['blouse'], colors: ['white'], cuts: ['Relaxed fit'], patterns: ['solid'], details: ['Bow collar'] };
const body = { piece, country: 'UA', currency: 'UAH', size: 'M', maxPriceMinor: 200000, audience: 'women' };
const emptyResult = { discovery: [], unconfirmed: [], similar: [] };

test('a look request becomes one live search with the piece as its garment', () => {
  const { search, piece: read } = lookSearchInput(body);
  assert.deepEqual(search.requirements, { garment: 'blouse', color: 'white', size: 'M', maxPriceMinor: 200000, audience: 'women' });
  assert.deepEqual(read.details, ['bow collar']);
  const scarf = lookSearchInput({ ...body, piece: { name: 'Scarf', categories: ['scarf'] }, size: undefined });
  assert.equal(scarf.search.requirements.garment, 'scarf');
  const other = lookSearchInput({ ...body, piece: { name: 'Brooch pin', categories: ['other'] } });
  assert.equal(other.search.requirements.garment, undefined);
  assert.deepEqual(other.search.preferences, ['Brooch pin']);
});

test('metal color guides a jewelry search without filtering listings', async () => {
  const input = lookSearchInput({ ...body, piece: { name: 'Necklace', categories: ['necklace'], colors: ['gold'], details: ['cross pendant'] } });
  assert.equal(input.search.requirements.color, undefined);
  let request;
  await createLookSearch(async (value) => { request = value; return emptyResult; }, { localize: null })(input);
  assert.equal(request.searchText, 'жіночий намисто gold cross pendant');
});

test('invalid pieces are rejected', () => {
  for (const change of [{ name: ' ' }, { categories: ['spaceship'] }, { categories: [] }, { categories: ['top', 'other'] },
    { colors: ['mauve'] }, { colors: ['navy', 'black', 'grey'] }, { details: Array(6).fill('x') }, { cuts: 4 }, { cuts: [4] }]) {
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
    queries: ['жіноча біла блуза з бантом'], avoid: [], traits: [{ trait: 'bow collar', group: 'bow collar', terms: ['з бантом'] }]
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
    assert.equal(requests[0].searchText, 'жіноча біла блуза relaxed fit bow collar');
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
  assert.equal(matches('Жіночий годинник на браслеті', 'watch'), true);
  assert.equal(matches('ПРИКРАСИ ЖІНОЧІ', 'watch'), false);
});

test('uncertain color and cut search every reading and accept either color', async () => {
  const jeans = { name: 'Jeans', categories: ['jeans'], colors: ['navy', 'black'], cuts: ['baggy', 'straight-leg'] };
  const input = lookSearchInput({ ...body, piece: jeans, size: undefined, maxPriceMinor: undefined });
  assert.deepEqual(input.search.requirements, { garment: 'jeans', alternatives: [{ color: 'navy' }, { color: 'black' }], audience: 'women' });
  const queries = [];
  const listing = (title, color, index) => ({
    title, url: `https://www.zara.com/ua/p-${index}.html`, retailerId: 'zara.com', storeName: 'Zara',
    pageDetails: { audience: 'women', colors: [color], sizes: ['M'], inStock: true, price: { amount: 1000, currency: 'UAH' },
      imageUrl: `https://www.zara.com/${index}.jpg` }
  });
  const products = [listing('Джинси skinny', 'navy', 0), listing('Джинси baggy', 'black', 1), listing('Джинси', 'navy', 2),
    listing('Джинси baggy', 'red', 3)];
  const search = createLookSearch((request) => searchLiveRetailers(request, {
    searchPublicWeb: async ({ query }) => { queries.push(query); return { checked: true, products }; }
  }), { localize: async () => ({
    queries: ['q1', 'q2', 'q3', 'q4'], avoid: ['skinny'],
    traits: [{ trait: 'baggy', group: 'cut', terms: [] }, { trait: 'straight-leg', group: 'cut', terms: ['прям'] }]
  }) });
  const result = await search(input);
  assert.deepEqual(queries, ['q1', 'q2', 'q3', 'q4']);
  assert.deepEqual([...result.discovery, ...result.unconfirmed].map(({ title }) => title), ['Джинси baggy', 'Джинси', 'Джинси skinny']);
});

test('two possible types accept listings of either', async () => {
  const input = lookSearchInput({ ...body, piece: { name: 'Chain', categories: ['necklace', 'bracelet'] }, size: undefined, maxPriceMinor: undefined });
  const titles = ['Намисто', 'Браслет', 'Каблучка'];
  const search = createLookSearch((request) => searchLiveRetailers(request, {
    searchPublicWeb: async () => ({ checked: true, products: titles.map((title, index) => ({
      title, url: `https://www.zara.com/ua/p-${index}.html`, retailerId: 'zara.com', storeName: 'Zara',
      pageDetails: { audience: 'women', inStock: true, price: { amount: 1000, currency: 'UAH' }, imageUrl: `https://www.zara.com/${index}.jpg` }
    })) })
  }), { localize: null });
  const result = await search(input);
  assert.deepEqual([...result.discovery, ...result.unconfirmed].map(({ title }) => title).sort(), ['Браслет', 'Намисто']);
});

test('a specific jewelry type is not widened to any jewelry', () => {
  const earrings = { name: 'Earrings', categories: ['earrings', 'jewelry'], colors: ['gold'] };
  assert.deepEqual(lookSearchInput({ ...body, piece: earrings, size: undefined, maxPriceMinor: undefined }).search.requirements,
    { garment: 'earrings', audience: 'women' });
});

test('uncertain colors keep similar listings', async () => {
  let request;
  await createLookSearch(async (value) => { request = value; return emptyResult; }, { localize: null })(
    lookSearchInput({ ...body, piece: { name: 'Jeans', categories: ['jeans'], colors: ['navy', 'black'] } }));
  assert.equal(request.keepSimilar, true);
});

test('accessory details lead while generic titles follow', () => {
  const traits = [{ trait: 'pearl', group: 'pearl', terms: ['перлин'] }];
  const ranked = rankByTraits([{ title: 'СЕРЕЖКИ ЖІНОЧІ' }, { title: 'Сережки з перлинами' }], traits, [], 'accessory');
  assert.deepEqual(ranked.map(({ title, styleMatch }) => [title, styleMatch]), [['Сережки з перлинами', true], ['СЕРЕЖКИ ЖІНОЧІ', undefined]]);
});

test('a thin search falls back to the simpler localized query', async () => {
  const queries = [];
  await createLookSearch((request) => searchLiveRetailers(request, {
    searchPublicWeb: async ({ query }) => { queries.push(query); return { checked: true, products: [] }; }
  }), { localize: async () => ({ queries: ['detailed'], simpler: 'simple', traits: [], avoid: [] }) })(lookSearchInput(body));
  assert.deepEqual(queries, ['detailed', 'simple']);
});

test('a color alone does not make an accessory similar, and unrelated ones drop out', async () => {
  const listings = [...Array.from({ length: 6 }, (_, index) => ({ title: `Сережки з перлинами ${index}` })), { title: 'Золоті сережки' }];
  const search = createLookSearch(async () => ({ ...emptyResult, unconfirmed: listings }), { localize: async () => ({
    queries: ['q'], simpler: 's', avoid: [],
    traits: [{ trait: 'gold', group: 'color', terms: ['золот'] }, { trait: 'pearl', group: 'pearl', terms: ['перлин'] }]
  }) });
  const earrings = { name: 'Earrings', categories: ['earrings'], colors: ['gold'], details: ['pearl'] };
  const result = await search(lookSearchInput({ ...body, piece: earrings, size: undefined }));
  assert.equal(result.unconfirmed.length, 6);
  assert.ok(result.unconfirmed.every(({ styleScore }) => styleScore === 2));
});

test('bombers and puffers count as jackets, and tops keep their ranking', () => {
  const jacket = pieceTerms.find(({ en }) => en === 'jacket');
  assert.equal(indexedGarmentMatches('Темно-синій бомбер з капюшоном', jacket, jacket.uk), true);
  const [top] = rankByTraits([{ title: 'Топ fitted' }], [{ trait: 'fitted', group: 'cut', terms: [] }]);
  assert.deepEqual(top, { title: 'Топ fitted', matchedTraits: ['fitted'], styleMatch: true });
});

test('accessory traits match other word forms but not the item name alone', () => {
  const earrings = pieceTerms.find(({ en }) => en === 'earrings').pattern;
  const traits = [{ trait: 'pearl', group: 'pearl', terms: ['перлина', 'перлові сережки'] }, { trait: 'small hoop', group: 'small hoop', terms: ['маленькі кільця'] }];
  const ranked = rankByTraits([{ title: 'Сережки жіночі' }, { title: 'Сережки-кільця з перлами' }], traits, [], 'accessory', [earrings]);
  assert.deepEqual(ranked.map(({ styleScore }) => styleScore), [4, 0]);
});

test('a jacket search never returns puffers, parkas or coats', () => {
  const titles = [
    'Куртка жіноча шкіряна оверсайз на блискавці коричнева', 'Матовий оверсайз пуховик коричневий',
    'Жіноча Демісезонна Коричнева Куртка Дутік на Блискавці', 'Куртка жіноча пуффер оверсайз',
    'Kurtka zimowa damska brązowa', 'Brown parka with hood', 'Шкіряне пальто коричневе', 'Wool coat',
    'Coated denim jacket', 'Утеплена куртка', 'Кожаная куртка бомбер'
  ];
  const listings = titles.map((title) => ({ title }));
  const jacket = { name: 'Jacket', categories: ['jacket'], cuts: ['oversized'], patterns: ['solid'], details: ['leather', 'zipper'] };
  assert.deepEqual(excludeWinterOuterwear(listings, jacket).map(({ title }) => title), [
    'Куртка жіноча шкіряна оверсайз на блискавці коричнева', 'Coated denim jacket', 'Кожаная куртка бомбер'
  ]);
  assert.equal(excludeWinterOuterwear(listings, { ...jacket, details: ['puffer', 'hood'] }).length, titles.length);
  assert.equal(excludeWinterOuterwear(listings, { ...jacket, categories: ['coat'] }).length, titles.length);
});
