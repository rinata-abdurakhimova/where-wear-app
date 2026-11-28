import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../../../apps/api/fixtures/catalog.json' with { type: 'json' };
import { searchCatalog } from '../../../apps/api/src/search.js';
import { validateSearch } from '../../../apps/api/src/validation.js';
import { sampleReference } from '../fixtures/reference-1px.js';
import { interpretQuery } from '../src/index.js';

const demoQuery = 'Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.';
const demoRequirements = {
  size: 'M',
  color: 'red',
  maxPriceMinor: 250000,
  fabric: { fiber: 'cotton', minPercent: 100 }
};
const reference = sampleReference();
const unavailable = { code: 'INTERPRETATION_UNAVAILABLE' };

test('the text demo preserves explicit requirements and uses fixture mode without options', async () => {
  const expected = { requirements: demoRequirements, preferences: ['relaxed fit'], warnings: [] };
  assert.deepEqual(await interpretQuery({ query: demoQuery }), expected);
  assert.deepEqual(await interpretQuery({ query: demoQuery }, { provider: 'fixture' }), expected);
});

test('an unknown fixture query leaves criteria empty and recommends manual filters', async () => {
  const result = await interpretQuery({ query: 'Find a striped cashmere cardigan.' });
  assert.deepEqual(result.requirements, {});
  assert.deepEqual(result.preferences, []);
  assert.match(result.warnings[0], /set your filters manually/i);
});

test('a photo can add style preferences without changing explicit text requirements', async () => {
  const result = await interpretQuery({ query: demoQuery, reference });
  assert.deepEqual(result.requirements, demoRequirements);
  assert.ok(result.preferences.includes('relaxed fit'));
  assert.ok(result.preferences.includes('ribbed'));
  assert.deepEqual(result, await interpretQuery({ query: demoQuery, reference }));
});

test('photo-only interpretation puts visible color in preferences', async () => {
  const result = await interpretQuery({ reference });
  assert.deepEqual(result.requirements, {});
  assert.ok(result.preferences.includes('red'));
  assert.deepEqual(result, await interpretQuery({ query: '   ', reference }));
});

test('an input requires at least a nonblank query or a photo', async () => {
  await assert.rejects(interpretQuery({ query: '   ' }), TypeError);
});

test('a non-string query is rejected even when a photo is present', async () => {
  await assert.rejects(interpretQuery({ query: 42, reference }), {
    name: 'TypeError', message: 'The query must be text.'
  });
});

test('an unsupported provider is rejected', async () => {
  await assert.rejects(interpretQuery({ query: demoQuery }, { provider: 'unknown' }), {
    ...unavailable, message: 'Set a supported interpretation provider.'
  });
});

const maxReferenceBytes = 5 * 1024 * 1024;
for (const [label, invalidReference] of [
  ['a null reference', null],
  ['empty bytes', { ...reference, bytes: Buffer.alloc(0) }],
  ['unsupported MIME type', { ...reference, mimeType: 'image/gif' }],
  ['over 5 MiB', { ...reference, bytes: Buffer.alloc(maxReferenceBytes + 1) }]
]) {
  test(`a photo with ${label} is rejected before invoking the provider`, async (t) => {
    const provider = { interpret: t.mock.fn() };
    await assert.rejects(interpretQuery({ query: demoQuery, reference: invalidReference }, { provider }), TypeError);
    assert.equal(provider.interpret.mock.callCount(), 0);
  });
}

test('a reference at the 5 MiB limit reaches the adapter', async (t) => {
  const fullReference = { ...reference, bytes: Buffer.alloc(maxReferenceBytes) };
  const provider = { interpret: t.mock.fn(() => ({ requirements: {}, preferences: [], warnings: [] })) };
  await interpretQuery({ reference: fullReference }, { provider });
  assert.equal(provider.interpret.mock.callCount(), 1);
  assert.equal(provider.interpret.mock.calls[0].arguments[0].reference.bytes, fullReference.bytes);
});

const ambiguousQueries = [
  ['Find a sweater under 2500.', 'maxPriceMinor', /currency/i],
  ['Find a cotton sweater.', 'fabric', /percent/i],
  ['Find a red or burgundy sweater.', 'color', /color/i],
  ['Find a sweater up to 50 USD.', 'maxPriceMinor', /UAH|currency/i]
];

for (const [query, field, warning] of ambiguousQueries) {
  test(`ambiguous or unsupported input omits ${field}: ${query}`, async () => {
    const result = await interpretQuery({ query });
    assert.equal(Object.hasOwn(result.requirements, field), false);
    assert.ok(result.warnings.some((message) => warning.test(message)));
  });
}

test('mixed requests start both isolated provider calls in parallel and merge only soft photo criteria', async (t) => {
  const query = 'Find a relaxed-fit sweater in M.';
  const text = Promise.withResolvers();
  const photo = Promise.withResolvers();
  const provider = {
    interpret: t.mock.fn(function (input) {
      assert.equal(this, provider);
      return input.query ? text.promise : photo.promise;
    })
  };

  const interpretation = interpretQuery({ query, reference }, { provider });
  await Promise.resolve();
  assert.deepEqual(provider.interpret.mock.calls.map((call) => call.arguments), [[{ query }], [{ reference }]]);

  photo.resolve({
    requirements: {}, preferences: ['relaxed fit', 'red', 'wool-like texture'], warnings: ['Review the criteria.', 'Photo warning.']
  });
  text.resolve({
    requirements: { size: 'M' }, preferences: ['relaxed fit', 'relaxed fit'], warnings: ['Review the criteria.']
  });
  assert.deepEqual(await interpretation, {
    requirements: { size: 'M' },
    preferences: ['relaxed fit', 'red', 'wool-like texture'],
    warnings: ['Review the criteria.', 'Photo warning.']
  });
});

test('a mixed request rejects a photo response with hard color or fabric requirements', async () => {
  const provider = { interpret: ({ query }) => ({
    requirements: query ? { size: 'M' } : { color: 'red', fabric: { fiber: 'cotton', minPercent: 100 } },
    preferences: [], warnings: []
  }) };
  await assert.rejects(interpretQuery({ query: 'Find a sweater in M.', reference }, { provider }), unavailable);
});

test('localized provider terms normalize for catalog search and match the control query', async () => {
  const provider = { interpret: ({ query }) => ({
    requirements: query ? { ...demoRequirements, color: 'червоний', fabric: { fiber: 'бавовна', minPercent: 100 } } : {},
    preferences: [], warnings: []
  }) };
  const query = 'Знайди червоний светр розміру M, 100% бавовна, до 2500 грн';
  const result = await interpretQuery({ query, reference }, { provider });
  assert.deepEqual(result.requirements, demoRequirements);
  assert.deepEqual(result.warnings, []);
  const searchRequest = validateSearch({
    country: 'UA', currency: 'UAH', storeIds: catalog.stores.map(({ id }) => id), ...result
  }, catalog.stores);
  assert.deepEqual(searchCatalog(catalog, searchRequest).results.map(({ variantId }) => variantId), ['demo-cotton-red-m']);
});

for (const [query, size, color, fiber, maxPriceMinor] of [
  ['Шукаю светр червоного кольору, 100% бавовняний, розміру M, до 2500 грн', 'M', 'red', 'cotton', 250000],
  ['Хочу чорної вовняної кофти, 100% вовняна, розмір L, до 3000 грн', 'L', 'black', 'wool', 300000],
  ['Czerwony sweter 100% bawełny, rozmiar M, do 2500 UAH', 'M', 'red', 'cotton', 250000]
]) {
  test(`mixed requests preserve multilingual text criteria: ${query}`, async (t) => {
    const requirements = { size, color, fabric: { fiber, minPercent: 100 }, maxPriceMinor };
    const provider = { interpret: t.mock.fn(({ query: text }) => ({
      requirements: text ? requirements : {}, preferences: text ? [] : ['ribbed'], warnings: []
    })) };
    const result = await interpretQuery({ query, reference }, { provider });
    assert.deepEqual(result, { requirements, preferences: ['ribbed'], warnings: [] });
    assert.deepEqual(provider.interpret.mock.calls.map((call) => call.arguments), [[{ query }], [{ reference }]]);
  });
}

test('normalizes colloquial and catalog aliases and omits unmapped terms with warnings', async () => {
  const interpretTerms = (color, fiber) => interpretQuery({ query: demoQuery }, { provider: {
    interpret: () => ({
      requirements: { size: 'M', color, fabric: { fiber, minPercent: 100 } },
      preferences: ['ribbed'], warnings: ['Keep this warning.']
    })
  } });
  for (const [color, fiber, expectedColor, expectedFiber] of [
    ['рожевий', 'коттон', 'pink', 'cotton'], ['чорний', 'вовна', 'black', 'wool'],
    ['білий', 'льон', 'white', 'linen'], ['зелений', 'кашемір', 'green', 'cashmere'],
    ['синій', 'віскоза', 'blue', 'viscose'], ['бежевий', 'нейлон', 'beige', 'polyamide'],
    ['gray', 'organic cotton', 'grey', 'cotton'], ['червоного', 'бавовняний', 'red', 'cotton'],
    ['чорної', 'вовняна', 'black', 'wool'], ['жовтої', 'лляна', 'yellow', 'linen'],
    ['синього', 'льону', 'blue', 'linen'], ['сірого', 'кашеміровий', 'grey', 'cashmere'],
    ['зеленої', 'шовкова', 'green', 'silk'], ['білої', 'віскозна', 'white', 'viscose'],
    ['бежевої', 'поліестерова', 'beige', 'polyester'], ['рожевої', 'акрилова', 'pink', 'acrylic'],
    ['коричневої', 'денімова', 'brown', 'denim']
  ]) {
    const result = await interpretTerms(color, fiber);
    assert.deepEqual(result.requirements, { size: 'M', color: expectedColor, fabric: { fiber: expectedFiber, minPercent: 100 } });
    assert.deepEqual(result.warnings, ['Keep this warning.']);
  }
  const unknown = await interpretTerms('невідомий', 'made up fiber');
  assert.deepEqual(unknown.requirements, { size: 'M' });
  assert.deepEqual(unknown.preferences, ['ribbed']);
  assert.equal(unknown.warnings[0], 'Keep this warning.');
  assert.ok(unknown.warnings.some((warning) => /color.*catalog/i.test(warning)));
  assert.ok(unknown.warnings.some((warning) => /fiber.*catalog/i.test(warning)));
  assert.deepEqual((await interpretTerms('синтетичний', 'вовнистий')).requirements, { size: 'M' });
});

test('zero and 100 are valid fiber percentage boundaries, and price may be zero', async () => {
  for (const minPercent of [0, 100]) {
    const result = {
      requirements: { maxPriceMinor: 0, fabric: { fiber: 'cotton', minPercent } },
      preferences: [],
      warnings: []
    };
    const provider = { interpret: () => result };
    const query = `Free sweater with at least ${minPercent}% cotton.`;
    assert.deepEqual(await interpretQuery({ query }, { provider }), result);
  }
});

const invalidRequirements = [
  ['a blank size', { size: '   ' }],
  ['uppercase color', { color: 'Red' }],
  ['uppercase fiber', { fabric: { fiber: 'Cotton', minPercent: 100 } }],
  ['fractional price', { maxPriceMinor: 250000.5 }],
  ['price as text', { maxPriceMinor: '250000' }],
  ['negative price', { maxPriceMinor: -1 }],
  ['fiber percentage below zero', { fabric: { fiber: 'cotton', minPercent: -1 } }],
  ['fiber percentage above 100', { fabric: { fiber: 'cotton', minPercent: 101 } }],
  ['fiber without a percentage', { fabric: { fiber: 'cotton' } }],
  ['null instead of an omitted color', { color: null }],
  ['destination selected by the model', { country: 'UA' }]
];

for (const [label, requirements] of invalidRequirements) {
  test(`rejects provider output with ${label}`, async () => {
    const provider = { interpret: () => ({ requirements, preferences: [], warnings: [] }) };
    await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
  });
}

test('rejects missing or malformed response fields and product facts outside the schema', async () => {
  const invalidResults = [
    null,
    [],
    { preferences: [], warnings: [] },
    { requirements: {}, preferences: [] },
    { requirements: {}, preferences: 'ribbed', warnings: [] },
    { requirements: {}, preferences: [], warnings: [1] },
    { requirements: {}, preferences: [], warnings: [], productUrl: 'https://example.com' }
  ];
  for (const result of invalidResults) {
    const provider = { interpret: () => result };
    await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
  }
});

test('rejects hard requirements inferred from a photo alone', async () => {
  const provider = {
    interpret: () => ({ requirements: { color: 'red' }, preferences: [], warnings: [] })
  };
  await assert.rejects(interpretQuery({ reference }, { provider }), unavailable);
});

test('provider failures reject instead of returning inferred criteria or a fixture', async () => {
  const provider = {
    async interpret() {
      throw new Error('Provider offline');
    }
  };
  await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
});
